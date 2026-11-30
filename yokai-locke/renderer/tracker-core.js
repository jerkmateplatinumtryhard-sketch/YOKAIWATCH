"use strict";

// Pure nuzlocke run state and logic — no DOM, no Electron. Used by the
// renderer via window.TrackerCore and unit-tested in Node.

const TRIBES = [
  { id: "brave",      name: "Brave",      color: "#e53935" },
  { id: "mysterious", name: "Mysterious", color: "#8e44ad" },
  { id: "tough",      name: "Tough",      color: "#ef6c00" },
  { id: "charming",   name: "Charming",   color: "#ec407a" },
  { id: "heartful",   name: "Heartful",   color: "#43a047" },
  { id: "shady",      name: "Shady",      color: "#1e88e5" },
  { id: "eerie",      name: "Eerie",      color: "#f9a825" },
  { id: "slippery",   name: "Slippery",   color: "#00897b" },
];

const GAMES = [
  { id: "yw1", name: "Yo-kai Watch 1" },
  { id: "yw2", name: "Yo-kai Watch 2" },
  { id: "yw3", name: "Yo-kai Watch 3" },
];

const STARTER_AREAS = {
  yw1: ["Mount Wildwood", "Breezy Hills", "Uptown Springdale", "Downtown Springdale",
        "Shoppers Row", "Sunset Mall", "Gourd Pond", "Abandoned Tunnel", "Yo-kai World"],
  yw2: ["Mount Wildwood", "Breezy Hills", "Uptown Springdale", "Downtown Springdale",
        "Shoppers Row", "Sunset Mall", "Blossom Heights", "Mount Middleton",
        "Harrisville", "Old Springdale", "Yo-kai World"],
  yw3: ["Springdale", "St. Peanutsburg", "Downtown BBQ", "BBQ Outskirts", "Yo-kai World"],
};

const BASE_RULES = [
  { id: "deaths",     text: "Any Yo-kai that faints is dead — permabox or release it.", on: true },
  { id: "first-only", text: "Only the first Yo-kai befriended in each new area counts.", on: true },
  { id: "dup-clause", text: "Duplicate clause: reroll once if the encounter is a species you already own.", on: true },
  { id: "no-legend",  text: "Legendary / boss Yo-kai may not join the party.", on: false },
  { id: "nicknames",  text: "Nickname every Yo-kai.", on: false },
  { id: "crank-a-kai",text: "Crank-a-kai Yo-kai count as that area's encounter.", on: true },
  { id: "level-cap",  text: "Level cap: no Yo-kai may exceed the next major boss's level.", on: false },
  { id: "hardcore",   text: "Hardcore: no healing items during boss battles.", on: false },
];

function createInitialState(game = "yw1") {
  return {
    runName: "",
    game: GAMES.some((g) => g.id === game) ? game : "yw1",
    startedAt: Date.now(),
    rules: BASE_RULES.map((r) => ({ ...r })),
    yokai: [],
    areas: (STARTER_AREAS[game] || STARTER_AREAS.yw1).map((name) => ({ name, used: false, got: "" })),
    log: [],
    nextId: 1,
  };
}

const uid = (state) => state.nextId++;

function logEvent(state, text) {
  state.log.unshift({ ts: Date.now(), text });
  if (state.log.length > 300) state.log.length = 300;
}

const living = (s) => s.yokai.filter((y) => y.status === "alive");
const party = (s) => living(s).filter((y) => y.party);
const reserve = (s) => living(s).filter((y) => !y.party);
const fallen = (s) => s.yokai.filter((y) => y.status === "dead");

function addYokai(state, { name, nick, tribe, level, area, toParty }) {
  if (!name || !String(name).trim()) return { ok: false, error: "Name required" };
  if (toParty && party(state).length >= 6) return { ok: false, error: "Party is full" };
  const y = {
    id: uid(state),
    name: String(name).trim(),
    nick: nick ? String(nick).trim() : "",
    tribe: tribe || "brave",
    level: Number(level) || 1,
    area: area || "",
    party: !!toParty,
    status: "alive",
    cause: "",
  };
  state.yokai.push(y);
  logEvent(state, `Befriended <b>${y.name}</b>${y.area ? ` in ${y.area}` : ""}.`);
  return { ok: true, yokai: y };
}

