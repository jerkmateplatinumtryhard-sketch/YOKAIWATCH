"use strict";

const assert = require("assert");
const sync = require("../sync.js");
const azahar = require("../azahar.js");
const TC = require("../renderer/tracker-core.js");

let passed = 0;
function ok(cond, msg) {
  if (!cond) { console.error("FAIL:", msg); process.exit(1); }
  passed++;
  console.log("ok:", msg);
}

// --- pickAsset (pure) ---
const fakeAssets = [
  { name: "azahar-linux-2027.1.AppImage" },
  { name: "azahar-wayland.AppImage" },
  { name: "azahar-windows-mxe-2027.1-installer.exe" },
  { name: "azahar-windows-mxe-2027.1.zip" },
  { name: "azahar-universal.dmg" },
  { name: "azahar-arm64.dmg" },
  { name: "source.tar.gz" },
];
const winPick = azahar.pickAsset(fakeAssets, "win32", "x64");
ok(winPick && winPick.name.includes("windows") && winPick.name.endsWith(".zip") && !winPick.name.includes("installer"),
   "windows picks portable zip, not installer");
ok(azahar.pickAsset(fakeAssets, "linux", "x64").name === "azahar-linux-2027.1.AppImage", "linux picks non-wayland AppImage");
ok(azahar.pickAsset(fakeAssets, "darwin", "arm64").name === "azahar-arm64.dmg", "darwin arm64 picks arm dmg");
ok(azahar.pickAsset(fakeAssets, "darwin", "x64").name === "azahar-universal.dmg", "darwin x64 picks universal dmg");
ok(azahar.pickAsset([], "win32", "x64") === null, "empty assets -> null");
ok(azahar.pickAsset([{ name: "source.tar.gz" }], "win32", "x64") === null, "no match -> null");

// --- SoulLink board (pure) ---
const session = {
  meta: { seed: "s", game: "yw1", runName: "R" },
  players: { host: { name: "Nate" }, p1: { name: "Katie" } },
  events: [
    { ts: 1, playerId: "host", playerName: "Nate", action: { type: "befriend", payload: { name: "Jibanyan", level: 5, area: "Breezy Hills" } } },
    { ts: 2, playerId: "p1", playerName: "Katie", action: { type: "befriend", payload: { name: "Komasan", level: 4, area: "Breezy Hills" } } },
    { ts: 3, playerId: "host", playerName: "Nate", action: { type: "death", payload: { name: "Jibanyan", cause: "Boss battle" } } },
    { ts: 4, playerId: "host", playerName: "Nate", action: { type: "befriend", payload: { name: "Noko", level: 2, area: "Breezy Hills" } } },
  ],
};
const board = TC.buildSoulLinkBoard(session, ["Breezy Hills", "Shoppers Row"]);
const breezy = board.rows[0];
ok(breezy.catches["Nate"].yokai === "Jibanyan" && breezy.catches["Nate"].dead === true, "first catch recorded and death synced");
ok(breezy.catches["Katie"].yokai === "Komasan" && breezy.catches["Katie"].dead === false, "partner catch linked");
ok(board.violations.length === 1 && board.violations[0].second === "Noko", "double befriend in same area flagged as violation");
ok(TC.sessionGraveyard(session).length === 1 && TC.sessionGraveyard(session)[0].player === "Nate", "shared graveyard built");
ok(TC.sessionRoster(session).length === 2, "roster built");

// --- framing/splitter ---
let got = null;
const splitter = new sync.LineSplitter((msg) => { got = msg; });
splitter.push(Buffer.from('{"type":"hello","name":"a"}\n{"type":"par'));
splitter.push(Buffer.from('tial"}\n'));
ok(got && got.type === "partial", "frames split across chunks parse");

// --- live integration: host + 2 clients + late joiner on loopback ---
async function integration() {
  const hostSessions = [];
  const host = sync.startHost({
    port: 0,
    name: "Nate",
    seed: "seed-1",
    game: "yw1",
    runName: "TestRun",
    rules: TC.BASE_RULES,
    onChange: (s) => hostSessions.push(s),
  });
  await new Promise((r) => setTimeout(r, 100));
  const addr = host.address();
  ok(addr.port > 0, "host listens on ephemeral port");

  const c1Sessions = [], c2Sessions = [];
  const c1 = sync.startClient({
    host: "127.0.0.1", port: addr.port, name: "Katie",
    onSession: (s) => c1Sessions.push(s),
  });
  const c2 = sync.startClient({
    host: "127.0.0.1", port: addr.port, name: "Sam",
    onSession: (s) => c2Sessions.push(s),
  });
  await new Promise((r) => setTimeout(r, 150));
  ok(c1Sessions.length > 0 && c1Sessions[0].players && Object.values(c1Sessions[0].players).some((p) => p.name === "Katie"),
     "client 1 joined and received session");

  host.applyLocal({ type: "befriend", payload: { name: "Jibanyan", level: 5, area: "Breezy Hills" } });
  c1.send({ type: "befriend", payload: { name: "Komasan", level: 4, area: "Breezy Hills" } });
  c2.send({ type: "death", payload: { name: "Komasan", cause: "Boss battle" } });
  await new Promise((r) => setTimeout(r, 200));

  const last1 = c1Sessions[c1Sessions.length - 1];
  const last2 = c2Sessions[c2Sessions.length - 1];
  ok(last1.events.length === 3, "host event + 2 client events recorded");
  assert.deepStrictEqual(last1.events, last2.events, "both clients converge on identical event log");
  ok(last2.meta.seed === "seed-1" && last2.meta.runName === "TestRun", "shared seed/runName propagated");
  ok(Object.keys(last2.players).length === 3, "all three players in roster");

  const liveBoard = TC.buildSoulLinkBoard(last2, ["Breezy Hills"]);
  ok(liveBoard.rows[0].catches["Nate"] && liveBoard.rows[0].catches["Katie"], "soullink board shows both catches on client");
  ok(liveBoard.rows[0].catches["Katie"].dead === true, "partner death synced to board");

  const lateSessions = [];
  const c3 = sync.startClient({
    host: "127.0.0.1", port: addr.port, name: "Late",
    onSession: (s) => lateSessions.push(s),
  });
  await new Promise((r) => setTimeout(r, 150));
  ok(lateSessions.length > 0 && lateSessions[lateSessions.length - 1].events.length === 3, "late joiner receives full event history");

  host.close(); c1.close(); c2.close(); c3.close();
  await new Promise((r) => setTimeout(r, 50));
}

integration().then(() => {
  console.log("\nALL " + passed + " CHECKS PASSED");
}).catch((e) => {
  console.error("FAIL (exception):", e);
  process.exit(1);
});
