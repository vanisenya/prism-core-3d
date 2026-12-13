# Verification record

December 13, 2026 · Apple M5 Pro · isolated headless Chromium 151 and WebKit 26.5.

## Distribution

| File | Bytes | SHA-256 |
|---|---:|---|
| `dist/index.html` | 143,652 | `c6a73cae5342ebe31ff53945047c2b989132fef7e1bd8a146f21ebff1101748b` |
| `dist/prism-core-3d.zip` | 54,938 | `a0623b1e3374eec8d0ffaa7d3d7ebbf7b820b45c72c83598ea2ef7b7079e6384` |

Combined size is **198,590 bytes**. The ZIP has exactly one entry, `index.html`, byte-identical to the raw build. A fresh offline install from the lockfile and a second build reproduced both hashes. HTTP downloads on port 8797 matched the files on disk. The game needs only its main document, and also runs from a `file` URL.

## Acceptance tests

- `npm run check` ran strict TypeScript, Oxlint, Prettier, a fresh build and 9,072 deterministic assertions. Coverage includes mesh indices and normals, cell volume, swipe reversal, upgrade costs and level caps, biomes, debris bounds, governor hysteresis and distinct PCM buffers.
- `node tools/qa.mjs --isolate --publish` passed all 24 browser profiles with no script errors, browser warnings or subrequests. [Full results](../qa/results.json) include each sample and package hashes. Tests cover mouse, CDP touch sequences in both directions, touch cancel, keyboard, offline load, sound activation, nonzero audio and mute silence, four purchases, restart, 42 late-game HUD layouts, visibility and ad gates, WebGL recovery, adapter refusal, scaled RGBA8 fallback and WebGPU device loss with progress retained.
- The slowest first-frame observation was **1127.6 ms**. Material and environment baking took **8.3–135.9 ms** across the recorded profiles. WebGL2 timing starts before shader preparation and ends at a nonblocking GPU fence. WebGPU reports pipeline preparation separately and times texture encoding through queue completion. Boot includes both and ends after the first completed render. Ready time also includes local navigation and the browser probe.
- `node tools/boot-input.mjs --isolate` delayed the first GPU completion signal on both renderers. A trusted touch before readiness produced a single hit, 15 shards, 0.5 m of depth and running audio at 48 kHz.
- In a separate 2× DPR governor test, synthetic 24 ms GPU timings reduced the viewport to 50%. At 5 ms it recovered the first 5 percentage points without new texture allocations. Timed profiles use the actual GPU timers.
- `node tools/parity.mjs --isolate --publish` compared identical static scenes with the HUD hidden. [Structural similarity](../qa/parity.json) was 0.9902 on desktop, 0.9905 on portrait and 0.9908 on landscape.
- An 18-second real-time playthrough reached 106.5 m. The recorder sampled 1,014 frames and encoded 1,080 frames at 1920 × 1080, 60 fps. FFprobe confirmed 48 kHz stereo. The encoded track measured −18.6 LUFS integrated and −4.9 dBFS true peak. [Capture sequence](demo.md).

## Active play

The measurement counts renderer submissions during 5.4 seconds of continuous drilling after one second of warm-up. Each submission count matched the corresponding number of animation callbacks. Percentiles describe browser frame intervals. All four trials ended at 42 m and 100% internal scale.

| Renderer | Viewport | FPS | p95 frame interval | Boot | GPU bake |
|---|---|---:|---:|---:|---:|
| WebGL2 | 3840 × 2160 | 120.00 | 10.1 ms | 124.2 ms | 24.8 ms |
| WebGPU | 3840 × 2160 | 111.67 | 13.9 ms | 330.8 ms | 13.4 ms |
| WebGL2 | Chromebook proxy | 119.98 | 9.3 ms | 231.7 ms | 88.3 ms |
| WebGPU | Chromebook proxy | 87.59 | 24.3 ms | 478.7 ms | 22.2 ms |

The Chromebook proxy uses 1280 × 720, Chrome DevTools 4× CPU slowdown, four reported logical cores and a 4 GB memory hint. The Mac GPU and physical memory remain unchanged. The phone trials use browser touch emulation at 390 × 844 and 800 × 450. No physical Chromebook or iPhone was tested.

Early stress runs with an unrelated workload occupying 93–100% of the shared GPU exceeded the timing targets. For example, one desktop WebGL2 boot took 4.67 s under contention. The optional `--isolate` switch waits up to 90 seconds before a profile if macOS reports GPU use at or above 60%. The report includes pre-launch utilization and wait time. This gate never discards measurements once a trial begins. Driver caches, contention, physical hardware and network latency can change results.

## Visual and sound review

- Early bloom washed out the boundary between porcelain and crystal. Darker metal recesses, roughness variation, beveled highlights and an amber rotor made the cutting path easier to follow.
- The first wireframe exposed every rear edge. A biased depth prepass now hides those edges. The phone readout moved above the upgrade rack to leave the depth counter visible.
- A fast alternating swipe could revisit empty blocks. After a short dry interval the pendulum now seeks an intact edge. Shards cool more slowly and payouts drift inward so the cutting path stays readable.
- Repeated impacts initially sounded too similar. The revised mix separates secondary resonances, controls the treble and varies pitch and gain with impact. Touch activation queues only the newest contact to avoid a stack of sounds on release.

[Fracture](../qa/desktop-action.jpg) · [Phone](../qa/mobile-action.jpg) · [Wireframe](../qa/wireframe.jpg) · [4K](../qa/4k.jpg)

## Reproduce the browser tests

After running the build, start the local server with `npm run serve`. In a second terminal, install the matching browsers and run the checks.

```sh
npx playwright-core install chromium webkit
npm run qa
npm run parity
npm run boot-input
```

The scripts launch isolated headless browsers. Set `CHROMIUM` and `WEBKIT` to override the executable paths. The full suite needs WebGPU support. Parity and gameplay capture require FFmpeg. Results go to `.tmp/` by default. Use `-- --publish` with the QA or parity script to refresh the corresponding files in `qa/`.
