import ExpoModulesCore

final class BackplaneDrawingView: ExpoView {
  let surface = DrawingSurface(frame: .zero)
  private let onReady = EventDispatcher()
  private let onPlot = EventDispatcher()
  private let onModel = EventDispatcher()
  private let onParts = EventDispatcher()
  private let onPick = EventDispatcher()
  private let onHold = EventDispatcher()
  private let onMove = EventDispatcher()
  private let onPin = EventDispatcher()
  private let onFailure = EventDispatcher()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    addSubview(surface)
    surface.emit = { [weak self] name, body in self?.dispatcher(name)?(body) }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    surface.frame = bounds
  }

  private func dispatcher(_ name: String) -> EventDispatcher? {
    switch name {
    case "onReady": onReady
    case "onPlot": onPlot
    case "onModel": onModel
    case "onParts": onParts
    case "onPick": onPick
    case "onHold": onHold
    case "onMove": onMove
    case "onPin": onPin
    case "onFailure": onFailure
    default: nil
    }
  }
}
