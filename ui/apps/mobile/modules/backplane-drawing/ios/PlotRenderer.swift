import MetalKit
import simd

// The board viewer: a plot on the GPU. A plot is uploaded once; panning,
// zooming and orbiting only move a transform, so every frame costs the
// same however big the board. Frames are drawn on demand: while a finger
// moves, a fade runs or a fling coasts, and never otherwise.

private struct Uniforms {
    var size: SIMD2<Float>
    var off: SIMD2<Float>
    var scale: Float
    var fade: Float
    var z: Float = 0
    var focal: Float = 0
    var color: SIMD4<Float>
    var mvp = matrix_identity_float4x4
    var light = SIMD4<Float>(0, 0, 1, 0)
    var eye = SIMD4<Float>(0, 0, 0, 0)
    var right = SIMD4<Float>(1, 0, 0, 0)
    var up = SIMD4<Float>(0, 0, 1, 0)
    var forward = SIMD4<Float>(0, 1, 0, 0)
    var thermal = SIMD4<Float>(0, 25, 0, 0)
}

// one layer's share of the buffers: capsules and fill vertices, the chunks
// already shown first, then those fading in
private struct LayerDraw {
    var layer: Int
    var color: SIMD4<Float>
    var caps: Range<Int>
    var freshCaps: Range<Int>
    var tris: Range<Int>
    var freshTris: Range<Int>
}

/// A colour and an opacity for each layer of a plot. A colour under 0 is the chunk's own, and so is an opacity over 1.
struct Palette: Equatable {
    var rgb: [Int] = []
    var alpha: [Double] = []

    func color(_ c: PlotChunk) -> SIMD4<Float> {
        var rgb = c.color, alpha = c.alpha
        if !c.own, self.rgb.indices.contains(c.layer), self.rgb[c.layer] >= 0 {
            rgb = UInt32(self.rgb[c.layer])
            if self.alpha.indices.contains(c.layer), self.alpha[c.layer] <= 1 { alpha = Float(self.alpha[c.layer]) }
        }
        let (r, g, b) = channels(rgb)
        return SIMD4(r, g, b, alpha)
    }
}

/// 0xRRGGBB as sRGB channels, 0 to 1.
func channels(_ c: UInt32) -> (Float, Float, Float) {
    (Float((c >> 16) & 255) / 255, Float((c >> 8) & 255) / 255, Float(c & 255) / 255)
}

