// steno-callwatch: who is in a call and who is talking, as the call app
// shows it, for StenoAI's speaker names (app/call-names.js).
//
//   steno-callwatch MS
//     -> one JSON line every MS ms until stdin closes: the call app's meeting
//        windows as accessibility trees {"t","app","windows":[{"title","id","tree"}]},
//        or {"t","error"}. app/call-names-parse.js reads the trees.
//   steno-callwatch trusted
//     -> {"trusted":bool}: whether StenoAI may use Accessibility.
//
// Read-only: nothing in the call app is clicked or changed, and what someone
// types (text fields) is never copied. Zoom, Teams, Webex, and Google Meet in
// Chrome, Arc, Brave, Edge, Safari or Firefox.
//
// Ported from Yogurt's Mac helper (https://github.com/FrigadeHQ/yogurt,
// app/native/yogurt-mac/main.swift at 73dae5d5, MIT License, Copyright (c)
// 2026 Frigade; the comments below are Yogurt's and cite its issues). Left
// out: reading a browser's tab title with AppleScript (it would ask for
// Automation permission), the diagnostic dump of missed Teams windows (it
// carries names), and the private window-number API.

import AppKit
import ApplicationServices
import Foundation

func out(_ v: Any) { FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: v, options: [.sortedKeys])); print() }
func fail(_ msg: String) -> Never { FileHandle.standardError.write((msg + "\n").data(using: .utf8)!); exit(1) }

let callApps = ["us.zoom.xos", "com.microsoft.teams2", "com.microsoft.teams", "Cisco-Systems.Spark", "com.cisco.webexmeetingsapp",
                "com.google.Chrome", "company.thebrowser.Browser", "com.brave.Browser", "com.microsoft.edgemac", "com.apple.Safari", "org.mozilla.firefox"]

// MARK: names from calls (Accessibility)

/**
 * Who is in a call and who is talking, as the call app shows it: its meeting windows copied out of the accessibility
 * tree, read-only (nothing is clicked or changed in the app). Only the call app Yogurt was told about, the frontmost
 * one first. Yogurt reads the tree (src/main/callNames/parse.ts). Chromium and Electron build a page's tree only when
 * an assistive app asks, so they are asked the way screen readers do (AXManualAccessibility): see askTree.
 */
let axKeys = [kAXRoleAttribute, kAXSubroleAttribute, kAXDescriptionAttribute, kAXTitleAttribute, kAXValueAttribute, kAXIdentifierAttribute, "AXDOMClassList", kAXChildrenAttribute, kAXSizeAttribute, "AXDOMIdentifier"] as [String]
let chromium: Set<String> = ["com.google.Chrome", "company.thebrowser.Browser", "com.ardia.browser", "company.thebrowser.dia", "com.brave.Browser", "com.microsoft.edgemac", "com.microsoft.teams", "com.microsoft.teams2"]
var askedTree = Set<pid_t>()

/// Asks a Chromium or Electron app to build its page's accessibility tree, once per process. A browser is asked only
/// once a window is a Meet call. Teams is asked before looking: a Teams window counts as a call only by its Leave or
/// Mute button, and Teams shows those only once asked, so asking afterwards never finds a call (#111).
func askTree(_ app: AXUIElement, _ r: NSRunningApplication, force: Bool = false) {
  guard let id = r.bundleIdentifier, chromium.contains(id), !askedTree.contains(r.processIdentifier) else { return }
  guard force || id.hasPrefix("com.microsoft.teams") else { return }
  let manual = AXUIElementSetAttributeValue(app, "AXManualAccessibility" as CFString, kCFBooleanTrue)
  // AXManualAccessibility is Electron's. Chrome, and the new Teams (Chromium in a web view, not Electron), can ignore it
  // and show only their own frame, never the page: a Meet call read 0 names that way, and a Teams call never had a Leave
  // button (#138). Screen readers ask with AXEnhancedUserInterface, which Chromium honours. It can slow window
  // animations in that app, so it is turned back off when the watch ends (resetTrees).
  let asked = AXUIElementSetAttributeValue(app, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)
  if asked == .success { enhanced.append(r.processIdentifier) }
  // A busy app (Teams joining a call) can time out: it is asked again on the next reading until it answers. The new Teams
  // answers neither ask (not implemented) and builds its page anyway, so that answer is final and not worth a log (#138).
  if manual == .cannotComplete && asked == .cannotComplete { lastControlLook = "asking for the tree timed out" }
  else { askedTree.insert(r.processIdentifier) }
}

