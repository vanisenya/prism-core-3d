# PRISM CORE 3D

[**Play in your browser**](https://vanisenya.github.io/prism-core-3d/) · [Download the 54.94 KB ZIP](https://raw.githubusercontent.com/vanisenya/prism-core-3d/main/dist/prism-core-3d.zip) · [4K screenshot](qa/4k.jpg) · [Mobile](qa/mobile-action.jpg)

Swing a gyroscope through rings of porcelain, crystal and titanium. Hit a gold core to start a chain reaction, then spend the shards on upgrades as you descend.

[![A spinning drill breaks through the crystal ring](qa/desktop-action.jpg)](https://vanisenya.github.io/prism-core-3d/)

## Inside one HTML file

- **54.94 KB ZIP** (54,938 bytes). The game loads 0 PNGs, 0 MP3s and 0 external assets. Unzip and open `index.html` to play offline.
- **Bake-on-Boot** generates meshes and fracture cells. WebGL2 or WebGPU bakes procedural PBR textures, normals and environment lighting on the GPU.
- **Modal synthesis** gives each material its own impact sound. Web Audio also generates the music.
- **Native 4K at 111–120 FPS** in [recorded Apple M5 Pro tests](docs/verification.md#active-play). At 3840 × 2160 and 100% render scale, headless Chromium measured 111.67 FPS on WebGPU and 120.00 FPS on WebGL2. Performance varies by device.

## Play and inspect

Hold to drill and drag to steer. On a keyboard, hold Space and steer with A/D or the arrow keys. Use 1–4 to upgrade, M to mute and P to pause.

Open **DEV HUD** and toggle **Wireframe** to see the geometry behind the reflections. Compare [WebGL2](https://vanisenya.github.io/prism-core-3d/?gl) and [WebGPU](https://vanisenya.github.io/prism-core-3d/?gpu) on the same device. WebGL2 is the fallback.

[![Wireframe view with live geometry counters](qa/wireframe.jpg)](qa/wireframe.jpg)

## Build and test

Use Node.js 22+, npm and Python 3.

```sh
npm ci
npm run check
npm run serve
```

Open [the local game](http://127.0.0.1:8797/). The check runs TypeScript, Oxlint, Prettier, the build and deterministic tests. Both playable files land in `dist/`.

[Architecture](docs/architecture.md) · [Benchmarks and browser tests](docs/verification.md) · [Capture guide](docs/demo.md) · [MIT license](LICENSE)
