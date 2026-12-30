// Compile only with PersonalClients.swift and Language.swift. No network.
// Temporary client fixtures implement the command-line contract.
import Foundation
enum Local {
  static let home = FileManager.default.temporaryDirectory.appendingPathComponent("FilTests-" + UUID().uuidString)
}
struct Issue: LocalizedError {
  let errorDescription: String?
  init(_ m: String) {errorDescription=m}
}
@main struct ClientChecks {
 static func main() throws {
  let fm=FileManager.default, root=Local.home, bin=root.appendingPathComponent(".local/bin")
  try fm.createDirectory(at:bin,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
  defer {try? fm.removeItem(at:root)}
  let fixture = #"""
#!/bin/bash
set -eu
[ -z "${OPENAI_API_KEY-}${ANTHROPIC_API_KEY-}${GEMINI_API_KEY-}" ] || exit 17
if [[ "$1" == auth || "$1" == login ]];then
 if [[ -e "$HOME/offline" ]];then exit 1;fi
 case "${0##*/}" in
 codex) echo 'Logged in using ChatGPT';;
 claude) echo '{"loggedIn":true,"apiProvider":"firstParty","authMethod":"claude.ai","subscriptionType":"max"}';;
 agy) echo OK;;
 esac
 exit 0
fi
echo begin >> "$HOME/start"
if [[ -f "$HOME/long" ]];then exec /bin/sleep 8;fi
/usr/bin/grep -q -F 'sample message' || exit 27
case "${0##*/}" in
 codex) echo 'local reply';;
 claude) echo '{"is_error":false,"result":"local reply"}';;
 agy) echo '{"event":"result","result":{"response":"local reply","status":"OK"}}';;
esac
"""#
  for command in ["codex","claude","agy"] {
    let url = bin.appendingPathComponent(command)
    try fixture.write(to:url,atomically:true,encoding:.utf8)
    try fm.setAttributes([.posixPermissions:0o700],ofItemAtPath:url.path)
  }
  for client in PersonalClient.allCases {
    guard client.executable?.deletingLastPathComponent().standardizedFileURL.path == bin.standardizedFileURL.path else {fatalError("Mock missing")}
  }
  let noLogin=root.appendingPathComponent("offline"), started=root.appendingPathComponent("start")
  try Data().write(to:noLogin)
  for client in PersonalClient.allCases {
    do { _ = try ClientRequest().send(client,"sample message");fatalError("Missing login accepted") }
    catch let e as Issue { precondition(e.localizedDescription.contains("⌘3")) }
    precondition(!fm.fileExists(atPath:started.path))
  }
  try fm.removeItem(at:noLogin)
  for client in PersonalClient.allCases {
    let result=try ClientRequest().send(client,"sample message")
    precondition(result=="local reply")
    do { _=try client.input(String(repeating:"A",count:60001));fatalError("Oversized input") } catch is Issue {}
  }
  try fm.removeItem(at:started)
  print("PASS local responses and missing logins on all three clients, oversize guard and isolated environment")
  try Data().write(to:root.appendingPathComponent("long"))
  let req=ClientRequest(), t=Date()
  DispatchQueue.global().async {
    for _ in 0..<120 {
      if FileManager.default.fileExists(atPath:started.path) {req.cancel();return}
      Thread.sleep(forTimeInterval:0.01)
    }
  }
  do{_=try req.send(.codex,"sample message");fatalError("Sent after cancellation")}catch is Issue{}
  precondition(Date().timeIntervalSince(t)<5)
  print("PASS cancelled running process")
 }
}
