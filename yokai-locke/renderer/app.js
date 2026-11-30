"use strict";

const TC = window.TrackerCore;
const API = window.LockeAPI;
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const STORAGE_KEY = "yokai-locke-run-v1";
let state = null;
let pendingDeathId = null;
let lastSession = null;
let myCode = "";

function loadRun() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.yokai)) return parsed;
    }
  } catch (e) { /* fall through */ }
  return TC.createInitialState("yw1");
}

function saveRun() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
}

function tribe(id) { return TC.TRIBES.find((t) => t.id === id) || TC.TRIBES[0]; }

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function card(y, inGraveyard) {
  const t = tribe(y.tribe);
  const name = y.nick ? `${y.nick} (${y.name})` : y.name;
  const dead = y.status === "dead";
  return `
    <div class="card ${dead ? "card-dead" : ""}" style="border-left-color:${t.color}">
      <div class="card-head">
        <span class="tribe-badge" style="background:${t.color}">${t.name}</span>
        <span class="card-name">${esc(name)}</span>
        <span class="card-level">Lv ${y.level}</span>
      </div>
      ${y.area ? `<div class="card-meta">📍 ${esc(y.area)}</div>` : ""}
      ${dead ? `<div class="card-meta cause">☠ ${esc(y.cause)}</div>` : ""}
      <div class="card-actions">
        ${inGraveyard ? "" : `<button data-act="party" data-id="${y.id}">${y.party ? "To Reserve" : "To Party"}</button>`}
        <button data-act="edit" data-id="${y.id}">Edit</button>
        ${dead ? `<button data-act="revive" data-id="${y.id}">Revive</button>` : ""}
        <button class="danger" data-act="release" data-id="${y.id}">Release</button>
      </div>
    </div>`;
}

function esc(s) {
  const d = document.createElement("div");
  d.textContent = String(s == null ? "" : s);
  return d.innerHTML;
}

