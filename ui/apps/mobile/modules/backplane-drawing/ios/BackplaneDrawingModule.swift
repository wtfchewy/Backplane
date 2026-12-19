import ExpoModulesCore

struct PaletteRecord: Record {
  @Field var rgb: [Int] = []
  @Field var alpha: [Double] = []

  var palette: Palette { Palette(rgb: rgb, alpha: alpha) }
}

struct PinRecord: Record {
  @Field var id = ""
  @Field var x = 0.0
  @Field var y = 0.0
  @Field var text = ""
  @Field var label = ""
  @Field var draft = false

  var pin: DrawingPin { DrawingPin(id: id, x: x, y: y, text: text, label: label, draft: draft) }
}

public class BackplaneDrawingModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BackplaneDrawing")

    Function("keptPieces") { PieceStore.shared.hashes() }

    AsyncFunction("keptModel") { (source: String) in MeshDisk.token(source) }
      .runOnQueue(PlotFeed.queue)

    View(BackplaneDrawingView.self) {
      Events("onReady", "onPlot", "onModel", "onParts", "onPick", "onHold", "onMove", "onPin", "onFailure")

      Prop("solid") { (view: BackplaneDrawingView, solid: Bool) in view.surface.setSolid(solid) }
      Prop("covered") { (view: BackplaneDrawingView, covered: [Double]) in
        view.surface.covered = (covered.first ?? 0, covered.last ?? 0)
      }
      Prop("pins") { (view: BackplaneDrawingView, pins: [PinRecord]) in view.surface.setPins(pins.map(\.pin)) }

      AsyncFunction("draw") { (view: BackplaneDrawingView, frame: Data, hub: Int, source: String, palette: PaletteRecord) in
        view.surface.draw(frame, hub: hub, source: source, palette: palette.palette)
      }
      AsyncFunction("showKept") { (view: BackplaneDrawingView, source: String, keys: [String]) in
        view.surface.showKept(source, keys: keys)
      }
      AsyncFunction("setGround") { (view: BackplaneDrawingView, plot: Int, top: Int, bottom: Int) in
        view.surface.setGround(plot: plot, top: top, bottom: bottom)
      }
      AsyncFunction("setPalette") { (view: BackplaneDrawingView, palette: PaletteRecord) in
        view.surface.setPalette(palette.palette)
      }
      AsyncFunction("setLayers") { (view: BackplaneDrawingView, off: Int, dim: Int, lift: Int) in
        view.surface.setLayers(off: off, dim: dim, lift: lift)
      }
      AsyncFunction("setLook") { (view: BackplaneDrawingView, shading: Int, ortho: Bool, hidden: [Int]) in
        view.surface.setLook(shading: shading, ortho: ortho, hidden: hidden)
      }
      AsyncFunction("light") { (view: BackplaneDrawingView, pieces: [Int]) in view.surface.light(pieces) }
      AsyncFunction("zoomTo") { (view: BackplaneDrawingView, box: [Double]) in view.surface.zoom(to: box) }
      AsyncFunction("zoomToLit") { (view: BackplaneDrawingView) in view.surface.zoomToLit() }
      AsyncFunction("fit") { (view: BackplaneDrawingView) in view.surface.fit() }
      AsyncFunction("lookFrom") { (view: BackplaneDrawingView, preset: String) in view.surface.look(from: preset) }
    }
  }
}
