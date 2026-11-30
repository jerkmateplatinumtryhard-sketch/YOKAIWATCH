"use strict";

const { app, BrowserWindow, ipcMain, dialog, globalShortcut, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");

let mainWindow = null;
let hotkeysActive = false;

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
    height: 820,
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

app.whenReady().then(createWindow);
app.on("will-quit", () => setHotkeys(false));
app.on("window-all-closed", () => app.quit());
