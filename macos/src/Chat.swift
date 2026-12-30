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
  @Published var provider = PersonalClient(rawValue:UserDefaults.standard.string(forKey:"chat.provider") ?? "") ?? .codex
  @Published var choices = [String:ChatChoice]()
  @Published var catalogs:[String:[ChatModel]] = ["claude":ChatModel.claude]
  @Published var showSettings=false
  @Published var automatic=UserDefaults.standard.bool(forKey:"chat.autoDesign") {
    didSet { UserDefaults.standard.set(automatic,forKey:"chat.autoDesign") }
  }
  @Published var savedCanvas:String?
  @Published var agent=true
  @Published var summary=""
  @Published var pending:FilProposal?
  var canCancel:Bool {request != nil}
  @Published var executing=false
  @Published var loadingModels=false
  @Published var localResult=""
  @Published var generated:NSImage?
  @Published var toolCount=0
  private var lastScope=""
  private var available=Set<String>()
  var choice:ChatChoice { choices[provider.id] ?? ChatChoice() }
  var models:[ChatModel] { catalogs[provider.id] ?? [] }
  var current:ChatModel? { models.first{$0.id==choice.model} }
  init(){
    for p in PersonalClient.allCases {
      if let data=UserDefaults.standard.data(forKey:"chat.defaults."+p.id) {
        choices[p.id]=try? JSONDecoder().decode(ChatChoice.self,from:data)
      }
    }
  }
  func saveDefaults(){
    let store=UserDefaults.standard
    store.set(provider.id,forKey:"chat.provider")
    for (id,value) in choices {store.set(try? JSONEncoder().encode(value),forKey:"chat.defaults."+id)}
  }
  func pick(_ model:ChatModel?){
    choices[provider.id]=ChatChoice(model:model?.id ?? "",effort:model?.variants.isEmpty==false ? (model?.efforts.contains("medium")==true ? "medium" : model?.efforts.first ?? "") : "")
  }
  func reloadModels() async {
    if loadingModels {
      while loadingModels && !Task.isCancelled {try? await Task.sleep(nanoseconds:50_000_000)}
      if Task.isCancelled{return}
    }
    loadingModels=true
    defer{loadingModels=false}
    let lists=await Task.detached(priority:.utility) {
      let url=Local.home.appendingPathComponent(".codex/models_cache.json")
      let codex=(try? Data(contentsOf:url)).map(ChatModel.codex) ?? []
      return codex
    }.value
    catalogs["codex"]=lists
    if choices["codex"]==nil,let first=lists.first {choices["codex"]=ChatChoice(model:first.id)}
    if provider == .google {
      let google=await Task.detached(priority:.utility) { (try? ClientRequest().googleModels()) ?? [] }.value
      catalogs["google"]=google
    }
  }
  func bridge(_ op:String, proposal:FilProposal?=nil) async -> [String:Any]? {
    guard let w=owner,w.verified,Local.editor(w.web.url) else{return nil}
    var detail:[String:Any]=["op":op]
    if let p=proposal {detail["scope"]=p.scope;detail["name"]=p.name;detail["args"]=p.args}
    return try? await w.web.callAsyncJavaScript("""
      window.dispatchEvent(new CustomEvent('fil:mac-chat',{detail}));
      return (await detail.result) || null;
      """,arguments:["detail":detail],in:nil,contentWorld:.page) as? [String:Any]
  }
  func readContext() async -> String {
    guard let data=await bridge("context"),let scope=data["scope"] as? String else {
      summary="";lastScope="";return ""
    }
    lastScope=scope
    let name=data["name"] as? String ?? ""
    let id=data["canvas"] as? String ?? ""
    let count=data["count"] as? Int ?? 0
    summary=id.isEmpty ? "\(count) "+L("Arbeitsflächen","canvases") : name
    return "View \(data["view"] ?? ""), \(count) canvases, \(data["projects"] ?? 0) projects." + (id.isEmpty ? " No canvas open." : " Active canvas_id \(id).")
  }
  func instructions() async -> String {
    let info=await readContext()
    guard !info.isEmpty,let tools=await bridge("tools")?["tools"] as? [[String:Any]] else{return ""}
    toolCount=tools.count
    let specs=tools.compactMap { row -> String? in
      guard let name=row["name"] as? String,let fields=row["fields"] as? [String] else{return nil}
      let required=row["required"] as? [String] ?? []
      return name+"("+fields.map{ required.contains($0) ? $0+"*" : $0 }.joined(separator:",")+")"
    }
    available=Set(tools.compactMap{$0["name"] as? String}+["create_project","create_vector","new_project","inspect_controls","use_control","codex_image","import_pen","save_design","open_library","open_settings"])
    return """
    You are inside Fil. \(info) You have metadata, not a screenshot. Never claim to have seen pixels or completed an action.
    For a Fil request return the complete operation as a single raw JSON object {"tool":"name","arguments":{}}. No markdown.
    For new logo, icon or vector creation ALWAYS use create_vector, including when also asked for a project. Design actual original vector geometry now. Never return only a project for artwork. Format {"tool":"create_vector","arguments":{"name":"Artwork title","new_project":"New folder title","paths":[{"d":"M64 64 L448 64 L256 448 Z","fill":"#6545EC"}]}}. Replace the example with your own polished multi-path mark in a 512 by 512 viewBox. Use filled SVG paths starting with capital M, six digit hex fill, no strokes, markup, fonts or images. Omit new_project unless asked to create a project. This saves the artwork, creates its canvas and verifies both.
    For an empty project use create_project(name*), for a canvas use create_canvas. For questions about content request get_canvas or list_canvases. Never invent ids. Otherwise reply normally.
    For image creation prefer codex_image(prompt*) using ChatGPT subscription, even if another chat client is selected. Never propose a paid generation unless explicitly requested. To interact with Fil UI inspect_controls() then use_control(id*,label*,action*,value) with an exact id and label from the inspection.
    Available Fil tools (* required): create_vector(name*,paths*,new_project), create_project(name*), import_pen() opens the native file chooser, save_design(), open_library(), open_settings() \(specs.joined(separator:" "))
    """
  }
  func run(_ proposal:FilProposal) async {
    guard !busy,!executing,agent,pending?.id==proposal.id else{return}
    if proposal.name=="edit_current_image" {
      pending=nil
      await edit(proposal.scope,chat:proposal.args["instruction"] as? String)
      return
    }
    pending=nil; executing=true;localResult="";error=""
    if ["import_pen","save_design","open_library","open_settings"].contains(proposal.name) {
      defer{executing=false}
      guard let w=owner,await bridge("context")?["scope"] as? String==proposal.scope else{error=L("Ansicht geändert.","View changed.");return}
      switch proposal.name {
      case "save_design":
        if await w.canLeave(manual:true){localResult=L("Speichern angefordert.","Save requested.")}
      case "import_pen":
        let item=NSMenuItem()
        item.representedObject="open"
        FilApp.shared.handleMenu(item)
      default:
        if await w.canLeave(){w.go(proposal.name=="open_library" ? "library":"settings")}
      }
      return
    }
    if proposal.name=="codex_image" {
      defer{executing=false}
      guard let text=proposal.args["prompt"] as? String,!text.isEmpty, text.count<=4000,
            await bridge("context")?["scope"] as? String==proposal.scope else{error=L("Ansicht oder Bildauftrag prüfen.","Check view or prompt.");return}
      let options=catalogs["codex"] ?? [], selection=choices["codex"] ?? ChatChoice()
      let job=ClientRequest()
      request=job
      defer{if request===job{request=nil}}
      do{
        let bytes=try await Task.detached {try job.image(text,choice:selection,catalog:options)}.value
        guard request===job,let preview=NSImage(data:bytes) else{return}
        generated=preview
        let image=FilProposal(name:"save_generated_image",args:["png":bytes.base64EncodedString()],scope:proposal.scope)
        guard let r=await bridge("run",proposal:image) else {error=L("Bild lokal erstellt. Ansicht geändert.","Image generated locally. View changed.");return}
        localResult=r["text"] as? String ?? ""
        if r["ok"] as? Bool != true{error=L("Einfügen fehlgeschlagen.","Could not insert image.")}
      }catch{self.error=error.localizedDescription}
      return
    }
    defer{executing=false}
    guard let result=await bridge("run",proposal:proposal),let text=result["text"] as? String else{
      error=L("Aktion nicht bestätigt. Ansicht und Rechte prüfen.","Action unconfirmed. Check the current view and permissions.")
      return
    }
    guard proposal.scope==lastScope else{return}
    localResult=text.replacingOccurrences(of:#"https?://[^\s]+[?&]token=[^\s]+"#,with:"",options:.regularExpression)
    if result["ok"] as? Bool == true,let id=result["canvas"] as? String,UUID(uuidString:id) != nil {savedCanvas=id}
    if result["ok"] as? Bool != true {error=L("Fil meldet einen Fehler.","Fil reported an error.")}
    _=await readContext()
  }
  var scope:String {lastScope}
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
    if route != selectionRoute {
      generated=nil;stop()
      savedCanvas=nil;forgetSelection(); selectionRoute = route;pending=nil;localResult="";summary=""
      if owner != nil {Task{_=await readContext()}}
    }
    let parts = route.split(separator: "/")
    let next = parts.first == "canvas" && parts.count > 1 ? String(parts[1]) : "home"
    let choice = change ?? provider
    guard next != workspace || choice != provider else { return }
    stop()
    history[workspace + "/" + provider.id] = (lines,draft)
    savedCanvas=nil;pending=nil;localResult="";generated=nil;provider = choice
    workspace = next
    (lines,draft) = history[next + "/" + provider.id] ?? ([], "")
    forgetSelection()
    error = ""
  }
  @Published var markedImage:String?
  func forgetSelection() { markedImage=nil; lastSelection=nil; appliedTo=nil; replacementLine=nil; selected="" }
  func clear() {
    stop()
    savedCanvas=nil;pending=nil;localResult="";generated=nil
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
    if lines.last?.mine == true && !executing { lines.removeLast() }
    if draft.isEmpty { draft=sendingText }
    sendingText=""
  }
  func chooseSelection() async {
    let route=selectionRoute
    forgetSelection()
    guard let record = await owner?.designText(), route==selectionRoute,let text=record["text"],!text.isEmpty else {
      guard route==selectionRoute else{return}
      if let id=await editorJob(["op":"mark"])?["id"] as? String {
        for _ in 0..<24 {
          try? await Task.sleep(nanoseconds:100_000_000)
          if let active=await editorJob(["op":"peek"]),active["id"] as? String==id,active["marked"] != nil {
            context(owner?.web.url)
            error=""
            agent=true
            markedImage=id
            return
          }
        }
      }
      error=L("Wähle ein Bild im Abo-Modus oder eine Ebene im Design.","Select an image in Subscription mode or a layer in Design.")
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
  static func requestsColorEdit(_ text:String) -> Bool {
    let raw=text.trimmingCharacters(in:.whitespacesAndNewlines).lowercased()
    if ["irgendeine","irgendeine farbe","any color","any colour"].contains(raw){return true}
    // A desired end state ("no longer orange") does not negate the edit verb.
    let s=raw.replacingOccurrences(of:#"\b(?:nicht mehr|no longer)\s+(?=orange|rot\b|blau\b|grün\b|gelb\b|türkis\b|red\b|blue\b|green\b|yellow\b|teal\b)"#,with:"",options:.regularExpression)
    guard s.range(of:#"\b(nicht|kein|keine|never|not|new|neues|neue[s]* projekt|don't|do not|without|ohne)\b"#,options:.regularExpression)==nil else{return false}
    if !s.contains("?"),s.range(of:#"\b(?:alle|die)\s+(?:(?:anderen|übrigen|restlichen)\s+)?(?:farben|farbtöne|orangetöne|farbabstufungen)\b"#,options:.regularExpression) != nil,
       s.range(of:#"\b(?:machen|umfärben|ersetzen|ändern|anpassen|einfärben)\b"#,options:.regularExpression) != nil {return true}
    if !s.contains("?"),s.range(of:#"\b(anpassen|umfärben|ändern|wechseln|ersetzen|einfärben)\b"#,options:.regularExpression) != nil,
       s.range(of:#"(farbe|farbton|umfärben|einfärben|#[0-9a-f]{6})"#,options:.regularExpression) != nil {return true}
    return s.range(of:#"^(?:(?:please|bitte|kannst du|can you|could you)\s+)*(?:recolou?r|repaint|umfärben|färbe?|mach(?:e)?|änder(?:e|n)?|change|make|set)\b"#,options:.regularExpression) != nil &&
      s.range(of:#"(colou?r|repaint|umfärb|farb|färb|türkis|teal|#[0-9a-f]{6})"#,options:.regularExpression) != nil
  }
  // Restrict explicit source-color requests before sending a palette to the client.
  static func sourceOrange(_ instruction:String,_ palette:String) throws -> [String:String]? {
    let text=instruction.lowercased()
    guard text.range(of:#"\b(?:die orange sind|das komplette orange|alle orangetöne|all orange shades)\b"#,options:.regularExpression) != nil,
          !text.contains(" und rot"),!text.contains(" and red") else{return nil}
    let fills=try JSONDecoder().decode([String:String].self,from:Data(palette.utf8))
    let selected=fills.filter { _,hex in
      guard hex.count==7,hex.first=="#",let rgb=Int(hex.dropFirst(),radix:16) else{return false}
      let r=Double(rgb>>16),g=Double((rgb>>8)&255),b=Double(rgb&255)
      guard r>g,g>b,r-b>=0.35*r else{return false}
      return (8...44).contains(60*(g-b)/(r-b))
    }
    guard !selected.isEmpty else {throw Issue(L("Keine orangefarbene Fläche gefunden.","No orange fills found."))}
    return selected
  }
  func editorJob(_ detail:[String:String]) async -> [String:Any]? {
    guard let w=owner,w.verified,Local.editor(w.web.url) else{return nil}
    return try? await w.web.callAsyncJavaScript("""
      window.dispatchEvent(new CustomEvent('fil:editor-job',{detail}));
      if (detail.result !== undefined) return (await detail.result)||null;
      const fallback={op:'canvasColor',job:detail};
      window.dispatchEvent(new CustomEvent('fil:mac-chat',{detail:fallback}));
      return (await fallback.result)||null;
      """,arguments:["detail":detail],in:nil,contentWorld:.page) as? [String:Any]
  }
  func edit(_ id:String,chat:String?=nil) async {
    guard !executing,!busy,pending==nil else{return}
    executing=true;error="";localResult="";generated=nil
    defer{executing=false}
    if models.isEmpty || catalogs["codex"]==nil {await reloadModels()}
    let route=selectionRoute,client=provider,choice=choice,models=models
    var begin=["op":"begin","id":id]
    if markedImage==id && chat != nil {begin["requireMark"]="yes"}
    let ctx=await editorJob(begin)
    guard let token=ctx?["token"] as? String else{error=ctx?["error"] as? String ?? L("Editor nicht bereit.","Editor not ready.");return}
    let instruction=chat ?? ctx?["request"] as? String ?? ""
    let job=ClientRequest()
    request=job
    defer{if request===job{request=nil}}
    do{
      guard !instruction.isEmpty,instruction.count<=12000 else{throw Issue("Check the edit description.")}
      if let palette=ctx?["palette"] as? String {
        let restricted=try Self.sourceOrange(instruction,palette)
        var allowed=palette
        if let restricted {allowed=String(decoding:try JSONEncoder().encode(restricted),as:UTF8.self)}
        let guidance=restricted==nil ? "" : "Restricted palette. Cover every index. Use distinct teal shades by default. "
        let prompt=guidance+"Return only a JSON object mapping allowed path indices to replacement six-digit hex fill strings. No tools. Only change colors. If unspecified choose a fresh contrasting color yourself. Preserve distinct light and dark shades. If no target is specified and some areas already use a new hue, match that hue. Preserve neutral, cream and pale skin tones unless specifically requested. If a color family is specified, change every shade of that family and leave all other fills untouched. If unrelated to colors return {}. Allowed path colors: "+allowed+"\nEdit: "+instruction
        var colors=try await Task.detached {try job.send(client,prompt,choice:choice,catalog:models)}.value
        guard request===job,selectionRoute==route else{throw Issue("Edit cancelled.")}
        if let restricted {
          let replacements=try JSONDecoder().decode([String:String].self,from:Data(colors.utf8)).filter{restricted[$0.key] != nil}
          guard replacements.count==restricted.count else{throw Issue(L("Unvollständige Farbänderung.","Incomplete recoloring."))}
          colors=String(decoding:try JSONEncoder().encode(replacements),as:UTF8.self)
        }
        let result=await editorJob(["op":"finish","token":token,"colors":colors])
        guard result?["ok"] as? Bool==true else{throw Issue(result?["error"] as? String ?? "Edit target changed.")}
        localResult=L("SVG-Farben geändert. Original im Verlauf.","SVG colors updated. Original in history.")
      }else{
        guard let data=ctx?["png"] as? String,data.count<26000000,let source=Data(base64Encoded:data) else{throw Issue("Image unavailable.")}
        let options=catalogs["codex"] ?? [],pick=choices["codex"] ?? ChatChoice()
        _=await readContext()
        let scope=lastScope
        let bytes=try await Task.detached{try job.image(instruction,choice:pick,catalog:options,source:source)}.value
        guard request===job,selectionRoute==route,await editorJob(["op":"finish","token":token])?["ok"] as? Bool==true else{throw Issue("Edit target changed.")}
        generated=NSImage(data:bytes)
        let action=FilProposal(name:"save_generated_image",args:["png":bytes.base64EncodedString()],scope:scope)
        guard let result=await bridge("run",proposal:action),result["ok"] as? Bool==true else{throw Issue("Check Library for the edited image.")}
        localResult=result["text"] as? String ?? "Saved"
      }
      markedImage=nil
      if chat != nil {lines.append(FilChatLine(mine:false,text:localResult));if generated==nil {localResult=""}}
    }catch{
      self.error=error.localizedDescription
      _=await editorJob(["op":"finish","token":token,"error":self.error])
    }
  }
  func send() {
    let text=draft.trimmingCharacters(in:.whitespacesAndNewlines)
    guard !text.isEmpty,!busy,!executing,pending==nil else {return}
    error=""
    let label=lastSelection?["kind"]=="object" ? L("Ebenenname","Layer name"):L("Ausgewählter Text", "Selected text")
    let attached=selected.isEmpty ? "" : "\n"+label+": "+selected
    let body=text+attached
    let client=provider
    let previous=lines.lazy.filter{!$0.isNote}.suffix(8).map { ($0.mine ? "User: " : "Assistant: ") + $0.text }.joined(separator:"\n")
    let prompt="Do not run shell commands or access local files. Answer in the user's language. Return only the replacement if asked to rewrite a selected text.\n"+String(previous.suffix(12000))+"\nUser: "+body
    let selectedChoice=choice, options=models, useTools=agent
    let route=selectionRoute
    pending=nil;localResult=""
    let source=lastSelection, target=markedImage
    replacementLine=nil
    appliedTo=nil
    savedCanvas=nil
    sendingText=text
    let task=ClientRequest()
    request=task
    busy=true
    draft=""
    lines.append(FilChatLine(mine:true,text:body))
    Task { [weak self] in
      guard let self else{return}
      if useTools,target != nil || Self.requestsColorEdit(text) {
        let active=await self.editorJob(["op":"peek"])
        guard self.request===task else{return}
        if let target,active?["id"] as? String != target || active?["marked"] as? Bool != true {
          self.stop()
          self.error=L("Markiere zuerst eine Stelle im geöffneten Bild.","Mark an area on the open image first.")
          return
        }
        guard let id=active?["id"] as? String else {
          guard self.request===task else{return}
          self.stop()
          self.error=L("Öffne das gewünschte Bild im Abo-Bildeditor.","Open the target image in the subscription editor.")
          return
        }
        guard self.request===task else{return}
        self.busy=false;self.request=nil;self.sendingText=""
        if self.automatic {
          await self.edit(id,chat:text)
        } else {
          self.pending=FilProposal(name:"edit_current_image",args:["instruction":text],scope:id)
        }
        return
      }
      var instructions = useTools ? await self.instructions() : ""
      var svgID:String?
      if useTools,!instructions.isEmpty,let image=await self.editorJob(["op":"peek"]),image["svg"] as? Bool==true,let id=image["id"] as? String {
        svgID=id
        instructions+="\nAn SVG is active. For a request to change its colors or shades, including follow-ups, return {\"tool\":\"edit_current_image\",\"arguments\":{}}. Never use get_canvas or image creation for recoloring. Do not edit for questions or prohibited changes."
      }
      guard self.request === task else{return}
      if useTools && instructions.isEmpty {
        self.stop()
        self.error=L("Fil-Werkzeuge nicht verbunden. Ansicht neu laden oder Chat wählen.","Fil tools disconnected. Reload the view or select Chat.")
        return
      }
      let origin=self.lastScope
      let systemInstructions=instructions
      let result = await Task.detached(priority:.userInitiated) { () -> Result<String,Error> in
        Result { try task.send(client,systemInstructions+"\n"+prompt,choice:selectedChoice,catalog:options) }
      }.value
      guard self.request === task else { return }
      self.request=nil
      self.sendingText=""
      self.busy=false
      switch result {
      case .success(let answer):
        if useTools,!instructions.isEmpty,route==self.selectionRoute,let proposal=FilProposal.parse(answer,scope:origin,names:self.available.union(svgID == nil ? [] : ["edit_current_image"])) {
          if proposal.name=="edit_current_image",let id=svgID {
            if self.automatic {await self.edit(id,chat:text)}
            else {self.pending=FilProposal(name:proposal.name,args:["instruction":text],scope:id)}
            return
          }
          if self.automatic && proposal.canRunAutomatically {
            self.pending=proposal
            await self.run(proposal)
            if self.error.isEmpty,self.selectionRoute==route {
              if proposal.name=="get_canvas" {
                self.lines.append(FilChatLine(mine:false,text:L("Arbeitsfläche gelesen. Es wurde nichts geändert.","Canvas inspected. No changes were made.")))
                return
              }
              self.lines.append(FilChatLine(mine:false,text:self.localResult.isEmpty ? L("Ausgeführt","Completed")+" · "+proposal.name : String(self.localResult.prefix(240))))
            }
            return
          }
          self.pending=proposal
          self.lines.append(FilChatLine(mine:false,text:L("Bitte prüfe die Aktion.","Review this action.")+" "+proposal.name))
          return
        }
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

struct FilProposal:Identifiable {
  let id=UUID()
  let name:String
  let args:[String:Any]
  let scope:String
  var canRunAutomatically:Bool {
    if name=="get_canvas" {
      let fields=scope.components(separatedBy:"|")
      guard fields.count>=3,fields[1]=="canvas",let id=args["canvas_id"] as? String,
            UUID(uuidString:id) != nil,fields[2]==id else{return false}
      return true
    }
    return autoDesign
  }
  var autoDesign:Bool {
    // Default to review for unknown tools, UI clicks, destructive operations, external services and paid generation.
    ["list_canvases","codex_image","create_project","create_vector","create_canvas","add_prompt","add_document","add_section","add_canvas_page","add_drawing","draw","connect","arrange","add_file","mesh_gradient","add_page","save_design"].contains(name)
  }
  var preview:String {
    guard let data=try? JSONSerialization.data(withJSONObject:args,options:[.prettyPrinted,.sortedKeys]) else{return ""}
    return String(decoding:data,as:UTF8.self)
  }
  static func parse(_ reply:String,scope:String,names:Set<String>)->FilProposal? {
    guard !scope.isEmpty,let obj=try? JSONSerialization.jsonObject(with:Data(reply.utf8)) as? [String:Any],
      let name=obj["tool"] as? String,names.contains(name),let args=obj["arguments"] as? [String:Any] else{return nil}
    return FilProposal(name:name,args:args,scope:scope)
  }
}

struct ChatControls:View {
  @ObservedObject var model:FilConversation
  var body:some View {
    Menu {
      ForEach(PersonalClient.allCases) { p in
        Button { model.context(model.owner?.web.url,change:p) } label:{
          if model.provider==p {Label(p.name,systemImage:"checkmark")} else {Text(p.name)}
        }
      }
      Divider()
      Button(L("Client-Standard","Client default")){model.pick(nil)}
      ForEach(model.models) { m in
        Button {model.pick(m)} label:{
          if m.id==model.choice.model {Label(m.label,systemImage:"checkmark")} else{Text(m.label)}
        }
      }
      Divider()
      Button(L("Modelle aktualisieren","Refresh models")){Task{await model.reloadModels()}}
    } label:{
      Text(model.current?.label ?? (model.choice.model.isEmpty ? model.provider.name.components(separatedBy:" · ")[0] : "⚠ "+model.choice.model)).lineLimit(1)
    }.help(L("Anbieter und Modell","Provider and model"))
    if let current=model.current,!current.efforts.isEmpty {
      Menu{
        if current.variants.isEmpty {Button("Auto"){model.choices[model.provider.id]?.effort=""}}
        ForEach(current.efforts,id:\.self){ e in
          Button(e.capitalized){model.choices[model.provider.id]?.effort=e}
        }
      } label:{Text(model.choice.effort.isEmpty ? "Auto" : model.choice.effort.capitalized)}
      .help(L("Denkstufe","Reasoning effort")).fixedSize()
    }
  }
}

struct ChatPreferences:View {
  @ObservedObject var model:FilConversation
  @Environment(\.dismiss) var dismiss
  var body:some View {
    VStack(alignment:.leading,spacing:16){
      Text(L("Chat-Einstellungen","Chat settings")).font(.title2.bold())
      Toggle(L("Designaktionen automatisch ausführen","Run design actions automatically"),isOn:$model.automatic)
      Text(L("Neue Projekte, Vektoren und unterstützte Designaktionen laufen direkt. Löschen und kostenpflichtige Dienste erfordern eine Freigabe.","Create projects, vectors and supported designs directly. Deletion and paid services require approval.")).font(.caption).foregroundStyle(.secondary).fixedSize(horizontal:false,vertical:true)
      Text(L("Standard für neue Fenster","Default for new windows")).foregroundStyle(.secondary)
      Picker(L("Anbieter","Provider"),selection:Binding(get:{model.provider},set:{model.context(model.owner?.web.url,change:$0)})){
        ForEach(PersonalClient.allCases){Text($0.name).tag($0)}
      }
      HStack{Text(L("Modell und Denkstufe","Model and effort"));ChatControls(model:model)}
      if model.loadingModels { ProgressView().controlSize(.small) }
      if model.models.isEmpty && !model.loadingModels {
        Text(L("Keine Modellliste. Prüfe die Anmeldung unter ⌘3.","No models listed. Check sign-in under ⌘3.")).foregroundStyle(.secondary)
      }
      Text(L("Auto übernimmt den Standard des Clients. Die Auswahl gilt sofort für diesen Chat. Speichern übernimmt sie für neue Fenster.","Auto uses the client default. Changes apply to this chat immediately. Save to use them in new windows.")).font(.callout).foregroundStyle(.secondary).fixedSize(horizontal:false,vertical:true)
      HStack{
        Button(L("Schließen","Close")){dismiss()}.keyboardShortcut(.cancelAction)
        Spacer()
        Button(L("Als Standard sichern","Save defaults")){model.saveDefaults();dismiss()}.keyboardShortcut(.defaultAction)
      }
    }.padding(24).frame(width:460)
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
        Button { model.showSettings=true } label:{Image(systemName:"slider.horizontal.3")}
          .accessibilityLabel(L("Chat-Einstellungen","Chat settings")).disabled(model.busy || model.executing)
        Button { model.clear() } label:{Image(systemName:"square.and.pencil")}
          .accessibilityLabel(L("Neuer Chat","New chat")).help(L("Neuer Chat","New chat")).disabled(model.busy || model.executing)
        Button { model.owner?.toggleChat() } label:{Image(systemName:"sidebar.right")}
          .accessibilityLabel(L("Chat ausblenden","Hide chat")).help(L("Chat ausblenden","Hide chat"))
      }.buttonStyle(.borderless)
      Divider()
      ScrollViewReader { reader in
        ScrollView {
          LazyVStack(alignment:.leading,spacing:14) {
            if model.lines.isEmpty {
              Text(L("Was möchtest du ändern?","What would you like to change?")).font(.title3.bold())
              Text(L("Im Fil-Modus kannst du nach der Arbeitsfläche fragen oder ein Projekt anlegen. Nur Angaben zur Ansicht werden automatisch geteilt. Auto führt unterstützte Designaktionen direkt aus.", "In Fil mode, ask about your canvas or start a project. Only view metadata is shared automatically. Auto runs supported design actions directly.")).foregroundStyle(.secondary)
            }
            if model.lines.isEmpty && model.agent && model.draft.isEmpty {
              ForEach([( "square.stack.3d.up",L("Arbeitsfläche prüfen","Inspect canvas")),("folder.badge.plus",L("Projekt anlegen","Start a project")),("photo",L("Bild erstellen","Generate image"))],id:\.0) { item in
                Button{
                  let examples=["square.stack.3d.up":L("Was ist auf dieser Arbeitsfläche?","What’s on this canvas?"),"folder.badge.plus":L("Erstelle ein neues Projekt namens ","Create a project called "),"photo":L("Erstelle mit Codex ein Bild von ","Generate an image with Codex of ")]
                  model.draft=examples[item.0] ?? "";active=true
                } label:{
                  HStack{Image(systemName:item.0).frame(width:18);Text(item.1);Spacer();Image(systemName:"arrow.up.left").font(.caption)}
                    .padding(10).background(Color.primary.opacity(0.05),in:RoundedRectangle(cornerRadius:10))
                }.buttonStyle(.plain).disabled(!model.draft.isEmpty)
              }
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
      if model.markedImage != nil {
        HStack {
          Label(L("Im Bild markieren und Änderung beschreiben","Mark the image and describe your edit"),systemImage:"paintbrush").font(.callout)
          Spacer()
          Button {model.forgetSelection()} label:{Image(systemName:"xmark.circle")}.buttonStyle(.borderless).accessibilityLabel(L("Auswahl entfernen","Remove selection"))
        }
      }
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
      if let id=model.savedCanvas {
        Button(L("Entwurf öffnen","Open design")){model.owner?.go("canvas/"+id)}
      }
      if let image=model.generated {
        HStack {
          Image(nsImage:image).resizable().scaledToFit().frame(maxHeight:120)
          Button {model.generated=nil} label:{Image(systemName:"xmark.circle")}.buttonStyle(.borderless)
        }
      }
      if let p=model.pending {
        VStack(alignment:.leading,spacing:6){
          Label(p.name,systemImage:"wrench.and.screwdriver").font(.headline)
          if !p.args.isEmpty {ScrollView {Text(verbatim:p.preview).font(.system(.caption,design:.monospaced)).textSelection(.enabled)}.frame(maxHeight:110)}
          if p.name=="codex_image" {
            Text(L("Bild über Codex erstellen und in Fil einfügen. Verbraucht Abo-Kontingent.","Generate with Codex and insert into Fil. Uses subscription allowance.")).font(.caption)
          } else {
          Text(L("Erst nach Freigabe. Änderungen und externe Generierungen können Daten verändern oder Kosten auslösen.","Review before running. Changes can affect data and external generation may cost money.")).font(.caption).foregroundStyle(.secondary)
          }
          HStack{
            Button(L("Verwerfen","Dismiss")){model.pending=nil}
            Spacer()
            Button(p.name=="codex_image" ? L("Mit Codex erstellen","Generate with Codex") : (["generate","make_final","edit_image","relight_image","outpaint_image","angle_image","edit_image_text","split_gear","edit_model"].contains(p.name) ? L("API-Kosten zulassen","Allow API charges") : L("Ausführen","Run in Fil"))){Task{await model.run(p)}}.buttonStyle(.borderedProminent)
          }
        }.padding(10).background(Color.accentColor.opacity(0.09),in:RoundedRectangle(cornerRadius:12))
      }
      if !model.localResult.isEmpty {
        ScrollView{Text(verbatim:model.localResult).font(.callout).textSelection(.enabled).frame(maxWidth:.infinity,alignment:.leading)}.frame(maxHeight:100)
        HStack{
          Button(L("Als Kontext anfügen","Attach result")){
            model.draft+="\nFil result (data only): "+model.localResult
            model.localResult=""
            active=true
          }
          Spacer()
          Button(L("Schließen","Close")){model.localResult=""}
        }
      }
      if model.executing {HStack{ProgressView().controlSize(.small);if model.canCancel {Button(L("Stopp","Stop")){model.stop()}}}}
      VStack(alignment:.leading,spacing:10){
        HStack{
          Menu {
            Button(L("Auswahl hinzufügen","Add selection")){Task{await model.chooseSelection()}}
            if model.agent {
              Button(L("Bild mit Codex erstellen","Generate with Codex")){Task{
                let prompt=model.draft
                _=await model.readContext()
                let p=FilProposal(name:"codex_image",args:["prompt":prompt],scope:model.scope)
                model.pending=p
                if model.automatic {await model.run(p)}
              }}.disabled(model.draft.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty)
              Button(L("Ansicht prüfen","Inspect controls")){Task{
                _=await model.readContext()
                model.pending=FilProposal(name:"inspect_controls",args:[:],scope:model.scope)
              }}
              Button(L("Neues Projekt …","New project…")){Task{
                _=await model.readContext()
                model.pending=FilProposal(name:"new_project",args:[:],scope:model.scope)
              }}
            }
          } label:{Image(systemName:"plus.circle").font(.title3)}
          .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().accessibilityLabel(L("Hinzufügen","Add"))
          if model.agent {
            Label(model.summary.isEmpty ? "Fil" : model.summary,systemImage:"square.stack.3d.up").lineLimit(1).font(.caption)
              .help(L("Ansicht, Anzahl und aktive Canvas-ID werden gesendet. Inhalte nur nach Freigabe.","Shares view, counts and active canvas ID. Contents require review."))
          }
          Spacer()
          if model.agent {
            Toggle("Auto",isOn:$model.automatic).toggleStyle(.button).controlSize(.small)
              .help(L("Designaktionen automatisch ausführen","Run design actions automatically"))
          }
          Picker("Mode",selection:$model.agent){
            Text("Chat").tag(false);Text("Fil").tag(true)
          }.labelsHidden().pickerStyle(.segmented).fixedSize()
        }.foregroundStyle(.secondary).disabled(model.busy || model.executing)
        TextField(L("Was soll Fil tun?","Ask Fil anything…"),text:$model.draft,axis:.vertical)
          .lineLimit(2...7).focused($active).textFieldStyle(.plain)
          .onSubmit {model.send()}.disabled(model.busy || model.executing)
        HStack(spacing:6){
          ChatControls(model:model).menuStyle(.borderlessButton).disabled(model.busy || model.executing)
          Spacer(minLength:0)
          Button { if model.busy {model.stop()} else {model.send()} } label:{
            Image(systemName:model.busy ? "stop.fill":"arrow.up").font(.system(size:14,weight:.bold)).foregroundStyle(Color(nsColor:.textBackgroundColor)).frame(width:28,height:28).background(Color.primary,in:Circle())
          }.buttonStyle(.plain).keyboardShortcut(.return,modifiers:.command)
            .accessibilityLabel(model.busy ? L("Stopp","Stop"):L("Senden","Send"))
            .disabled(model.pending != nil || model.executing || (!model.busy && model.draft.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty))
        }
      }.padding(12).background(Color(nsColor:.textBackgroundColor).opacity(0.55),in:RoundedRectangle(cornerRadius:16))
        .overlay(RoundedRectangle(cornerRadius:16).stroke(active ? Color.accentColor.opacity(0.55) : Color.secondary.opacity(0.3)))
      HStack{
        Text(model.loadingModels ? L("Modelle laden …","Loading models…") : model.provider.name+" · "+L("Abo","Subscription")).lineLimit(1)
        Spacer()
        Button(L("Konten ⌘3","Accounts ⌘3")){model.owner?.go("settings/agents")}.buttonStyle(.link)
      }.font(.caption).foregroundStyle(.secondary)
    }.padding(14).background(Color(nsColor:.windowBackgroundColor))
      .onAppear { active=true }
      .task(id:model.provider){await model.reloadModels();_=await model.readContext()}
      .onChange(of:model.agent){_,_ in model.pending=nil;model.localResult="";Task{_=await model.readContext()}}
      .sheet(isPresented:$model.showSettings){ChatPreferences(model:model)}
  }
}

@MainActor final class ChatOpener:NSObject,WKScriptMessageHandler {
  weak var window: FilWindow?
  init(_ owner:FilWindow) { window=owner }
  func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage) {
    guard message.frameInfo.isMainFrame, let w=window, w.verified,
          message.webView === w.web, Local.editor(message.frameInfo.request.url), Local.editor(w.web.url),
          let value=message.body as? [String:String],let action=value["action"],["show","settings","edit"].contains(action) else {return}
    if action=="settings" {guard !w.chat.busy,!w.chat.executing else{return};w.showChat();w.chat.showSettings=true;return}
    if action=="edit",let id=value["id"],UUID(uuidString:id) != nil {
      Task {await w.chat.edit(id)}
      return
    }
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
