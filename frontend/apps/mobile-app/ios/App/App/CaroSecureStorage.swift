import Capacitor
import Security

class CaroViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(CaroSecureStorage())
    }
}

@objc(CaroSecureStorage)
class CaroSecureStorage: CAPPlugin, CAPBridgedPlugin {
    let identifier = "CaroSecureStorage"
    let jsName = "CaroSecureStorage"
    let pluginMethods: [CAPPluginMethod] = ["get", "set", "remove"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    private func query(_ call: CAPPluginCall) -> [String: Any]? {
        guard let key = call.getString("key"), !key.isEmpty, key.count <= 512 else {
            call.reject("Invalid session key")
            return nil
        }
        return [kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: "vn.caro.omni.sessions",
                kSecAttrAccount as String: key]
    }

    @objc func get(_ call: CAPPluginCall) {
        guard var query = query(call) else { return }
        query[kSecReturnData as String] = true
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        if status == errSecItemNotFound { call.resolve(["value": NSNull()]); return }
        guard status == errSecSuccess, let data = item as? Data,
              let value = String(data: data, encoding: .utf8) else {
            call.reject("Could not read the mobile session")
            return
        }
        call.resolve(["value": value])
    }

    @objc func set(_ call: CAPPluginCall) {
        guard var query = query(call) else { return }
        guard let value = call.getString("value"), value.count <= 1024 else {
            call.reject("Invalid session")
            return
        }
        let attrs: [String: Any] = [kSecValueData as String: Data(value.utf8),
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        var status = SecItemUpdate(query as CFDictionary, attrs as CFDictionary)
        if status == errSecItemNotFound {
            query.merge(attrs) { _, new in new }
            status = SecItemAdd(query as CFDictionary, nil)
        }
        guard status == errSecSuccess else { call.reject("Could not save the mobile session"); return }
        call.resolve()
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let query = query(call) else { return }
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            call.reject("Could not clear the mobile session")
            return
        }
        call.resolve()
    }
}
