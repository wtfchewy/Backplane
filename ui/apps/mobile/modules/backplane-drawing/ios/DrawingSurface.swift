import UIKit

/// A drawing and what it says to JavaScript. It knows nothing of Expo, so it compiles alone.
final class DrawingSurface: UIView {
    var emit: (String, [String: Any]) -> Void = { _, _ in }
    private let canvas = PlotCanvas(canvas: .zero)
    private var feed: PlotFeed?
    private var palette = Palette()
    private var parts: PartsFrame?
    private var epochs = 0

    override init(frame: CGRect) {
        super.init(frame: frame)
        guard let canvas else { return }
        feed = PlotFeed { [weak self] in self?.show($0) }
        addSubview(canvas)
        canvas.onPress = { [weak self] hit, at in self?.emit("onPick", Self.place(hit, at)) }
        canvas.onHold = { [weak self] hit, at in self?.emit("onHold", Self.place(hit, at)) }
        canvas.onMove = { [weak self] in self?.emit("onMove", [:]) }
        canvas.onPin = { [weak self] id in self?.emit("onPin", ["id": id]) }
    }

    required init?(coder: NSCoder) { nil }

    deinit { feed?.close() }

    override func layoutSubviews() {
        super.layoutSubviews()
        place()
    }

    /// How much of the view controls cover at its top and bottom.
    var covered: (top: CGFloat, bottom: CGFloat) = (0, 0) {
        didSet { if covered != oldValue { place() } }
    }

    /// The canvas goes past the edge with less over it, so its middle is the middle of what is free.
    private func place() {
        guard let canvas else { return }
        let (top, bottom) = covered
        canvas.covered = max(top, bottom)
        canvas.frame = CGRect(
            x: 0, y: min(top - bottom, 0), width: bounds.width, height: bounds.height + abs(top - bottom))
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        guard window != nil else { return }
        emit("onReady", ["metal": canvas != nil])
    }

    private static func place(_ hit: PlotHit?, _ at: SIMD2<Double>) -> [String: Any] {
        ["x": at.x, "y": at.y, "at": hit?.at ?? -1, "idx": hit?.idx ?? -1]
    }

    // Frames

    func draw(_ frame: Data, hub: Int, source: String, palette: Palette) {
        self.palette = palette
        feed?.take(frame, hub: hub, source: source)
    }

    func showKept(_ source: String, keys: [String]) { feed?.showKept(source, keys: keys) }

    private func show(_ drawn: Drawn) {
        guard let canvas else { return }
        switch drawn {
        case .plot(let f):
            canvas.show(f, palette: palette)
            var colors: [Int: UInt32] = [:]
            for c in f.chunks where colors[c.layer] == nil { colors[c.layer] = c.color }
            emit("onPlot", ["key": f.key, "note": f.note, "warn": f.warn, "layers": colors.flatMap { [$0.key, Int($0.value)] }])
        case .model(let key, let mesh):
            canvas.showMesh(mesh, key: key)
            parts = nil
            canvas.showParts(nil)
            let bodies = mesh.bodies.map { ["id": $0.id, "color": Int($0.color), "rest": $0.name == PlotMesh.restName] as [String: Any] }
            emit("onModel", ["key": key, "bodies": bodies])
        case .parts(let key, .start(let of, let rev)):
            epochs += 1
            parts = PartsFrame(key: key, rev: rev, of: of, epoch: epochs)
            canvas.showParts(parts)
            emit("onParts", ["done": 0, "of": of])
        case .parts(let key, .part(var group, let done)):
            guard var held = parts, held.key == key else { return }
            group.at = CACurrentMediaTime()
            held.groups.append(group)
            held.done = done
            parts = held
            canvas.showParts(held)
            emit("onParts", ["done": done, "of": held.of])
        case .failed(let what):
            emit("onFailure", ["what": what])
        }
    }

    // How it is drawn

    func setSolid(_ solid: Bool) { canvas?.renderer.three = solid }
    func setGround(plot: Int, top: Int, bottom: Int) {
        canvas?.setGround(plot: UInt32(plot), top: UInt32(top), bottom: UInt32(bottom))
    }
    func setPalette(_ palette: Palette) { self.palette = palette; canvas?.setPalette(palette) }
    func setLayers(off: Int, dim: Int, lift: Int) {
        canvas?.setLayers(off: UInt32(truncatingIfNeeded: off), dim: UInt32(truncatingIfNeeded: dim), lift: lift)
    }
    func setLook(shading: Int, ortho: Bool, hidden: [Int]) {
        canvas?.setShadingMode(CADShadingMode(rawValue: shading) ?? .shaded)
        canvas?.setOrtho(ortho)
        canvas?.setHiddenBodies(Set(hidden))
    }
    func setPins(_ pins: [DrawingPin]) { canvas?.setPins(pins) }
    /// Pairs of a chunk's place in the plot and a piece's number in it.
    func light(_ pieces: [Int]) {
        canvas?.light(stride(from: 0, to: pieces.count - 1, by: 2).map { (pieces[$0], pieces[$0 + 1]) })
    }

    // Camera

    func zoom(to box: [Double]) { canvas?.zoom(to: box) }
    func zoomToLit() { canvas?.zoomToLit() }
    func fit() { canvas?.fitCurrent() }
    func look(from preset: String) {
        if let preset = CameraPreset(rawValue: preset) { canvas?.applyPreset(preset) }
    }
}
