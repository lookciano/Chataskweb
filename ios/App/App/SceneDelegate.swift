import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = ChataskViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

final class ChataskViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(TaskReportSharePlugin())
    }
}

@objc(TaskReportSharePlugin)
final class TaskReportSharePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TaskReportSharePlugin"
    let jsName = "TaskReportShare"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "present", returnType: CAPPluginReturnPromise)]

    @objc func present(_ call: CAPPluginCall) {
        guard let name = call.getString("fileName"), name.hasSuffix(".pdf"),
              !name.contains("/"), !name.contains("\\"), name.utf8.count <= 255,
              let encoded = call.getString("base64"),
              let data = Data(base64Encoded: encoded), data.starts(with: "%PDF-".utf8) else {
            call.reject("PDF inválido")
            return
        }

        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let file = folder.appendingPathComponent(name)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
            try data.write(to: file, options: [.atomic, .completeFileProtection])
        } catch {
            try? FileManager.default.removeItem(at: folder)
            call.reject("Não foi possível preparar o arquivo")
            return
        }

        DispatchQueue.main.async { [weak self] in
            guard let host = self?.bridge?.viewController, host.presentedViewController == nil else {
                try? FileManager.default.removeItem(at: folder)
                call.reject("Compartilhamento indisponível")
                return
            }
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            if let popover = sheet.popoverPresentationController {
                popover.sourceView = host.view
                popover.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.midY, width: 1, height: 1)
                popover.permittedArrowDirections = []
            }
            sheet.completionWithItemsHandler = { _, _, _, error in
                try? FileManager.default.removeItem(at: folder)
                if error != nil {
                    call.reject("Não foi possível compartilhar o PDF")
                } else {
                    call.resolve()
                }
            }
            host.present(sheet, animated: true)
        }
    }
}