function renderAll() {
  $("#run-name").value = state.runName;
  $("#game-select").value = state.game;
  document.title = state.runName ? `${state.runName} — Yo-kai Locke` : "Yo-kai Locke";

  $("#stat-party").textContent = `${TC.party(state).length}/6`;
  $("#stat-reserve").textContent = TC.reserve(state).length;
  $("#stat-dead").textContent = TC.fallen(state).length;
  const used = state.areas.filter((a) => a.used).length;
  $("#stat-areas").textContent = `${used}/${state.areas.length}`;

  const p = TC.party(state);
  const slots = [];
  for (let i = 0; i < 6; i++) slots.push(p[i] ? card(p[i], false) : `<div class="card card-empty">— empty slot —</div>`);
  $("#party-grid").innerHTML = slots.join("");

  const r = TC.reserve(state);
  $("#reserve-list").innerHTML = r.length ? r.map((y) => card(y, false)).join("")
    : `<p class="muted">No Yo-kai in reserve.</p>`;

  const d = TC.fallen(state);
  $("#graveyard-list").innerHTML = d.length ? d.map((y) => card(y, true)).join("")
    : `<p class="muted">No casualties. May it stay that way. 🙏</p>`;

  $("#area-list").innerHTML = state.areas.map((a, i) => `
    <div class="area-row ${a.used ? "area-done" : ""}">
      <label class="area-check">
        <input type="checkbox" data-area-idx="${i}" ${a.used ? "checked" : ""}>
        <span>${esc(a.name)}</span>
      </label>
      <input class="area-got" type="text" placeholder="Who did you befriend?"
             value="${esc(a.got)}" data-area-got-idx="${i}">
      <button class="danger" data-act="del-area" data-idx="${i}">✕</button>
    </div>`).join("");

  $("#rules-list").innerHTML = state.rules.map((rule, i) => `
    <li class="rule-row">
      <label><input type="checkbox" data-rule-idx="${i}" ${rule.on ? "checked" : ""}>
      <span>${esc(rule.text)}</span></label>
    </li>`).join("");

  $("#log-list").innerHTML = state.log.length ? state.log.map((e) => {
    const time = new Date(e.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return `<li><span class="log-time">${time}</span> ${e.text}</li>`;
  }).join("") : `<li class="muted">Nothing yet — go befriend somebody.</li>`;
}

// ---------------------------------------------------------------------------
// Modals & actions
// ---------------------------------------------------------------------------

function closeModals() { $$(".modal").forEach((m) => m.classList.add("hidden")); }

function openBefriend(toParty) {
  $("#add-form").reset();
  $("#add-level").value = "1";
  if (TC.party(state).length >= 6) toParty = false;
  $("#add-to-party").value = toParty ? "party" : "reserve";
  refreshAreaSelect();
  $("#add-modal").classList.remove("hidden");
  $("#add-name").focus();
}

function refreshAreaSelect() {
  const opts = ['<option value="">— no area / other —</option>']
    .concat(state.areas.map((a) => `<option value="${esc(a.name)}">${esc(a.name)}</option>`));
  $("#add-area").innerHTML = opts.join("");
}

function openDeath() {
  const p = TC.party(state);
  if (!p.length) { flash("Nobody in your party to faint."); return; }
  $("#death-party-picks").innerHTML = p.map((y) =>
    `<button type="button" data-death-id="${y.id}">☠ ${esc(y.nick ? `${y.nick} (${y.name})` : y.name)} — Lv ${y.level}</button>`
  ).join("");
  pendingDeathId = null;
  $("#death-modal").classList.remove("hidden");
}

function openEdit(id) {
  const y = TC.findYokai(state, id);
  if (!y) return;
  $("#edit-id").value = y.id;
  $("#edit-name").value = y.name;
  $("#edit-nick").value = y.nick;
  $("#edit-tribe").value = y.tribe;
  $("#edit-level").value = y.level;
  $("#edit-area").value = y.area;
  $("#edit-modal").classList.remove("hidden");
}

function flash(msg) { $("#launch-status").textContent = msg; }

// ---------------------------------------------------------------------------
// Emulator / randomizer
// ---------------------------------------------------------------------------

let config = { emuPath: "", romPath: "" };

async function launchGame() {
  flash("Launching…");
  const res = await API.launchEmulator({
    emuPath: config.emuPath,
    romPath: config.romPath,
    args: [],
  });
  if (res.ok) {
    flash("Game launched in your emulator. Hotkeys work even when the game is focused.");
  } else {
    flash("⚠ " + res.error);
  }
}

async function openRandomizer() {
  flash("YKWrandomizer is a separate free tool. Opening its releases page — download it, then run it on a copy of your decrypted ROM. Randomized ROMs can be launched here the same way.");
  await API.openExternal("https://github.com/Tiniifan/YKWrandomizer/releases");
}

function setAzaharProgress(p) {
  const el = $("#azahar-progress");
  el.classList.remove("hidden");
  if (p.stage) el.textContent = p.stage;
  if (p.frac !== undefined) el.textContent = `Downloading Azahar… ${Math.round(p.frac * 100)}%`;
  if (p.error) { el.textContent = "⚠ " + p.error; }
  if (p.done) {
    el.textContent = `✔ Azahar ${p.version || ""} installed.`;
    if (p.emuPath) { $("#emu-path").value = p.emuPath; config.emuPath = p.emuPath; API.saveConfig(config); }
    setTimeout(() => el.classList.add("hidden"), 6000);
  }
}

// --- Multiplayer ---

function playerName() {
  return $("#player-name").value.trim() || "Player";
}

function setMultiStatus(msg) { $("#multi-status").textContent = msg; }

function showSessionUI(on) {
  $("#multi-setup").classList.toggle("hidden", on);
  $("#multi-session").classList.toggle("hidden", !on);
  $("#btn-leave-sync").classList.toggle("hidden", !on);
}

function renderSession(session) {
  lastSession = session;
  if (!session) { showSessionUI(false); return; }
  showSessionUI(true);
  if (myCode) $("#session-code-label").textContent = `Host code: ${myCode} — share it with friends`;

  $("#session-players").innerHTML = TC.sessionRoster(session)
    .map((p) => `<span class="card" style="border-left-color:${p.active ? "#43a047" : "#999"};padding:6px 12px">${esc(p.name)}${p.active ? "" : " (left)"}</span>`)
    .join("");

  const { rows, violations } = TC.buildSoulLinkBoard(session, state.areas.map((a) => a.name));
  $("#soullink-board").innerHTML = rows.map((r) => {
    const entries = Object.entries(r.catches);
    if (!entries.length) return `<div class="area-row muted"><span>${esc(r.area)}</span><span>— no encounters yet —</span></div>`;
    return `<div class="area-row"><span style="min-width:180px;font-weight:700">${esc(r.area)}</span>
      <span class="btn-row" style="margin:0">${entries.map(([p, c]) =>
        `<span class="card ${c.dead ? "card-dead" : ""}" style="border-left-color:${c.dead ? "#555" : "#e53935"};padding:6px 10px">${esc(p)}: ${esc(c.yokai)} Lv ${c.level}${c.dead ? " ☠" : ""}</span>`
      ).join("")}</span></div>`;
  }).join("");

  $("#soullink-violations").textContent = violations.length
    ? "⚠ Link violations: " + violations.map((v) => `${v.player} befriended ${v.second} in ${v.area} after ${v.first}`).join("; ")
    : "";

  const gy = TC.sessionGraveyard(session);
  $("#session-graveyard").innerHTML = gy.length
    ? gy.map((d) => `<li>☠ <b>${esc(d.yokai)}</b> (${esc(d.player)}) — ${esc(d.cause || "Unknown")}</li>`).join("")
    : `<li class="muted">No casualties yet across the whole session. 🙏</li>`;
}

async function broadcastAction(action) {
  const s = await API.syncState();
  if (s.hosting || s.joined) await API.syncSend(action);
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

function switchTab(tab) {
  $$(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  $$(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${tab}`));
}