/// the browsers asked with AXEnhancedUserInterface, to turn it back off when the watch ends
var enhanced: [pid_t] = []
func resetTrees() {
  for pid in enhanced { AXUIElementSetAttributeValue(AXUIElementCreateApplication(pid), "AXEnhancedUserInterface" as CFString, kCFBooleanFalse) }
  enhanced = []
}

func axAttr(_ e: AXUIElement, _ name: String) -> AnyObject? {
  var v: AnyObject?
  return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil
}
func axText(_ v: AnyObject?) -> String? {
  guard let s = v as? String, !s.isEmpty else { return nil }
  return s.count > 300 ? String(s.prefix(300)) : s
}

/** one element and what is under it, depth and element count bounded (Zoom's toolbar lists itself as its own child) */
/// When the reading under way stops walking the tree. Each question to an app can take its messaging timeout, and a
/// slow Zoom made a reading of 1,500 elements take minutes, so the reader went quiet for 18 minutes of a call (12-03).
/// Past it, what was read so far goes out: a partial reading beats none.
var readDeadline = Date.distantFuture

func axCopy(_ e: AXUIElement, depth: Int, maxDepth: Int, budget: inout Int, zoom: Bool) -> [String: Any] {
  budget -= 1
  if Date() > readDeadline { budget = 0 }
  var raw: CFArray?
  AXUIElementCopyMultipleAttributeValues(e, axKeys as CFArray, AXCopyMultipleAttributeOptions(rawValue: 0), &raw)
  let vals = (raw as? [AnyObject]) ?? []
  // a missing attribute comes back as an AXValue error: only real values count
  func at(_ i: Int) -> AnyObject? {
    guard i < vals.count else { return nil }
    let v = vals[i]
    if CFGetTypeID(v) == AXValueGetTypeID() && AXValueGetType(v as! AXValue) == .axError { return nil }
    return v
  }
  var n: [String: Any] = [:]
  let role = axText(at(0)) ?? ""
  n["r"] = role
  if let x = axText(at(1)) { n["s"] = x }
  if let x = axText(at(2)) { n["d"] = x }
  if let x = axText(at(3)) { n["t"] = x }
  // what someone types is never copied
  if role != "AXTextField" && role != "AXTextArea", let x = axText(at(4)) { n["v"] = x }
  // a page element's id ("hangup-button") is its DOM id; Chromium may not give it as AXIdentifier (#138)
  if let x = axText(at(5)) ?? axText(at(9)) { n["i"] = x }
  if let c = at(6) as? [String], !c.isEmpty { n["c"] = Array(c.prefix(20)) }
  if role == "AXTabGroup", let size = at(8), CFGetTypeID(size) == AXValueGetTypeID() {
    var sz = CGSize.zero
    if AXValueGetValue(size as! AXValue, .cgSize, &sz) { n["w"] = Int(sz.width); n["h"] = Int(sz.height) }
  }
  // a Zoom tile's description ("Name, Computer audio muted, …") says it all; its children are buttons.
  // The gallery around the tiles is also a tab group ("Gallery view"), so only a described list stops the walk.
  if zoom && role == "AXTabGroup", let d = n["d"] as? String, d.contains(",") { return n }
  guard depth < maxDepth, let kids = at(7) as? [AXUIElement], !kids.isEmpty else { return n }
  var out: [[String: Any]] = []
  for k in kids {
    if budget <= 0 { break }
    out.append(axCopy(k, depth: depth + 1, maxDepth: maxDepth, budget: &budget, zoom: zoom))
  }
  n["k"] = out
  return n
}

/** the windows of a call app that hold the call */
let callControls: Set<String> = ["leave", "leave call", "hang up", "end call", "mute mic", "unmute mic", "close participants pane"]