@MainActor
final class PlotRenderer: NSObject, MTKViewDelegate {
    let device: MTLDevice
    private let queue: MTLCommandQueue
    private let lib: MTLLibrary
    private var pipes: [String: MTLRenderPipelineState] = [:]
    private let plain, stencilWrite, stencilCover, depthRead, depthWrite, depthStencilWrite, depthStencilCover: MTLDepthStencilState
    private var capBuf, triBuf, meshBuf, colorBuf, edgeBuf, slabBuf, colorSlab: MTLBuffer?
    private var layers: [LayerDraw] = []
    private var meshCount = 0
    private var edgeCount = 0
    private(set) var meshBodies: [MeshBody] = []
    var hiddenBodies: Set<Int> = []
    var shadingMode: CADShadingMode = .shaded
    // the parts: one buffer that grows by appending, a range per arrived group (never the board's buffer)
    private var partBuf, partColors: MTLBuffer?
    private var partCapacity = 0     // vertices
    private var partCount = 0        // vertices held
    private var partRanges: [(start: Int, count: Int, at: Double)] = []
    private var partEpoch = -1
    private struct Light { let layer: Int; let color: SIMD4<Float>; let caps: MTLBuffer?; let capCount: Int; let tris: MTLBuffer?; let triCount: Int }
    private var lights: [Light] = []
    private var slabCount = 0
    private var cov, stencil, depth, msColor, msDepth, msCov, msStencil: MTLTexture?
    // the model's multisampling (4x where the GPU has it)
    private let samples: Int
    var bg = SIMD4<Float>(0, 0, 0, 1)
    // the 3D viewers' gradient, sRGB 0 to 1
    var ground = (top: SIMD4<Float>(0, 0, 0, 1), bottom: SIMD4<Float>(0, 0, 0, 1))
    private struct Ground { var top: SIMD4<Float>; var bottom: SIMD4<Float>; var size: SIMD2<Float> }
    // the gradient under the model, first in a pass that clears (no depth test, no depth write)
    private func drawGround(_ e: MTLRenderCommandEncoder, _ w: Int, _ h: Int, samples n: Int) {
        var g = Ground(top: ground.top, bottom: ground.bottom, size: SIMD2(Float(w), Float(h)))
        e.setRenderPipelineState(pipe("quad_v", "ground_f", cov: false, three: true, samples: n))
        e.setDepthStencilState(plain)
        e.setFragmentBytes(&g, length: MemoryLayout<Ground>.stride, index: 0)
        e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
    }
    // the colours of the plot's layers; a layer it leaves out keeps its chunks' own
    var palette = Palette()
    // the layers the person turned off, a bit each
    var hiddenLayers: UInt32 = 0
    func shown(_ layer: Int) -> Bool { layer < 0 || layer > 31 || (hiddenLayers >> UInt32(layer)) & 1 == 0 }
    // the layer focus: layers drawn at a quarter, a bit
    // each, and the active one, drawn after the rest (255 none)
    var dimLayers: UInt32 = 0
    var liftLayer = 255
    func dimmed(_ layer: Int) -> Bool { layer >= 0 && layer <= 31 && (dimLayers >> UInt32(layer)) & 1 == 1 }
    private func tint(_ l: LayerDraw) -> SIMD4<Float> {
        var c = l.color
        if dimmed(l.layer) { c.w *= 0.25 }
        return c
    }
    // 2D view: pixels per micrometre and where 0,0 lands, in points
    var scale: Float = 0.01
    var off = SIMD2<Float>(0, 0)
    var fade: Float = 1
    // 3D
    var three = false
    var orbit = Orbit()
    var thermal = SIMD4<Float>(0, 25, 0, 0)
    var thick: Float = 1600
    // the layers seen from each side of a board, in paint order (the hub's board::LAYERS)
    static let top = [12, 13, 14, 15, 16, 22, 23, 24]
    static let bottom = [5, 13, 4, 2, 3, 22, 23, 24]

    private static var compiled: MTLLibrary?

    private static func library(_ d: MTLDevice) -> MTLLibrary? {
        if let l = compiled { return l }
        do {
            compiled = try d.makeLibrary(source: PlotShaders.source, options: nil)
        } catch {
            NSLog("plot shaders: %@", "\(error)")
        }
        return compiled
    }

    init?(view: MTKView) {
        guard let d = MTLCreateSystemDefaultDevice(), let q = d.makeCommandQueue(), let l = Self.library(d) else { return nil }
        device = d
        queue = q
        lib = l
        view.device = d
        view.colorPixelFormat = .bgra8Unorm
        samples = [4, 2].first { d.supportsTextureSampleCount($0) } ?? 1
        func ds(_ f: (MTLDepthStencilDescriptor) -> Void) -> MTLDepthStencilState { let x = MTLDepthStencilDescriptor(); f(x); return d.makeDepthStencilState(descriptor: x)! }
        // nonzero winding: counter-clockwise triangles count up, others down
        func windUp(_ x: MTLDepthStencilDescriptor) {
            let up = MTLStencilDescriptor(), down = MTLStencilDescriptor()
            up.depthStencilPassOperation = .incrementWrap
            down.depthStencilPassOperation = .decrementWrap
            x.frontFaceStencil = up
            x.backFaceStencil = down
        }
        // cover where the count is not zero, and zero it again
        func cover(_ x: MTLDepthStencilDescriptor) {
            let s = MTLStencilDescriptor()
            s.stencilCompareFunction = .notEqual
            s.depthStencilPassOperation = .zero
            x.frontFaceStencil = s
            x.backFaceStencil = s
        }
        plain = ds { _ in }
        stencilWrite = ds(windUp)
        stencilCover = ds(cover)
        depthRead = ds { $0.depthCompareFunction = .lessEqual }
        depthWrite = ds { $0.depthCompareFunction = .less; $0.isDepthWriteEnabled = true }
        depthStencilWrite = ds { $0.depthCompareFunction = .lessEqual; windUp($0) }
        depthStencilCover = ds { $0.depthCompareFunction = .lessEqual; cover($0) }
        super.init()
    }

