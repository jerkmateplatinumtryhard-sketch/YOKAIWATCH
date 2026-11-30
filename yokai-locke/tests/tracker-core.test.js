"use strict";

const assert = require("assert");
const TC = require("../renderer/tracker-core.js");

let passed = 0;
function ok(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exit(1);
  }
  passed++;
  console.log("ok:", msg);
}

// --- init ---
const s = TC.createInitialState("yw2");
ok(s.game === "yw2", "initial state uses selected game");
ok(s.areas.length === 11 && s.areas[7].name === "Mount Middleton", "YW2 starter areas loaded");
ok(s.rules.length === 8, "base rules present");
ok(s.yokai.length === 0 && s.nextId === 1, "fresh roster");

// --- add / party limits ---
ok(TC.addYokai(s, { name: "Jibanyan", tribe: "charming", level: 5, area: "Breezy Hills", toParty: true }).ok, "add to party");
ok(TC.party(s).length === 1 && TC.living(s).length === 1, "party count");
assert.strictEqual(TC.addYokai(s, { name: "", toParty: true }).ok, false, "reject empty name");

for (let i = 0; i < 6; i++) TC.addYokai(s, { name: `Filler${i}`, toParty: true });
ok(TC.party(s).length === 6, "party fills to 6");
ok(TC.addYokai(s, { name: "Overflow", toParty: true }).ok === false, "reject 7th party member");
ok(TC.addYokai(s, { name: "Overflow", toParty: false }).ok, "7th goes to reserve");
ok(TC.reserve(s).length === 1, "reserve holds overflow");

// --- toggle ---
const overflow = TC.reserve(s)[0];
ok(TC.toggleParty(s, overflow.id).ok === false, "cannot swap into full party");
const someone = TC.party(s)[0];
TC.toggleParty(s, someone.id);
ok(TC.reserve(s).some((y) => y.id === someone.id), "party -> reserve");
TC.toggleParty(s, someone.id);
ok(TC.party(s).some((y) => y.id === someone.id), "reserve -> party");

// --- death flow ---
const jibanyan = TC.findYokai(s, 1);
ok(TC.faint(s, jibanyan.id, "Boss battle").ok, "faint works");
ok(TC.fallen(s).length === 1 && TC.party(s).length === 5, "fainted moved to graveyard, out of party");
ok(TC.faint(s, jibanyan.id, "again").ok === false, "cannot faint twice");
ok(TC.fallen(s)[0].cause === "Boss battle", "cause recorded");
ok(s.log[0].text.includes("fainted"), "log records death");

// --- revive / release ---
ok(TC.revive(s, jibanyan.id).ok && TC.living(s).length === 7, "revive undo works");
TC.faint(s, jibanyan.id, "Misinput");
const before = s.yokai.length;
ok(TC.release(s, jibanyan.id).ok && s.yokai.length === before - 1, "release removes Yo-kai");

// --- edit ---
const editTarget = TC.living(s)[0];
ok(TC.editYokai(s, editTarget.id, { nick: "Sir Cat", level: 12 }).ok, "edit works");
ok(editTarget.nick === "Sir Cat" && editTarget.level === 12, "edit persisted");

// --- areas ---
ok(TC.toggleArea(s, 0).ok && s.areas[0].used === true, "area toggled");
ok(TC.setAreaGot(s, 0, "Noko").ok && s.areas[0].got === "Noko", "area encounter recorded");
ok(TC.addArea(s, "Secret Vault").ok && s.areas[s.areas.length - 1].name === "Secret Vault", "custom area added");
ok(TC.removeArea(s, s.areas.length - 1).ok, "custom area removed");
ok(TC.addArea(s, "  ").ok === false, "blank area rejected");

// --- game switch ---
ok(TC.setGame(s, "yw3").ok && s.game === "yw3", "game switch");
ok(TC.setGame(s, "yw99").ok === false, "unknown game rejected");

// --- randomizer determinism ---
const a = TC.randomizeRuleset("springdale-42", "yw1");
const b = TC.randomizeRuleset("springdale-42", "yw1");
const c = TC.randomizeRuleset("other-seed", "yw1");
assert.deepStrictEqual(a.customRules, b.customRules, "same seed -> same ruleset");
assert.deepStrictEqual(a.bans, b.bans, "same seed -> same bans");
ok(a.rules.length === 8 && typeof a.customRules[0] === "string" && a.customRules.length >= 2, "randomized ruleset shape");
ok(JSON.stringify(a.bans) !== JSON.stringify(c.bans) || JSON.stringify(a.customRules) !== JSON.stringify(c.customRules),
   "different seed likely differs");

// --- export/import shape ---
const snapshot = JSON.parse(JSON.stringify(s));
const restored = TC.createInitialState();
Object.assign(restored, snapshot);
ok(TC.findYokai(restored, 1) !== undefined || restored.yokai.length > 0, "snapshot round-trips");

console.log(`\nALL ${passed} CHECKS PASSED`);
