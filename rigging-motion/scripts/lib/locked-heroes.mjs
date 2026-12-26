import fs from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

export const LOCKED_HEROES = Object.freeze(["chrom", "blaze", "talia", "volt"]);

export function isLockedCharacter(id) {
  return LOCKED_HEROES.includes(String(id || "").toLowerCase());
}

function canonical(path) {
  const abs = resolve(path);
  if (fs.existsSync(abs) || isSymlink(abs)) {
    try { return fs.realpathSync(abs); } catch { /* dangling symlink handled below */ }
    if (isSymlink(abs)) {
      const target = fs.readlinkSync(abs);
      return canonical(resolve(dirname(abs), target));
    }
  }
  const parent = dirname(abs);
  if (parent === abs) return abs;
  return join(canonical(parent), basename(abs));
}
function isSymlink(path) {
  try { return fs.lstatSync(path).isSymbolicLink(); } catch { return false; }
}

export function lockedPath(path) {
  for (const p of [resolve(path), canonical(path)]) {
    const name = basename(p).toLowerCase();
    for (const hero of LOCKED_HEROES) {
      if (name === hero + ".glb" || name.startsWith(hero + "_") && name.endsWith(".glb") ||
          name.startsWith(hero + "-") && name.endsWith(".glb")) return hero;
    }
  }
  // Also protect hard links to any existing hero asset.
  if (fs.existsSync(path)) {
    const st = fs.statSync(path);
    if (st.nlink > 1) {
      const root = resolve(dirname(new URL(import.meta.url).pathname), "../../..");
      for (const dir of ["godot/assets/models/characters", "models/meshy", "models/characters", "models/characters/_procedural_backup", "unity/Assets/StreamingAssets/characters"]) {
        for (const hero of LOCKED_HEROES) {
          const p = join(root, dir, hero + ".glb");
          if (fs.existsSync(p)) {
            const other = fs.statSync(p);
            if (other.dev === st.dev && other.ino === st.ino) return hero;
          }
        }
      }
    }
  }
  return null;
}

export function assertUnlocked(character, paths = [], allow = false) {
  if (allow) return;
  const found = isLockedCharacter(character) ? String(character).toLowerCase() : paths.map(lockedPath).find(Boolean);
  if (found) {
    throw new Error(`Refusing to rig or overwrite locked hero '${found}' (4a8c29d). Pass --allow-overwrite-locked only for an intentional, verified fix.`);
  }
}