    // a pipeline: vertex and fragment functions, the target (coverage or
    // the frame), writing or not, blending by max (coverage) or over; in 3D
    // with depth
    private func pipe(_ v: String, _ f: String, cov: Bool, write: Bool = true, three: Bool, samples n: Int = 1) -> MTLRenderPipelineState {
        let key = "\(v)|\(f)|\(cov)|\(write)|\(three)|\(n)"
        if let p = pipes[key] { return p }
        let p = MTLRenderPipelineDescriptor()
        p.vertexFunction = lib.makeFunction(name: v)
        p.fragmentFunction = lib.makeFunction(name: f)
        let c = p.colorAttachments[0]!
        c.pixelFormat = cov ? .r8Unorm : .bgra8Unorm
        c.writeMask = write ? .all : []
        if write && f != "mesh_f" {  // mesh_fa blends
            c.isBlendingEnabled = true
            if cov {
                c.rgbBlendOperation = .max
                c.alphaBlendOperation = .max
                c.sourceRGBBlendFactor = .one
                c.destinationRGBBlendFactor = .one
                c.sourceAlphaBlendFactor = .one
                c.destinationAlphaBlendFactor = .one
            } else {
                c.sourceRGBBlendFactor = .one
                c.sourceAlphaBlendFactor = .one
                c.destinationRGBBlendFactor = .oneMinusSourceAlpha
                c.destinationAlphaBlendFactor = .oneMinusSourceAlpha
            }
        }
        if n > 1 && !cov {
            // the model's multisampled pass: depth, no stencil
            p.rasterSampleCount = n
            p.depthAttachmentPixelFormat = .depth32Float
        } else if cov && n > 1 && !three {
            // 2D coverage pass with hardware MSAA: crisp anti-aliased polygon fills (pads, zones, symbols)
            p.rasterSampleCount = n
            p.stencilAttachmentPixelFormat = .stencil8
        } else if three {
            p.depthAttachmentPixelFormat = .depth32Float_stencil8
            p.stencilAttachmentPixelFormat = .depth32Float_stencil8
        } else if cov {
            p.stencilAttachmentPixelFormat = .stencil8
        }
        let s = try! device.makeRenderPipelineState(descriptor: p)
        pipes[key] = s
        return s
    }

    private func buffer(_ a: [Float]) -> MTLBuffer? {
        a.isEmpty ? nil : device.makeBuffer(bytes: a, length: a.count * 4, options: .storageModeShared)
    }

    // a plot's chunks into two buffers, layer by layer (the hub sends them
    // in paint order)
    func load(_ chunks: [PlotChunk], fresh: Set<Int>) {
        var caps: [Float] = [], tris: [Float] = []
        caps.reserveCapacity(chunks.reduce(0) { $0 + $1.caps.count })
        tris.reserveCapacity(chunks.reduce(0) { $0 + $1.tris.count })
        var out: [LayerDraw] = []
        var i = 0
        while i < chunks.count {
            let first = chunks[i]
            var j = i
            while j < chunks.count, chunks[j].layer == first.layer, chunks[j].own == first.own,
                  !first.own || (chunks[j].color == first.color && chunks[j].alpha == first.alpha) { j += 1 }
            let c0 = caps.count / 5, t0 = tris.count / 2
            for k in i..<j where !fresh.contains(k) { caps += chunks[k].caps; tris += chunks[k].tris }
            let c1 = caps.count / 5, t1 = tris.count / 2
            for k in i..<j where fresh.contains(k) { caps += chunks[k].caps; tris += chunks[k].tris }
            out.append(LayerDraw(layer: first.layer,
                color: palette.color(first),
                caps: c0..<c1, freshCaps: c1..<(caps.count / 5), tris: t0..<t1, freshTris: t1..<(tris.count / 2)))
            i = j
        }
        capBuf = buffer(caps)
        triBuf = buffer(tris)
        layers = out
    }

