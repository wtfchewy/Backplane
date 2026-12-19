import Foundation

/// The drawn pieces held, so the hub can name them instead of sending them again: by their content, for any hub,
/// and by the plot they came in, which a later plot of the same connection may be told from.
final class PieceStore: @unchecked Sendable {
    static let shared = PieceStore()
    private static let most = 2048
    private static let plots = 6

    private let lock = NSLock()
    private var byHash: [String: (chunk: PlotChunk, used: Int)] = [:]
    private var byPlot: [(name: String, chunks: [PlotChunk])] = []
    private var clock = 0

    func hashes() -> [String] { lock.withLock { Array(byHash.keys) } }

    func held(_ name: String) -> [PlotChunk] { lock.withLock { byPlot.first { $0.name == name }?.chunks ?? [] } }

    func piece(_ hash: String) -> PlotChunk? {
        lock.withLock {
            clock += 1
            byHash[hash]?.used = clock
            return byHash[hash]?.chunk
        }
    }

    func keep(_ name: String, _ chunks: [PlotChunk], _ fresh: [(String, PlotChunk)]) {
        lock.withLock {
            byPlot.removeAll { $0.name == name }
            byPlot.append((name, chunks))
            if byPlot.count > Self.plots { byPlot.removeFirst() }
            for (hash, chunk) in fresh { clock += 1; byHash[hash] = (chunk, clock) }
            guard byHash.count > Self.most else { return }
            for (hash, _) in byHash.sorted(by: { $0.value.used < $1.value.used }).prefix(byHash.count - Self.most * 3 / 4) { byHash[hash] = nil }
        }
    }
}

enum Drawn: @unchecked Sendable {
    case plot(PlotFrame)
    case model(key: String, PlotMesh)
    case parts(key: String, PartFrame)
    /// `pieces`: the plot names something this device does not hold. `model`: the model could not be read.
    case failed(String)
}

/// Decodes frames off the main thread, in the order they came.
final class PlotFeed: @unchecked Sendable {
    static let queue = DispatchQueue(label: "backplane.drawing", qos: .userInitiated)

    private let lock = NSLock()
    private var open = true
    private let deliver: @MainActor (Drawn) -> Void

    init(_ deliver: @escaping @MainActor (Drawn) -> Void) { self.deliver = deliver }

    func close() { lock.withLock { open = false } }
    private var closed: Bool { lock.withLock { !open } }

    /// `hub` names the connection a frame came on, `source` the view a model is kept for.
    func take(_ frame: Data, hub: Int, source: String) {
        Self.queue.async {
            guard let o = Cbor.decode(frame) as? [String: Any], let key = o["key"] as? String else { return }
            if o["cs"] != nil { self.send(Self.plot(o, key, hub)) }
            // a model is for the view alone: one that has closed needs none
            else if self.closed { return }
            else if o["parts"] != nil || o["part"] != nil {
                if let part = PartFrame.parse(o, cancelled: { self.closed }) { self.send(.parts(key: key, part)) }
            } else if o["mesh"] != nil { self.model(o, key, keep: source) }
        }
    }

    /// The model kept of `source`, when it is of one of `keys`.
    func showKept(_ source: String, keys: [String]) {
        Self.queue.async {
            guard !self.closed, let o = MeshDisk.load(source), let key = o["key"] as? String, keys.contains(key) else { return }
            self.model(o, key, keep: "")
        }
    }

    private func model(_ o: [String: Any], _ key: String, keep source: String) {
        do {
            send(.model(key: key, try PlotMesh.decode(o, cancelled: { self.closed })))
            MeshDisk.save(source, o)
        } catch { if !closed { send(.failed("model")) } }
    }

    private func send(_ drawn: Drawn) {
        DispatchQueue.main.async { MainActor.assumeIsolated { if !self.closed { self.deliver(drawn) } } }
    }

    private static func plot(_ o: [String: Any], _ key: String, _ hub: Int) -> Drawn {
        func name(_ key: String) -> String { "\(hub)|\(key)" }
        func numbers(_ field: String) -> [Float] { (o[field] as? [Int] ?? []).map { Float($0) } }
        let refs = o["cs"] as? [Any] ?? []
        var chunks = [PlotChunk?](repeating: nil, count: refs.count)
        let sent = refs.enumerated().compactMap { i, r in (r as? [String: Any]).map { (i, $0) } }
        // new pieces decode side by side
        chunks.withUnsafeMutableBufferPointer { out in
            nonisolated(unsafe) let out = out
            nonisolated(unsafe) let sent = sent
            DispatchQueue.concurrentPerform(iterations: sent.count) { k in out[sent[k].0] = PlotChunk.decode(sent[k].1) }
        }
        // pieces named by their place are those of the plot this one was made from
        let base = PieceStore.shared.held(name(o["base"] as? String ?? ""))
        for (i, r) in refs.enumerated() {
            if let k = r as? Int { chunks[i] = base.indices.contains(k) ? base[k] : nil }
            else if let h = r as? String { chunks[i] = PieceStore.shared.piece(h) }
        }
        let all = chunks.compactMap { $0 }
        guard all.count == refs.count else { return .failed("pieces") }
        let hashed = sent.compactMap { i, piece in (piece["h"] as? String).map { ($0, all[i]) } }
        PieceStore.shared.keep(name(key), all, hashed)
        let fam = o["fam"] as? String ?? ""
        return .plot(PlotFrame(key: key, fam: fam.isEmpty ? key : fam, note: o["note"] as? String ?? "", warn: (o["warn"] as? Int ?? 0) != 0,
                               box: numbers("box"), edge: numbers("edge"), thick: Float(o["thick"] as? Int ?? 1600), chunks: all, fresh: Set(sent.map(\.0))))
    }
}
