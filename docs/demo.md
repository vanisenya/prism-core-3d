# 18-second demo guide

Use `npm run capture -- --isolate --gl --publish` with the game server running. The recorder launches an isolated 1920 × 1080 Chromium page using WebGL2 and records the real Web Audio output. It uses mouse and keyboard input. The script never sets the depth or grants currency.

| Time | Action | What to watch |
| --- | --- | --- |
| 0–2 s | Press, swing right and buy Spin Speed. | The first impact starts the music. Individual facets separate and tumble into the hot center. |
| 2–7 s | Keep drilling and buy the other three upgrades. | The multiplier increases, laser hits flash ahead of the drill and violet arcs pull shards inward. |
| 7–11 s | Reverse the swing as the palette changes. | The heavy rotor leans into the turn. Look for the first 50 m transition. |
| 11–15 s | Show DEV HUD and briefly switch to wireframe. | The counters reflect the live game. The facets and concentric layers are indexed geometry. |
| 15–18 s | Return to lit rendering and reverse again. | The next biome appears as the score continues climbing. |

Capture timing is based on browser frame timestamps. FFmpeg encodes a 60 fps delivery stream with the live stereo mix. This clip is demonstration footage. The separate benchmark measures rendered frames without recording overhead.
