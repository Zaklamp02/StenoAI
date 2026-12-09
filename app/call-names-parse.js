/*
 * What a call app's window says about who is in the call and who is talking,
 * read from its accessibility tree (app/call-names.js feeds it the trees the
 * steno-callwatch helper copies out). Every rule fails towards reading
 * nothing, so a changed app keeps the old labels, never a wrong name.
 *
 * Generated, not hand-written: an esbuild CommonJS bundle of Yogurt's
 * app/src/main/callNames/parse.ts and app/src/main/speakerName.ts
 * (https://github.com/FrigadeHQ/yogurt, commit 73dae5d5d5224cfe5687a2ca49e620f8d28d5b55),
 * whose comments document each rule and the real calls it was measured on.
 * To update: bundle those files again the same way and rerun call-names-parse.test.js.
 *
 * MIT License, Copyright (c) 2026 Frigade
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions: The above copyright
 * notice and this permission notice shall be included in all copies or
 * substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS",
 * WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED.
 */
/* eslint-disable */
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// yogurt/app/src/main/callNames/parse.ts
var parse_exports = {};
__export(parse_exports, {
  MEET_TALKING_CLASSES: () => MEET_TALKING_CLASSES,
  TEAMS_TALKING_CLASS: () => TEAMS_TALKING_CLASS,
  readCall: () => readCall,
  redact: () => redact,
  summarize: () => summarize,
  zoomLinuxTile: () => zoomLinuxTile,
  zoomTile: () => zoomTile
});
module.exports = __toCommonJS(parse_exports);

// yogurt/app/src/main/speakerName.ts
var ABBREVIATION = new RegExp("^(?:(?:\\p{L}\\.)+|(?:Dr|Prof|Mr|Mrs|Ms|Jr|Sr|St)\\.),?$", "iu");
function speakerName(value) {
  if (typeof value !== "string") return null;
  const name = value.trim();
  if (name.length > 60 || !new RegExp("\\p{L}", "u").test(name) || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(name)) return null;
  const words = name.normalize("NFKC").split(/\s+/);
  if (words.length > 6) return null;
  for (const word of words) {
    if (ABBREVIATION.test(word)) continue;
    const withoutInnerDots = word.replace(/(?<=[\p{L}\p{N}])\.(?=[\p{L}\p{N}])/gu, "");
    if (/[\p{Sentence_Terminal}:;؛]/u.test(withoutInnerDots)) return null;
  }
  return name;
}