    func load(mesh m: PlotMesh?) {
        guard let m, !m.colors.isEmpty else {
            meshBuf = nil; colorBuf = nil; edgeBuf = nil; meshCount = 0; edgeCount = 0; meshBodies = []
            return
        }
        meshBuf = buffer(m.verts)
        colorBuf = device.makeBuffer(bytes: m.colors, length: m.colors.count * 4, options: .storageModeShared)
        edgeBuf = buffer(m.edges)
        meshCount = m.colors.count
        edgeCount = m.edges.count / 6
        meshBodies = m.bodies
    }

    /// The parts held: groups past the ones already in the buffer are appended; another epoch (the parts started again) starts over.
    func load(parts p: PartsFrame?) {
        guard let p else { partRanges = []; partCount = 0; partEpoch = -1; return }
        if p.epoch != partEpoch || p.groups.count < partRanges.count { partRanges = []; partCount = 0; partEpoch = p.epoch }
        for g in p.groups[partRanges.count...] where g.count > 0 {
            let need = partCount + g.count
            if need > partCapacity {
                let cap = max(need, partCapacity * 2, 4096)
                let nb = device.makeBuffer(length: cap * 24, options: .storageModeShared)
                let nc = device.makeBuffer(length: cap * 4, options: .storageModeShared)
                if let nb, let nc {
                    if let partBuf, let partColors, partCount > 0 {
                        memcpy(nb.contents(), partBuf.contents(), partCount * 24)
                        memcpy(nc.contents(), partColors.contents(), partCount * 4)
                    }
                    partBuf = nb; partColors = nc; partCapacity = cap
                } else { return }
            }
            g.verts.withUnsafeBytes { _ = memcpy(partBuf!.contents() + partCount * 24, $0.baseAddress!, g.verts.count * 4) }
            g.colors.withUnsafeBytes { _ = memcpy(partColors!.contents() + partCount * 4, $0.baseAddress!, g.count * 4) }
            partRanges.append((partCount, g.count, g.at))
            partCount = need
        }
        // groups with no triangles still take their place in the order
        while partRanges.count < p.groups.count { partRanges.append((partCount, 0, p.groups[partRanges.count].at)) }
    }

    /// Whether some part is still fading in at `now` (the display link runs while so)
    func fading(_ now: Double) -> Bool { partRanges.contains { $0.count > 0 && now - $0.at < PartFade.ms / 1000 } }

