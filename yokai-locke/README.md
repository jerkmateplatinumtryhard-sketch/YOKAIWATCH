# Yo-kai Locke 🕰️☠

A desktop nuzlocke companion for the **Yo-kai Watch** games, inspired by
[souldew](https://github.com/souldewapp/souldew): pick your game, launch it in
your emulator, randomize your challenge, and track every befriend and death
**without alt-tabbing** — global hotkeys work even while the emulator is in
fullscreen and focused.

Not affiliated with LEVEL-5 or Nintendo. **No ROMs, no decryption keys, and no
emulator binaries are bundled.** You supply your own legally dumped game and
your own emulator install.

## What it does

- **Built-in Azahar installer** — one button: the app downloads the latest
  official Azahar release for your platform (Windows zip / Linux AppImage /
  macOS dmg) from Azahar's GitHub, installs it into the app's data folder, and
  wires it up automatically. Or point it at an emulator you already have.
- **Launch** — pick your decrypted `.3ds` ROM and launch. Paths are remembered
  between sessions.
- **Randomize** — two layers:
  - **ROM randomization**: integrates with the community-made
    [YKWrandomizer](https://github.com/Tiniifan/YKWrandomizer) (randomizes
    Yo-kai tribes, stats, movesets, evolutions). Run it on a copy of your ROM,
    then load the randomized ROM here like any other.
  - **Ruleset randomizer**: enter a seed and the app generates a deterministic
    randomized nuzlocke ruleset (banned tribes, lead rotation, encounter
    variants, extra challenge rules). Same seed → same run, shareable.
- **Track** — while you play:
  - `Ctrl+Shift+B` → "Befriend" overlay (name, tribe, level, area)
  - `Ctrl+Shift+D` → "Who fainted?" overlay → pick the Yo-kai, pick the cause,
    they're moved to the Graveyard
  - Party (6 slots) + reserve box, per-area encounter tracker ("one befriend
    per area, ever"), full timestamped run log, Export/Import runs as JSON.

### Why hotkeys instead of auto-detection?

Souldew auto-detects deaths by reading Pokémon game memory, using memory maps
that took its developers years to build. No public memory maps exist for
Yo-kai Watch, so the honest substitute is one-keystroke tracking: when a
Yo-kai drops, hit `Ctrl+Shift+D` and pick them mid-battle. It takes ~2 seconds
and never breaks your run flow.

## Multiplayer (SoulLink)

The **Multiplayer** tab hosts or joins a live synced run:

1. The host clicks **Host Session** and shares the code (`192.168.x.x:54321`).
2. Friends enter the code and **Join** — same network, or port-forward the
   host's port for internet play.
3. Everyone loads the same seed / randomized ROM. Every befriend and death
   syncs to everyone instantly: the **Linked Encounters** board shows each
   player's catch per area, double-befriends in one area get flagged as link
   violations, and the **Shared Graveyard** remembers everyone's dead.

## Setup

Requires [Node.js](https://nodejs.org) 18+.

```bash
npm install
npm start
```

1. In the **Play** tab, click **⬇ Install Azahar for me** (or browse to an
   emulator executable you already have).
2. Browse to your ROM. ROMs must be **decrypted** dumps of a game you own
   (Azahar refuses encrypted files by design).
3. Optional: run YKWrandomizer on a *copy* of your ROM first for a randomized
   game.
4. Click **Enable Hotkeys**, then **▶ Launch Game**.
5. Hit `Ctrl+Shift+B` when you befriend someone, `Ctrl+Shift+D` when one faints.

## Tests

```bash
npm test
```

32 unit checks on the pure run-state logic (party limits, death/revive/release,
area tracking, seed-deterministic ruleset generation), plus a DOM smoke test
covering the UI wiring, hotkey flows, and emulator launch bridge.

## Project layout

```
main.js                  Electron main process: window, config, hotkeys, emulator spawn, sync IPC
preload.js               Secure IPC bridge (contextIsolation on)
sync.js                  Multiplayer sync engine: TCP JSON-lines host/client, event log
azahar.js                Azahar auto-installer: release lookup, download, per-OS install
renderer/tracker-core.js Pure nuzlocke state + SoulLink board logic (no DOM — unit-testable)
renderer/app.js          UI wiring
renderer/index.html      UI shell
tests/                   Node unit tests (core logic + live loopback multiplayer integration)
```


## Prebuilt Windows exe (no install)

The `YokaiLocke-win32-x64/` folder on the `windows-exe` branch is a ready-to-run
Windows build. Download that branch as a ZIP (green Code button), extract, open
the folder, double-click `JOIN-TO-MAKE-EXE.bat` once (GitHub limits single files
to 100 MB, so the exe ships in two auto-rejoining parts), then double-click
`YokaiLocke.exe`. If SmartScreen appears: More info -> Run anyway.