// yogurt/app/src/main/callNames/parse.ts
var TAB_GROUP = /* @__PURE__ */ new Set(["AXTabGroup", "page tab"]);
var STATIC_TEXT = /* @__PURE__ */ new Set(["AXStaticText", "static", "label", "text", "paragraph", "heading", "caption"]);
var ROW = /* @__PURE__ */ new Set(["AXRow", "table row", "list item", "row"]);
var OUTLINE = /* @__PURE__ */ new Set(["AXOutline", "tree table", "table", "list", "list box", "outline", "tree"]);
var uniq = (xs) => [...new Map(xs.map((x) => [x.toLocaleLowerCase(), x])).values()];
var walk = (n, fn, up = []) => {
  fn(n, up);
  for (const k of n.k ?? []) walk(k, fn, [...up, n]);
};
var texts = (n) => [n.d, n.t, n.v].filter((x) => !!x);
var ZOOM = [
  ["Computer audio unmuted", "Computer audio muted", "Active speaker", "Talking:", "Participants list", "(me)"],
  ["Bei Computeraudio Stummschaltung deaktiviert", "Bei Computeraudio Stummschaltung aktiviert", "Aktiver Sprecher", "Sprechen:", "Teilnehmerliste", "(ich)"],
  ["Audio de la computadora no silenciado", "Audio de la computadora silenciado", "Orador activo", "Hablando:", "Lista de participantes", "(yo)"],
  ["Son de l'ordinateur r\xE9tabli", "Ordinateur mis en sourdine", "Intervenant actif", "La parole est \xE0 :", "Liste des participants", "(moi)"],
  ["Audio computer attivato", "Audio computer disattivato", "Oratore attivo", "Conversazione in corso:", "Elenco dei partecipanti", "(io)"],
  ["\xC1udio do computador ativado", "\xC1udio do computador desativado", "Orador ativo", "Falando:", "Lista de participantes", "(eu)"],
  ["Computeraudio ingeschakeld", "Computeraudio gedempt", "Actieve spreker", "Aan het spreken:", "Deelnemerslijst", "(ik)"],
  ["Datorljudet aktiverades", "Datorljudet inaktiverades", "Aktiv talare", "Talar:", "Deltagarlista", "(jag)"],
  ["\u30DF\u30E5\u30FC\u30C8\u89E3\u9664\u3055\u308C\u305F\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF \u30AA\u30FC\u30C7\u30A3\u30AA", "\u30DF\u30E5\u30FC\u30C8\u3055\u308C\u305F\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF \u30AA\u30FC\u30C7\u30A3\u30AA", "\u30A2\u30AF\u30C6\u30A3\u30D6 \u30B9\u30D4\u30FC\u30AB\u30FC", "\u767A\u8A00\u4E2D:", "\u53C2\u52A0\u8005\u30EA\u30B9\u30C8", "\uFF08\u81EA\u5206\uFF09"],
  ["\u7535\u8111\u97F3\u9891\u5F00\u542F", "\u7535\u8111\u97F3\u9891\u9759\u97F3", "\u5F53\u524D\u6F14\u8BB2\u8005", "\u6B63\u5728\u53D1\u8A00\uFF1A", "\u53C2\u4F1A\u8005\u5217\u8868", "\uFF08\u6211\uFF09"]
];
var low = (s) => s.normalize("NFKC").toLocaleLowerCase().trim();
var AUDIO = new Set(ZOOM.flatMap((l) => [low(l[0]), low(l[1])]));
var UNMUTED = new Set(ZOOM.map((l) => low(l[0])));
var MUTED = new Set(ZOOM.map((l) => low(l[1])));
var ACTIVE = new Set(ZOOM.map((l) => low(l[2])));
var TALKING = ZOOM.map((l) => l[3].normalize("NFKC").replace(/\s*[:：]$/, ""));
var LISTS = new Set(ZOOM.map((l) => low(l[4])));
var SELF = new Set(ZOOM.map((l) => low(l[5]).replace(/[()]/g, "")));
var OTHER_STATUS = /^(video (on|off)|no audio.*|telephone.*|screen sharing.*|pinned|spotlighted)$/i;
var AUDIO_ELSE = /^(no audio.*|telephone.*)$/i;
var TAG = "me|host|co-host|guest|interpreter|participant id: [^),]*|ich|yo|moi|io|eu|ik|jag|\u81EA\u5206|\u6211";
var ZOOM_TAGS = new RegExp(`\\s*[(\uFF08]\\s*(?:${TAG})(?:\\s*[,\uFF0C\u3001]\\s*(?:${TAG}))*\\s*[)\uFF09]\\s*$`, "i");
var tagsOf = (raw) => {
  const out = [];
  let name = raw.normalize("NFKC").trim(), m;
  while (m = name.match(ZOOM_TAGS)) {
    out.push(...m[0].replace(/^\s*\(|\)\s*$/g, "").split(/[,、]/).map(low));
    name = name.slice(0, m.index);
  }
  return out;
};
var cleanZoom = (raw) => {
  let name = raw.normalize("NFKC").trim();
  while (ZOOM_TAGS.test(name)) name = name.replace(ZOOM_TAGS, "");
  return /^participants \(/i.test(name) ? null : speakerName(name);
};
function zoomTile(description) {
  const fields = description.normalize("NFKC").split(/,\s*|、/);
  const state = fields.findIndex((f, i) => i > 0 && (AUDIO.has(low(f)) || AUDIO_ELSE.test(low(f)) || ACTIVE.has(low(f))));
  if (state < 1) return null;
  const talking = fields.slice(state).some((f) => ACTIVE.has(low(f)));
  const audio = low(fields[state]);
  const muted = UNMUTED.has(audio) ? false : MUTED.has(audio) ? true : null;
  const name = cleanZoom(fields.slice(0, state).join(", "));
  return name ? { name, talking, muted } : null;
}
var LINUX_TILE = /^video item\s+(.+)$/i;
var LINUX_ACTIVE = /\s+active speaker$/i;
function zoomLinuxTile(name) {
  const m = LINUX_TILE.exec(name.normalize("NFKC").trim());
  if (!m) return null;
  const talking = LINUX_ACTIVE.test(m[1]);
  const person = cleanZoom(m[1].replace(LINUX_ACTIVE, ""));
  return person ? { name: person, talking } : null;
}
var ZOOM_NOT_IN_CALL = /WAITINGLIST|_Group$/;
var zoomCaption = (n) => n.r === "caption" || /caption|transcript/i.test(n.i ?? "") || /^(?:(?:closed|live|full) )?(?:captions?|transcript(?:ion)?)$/i.test(n.d ?? n.t ?? "");
function readZoom(windows, myNames = []) {
  const speaking = [], participants = [];
  const tiles = [];
  const linuxTiles = [];
  let me = null;
  for (const w of windows) {
    walk(w.tree, (n, up) => {
      const tileWords = n.d ?? n.t;
      if (TAB_GROUP.has(n.r) && tileWords) {
        const tile = zoomTile(tileWords);
        if (tile) {
          participants.push(tile.name);
          tiles.push(tile);
          if (tile.talking) speaking.push(tile.name);
        }
      }
      if (n.r === "push button" || n.r === "toggle button") {
        for (const raw of [n.t, n.d]) {
          const tile = raw ? zoomLinuxTile(raw) : null;
          if (tile) {
            participants.push(tile.name);
            linuxTiles.push(tile);
          }
        }
      }
      if (STATIC_TEXT.has(n.r)) {
        for (const raw of [n.v, n.t]) {
          if (!raw) continue;
          const v = raw.normalize("NFKC");
          const colon = v.indexOf(":");
          if (colon < 0 || !TALKING.includes(v.slice(0, colon).trimEnd()) || zoomCaption(n) || up.some(zoomCaption)) continue;
          const name = cleanZoom(v.slice(colon + 1));
          if (name) speaking.push(name);
        }
      }
      if (ROW.has(n.r) && up.some((a) => OUTLINE.has(a.r) && LISTS.has(low(a.d ?? a.t ?? "")))) {
        let skip = false;
        walk(n, (x) => {
          if (x.i && ZOOM_NOT_IN_CALL.test(x.i)) skip = true;
        });
        if (skip) return;
        let text;
        walk(n, (x) => {
          if (!text && STATIC_TEXT.has(x.r)) text = x.v ?? x.t;
        });
        if (!text) return;
        const name = cleanZoom(text);
        if (!name) return;
        participants.push(name);
        if (tagsOf(text).some((tag) => SELF.has(tag))) me = name;
      }
    });
  }
  if (uniq(linuxTiles.map((t) => t.name)).length >= 3) {
    for (const t of linuxTiles) if (t.talking) speaking.push(t.name);
  }
  let byMute = false;
  const mine = (name) => me != null && low(name) === low(me) || myNames.some((m) => m && low(m) === low(name));
  if (!speaking.length && tiles.some((t) => mine(t.name))) {
    const others = tiles.filter((t) => !mine(t.name));
    const open = others.filter((t) => t.muted === false);
    if (others.length >= 2 && others.every((t) => t.muted !== null) && open.length === 1) {
      speaking.push(open[0].name);
      byMute = true;
    }
  }
  return { speaking: uniq(speaking), participants: uniq(participants), me, ...byMute ? { byMute } : {} };
}
var MEET_TALKING_CLASSES = ["v5h6Xc"];
var TILE_UP = 7;
var NOT_A_NAME = /^\d{1,2}[:.]\d{2}(\s?[AP]M)?$|^[a-z]{3}-[a-z]{4}-[a-z]{3}$|says in chat|^(AM|PM)$|^\d+$/i;
var MEET_WORDS = /* @__PURE__ */ new Set(["meet", "reframe", "captions", "chat", "people", "activities", "host controls", "present", "raise hand", "reactions", "recaptcha", "upgrade"]);
var MEET_CHAT = /\b(chat|messages?)\b/i;
var MEET_PAGE = /* @__PURE__ */ new Set(["AXWindow", "AXWebArea", "frame", "document web", "window"]);
var PARTICLES = /* @__PURE__ */ new Set(["de", "del", "della", "der", "den", "di", "da", "das", "do", "dos", "du", "la", "le", "van", "von", "ter", "ten", "y", "e", "bin", "binti", "al", "el", "ibn", "zu"]);
function meetName(text) {
  const name = text.normalize("NFKC").replace(/\s*\((presenting|presentation|you)[^)]*\)\s*$/i, "").trim();
  if (name.length < 2 || name.length > 60 || !new RegExp("\\p{L}", "u").test(name) || NOT_A_NAME.test(name)) return null;
  if (/\d|[?!…:/⌘]|\.\.|\s[-–—|]\s/.test(name) || MEET_WORDS.has(low(name))) return null;
  const words = name.split(/\s+/);
  if (/\.$/.test(name) && words.at(-1).replace(/\.$/, "").length > 2) return null;
  if (words.length > 5) return null;
  if (words.length > 1 && words.some((w) => new RegExp("^\\p{Ll}", "u").test(w) && !PARTICLES.has(w))) return null;
  return name;
}
var LIVE = /* @__PURE__ */ new Set(["alert", "notification", "status bar", "status", "log", "marquee", "timer", "AXApplicationAlert", "AXApplicationStatus", "AXApplicationLog", "AXApplicationTimer", "AXApplicationMarquee"]);
var isLive = (n) => LIVE.has(n.r) || !!n.s && LIVE.has(n.s);
function readMeet(windows, o) {
  const marks = new Set(o.talkingClasses ?? MEET_TALKING_CLASSES);
  const groups = /* @__PURE__ */ new Map();
  const mine = /* @__PURE__ */ new Set();
  for (const w of windows) {
    if (w.title && !/\bMeet\b/.test(w.title)) continue;
    const skip = new Set((w.title ?? "").split(/\s+[-–—]\s+/).map(low));
    walk(w.tree, (n, up) => {
      if (!STATIC_TEXT.has(n.r) || up.length < TILE_UP || up.some(isLive) || up.some((a) => !MEET_PAGE.has(a.r) && MEET_CHAT.test(a.d ?? a.t ?? ""))) return;
      const text = n.v ?? n.t;
      if (!text) return;
      const name = meetName(text);
      if (!name || skip.has(low(name))) return;
      if (/\(you\)\s*$/i.test(text)) mine.add(low(name));
      const root = up[up.length - TILE_UP];
      groups.set(root, [...groups.get(root) ?? [], name]);
    });
  }
  const speaking = [], participants = [];
  let me = null;
  for (const [root, names] of groups) {
    const one = uniq(names);
    if (one.length !== 1) continue;
    participants.push(one[0]);
    if (low(one[0]) === "you" || mine.has(low(one[0]))) me = one[0];
    let talking = false;
    walk(root, (x) => {
      if (x.c?.some((c) => marks.has(c))) talking = true;
    });
    if (talking) speaking.push(one[0]);
  }
  return { speaking: uniq(speaking), participants: uniq(participants), me };
}
var TEAMS_SPEAKING = [
  /^(.{2,60}?)(?:,\s*|\s+is\s+)(?:speaking|talking)\b/i,
  /\b(?:active speaker|now speaking|speaking now)[:,]?\s+(.{2,60})$/i,
  /^(.{2,60}?),\s*spricht(?:\s+gerade)?(?:,|$)/i,
  /\b(?:aktive[rs]? sprecher(?:in)?|spricht gerade)[:,]?\s+(.{2,60})$/i
];
var TEAMS_STATUS = /^(?:muted|unmuted|mic(?:rophone)? (?:on|off)|video (?:is )?(?:on|off)|camera (?:is )?(?:on|off)|stummgeschaltet|nicht stummgeschaltet|stummschaltung aufgehoben|mikrofon (?:ist )?(?:an|aus|ein)|(?:kamera|video) (?:ist )?(?:an|aus|ein))$/i;
var TEAMS_ROLE = /^(?:organizer|presenter|guest|external|co-?organizer|attendee|host|co-?host|interpreter|(?:mit)?organisator(?:in)?|referent(?:in)?|gast|extern|teilnehmer(?:in)?|moderator(?:in)?|dolmetscher(?:in)?)$/i;
var TEAMS_SAYS = /^(?:speaking|talking|active speaker|now speaking|spricht(?: gerade)?)$/i;
var SELF_TAG = "you|me|sie|du|ich";
var SELF_LABEL = new RegExp(`^\\((?:${SELF_TAG})\\)$`, "i");
var TEAMS_ME = new RegExp(`^(.{2,60}?)\\s*\\((?:${SELF_TAG})\\)`, "i");
var cleanTeams = (s) => s.replace(new RegExp(`\\s*\\((?:organizer|presenter|guest|external|organisator(?:in)?|referent(?:in)?|gast|extern|${SELF_TAG})\\)`, "gi"), "").replace(/[,.:;]+$/, "").trim();
var TEAMS_ROW = /* @__PURE__ */ new Set(["tree item", "table row", "list item", "row", "AXRow"]);
var TEAMS_LIST = /* @__PURE__ */ new Set(["tree", "tree table", "table", "list", "list box", "outline", "AXOutline", "AXTable"]);
var TEAMS_LIST_NAME = /^(?:meeting )?(?:participants|attendees|people|in (?:this|the) meeting|teilnehm(?:er|ende)|personen|in dieser besprechung)(?![\p{L}])/iu;
var TEAMS_ROSTER_ROW = "calling-roster-item-";
var TEAMS_ROSTER_NAME = "roster-avatar-img-";
var nameLike = (s) => s.length >= 2 && s.length <= 60 && new RegExp("\\p{L}", "u").test(s) && !/[+\d]/.test(s);
function rosterName(n, up) {
  if (!n.i?.startsWith(TEAMS_ROSTER_NAME)) return null;
  let name = (n.d ?? n.t ?? "").normalize("NFKC").trim();
  if (!name) walk(n, (x) => {
    if (!name && STATIC_TEXT.has(x.r)) name = (x.v ?? x.t ?? "").normalize("NFKC").trim();
  });
  const row = [...up].reverse().find((a) => a.i?.startsWith(TEAMS_ROSTER_ROW));
  const said = (row?.t ?? row?.d ?? "").normalize("NFKC").trim();
  return nameLike(name) && (said === name || said.startsWith(`${name},`)) ? name : null;
}
function inTeamsRoster(n, up) {
  if (!TEAMS_ROW.has(n.r) && !up.some((a) => TEAMS_ROW.has(a.r))) return false;
  return up.some((a) => TEAMS_LIST.has(a.r) && TEAMS_LIST_NAME.test((a.d ?? a.t ?? "").trim()));
}
function teamsPersona(label) {
  const fields = label.normalize("NFKC").split(/\s*,\s*/);
  const state = fields.findIndex((f) => TEAMS_STATUS.test(f));
  if (state < 1) return null;
  const before = fields.slice(0, state);
  while (before.length > 1 && TEAMS_ROLE.test(before.at(-1))) before.pop();
  const name = cleanTeams(before.join(", "));
  if (name.length < 2 || name.length > 60) return null;
  return { name, speaking: fields.some((f) => TEAMS_SAYS.test(f)) };
}
var TEAMS_TILE = /* @__PURE__ */ new Set(["menu item", "AXMenuItem"]);
var TEAMS_TALKING_CLASS = "vdi-frame-occlusion";
var talkingMark = (tile) => !!tile.k?.at(-1)?.c?.includes(TEAMS_TALKING_CLASS);
var TEAMS_POPUPS = "fluent-default-layer-host";
var TEAMS_BARS = /* @__PURE__ */ new Set(["tool bar", "menu bar", "title bar", "AXToolbar", "AXMenuBar"]);
var TEAMS_ONE_TO_ONE = /* @__PURE__ */ new Set(["hold-button", "transfer-button", "consultative-transfer-button"]);
var TEAMS_TITLE = /^([^|]+?)\s*\|\s*Microsoft Teams(?:\s+[-–—].*)?$/;
var titleName = (title) => {
  const m = TEAMS_TITLE.exec((title ?? "").normalize("NFKC").trim());
  const name = m ? cleanTeams(m[1]) : "";
  return name.length >= 2 && name.length <= 60 && new RegExp("\\p{L}", "u").test(name) && !/[\d+:/@]/.test(name) && name.split(/\s+/).length <= 5 ? name : null;
};
var TEAMS_MUTED = /^(?:muted|stummgeschaltet|mic(?:rophone)? (?:is )?off|mikrofon (?:ist )?aus)$/i;
var TEAMS_UNMUTED = /^(?:unmuted|stummschaltung aufgehoben|nicht stummgeschaltet|mic(?:rophone)? (?:is )?on|mikrofon (?:ist )?(?:an|ein))$/i;
var TEAMS_HINT = /^(?:context menu is available|has context menu|kontextmenü ist verfügbar)$/i;
var TEAMS_MYSELF = /^myself video,\s*/i;
var TEAMS_BADGE = /^(?:[^,]*\b(?:network|connection|netzwerk|verbindung)\b[^,]*|[^,]*\bindicator|(?:raised hand|hand raised|pinned|spotlighted))\s*(?:,\s*|$)/i;
var OWN_LABEL = new RegExp("^(.+?),\\s*(\\p{L}{1,5})$", "u");
var IMAGE = /* @__PURE__ */ new Set(["image", "AXImage"]);
var squash = (s) => low(s).replace(/[\s._-]+/g, "");
var isMine = (word, mine, loose) => {
  const a = low(cleanTeams(word)).replace(/\s+/g, " ");
  const named = loose && word.trim().split(/\s+/).every((w) => !new RegExp("^\\p{Ll}", "u").test(w) || PARTICLES.has(w));
  return mine.some((m) => {
    const b = low(m).replace(/\s+/g, " ");
    return b.length >= 2 && (a === b || named && (a.startsWith(`${b} `) || squash(a) === squash(b)));
  });
};
function ownTile(n, mine) {
  const fields = (n.t ?? n.d ?? "").normalize("NFKC").split(/\s*,\s*/).map((f) => f.trim()).filter(Boolean);
  if (fields.length < 3) return null;
  const at = fields.findIndex((f, i) => isMine(f, mine, i > 0 && i < fields.length - 1));
  const name = at < 0 ? "" : cleanTeams(fields[at]);
  if (!nameLike(name)) return null;
  const rest = fields.slice(at + 1);
  return { name, speaking: rest.some((f) => TEAMS_SAYS.test(f)), me: true, muted: rest.some((f) => TEAMS_MUTED.test(f)) ? true : rest.some((f) => TEAMS_UNMUTED.test(f)) ? false : null };
}
function teamsTile(n, alone, mine = []) {
  const full = (n.t ?? n.d ?? "").normalize("NFKC").trim();
  const myself = TEAMS_MYSELF.test(full);
  let label = full.replace(TEAMS_MYSELF, "");
  while (TEAMS_BADGE.test(label)) label = label.replace(TEAMS_BADGE, "");
  const inner = [], heads = [];
  walk(n, (x) => {
    if (x === n) return;
    const said = texts(x).map((t) => t.normalize("NFKC").trim());
    inner.push(...said);
    if (STATIC_TEXT.has(x.r)) heads.push(...said);
  });
  const words = label.split(/\s*,\s*/);
  const twoLabels = uniq(heads.filter((h) => h && words.slice(0, Math.max(1, words.length - 1)).includes(h))).length > 1;
  for (const raw of twoLabels ? [] : heads) {
    const own2 = OWN_LABEL.exec(raw);
    const head = own2 && !label.startsWith(raw) && label.startsWith(`${own2[1]},`) ? own2[1] : raw;
    if (!head || !label.startsWith(head) || head === label && !alone) continue;
    let rest2 = label.slice(head.length);
    rest2 = rest2.replace(/^\s*\([^()]*\)(?=\s*,)/, "");
    const run = rest2.split(",")[0].trim();
    if (rest2 && !/^\s*,/.test(rest2) && !inner.includes(rest2.trim()) && !inner.includes(run)) continue;
    const name2 = cleanTeams(head);
    if (!nameLike(name2)) continue;
    const fields2 = rest2.split(/\s*,\s*/).filter(Boolean);
    return { name: name2, speaking: fields2.some((f) => TEAMS_SAYS.test(f)), me: myself || head !== raw || TEAMS_ME.test(head) || isMine(name2, mine, false), muted: fields2.length ? fields2.some((f) => TEAMS_MUTED.test(f)) : null };
  }
  const fields = label.split(/\s*,\s*/);
  if (heads.some((h) => h && label.startsWith(h)) || fields.length < 3 || !TEAMS_HINT.test(fields.at(-1))) return ownTile(n, mine);
  const name = cleanTeams(fields[0]);
  if (!nameLike(name)) return null;
  const rest = fields.slice(1);
  const own = myself || TEAMS_ME.test(fields[0]) || heads.some((h) => SELF_LABEL.test(h)) || isMine(name, mine, false);
  return { name, speaking: rest.some((f) => TEAMS_SAYS.test(f)), me: own, muted: rest.some((f) => TEAMS_MUTED.test(f)) };
}
function imageMutes(n, into) {
  const fields = (n.t ?? n.d ?? "").normalize("NFKC").split(/\s*,\s*/).filter(Boolean);
  const muted = fields.some((f) => TEAMS_MUTED.test(f)), unmuted = fields.some((f) => TEAMS_UNMUTED.test(f));
  if (muted === unmuted) return;
  for (const f of fields) into.set(low(f), muted);
}
function readTeams(windows, myNames = []) {
  const speaking = [], participants = [];
  let me = null, byMute = false;
  for (const w of windows) {
    let call = false, oneToOne = false, unread = false;
    const states = [];
    const mutes = /* @__PURE__ */ new Map();
    walk(w.tree, (n) => {
      if (n.i === "hangup-button") call = true;
      if (n.i && TEAMS_ONE_TO_ONE.has(n.i)) oneToOne = true;
    });
    const tiles = [];
    walk(w.tree, (n, up) => {
      if (n.i === TEAMS_POPUPS || up.some((a) => a.i === TEAMS_POPUPS)) return;
      const inStage = call && !up.some((a) => TEAMS_BARS.has(a.r));
      if (inStage && IMAGE.has(n.r)) imageMutes(n, mutes);
      const tile = TEAMS_TILE.has(n.r) ? teamsTile(n, inStage, myNames) : inStage && IMAGE.has(n.r) ? ownTile(n, myNames) : null;
      if (tile && talkingMark(n)) tile.speaking = true;
      if (tile) {
        participants.push(tile.name);
        tiles.push(tile.name);
        states.push(tile);
        if (tile.speaking) speaking.push(tile.name);
        if (tile.me) me = tile.name;
      } else if (inStage && TEAMS_TILE.has(n.r) && (n.t ?? "").split(",").length >= 3) unread = true;
      const listed = rosterName(n, up);
      if (listed) participants.push(listed);
      const roster = inTeamsRoster(n, up);
      for (const label of texts(n)) {
        for (const re of TEAMS_SPEAKING) {
          const m = re.exec(label);
          if (m) {
            const name = cleanTeams(m[1]);
            if (name.length >= 2 && !/^(you|me|sie|du|ich)\b/i.test(name)) speaking.push(name);
          }
        }
        const persona = roster ? teamsPersona(label) : null;
        if (persona) {
          participants.push(persona.name);
          if (persona.speaking) speaking.push(persona.name);
        }
        const mine = roster ? TEAMS_ME.exec(label) : null;
        if (mine) {
          me = cleanTeams(mine[1]);
          participants.push(me);
        }
      }
    });
    if (call && oneToOne && !speaking.length) {
      const others = uniq(tiles).filter((t) => !me || low(t) !== low(me));
      const titled = titleName(w.title);
      const other = titled ? !others.length || others.some((t) => low(t) === low(titled)) ? titled : null : others.length === 1 ? others[0] : null;
      if (other) {
        speaking.push(other);
        participants.push(other);
      }
    }
    if (call && !oneToOne && !speaking.length && !unread) {
      for (const t of states) {
        const m = mutes.get(low(t.name));
        if (m !== void 0) t.muted = m;
      }
      const others = states.filter((t) => !t.me && (!me || low(t.name) !== low(me)));
      const open = others.filter((t) => t.muted === false);
      if (others.length >= 2 && others.every((t) => t.muted !== null) && open.length === 1) {
        speaking.push(open[0].name);
        byMute = true;
      }
    }
  }
  return { speaking: uniq(speaking), participants: uniq(participants.filter((p) => p.length >= 2)), me, ...byMute ? { byMute } : {} };
}
var WEBEX_SPEAKING_TILE = /^(.+?),\s*,\s*,\s*speaking,\s*Video (?:on|off),?$/i;
var WEBEX_ROSTER = /^participants(?:\s|$)/i;
var WEBEX_PERSON_MARK = /^(?:host|presenter|me|muted|unmuted|speaking|using phone|unverified)$/i;
var webexRowName = (description) => {
  const fields = description.normalize("NFKC").split(/\s*[,،]\s*/).filter(Boolean);
  const status = fields.findIndex((field, i) => i > 0 && WEBEX_PERSON_MARK.test(field));
  const name = status > 0 ? fields.slice(0, status).join(", ") : void 0;
  return name && !WEBEX_PERSON_MARK.test(name) ? name : void 0;
};
function readWebex(windows) {
  const speaking = [], participants = [];
  let me = null;
  for (const w of windows) {
    walk(w.tree, (n, up) => {
      if (n.r === "AXGroup" && n.t) {
        const tile = WEBEX_SPEAKING_TILE.exec(n.t.normalize("NFKC").trim());
        if (tile && tile[1].trim().length >= 2 && tile[1].trim().length <= 60) speaking.push(tile[1].trim());
      }
      if (!up.some((a) => a.r === "AXOutline" && WEBEX_ROSTER.test((a.d ?? a.t ?? "").trim()))) return;
      const rowName = n.r === "AXRow" && n.d ? webexRowName(n.d) : void 0;
      let personRow = !!rowName, name = rowName;
      const labels = [];
      walk(n, (x) => {
        if (n.r === "AXCell" && x.i === "GenericParticipantListCellView") personRow = true;
        labels.push(...texts(x));
        if (!name && STATIC_TEXT.has(x.r)) name = x.v ?? x.t;
      });
      if (!personRow || !name) return;
      name = name.normalize("NFKC").trim();
      if (name.length < 2 || name.length > 60) return;
      const label = labels.join(", ").normalize("NFKC");
      participants.push(name);
      if (/(?:^|[,،]\s*)speaking(?:\s*[,،]|$)/i.test(label)) speaking.push(name);
      if (/(?:^|[,،]\s*)me(?:\s*[,،]|$)/i.test(label)) me = name;
    });
  }
  return { speaking: uniq(speaking), participants: uniq(participants), me };
}
function readCall(kind, windows, o = {}) {
  return kind === "zoom" ? readZoom(windows, o.myNames) : kind === "meet" ? readMeet(windows, o) : kind === "webex" ? readWebex(windows) : readTeams(windows, o.myNames);
}
var APP_WORDS = /* @__PURE__ */ new Set([
  ...ZOOM.flat().map(low),
  ...TALKING.map(low),
  "zoom meeting",
  "zoom webinar",
  "meeting",
  "meet",
  "microsoft teams",
  "you",
  "context menu is available",
  "kontextmen\xFC ist verf\xFCgbar",
  "leave",
  "leave call",
  "hang up",
  "end call",
  "mute mic",
  "unmute mic",
  "mute my audio",
  "unmute my audio",
  "participants",
  "attendees",
  "people"
]);
var appWord = (x) => APP_WORDS.has(low(x)) || OTHER_STATUS.test(x) || TEAMS_STATUS.test(x) || TEAMS_ROLE.test(x) || TEAMS_SAYS.test(x);
function redact(text) {
  return text.replace(/\s+/g, " ").trim().split(/(\s*,\s*|\s+[-–—|]\s+)/).map((part, i) => i % 2 || !part || appWord(part) ? part : `\u2039${part.length}\u203A`).join("").slice(0, 120);
}
var MARKS = /* @__PURE__ */ new Set([...MEET_TALKING_CLASSES, TEAMS_TALKING_CLASS]);
function summarize(windows, max = 60) {
  const roles = /* @__PURE__ */ new Map();
  const lines = [];
  for (const w of windows) {
    lines.push(`window "${redact(w.title ?? "")}"${w.id ? ` id=${w.id}` : ""}${w.minimized ? " minimized" : ""}`);
    walk(w.tree, (n, up) => {
      roles.set(n.r, (roles.get(n.r) ?? 0) + 1);
      const said = texts(n).map(redact);
      const mark = n.c?.some((c) => MARKS.has(c));
      const indent = `${"  ".repeat(Math.min(up.length, 12))}${up.length > 12 ? `@${up.length} ` : ""}`;
      if ((said.length || n.i || mark) && lines.length < max) lines.push(`${indent}${n.r}${n.i ? `#${n.i}` : ""}${said.map((x) => ` ${JSON.stringify(x)}`).join("")}${n.c?.length ? ` .${n.c.slice(0, 6).join(".")}` : ""}`);
    });
  }
  return [`roles: ${[...roles].sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r}=${n}`).join(" ")}`, ...lines].join("\n");
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  MEET_TALKING_CLASSES,
  TEAMS_TALKING_CLASS,
  readCall,
  redact,
  summarize,
  zoomLinuxTile,
  zoomTile
});
