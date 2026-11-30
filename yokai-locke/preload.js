"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("LockeAPI", {
  loadConfig: () => ipcRenderer.invoke("config:load"),
  saveConfig: (cfg) => ipcRenderer.invoke("config:save", cfg),
  pickFile: (options) => ipcRenderer.invoke("dialog:pickFile", options),
  launchEmulator: (opts) => ipcRenderer.invoke("emu:launch", opts),
  openExternal: (url) => ipcRenderer.invoke("app:openExternal", url),
  setHotkeys: (enabled) => ipcRenderer.invoke("hotkeys:set", enabled),

  installAzahar: () => ipcRenderer.invoke("azahar:install"),
  onAzaharProgress: (cb) => ipcRenderer.on("azahar:progress", (_e, p) => cb(p)),

  syncHost: (opts) => ipcRenderer.invoke("sync:host", opts),
  syncJoin: (opts) => ipcRenderer.invoke("sync:join", opts),
  syncSend: (action) => ipcRenderer.invoke("sync:send", action),
  syncLeave: () => ipcRenderer.invoke("sync:leave"),
  syncState: () => ipcRenderer.invoke("sync:state"),
  onSyncSession: (cb) => ipcRenderer.on("sync:session", (_e, session) => cb(session)),
  onSyncStatus: (cb) => ipcRenderer.on("sync:status", (_e, status) => cb(status)),
});
