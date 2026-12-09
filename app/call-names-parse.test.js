/*
 * Generated: Yogurt's parser test suite (app/test/callParse.test.ts, commit
 * 73dae5d5, MIT, Copyright (c) 2026 Frigade) bundled with esbuild and run
 * under node:test through a small vitest shim, against Steno's copy of the
 * parser (call-names-parse.js). Its few nameFor checks exercise Yogurt's
 * attribute.ts, bundled in here; Steno's own port of that is
 * src/call_names.py (tests/test_call_names.py).
 */
/* eslint-disable */
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// vitest-shim.js
var require_vitest_shim = __commonJS({
  "../../cn-build/vitest-shim.js"(exports2, module2) {
    var { describe: describe2, test } = require("node:test");
    var assert = require("node:assert");
    var plain = (v) => v === void 0 ? v : JSON.parse(JSON.stringify(v));
    function matchers(v, negate) {
      const check = (ok, msg) => assert.ok(negate ? !ok : ok, msg);
      const has = (h, n) => typeof h === "string" ? h.includes(n) : Array.isArray(h) && h.some((x) => {
        try {
          assert.deepStrictEqual(plain(x), plain(n));
          return true;
        } catch {
          return false;
        }
      });
      return {
        toEqual: (e) => {
          if (negate) assert.notDeepStrictEqual(plain(v), plain(e));
          else assert.deepStrictEqual(plain(v), plain(e));
        },
        toBe: (e) => check(Object.is(v, e), `expected ${JSON.stringify(v)} ${negate ? "not " : ""}to be ${JSON.stringify(e)}`),
        toBeNull: () => check(v === null, `expected ${JSON.stringify(v)} ${negate ? "not " : ""}to be null`),
        toBeUndefined: () => check(v === void 0, "expected undefined"),
        toContain: (n) => check(has(v, n), `expected ${JSON.stringify(v)} ${negate ? "not " : ""}to contain ${JSON.stringify(n)}`),
        toHaveLength: (n) => check(v.length === n, `expected length ${n}, got ${v.length}`),
        toMatch: (re) => check(typeof re === "string" ? v.includes(re) : re.test(v), `expected ${JSON.stringify(v)} to match ${re}`),
        toBeGreaterThan: (n) => check(v > n, `expected ${v} > ${n}`),
        toBeLessThan: (n) => check(v < n, `expected ${v} < ${n}`)
      };
    }
    function expect2(v) {
      const m = matchers(v, false);
      m.not = matchers(v, true);
      return m;
    }
    function it2(name, fn) {
      return test(name, fn);
    }
    it2.each = (rows) => (name, fn) => rows.forEach((row, i) => {
      const args = Array.isArray(row) ? row : [row];
      let n = 0;
      const title = String(name).replace(/%[sdijo#]/g, (m) => m === "%#" ? String(i) : String(args[n++]));
      test(title, () => fn(...args));
    });
    module2.exports = { describe: describe2, it: it2, expect: expect2 };
  }
});

// callParse.test.ts
var import_vitest = __toESM(require_vitest_shim());
var import_STENO_PARSE = require("./call-names-parse");

// yogurt/app/src/main/callNames/attribute.ts
var HOLD_MS = 2e3;
var MOST = 0.5;
var SUFFIX = /^(jr|sr|ii|iii|iv|phd|md|esq)\.?$/;
var norm = (s) => {
  const flat = s.normalize("NFKC").replace(/\s+/g, " ").trim().toLocaleLowerCase();
  const m = /^([^,@]+),\s*([^,@]+)$/.exec(flat);
  if (!m) return flat;
  const family = m[1].trim(), given = m[2].trim();
  const plain = (x) => x.length > 0 && x.split(" ").length <= 3;
  return plain(family) && plain(given) && !SUFFIX.test(given) ? `${given} ${family}` : flat;
};
var isMe = (name, s, o) => {
  const n = norm(name);
  return s.me != null && norm(s.me) === n || (o.myNames ?? []).some((m) => m && norm(m) === n);
};
var STEADY_SPAN_MS = 15e4;
var STEADY_MIN = 40;
var STEADY_SHARE = 0.8;
var CROWDED_SHARE = 0.5;
function steadyMarks(sorted, atMs, o) {
  const seen = sorted.filter((s) => s.ok !== false && s.participants.length && Math.abs(s.ms - atMs) <= STEADY_SPAN_MS);
  if (seen.length < STEADY_MIN) return /* @__PURE__ */ new Set();
  const marked = /* @__PURE__ */ new Map();
  let crowded = 0;
  for (const s of seen) {
    const others = new Set(s.speaking.filter((p) => !isMe(p, s, o)).map(norm));
    if (others.size >= 2) crowded++;
    for (const p of others) marked.set(p, (marked.get(p) ?? 0) + 1);
  }
  if (crowded < CROWDED_SHARE * seen.length) return /* @__PURE__ */ new Set();
  return new Set([...marked].filter(([, n]) => n >= STEADY_SHARE * seen.length).map(([p]) => p));
}
function whoAt(s, o, steady = /* @__PURE__ */ new Set()) {
  if (s.ok === false) return null;
  const people = s.participants.filter((p, i) => s.participants.findIndex((q) => norm(q) === norm(p)) === i);
  const roster = new Set(people.map(norm));
  const speakerOutsideRoster = s.speaking.some((p) => !isMe(p, s, o) && !roster.has(norm(p)));
  if (people.length === 2 && (s.most ?? 2) <= 2 && !speakerOutsideRoster) {
    const mine = people.filter((p) => isMe(p, s, o));
    if (mine.length === 1) return people.find((p) => !isMe(p, s, o));
  }
  const others = [...new Set(s.speaking.filter((p) => !isMe(p, s, o) && !steady.has(norm(p))))];
  return others.length === 1 ? others[0] : null;
}
function nameFor(span, samples, o = {}) {
  if (!samples.length) return null;
  const sorted = [...samples].sort((a, b) => a.ms - b.ms);
  const at = (i) => [sorted[i].ms, Math.min(sorted[i + 1]?.ms ?? Infinity, sorted[i].ms + HOLD_MS)];
  const steady = steadyMarks(sorted, (span.startMs + span.endMs) / 2, o);
  if (span.endMs <= span.startMs) {
    for (let i = sorted.length - 1; i >= 0; i--) {
      const [a, b] = at(i);
      if (a <= span.startMs) return span.startMs < b ? whoAt(sorted[i], o, steady) : null;
    }
    return null;
  }
  const time = /* @__PURE__ */ new Map();
  for (let i = 0; i < sorted.length; i++) {
    const [a, b] = at(i);
    const overlap = Math.min(b, span.endMs) - Math.max(a, span.startMs);
    if (overlap <= 0) continue;
    const who = whoAt(sorted[i], o, steady);
    if (who) time.set(who, (time.get(who) ?? 0) + overlap);
  }
  const [best] = [...time].sort((x, y) => y[1] - x[1]);
  return best && best[1] > MOST * (span.endMs - span.startMs) ? best[0] : null;
}

// callParse.test.ts
var node = (r, o = {}, ...k) => ({ r, ...o, ...k.length ? { k } : {} });
var win = (tree, title) => ({ title, tree });
var zoomTileNode = (d) => node("AXTabGroup", { d, w: 320, h: 180 });
var zoomRow = (text) => node("AXRow", {}, node("AXCell", {}, node("AXStaticText", { v: text }), node("AXImage", { d: "Computer audio unmuted" })));
var zoomWindow = (tiles, rows = [], extra = []) => win(node(
  "AXWindow",
  { i: "zm.meeting.window.main" },
  node("AXGroup", {}, ...tiles.map(zoomTileNode)),
  ...rows.length ? [node("AXScrollArea", {}, node("AXOutline", { d: "Participants list" }, ...rows.map(zoomRow)))] : [],
  node("AXButton", { d: "Mute my audio", i: "audio" }),
  ...extra
));
(0, import_vitest.describe)("Zoom", () => {
  (0, import_vitest.it)("reads a tile: the name, whether it carries the active-speaker mark, and whether it is muted", () => {
    (0, import_vitest.expect)((0, import_STENO_PARSE.zoomTile)("Ana Ruiz, Computer audio unmuted, Video off, Active speaker")).toEqual({ name: "Ana Ruiz", talking: true, muted: false });
    (0, import_vitest.expect)((0, import_STENO_PARSE.zoomTile)("Ana Ruiz, Computer audio muted, Video on")).toEqual({ name: "Ana Ruiz", talking: false, muted: true });
    (0, import_vitest.expect)((0, import_STENO_PARSE.zoomTile)("Smith, Dana (Host), Computer audio unmuted")).toEqual({ name: "Smith, Dana", talking: false, muted: false });
    (0, import_vitest.expect)((0, import_STENO_PARSE.zoomTile)("Ana Ruiz, Audio de la computadora no silenciado, Orador activo")).toEqual({ name: "Ana Ruiz", talking: true, muted: false });
    (0, import_vitest.expect)((0, import_STENO_PARSE.zoomTile)("Mute my audio")).toBeNull();
    (0, import_vitest.expect)((0, import_STENO_PARSE.zoomTile)("Share screen, Alt+S")).toBeNull();
  });
  (0, import_vitest.it)('a call of three: the marked tile talks; "(me)" in the list is the person using Yogurt', () => {
    const r = (0, import_STENO_PARSE.readCall)("zoom", [zoomWindow(
      ["Alex Morgan, Computer audio unmuted, Video on", "Dana Smith, Computer audio unmuted, Video off, Active speaker", "Ann Lee, Computer audio muted, Video off"],
      ["Alex Morgan (me)", "Dana Smith (Host)", "Ann Lee"]
    )]);
    (0, import_vitest.expect)(r).toEqual({ speaking: ["Dana Smith"], participants: ["Alex Morgan", "Dana Smith", "Ann Lee"], me: "Alex Morgan" });
  });
  (0, import_vitest.it)('the host using Yogurt: "(Host, me)" is one tag group, so the name is clean and known to be "me"', () => {
    const r = (0, import_STENO_PARSE.readCall)("zoom", [zoomWindow(["Alex Morgan, Computer audio unmuted"], ["Alex Morgan (Host, me)", "Ann Lee (Co-host)"])]);
    (0, import_vitest.expect)(r).toEqual({ speaking: [], participants: ["Alex Morgan", "Ann Lee"], me: "Alex Morgan" });
  });
  (0, import_vitest.it)('with the list closed nobody is known to be "me"; with nobody marked nobody talks', () => {
    const r = (0, import_STENO_PARSE.readCall)("zoom", [zoomWindow(["Alex Morgan, Computer audio unmuted", "Dana Smith, Computer audio unmuted"])]);
    (0, import_vitest.expect)(r).toEqual({ speaking: [], participants: ["Alex Morgan", "Dana Smith"], me: null });
  });
  (0, import_vitest.it)("the small floating window says who is talking", () => {
    const r = (0, import_STENO_PARSE.readCall)("zoom", [win(node("AXWindow", {}, node("AXStaticText", { v: "Talking: Dana Smith" })))]);
    (0, import_vitest.expect)(r.speaking).toEqual(["Dana Smith"]);
  });
  import_vitest.it.each([
    "Talking points",
    // The native accessibility reader clips a text value at 300 characters, even mid-word.
    ("Talking: " + "The draft has a section we still need to revise before the review. ".repeat(5)).slice(0, 300),
    "Talking: Ready?"
  ])("leaves a line unnamed when Zoom exposes speech as static text (%#)", (v) => {
    const snapshot = zoomWindow([], [], [node("AXStaticText", { v })]);
    const reading = (0, import_STENO_PARSE.readCall)("zoom", [snapshot]);
    (0, import_vitest.expect)(nameFor({ startMs: 0, endMs: 800 }, [{ ms: 0, ...reading }])).toBeNull();
  });
  import_vitest.it.each([{ i: "captions" }, { d: "Live Transcript" }])("ignores caption text beside a localized speaker label (%#)", (panel) => {
    const captions = node("AXGroup", panel, node("AXStaticText", { v: "Talking: First Draft" }));
    const label = node("AXStaticText", { v: "\u6B63\u5728\u53D1\u8A00\uFF1A\u674E\u660E" });
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("zoom", [zoomWindow([], [], [captions, label])]).speaking).toEqual(["\u674E\u660E"]);
  });
  (0, import_vitest.it)("a Zoom that changed its window reads as nothing, never a wrong name", () => {
    const r = (0, import_STENO_PARSE.readCall)("zoom", [win(node("AXWindow", {}, node("AXGroup", { d: "Dana Smith" }), node("AXTabGroup", { d: "Chat" }), node("AXStaticText", { v: "Dana Smith" })))]);
    (0, import_vitest.expect)(r).toEqual({ speaking: [], participants: [], me: null });
  });
  (0, import_vitest.it)("reads the same signals from AT-SPI roles (Linux): page tab, label, table row, tree table", () => {
    const tree = node(
      "frame",
      { t: "Zoom Meeting" },
      node("page tab", { d: "Ana Ruiz, Computer audio unmuted, Active speaker" }),
      node("label", { t: "Talking: Ann Lee" }),
      node("tree table", { t: "Participants list" }, node("table row", {}, node("label", { t: "Alex Morgan (me)" })))
    );
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("zoom", [win(tree)])).toEqual({ speaking: ["Ana Ruiz", "Ann Lee"], participants: ["Ana Ruiz", "Alex Morgan"], me: "Alex Morgan" });
  });
  (0, import_vitest.it)("reads a tile whose words are its name (UI Automation on Windows has no separate description)", () => {
    const tree = node(
      "frame",
      { t: "Zoom Meeting" },
      node("page tab", { t: "Ana Ruiz, Computer audio unmuted, Active speaker" }),
      node("page tab", { t: "Chat" })
    );
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("zoom", [win(tree)])).toEqual({ speaking: ["Ana Ruiz"], participants: ["Ana Ruiz"], me: null });
  });
  (0, import_vitest.it)('reads the Linux Zoom Workplace tile: a push button named "video item <name>"', () => {
    (0, import_vitest.expect)((0, import_STENO_PARSE.zoomLinuxTile)("video item Ana Ruiz Active Speaker")).toEqual({ name: "Ana Ruiz", talking: true });
    (0, import_vitest.expect)((0, import_STENO_PARSE.zoomLinuxTile)("video item Ana Ruiz")).toEqual({ name: "Ana Ruiz", talking: false });
    (0, import_vitest.expect)((0, import_STENO_PARSE.zoomLinuxTile)("video item Madonna")).toEqual({ name: "Madonna", talking: false });
    (0, import_vitest.expect)((0, import_STENO_PARSE.zoomLinuxTile)("share content item")).toBeNull();
    (0, import_vitest.expect)((0, import_STENO_PARSE.zoomLinuxTile)("video item")).toBeNull();
  });
  (0, import_vitest.it)("the Linux window names the call from its tiles, and trusts the speaker mark only with three or more", () => {
    const tile = (name, active = false) => node("push button", { t: `video item ${name}${active ? " Active Speaker" : ""}` });
    const meeting2 = (...tiles) => win(node("frame", { t: "Meeting" }, node("panel", {}, ...tiles)), "Meeting");
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("zoom", [meeting2(tile("Alex Morgan", true), tile("Dana Smith"), tile("Ann Lee"))])).toEqual({ speaking: ["Alex Morgan"], participants: ["Alex Morgan", "Dana Smith", "Ann Lee"], me: null });
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("zoom", [meeting2(tile("Alex Morgan", true))])).toEqual({ speaking: [], participants: ["Alex Morgan"], me: null });
  });
});
var meetTile = (name, classes = []) => {
  let n = node("AXStaticText", { v: name });
  for (let i = 0; i < 6; i++) n = node("AXGroup", i === 3 ? { c: ["notranslate"] } : {}, n);
  return node("AXGroup", { c: ["oZRSLe", ...classes] }, node("AXGroup", { d: "More options for " + name }), n);
};
var meetWindow = (tiles, title = "Meet - abc-defg-hij") => win(node(
  "AXWindow",
  { t: title },
  node("AXGroup", {}, node(
    "AXWebArea",
    { t: title },
    node("AXGroup", {}, node("AXGroup", {}, ...tiles)),
    // the meeting code and the clock are text too, never people
    node("AXGroup", {}, node("AXGroup", {}, node("AXGroup", {}, node("AXGroup", {}, node("AXGroup", {}, node("AXGroup", {}, node("AXGroup", {}, node("AXStaticText", { v: "abc-defg-hij" }), node("AXStaticText", { v: "10:42" }))))))))
  ))
), title);
(0, import_vitest.describe)("Google Meet", () => {
  (0, import_vitest.it)("page words (reCAPTCHA, Upgrade) and anything in the chat panel are never people", () => {
    const chatMessage = (text) => {
      let n = node("AXStaticText", { v: text });
      for (let i = 0; i < 7; i++) n = node("AXGroup", {}, n);
      return node("AXGroup", { d: "In-call messages" }, node("AXList", { d: "Chat messages" }, n));
    };
    const r = (0, import_STENO_PARSE.readCall)("meet", [meetWindow([meetTile("You"), meetTile("May Wang", ["v5h6Xc"]), meetTile("reCAPTCHA"), meetTile("Upgrade"), chatMessage("lightsage")])]);
    (0, import_vitest.expect)(r).toEqual({ speaking: ["May Wang"], participants: ["You", "May Wang"], me: "You" });
  });
  (0, import_vitest.it)("a meeting named after a chat still reads its tiles", () => {
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("meet", [meetWindow([meetTile("Dana Smith", ["v5h6Xc"])], "Meet - Weekly chat")]).participants).toEqual(["Dana Smith"]);
  });
  (0, import_vitest.it)("reads each tile once, and the tile with the talking class", () => {
    const r = (0, import_STENO_PARSE.readCall)("meet", [meetWindow([meetTile("You"), meetTile("Dana Smith", ["v5h6Xc"]), meetTile("Ann Lee")])]);
    (0, import_vitest.expect)(r).toEqual({ speaking: ["Dana Smith"], participants: ["You", "Dana Smith", "Ann Lee"], me: "You" });
  });
  (0, import_vitest.it)('a renamed class marks nobody; a tile shown "(Presenting)" is still the person', () => {
    const r = (0, import_STENO_PARSE.readCall)("meet", [meetWindow([meetTile("You", ["zz9"]), meetTile("Dana Smith (Presenting)", ["Abc12"])])]);
    (0, import_vitest.expect)(r).toEqual({ speaking: [], participants: ["You", "Dana Smith"], me: "You" });
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("meet", [meetWindow([meetTile("Dana Smith", ["Abc12"])])], { talkingClasses: ["Abc12"] }).speaking).toEqual(["Dana Smith"]);
  });
  (0, import_vitest.it)("Meet's own words are never people: lobby, toasts, sharing, leaving and controls (#71)", () => {
    const ui = [
      "Ready to join?",
      "In 2 mins",
      "Looking for others in the call...",
      "Mon, Nov 16",
      "Your camera is on.",
      "Background is now blurred",
      "Reducing noise",
      "Continuous chat is turned off",
      "Messages will not be saved",
      "Presentation is starting...",
      "Select a tab to share",
      "Share with tab audio",
      "Quarterly plan - Google Docs",
      "Alex Doe has left the meeting",
      "No one else is in this meeting",
      "Returning to home screen in 60 seconds.",
      "Meet",
      "Reframe",
      "Turn off camera (\u2318 + e)",
      "Learn more about Gemini in Meetings.",
      "Chat / People panel is open"
    ];
    const r = (0, import_STENO_PARSE.readCall)("meet", [meetWindow([meetTile("Dana Smith"), ...ui.map((u) => meetTile(u))])]);
    (0, import_vitest.expect)(r.participants).toEqual(["Dana Smith"]);
  });
  (0, import_vitest.it)("a name in a toast or status area is not a tile (#71)", () => {
    const toast = node("AXGroup", { s: "AXApplicationStatus" }, meetTile("Ann Lee"));
    const alert = node("alert", {}, meetTile("Bo Park"));
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("meet", [meetWindow([meetTile("Dana Smith"), toast, alert])]).participants).toEqual(["Dana Smith"]);
  });
  (0, import_vitest.it)("real names of every shape still count", () => {
    const names = ["Dana Smith", "Ana Mar\xEDa de la Cruz", "Mary-Jane O'Neil", "J. R. Smith", "Ludwig van Beethoven", "\u674E\u96F7", "jiwon", "Ann Lee (Presenting)"];
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("meet", [meetWindow(names.map((n) => meetTile(n)))]).participants).toEqual(["Dana Smith", "Ana Mar\xEDa de la Cruz", "Mary-Jane O'Neil", "J. R. Smith", "Ludwig van Beethoven", "\u674E\u96F7", "jiwon", "Ann Lee"]);
  });
  (0, import_vitest.it)('"(You)" after a name marks my own tile, so it never counts as the other side (#112)', () => {
    const r = (0, import_STENO_PARSE.readCall)("meet", [meetWindow([meetTile("Theo Lane (You)", ["v5h6Xc"]), meetTile("Dana Smith", ["v5h6Xc"])])]);
    (0, import_vitest.expect)(r).toEqual({ speaking: ["Theo Lane", "Dana Smith"], participants: ["Theo Lane", "Dana Smith"], me: "Theo Lane" });
  });
  (0, import_vitest.it)("only windows showing a Meet call are read", () => {
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("meet", [meetWindow([meetTile("Dana Smith", ["v5h6Xc"])], "Inbox - Gmail")]).participants).toEqual([]);
  });
});
(0, import_vitest.describe)("Microsoft Teams", () => {
  (0, import_vitest.it)('reads "Name, speaking", roster rows with a mic or video state, and "(You)"', () => {
    const tree = node(
      "AXWindow",
      {},
      node("AXGroup", { d: "Dana Smith, speaking" }),
      node(
        "AXOutline",
        { d: "Participants" },
        node("AXRow", { d: "Dana Smith, unmuted, video on" }, node("AXStaticText", { v: "Dana Smith" })),
        node("AXRow", { d: "Ann Lee, muted" }),
        node("AXRow", { d: "Alex Morgan (You)" })
      ),
      node("AXButton", { d: "Leave" })
    );
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [win(tree, "Weekly sync | Microsoft Teams")])).toEqual({ speaking: ["Dana Smith"], participants: ["Dana Smith", "Ann Lee", "Alex Morgan"], me: "Alex Morgan" });
  });
  (0, import_vitest.it)(`never takes "You" or the app's own words for a person`, () => {
    const tree = node("AXWindow", {}, node("AXStaticText", { v: "You are speaking" }), node("AXButton", { d: "Mic on" }));
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [win(tree)])).toEqual({ speaking: [], participants: [], me: null });
  });
  (0, import_vitest.it)("reads AT-SPI names as well as descriptions (Linux)", () => {
    const tree = node(
      "frame",
      {},
      node("section", { t: "Dana Smith, speaking" }),
      node(
        "tree",
        { t: "Participants" },
        node("tree item", {}, node("section", { t: "Ann Lee, muted" }))
      )
    );
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [win(tree)])).toEqual({ speaking: ["Dana Smith"], participants: ["Ann Lee"], me: null });
  });
  (0, import_vitest.it)("never takes a chat or calendar line for a person, even when it reads like a roster row", () => {
    const tree = node(
      "frame",
      {},
      node("list", { t: "Chat" }, node("list item", { t: "Dana Smith, muted" }), node("list item", { t: "Dana Smith (you)" })),
      node("section", { t: "Ann Lee, Organizer, Unmuted" })
    );
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [win(tree)])).toEqual({ speaking: [], participants: [], me: null });
  });
  (0, import_vitest.it)('reads the People panel roster (Teams for Linux): "Name, Role, Muted|Unmuted"', () => {
    const tree = node(
      "frame",
      { t: "Meeting | Microsoft Teams" },
      node(
        "landmark",
        { t: "Participants" },
        node(
          "tree",
          { t: "Attendees" },
          node(
            "tree item",
            { t: "Dana Smith, Organizer, Unmuted" },
            node(
              "section",
              { t: "Dana Smith, Organizer, Unmuted" },
              node(
                "section",
                { t: "Dana Smith" },
                node("static", { t: "Dana Smith" }),
                node("static", { t: "Organizer" }),
                node("image", { t: "Unmuted" })
              )
            )
          )
        )
      )
    );
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [win(tree)])).toEqual({ speaking: [], participants: ["Dana Smith"], me: null });
  });
  (0, import_vitest.it)("reads every roster row, with a role between the name and the state, and never the group header", () => {
    const tree = node(
      "frame",
      {},
      node(
        "tree",
        { t: "Attendees" },
        node("tree item", { t: "Dana Smith, Organizer, Unmuted" }),
        node("tree item", { t: "Alex Morgan, Presenter, Muted" }),
        node("tree item", { t: "Sam Lee, Guest, Unmuted" }),
        node("tree item", { t: "In this meeting, 3 total" })
      )
    );
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [win(tree)])).toEqual({ speaking: [], participants: ["Dana Smith", "Alex Morgan", "Sam Lee"], me: null });
  });
  (0, import_vitest.it)("keeps a comma in a roster name", () => {
    const tree = node(
      "frame",
      {},
      node(
        "tree",
        { t: "Attendees" },
        node("tree item", { t: "Smith, Dana, Organizer, Unmuted" })
      )
    );
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [win(tree)])).toEqual({ speaking: [], participants: ["Smith, Dana"], me: null });
  });
  (0, import_vitest.it)("a roster row marked (You) is the person using Yogurt", () => {
    const tree = node(
      "frame",
      {},
      node(
        "tree",
        { t: "Attendees" },
        node("tree item", { t: "Dana Smith (You), Organizer, Unmuted" }),
        node("tree item", { t: "Alex Morgan, Presenter, Unmuted" })
      )
    );
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [win(tree)])).toEqual({ speaking: [], participants: ["Dana Smith", "Alex Morgan"], me: "Dana Smith" });
  });
});
var germanTeams = (extra = []) => win(node(
  "frame",
  { t: "Anna Becker, Jonas Weber, Lena Hoffmann | Microsoft Teams" },
  node(
    "document web",
    { i: "RootWebArea" },
    node(
      "panel",
      { i: "app" },
      node("push button", { i: "microphone-button", t: "Stummschalten (Strg+Umschalt+M)" }),
      node("push button", { i: "roster-button", t: "Personen" }),
      node("push button", { i: "hangup-button", t: "Verlassen" }),
      node(
        "panel",
        { t: "Besprechungsansicht, 4 Personen" },
        node("menu item", { t: "Sabine Kr\xFCgerKontextmen\xFC ist verf\xFCgbar" }, node("label", { t: "Sabine Kr\xFCger" }), node("unknown", { t: "Kontextmen\xFC ist verf\xFCgbar" })),
        node("menu item", { t: "Anna Becker, Video ist aus, Kontextmen\xFC ist verf\xFCgbar" }, node("label", { t: "Anna Becker" })),
        node("menu item", { t: "Jonas Weber, Video ist aus, Kontextmen\xFC ist verf\xFCgbar" }, node("label", { t: "Jonas Weber" })),
        node("menu item", { t: "Lena Hoffmann, Video ist aus, Kontextmen\xFC ist verf\xFCgbar" }, node("label", { t: "Lena Hoffmann" })),
        node("image", { i: "menurkgn", t: "Jonas Weber, Bildschirmfreigabe, Kontextmen\xFC ist verf\xFCgbar, Vollbild" })
      ),
      ...extra
    ),
    node(
      "panel",
      { i: "fluent-default-layer-host" },
      node(
        "menu",
        {},
        node("menu item", { t: "Einstellungen, Strg+Komma" }, node("label", { t: "Einstellungen" })),
        node("menu item", { t: "Kamera einschaltenStrg+Umschalt+O" }, node("label", { t: "Kamera einschalten" }), node("label", { t: "Strg+Umschalt+O" }))
      )
    )
  )
));
(0, import_vitest.describe)("Microsoft Teams on Windows, in any language (#83)", () => {
  (0, import_vitest.it)("reads each video tile's name from the label inside it, whatever language the tile's words are in", () => {
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [germanTeams()]).participants).toEqual(["Sabine Kr\xFCger", "Anna Becker", "Jonas Weber", "Lena Hoffmann"]);
  });
  (0, import_vitest.it)("never takes a menu that opened (settings, a shortcut) or a shared screen for a person", () => {
    const r = (0, import_STENO_PARSE.readCall)("teams", [germanTeams()]);
    for (const not of ["Einstellungen", "Kamera einschalten", "Bildschirmfreigabe"]) (0, import_vitest.expect)(r.participants).not.toContain(not);
    const plain = win(node("frame", {}, node("menu item", { t: "Bericht" }, node("label", { t: "Bericht" }))));
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [plain]).participants).toEqual([]);
    const menus = germanTeams([node("tool bar", { i: "horizontalMiddleEnd" }, node("menu item", { t: "Bericht" }, node("label", { t: "Bericht" })))]);
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [menus]).participants).not.toContain("Bericht");
    const popup = win(node(
      "frame",
      {},
      node("push button", { i: "hangup-button", t: "Verlassen" }),
      node("panel", { i: "fluent-default-layer-host" }, node("menu", {}, node("menu item", { t: "Bericht" }, node("label", { t: "Bericht" }))))
    ));
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [popup]).participants).toEqual([]);
  });
  (0, import_vitest.it)("a call of two: the tiles give both people, so the other one is named", () => {
    const two = win(node(
      "frame",
      {},
      node("push button", { i: "hangup-button", t: "Verlassen" }),
      node("menu item", { t: "Alex Morgan (Sie), Kontextmen\xFC ist verf\xFCgbar" }, node("label", { t: "Alex Morgan (Sie)" })),
      node("menu item", { t: "Anna Becker, Kontextmen\xFC ist verf\xFCgbar" }, node("label", { t: "Anna Becker" }))
    ));
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [two])).toEqual({ speaking: [], participants: ["Alex Morgan", "Anna Becker"], me: "Alex Morgan" });
  });
  (0, import_vitest.it)('reads the German words: "spricht", and roster rows "Name, Organisator, Stummgeschaltet" in the Teilnehmer list', () => {
    const tree = node(
      "frame",
      {},
      node("menu item", { t: "Anna Becker, spricht, Kontextmen\xFC ist verf\xFCgbar" }, node("label", { t: "Anna Becker" })),
      node(
        "tree",
        { t: "Teilnehmer" },
        node("tree item", { t: "Jonas Weber, Organisator, Stummgeschaltet" }),
        node("tree item", { t: "Lena Hoffmann, Referent, Stummschaltung aufgehoben" }),
        node("tree item", { t: "Alex Morgan (Sie), Stummgeschaltet" })
      )
    );
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [win(tree)])).toEqual({ speaking: ["Anna Becker"], participants: ["Anna Becker", "Jonas Weber", "Lena Hoffmann", "Alex Morgan"], me: "Alex Morgan" });
  });
});
var oneToOne = (title, tiles) => win(node(
  "frame",
  { t: title },
  node(
    "document web",
    { i: "RootWebArea" },
    node(
      "panel",
      { i: "app" },
      node(
        "tool bar",
        { i: "horizontalMiddleEnd" },
        node("push button", { i: "microphone-button", t: "Stummschalten (Strg+Umschalt+M)" }),
        node("push button", { i: "dialpad-button", t: "W\xE4hltastatur" }),
        node("push button", { i: "hold-button", t: "Halten" }),
        node("push button", { i: "transfer-button", t: "Weiterleiten" })
      ),
      node("panel", { i: "horizontalEnd" }, node("push button", { i: "hangup-button", t: "Auflegen" })),
      node(
        "panel",
        { t: "Besprechungsansicht" },
        node("image", { i: "menurp0g", c: ["fui-Primitive", "vdi-dynamic-occlusion"], t: "Profilbild anzeigen, Kamera ist deaktiviert, Stummschaltung aufgehoben, Videokachel" }),
        ...tiles.map((t) => node("menu item", { t }, node("label", { t })))
      )
    )
  )
), title);
(0, import_vitest.describe)("a 1:1 Teams call (#83)", () => {
  (0, import_vitest.it)("the only other person's tile names the call's sound, with nobody marked as talking and no name of mine known", () => {
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [oneToOne("Anna Becker | Microsoft Teams", ["Anna Becker"])])).toEqual({ speaking: ["Anna Becker"], participants: ["Anna Becker"], me: null });
  });
  (0, import_vitest.it)("the window title names the other person when no tile is read, and picks them when I have a tile too", () => {
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [oneToOne("Anna Becker | Microsoft Teams", [])])).toEqual({ speaking: ["Anna Becker"], participants: ["Anna Becker"], me: null });
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [oneToOne("Anna Becker | Microsoft Teams", ["Alex Morgan", "Anna Becker"])]).speaking).toEqual(["Anna Becker"]);
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [oneToOne(void 0, ["Anna Becker"])]).speaking).toEqual(["Anna Becker"]);
  });
  (0, import_vitest.it)("a tile and a title that disagree, a title that is no name, or a group call: nobody is taken as talking", () => {
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [oneToOne("Anna Becker | Microsoft Teams", ["Jonas Weber"])]).speaking).toEqual([]);
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [oneToOne("Chat | Anna Becker | Microsoft Teams", [])]).speaking).toEqual([]);
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [oneToOne("Planung Q3 2027 | Microsoft Teams", [])]).speaking).toEqual([]);
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [oneToOne(void 0, ["Anna Becker", "Jonas Weber"])]).speaking).toEqual([]);
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [germanTeams()]).speaking).toEqual([]);
  });
});
var TITLE = "Abstimmung Projekt Nordlicht mit Partnern";
var meetingTile = (name, label, muted) => node("menu item", { t: `${name}, ${TITLE}, ${muted ? "stummgeschaltet, " : ""}Kontextmen\xFC ist verf\xFCgbar` }, node("label", { t: label }));
var meeting = (tiles) => win(node(
  "frame",
  { t: `${TITLE} | Microsoft Teams` },
  node(
    "panel",
    { i: "app" },
    node("push button", { i: "microphone-button", t: "Stummschalten (Strg+Umschalt+M)" }),
    node("panel", { i: "horizontalEnd" }, node("push button", { i: "hangup-button", t: "Verlassen" })),
    node("menu item", { t: `Christa, Kamera ist deaktiviert, ${TITLE}, Kontextmen\xFC ist verf\xFCgbar` }, node("label", { t: "Christa, Ich" })),
    ...tiles
  )
), `${TITLE} | Microsoft Teams`);
(0, import_vitest.describe)("a Teams meeting where nobody is marked as talking (#83)", () => {
  const anna = meetingTile("Anna Becker", "Anna Becker", true);
  const jonas = meetingTile("Jonas Weber (Contoso GmbH)", "Jonas Weber", true);
  const lena = meetingTile("Lena Hoffmann (Extern)", "Lena Hoffmann", false);
  (0, import_vitest.it)(`the only other person not muted is the one talking; my tile ("Name, Ich") is me, and the meeting's title is no one`, () => {
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [meeting([anna, jonas, lena])])).toEqual({ speaking: ["Lena Hoffmann"], participants: ["Christa", "Anna Becker", "Jonas Weber", "Lena Hoffmann"], me: "Christa", byMute: true });
  });
  (0, import_vitest.it)("names nobody with two others not muted, with everyone muted, with only one other shown, or with a tile it could not read", () => {
    const tom = meetingTile("Tom Krause", "Tom Krause", false);
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [meeting([anna, lena, tom])]).speaking).toEqual([]);
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [meeting([anna, jonas])]).speaking).toEqual([]);
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [meeting([lena])]).speaking).toEqual([]);
    const odd = node("menu item", { t: `Paul Klein Contoso, ${TITLE}, stummgeschaltet, Kontextmen\xFC ist verf\xFCgbar` }, node("label", { t: "Paul Klein" }));
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [meeting([anna, lena, odd])]).speaking).toEqual([]);
  });
});
var EN_TITLE = "Quarterly planning with Contoso";
var enTile = (name, video = "video is on", extra = "") => node("menu item", { t: `${name}, ${video}, ${EN_TITLE}, ${extra}Context menu is available` });
var enVideo = (name, mic) => node("image", { i: `menu${name.length}x`, c: ["fui-Primitive", "vdi-dynamic-occlusion"], t: `Video, of, call, ${EN_TITLE}, ${mic}, video is on, Pinned off, ${name}` });
var enMeeting = (stage2) => win(node(
  "frame",
  { t: `${EN_TITLE} | Microsoft Teams` },
  node(
    "panel",
    { i: "app" },
    node("push button", { i: "organizer-control-button", t: "Meeting options" }),
    node("push button", { i: "start-breakout-room-button", t: "Rooms" }),
    node("panel", { i: "horizontalEnd" }, node("push button", { i: "hangup-button", t: "Leave" })),
    ...stage2
  )
), `${EN_TITLE} | Microsoft Teams`);
(0, import_vitest.describe)("new Teams in English on Windows (#83)", () => {
  (0, import_vitest.it)('reads a tile with no label inside: the name before "video is on" (or off), never the meeting title or the hint', () => {
    const r = (0, import_STENO_PARSE.readCall)("teams", [enMeeting([enTile("Dana Smith"), enTile("Ann Lee", "Video is off"), enTile("Bo Park", "video is off")])]);
    (0, import_vitest.expect)(r.participants).toEqual(["Dana Smith", "Ann Lee", "Bo Park"]);
  });
  (0, import_vitest.it)("takes the mute word from the video image that names the person, so the one other person unmuted is the one talking", () => {
    const stage2 = [enVideo("Dana Smith", "Unmuted"), enTile("Dana Smith"), enVideo("Ann Lee", "Muted"), enTile("Ann Lee"), enTile("Bo Park", "video is off", "Muted, ")];
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [enMeeting(stage2)])).toEqual({ speaking: ["Dana Smith"], participants: ["Dana Smith", "Ann Lee", "Bo Park"], me: null, byMute: true });
    const stray = [enVideo("Cy Young", "Unmuted"), enTile("Ann Lee", "video is on", "Muted, "), enTile("Bo Park", "video is on", "Muted, ")];
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [enMeeting(stray)]).speaking).toEqual([]);
  });
  (0, import_vitest.it)('my own tile ("Name (You)") is me, so with one other person the reading is a call of two', () => {
    const r = (0, import_STENO_PARSE.readCall)("teams", [enMeeting([enTile("Alex Morgan (You)"), enVideo("Dana Smith", "Unmuted"), enTile("Dana Smith")])]);
    (0, import_vitest.expect)(r).toEqual({ speaking: [], participants: ["Alex Morgan", "Dana Smith"], me: "Alex Morgan" });
  });
  (0, import_vitest.it)('reads a tile whose label inside is not the name: "(You)" there is my own tile, anything else is just the name before it (#83, 18:30)', () => {
    const mine = node("menu item", { t: `Alex Morgan, video is on, ${EN_TITLE}, Context menu is available` }, node("label", { t: "(You)" }));
    const dana = node("menu item", { t: `Dana Smith, video is off, ${EN_TITLE}, Context menu is available` }, node("label", { t: "DS" }));
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [enMeeting([mine, dana])])).toEqual({ speaking: [], participants: ["Alex Morgan", "Dana Smith"], me: "Alex Morgan" });
    const odd = node("menu item", { t: `Dana Smith Contoso, video is on, ${EN_TITLE}, Context menu is available` }, node("label", { t: "Dana Smith" }));
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [enMeeting([odd])]).participants).toEqual([]);
  });
  (0, import_vitest.it)("one other tile alone in a meeting names nobody: a bigger meeting with the chat open shows one tile too (#83, 15:30)", () => {
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [enMeeting([enVideo("Dana Smith", "Unmuted"), enTile("Dana Smith")])]).speaking).toEqual([]);
  });
});
var nameBox = (name) => node(
  "panel",
  { c: ["fui-Primitive", "___y6qvlo0"] },
  node(
    "panel",
    { c: ["fui-Flex", "vdi-occlusion", "___1d0k7eo"] },
    node(
      "panel",
      { c: ["fui-Flex", "___ylrf500"] },
      node("panel", { c: ["___nq9nxu0", "lpcCommonWeb-hoverTarget", "lpc-hover-target-container"] }, node("label", { t: name }))
    )
  )
);
var PRODUCTION = "Has control of production tools";
var talkingTile = (name, talking) => node(
  "menu item",
  { t: `${name}, video is on, ${PRODUCTION}, Context menu is available`, c: ["fui-Flex", "___s8lnzv0"] },
  node("panel", { c: ["fui-Primitive", "___19sw0rl"] }),
  nameBox(name),
  node("panel", { c: talking ? ["fui-Flex", "vdi-frame-occlusion", "___1vvhwjq"] : ["fui-Flex", "___dv8x4j0", "f22iagw"] })
);
var mutedTile = (name) => node(
  "menu item",
  { t: `${name}, ${PRODUCTION}, muted, Context menu is available`, c: ["fui-Flex", "___1ntexr1"] },
  node("panel", { c: ["fui-Primitive", "bkg_ZmZkYTdk", "___1eev0rn"] }),
  node("panel", { c: ["fui-Primitive", "___19sw0rl"] }),
  nameBox(name)
);
var stage = (tiles, title = "Weekly review | Microsoft Teams") => win(node(
  "frame",
  { t: title },
  node("panel", { i: "app" }, node("panel", { i: "horizontalEnd" }, node("push button", { i: "hangup-button", t: "Leave" })), ...tiles)
), title);
(0, import_vitest.describe)("Teams' talking mark: the tile's last child has vdi-frame-occlusion (#83)", () => {
  (0, import_vitest.it)("marks the person talking, not someone unmuted and quiet, and never a muted tile", () => {
    const r = (0, import_STENO_PARSE.readCall)("teams", [stage([talkingTile("Dana Smith", true), talkingTile("Ann Lee", false), mutedTile("Bo Park")])]);
    (0, import_vitest.expect)(r).toEqual({ speaking: ["Dana Smith"], participants: ["Dana Smith", "Ann Lee", "Bo Park"], me: null });
  });
  (0, import_vitest.it)("reads the name from the first field or the label, whatever Teams puts before the hint", () => {
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [stage([talkingTile("Dana Smith", false)])]).participants).toEqual(["Dana Smith"]);
  });
  (0, import_vitest.it)("is a real mark: it wins over who is muted, and with 3 or 4 mics open it follows the one talking around an 8-person stage", () => {
    const people = ["Dana Smith", "Ann Lee", "Bo Park", "Cy Young", "Eve Adams", "Finn Moss", "Gus Hale", "Ivy Chen"];
    const open = /* @__PURE__ */ new Set(["Dana Smith", "Ann Lee", "Cy Young", "Ivy Chen"]);
    for (const talker of ["Ann Lee", "Ivy Chen", "Dana Smith"]) {
      const tiles = people.map((p) => open.has(p) ? talkingTile(p, p === talker) : mutedTile(p));
      const r = (0, import_STENO_PARSE.readCall)("teams", [stage(tiles)]);
      (0, import_vitest.expect)(r.speaking).toEqual([talker]);
      (0, import_vitest.expect)(r.byMute).toBeUndefined();
      (0, import_vitest.expect)(r.participants).toHaveLength(8);
    }
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [stage(people.map((p) => open.has(p) ? talkingTile(p, false) : mutedTile(p)))]).speaking).toEqual([]);
  });
  (0, import_vitest.it)("the class only counts on the last child of a tile, not anywhere else in the window", () => {
    const elsewhere = node("panel", { c: ["fui-Flex", "vdi-frame-occlusion"] }, node("label", { t: "Weekly review" }));
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [stage([elsewhere, talkingTile("Ann Lee", false), talkingTile("Bo Park", false)])]).speaking).toEqual([]);
  });
});
var macTile = (name, talking) => node(
  "AXMenuItem",
  { d: `${name}, ${PRODUCTION}, Context menu is available`, c: ["fui-Flex", "___s8lnzv0"] },
  node("AXGroup", { c: ["fui-Primitive", "bkg_ZmZkYTdk"] }),
  node("AXGroup", { c: ["fui-Primitive", "___19sw0rl"] }),
  node("AXGroup", { c: ["fui-Primitive", "___jl63on0"] }),
  node("AXGroup", { c: ["fui-Flex", "vdi-occlusion", "___1d0k7eo"] }),
  node("AXGroup", { c: ["fui-Flex", "___ylrf500"] }),
  node("AXStaticText", { v: name }),
  ...talking ? [node("AXGroup", { c: ["fui-Flex", "vdi-frame-occlusion", "___1vvhwjq"] })] : []
);
var macOwnTile = (name, talking = false) => node(
  "AXMenuItem",
  { d: `Myself video, ${name}, ${PRODUCTION}, Unmuted, Has context menu` },
  node("AXGroup", { c: ["fui-Primitive", "___19sw0rl"] }),
  node("AXStaticText", { v: name }),
  ...talking ? [node("AXGroup", { c: ["fui-Flex", "vdi-frame-occlusion", "___1vvhwjq"] })] : []
);
var macSharing = win(node("AXWindow", { s: "AXDialog", t: "Window" }, node("AXButton", { i: "WindowSharingSessionButton" })), "Window");
var macStage = (tiles) => win(node(
  "AXWindow",
  { t: "Weekly review | Microsoft Teams" },
  node("AXGroup", { c: ["BrowserRootView"] }, node(
    "AXWebArea",
    { t: "Weekly review | Microsoft Teams" },
    node("AXToolbar", {}, node("AXButton", { i: "roster-button", d: "People" }), node("AXButton", { i: "hangup-button", d: "Leave" })),
    node("AXGroup", {}, ...tiles)
  ))
), "Weekly review | Microsoft Teams");
(0, import_vitest.describe)("Teams' talking mark on a Mac (#138)", () => {
  (0, import_vitest.it)('reads the empty frame group from AXDOMClassList as talking, and knows my own "Myself video" tile', () => {
    const r = (0, import_STENO_PARSE.readCall)("teams", [macSharing, macStage([macOwnTile("Alex Morgan"), macTile("Dana Smith", true), macTile("Ann Lee", false)])]);
    (0, import_vitest.expect)(r).toEqual({ speaking: ["Dana Smith"], participants: ["Alex Morgan", "Dana Smith", "Ann Lee"], me: "Alex Morgan" });
  });
  (0, import_vitest.it)("the window-sharing dialog listed first gives nobody and never hides the call window", () => {
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [macSharing])).toEqual({ speaking: [], participants: [], me: null });
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [macSharing, macStage([macTile("Ann Lee", true)])]).speaking).toEqual(["Ann Lee"]);
  });
  (0, import_vitest.it)("with several tiles marked at once (background noise), the line goes to nobody", () => {
    const samples = [0, 500, 1e3, 1500].map((ms) => ({ ms, ...(0, import_STENO_PARSE.readCall)("teams", [macStage([macOwnTile("Alex Morgan"), macTile("Dana Smith", true), macTile("Ann Lee", true)])]) }));
    (0, import_vitest.expect)(nameFor({ startMs: 0, endMs: 2e3 }, samples)).toBeNull();
  });
  (0, import_vitest.it)("my own tile lit while I talk names nobody on the other side", () => {
    const samples = [0, 500, 1e3, 1500].map((ms) => ({ ms, ...(0, import_STENO_PARSE.readCall)("teams", [macStage([macOwnTile("Alex Morgan", true), macTile("Dana Smith", false), macTile("Ann Lee", false)])]) }));
    (0, import_vitest.expect)(nameFor({ startMs: 0, endMs: 2e3 }, samples)).toBeNull();
  });
  (0, import_vitest.it)("one other person lit names their line", () => {
    const samples = [0, 500, 1e3, 1500].map((ms) => ({ ms, ...(0, import_STENO_PARSE.readCall)("teams", [macStage([macOwnTile("Alex Morgan"), macTile("Dana Smith", ms < 1500), macTile("Ann Lee", false)])]) }));
    (0, import_vitest.expect)(nameFor({ startMs: 0, endMs: 2e3 }, samples)).toBe("Dana Smith");
  });
  (0, import_vitest.it)("never takes the poor-network badge on my own tile for my name (#138 11-25)", () => {
    const badge = (name, label) => node(
      "AXMenuItem",
      { d: `Myself video, Bad network connection indicator, ${name}, ${PRODUCTION}, Muted, Has context menu` },
      node("AXGroup", { c: ["fui-Primitive", "___19sw0rl"] }),
      ...label ? [node("AXStaticText", { v: name })] : []
    );
    for (const label of [true, false]) {
      const r = (0, import_STENO_PARSE.readCall)("teams", [macStage([badge("Alex Morgan", label), macTile("Dana Smith", true)])]);
      (0, import_vitest.expect)(r.me).toBe("Alex Morgan");
      (0, import_vitest.expect)(r.participants).toEqual(["Alex Morgan", "Dana Smith"]);
    }
    const remote = node("AXMenuItem", { d: `Poor network connection indicator, Dana Smith, ${PRODUCTION}, muted, Context menu is available` });
    (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [macStage([remote])]).participants).toEqual(["Dana Smith"]);
  });
});
var NL = { badge: "Niet-geverifieerd", hint: "Contextmenu beschikbaar", myself: "Video over mezelf", unmuted: "Niet gedempt", videoOn: "video is ingeschakeld", fill: "Frame vullen", ownHint: "Heeft contextmenu", network: "Indicator voor slechte netwerkverbinding", muted: "Gedempt", people: "Deelnemers", leave: "Verlaten" };
var FR = { badge: "Non v\xE9rifi\xE9", hint: "Menu contextuel disponible", myself: "Vid\xE9o de moi-m\xEAme", unmuted: "Micro activ\xE9", videoOn: "la vid\xE9o est activ\xE9e", fill: "Remplir le cadre", ownHint: "Dispose d\u2019un menu contextuel", network: "Indicateur de mauvaise connexion r\xE9seau", muted: "Micro d\xE9sactiv\xE9", people: "Participants \xE0 la r\xE9union", leave: "Quitter" };
var frame = (talking) => node("panel", { c: talking ? ["fui-Flex", "vdi-frame-occlusion", "___1vvhwjq"] : ["fui-Flex", "___dv8x4j0"] });
var guestTile = (name, x, o = {}) => {
  const badge = o.badge === void 0 ? "panel" : o.badge;
  return node(
    "menu item",
    { t: `${name}${badge ? ` ${x.badge}` : ""}, ${x.hint}`, c: ["fui-Flex", "___1hpaaze"] },
    node("panel", { c: ["fui-Primitive", "___19sw0rl"] }),
    node("panel", { c: ["fui-Primitive", "___jl63on0"] }, node(
      "panel",
      { c: ["fui-Flex", "vdi-occlusion", "___1d0k7eo"] },
      node(
        "panel",
        { c: ["fui-Flex", "___ylrf500"] },
        node("panel", { c: ["___nq9nxu0"] }, node("label", { t: name })),
        ...badge ? [node(badge, { t: x.badge, c: ["fui-Flex", "___uyz8px0"] })] : []
      )
    )),
    frame(!!o.talking)
  );
};
var ownImage = (name, x, ...inside) => node("image", { i: "menurkgn", c: ["fui-Primitive", "vdi-dynamic-occlusion"], t: `${x.myself}, ${name}, ${x.unmuted}, ${x.videoOn}, ${x.fill}, ${x.ownHint}` }, ...inside);
var anyStage = (x, ...inside) => win(node(
  "frame",
  { t: "Weekoverleg | Microsoft Teams" },
  node("document web", { i: "RootWebArea" }, node(
    "panel",
    { i: "app" },
    node("tool bar", {}, node("push button", { i: "microphone-button", t: x.muted }), node("push button", { i: "roster-button", t: x.people })),
    node("panel", { i: "horizontalEnd" }, node("push button", { i: "hangup-button", t: x.leave })),
    node("panel", {}, ...inside)
  ))
), "Weekoverleg | Microsoft Teams");
var idRow = (name, id, x) => node(
  "tree item",
  { t: `${name}, ${x.unmuted}` },
  node(
    "panel",
    { i: `calling-roster-item-8:${id}`, t: `${name}, ${x.unmuted}` },
    node("panel", { i: `roster-avatar-img-8:${id}`, d: name }, node("label", { t: name })),
    node("image", { i: `roster-mic-button-8:${id}`, t: x.unmuted })
  )
);
(0, import_vitest.describe)("Teams in any language: tiles read by their shape, not their words (#198)", () => {
  for (const [lang, x] of [["Dutch", NL], ["French", FR]]) {
    const WORDS = Object.values(x);
    (0, import_vitest.it)(`reads the other person's tile past a badge run on after the name, and never the badge (${lang})`, () => {
      const r = (0, import_STENO_PARSE.readCall)("teams", [anyStage(x, ownImage("Alex Morgan", x, guestTile("Test Gast", x)))]);
      (0, import_vitest.expect)(r).toEqual({ speaking: [], participants: ["Test Gast"], me: null });
      (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [anyStage(x, guestTile("Ann Lee", x, { badge: null }))]).participants).toEqual(["Ann Lee"]);
      (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [anyStage(x, guestTile("Test Gast", x, { badge: "label" }))]).participants).toEqual(["Test Gast"]);
    });
    (0, import_vitest.it)(`my own tile, an image with no name label, is me by my own name, so a call of two names the other side (${lang})`, () => {
      const call = [anyStage(x, ownImage("Alex Morgan", x, guestTile("Test Gast", x)))];
      (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", call, { myNames: ["Alex Morgan"] })).toEqual({ speaking: [], participants: ["Alex Morgan", "Test Gast"], me: "Alex Morgan" });
      for (const mine of ["Alex", "alexmorgan", "ALEX MORGAN"]) (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", call, { myNames: ["", mine] }).me).toBe("Alex Morgan");
      const samples = [0, 500, 1e3, 1500].map((ms) => ({ ms, ...(0, import_STENO_PARSE.readCall)("teams", call, { myNames: ["Alex"] }) }));
      (0, import_vitest.expect)(nameFor({ startMs: 0, endMs: 2e3 }, samples, { myNames: ["Alex"] })).toBe("Test Gast");
      (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", call, { myNames: [x.unmuted.split(" ")[0].toLowerCase()] })).toEqual({ speaking: [], participants: ["Test Gast"], me: null });
      (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", call, { myNames: ["Sam Lee"] })).toEqual({ speaking: [], participants: ["Test Gast"], me: null });
    });
    (0, import_vitest.it)(`the talking mark names the one talking in a meeting of four (${lang})`, () => {
      const tiles = (talker) => ["Test Gast", "Ann Lee", "Bo Park"].map((p) => guestTile(p, x, { badge: p === "Test Gast" ? "panel" : null, talking: p === talker }));
      for (const talker of ["Test Gast", "Bo Park"]) {
        const r = (0, import_STENO_PARSE.readCall)("teams", [anyStage(x, ownImage("Alex Morgan", x, ...tiles(talker)))], { myNames: ["Alex Morgan"] });
        (0, import_vitest.expect)(r).toEqual({ speaking: [talker], participants: ["Alex Morgan", "Test Gast", "Ann Lee", "Bo Park"], me: "Alex Morgan" });
      }
    });
    (0, import_vitest.it)(`my own tile as a Mac draws it, a menu item with words before the name, is me by my name (${lang})`, () => {
      const own = node("AXMenuItem", { d: `${x.myself}, ${x.network}, Alex Morgan, ${x.unmuted}, ${x.ownHint}` }, node("AXGroup", { c: ["fui-Primitive"] }), node("AXStaticText", { v: "Alex Morgan" }));
      const other = node("AXMenuItem", { d: `Test Gast ${x.badge}, ${x.hint}` }, node("AXStaticText", { v: "Test Gast" }), node("AXStaticText", { v: x.badge }), node("AXGroup", { c: ["fui-Flex", "vdi-frame-occlusion"] }));
      const mac = (mine) => (0, import_STENO_PARSE.readCall)("teams", [win(node("AXWindow", {}, node("AXWebArea", {}, node("AXToolbar", {}, node("AXButton", { i: "hangup-button", d: x.leave })), node("AXGroup", {}, own, other))))], { myNames: mine });
      (0, import_vitest.expect)(mac(["Alex Morgan"])).toEqual({ speaking: ["Test Gast"], participants: ["Alex Morgan", "Test Gast"], me: "Alex Morgan" });
      (0, import_vitest.expect)(mac([])).toEqual({ speaking: ["Test Gast"], participants: ["Test Gast"], me: null });
    });
    (0, import_vitest.it)(`never takes a badge or a status word for a name (${lang})`, () => {
      const label = (t) => node("label", { t });
      const odd = [
        // only the status has a label
        node("menu item", { t: `Bo Park, ${x.muted}, ${x.hint}` }, label(x.muted)),
        // a badge before the name, both with labels: which one is the name can't be told
        node("menu item", { t: `${x.network}, Bo Park, ${x.hint}` }, label(x.network), label("Bo Park")),
        // a badge before the name, run together
        node("menu item", { t: `${x.badge} Bo Park, ${x.hint}` }, node("panel", { t: x.badge }), label("Bo Park")),
        // no label at all, and an image that names nobody known
        node("menu item", { t: `${x.badge}, Bo Park, ${x.unmuted}, ${x.hint}` }),
        node("image", { t: `${x.myself}, Bo Park, ${x.unmuted}, ${x.ownHint}` })
      ];
      for (const tile of odd) {
        const r = (0, import_STENO_PARSE.readCall)("teams", [anyStage(x, tile, guestTile("Test Gast", x))], { myNames: ["Alex Morgan"] });
        (0, import_vitest.expect)(r.participants).toEqual(["Test Gast"]);
        (0, import_vitest.expect)(r.me).toBeNull();
      }
      const all = (0, import_STENO_PARSE.readCall)("teams", [anyStage(x, ownImage("Alex Morgan", x, guestTile("Test Gast", x), ...odd))], { myNames: ["Alex Morgan"] });
      for (const p of [...all.participants, ...all.speaking]) (0, import_vitest.expect)(WORDS).not.toContain(p);
    });
    (0, import_vitest.it)(`reads the People panel by Teams' element ids, whatever the list is called (${lang})`, () => {
      const panel = node("tree", { t: x.people }, node("tree item", { t: "2" }), idRow("Alex Morgan", "orgid:1", x), idRow("Test Gast", "teamsvisitor:2", x));
      (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [anyStage(x, panel)])).toEqual({ speaking: [], participants: ["Alex Morgan", "Test Gast"], me: null });
      const off = node("panel", { i: "calling-roster-item-8:orgid:3", t: `Bo Park, ${x.unmuted}` }, node("panel", { i: "roster-avatar-img-8:orgid:3", d: x.unmuted }));
      (0, import_vitest.expect)((0, import_STENO_PARSE.readCall)("teams", [anyStage(x, off)]).participants).toEqual([]);
    });
  }
  (0, import_vitest.it)("keeps names out of the log", () => {
    const s = (0, import_STENO_PARSE.summarize)([anyStage(NL, ownImage("Alex Morgan", NL, guestTile("Test Gast", NL)))], 80);
    for (const secret of ["Alex", "Morgan", "Test Gast"]) (0, import_vitest.expect)(s).not.toContain(secret);
  });
});
(0, import_vitest.describe)("summarize: a short picture of the tree for the log", () => {
  (0, import_vitest.it)("counts roles and shows ids, classes and the app's own words, never a name or anything said", () => {
    const captions = node("AXGroup", { i: "captions" }, node("AXStaticText", { v: "we can sign the renewal with Acme on Friday" }));
    const s = (0, import_STENO_PARSE.summarize)([zoomWindow(["Dana Smith, Computer audio unmuted, Active speaker"], ["Alex Morgan (me)"], [captions])], 40);
    (0, import_vitest.expect)(s.split("\n")[0]).toMatch(/^roles: .*AXWindow=1 .*AXTabGroup=1/);
    (0, import_vitest.expect)(s).toContain('AXTabGroup "\u203910\u203A, Computer audio unmuted, Active speaker"');
    (0, import_vitest.expect)(s).toContain("AXButton#audio");
    (0, import_vitest.expect)(s).toContain('AXOutline "Participants list"');
    (0, import_vitest.expect)(s).toContain("AXGroup#captions");
    for (const secret of ["Dana", "Alex", "renewal", "Acme", "Friday"]) (0, import_vitest.expect)(s).not.toContain(secret);
  });
  (0, import_vitest.it)("keeps at most max lines, and a window title only as words the app owns", () => {
    const s = (0, import_STENO_PARSE.summarize)([win(node("AXWindow", {}, node("AXButton", { d: "Leave" }), node("AXStaticText", { v: "Budget review" })), "Meet - abc-defg-hij")], 2);
    (0, import_vitest.expect)(s.split("\n")).toHaveLength(3);
    (0, import_vitest.expect)(s).toContain('window "Meet - \u203912\u203A"');
    (0, import_vitest.expect)(s).not.toContain("abc-defg-hij");
  });
  (0, import_vitest.it)("shows how deep a line is past the indent cap, so a Meet tile can be told from the page around it (#112)", () => {
    let n = node("AXStaticText", { v: "Dana Smith" });
    for (let i = 0; i < 20; i++) n = node("AXGroup", i === 5 ? { c: ["v5h6Xc"] } : {}, n);
    const s = (0, import_STENO_PARSE.summarize)([win(node("AXWindow", {}, n), "Meet - abc-defg-hij")]);
    (0, import_vitest.expect)(s).toContain('@21 AXStaticText "\u203910\u203A"');
    (0, import_vitest.expect)(s).toContain("@15 AXGroup .v5h6Xc");
  });
  (0, import_vitest.it)("says which windows are minimised, so a call hidden in one shows in the log (#138)", () => {
    const s = (0, import_STENO_PARSE.summarize)([{ ...win(node("AXWindow", {}), "Microsoft Teams"), minimized: true }, win(node("AXWindow", {}), "Microsoft Teams")]);
    (0, import_vitest.expect)(s).toContain('window "Microsoft Teams" minimized');
    (0, import_vitest.expect)(s.split("\n").filter((l) => l.startsWith("window ") && !l.includes("minimized"))).toHaveLength(1);
  });
});
