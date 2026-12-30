import Foundation

// Local, single-user front end to the original clients. No shared endpoint,
// environment credentials, provider tokens, project files or shell commands.
enum PersonalClient: String, CaseIterable, Identifiable {
  case codex, claude, google
  var id: String { rawValue }
  var name: String {
    switch self {
    case .codex: return "ChatGPT · Codex"
    case .claude: return "Claude · Claude Code"
    case .google: return "Gemini · Antigravity"
    }
  }
  var executable: URL? {
    let folders = [Local.home.appendingPathComponent(".local/bin").path, "/opt/homebrew/bin", "/usr/local/bin"]
    let bin: String
    switch self { case .codex: bin = "codex"; case .claude: bin = "claude"; case .google: bin = "agy" }
    for dir in folders {
      let url = URL(fileURLWithPath: dir).appendingPathComponent(bin)
      if FileManager.default.isExecutableFile(atPath: url.path) { return url }
    }
    return nil
  }
  var check: [String] {
    switch self {
    case .codex: return ["login","status"]
    case .claude: return ["auth","status","--json"]
    case .google: return ["login","--status"]
    }
  }
  var flags: [String] {
    switch self {
    case .codex:
      return ["exec","--ignore-user-config","--ignore-rules","--ephemeral","--sandbox","read-only",
        "--skip-git-repo-check","-c","forced_login_method=\"chatgpt\"","-c","features.shell_tool=false",
        "-c","web_search=\"disabled\"","-"]
    case .claude:
      return ["-p","--permission-mode","plan","--tools","","--strict-mcp-config",
              "--no-session-persistence","--disable-slash-commands","--output-format","json"]
    case .google:
      return ["--mode","plan","--sandbox","--no-server","--disable-slash-commands",
        "--settings",#"{"useG1Credits":false,"permissions":{"deny":["read_file(*)","write_file(*)","command(*)","mcp(*)","read_url(*)","execute_url(*)","unsandboxed(*)"]}}"#,
        "--print-timeout","90s","--input-format","stream-json","--output-format","stream-json"]
    }
  }
  func accepts(_ response: Data, _ code: Int32) -> Bool {
    if code != 0 { return false }
    switch self {
    case .codex: return String(decoding: response,as:UTF8.self).contains("using ChatGPT")
    case .claude:
      let info = try? JSONSerialization.jsonObject(with: response) as? [String:Any]
      return info?["loggedIn"] as? Bool == true && info?["apiProvider"] as? String == "firstParty"
        && info?["authMethod"] as? String == "claude.ai" && info?["subscriptionType"] as? String == "max"
    case .google: return true
    }
  }
  func input(_ prompt: String) throws -> Data {
    guard !prompt.isEmpty, prompt.utf8.count <= 60000 else {
      throw Issue(L("Nachricht zu lang. Bitte kürzen.", "Please shorten your message."))
    }
    if self == .google {
      return try JSONSerialization.data(withJSONObject: ["event":"user", "message":["content":prompt]]) + Data([10])
    }
    return Data((prompt+"\n").utf8)
  }
  func answer(_ data: Data) -> String? {
    switch self {
    case .codex: return String(data: data, encoding: .utf8)
    case .claude:
      guard let result = try? JSONSerialization.jsonObject(with: data) as? [String:Any],
            result["is_error"] as? Bool == false else { return nil }
      return result["result"] as? String
    case .google:
      for row in data.split(separator:10).reversed() {
        guard let event = try? JSONSerialization.jsonObject(with: row) as? [String:Any],
              event["event"] as? String == "result", let result = event["result"] as? [String:Any],
              result["status"] as? String != "ERROR" else { continue }
        return result["response"] as? String
      }
      return nil
    }
  }
}

// Each request runs from a private empty directory. Keep only the answer in memory.
final class ClientRequest: @unchecked Sendable {
  private let lock = NSLock()
  private var running: Process?
  private var stopped = false
  func cancel() {
    lock.lock()
    stopped = true
    let child = running
    lock.unlock()
    if let child, child.isRunning { child.terminate() }
  }
  func send(_ client: PersonalClient, _ message: String) throws -> String {
    guard let url = client.executable else {
      throw Issue(L("Das Programm fehlt. Öffne KI-Programme mit ⌘3.", "Client missing. Open AI Apps with ⌘3."))
    }
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("FilChat-"+UUID().uuidString)
    try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
    defer { try? FileManager.default.removeItem(at:dir) }
    func perform(_ args:[String], _ input:Data?, _ timeout:Int) throws -> (Data,Int32) {
      let task=Process(), stdout=Pipe(), stdin=Pipe()
      task.executableURL=url
      task.currentDirectoryURL=dir
      task.environment=["HOME":Local.home.path, "USER":NSUserName(), "LOGNAME":NSUserName(), "LANG":"en_US.UTF-8",
                        "TMPDIR":FileManager.default.temporaryDirectory.path,
                        "PATH":Local.home.path+"/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"]
      task.arguments=args
      task.standardOutput=stdout
      task.standardError=input == nil ? stdout : FileHandle.nullDevice
      task.standardInput=input == nil ? FileHandle.nullDevice : stdin
      lock.lock()
      if stopped { lock.unlock(); throw CancellationError() }
      do { try task.run() } catch {lock.unlock(); throw error}
      running=task
      lock.unlock()
      let expiration=DispatchWorkItem { [weak self,weak task] in
        if let task,task.isRunning {self?.cancel()}
      }
      DispatchQueue.global().asyncAfter(deadline:.now()+Double(timeout),execute:expiration)
      defer {
        expiration.cancel()
        lock.lock();running=nil;lock.unlock()
        if task.isRunning {task.terminate()}
      }
      if let input {
        defer {try? stdin.fileHandleForWriting.close()}
        try stdin.fileHandleForWriting.write(contentsOf: input)
      }
      var data=Data()
      while let read = try stdout.fileHandleForReading.read(upToCount:65536), !read.isEmpty {
        guard data.count+read.count<=4_194_304 else { throw Issue(L("Antwort zu groß.", "Response too large.")) }
        data.append(read)
      }
      task.waitUntilExit()
      lock.lock(); let cancelled=stopped; lock.unlock()
      if cancelled { throw Issue(L("Chat gestoppt oder Zeitlimit erreicht.", "Chat stopped or timed out.")) }
      return (data,task.terminationStatus)
    }
    let (state,code) = try perform(client.check,nil,15)
    guard client.accepts(state,code) else {
      throw Issue(L("Bitte zuerst in ⌘3 mit dem Abo anmelden.", "Sign in with your subscription in ⌘3 first."))
    }
    let (out,exit) = try perform(client.flags,client.input(message),105)
    guard exit==0, let text=client.answer(out)?.trimmingCharacters(in:.whitespacesAndNewlines),
          !text.isEmpty else {
      throw Issue(L("Keine Antwort. Prüfe Anmeldung und Kontingent in ⌘3. Kein API-Wechsel.", "No reply. Check sign-in and allowance in ⌘3. No API fallback."))
    }
    return text
  }
}
