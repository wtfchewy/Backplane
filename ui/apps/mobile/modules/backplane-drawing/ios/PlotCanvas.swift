import MetalKit
import simd
import UIKit

struct PlotHit { let at: Int; let idx: Int }

/// A comment's place over the plot, in the file's millimetres.
struct DrawingPin: Equatable {
    let id: String
    let x: Double
    let y: Double
    let text: String
    let label: String
    let draft: Bool
}

/// A plot's view moving to another: its middle and its scale, not its corner.
struct PlaneTransition {
    struct Pose { let scale: Float; let off: SIMD2<Float> }
    let from: Pose
    let to: Pose
    let size: SIMD2<Float>
    let startTime: Double

    func sample(at now: Double) -> (Pose, done: Bool) {
        let raw = Float(min(max((now - startTime) / 0.28, 0), 1))
        guard raw < 1 else { return (to, true) }
        let ease = 1 - pow(1 - raw, 3)
        func middle(_ p: Pose) -> SIMD2<Float> { (size / 2 - p.off) / p.scale }
        let scale = exp(log(from.scale) + (log(to.scale) - log(from.scale)) * ease)
        // what moves past the screen in a step stays the same as the scale changes
        let share = abs(to.scale - from.scale) < from.scale * 0.01 ? ease : (scale - from.scale) / (to.scale - from.scale) * to.scale / scale
        return (Pose(scale: scale, off: size / 2 - simd_mix(middle(from), middle(to), SIMD2(repeating: share)) * scale), false)
    }
}

// The view: gestures move the transform; a display link runs only while
// something moves by itself (a fade, a fling, orbit inertia, or a camera transition).
// A tap asks what lies under the finger.
final class PlotCanvas: MTKView {
    var renderer: PlotRenderer!
    var box: [Float] = []
    // the board's rectangle: the 3D view turns about its centre
    var edge: [Float] = []
    private static let margin: Float = 0.9
    private static let zmin: Float = 0.5
    // a finger's reach, in points
    private static let tap: Float = 14
    private static let fadeMs: Double = 220
    var chunks: [PlotChunk] = []
    // a tap or a long press: what it hit, and where in the file's millimetres
    var onPress: (PlotHit?, SIMD2<Double>) -> Void = { _, _ in }
    var onHold: (PlotHit?, SIMD2<Double>) -> Void = { _, _ in }
    // the person moved the view
    var onMove: () -> Void = {}
    // a pin is a button over the plot that follows the camera
    var onPin: (String) -> Void = { _ in }
    private var pins: [DrawingPin] = []
    private var pinViews: [String: UIButton] = [:]
    private var lit: [(Int, Int)] = []
    private var fitted = false
    private var fadeFrom: Date?
    private var fling = SIMD2<Float>(0, 0)
    private var orbitVel = SIMD2<Float>(0, 0)
    private var orbitTransition: OrbitTransition?
    private var planeTransition: PlaneTransition?
    private var gestureEngine = OrbitGestureEngine()
    private var lastPanTime = CACurrentMediaTime()
    private var panGesture: UIPanGestureRecognizer?
    private var pinchGesture: UIPinchGestureRecognizer?
    private var link: CADisplayLink?
    private var lastTick = CACurrentMediaTime()
    private var lastLayoutSize: CGSize = .zero
    private static let orbitSensitivity: Float = 0.008

    private struct Pose { let scale: Float; let off: SIMD2<Float>; let orbit: Orbit; let size: CGSize; let whole: Bool }
    private static var poses: [String: Pose] = [:]
    private static var poseOrder: [String] = []
    private var stateKey = ""
    private var pendingPose: Pose?