function findYokai(state, id) {
  return state.yokai.find((y) => y.id === id);
}

function toggleParty(state, id) {
  const y = findYokai(state, id);
  if (!y || y.status !== "alive") return { ok: false, error: "Not found" };
  if (!y.party && party(state).length >= 6) return { ok: false, error: "Party is full" };
  y.party = !y.party;
  logEvent(state, `<b>${y.name}</b> moved to ${y.party ? "party" : "reserve"}.`);
  return { ok: true };
}

function faint(state, id, cause) {
  const y = findYokai(state, id);
  if (!y || y.status !== "alive") return { ok: false, error: "Not found" };
  y.status = "dead";
  y.party = false;
  y.cause = cause || "Unknown";
  logEvent(state, `<b>${y.name}</b> fainted — cause: ${y.cause}. Rest in pieces.`);
  return { ok: true };
}

function revive(state, id) {
  const y = findYokai(state, id);
  if (!y || y.status !== "dead") return { ok: false, error: "Not found" };
  y.status = "alive";
  y.cause = "";
  logEvent(state, `<b>${y.name}</b> was revived (undo).`);
  return { ok: true };
}

function release(state, id) {
  const y = findYokai(state, id);
  if (!y) return { ok: false, error: "Not found" };
  state.yokai = state.yokai.filter((x) => x.id !== id);
  logEvent(state, `<b>${y.name}</b> was released.`);
  return { ok: true };
}

function editYokai(state, id, fields) {
  const y = findYokai(state, id);
  if (!y) return { ok: false, error: "Not found" };
  if (fields.name && String(fields.name).trim()) y.name = String(fields.name).trim();
  if (fields.nick !== undefined) y.nick = String(fields.nick).trim();
  if (fields.tribe) y.tribe = fields.tribe;
  if (fields.level !== undefined && fields.level !== "") y.level = Number(fields.level) || y.level;
  if (fields.area !== undefined) y.area = fields.area;
  return { ok: true };
}

function toggleArea(state, index) {
  const a = state.areas[index];
  if (!a) return { ok: false, error: "Not found" };
  a.used = !a.used;
  logEvent(state, a.used
    ? `Encounter for <b>${a.name}</b> used.`
    : `Encounter for <b>${a.name}</b> reset.`);
  return { ok: true };
}

function setAreaGot(state, index, name) {
  const a = state.areas[index];
  if (!a) return { ok: false, error: "Not found" };
  a.got = String(name || "");
  return { ok: true };
}

function addArea(state, name) {
  if (!name || !String(name).trim()) return { ok: false, error: "Name required" };
  state.areas.push({ name: String(name).trim(), used: false, got: "" });
  return { ok: true };
}

function removeArea(state, index) {
  if (!state.areas[index]) return { ok: false, error: "Not found" };
  state.areas.splice(index, 1);
  return { ok: true };
}

