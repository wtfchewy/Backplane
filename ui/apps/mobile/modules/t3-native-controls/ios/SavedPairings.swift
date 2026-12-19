import Foundation
import Security

/// The pairing links the app kept before this client: one per hub, each with its hub's credential.
enum SavedPairings {
  private static var query: [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: (Bundle.main.bundleIdentifier ?? "") + ".pairing",
      kSecAttrAccount as String: "links",
    ]
  }

  static func read() -> [String] {
    var query = query
    query[kSecReturnData as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    var found: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess,
      let data = found as? Data
    else { return [] }
    return (try? JSONDecoder().decode([String].self, from: data)) ?? []
  }

  static func keep(_ links: [String]) {
    if links.isEmpty {
      SecItemDelete(query as CFDictionary)
    } else if let data = try? JSONEncoder().encode(links) {
      SecItemUpdate(query as CFDictionary, [kSecValueData as String: data] as CFDictionary)
    }
  }
}