    private func savePose() {
        guard fitted, renderer != nil, !stateKey.isEmpty else { return }
        Self.poses[stateKey] = Pose(scale: renderer.scale, off: renderer.off, orbit: renderer.orbit, size: bounds.size, whole: !three && abs(renderer.scale / fit - 1) < 0.01)
        Self.poseOrder.removeAll { $0 == stateKey }; Self.poseOrder.append(stateKey)
        while Self.poseOrder.count > 64 { Self.poses.removeValue(forKey: Self.poseOrder.removeFirst()) }
    }
    /// Another file comes on show: the view of the last one is kept for when it comes back.
    private func bind(_ key: String) {
        guard key != stateKey else { return }
        savePose(); stateKey = key; pendingPose = Self.poses[key]
        fitted = false; fling = .zero; orbitVel = .zero; orbitTransition = nil; planeTransition = nil; gestureEngine.reset()
    }
    private func restorePose() {
        guard let pose = pendingPose, bounds.width > 0 else { return }
        // the whole drawing was on show: it is again, in a view of another size too
        if pose.whole, !three { pendingPose = nil; return refit() }
        renderer.scale = pose.scale
        renderer.off = pose.off + SIMD2(Float(bounds.width - pose.size.width), Float(bounds.height - pose.size.height)) / 2
        renderer.orbit = pose.orbit; fitted = true; pendingPose = nil
    }
    /// Parts arrived (or started again): appended to the parts buffer, and the display link runs for their fade
    func showParts(_ p: PartsFrame?) {
        renderer.load(parts: p)
        if renderer.fading(CACurrentMediaTime()) { run() }
        setNeedsDisplay()
    }
    func showMesh(_ mesh: PlotMesh, key: String) {
        if key != stateKey { renderer.hiddenBodies = [] }
        bind(key)
        renderer.load(mesh: mesh)
        if mesh.box.count == 6 { solid = mesh.box }
        restorePose()
        if !fitted { setNeedsLayout() }
        setNeedsDisplay()
    }

