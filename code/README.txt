CyberSkate
==========

1. Engine
   C++20 source: player, tricks, combos, graffiti, missions, AI,
   animation, physics, save, and the demo scene.

   Build (CMake, preferred):
     cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
     cmake --build build -j
     ctest --test-dir build --output-on-failure
     Output: build/cyberskate        (run from any directory)
   Build (make):  make            Output: build/cyberskate
                  make check      runs the built-in self-check
   Backends: X11 window when libX11 is present (Linux), Win32/GDI on
   Windows (Visual Studio: open the folder as a CMake project), and a
   headless backend otherwise or with -DCYBERSKATE_HEADLESS=ON / make HEADLESS=1.
   Needs g++ 13+ or clang 16+ and CMake 3.20+; libx11-dev for a window.
   Self-check: build/cyberskate --check  (exit 0 = all 15 checks pass)
   Assets: "Assets/..." paths resolve to ../models, ../assets and
   ../rigging-motion (override with CYBERSKATE_ASSET_ROOT=/path/to/studio).

2. WebDemo
   Playable night-market lot (Three.js + React + Vite).
     cd WebDemo && npm install && npm run dev     (http://localhost:5173)
     npm run build | npm run typecheck | npm run verify
   game/sim.ts                physics, tricks, combos
   game/rider.ts              body clips and animation blending
   game/boot.ts               loop, camera, input
   game/audio.ts              SFX (studio samples, synth fallback)
   game/assets.ts             manifests, GLB/texture/audio loaders, rider GLB binding
   components/cyber-skate.tsx
   routes/index.tsx
   Character models: models/characters/<id>.glb (studio folder)

See BUILD.md and ../docs/TECH_INTERFACE_SPECS.md for details.
