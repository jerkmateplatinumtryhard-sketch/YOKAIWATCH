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

- **Launch** — point it at [Azahar](https://azahar-emu.org/download/) (the
  maintained continuation of Citra; plain Citra/Lime3DS also work) and your
  decrypted `.3ds` ROM. Paths are remembered between sessions.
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

## Setup

Requires [Node.js](https://nodejs.org) 18+.

```bash
npm install
npm start
```

1. Install [Azahar](https://azahar-emu.org/download/) if you don't have a 3DS
   emulator yet.
2. In the **Play** tab, browse to your emulator executable and your ROM.
   ROMs must be **decrypted** dumps of a game you own (Azahar refuses
   encrypted files by design).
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
main.js                  Electron main process: window, config, hotkeys, emulator spawn
preload.js               Secure IPC bridge (contextIsolation on)
renderer/tracker-core.js Pure nuzlocke state logic (no DOM — unit-testable)
renderer/app.js          UI wiring
renderer/index.html      UI shell
tests/                   Node unit tests
```
