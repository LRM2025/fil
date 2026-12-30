import AppKit
import SwiftUI
import WebKit

struct FilChatLine: Identifiable {
  let id = UUID()
  let mine: Bool
  let text: String
  // Only an explicit user attachment supplies this local navigation target.
  // Never treat assistant output as a layer identifier or a command.
  var layer: [String:String]? = nil
  var isNote = false
  var resolved = false
}

@MainActor final class FilConversation: ObservableObject {
  @Published var provider = PersonalClient.codex
  @Published var draft = ""
  @Published var lines = [FilChatLine]()
  @Published var busy = false
  @Published var error = ""
  @Published var selected = ""
  private var lastSelection: [String:String]?
  private var appliedTo: [String:String]?
  @Published private(set) var replacementLine: UUID?
  private var sendingText = ""
  private var selectionRoute = ""
  private var request: ClientRequest?
  private var workspace = ""
  private var history = [String:([FilChatLine],String)]()
  weak var owner: FilWindow?

  func context(_ url: URL?, change:PersonalClient? = nil) {
    let route = url?.fragment ?? ""
    if route != selectionRoute { forgetSelection(); selectionRoute = route }
    let parts = route.split(separator: "/")
    let next = parts.first == "canvas" && parts.count > 1 ? String(parts[1]) : "home"
    let choice = change ?? provider
    guard next != workspace || choice != provider else { return }
    stop()
    history[workspace + "/" + provider.id] = (lines,draft)
    provider = choice
    workspace = next
    (lines,draft) = history[next + "/" + provider.id] ?? ([], "")
    forgetSelection()
    error = ""
  }
  func forgetSelection() { lastSelection=nil; appliedTo=nil; replacementLine=nil; selected="" }
  func clear() {
    stop()
    lines = []
    error = ""
    draft = ""
    history.removeValue(forKey:workspace+"/"+provider.id)
    forgetSelection()
  }
  func stop() {
    guard let pending = request else { return }
    pending.cancel()
    request=nil
    busy=false
    if lines.last?.mine == true { lines.removeLast() }
    if draft.isEmpty { draft=sendingText }
    sendingText=""
  }
  func chooseSelection() async {
    let route=selectionRoute
    forgetSelection()
    guard let record = await owner?.designText(), route==selectionRoute,let text=record["text"],!text.isEmpty else {
      error=L("Wähle im Design eine einzelne Ebene.", "Select one layer in Design.")
      return
    }
    error=""
    selected=text
    lastSelection=record
  }
  // Local review notes stay out of automatic conversation history. A note
  // only reaches a client if the user puts it in a draft and presses Send.
  func note() {
    guard !busy,let layer=lastSelection else{return}
    let body=draft.trimmingCharacters(in:.whitespacesAndNewlines)
    guard !body.isEmpty else{return}
    lines.append(FilChatLine(mine:true,text:body,layer:layer,isNote:true))
    draft=""
    forgetSelection()
    error=""
  }
  func resolve(_ id:UUID) {
    guard let i=lines.firstIndex(where:{$0.id==id && $0.isNote}) else{return}
    lines[i].resolved.toggle()
  }
  func discuss(_ line:FilChatLine) async {
    guard !busy,draft.isEmpty,line.isNote,let layer=line.layer else{return}
    await reveal(layer)
    guard error.isEmpty,!busy,draft.isEmpty else{return}
    forgetSelection()
    lastSelection=layer
    selected=layer["text"] ?? ""
    draft=line.text
  }
  func reveal(_ layer: [String:String]) async {
    guard await owner?.designText(layer, reveal: true)?["ok"] == "yes" else {
      error=L("Die Ebene gehört zu einer anderen Seite oder wurde geändert.", "The layer belongs to another page or has changed.")
      return
    }
    error=""
  }
  func apply(_ value: String) async {
    guard let selection=lastSelection, selection == appliedTo, lines.last?.id == replacementLine, value.count<=4096, !value.contains("\n"),
          await owner?.designText(selection, replacement:value)?["ok"] == "yes" else {
      error=L("Wähle dieselbe unveränderte Ebene und eine einzeilige Antwort.", "Select the same unchanged layer and a single-line reply.")
      return
    }
    error=""
    forgetSelection()
  }
  func send() {
    let text=draft.trimmingCharacters(in:.whitespacesAndNewlines)
    guard !text.isEmpty,!busy else {return}
    error=""
    let label=lastSelection?["kind"]=="object" ? L("Ebenenname","Layer name"):L("Ausgewählter Text", "Selected text")
    let attached=selected.isEmpty ? "" : "\n"+label+": "+selected
    let body=text+attached
    let client=provider
    let previous=lines.lazy.filter{!$0.isNote}.suffix(8).map { ($0.mine ? "User: " : "Assistant: ") + $0.text }.joined(separator:"\n")
    let prompt="Text chat only. Do not run tools or access files. Answer in the user's language. Return only the replacement if asked to rewrite a selected text.\n"+String(previous.suffix(12000))+"\nUser: "+body
    let source=lastSelection
    replacementLine=nil
    appliedTo=nil
    sendingText=text
    let task=ClientRequest()
    request=task
    busy=true
    draft=""
    lines.append(FilChatLine(mine:true,text:body))
    Task { [weak self] in
      let result = await Task.detached(priority:.userInitiated) { () -> Result<String,Error> in
        Result { try task.send(client,prompt) }
      }.value
      guard let self, self.request === task else { return }
      self.request=nil
      self.sendingText=""
      self.busy=false
      switch result {
      case .success(let answer):
        let reply = FilChatLine(mine:false,text:answer,layer:source)
        self.lines.append(reply)
        if let source, source["kind"] == "text", source == self.lastSelection {
          self.appliedTo = source
          self.replacementLine = reply.id
        }
      case .failure(let issue):
        self.lines.removeLast()
        if self.draft.isEmpty { self.draft=text }
        self.error=issue.localizedDescription
      }
    }
  }
}

