import { cpSync, createReadStream, existsSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Studio root: /workspace/CyberSkate (code/WebDemo -> ../..). Override with CYBERSKATE_STUDIO_ROOT. */
const STUDIO_ROOT = resolve(process.env.CYBERSKATE_STUDIO_ROOT ?? resolve(HERE, "../.."));
const STUDIO_FOLDERS = ["assets", "models", "rigging-motion"] as const;
const MIME: Record<string, string> = {
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".json": "application/json",
  ".js": "text/javascript",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".ktx2": "image/ktx2",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
};

/** Relative URLs ("assets/audio/sfx/jump.ogg") of every deliverable file, used to avoid 404 probing. */
function studioIndex(): string[] {
  const out: string[] = [];
  const walk = (dir: string, rel: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const abs = join(dir, e.name);
      if (e.isDirectory()) walk(abs, `${rel}/${e.name}`);
      else out.push(`${rel}/${e.name}`.slice(1));
    }
  };
  for (const f of STUDIO_FOLDERS) if (existsSync(join(STUDIO_ROOT, f))) walk(join(STUDIO_ROOT, f), `/${f}`);
  return out.sort();
}

/** Serves /assets, /models, /rigging-motion from the pod folders in dev and copies them into dist on build. */
function studioFolders(): Plugin {
  let outDir = "dist";
  return {
    name: "cyberskate-studio-folders",
    configResolved(cfg) {
      outDir = resolve(cfg.root, cfg.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        let url = decodeURIComponent((req.url ?? "").split("?")[0]);
        // When served under a subpath base (e.g. /CyberSkate/), strip it before matching studio folders.
        const deployBase = server.config.base.replace(/\/$/, "");
        if (deployBase && (url === deployBase || url.startsWith(deployBase + "/"))) url = url.slice(deployBase.length) || "/";
        if (url === "/studio-index.json") {
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          return res.end(JSON.stringify(studioIndex()));
        }
        const folder = STUDIO_FOLDERS.find((f) => url.startsWith(`/${f}/`));
        if (!folder) return next();
        const base = join(STUDIO_ROOT, folder);
        const file = resolve(base, "." + url.slice(folder.length + 1));
        if (!file.startsWith(base + sep) || file.includes(`${sep}node_modules${sep}`)) return next();
        if (!existsSync(file) || !statSync(file).isFile()) {
          res.statusCode = 404;
          return res.end("not found");
        }
        res.setHeader("Content-Type", MIME[extname(file).toLowerCase()] ?? "application/octet-stream");
        if (folder === "models") res.setHeader("Cache-Control", "no-store");
        createReadStream(file).pipe(res);
      });
    },
    closeBundle() {
      writeFileSync(join(outDir, "studio-index.json"), JSON.stringify(studioIndex()));
      // GitHub Pages: disable Jekyll (keeps "_app/" assets) and serve the SPA for unknown paths.
      writeFileSync(join(outDir, ".nojekyll"), "");
      cpSync(join(outDir, "index.html"), join(outDir, "404.html"));
      for (const folder of STUDIO_FOLDERS) {
        const src = join(STUDIO_ROOT, folder);
        if (!existsSync(src)) continue;
        cpSync(src, join(outDir, folder), {
          recursive: true,
          filter: (p) => !p.includes(`${sep}node_modules`) && !/\.(blend|psd|kra|ts|mjs)$/i.test(p),
        });
      }
    },
  };
}

export default defineConfig({
  // "/" locally (http://127.0.0.1:4179/); build GitHub Pages with VITE_BASE_PATH=/CyberSkate/
  base: process.env.VITE_BASE_PATH || "/",
  plugins: [
    tanstackRouter({
      target: "react",
      routesDirectory: "./routes",
      generatedRouteTree: "./routeTree.gen.ts",
    }),
    react(),
    tailwindcss(),
    studioFolders(),
  ],
  resolve: {
    alias: {
      "@studio-audio": join(STUDIO_ROOT, "assets/audio"), // Audio Director engine (CyberSkateAudio.js)
      "@studio-rig": join(STUDIO_ROOT, "rigging-motion"), // Pod 4 motion/blend/IK runtime (motion-fluidity.ts)
      "@": resolve(HERE, "."),
      // Lets CSS url() refs to studio assets be bundled by Vite, which rebases them to the deploy
      // base (e.g. /CyberSkate/assets/ui/fonts/...) instead of leaving root-absolute /assets/... paths.
      "/@studio-assets": join(STUDIO_ROOT, "assets"),
    },
  },
  server: { host: true, port: 5173, fs: { allow: [HERE, STUDIO_ROOT] } },
  build: { outDir: "dist", assetsDir: "_app", sourcemap: true, chunkSizeWarningLimit: 1200 },
});
