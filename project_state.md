# PRISM CORE 3D

## Architecture

Independent TypeScript project. One HTML document carries the game, shaders, SVG HUD and synthesizer. The deterministic ZIP contains that same document. Secure hosted desktops try native WebGPU with WebGL2 fallback. Mobile, low-memory and offline profiles default to WebGL2. Both consume a shared fixed-step simulation and instanced geometry. See [architecture](docs/architecture.md).

## Sprint

December 13, 2026. Publish the MIT-licensed source and a [playable GitHub Pages demo](https://vanisenya.github.io/prism-core-3d/). The release budget is 350,000 bytes for HTML and ZIP together.

## Done

- Built five material classes plus graphite machinery. The gyroscope, blade stack, strata, crystals and 3D fractures are generated at boot.
- Added touch, mouse and keyboard controls, combo payouts, four eight-level upgrades, five repeating 50 m biomes, pause, local best depth and mute.
- Added Web Audio impact and music synthesis, resolution scaling, graphics recovery and an instrumented DEV HUD with hidden-line mode.
- Added deterministic simulation and packaging checks, isolated browser tests, cross-renderer comparisons and a headless gameplay capture tool.

## Backlog

- Compare thermals, touch ergonomics and sound on a physical iPhone and a low-memory Chromebook before making device-specific performance claims.
- For a later portal release, test the hosting SDK against `window.prism.host`. This build has no portal SDK or external services.

## Gotchas

- The local server binds to 127.0.0.1 on port 8797. Browser checks use that address.
- Mobile WebGL surfaces cap DPR at 2 while the vector HUD remains at display resolution. The 4K target is for high-tier displays. Use `?gl` and `?gpu` for backend comparisons.
- Browser graphics caches and competing GPU workloads affect timings. See [verification](docs/verification.md) for the measurement scope.
- GitHub Pages serves a copy of `dist/index.html` from the root of `gh-pages`. Refresh that copy after changing the build. Screenshots and test data stay on `main`.