struct ChatSidebar: View {
  @ObservedObject var model: FilConversation
  @FocusState private var active: Bool
  var body: some View {
    VStack(alignment:.leading,spacing:12) {
      HStack {
        Image(systemName:"bubble.left.and.bubble.right")
        Text(L("Abo-Chat","Subscription chat")).font(.headline)
        Spacer()
        Button { model.clear() } label:{Image(systemName:"square.and.pencil")}
          .accessibilityLabel(L("Neuer Chat","New chat")).help(L("Neuer Chat","New chat")).disabled(model.busy)
        Button { model.owner?.toggleChat() } label:{Image(systemName:"sidebar.right")}
          .accessibilityLabel(L("Chat ausblenden","Hide chat")).help(L("Chat ausblenden","Hide chat"))
      }.buttonStyle(.borderless)
      Picker("Client",selection:Binding(get:{model.provider},set:{model.context(model.owner?.web.url,change:$0)})) {
        ForEach(PersonalClient.allCases){ p in Text(p.name).tag(p) }
      }.labelsHidden().disabled(model.busy).frame(maxWidth:.infinity)
      Divider()
      ScrollViewReader { reader in
        ScrollView {
          LazyVStack(alignment:.leading,spacing:14) {
            if model.lines.isEmpty {
              Text(L("Was möchtest du ändern?","What would you like to change?")).font(.title3.bold())
              Text(L("Schreibe eine Nachricht oder füge eine Ebene hinzu. Der Verlauf bleibt in diesem Fenster. Deine Nachrichten gehen an den gewählten Anbieter.", "Type a message or attach a layer. History stays in this window. Messages go to the selected provider.")).foregroundStyle(.secondary)
            }
            ForEach(model.lines){ line in
              VStack(alignment:.leading,spacing:5){
                Text(line.isNote ? (line.resolved ? L("Erledigt","Resolved"):L("Lokale Notiz","Local note")) : (line.mine ? L("Du","You") : model.provider.name)).font(.caption.bold()).foregroundStyle(.secondary)
                Text(verbatim:line.text).textSelection(.enabled).fixedSize(horizontal:false,vertical:true)
                if !line.mine || line.isNote {
                  if let layer = line.layer, let text = layer["name"] ?? layer["text"] {
                    Button { Task { await model.reveal(layer) } } label: {
                      Label(L("Zur Ebene", "Show layer") + " · " + text,systemImage:"scope")
                        .lineLimit(1).truncationMode(.tail)
                    }.font(.caption).buttonStyle(.borderless)
                  }
                  HStack {
                    if line.isNote {
                      Button(line.resolved ? L("Wieder öffnen","Reopen") : L("Erledigt","Resolve")) { model.resolve(line.id) }
                      Button(L("Im Chat fragen","Ask in chat")){Task{await model.discuss(line)}}.disabled(model.busy || !model.draft.isEmpty)
                    }
                    Button(L("Kopieren","Copy")) { NSPasteboard.general.clearContents();NSPasteboard.general.setString(line.text,forType:.string) }
                    if line.id == model.replacementLine && line.text.count <= 4096 && !line.text.contains("\n") {
                      Button(L("Text übernehmen","Apply text")){Task{await model.apply(line.text)}}.disabled(model.busy)
                    }
                  }.font(.caption).buttonStyle(.borderless)
                }
              }.padding(9).frame(maxWidth:.infinity,alignment:.leading)
                .background(.white.opacity(line.mine ? 0.075 : 0),in:RoundedRectangle(cornerRadius:10)).id(line.id)
            }
            if model.busy { ProgressView().controlSize(.small) }
          }
        }.onChange(of:model.lines.count){_,_ in if let id=model.lines.last?.id {reader.scrollTo(id,anchor:.bottom)} }
      }
      if !model.error.isEmpty { Text(model.error).font(.callout).foregroundStyle(.orange).textSelection(.enabled) }
      if !model.selected.isEmpty {
        HStack {
          Text(verbatim:model.selected).lineLimit(2).font(.callout).foregroundStyle(.secondary)
          Button(L("Notiz","Note"),systemImage:"note.text.badge.plus"){model.note()}
            .disabled(model.busy || model.draft.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty)
            .help(L("Entwurf lokal an dieser Ebene merken","Keep this draft locally on the layer"))
          Spacer()
          Button {model.forgetSelection()} label:{Image(systemName:"xmark.circle")}.buttonStyle(.borderless).accessibilityLabel(L("Auswahl entfernen","Remove selection"))
        }
      }
      TextField(L("Nachricht","Message"),text:$model.draft,axis:.vertical)
        .lineLimit(2...7).focused($active).textFieldStyle(.roundedBorder)
        .onSubmit {model.send()}.disabled(model.busy)
      HStack {
        Button(L("Auswahl hinzufügen","Add selection"),systemImage:"text.cursor"){Task{ await model.chooseSelection() }}.disabled(model.busy)
        Spacer()
        if model.busy {Button(L("Stopp","Stop")){model.stop()}}
        else { Button(L("Senden","Send")){model.send()}.buttonStyle(.borderedProminent)
          .keyboardShortcut(.return,modifiers:.command).disabled(model.draft.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty) }
      }
      HStack {
        Text(L("Abo · Kein API-Wechsel","Subscription · No API fallback")).font(.caption).foregroundStyle(.secondary)
        Spacer()
        Button(L("Anmelden ⌘3","Sign in ⌘3")){model.owner?.go("settings/agents")}.buttonStyle(.link).font(.caption)
      }
    }.padding(16).background(Color(nsColor:.windowBackgroundColor))
      .onAppear { active=true }
  }
}

