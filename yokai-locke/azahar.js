"use strict";

// Azahar auto-installer: downloads the right official release asset for the
// current platform from the Azahar GitHub releases and installs it into the
// app's userData directory. No emulator binaries are committed to this repo.

const https = require("https");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const RELEASES_API = "https://api.github.com/repos/azahar-emu/azahar/releases/latest";

function getJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { "User-Agent": "yokai-locke", "Accept": "application/vnd.github+json" } }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error("HTTP " + res.statusCode + " from " + url));
      }
      let data = "";
      res.on("data", (c) => { data += c; });
      res.on("end", () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    }).on("error", reject);
  });
}

function platform() {
  return process.platform; // 'win32' | 'darwin' | 'linux'
}

function arch() {
  return process.arch; // 'x64' | 'arm64' | ...
}

// Pure asset picker — unit tested.
function pickAsset(assets, plat, archStr) {
  if (!Array.isArray(assets)) return null;
  const names = assets.map((a) => a.name);
  let idx = -1;

  if (plat === "win32") {
    idx = names.findIndex((n) => /win/i.test(n) && /\.zip$/i.test(n)
      && !/installer|debug|symbols/i.test(n));
  } else if (plat === "linux") {
    idx = names.findIndex((n) => /AppImage$/i.test(n) && !/wayland/i.test(n));
    if (idx === -1) idx = names.findIndex((n) => /AppImage$/i.test(n));
  } else if (plat === "darwin") {
    const dmgIdx = names
      .map((n, i) => ({ n, i }))
      .filter(({ n }) => /\.dmg$/i.test(n));
    if (archStr === "arm64") {
      idx = firstMatch(dmgIdx, /arm64|aarch64|apple/i) ?? firstMatch(dmgIdx, /universal/i) ?? (dmgIdx[0] || {}).i;
    } else {
      idx = firstMatch(dmgIdx, /universal/i) ?? firstMatch(dmgIdx, /intel|x64/i) ?? (dmgIdx[0] || {}).i;
    }
  }
  if (idx === -1 || idx === undefined || idx === null) return null;
  return assets[idx] || null;
}

function firstMatch(list, re) {
  const found = list.find(({ n }) => re.test(n));
  return found ? found.i : undefined;
}

function downloadFile(url, dest, onProgress) {
  return new Promise((resolve, reject) => {
    const get = (u, redirects) => {
      if (redirects > 5) return reject(new Error("Too many redirects"));
      https.get(u, { headers: { "User-Agent": "yokai-locke" } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return get(res.headers.location, redirects + 1);
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error("HTTP " + res.statusCode + " downloading asset"));
        }
        const total = Number(res.headers["content-length"]) || 0;
        let done = 0;
        const out = fs.createWriteStream(dest);
        res.on("data", (c) => {
          done += c.length;
          if (onProgress && total) onProgress(done / total);
        });
        res.pipe(out);
        out.on("finish", () => out.close(() => resolve(dest)));
        out.on("error", reject);
      }).on("error", reject);
    };
    get(url, 0);
  });
}

function findExecutable(dir, depth = 0) {
  if (depth > 4) return null;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return null;
  }
  const exeNames = process.platform === "win32"
    ? [/^azahar\.exe$/i, /^azahar[^/]*\.exe$/i]
    : [/^azahar(\.AppImage)?$/i];
  for (const e of entries) {
    if (e.isDirectory()) {
      if (e.name === "Azahar.app") {
        const bin = path.join(dir, e.name, "Contents", "MacOS", "Azahar");
        if (fs.existsSync(bin)) return bin;
      }
      const found = findExecutable(path.join(dir, e.name), depth + 1);
      if (found) return found;
    } else if (exeNames.some((re) => re.test(e.name))) {
      return path.join(dir, e.name);
    }
  }
  return null;
}

async function installAzahar({ installDir, onProgress, onStage }) {
  fs.mkdirSync(installDir, { recursive: true });

  onStage && onStage("Checking the latest Azahar release…");
  const release = await getJson(RELEASES_API);
  const asset = pickAsset(release.assets || [], platform(), arch());
  if (!asset) throw new Error("No Azahar release asset matches your platform");

  const dest = path.join(installDir, asset.name);
  onStage && onStage(`Downloading ${asset.name}…`);
  await downloadFile(asset.browser_download_url, dest, (frac) => {
    onProgress && onProgress(frac);
  });
  onProgress && onProgress(1);

  onStage && onStage("Installing…");
  let emuPath = null;

  if (platform() === "win32") {
    spawnSync("tar", ["-xf", dest, "-C", installDir], { stdio: "ignore" });
    emuPath = findExecutable(installDir);
  } else if (platform() === "linux") {
    if (path.resolve(dest) !== path.join(installDir, "azahar.AppImage")) {
      fs.copyFileSync(dest, path.join(installDir, "azahar.AppImage"));
    }
    fs.chmodSync(path.join(installDir, "azahar.AppImage"), 0o755);
    emuPath = path.join(installDir, "azahar.AppImage");
  } else if (platform() === "darwin") {
    const mount = spawnSync("hdiutil", ["attach", dest, "-nobrowse", "-readonly"], { encoding: "utf8" });
    const volMatch = mount.stdout && mount.stdout.match(/(\/Volumes\/[^\n]+)/);
    if (volMatch) {
      const vol = volMatch[1].trim();
      const app = findExecutable(vol);
      if (app) {
        const target = path.join(installDir, "Azahar.app");
        fs.mkdirSync(installDir, { recursive: true });
        fs.rmSync(target, { recursive: true, force: true });
        spawnSync("cp", ["-R", path.dirname(path.dirname(app)), target]);
        emuPath = path.join(target, "Contents", "MacOS", "Azahar");
      }
      spawnSync("hdiutil", ["detach", vol, "-quiet"]);
    }
    if (!emuPath) {
      spawnSync("open", [dest]);
      throw new Error("Downloaded Azahar.dmg — open it and drag Azahar to Applications, then point the app at Azahar.app");
    }
  }

  if (!emuPath) throw new Error("Installed but could not locate the Azahar executable");
  try { fs.rmSync(dest, { force: true }); } catch (e) {}
  return { emuPath, version: release.tag_name };
}

module.exports = { pickAsset, downloadFile, findExecutable, installAzahar, getJson };
