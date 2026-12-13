# How the game fits in one document

## Boot

1. **Platform** — `main.ts` installs input before the first asynchronous yield. `host_adapter.ts` handles pointer capture, keyboard commands, sound preferences and lifecycle transitions. The game only reads and writes its own mute and best-depth keys. Blocked local storage is harmless.
2. **Surfaces** — `pbr_bake.ts` and `webgpu_bake.ts` generate six layers at 512² on tiers 0–1 and 1024² on tiers 2–3. Periodic noise, warped Worley cells and brushed grooves feed a Sobel filter. Two mipmapped texture arrays hold sRGB albedo with cavity and packed tangent-space normals with roughness and metalness.
3. **Studio lighting** — Six 128² HDR faces contain analytic softboxes, colored edge lights and a floor gradient. GGX prefiltering builds the sharp level and five roughness levels. A nine-coefficient diffuse spherical harmonic projection and a 256² split-sum BRDF table complete the lighting cache. A GPU fence or queue completion signal records when the work is done.
4. **Geometry** — `geo_bake.ts` turns annular panels, revolved profiles and transported spline frames into indexed meshes. Surface Nets at 16³, 32³ and 64³ sample a constructive solid geometry motor and project the resulting vertices onto its field. Low tiers omit the largest grid. Fifteen seeded Voronoi cells are clipped against their neighbors and a curved block envelope. A break reuses the cell meshes and adds physical state for each fragment.
5. **Audio** — `synth.ts` warms deterministic PCM clips in short steps. An early tap only needs its own clip. A gesture creates the 48 kHz Web Audio graph. If a platform first grants activation on release, the most recent impact plays then.

## One frame

- `game.ts` integrates a torsional and radial spring at 120 Hz. Angle selects an annular prism in constant time. Point-to-prism distance controls contact. Angular speed, mass, recovery and overdrive affect damage. Shards tumble, rebound off intact surfaces and spiral down into the melt. Particle counts and the maximum catch-up step are bounded.
- `scene.ts` chooses mesh detail from projected size. A 32-byte vertex stores position, packed SNORM16 normal/cavity and tangent plus UNORM16 UVs. A 64-byte instance holds a 3 × 4 affine transform, color, material, flags and animation parameters. Neither renderer traces a distance field per pixel.
- `rhi.ts` uses WebGL2. `webgpu.ts` uses native WGSL, asynchronous pipeline creation and a single packed instance upload. Both consume the same world and draw indexed instances. Secure hosted desktops automatically request WebGPU. Direct files, mobile and low-memory profiles start in WebGL2. Explicit `?gl` and `?gpu` URLs allow backend comparisons. Adapter failure or device loss switches to WebGL2 while preserving the run. WebGL context restoration rebuilds the resources.
- A PCF shadow map feeds the forward GGX pass with Fresnel reflections, approximate internal refraction and emissive cracks. Supported Apple paths use 4× MSAA. The color and bloom targets use packed 11/11/10-bit floating point where available. RGBA16F is the HDR alternative. WebGL2 without float attachments uses scaled RGBA8.
- Half-resolution depth-aware ambient occlusion runs on tiers 1–3. Five Dual-Kawase levels accumulate glow before ACES filmic mapping and dither. The upscaler uses 12 directionally weighted samples with contrast-adaptive sharpening. The DOM and custom SVG glyphs remain at display resolution.
- `graphics.ts` selects a tier from the device, viewport and memory hint. The canvas is capped at 8,294,400 pixels with a mobile DPR limit of 2. A 30-frame exponentially smoothed governor uses GPU time when available and frame pacing otherwise. Two slow windows over 15.2 ms lower the scale by 0.08 down to 0.50. Three seconds below 11.5 ms recover 0.05. Viewport changes reuse fixed targets. A display resize or rotation can reallocate them.
- The mixer caps at 24 voices. Damped resonators, Karplus–Strong excitation and granular secondary impacts supply fracture sounds. Velocity changes pitch, gain and upper harmonics. A step sequencer drives PolyBLEP bass, FM arpeggios and percussion. Combo and speed open the filter. A four-delay Hadamard feedback network generates a stereo impulse response, followed by a soft limiter.

## Integration

The DEV HUD reports live triangles in normal rendering. In wireframe, the visible line count takes priority and the extended view retains the triangle count for the shadow, depth and post-processing passes.

`window.prism.inspect()` returns a snapshot with counters, material bake and boot timing, frame number, backend, upgrades, audio state and run progress. `window.prism.host(muted, adPlaying)` applies a host mute and freezes play during an interstitial. The game includes no ad, analytics or remote SDK.

The build embeds the actual UTF-8 document byte count in a fixed-width field. The ZIP uses a fixed timestamp and contains only `index.html`. The build checks the stricter combined 350,000-byte ceiling.