function wire() {
  $$(".tab-btn").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));

  $("#btn-launch").addEventListener("click", launchGame);
  $("#btn-randomizer").addEventListener("click", openRandomizer);
  $("#btn-install-azahar").addEventListener("click", () => {
    flash("Downloading and installing Azahar (the maintained Citra)…");
    API.installAzahar();
  });
  API.onAzaharProgress(setAzaharProgress);
  $("#btn-new-run").addEventListener("click", () => {
    if (confirm("Start a brand-new run? Current run data is wiped.")) {
      state = TC.createInitialState($("#game-select").value);
      saveRun(); renderAll();
    }
  });

  $("#pick-emu").addEventListener("click", async () => {
    const p = await API.pickFile({ title: "Choose emulator executable" });
    if (p) { $("#emu-path").value = p; config.emuPath = p; await API.saveConfig(config); }
  });
  $("#pick-rom").addEventListener("click", async () => {
    const p = await API.pickFile({
      title: "Choose your game ROM",
      filters: [{ name: "3DS ROMs", extensions: ["3ds", "cci", "app", "cxi"] }],
    });
    if (p) { $("#rom-path").value = p; config.romPath = p; await API.saveConfig(config); }
  });
  $("#emu-path").addEventListener("input", (e) => { config.emuPath = e.target.value.trim(); API.saveConfig(config); });
  $("#rom-path").addEventListener("input", (e) => { config.romPath = e.target.value.trim(); API.saveConfig(config); });

  $$("button[data-link]").forEach((b) =>
    b.addEventListener("click", () => API.openExternal(b.dataset.link)));

  $("#btn-hotkeys").addEventListener("click", async () => {
    const on = await API.setHotkeys(true);
    $("#btn-hotkeys").disabled = true;
    $("#hotkey-status").textContent = "Hotkeys ON: Ctrl+Shift+B befriend · Ctrl+Shift+D death";
    $("#hotkey-status").classList.add("on");
    void on;
  });

  $("#btn-add-party").addEventListener("click", () => openBefriend(true));
  $("#btn-death").addEventListener("click", openDeath);

  $("#add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const res = TC.addYokai(state, {
      name: $("#add-name").value,
      nick: $("#add-nick").value,
      tribe: $("#add-tribe").value,
      level: $("#add-level").value,
      area: $("#add-area").value,
      toParty: $("#add-to-party").value === "party",
    });
    if (res.ok) { flash(`Befriended ${res.yokai.name}!`); broadcastAction({ type: "befriend", payload: { name: res.yokai.name, level: res.yokai.level, tribe: res.yokai.tribe, area: res.yokai.area } }); } else { flash("⚠ " + res.error); }
    closeModals(); saveRun(); renderAll();
  });

  $("#death-party-picks").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-death-id]");
    if (!btn) return;
    btn.style.background = "#fdecea";
    pendingDeathId = Number(btn.dataset.deathId);
  });

  $("#death-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (pendingDeathId == null) { alert("Pick which Yo-kai fainted."); return; }
    const cause = $("#death-cause").value;
    const y = TC.findYokai(state, pendingDeathId);
    TC.faint(state, pendingDeathId, cause);
    flash(`☠ ${y ? y.name : ""} has fallen.`);
    broadcastAction({ type: "death", payload: { name: y ? y.name : "?", cause } });
    closeModals(); saveRun(); renderAll();
  });

  $("#edit-form").addEventListener("submit", (e) => {
    e.preventDefault();
    TC.editYokai(state, Number($("#edit-id").value), {
      name: $("#edit-name").value,
      nick: $("#edit-nick").value,
      tribe: $("#edit-tribe").value,
      level: $("#edit-level").value,
      area: $("#edit-area").value,
    });
    closeModals(); saveRun(); renderAll();
  });

  document.body.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const act = btn.dataset.act;
    const id = Number(btn.dataset.id);
    const idx = Number(btn.dataset.idx);
    if (act === "party") TC.toggleParty(state, id);
    else if (act === "edit") return openEdit(id);
    else if (act === "revive") TC.revive(state, id);
    else if (act === "del-area") { if (confirm("Remove this area?")) TC.removeArea(state, idx); }
    else if (act === "release") {
      const y = TC.findYokai(state, id);
      if (y && confirm(`Release ${y.name}?`)) TC.release(state, id);
    }
    saveRun(); renderAll();
  });

  $("#area-list").addEventListener("change", (e) => {
    if (e.target.matches("[data-area-idx]")) {
      TC.toggleArea(state, Number(e.target.dataset.areaIdx));
      saveRun(); renderAll();
    }
  });
  $("#area-list").addEventListener("input", (e) => {
    if (e.target.matches("[data-area-got-idx]")) {
      TC.setAreaGot(state, Number(e.target.dataset.areaGotIdx), e.target.value);
      saveRun();
    }
  });
  $("#area-form").addEventListener("submit", (e) => {
    e.preventDefault();
    TC.addArea(state, $("#new-area").value);
    $("#new-area").value = "";
    saveRun(); renderAll();
  });

  $("#rules-list").addEventListener("change", (e) => {
    if (e.target.matches("[data-rule-idx]")) {
      state.rules[Number(e.target.dataset.ruleIdx)].on = e.target.checked;
      saveRun();
    }
  });

  $("#btn-randomize").addEventListener("click", () => {
    const seed = $("#seed-input").value.trim() || String(Math.floor(Math.random() * 1e9));
    $("#seed-input").value = seed;
    const randomized = TC.randomizeRuleset(seed, state.game);
    state.rules = randomized.rules;
    $("#custom-rules").innerHTML = randomized.customRules.map((r) => `<li>🎲 ${esc(r)}</li>`).join("");
    $("#randomized-note").textContent =
      `Randomized ruleset from seed "${seed}".` +
      (randomized.bans.length ? ` Banned tribes: ${randomized.bans.map((b) => tribe(b).name).join(", ")}.` : " No banned tribes.");
    saveRun(); renderAll();
  });

  $("#run-name").addEventListener("input", (e) => {
    state.runName = e.target.value; saveRun();
    document.title = state.runName ? `${state.runName} — Yo-kai Locke` : "Yo-kai Locke";
  });
  $("#game-select").addEventListener("change", (e) => {
    TC.setGame(state, e.target.value);
    state.areas = TC.STARTER_AREAS[state.game].map((name) => ({ name, used: false, got: "" }));
    saveRun(); renderAll();
  });

  $("#btn-export").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `yokai-locke-${(state.runName || "run").replace(/\W+/g, "-").toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });
  $("#btn-import").addEventListener("click", () => $("#import-file").click());
  $("#import-file").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed || !Array.isArray(parsed.yokai)) throw new Error("bad file");
        state = parsed; saveRun(); renderAll(); flash("Run imported.");
      } catch (err) { flash("⚠ Not a Yo-kai Locke run file."); }
    };
    reader.readAsText(f);
    e.target.value = "";
  });

  $$(".modal").forEach((m) => {
    m.addEventListener("click", (e) => { if (e.target === m) closeModals(); });
  });
  $$("[data-close]").forEach((b) => b.addEventListener("click", closeModals));

  // Global hotkeys fired from the main process (work even when the
  // emulator window has focus).
  API.onHotkey((name) => {
    if (name === "befriend") openBefriend(true);
    else if (name === "death") openDeath();
  });

  // --- Multiplayer wiring ---
  $("#player-name").value = localStorage.getItem("yokai-locke-player") || "";
  $("#player-name").addEventListener("input", (e) => localStorage.setItem("yokai-locke-player", e.target.value));

  $("#btn-host").addEventListener("click", async () => {
    setMultiStatus("Starting session…");
    const res = await API.syncHost({
      name: playerName(),
      seed: $("#seed-input").value.trim() || state.runName,
      game: state.game,
      runName: state.runName,
      rules: state.rules,
    });
    if (res.ok) {
      myCode = res.code;
      setMultiStatus(`Hosting. Share this code: ${res.code}`);
      showSessionUI(true);
    } else {
      setMultiStatus("⚠ " + res.error);
    }
  });

  $("#btn-join").addEventListener("click", async () => {
    setMultiStatus("Connecting…");
    const res = await API.syncJoin({ code: $("#join-code").value, name: playerName() });
    if (res.ok) {
      setMultiStatus("Connected. Waiting for session data…");
    } else {
      setMultiStatus("⚠ " + res.error);
    }
  });

  $("#btn-leave-sync").addEventListener("click", async () => {
    await API.syncLeave();
    lastSession = null;
    showSessionUI(false);
    setMultiStatus("");
  });

  API.onSyncSession(renderSession);
  API.onSyncStatus((s) => {
    if (s === "connected") setMultiStatus("Connected!");
    else if (String(s).startsWith("error:")) setMultiStatus("⚠ " + s);
    else if (s === "disconnected") setMultiStatus("Disconnected from host.");
    else if (s === "left") setMultiStatus("");
  });
}

async function init() {
  state = loadRun();
  config = await API.loadConfig();
  if (typeof config !== "object" || config === null) config = { emuPath: "", romPath: "" };
  $("#emu-path").value = config.emuPath || "";
  $("#rom-path").value = config.romPath || "";
  const syncNow = await API.syncState();
  if (syncNow && (syncNow.hosting || syncNow.joined)) showSessionUI(true);

  $("#game-select").innerHTML = TC.GAMES.map((g) => `<option value="${g.id}">${g.name}</option>`).join("");
  const tribeOpts = TC.TRIBES.map((t) => `<option value="${t.id}">${t.name}</option>`).join("");
  $("#add-tribe").innerHTML = tribeOpts;
  $("#edit-tribe").innerHTML = tribeOpts;

  wire();
  renderAll();
}

document.addEventListener("DOMContentLoaded", init);