function setGame(state, game) {
  if (!GAMES.some((g) => g.id === game)) return { ok: false, error: "Unknown game" };
  state.game = game;
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Challenge randomizer — a seeded random *ruleset* generator. (True ROM
// randomization is handled by the external YKWrandomizer integration.)
// ---------------------------------------------------------------------------

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

function randomizeRuleset(seedStr, game = "yw1") {
  const rng = mulberry32(hashSeed(String(seedStr)));
  const bans = [];
  const tribeIds = TRIBES.map((t) => t.id);
  const banCount = rng() < 0.5 ? 0 : 1;
  const pool = [...tribeIds];
  for (let i = 0; i < banCount; i++) {
    const idx = Math.floor(rng() * pool.length);
    bans.push(pool.splice(idx, 1)[0]);
  }
  const lead = pick(rng, [
    "Your first befriend of the run must always lead the party.",
    "A " + tribeByIdName(pick(rng, tribeIds)).name + "-tribe Yo-kai must always lead the party.",
    "Rotate your party lead after every boss battle.",
  ]);
  const encounters = pick(rng, [
    "One encounter per area, chosen by first befriend.",
    "One encounter per area, but Yo-kai from the Watch (story gifts) don't consume it.",
    "One encounter per area — and you must befriend it before leaving the area.",
  ]);
  const extras = [
    "No Soultimates in boss battles.",
    "Only one Yo-kai may be overleveled relative to the party average.",
    "Purify fees must always be paid, never skipped.",
    "If a Yo-kai faints twice in one chapter, its whole evolution line is banned.",
    "You must use the Crank-a-kai at least once per chapter and keep the result.",
  ];
  const extraCount = 1 + Math.floor(rng() * 2);
  const extraPool = [...extras];
  const chosenExtras = [];
  for (let i = 0; i < extraCount; i++) {
    chosenExtras.push(extraPool.splice(Math.floor(rng() * extraPool.length), 1)[0]);
  }

  const rules = BASE_RULES.map((r) => ({ ...r, on: r.on }));
  const noLegend = rules.find((r) => r.id === "no-legend");
  noLegend.on = rng() < 0.6;
  const levelCap = rules.find((r) => r.id === "level-cap");
  levelCap.on = rng() < 0.5;

  return {
    seed: String(seedStr),
    game,
    bans,
    customRules: [lead, encounters, ...chosenExtras],
    rules,
  };
}

function tribeByIdName(id) {
  return TRIBES.find((t) => t.id === id) || TRIBES[0];
}

// ---------------------------------------------------------------------------
// SoulLink board — builds the shared multiplayer view from a sync session's
// append-only event log. Pure, unit-testable.
// ---------------------------------------------------------------------------

// session: { meta:{seed,game,runName}, players:{id:{name}}, events:[{ts,playerId,playerName,action:{type,payload}}] }
function buildSoulLinkBoard(session, areaNames) {
  const rows = (areaNames || []).map((name) => ({
    area: name,
    catches: {}, // playerName -> {yokai, level, dead}
  }));
  const byArea = Object.fromEntries(rows.map((r) => [r.area, r]));
  const violations = [];
  const perPlayerArea = {}; // `${playerId}|${area}` -> first catch name

  for (const ev of session.events || []) {
    const a = ev.action || {};
    const p = ev.playerName || "?";
    if (a.type === "befriend") {
      const area = (a.payload && a.payload.area) || "";
      const name = (a.payload && a.payload.name) || "?";
      if (!area || !byArea[area]) continue;
      const key = `${ev.playerId}|${area}`;
      if (!perPlayerArea[key]) {
        perPlayerArea[key] = name;
        byArea[area].catches[p] = { yokai: name, level: (a.payload && a.payload.level) || 1, dead: false };
      } else if (perPlayerArea[key] !== name) {
        violations.push({ player: p, area, first: perPlayerArea[key], second: name });
      }
    } else if (a.type === "death") {
      const name = (a.payload && a.payload.name) || "?";
      for (const row of rows) {
        if (row.catches[ev.playerName] && row.catches[ev.playerName].yokai === name) {
          row.catches[ev.playerName].dead = true;
        } else {
          for (const c of Object.values(row.catches)) {
            if (c.yokai === name) c.dead = true;
          }
        }
      }
    }
  }
  return { rows, violations };
}

function sessionRoster(session) {
  return Object.entries((session && session.players) || {}).map(([id, p]) => ({
    id,
    name: p.name,
    active: !p.leftAt,
  }));
}

function sessionGraveyard(session) {
  return (session.events || [])
    .filter((e) => e.action && e.action.type === "death")
    .map((e) => ({
      player: e.playerName,
      yokai: e.action.payload && e.action.payload.name,
      cause: e.action.payload && e.action.payload.cause,
      ts: e.ts,
    }));
}

const mod = {
  TRIBES, GAMES, STARTER_AREAS, BASE_RULES,
  createInitialState, addYokai, toggleParty, faint, revive, release,
  editYokai, toggleArea, setAreaGot, addArea, removeArea, setGame,
  living, party, reserve, fallen, findYokai,
  randomizeRuleset, mulberry32, hashSeed,
  buildSoulLinkBoard, sessionRoster, sessionGraveyard,
};

if (typeof module !== "undefined" && module.exports) module.exports = mod;
if (typeof window !== "undefined") window.TrackerCore = mod;