    // the board as a plain slab (before its model arrives)
    func slab(_ box: [Float], color: UInt32) {
        guard box.count == 4 else { slabBuf = nil; slabCount = 0; return }
        let (x0, y0, x1, y1, z0, z1) = (box[0], box[1], box[2], box[3], Float(0), thick)
        let p: [SIMD3<Float>] = [SIMD3(x0, y0, z0), SIMD3(x1, y0, z0), SIMD3(x1, y1, z0), SIMD3(x0, y1, z0),
                                 SIMD3(x0, y0, z1), SIMD3(x1, y0, z1), SIMD3(x1, y1, z1), SIMD3(x0, y1, z1)]
        let faces = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]
        var v: [Float] = [], c: [UInt32] = []
        for f in faces {
            let n = simd_normalize(simd_cross(p[f[1]] - p[f[0]], p[f[2]] - p[f[0]]))
            for k in [0, 1, 2, 0, 2, 3] { let q = p[f[k]]; v += [q.x, q.y, q.z, n.x, n.y, n.z]; c.append(color) }
        }
        slabBuf = buffer(v)
        colorSlab = device.makeBuffer(bytes: c, length: c.count * 4, options: .storageModeShared)
        slabCount = c.count
    }

    // the pieces lit up over everything else, a group for each layer
    func highlight(_ pieces: [(PlotChunk, PlotChunk.Piece)]) {
        lights = Dictionary(grouping: pieces) { $0.0.layer }.sorted { $0.key < $1.key }.map { layer, found in
            let caps = found.flatMap { c, p in c.caps[(p.caps.lowerBound * 5)..<(p.caps.upperBound * 5)] }
            let tris = found.flatMap { c, p in c.tris[(p.tris.lowerBound * 6)..<(p.tris.upperBound * 6)] }
            var color = palette.color(found[0].0)
            color.w = 1
            return Light(layer: layer, color: color, caps: buffer(caps), capCount: caps.count / 5, tris: buffer(tris), triCount: tris.count / 2)
        }
    }

    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {
        cov = nil
    }

    private func targets(_ w: Int, _ h: Int) {
        if let c = cov, c.width == w, c.height == h { return }
        func tex(_ f: MTLPixelFormat, _ u: MTLTextureUsage, _ m: MTLStorageMode, samples n: Int = 1) -> MTLTexture? {
            let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: f, width: w, height: h, mipmapped: false)
            d.usage = u
            d.storageMode = m
            if n > 1 {
                d.textureType = .type2DMultisample
                d.sampleCount = n
            }
            return device.makeTexture(descriptor: d)
        }
        cov = tex(.r8Unorm, [.renderTarget, .shaderRead], .private)
        stencil = tex(.stencil8, .renderTarget, .memoryless)
        depth = tex(.depth32Float_stencil8, .renderTarget, .private)
        if samples > 1 {
            msColor = tex(.bgra8Unorm, .renderTarget, .memoryless, samples: samples)
            msDepth = tex(.depth32Float, .renderTarget, .memoryless, samples: samples)
            msCov = tex(.r8Unorm, .renderTarget, .memoryless, samples: samples)
            msStencil = tex(.stencil8, .renderTarget, .memoryless, samples: samples)
        }
    }

    private func frame(_ cb: MTLCommandBuffer, _ t: MTLTexture, clear: Bool, depth d: Bool, depthLoad: Bool = false, _ f: (MTLRenderCommandEncoder) -> Void) {
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = t
        pass.colorAttachments[0].loadAction = clear ? .clear : .load
        pass.colorAttachments[0].clearColor = MTLClearColor(red: Double(bg.x), green: Double(bg.y), blue: Double(bg.z), alpha: 1)
        pass.colorAttachments[0].storeAction = .store
        if d {
            pass.depthAttachment.texture = depth
            pass.depthAttachment.loadAction = .clear
            pass.depthAttachment.clearDepth = 1
            pass.depthAttachment.storeAction = .store
            pass.stencilAttachment.texture = depth
            pass.stencilAttachment.loadAction = .clear
            pass.stencilAttachment.storeAction = .store
        }
        if depthLoad {
            pass.depthAttachment.texture = depth
            pass.depthAttachment.loadAction = .load
            pass.depthAttachment.storeAction = .dontCare
            pass.stencilAttachment.texture = depth
            pass.stencilAttachment.loadAction = .load
            pass.stencilAttachment.storeAction = .dontCare
        }
        guard let e = cb.makeRenderCommandEncoder(descriptor: pass) else { return }
        f(e)
        e.endEncoding()
    }

    // one layer's coverage (fills by stencil, then capsules), laid over the frame
    private func layer(_ cb: MTLCommandBuffer, _ drawable: MTLTexture, _ u: inout Uniforms, color: SIMD4<Float>,
                       caps: [(MTLBuffer?, Range<Int>, Float)], tris: [(MTLBuffer?, Range<Int>, Float)]) {
        let useMsaa2D = !three && samples > 1 && msCov != nil && msStencil != nil
        let covSamples = useMsaa2D ? samples : 1
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = useMsaa2D ? msCov : cov
        pass.colorAttachments[0].resolveTexture = useMsaa2D ? cov : nil
        pass.colorAttachments[0].loadAction = .clear
        pass.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        pass.colorAttachments[0].storeAction = useMsaa2D ? .multisampleResolve : .store
        if three {
            pass.depthAttachment.texture = depth
            pass.depthAttachment.loadAction = .load
            pass.depthAttachment.storeAction = .store
            pass.stencilAttachment.texture = depth
        } else {
            pass.stencilAttachment.texture = useMsaa2D ? msStencil : stencil
        }
        pass.stencilAttachment.loadAction = .clear
        pass.stencilAttachment.storeAction = three ? .store : .dontCare
        guard let e = cb.makeRenderCommandEncoder(descriptor: pass) else { return }
        e.setFrontFacing(.counterClockwise)
        e.setCullMode(.none)
        let fillV = three ? "fill3_v" : "fill_v", capV = three ? "cap3_v" : "cap_v"
        for (b, r, f) in tris where !r.isEmpty && b != nil {
            u.fade = f
            e.setVertexBuffer(b, offset: r.lowerBound * 8, index: 0)
            e.setVertexBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 1)
            e.setFragmentBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 1)
            e.setRenderPipelineState(pipe(fillV, "fill_f", cov: true, write: false, three: three, samples: covSamples))
            e.setDepthStencilState(three ? depthStencilWrite : stencilWrite)
            e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: r.count)
            e.setRenderPipelineState(pipe(fillV, "fill_f", cov: true, three: three, samples: covSamples))
            e.setDepthStencilState(three ? depthStencilCover : stencilCover)
            e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: r.count)
        }
        e.setRenderPipelineState(pipe(capV, "cap_f", cov: true, three: three, samples: covSamples))
        e.setDepthStencilState(three ? depthRead : plain)
        for (b, r, f) in caps where !r.isEmpty && b != nil {
            u.fade = f
            e.setVertexBuffer(b, offset: r.lowerBound * 20, index: 0)
            e.setVertexBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 1)
            e.setFragmentBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 1)
            e.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: r.count)
        }
        e.endEncoding()
        frame(cb, drawable, clear: false, depth: false) { q in
            u.color = color
            q.setRenderPipelineState(pipe("quad_v", "quad_f", cov: false, three: false))
            q.setFragmentTexture(cov, index: 0)
            q.setFragmentBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 1)
            q.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        }
    }

    private func draws(_ l: LayerDraw) -> ([(MTLBuffer?, Range<Int>, Float)], [(MTLBuffer?, Range<Int>, Float)]) {
        ([(capBuf, l.caps, 1), (capBuf, l.freshCaps, fade)], [(triBuf, l.tris, 1), (triBuf, l.freshTris, fade)])
    }

    private func light(_ cb: MTLCommandBuffer, _ t: MTLTexture, _ u: inout Uniforms, _ l: Light, color: SIMD4<Float>) {
        layer(cb, t, &u, color: color, caps: [(l.caps, 0..<l.capCount, 1)], tris: [(l.tris, 0..<l.triCount, 1)])
    }

    // what is lit on a model: white, or the accent blue where white would only fade it away
    private var accent: SIMD4<Float> {
        0.299 * ground.top.x + 0.587 * ground.top.y + 0.114 * ground.top.z > 0.5 ? SIMD4(0.114, 0.435, 0.839, 1) : SIMD4(1, 1, 1, 0.8)
    }

    // the rest of a plot recedes behind what is lit: the background laid over it
    private func veil(_ cb: MTLCommandBuffer, _ t: MTLTexture, _ u: inout Uniforms) {
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = cov
        pass.colorAttachments[0].loadAction = .clear
        pass.colorAttachments[0].clearColor = MTLClearColor(red: 1, green: 1, blue: 1, alpha: 1)
        pass.colorAttachments[0].storeAction = .store
        cb.makeRenderCommandEncoder(descriptor: pass)?.endEncoding()
        u.color = SIMD4(bg.x, bg.y, bg.z, 0.72)
        frame(cb, t, clear: false, depth: false) { q in
            q.setRenderPipelineState(pipe("quad_v", "quad_f", cov: false, three: false))
            q.setFragmentTexture(cov, index: 0)
            q.setFragmentBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 1)
            q.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        }
    }

    func draw(in view: MTKView) {
        guard let drawable = view.currentDrawable, let cb = queue.makeCommandBuffer() else { return }
        let w = Int(view.drawableSize.width), h = Int(view.drawableSize.height)
        guard w > 0, h > 0 else { return }
        targets(w, h)
        let k = Float(view.contentScaleFactor)
        // Compute 2D camera centre in Double so (p - camCenter) * scale stays float32-exact at 200x zoom
        let sPx = Double(scale) * Double(k)
        let camCenter = sPx > 0
            ? SIMD2<Float>(Float((Double(w) * 0.5 - Double(off.x) * Double(k)) / sPx),
                           Float((Double(h) * 0.5 - Double(off.y) * Double(k)) / sPx))
            : SIMD2<Float>(0, 0)
        var u = Uniforms(size: SIMD2(Float(w), Float(h)), off: camCenter, scale: scale * k, fade: 1, color: .zero)
        let t = drawable.texture
        if three {
            let lightBg: Float = (0.299 * ground.top.x + 0.587 * ground.top.y + 0.114 * ground.top.z) > 0.5 ? 1.0 : 0.0
            u.mvp = orbit.mvp(Float(w) / Float(h))
            u.focal = orbit.ortho
                ? (1 / max(orbit.unit(Float(h)), 1e-6))
                : (1 / tan(orbit.fov * .pi / 360) * Float(h) / 2)
            u.eye = SIMD4(orbit.eye, orbit.ortho ? 1.0 : 0.0)
            u.right = SIMD4(orbit.r, Float(shadingMode.rawValue))
            u.up = SIMD4(orbit.u, lightBg)
            u.forward = SIMD4(orbit.f, 0)
            u.thermal = thermal
            // the model (or a slab) with depth, then the faces' layers over it
            let useMesh = meshCount > 0
            let (mb, cbuf, mc) = useMesh ? (meshBuf, colorBuf, meshCount) : (slabBuf, colorSlab, slabCount)
            let isXray = useMesh && shadingMode == .xray
            let isWire = useMesh && shadingMode == .wire
            let isEdges = useMesh && shadingMode == .edges && edgeCount > 0 && edgeBuf != nil
            let meshFrag = isXray ? "mesh_fxray" : isWire ? "mesh_fwire" : "mesh_f"
            let modelDepthState = isXray ? plain : depthWrite
            let now = CACurrentMediaTime()
            var solidGroups = 0
            while solidGroups < partRanges.count, now - partRanges[solidGroups].at >= PartFade.ms / 1000 { solidGroups += 1 }
            let opaque = solidGroups < partRanges.count ? partRanges[solidGroups].start : partCount
            func drawEdges(_ e: MTLRenderCommandEncoder, _ ep: MTLRenderPipelineState) {
                guard isEdges, let eb = edgeBuf else { return }
                e.setFrontFacing(.counterClockwise)
                e.setCullMode(.none)
                e.setDepthStencilState(depthRead)
                e.setRenderPipelineState(ep)
                e.setVertexBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 1)
                e.setFragmentBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 1)
                if !hiddenBodies.isEmpty && !meshBodies.isEmpty {
                    for b in meshBodies where !hiddenBodies.contains(b.id) && b.edgeCount > 0 {
                        e.setVertexBuffer(eb, offset: b.edgeStart * 24, index: 0)
                        e.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: b.edgeCount)
                    }
                } else {
                    e.setVertexBuffer(eb, offset: 0, index: 0)
                    e.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: edgeCount)
                }
            }
            func model(_ e: MTLRenderCommandEncoder, _ p: MTLRenderPipelineState, _ ds: MTLDepthStencilState) {
                e.setFrontFacing(.counterClockwise)
                e.setCullMode(.none)
                e.setDepthStencilState(ds)
                e.setRenderPipelineState(p)
                e.setVertexBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 1)
                e.setFragmentBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 1)
                guard mc > 0, let mb, let cbuf else { return }
                e.setVertexBuffer(mb, offset: 0, index: 0)
                e.setVertexBuffer(cbuf, offset: 0, index: 2)
                if useMesh && !hiddenBodies.isEmpty && !meshBodies.isEmpty {
                    for b in meshBodies where !hiddenBodies.contains(b.id) && b.vertexCount > 0 {
                        e.drawPrimitives(type: .triangle, vertexStart: b.vertexStart, vertexCount: b.vertexCount)
                    }
                } else {
                    e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: mc)
                }
                // the parts that have finished fading (arrival order, so they are a prefix), with the opaque model
                if opaque > 0, let pb = partBuf, let pc = partColors {
                    e.setVertexBuffer(pb, offset: 0, index: 0)
                    e.setVertexBuffer(pc, offset: 0, index: 2)
                    e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: opaque)
                }
            }
            if samples > 1, let mcol = msColor, let mdep = msDepth {
                // multisampled and resolved into the frame; the layers test
                // against the model's depth drawn again single-sampled
                let pass = MTLRenderPassDescriptor()
                pass.colorAttachments[0].texture = mcol
                pass.colorAttachments[0].resolveTexture = t
                pass.colorAttachments[0].loadAction = .clear
                pass.colorAttachments[0].clearColor = MTLClearColor(red: Double(bg.x), green: Double(bg.y), blue: Double(bg.z), alpha: 1)
                pass.colorAttachments[0].storeAction = .multisampleResolve
                pass.depthAttachment.texture = mdep
                pass.depthAttachment.loadAction = .clear
                pass.depthAttachment.clearDepth = 1
                pass.depthAttachment.storeAction = .dontCare
                let ms = pipe("mesh_v", meshFrag, cov: false, three: true, samples: samples)
                let ems = isEdges ? pipe("edge3_v", "edge3_f", cov: false, three: true, samples: samples) : nil
                if let e = cb.makeRenderCommandEncoder(descriptor: pass) {
                    drawGround(e, w, h, samples: samples)
                    model(e, ms, modelDepthState)
                    if let ems { drawEdges(e, ems) }
                    e.endEncoding()
                }
                if !isXray && !isWire {
                    let dp = pipe("mesh_v", "mesh_f", cov: false, write: false, three: true)
                    frame(cb, t, clear: false, depth: true) { e in model(e, dp, depthWrite) }
                } else {
                    // Clear depth buffer so back-side PCB 3D layers / fading parts aren't occluded in X-Ray/Wire.
                    frame(cb, t, clear: false, depth: true) { _ in }
                }
            } else {
                let mp = pipe("mesh_v", meshFrag, cov: false, three: true)
                let emp = isEdges ? pipe("edge3_v", "edge3_f", cov: false, three: true) : nil
                frame(cb, t, clear: true, depth: true) { e in
                    drawGround(e, w, h, samples: 1)
                    model(e, mp, modelDepthState)
                    if let emp { drawEdges(e, emp) }
                }
            }
            // the board's layers lie on a plain slab until its model comes,
            // which has its own mask, silk and pads (a picked piece still shows)
            for (face, z) in [(Self.top, thick + 40), (Self.bottom, Float(-40))] {
                u.z = z
                for id in face where meshCount == 0 {
                    for l in layers where l.layer == id && shown(l.layer) {
                        let (c, tr) = draws(l)
                        layer(cb, t, &u, color: l.color, caps: c, tris: tr)
                    }
                }
                for lit in lights where face.contains(lit.layer) { light(cb, t, &u, lit, color: accent) }
            }
            // the parts still fading: blended over everything drawn, tested against the depth, not written to it
            if solidGroups < partRanges.count, let pb = partBuf, let pc = partColors {
                let fp = pipe("mesh_v", "mesh_fa", cov: false, three: true)
                frame(cb, t, clear: false, depth: false, depthLoad: true) { e in
                    e.setFrontFacing(.counterClockwise)
                    e.setCullMode(.none)
                    e.setDepthStencilState(depthRead)
                    e.setRenderPipelineState(fp)
                    e.setVertexBuffer(pb, offset: 0, index: 0)
                    e.setVertexBuffer(pc, offset: 0, index: 2)
                    for r in partRanges[solidGroups...] where r.count > 0 {
                        u.fade = PartFade.alpha(now - r.at)
                        e.setVertexBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 1)
                        e.setFragmentBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 1)
                        e.drawPrimitives(type: .triangle, vertexStart: r.start, vertexCount: r.count)
                    }
                }
            }
        } else {
            frame(cb, t, clear: true, depth: false) { _ in }
            // the active layer on top, as KiCad draws it
            for l in layers where shown(l.layer) && l.layer != liftLayer {
                let (c, tr) = draws(l)
                layer(cb, t, &u, color: tint(l), caps: c, tris: tr)
            }
            for l in layers where shown(l.layer) && l.layer == liftLayer {
                let (c, tr) = draws(l)
                layer(cb, t, &u, color: tint(l), caps: c, tris: tr)
            }
            if !lights.isEmpty {
                veil(cb, t, &u)
                for lit in lights { light(cb, t, &u, lit, color: lit.color) }
            }
        }
        cb.present(drawable)
        cb.commit()
    }
}
