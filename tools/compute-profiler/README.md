# Sierra Water compute profiler

Fork of rehan/sierra-water (patch.gg, MIT source, CC BY 4.0 art, notices retained)
for Ramen Time integration research. Run: `node tools/compute-profiler/profile.mjs [--json]`

## Measured 2026-12-18, Node v24.22.1, Linux x64 VM (shared CPU, treat as upper bound)

Hydro solver, one 8 Hz tick `update(1/8)`, 200 calls after warm-up:
- flow 0.4 erosion: 11.81 ms/tick
- flow 1.0 erosion: 12.88 ms/tick
- flow 2.0 erosion: 12.57 ms/tick (flow barely matters, grid size dominates)
- flow 1.0 no erosion: 4.24 ms/tick (sediment/bed transport is ~2/3 of cost)
- sample(): 0.3-0.6 us/call, negligible
- Amortized at 8 Hz: 1.72 ms per 60 fps frame, but as a 12.9 ms spike every
  125 ms on the main thread, which is why the demo forecasts bed exchange in
  a Web Worker (src/bed.worker.js) and interpolates between ticks.

Grid: 44 x 460 = 20,240 cells, 12 Float32 fields (~0.97 MB) plus Float64
sediment stores/loads (~0.97 MB). Flow texture upload: 44x460x4 layers RGBA
Float/HalfFloat = 1.30 MB / 0.65 MB per full repack, band-limited in practice.

## GPU inventory (static, src/stage.js, src/water.js)
Passes: sun shadow (PCFSoft, dirty-only), refraction terrain RT (full res +
margin, HalfFloat + depth), reflection mirror RT (0.38 low / 0.55 scale,
period-gated on low), vessel reflection RT (0.329 scale, not on low),
main scene to lens RT, lens/temporal final pass.
Tiers: low 0.68 Mpx budget, shadow 1024, water mesh 58 columns, no MSAA;
default adaptive 2.07 Mpx, shadow 2048, 144 columns; high 3.20 Mpx,
shadow 4096, MSAA 2 on refraction. Adaptive scale steps down to 0.58 under
sustained frame pressure (EMA > 17.23 ms).
Source: 134 JS files, 36,276 lines, ~252k chars of GLSL, terrain 3.8 MB.

## Ramen Time / Pixel reading
CPU solver ports to C++ directly (typed arrays, no canvas); expect an order
of magnitude from native + dropping erosion to a slower clock or off.
GPU side is the real cost: 4-6 scene renders per frame at up to 2-3 Mpx in
HalfFloat. On Pixel that is a thermal problem at 60 fps; the low tier
(0.68 Mpx, mirror 0.38 period-gated, no vessel pass, 58-column mesh) is the
starting point, and Ramen Time only needs one lake/canal surface, not the
full valley, forest, boats and drain sequence.