/// Whether one element is a control only a call has: by its label ("Leave", "Leave (⌘⇧H)") or, in Teams, its page id
func isCallControl(_ e: AXUIElement) -> Bool {
  if axText(axAttr(e, "AXDOMIdentifier")) == "hangup-button" { return true }
  for key in [kAXDescriptionAttribute, kAXTitleAttribute] as [String] {
    // a label can carry its shortcut: "Leave (⌘⇧H)"
    if let s = axText(axAttr(e, key)) {
      let plain = s.replacingOccurrences(of: #"\s*\([^)]*\)\s*$"#, with: "", options: .regularExpression).trimmingCharacters(in: .whitespaces).lowercased()
      if callControls.contains(plain) { return true }
    }
  }
  return false
}

/// What the last look for call controls found, for the log when no window is a call (#111)
var lastControlLook = ""

/// Chromium's own search of a page for its buttons, in one call
func searchButtons(_ e: AXUIElement) -> (AXError, [AXUIElement]) {
  let predicate: [String: Any] = ["AXSearchKey": "AXButtonSearchKey", "AXResultsLimit": 500, "AXDirection": "AXDirectionNext", "AXImmediateDescendantsOnly": false, "AXVisibleOnly": false]
  var found: AnyObject?
  let err = AXUIElementCopyParameterizedAttributeValue(e, "AXUIElementsForSearchPredicate" as CFString, predicate as CFTypeRef, &found)
  return (err, (found as? [AXUIElement]) ?? [])
}

/// Whether a window has a button that only a call has. A Teams meeting window is a whole web page: its Leave button sits
/// thousands of elements in, past any walk that stays cheap (#111). Chromium can search its own page for buttons in one
/// call, so that comes first; a walk of at most `budget` elements is the fallback. The window itself can refuse the
/// search while the page in it (its AXWebArea) answers, so the walk searches the first pages it meets (#138).
func hasCallControl(_ w: AXUIElement, budget: Int = 1500) -> Bool {
  var note: String
  let (err, buttons) = searchButtons(w)
  if err == .success {
    if buttons.contains(where: isCallControl) { return true }
    note = "search saw buttons, none a call control"
  } else {
    note = "search unavailable (\(err.rawValue))"
  }
  var left = budget, queue = [w], pages = 0
  while !queue.isEmpty && left > 0 {
    let e = queue.removeFirst(); left -= 1
    let role = axText(axAttr(e, kAXRoleAttribute)) ?? ""
    if (role == "AXButton" || role == "AXMenuItem" || role == "AXCheckBox") && isCallControl(e) { return true }
    // Chromium hides the rest of a page from accessibility while a modal popup is open in it (aria-modal): a Teams call
    // with a popup open shows only the popup, never its Leave button (#138)
    if role == "AXWebArea", let kids = axAttr(e, kAXChildrenAttribute) as? [AXUIElement], kids.count == 1 {
      let classes = (axAttr(kids[0], "AXDOMClassList") as? [String]) ?? []
      let sub = axText(axAttr(kids[0], kAXSubroleAttribute)) ?? ""
      if sub == "AXApplicationDialog" || sub == "AXDialog" || classes.contains(where: { $0.contains("Popover") || $0.contains("Dialog") }) {
        if !note.contains("page shows only a popup") { note += "; page shows only a popup" }
      }
    }
    if role == "AXWebArea" && err != .success && pages < 2 {
      pages += 1
      let (pageErr, pageButtons) = searchButtons(e)
      if pageButtons.contains(where: isCallControl) { return true }
      note += pageErr == .success ? "; page search saw buttons, none a call control" : "; page search unavailable (\(pageErr.rawValue))"
    }
    queue.append(contentsOf: (axAttr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [])
  }
  // no page in the window at all means the app never built it: what an unasked Chromium shows (#138)
  note += left <= 0 ? "; walk stopped at \(budget) elements" : pages == 0 ? "; walk saw the whole window, no page in it" : "; walk saw the whole window"
  // every window looked at, each said once, so the log says what each one gave
  if !lastControlLook.contains(note) { lastControlLook += (lastControlLook.isEmpty ? "" : " | ") + note }
  return false
}

func isMeetTitle(_ t: String) -> Bool { t.range(of: #"\bMeet\b"#, options: .regularExpression) != nil }

/// The call windows, and the tab title when the one window was chosen by it because its accessibility title does not say Meet (Ardia's is "Ardia").
func callWindows(_ app: AXUIElement, _ id: String) -> (wins: [AXUIElement], tab: String?) {
  let all = (axAttr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? []
  if id == "us.zoom.xos" {
    // The window list leaves out a window on another desktop or in full screen, but the app's children still have it:
    // a full-screen Zoom 7.2.5 meeting read as out of sight after 13 s and was never read again (#230), while its
    // children showed the meeting window the whole call
    let kids = ((axAttr(app, kAXChildrenAttribute) as? [AXUIElement]) ?? []).filter { k in
      (axText(axAttr(k, kAXRoleAttribute)) ?? "") == "AXWindow" && !all.contains { CFEqual($0, k) }
    }
    return ((all + kids).filter { w in
      let ident = axText(axAttr(w, kAXIdentifierAttribute)) ?? "", title = axText(axAttr(w, kAXTitleAttribute)) ?? ""
      // while the person shares their screen Zoom hides the meeting window and shows its floating video window
      // ("zoom floating video window"), which still shows the tiles and who is talking
      return ident.hasPrefix("zm.meeting") || title.hasPrefix("Zoom Meeting") || title.hasPrefix("Zoom Webinar") || title == "zoom floating video window"
    }, nil)
  }
  // Teams keeps its chat and calendar in windows shaped like the call's: only a window with a call control (Leave,
  // Mute) is a call, so an open chat can't hide a call in another app (#72). The same controls as Linux (calls.rs).
  // Each window is asked for its page too, one cheap call each: that made Ardia build its page (#123), and the app-wide
  // ask alone left Teams with no Leave button (#138).
  if id.hasPrefix("com.microsoft.teams") {
    for w in all.prefix(8) { AXUIElementSetAttributeValue(w, "AXManualAccessibility" as CFString, kCFBooleanTrue) }
    return (all.filter { hasCallControl($0) }, nil)
  }
  // Webex's meeting surfaces have stable accessibility identifiers; exclude its home window so it cannot hide another
  // call app when a recording was started by hand.
  if id == "Cisco-Systems.Spark" || id == "com.cisco.webexmeetingsapp" {
    return (all.filter { w in
      let ident = axText(axAttr(w, kAXIdentifierAttribute)) ?? ""
      return ident == "FloatingMediaWindow" || ident == "PopOutWindow"
    }, nil)
  }
  // a browser: only windows whose front tab is a Meet call
  let meet = all.filter { w in isMeetTitle(axText(axAttr(w, kAXTitleAttribute)) ?? "") }
  return (meet, nil)
}


func watchCalls(every: Int, ids: [String]) {
  // StenoAI closes stdin to stop the watch (and a crashed StenoAI closes it too)
  DispatchQueue.global().async { _ = FileHandle.standardInput.readDataToEndOfFile(); DispatchQueue.main.sync { resetTrees() }; exit(0) }
  let line = { (v: [String: Any]) in
    guard let d = try? JSONSerialization.data(withJSONObject: v) else { return }
    FileHandle.standardOutput.write(d); FileHandle.standardOutput.write("\n".data(using: .utf8)!)
  }
  while true {
    let started = Date()
    readDeadline = started.addingTimeInterval(2)
    let t = Int(started.timeIntervalSince1970 * 1000)
    if !AXIsProcessTrusted() {
      line(["t": t, "error": "not-trusted"])
    } else {
      // the frontmost of the call apps that shows a call, else the first one that does
      lastControlLook = ""
      let front = NSWorkspace.shared.frontmostApplication?.processIdentifier
      let running = ids.compactMap { NSRunningApplication.runningApplications(withBundleIdentifier: $0).first }
        .sorted { a, _ in a.processIdentifier == front }
      var found: (NSRunningApplication, AXUIElement, [AXUIElement])?
      for r in running {
        let app = AXUIElementCreateApplication(r.processIdentifier)
        AXUIElementSetMessagingTimeout(app, 0.3)
        askTree(app, r)
        let (wins, _) = callWindows(app, r.bundleIdentifier ?? "")
        if !wins.isEmpty { found = (r, app, wins); break }
      }
      if let (target, app, wins) = found, let id = target.bundleIdentifier {
        askTree(app, target, force: true)
        // Asking the whole browser can still leave only its tabs and sidebar; asking the window itself makes it build
        // the page (#123). It is one cheap call, so every reading asks again.
        if chromium.contains(id) && !id.hasPrefix("com.microsoft.teams") {
          for w in wins.prefix(4) { AXUIElementSetAttributeValue(w, "AXManualAccessibility" as CFString, kCFBooleanTrue) }
        }
        let zoom = id == "us.zoom.xos"
        var budget = zoom ? 1500 : 4000
        let out = wins.prefix(4).map { w -> [String: Any] in
          var o: [String: Any] = ["tree": axCopy(w, depth: 0, maxDepth: zoom ? 14 : 40, budget: &budget, zoom: zoom)]
          if let title = axText(axAttr(w, kAXTitleAttribute)) { o["title"] = title }
          if let x = axText(axAttr(w, kAXIdentifierAttribute)) { o["id"] = x }
          return o
        }
        line(["t": t, "app": id, "windows": out])
      } else {
        line(["t": t, "error": running.isEmpty ? "not-running" : lastControlLook.isEmpty ? "no-call-window" : "no-call-window (\(lastControlLook))"])
      }
    }
    // a slow app (a big page) is read less often, so the reading never takes much of the Mac
    let took = Date().timeIntervalSince(started)
    RunLoop.current.run(until: Date(timeIntervalSinceNow: max(Double(every) / 1000, took * 2)))
  }
}

let args = Array(CommandLine.arguments.dropFirst())
switch args.first {
case "trusted":
  out(["trusted": AXIsProcessTrusted()])
case let ms? where Int(ms) != nil:
  watchCalls(every: max(100, Int(ms)!), ids: callApps)
default:
  fail("usage: steno-callwatch MS | trusted")
}
