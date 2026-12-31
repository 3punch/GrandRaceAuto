# Grand Race Auto (Unity Rebuild)

A complete top-down online multiplayer racing game, rebuilt from scratch in **Unity 2022.3.17f1** using the **Universal Render Pipeline (URP)** and **Netcode for GameObjects 1.9.8**.

This is a ground-up reimplementation of the original browser/Node.js game. Every system — physics, rendering, audio, networking, UI — was rewritten in C# to be faster, better-looking, and more maintainable.

## ✨ Features

- **Top-down arcade racing** with smooth 30 Hz authoritative simulation.
- **Online multiplayer** with rooms, 5-character room codes, and player admission gating.
- **4 themed tracks** — Sunset Desert, Canyon Ridge, Neon City, Midnight Loop.
- **16 cars** — 8 Iranian (Iranian Modern/Classic/Classic GT/Iranian Grand/Tehran GT/Iranian Sport/Iranian Classic II/Iranian GT-R) + 8 global (Italian, German, Japanese, American, Classic, Hyper, Nordic, Speed).
- **Asphalt-style 3-tier nitro** with drift-fill and handbrake drift.
- **Skill chain system** — drift combos up to ×9, PERFECT DRIFT ×1.6 multiplier, chain timer.
- **Local prediction + authoritative server physics** with soft resync (lerp) and hard resync on desync.
- **Lap counting + best laps** and full standings/results.
- **Garage** — player name, color, car, XP and level progression (`levelNeed(l) = 1000 + (l-1) * 750`).
- **Fully code-built UI** — no external UI assets required.
- **Procedurally generated art** — car sprites, track art, minimap, and track thumbnails are all rasterized at runtime.
- **Runtime-synthesized audio** — engine hum, skid, nitro blasts, countdown beeps, all generated with zero audio files.

## 🚀 Getting started

1. Install **Unity 2022.3.17f1** (or any 2022.3 LTS).
2. Open the `Unity/` folder with the Unity Hub.
3. Let Unity restore NuGet packages and import the project.
4. The scene **`Main`** auto-builds its runtime objects on first open (see `Assets/Editor/GRSceneSetup.cs`), including the URP pipeline, bloom, NetworkManager, player prefab, and all manager GameObjects.
5. Press **Play** — the title/profile/home screen appears. Create a profile, then **Quick Match** (solo) or **Host Room** to play online.

## 🎮 Controls

| Action | Keyboard |
|--------|----------|
| Accelerate | W / ↑ |
| Brake / Reverse | S / ↓ |
| Steer Left | A / ← |
| Steer Right | D / → |
| Handbrake / Drift | Shift / B |
| Nitro (tier I→III) | Space / N |
| Pause | Esc |

On-screen touch buttons are also generated for mobile.

## 🏗️ Architecture

### Directory layout
```
Assets/
├── Editor/
│   └── GRSceneSetup.cs       # Auto-builds scene + URP pipeline on project load
├── Scenes/
│   └── Main.unity            # The single game scene
├── Scripts/
│   ├── Core/                 # GameConfig, CarModels, TrackDefs, TrackKit, CarPhysics
│   ├── Util/                 # ColorUtil, TexturePainter, GRRandom
│   ├── Render/               # CarSpriteFactory, WorldPainter, WorldCanvas, TrackBackground,
│   │                          #   CameraController, ParticleManager, GlowFactory, CarVisual, TrackThumbFactory
│   ├── Audio/                # RaceAudio, WavWriter
│   ├── Input/                # InputManager
│   ├── Net/                  # RaceSnapshot, PlayerNetwork, RoomNetwork, GRNetManager
│   ├── Game/                 # CarController, SkillChain, SkillChainHook, RaceController,
│   │                          #   RoomManager, GameManager
│   └── UI/                   # HudManager, MinimapGraphic
└── Settings/                 # URP pipeline assets (created on first open)
```

### Key systems

| System | File | Role |
|--------|------|------|
| Config & data | `Core/GameConfig.cs` | Tick rate, physics constants, boost tiers, palette, max players |
| Cars & tracks | `Core/CarModels.cs`, `Core/TrackDefs.cs` | 16 cars, 4 tracks with full path data |
| Track math | `Core/TrackKit.cs` | Arc-length sampling, PointAt/TangentAt/CurvatureAt, brute-force projection |
| Physics | `Core/CarPhysics.cs` | Deterministic car step, steering, drift, nitro, lap counting |
| World art | `Render/WorldPainter.cs` | Baked track surface, kerbs, lines, grid slots, scenery |
| Sprites | `Render/CarSpriteFactory.cs` | Procedural car sprites cached by model + color |
| Particles | `Render/ParticleManager.cs` | Pooled smoke, sparks, flame, dust, skid marks |
| Audio | `Audio/RaceAudio.cs` | Synthesized engine, skid, SFX — no files needed |
| Networking | `Net/GRNetManager.cs`, `Net/RoomNetwork.cs`, `Net/PlayerNetwork.cs` | Netcode wrapper, room state, per-player input |
| Race loop | `Game/RaceController.cs` | Host authoritative sim, client prediction, rendering, standings |
| Rooms | `Game/RoomManager.cs` | Room lifecycle, codes, admission, track/lap selection |
| UI | `UI/HudManager.cs`, `Game/GameManager.cs` | HUD, menus, profile, lobby, all built from code |

### Networking model

- **Host** runs the fixed-step 30 Hz authoritative simulation and publishes a `RaceSnapshot` each tick.
- **Clients** run local prediction of their own car and interpolate remote cars from the latest snapshot.
- Soft resync: client lerps toward authoritative state at 0.12 per frame.
- Hard resync: if the local car drifts >170 units from the server state, snap to server.
- Input is sent as a per-player bitmask over `PlayerNetwork.inputMask`.

## 🔧 Editor automation

`Assets/Editor/GRSceneSetup.cs` runs on load and on scene open:

- Creates the URP pipeline asset and a global bloom volume profile.
- Builds the runtime GameObjects: NetworkManager, GRNetManager, RoomNetwork, GameManager, RaceController, TrackBackground, CameraController, ParticleManager, HudManager, RaceAudio, InputManager, RoomManager.
- Creates the player NetworkPrefab with `PlayerNetwork`.
- Wires all cross-references between managers.
- Adds GRWorld/GRCars/GREffects/GRUI sorting layers.

Everything is set up the moment you open the project — press Play and it works.

## 📦 Build notes

- **Rendering**: URP with bloom on the camera volume (neon track benefits).
- **Camera**: orthographic top-down, size 46.
- **Audio**: runtime synthesis via `AudioSettings.DecodeAudioFile` — no bundled audio files.
- **Assets**: no external asset packages are required; all art is procedural.

## 🌐 Original project

The original Node.js + Canvas browser game is preserved in the repository root (`shared/`, `server/`, `public/`) for reference. The Unity project is an independent reimplementation.
