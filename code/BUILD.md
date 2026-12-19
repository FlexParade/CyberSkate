# CyberSkate — Build & Verify (Technical Director)

## C++20 (Engine + Game + src)
| Step | Command |
|---|---|
| Configure | `cmake -S . -B build -DCMAKE_BUILD_TYPE=Release` (add `-DCYBERSKATE_HEADLESS=ON` for CI/no display) |
| Build | `cmake --build build -j` → `build/cyberskate` |
| Test | `ctest --test-dir build --output-on-failure` (`engine_smoke`, `game_selfcheck` in headless, `scenario_*` when present) |
| Self-check | `build/cyberskate --check` → 15-item checklist, exit 0 = pass |
| Make | `make` / `make HEADLESS=1` / `make check` → `build/cyberskate` |

CMake options: `CYBERSKATE_HEADLESS=AUTO|ON|OFF` (AUTO picks X11 if found, else headless),
`CYBERSKATE_WARNINGS_AS_ERRORS`, `CYBERSKATE_BUILD_TESTS`, `CYBERSKATE_ASSET_ROOT` (studio root; default `..`).
Targets: `cyberskate_core` (static lib, alias `CyberSkate::core`), `CyberSkate` (exe `cyberskate`),
`cyberskate_engine_smoke`, `cyberskate_scenario_runner` (auto when `tests/gameplay/scenario_runner.cpp` exists).
All `Engine/**/*.cpp`, `Game/**/*.cpp`, `src/*.cpp` are globbed (CONFIGURE_DEPENDS) — new files need no CMake edit.
`Engine/Render/Renderer.cpp` (legacy duplicate `Renderer`) is excluded in both CMake and Makefile.

Runtime env: `CYBERSKATE_ASSET_ROOT` (asset lookup root), `CYBERSKATE_HEADLESS_FRAMES` (headless interactive run length, default 600).

## WebDemo
```
cd WebDemo
npm install
npm run dev        # http://localhost:5173 (serves /assets /models /rigging-motion from the studio folders)
npm run typecheck  # tsc strict
npm run verify     # typecheck + import resolution + studio folder/manifest check
npm run build      # dist/ (copies studio folders + studio-index.json)
```
Override the studio root with `CYBERSKATE_STUDIO_ROOT=/path`.

## Regenerating from the PDF source
`python3 tools/unpack_source.py` — never overwrites existing files (use `--only <path>` or `--force` deliberately).
