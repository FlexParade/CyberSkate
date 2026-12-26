# CyberSkate Meshy Auto-Rigging Pipeline

This pipeline rigs new Meshy characters to the **4a8c29d** skeleton used by Godot 4 and Unity. See [GODOT_SKELETON_CONTRACT.md](GODOT_SKELETON_CONTRACT.md).

## Rig Kira

```bash
cd /workspace/CyberSkate/rigging-motion && npm run rig:meshy -- --character kira
```

The command prefers `meshy/processed/<id>.glb`, the full-quality game mesh delivered by the character modeler. If the raw `meshy/outputs/<id>.glb` is newer, it uses the raw file instead. `meshy/inputs/<id>.glb` is the final fallback. Prefer the processed 12k mesh for speed; raw Meshy files can contain well over a million triangles. The rigger itself does not decimate geometry.

Default outputs are identical copies:

- `/workspace/CyberSkate/models/meshy/<id>.glb`
- `/workspace/CyberSkate/godot/assets/models/characters/<id>.glb`
- `/workspace/CyberSkate/unity/Assets/StreamingAssets/characters/<id>.glb`

Use `--no-unity` to omit the Unity copy. `--out <file>` or `--output-dir <dir>` writes only to the specified location.

## Processing

1. Read an uncompressed GLB, normalize it to the roster height, place its feet on Y=0 and rotate Meshy +Z to −Z.
2. Fit the 65-bone skeleton and classify the mesh using geometry, connectivity, optional source mesh/material names and, when Python with Pillow and NumPy is available, contrasting base-color textures.
3. Write normalized skin weights with at most four influences, split body, jacket and skates, and preserve all triangles and textures.
4. Add 31 non-deforming sockets for §7D wardrobe slots and skate/trick trail VFX.
5. Verify hierarchy parity against all four heroes, hinge axes, inverse binds, weights, sockets, stress poses and Khronos validation, then load and animate the result in an isolated headless Godot 4.3 project.
6. Publish outputs only if verification passes. Reports go to `qa/meshy_alpha_rig_report.json` and `.md`.

Fused single-piece meshes are segmented automatically, so a small boundary patch can still be assigned to a neighboring region. For more control, deliver separately named meshes or materials containing `jacket`, `coat`, `hoodie`, `shirt`, `pants` or `skates`. Joint positions can be overridden with `--joints`.

## Options

| Option | Use |
|---|---|
| `--character <id>` | Rig one character |
| `--all` | Rig all discovered new characters, skipping locked heroes |
| `--in <file>` | Explicit input for one character |
| `--meshy-dir <dir>` | Discover inputs only in this directory |
| `--height <m>` | Override height; required for characters absent from the roster |
| `--facing <axis>` | `+z`, `-z`, `+x`, `-x` or `auto`; default detects previously normalized output, otherwise assumes Meshy +Z |
| `--coat <mode>` | `auto`, `long`, `short` or `none` |
| `--template <hero>` | Rest-axis template: chrom (default), blaze, talia or volt |
| `--joints <file>` | JSON object mapping bone names to [x, y, z] in normalized output meters |
| `--no-fit-joints` | Use standard joint positions |
| `--no-texture-segmentation` | Disable texture-assisted segmentation |
| `--skip-godot` | Skip Godot verification; structural and Khronos checks still run |
| `--report-dir <dir>` | Change report directory |
| `--allow-overwrite-locked` | Explicitly allow rigging Chrom, Blaze, Talia or Volt |

## Protected heroes

An explicit request for `chrom`, `blaze`, `talia` or `volt` exits with an error by default. The guard also checks output filenames, symbolic links and hard links to hero assets. Batch mode skips locked heroes and continues with new characters. The old `scripts/rig-godot-full-characters.mjs` entry point now forwards to this guarded CLI.

## Tests

```bash
cd /workspace/CyberSkate/rigging-motion && npm run rig:meshy:test
```

The test builds a synthetic Kira, runs the CLI in temporary directories, checks parity and stress deformation, validates with Khronos, loads the character and reference heroes in Godot, and tests locked-hero protection. Results are saved to `qa/kira_synthetic_parity_report.json`.

Godot 4.3 headless can log `Parameter "m" is null` from its dummy mesh storage when freeing meshes. The unchanged reference heroes produce the same message; the verifier ignores only that specific message.

## Files

- `scripts/rig-meshy-character.mjs`: CLI and output publishing.
- `scripts/lib/meshy-alpha-rig.mjs`: current auto-rigger.
- `scripts/lib/alpha-rig-verify.mjs`: asset and Godot verification.
- `scripts/lib/locked-heroes.mjs`: protected hero guard.
- `scripts/lib/meshy-rig-core.mjs`: shared GLB utilities and the legacy December 19 rigger, which is no longer called by the CLI.
- `archive/`: superseded contract, batch script and coat-motion script.