@MainActor final class ChatOpener:NSObject,WKScriptMessageHandler {
  weak var window: FilWindow?
  init(_ owner:FilWindow) { window=owner }
  func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage) {
    guard message.frameInfo.isMainFrame, let w=window, w.verified,
          message.webView === w.web, Local.editor(message.frameInfo.request.url), Local.editor(w.web.url),
          let value=message.body as? [String:String],value["action"]=="show" else {return}
    // JavaScript can open the panel but cannot send prompts or pick an account.
    w.showChat()
    if w.chat.draft.isEmpty,let draft=value["draft"], draft.count<12000 {w.chat.draft=draft}
  }
}

extension FilWindow {
  func designText(_ originally:[String:String]?=nil,replacement:String?=nil,reveal:Bool=false) async -> [String:String]? {
    guard verified, Local.editor(web.url),let route=web.url?.fragment,route.contains("/design/") else{return nil}
    let args:[String:Any]=["route":route,"reveal":reveal,"original":originally ?? [:],"replacement":replacement ?? NSNull() as Any]
    let response=try? await web.callAsyncJavaScript("""
      if(location.hash!=='#'+route) return null;
      const detail={original,replacement,reveal};
      window.dispatchEvent(new CustomEvent('fil:subscription-text',{detail}));
      return detail.result || null;
      """,arguments:args,in:nil,contentWorld:.page)
    return response as? [String:String]
  }
  @objc func toggleChat(){
    if let view=chatView {
      view.removeFromSuperview()
      chatView=nil
      webTrailing?.constant=0
      window.makeFirstResponder(web)
    }else{showChat()}
  }
  func showChat(){
    guard chatView == nil, let host=window.contentView else{return}
    chat.owner=self
    chat.context(web.url)
    let view=NSHostingView(rootView:ChatSidebar(model:chat))
    let width:CGFloat=window.frame.width<1100 ? 328 : 370
    view.translatesAutoresizingMaskIntoConstraints=false
    chatView=view
    host.addSubview(view)
    webTrailing?.constant = -width
    NSLayoutConstraint.activate([
      view.trailingAnchor.constraint(equalTo:host.trailingAnchor),
      view.topAnchor.constraint(equalTo:web.topAnchor),
      view.bottomAnchor.constraint(equalTo:web.bottomAnchor),
      view.widthAnchor.constraint(equalToConstant:width)])
  }
}