    init?(canvas frame: CGRect) {
        super.init(frame: frame, device: nil)
        guard let r = PlotRenderer(view: self) else { return nil }
        renderer = r
        delegate = r
        isPaused = true
        enableSetNeedsDisplay = true
        preferredFramesPerSecond = 120
        isMultipleTouchEnabled = true
        let pinch = UIPinchGestureRecognizer(target: self, action: #selector(pinched(_:)))
        let pan = UIPanGestureRecognizer(target: self, action: #selector(panned(_:)))
        pan.maximumNumberOfTouches = 2
        let twice = UITapGestureRecognizer(target: self, action: #selector(tapped(_:)))
        twice.numberOfTapsRequired = 2
        let once = UITapGestureRecognizer(target: self, action: #selector(picked(_:)))
        once.require(toFail: twice)
        let hold = UILongPressGestureRecognizer(target: self, action: #selector(held(_:)))
        hold.minimumPressDuration = 0.6
        panGesture = pan
        pinchGesture = pinch
        for g in [pinch, pan, twice, once, hold] as [UIGestureRecognizer] {
            g.delegate = self
            addGestureRecognizer(g)
        }
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
        super.touchesBegan(touches, with: event)
        // Any finger down stops what moves by itself.
        orbitVel = .zero
        orbitTransition = nil
        planeTransition = nil
    }

    required init(coder: NSCoder) { fatalError() }

    // every physical pixel (the default scale can be below the panel's)
    override func didMoveToWindow() {
        super.didMoveToWindow()
        guard let screen = window?.windowScene?.screen else { return }
        contentScaleFactor = screen.nativeScale
        // what was moving when the view was covered goes on
        run()
    }

    override var canBecomeFirstResponder: Bool { true }
    override var keyCommands: [UIKeyCommand]? {
        let arrows = [UIKeyCommand.inputLeftArrow, UIKeyCommand.inputRightArrow, UIKeyCommand.inputUpArrow, UIKeyCommand.inputDownArrow]
        return arrows.flatMap { input in [UIKeyCommand(input: input, modifierFlags: [], action: #selector(keyPressed(_:))), UIKeyCommand(input: input, modifierFlags: .shift, action: #selector(keyPressed(_:)))] }
            + ["+", "-", "=", "f"].map { UIKeyCommand(input: $0, modifierFlags: [], action: #selector(keyPressed(_:))) }
    }
    @objc private func keyPressed(_ key: UIKeyCommand) {
        let delta: SIMD2<Float>
        switch key.input {
        case UIKeyCommand.inputLeftArrow: delta = SIMD2(-12, 0)
        case UIKeyCommand.inputRightArrow: delta = SIMD2(12, 0)
        case UIKeyCommand.inputUpArrow: delta = SIMD2(0, -12)
        case UIKeyCommand.inputDownArrow: delta = SIMD2(0, 12)
        case "+", "=": zoom(by: 1.15, at: CGPoint(x: bounds.midX, y: bounds.midY)); setNeedsDisplay(); return
        case "-": zoom(by: 1 / 1.15, at: CGPoint(x: bounds.midX, y: bounds.midY)); setNeedsDisplay(); return
        case "f": fitCurrent(animated: true); return
        default: return
        }
        if three {
            var camera = renderer.orbit
            let units = camera.unit(Float(bounds.height))
            if key.modifierFlags.contains(.shift) { camera.move(delta, units) }
            else { camera.spin(delta, 0.008) }
            renderer.orbit = camera
        } else { renderer.off += delta }
        setNeedsDisplay()
    }

    private var three: Bool { renderer.three }

    // the zoom that shows the whole box, and the range around it
    /// The height at the top and at the bottom that controls cover: a fit keeps the drawing between them.
    var covered: CGFloat = 0 {
        didSet {
            guard covered != oldValue, fitted, bounds.width > 0 else { return }
            if !three, abs(renderer.scale / fit(in: bounds.size, covered: oldValue) - 1) < 0.01 { refit() }
        }
    }

    private var fit: Float { fit(in: bounds.size, covered: covered) }
    private func fit(in size: CGSize, covered: CGFloat) -> Float {
        guard box.count == 4 else { return renderer.scale }
        let w = Float(size.width), h = Float(max(size.height - 2 * covered, 80))
        return Self.margin * min(w / max(box[2] - box[0], 1), h / max(box[3] - box[1], 1))
    }

    /// What a fit shows: a part parked well away from the board (over a quarter of its longer side
    /// past the outline) does not make the board tiny. The same rule as `plotFitBox` in cbor.ts.
    static func fitBox(_ box: [Float], edge: [Float]) -> [Float] {
        guard box.count == 4, edge.count == 4, edge[2] > edge[0], edge[3] > edge[1] else { return box }
        let past = max(edge[2] - edge[0], edge[3] - edge[1]) * 0.25
        return [
            box[0] < edge[0] - past ? edge[0] : box[0],
            box[1] < edge[1] - past ? edge[1] : box[1],
            box[2] > edge[2] + past ? edge[2] : box[2],
            box[3] > edge[3] + past ? edge[3] : box[3],
        ]
    }

    /// The smaller side of the part controls leave free, as a share of the view's height.
    private var clearShare: Float {
        let h = max(bounds.height, 1)
        return Float(min(bounds.width, max(h - 2 * covered, 80)) / h)
    }

    private func makeBoardFitOrbit() -> Orbit? {
        guard box.count == 4, bounds.width > 0 else { return nil }
        var o = Orbit(fov: renderer.orbit.fov)
        o.ortho = renderer.orbit.ortho
        let e = edge.count == 4 ? edge : box
        let cx = (e[0] + e[2]) / 2, cy = (e[1] + e[3]) / 2
        o.pivot = SIMD3(cx, -cy, renderer.thick / 2)
        o.applyPreset(.iso)
        // far enough to show the whole box round the pivot
        let reach = simd_length(SIMD2(max(abs(box[0] - cx), abs(box[2] - cx)), max(abs(box[1] - cy), abs(box[3] - cy))))
        // the narrower of the two fields of view takes the whole board
        let half = tan(o.fov * .pi / 360)
        o.dist = max(reach / (half * clearShare) * 1.1, 1000)
        o.home = o.dist
        return o
    }

    private func makeSolidFitOrbit(_ b: [Float]) -> Orbit? {
        guard b.count == 6, bounds.width > 0 else { return nil }
        var o = Orbit(fov: renderer.orbit.fov)
        o.ortho = renderer.orbit.ortho
        o.pivot = SIMD3((b[0] + b[3]) / 2, -(b[1] + b[4]) / 2, (b[2] + b[5]) / 2)
        o.applyPreset(.iso)
        let diag = simd_length(SIMD3(b[3] - b[0], b[4] - b[1], b[5] - b[2]))
        let half = tan(o.fov * .pi / 360), aspect = Float(bounds.width) / Float(max(bounds.height, 1))
        let pad: Float = aspect > 1.25 ? 1.16 : 1.10
        o.dist = max(diag / 2 / (half * clearShare) * pad, 1000)
        o.home = o.dist
        return o
    }

    // the scale and offset that show `b` with `share` of the view filled
    private func plane(_ b: [Float], _ s: Float) -> PlaneTransition.Pose {
        PlaneTransition.Pose(scale: s, off: SIMD2(Float(bounds.width) / 2 - (b[0] + b[2]) / 2 * s, Float(bounds.height) / 2 - (b[1] + b[3]) / 2 * s))
    }

    func refit() {
        guard box.count == 4, bounds.width > 0 else { return }
        planeTransition = nil
        let to = plane(box, fit)
        renderer.scale = to.scale
        renderer.off = to.off
        if three, let o = makeBoardFitOrbit() { renderer.orbit = o }
        fitted = true
        setNeedsDisplay()
    }

    /// Moves to a place in the file's millimetres, x0 y0 x1 y1.
    func zoom(to mm: [Double], animated: Bool = true) {
        guard !three, mm.count == 4, bounds.width > 0 else { return }
        let b = mm.map { Float($0 * 1000) }
        let w = Float(bounds.width) / max(b[2] - b[0], 1000), h = Float(bounds.height) / max(b[3] - b[1], 1000)
        let to = plane(b, min(w, h) * 0.85)
        fling = .zero
        fitted = true
        pendingPose = nil
        guard animated, !UIAccessibility.isReduceMotionEnabled else {
            renderer.scale = to.scale
            renderer.off = to.off
            setNeedsDisplay()
            return
        }
        planeTransition = PlaneTransition(from: PlaneTransition.Pose(scale: renderer.scale, off: renderer.off), to: to, size: SIMD2(Float(bounds.width), Float(bounds.height)), startTime: CACurrentMediaTime())
        run()
    }

    func zoomToLit() {
        var b: SIMD4<Float>?
        for (_, p) in litPieces() { b = b.map { SIMD4(min($0.x, p.box.x), min($0.y, p.box.y), max($0.z, p.box.z), max($0.w, p.box.w)) } ?? p.box }
        guard let b else { return }
        let around = max(b.z - b.x, b.w - b.y, 2000)
        zoom(to: [b.x - around, b.y - around, b.z + around, b.w + around].map { Double($0) / 1000 })
    }

    // the camera round a model's 3D box (x0 y0 z0 x1 y1 z1, the mesh's own
    // axes; the pivot's y is flipped, as refit's is)
    // a part alone: its box, fitted once there is room
    var solid: [Float] = []

    func fitSolid(_ b: [Float]) {
        guard let o = makeSolidFitOrbit(b) else { return }
        renderer.orbit = o
        fitted = true
    }

    /// Fits either a standalone 3D solid (`solid`) or a board (`box`), smoothly animating when requested.
    func fitCurrent(animated: Bool = true) {
        if !three {
            refit()
            return
        }
        let target: Orbit?
        if solid.count == 6 {
            target = makeSolidFitOrbit(solid)
        } else if box.count == 4 {
            target = makeBoardFitOrbit()
        } else {
            target = nil
        }
        guard let target else { return }
        animateOrbit(to: target, animated: animated)
    }

    func applyPreset(_ preset: CameraPreset, animated: Bool = true) {
        guard three else { return }
        var target = renderer.orbit
        if !fitted {
            if solid.count == 6, let o = makeSolidFitOrbit(solid) { target = o }
            else if box.count == 4, let o = makeBoardFitOrbit() { target = o }
        }
        target.applyPreset(preset)
        if target.home > 0 { target.dist = target.home }
        animateOrbit(to: target, animated: animated)
    }

    func setOrtho(_ ortho: Bool) {
        guard renderer.orbit.ortho != ortho else { return }
        renderer.orbit.ortho = ortho
        if let tr = orbitTransition {
            var to = tr.to
            to.ortho = ortho
            orbitTransition = OrbitTransition(from: renderer.orbit, to: to, startTime: CACurrentMediaTime(), duration: tr.duration)
        }
        setNeedsDisplay()
    }

    func setShadingMode(_ mode: CADShadingMode) {
        guard renderer.shadingMode != mode else { return }
        renderer.shadingMode = mode
        setNeedsDisplay()
    }

    func setHiddenBodies(_ hidden: Set<Int>) {
        guard renderer.hiddenBodies != hidden else { return }
        renderer.hiddenBodies = hidden
        setNeedsDisplay()
    }

    private func animateOrbit(to target: Orbit, animated: Bool) {
        orbitVel = .zero
        if animated && !UIAccessibility.isReduceMotionEnabled {
            orbitTransition = OrbitTransition(from: renderer.orbit, to: target, startTime: CACurrentMediaTime(), duration: 0.28)
            fitted = true
            run()
        } else {
            orbitTransition = nil
            renderer.orbit = target
            fitted = true
            setNeedsDisplay()
        }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        let lastSize = lastLayoutSize
        let sizeChanged = bounds.size != lastSize
        if sizeChanged { lastLayoutSize = bounds.size }
        if !fitted { if three, solid.count == 6 { fitSolid(solid) } else { refit() } }
        if pendingPose != nil { restorePose(); setNeedsDisplay() }
        else if sizeChanged && bounds.width > 0 && bounds.height > 0 {
            if fitted && three {
                // Re-scale home & dist proportionally on Portrait <-> Landscape rotation so the model fills
                // the unobstructed viewport cleanly without shrinking tiny in landscape.
                let refHome: Float?
                if solid.count == 6 { refHome = makeSolidFitOrbit(solid)?.home }
                else if box.count == 4 { refHome = makeBoardFitOrbit()?.home }
                else { refHome = nil }
                if let newHome = refHome, newHome > 0, renderer.orbit.home > 0 {
                    let ratio = newHome / renderer.orbit.home
                    renderer.orbit.dist *= ratio
                    renderer.orbit.home = newHome
                }
            } else if fitted && !three && lastSize.width > 0 {
                // a phone turned, folded or opened: the whole drawing is fitted again, and a place zoomed in on stays in the middle
                if abs(renderer.scale / fit(in: lastSize, covered: covered) - 1) < 0.01 { refit() }
                else { renderer.off += SIMD2(Float(bounds.width - lastSize.width), Float(bounds.height - lastSize.height)) / 2 }
            }
            setNeedsDisplay()
        }
    }

    /// The colours behind a plot, and from top to bottom behind a model.
    func setGround(plot: UInt32, top: UInt32, bottom: UInt32) {
        func v(_ c: UInt32) -> SIMD4<Float> { let (r, g, b) = channels(c); return SIMD4(r, g, b, 1) }
        renderer.bg = v(plot)
        renderer.ground = (v(top), v(bottom))
        setNeedsDisplay()
    }

    func setPalette(_ palette: Palette) {
        guard renderer.palette != palette else { return }
        renderer.palette = palette
        renderer.load(chunks, fresh: [])
        renderer.highlight(litPieces())
        setNeedsDisplay()
    }

    func setLayers(off: UInt32, dim: UInt32, lift: Int) {
        renderer.hiddenLayers = off
        renderer.dimLayers = dim
        renderer.liftLayer = lift
        setNeedsDisplay()
    }

    func show(_ f: PlotFrame, palette: Palette) {
        // another version of the same file keeps the view where the person left it
        if !three { bind(f.fam) }
        renderer.palette = palette
        renderer.thick = f.thick > 0 ? f.thick : 1600
        renderer.load(f.chunks, fresh: f.fresh)
        chunks = f.chunks
        light([])
        // a schematic has no outline of its own: the hub sends one that is inside out
        let schematic = f.edge.count == 4 && f.edge[0] > f.edge[2]
        box = schematic && f.box.count == 4 ? Self.schematicContentBox(frameBox: f.box, chunks: f.chunks) : f.box
        edge = f.edge.count == 4 && !schematic ? f.edge : f.box
        if !schematic { box = Self.fitBox(box, edge: edge) }
        renderer.slab(edge, color: 0x1f6f43)
        let animate = !f.fresh.isEmpty && !UIAccessibility.isReduceMotionEnabled
        fadeFrom = animate ? Date() : nil
        renderer.fade = animate ? 0 : 1
        restorePose()
        if !fitted { setNeedsLayout() }
        if animate { run() }
        setNeedsDisplay()
    }

    /// Tight bounding box of drawn schematic content + 8% margin, excluding sheet frame border lines and title block.
    private static func schematicContentBox(frameBox: [Float], chunks: [PlotChunk]) -> [Float] {
        let fw = frameBox[2] - frameBox[0], fh = frameBox[3] - frameBox[1]
        guard fw > 0, fh > 0 else { return frameBox }
        let mx = fw * 0.04, my = fh * 0.04
        var minX = Float.greatestFiniteMagnitude, minY = Float.greatestFiniteMagnitude
        var maxX = -Float.greatestFiniteMagnitude, maxY = -Float.greatestFiniteMagnitude
        for c in chunks {
            for p in c.pieces {
                let b = p.box
                let pw = b.z - b.x, ph = b.w - b.y
                if pw < 0 || ph < 0 { continue }
                // Exclude full-sheet border segments (either horizontal or vertical span > 70% of sheet)
                if pw > fw * 0.70 || ph > fh * 0.70 { continue }
                // Exclude outer 4% border frame markings (grid letters/numbers/ticks)
                if b.z <= frameBox[0] + mx || b.x >= frameBox[2] - mx || b.w <= frameBox[1] + my || b.y >= frameBox[3] - my { continue }
                // Exclude bottom-right title block
                if b.x > frameBox[0] + fw * 0.55 && b.y > frameBox[1] + fh * 0.70 { continue }
                if b.x < minX { minX = b.x }
                if b.y < minY { minY = b.y }
                if b.z > maxX { maxX = b.z }
                if b.w > maxY { maxY = b.w }
            }
        }
        guard maxX > minX, maxY > minY else { return frameBox }
        let dx = (maxX - minX) * 0.08, dy = (maxY - minY) * 0.08
        return [minX - dx, minY - dy, maxX + dx, maxY + dy]
    }

    private func litPieces() -> [(PlotChunk, PlotChunk.Piece)] {
        Dictionary(grouping: lit) { $0.0 }.flatMap { at, found -> [(PlotChunk, PlotChunk.Piece)] in
            guard chunks.indices.contains(at) else { return [] }
            let infos = Set(found.map { $0.1 })
            return chunks[at].pieces.filter { infos.contains($0.info) }.map { (chunks[at], $0) }
        }
    }

    /// Lights up pieces, each by its chunk's place in the plot and its own number there.
    func light(_ pieces: [(Int, Int)]) {
        lit = pieces
        renderer.highlight(litPieces())
        setNeedsDisplay()
    }

    private func zoom(by f: Float, at p: CGPoint) {
        if three {
            // toward the point under the fingers
            let s = renderer.orbit.unit(Float(bounds.height))
            renderer.orbit.zoom(f, SIMD2(Float(p.x - bounds.width / 2), Float(bounds.height / 2 - p.y)) * s)
            return
        }
        let s0 = Double(renderer.scale)
        let maxZoom = max(2.0, Double(fit) * 200.0)
        let s = min(max(s0 * Double(f), Double(fit * Self.zmin)), maxZoom)
        let k = s / s0
        let ax = Double(p.x), ay = Double(p.y)
        renderer.off = SIMD2(Float(ax - (ax - Double(renderer.off.x)) * k), Float(ay - (ay - Double(renderer.off.y)) * k))
        renderer.scale = Float(s)
    }

    @objc private func pinched(_ g: UIPinchGestureRecognizer) {
        if g.state == .began {
            orbitVel = .zero
            orbitTransition = nil
            g.scale = 1
            onMove()
            return
        }
        guard g.state == .changed else { g.scale = 1; return }
        let rawScale = Float(g.scale)
        g.scale = 1
        if three {
            guard let s = gestureEngine.pinch(scale: rawScale, touches: g.numberOfTouches) else { return }
            zoom(by: s, at: g.location(in: self))
            setNeedsDisplay()
            return
        }
        zoom(by: rawScale, at: g.location(in: self))
        setNeedsDisplay()
    }

    @objc private func panned(_ g: UIPanGestureRecognizer) {
        let now = CACurrentMediaTime()
        if g.state == .began {
            becomeFirstResponder()
            orbitVel = .zero
            orbitTransition = nil
            lastPanTime = now
            onMove()
            if three {
                gestureEngine.begin(touches: g.numberOfTouches, now: now)
                g.setTranslation(.zero, in: self)
                return
            }
        }
        let t = g.translation(in: self)
        g.setTranslation(.zero, in: self)
        if three {
            if g.state == .ended || g.state == .cancelled {
                let v = g.velocity(in: self)
                let coast = gestureEngine.end(
                    velocity: SIMD2(Float(v.x), Float(v.y)),
                    reduceMotion: UIAccessibility.isReduceMotionEnabled,
                    now: now
                )
                if simd_length(coast) > OrbitGestureEngine.stopInertiaSpeed {
                    orbitVel = coast
                    run()
                }
                return
            }
            let dt = Float(max(now - lastPanTime, 1.0 / 240.0))
            lastPanTime = now
            let m = SIMD2(Float(t.x), Float(t.y))
            switch gestureEngine.pan(delta: m, touches: g.numberOfTouches, dt: dt, now: now) {
            case .none:
                break
            case .orbit(let d):
                var o = renderer.orbit
                o.spin(d, Self.orbitSensitivity)
                renderer.orbit = o
                setNeedsDisplay()
            case .pan(let d):
                var o = renderer.orbit
                o.move(d, o.unit(Float(bounds.height)))
                renderer.orbit = o
                setNeedsDisplay()
            }
            return
        }
        renderer.off += SIMD2(Float(t.x), Float(t.y))
        if g.state == .began { fling = .zero }
        if g.state == .ended && !UIAccessibility.isReduceMotionEnabled {
            let v = g.velocity(in: self)
            fling = SIMD2(Float(v.x), Float(v.y))
            run()
        }
        setNeedsDisplay()
    }

    @objc private func tapped(_ g: UITapGestureRecognizer) {
        onMove()
        if three {
            fitCurrent(animated: true)
            return
        }
        if renderer.scale > fit * 1.5 { refit() } else { zoom(by: 3, at: g.location(in: self)) }
        setNeedsDisplay()
    }

    // where on the board a point of the view lands (micrometres), and on
    // which face's layers in 3D (the face toward the viewer)
    private func board(_ p: CGPoint) -> (SIMD2<Float>, [Int]?)? {
        guard three else {
            return ((SIMD2(Float(p.x), Float(p.y)) - renderer.off) / renderer.scale, nil)
        }
        let w = Float(bounds.width), h = Float(bounds.height)
        let inv = renderer.orbit.mvp(w / h).inverse
        let n = SIMD2(Float(p.x) / w * 2 - 1, 1 - Float(p.y) / h * 2)
        func at(_ z: Float) -> SIMD3<Float> { let q = inv * SIMD4(n.x, n.y, z, 1); return SIMD3(q.x, q.y, q.z) / q.w }
        let a = at(0), b = at(1)
        let above = renderer.orbit.eye.z > renderer.thick / 2
        let z = above ? renderer.thick + 40 : -40
        guard abs(b.z - a.z) > 1e-6 else { return nil }
        let t = (z - a.z) / (b.z - a.z)
        guard t > 0 else { return nil }
        let q = a + (b - a) * t
        return (SIMD2(q.x, q.y), above ? PlotRenderer.top : PlotRenderer.bottom)
    }

    // a long press on the board: where in the file's mm (2D views only)
    @objc private func held(_ g: UILongPressGestureRecognizer) {
        guard g.state == .began else { return }
        hold(at: g.location(in: self))
    }

    func hold(at p: CGPoint) {
        guard !three, !chunks.isEmpty else { return }
        UIImpactFeedbackGenerator(style: .medium, view: self).impactOccurred()
        report(p, onHold)
    }

    // the pins: thumb-sized buttons on the plot's own transform, moved
    // whenever the camera moves (setNeedsDisplay), no redraw of the plot
    func setPins(_ ps: [DrawingPin]) {
        guard ps != pins else { return }
        pins = ps
        let ids = Set(ps.map { $0.id })
        for (id, v) in pinViews where !ids.contains(id) { v.removeFromSuperview(); pinViews[id] = nil }
        for p in ps where pinViews[p.id] == nil {
            let b = UIButton(type: .custom)
            b.frame = CGRect(x: 0, y: 0, width: 44, height: 44)
            let box = UIView(frame: CGRect(x: 11, y: 11, width: 22, height: 22))
            box.isUserInteractionEnabled = false
            box.tag = 1
            let n = UILabel(frame: box.bounds)
            n.font = .systemFont(ofSize: 11, weight: .bold)
            n.textColor = .white
            n.textAlignment = .center
            n.tag = 2
            box.addSubview(n)
            b.addSubview(box)
            b.accessibilityIdentifier = "pin-" + p.id
            b.addAction(UIAction { [weak self] _ in self?.onPin(p.id) }, for: .touchUpInside)
            addSubview(b)
            pinViews[p.id] = b
        }
        for p in ps {
            guard let b = pinViews[p.id], let box = b.viewWithTag(1), let n = box.viewWithTag(2) as? UILabel else { continue }
            box.backgroundColor = tintColor.withAlphaComponent(p.draft ? 0.4 : 1)
            box.layer.borderColor = UIColor.white.cgColor
            box.layer.borderWidth = 1.5
            n.text = p.text
            b.accessibilityLabel = p.label
        }
        layoutPins()
    }

    private func layoutPins() {
        for p in pins {
            guard let b = pinViews[p.id] else { continue }
            b.isHidden = three
            let x = CGFloat(Float(p.x) * 1000 * renderer.scale + renderer.off.x)
            let y = CGFloat(Float(p.y) * 1000 * renderer.scale + renderer.off.y)
            b.center = CGPoint(x: x, y: y)
        }
    }

    override func setNeedsDisplay() {
        super.setNeedsDisplay()
        guard renderer != nil else { return }
        layoutPins()
    }

    @objc private func picked(_ g: UITapGestureRecognizer) {
        report(g.location(in: self), onPress)
    }

    private func report(_ p: CGPoint, _ to: (PlotHit?, SIMD2<Double>) -> Void) {
        guard !chunks.isEmpty, let (q, face) = board(p) else { return }
        to(hit(q, face), SIMD2(Double(q.x), Double(q.y)) / 1000)
    }

    // the piece under a point: one the finger is on before one it is near, then the smallest
    private func hit(_ q: SIMD2<Float>, _ face: [Int]?) -> PlotHit? {
        let tol = three ? Self.tap * renderer.orbit.unit(Float(bounds.height)) : Self.tap / renderer.scale
        var best: (hit: PlotHit, on: Bool, area: Float, layer: Int)?
        for (ci, c) in chunks.enumerated() where renderer.shown(c.layer) && face?.contains(c.layer) != false {
            for piece in c.pieces {
                let b = piece.box
                guard q.x >= b.x - tol, q.x <= b.z + tol, q.y >= b.y - tol, q.y <= b.w + tol else { continue }
                let away = c.distance(piece, q.x, q.y)
                guard away <= tol else { continue }
                let on = away <= tol / 4, area = max(b.z - b.x, 1) * max(b.w - b.y, 1)
                if let held = best, held.on != on ? held.on : held.area < area || (held.area == area && held.layer > c.layer) { continue }
                best = (PlotHit(at: ci, idx: piece.info), on, area, c.layer)
            }
        }
        return best?.hit
    }

    private func run() {
        guard link == nil else { return }
        lastTick = CACurrentMediaTime()
        let l = CADisplayLink(target: self, selector: #selector(tick))
        l.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
        l.add(to: .main, forMode: .common)
        link = l
    }

    @objc private func tick() {
        let now = CACurrentMediaTime()
        let dt = Float(min(max(now - lastTick, 0), 0.1))
        lastTick = now
        var busy = false
        if let t0 = fadeFrom {
            let f = Float(min(1, Date().timeIntervalSince(t0) * 1000 / Self.fadeMs))
            renderer.fade = f
            if f >= 1 { fadeFrom = nil } else { busy = true }
        }
        if renderer.fading(now) { busy = true }
        if simd_length(fling) > 8 {
            renderer.off += fling * dt
            fling *= pow(0.004, dt)
            busy = true
        } else {
            fling = .zero
        }
        if let tr = planeTransition {
            let (pose, done) = tr.sample(at: now)
            renderer.scale = pose.scale
            renderer.off = pose.off
            if done { planeTransition = nil } else { busy = true }
        }
        if let tr = orbitTransition {
            let (sampled, done) = tr.sample(at: now)
            renderer.orbit = sampled
            if done { orbitTransition = nil } else { busy = true }
        } else if simd_length(orbitVel) > OrbitGestureEngine.stopInertiaSpeed {
            var o = renderer.orbit
            o.spin(orbitVel * dt, Self.orbitSensitivity)
            renderer.orbit = o
            orbitVel *= pow(0.002, dt)
            busy = true
        } else {
            orbitVel = .zero
        }
        setNeedsDisplay()
        if !busy {
            link?.invalidate()
            link = nil
        }
    }

    override func willMove(toWindow next: UIWindow?) {
        super.willMove(toWindow: next)
        guard next == nil else { return }
        savePose()
        link?.invalidate()
        link = nil
    }
}

extension PlotCanvas: UIGestureRecognizerDelegate {
    // Allow simultaneous pinch + pan ONLY among PlotCanvas's own gesture recognizers;
    // never share touches with parent ScrollViews, sheets, or UINavigationController's interactive pop.
    func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
        other.view === self
    }

    // Ensure 1-finger orbit/pan inside the 3D canvas always wins over parent drawers, sheets, or edge-pop gestures.
    func gestureRecognizer(_ g: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool {
        if g === panGesture && other.view !== self { return true }
        return false
    }
}
