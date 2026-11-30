"use strict";

const { app, BrowserWindow, ipcMain, dialog, globalShortcut, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawn } = require("child_process");
const sync = require("./sync");
const azahar = require("./azahar");

let mainWindow = null;
let hotkeysActive = false;
let syncHost = null;
let syncClient = null;

const HOTKEYS = {
  "CommandOrControl+Shift+B": "befriend",
  "CommandOrControl+Shift+D": "death",
};

function configPath() {
  return path.join(app.getPath("userData"), "config.json");
}

function loadConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath(), "utf8"));
  } catch (e) {
    return {};
  }
}

function saveConfig(config) {
  try {
    fs.mkdirSync(path.dirname(configPath()), { recursive: true });
    fs.writeFileSync(configPath(), JSON.stringify(config, null, 2));
    return true;
  } catch (e) {
    return false;
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 860,
    minWidth: 900,
    minHeight: 640,
    backgroundColor: "#faf4ec",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, "renderer", "index.html"));
  mainWindow.on("closed", () => { mainWindow = null; });
}

function setHotkeys(enabled) {
  if (enabled === hotkeysActive) return;
  if (enabled) {
    for (const [accel, name] of Object.entries(HOTKEYS)) {
      globalShortcut.register(accel, () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send("hotkey", name);
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
        }
      });
    }
  } else {
    for (const accel of Object.keys(HOTKEYS)) globalShortcut.unregister(accel);
  }
  hotkeysActive = enabled;
}

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function onSessionUpdate(session) {
  sendToRenderer("sync:session", session);
}

function localIPv4() {
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const iface of list || []) {
      if (iface.family === "IPv4" && !iface.internal) return iface.address;
    }
  }
  return "127.0.0.1";
}

function leaveSync() {
  if (syncHost) { syncHost.close(); syncHost = null; }
  if (syncClient) { syncClient.close(); syncClient = null; }
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

ipcMain.handle("config:load", () => loadConfig());
ipcMain.handle("config:save", (_e, config) => saveConfig(config));

ipcMain.handle("dialog:pickFile", async (_e, options) => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ["openFile"],
    ...options,
  });
  return res.canceled ? null : res.filePaths[0];
});

ipcMain.handle("emu:launch", async (_e, { emuPath, romPath, args }) => {
  if (!emuPath || !fs.existsSync(emuPath)) {
    return { ok: false, error: "Emulator executable not found: " + emuPath };
  }
  if (!romPath || !fs.existsSync(romPath)) {
    return { ok: false, error: "ROM file not found: " + romPath };
  }
  try {
    const child = spawn(emuPath, [romPath, ...(args || [])], {
      detached: true,
      stdio: "ignore",
    });
    child.unref();
    return { ok: true, pid: child.pid };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle("app:openExternal", (_e, url) => {
  if (typeof url === "string" && /^https?:\/\//i.test(url)) shell.openExternal(url);
});

ipcMain.handle("hotkeys:set", (_e, enabled) => {
  setHotkeys(!!enabled);
  return hotkeysActive;
});

// --- Azahar auto-install ---

ipcMain.handle("azahar:install", async () => {
  const installDir = path.join(app.getPath("userData"), "azahar");
  try {
    const res = await azahar.installAzahar({
      installDir,
      onProgress: (frac) => sendToRenderer("azahar:progress", { frac }),
      onStage: (stage) => sendToRenderer("azahar:progress", { stage }),
    });
    const config = loadConfig();
    config.emuPath = res.emuPath;
    saveConfig(config);
    sendToRenderer("azahar:progress", { done: true, emuPath: res.emuPath, version: res.version });
    return { ok: true, emuPath: res.emuPath, version: res.version };
  } catch (err) {
    sendToRenderer("azahar:progress", { error: String(err.message || err) });
    return { ok: false, error: String(err.message || err) };
  }
});

// --- Multiplayer sync ---

ipcMain.handle("sync:host", (_e, { name, seed, game, runName, rules }) => {
  leaveSync();
  try {
    syncHost = sync.startHost({
      port: 0, // ephemeral; real code reports the chosen port
      name,
      seed,
      game,
      runName,
      rules,
      onChange: onSessionUpdate,
    });
    syncHost.setPlayerName(name);
    const addr = syncHost.address();
    return { ok: true, port: addr.port, ip: localIPv4(), code: `${localIPv4()}:${addr.port}` };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle("sync:join", (_e, { code, name }) => {
  leaveSync();
  const m = String(code || "").trim().match(/^([\w.\-]+):(\d{1,5})$/);
  if (!m) return { ok: false, error: "Code must look like 192.168.1.10:54321" };
  try {
    syncClient = sync.startClient({
      host: m[1],
      port: Number(m[2]),
      name,
      onSession: onSessionUpdate,
      onStatus: (s) => sendToRenderer("sync:status", s),
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle("sync:send", (_e, action) => {
  if (syncHost) { syncHost.applyLocal(action); return { ok: true }; }
  if (syncClient) { syncClient.send(action); return { ok: true }; }
  return { ok: false, error: "Not in a session" };
});

ipcMain.handle("sync:leave", () => {
  leaveSync();
  sendToRenderer("sync:status", "left");
  return { ok: true };
});

ipcMain.handle("sync:state", () => {
  return { hosting: !!syncHost, joined: !!syncClient };
});

app.whenReady().then(createWindow);
app.on("will-quit", () => {
  setHotkeys(false);
  leaveSync();
});
app.on("window-all-closed", () => app.quit());
