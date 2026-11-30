"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("LockeAPI", {
  loadConfig: () => ipcRenderer.invoke("config:load"),
  saveConfig: (cfg) => ipcRenderer.invoke("config:save", cfg),
  pickFile: (options) => ipcRenderer.invoke("dialog:pickFile", options),
  launchEmulator: (opts) => ipcRenderer.invoke("emu:launch", opts),
  openExternal: (url) => ipcRenderer.invoke("app:openExternal", url),
  setHotkeys: (enabled) => ipcRenderer.invoke("hotkeys:set", enabled),
  onHotkey: (cb) => ipcRenderer.on("hotkey", (_e, name) => cb(name)),
});
