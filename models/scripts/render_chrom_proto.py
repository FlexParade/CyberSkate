#!/usr/bin/env python3
"""render_chrom_proto.py - Studio-quality Three.js + headless Chrome WebGL renderer
for CyberSkate character prototypes (hero 3/4 + color & clay turnarounds).
"""
import http.server
import os
import socketserver
import subprocess
import tempfile
import threading
from PIL import Image, ImageDraw, ImageFont

WORKSPACE = "/workspace/CyberSkate"
GLB_REL = "/models/characters/chrom_sculpt_proto.glb"
PREVIEWS = "/workspace/CyberSkate/models/previews"

HTML_TEMPLATE = r"""<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #14171f; }
  canvas { display: block; width: 100%; height: 100%; }
</style>
<script type="importmap">
{
  "imports": {
    "three": "/rigging-motion/node_modules/three/build/three.module.js",
    "three/addons/": "/rigging-motion/node_modules/three/examples/jsm/"
  }
}
</script>
</head>
<body>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const params = new URLSearchParams(window.location.search);
const mode = params.get('mode') || 'color';
const view = params.get('view') || '3quarter';
const glbUrl = params.get('glb') || '/models/characters/chrom_sculpt_proto.glb';

const W = window.innerWidth;
const H = window.innerHeight;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false });
renderer.setSize(W, H);
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = mode === 'clay' ? 1.05 : 1.18;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();

// Smooth dark studio radial gradient backdrop
const bgCanvas = document.createElement('canvas');
bgCanvas.width = 512;
bgCanvas.height = 512;
const ctx = bgCanvas.getContext('2d');
const grad = ctx.createRadialGradient(256, 220, 30, 256, 260, 360);
if (mode === 'clay') {
  grad.addColorStop(0, '#363a44');
  grad.addColorStop(0.58, '#21242b');
  grad.addColorStop(1, '#13151a');
} else {
  grad.addColorStop(0, '#2c3148');
  grad.addColorStop(0.55, '#191d2b');
  grad.addColorStop(1, '#0e1018');
}
ctx.fillStyle = grad;
ctx.fillRect(0, 0, 512, 512);
scene.background = new THREE.CanvasTexture(bgCanvas);

// Studio floor disc with soft contact shadow
const floorGeo = new THREE.CircleGeometry(2.4, 64);
const floorMat = new THREE.ShadowMaterial({ opacity: 0.45 });
const floor = new THREE.Mesh(floorGeo, floorMat);
floor.rotation.x = -Math.PI / 2;
floor.position.y = 0.0;
floor.receiveShadow = true;
scene.add(floor);

// Subtle studio turntable ring
const ringGeo = new THREE.RingGeometry(0.45, 0.47, 64);
const ringMat = new THREE.MeshBasicMaterial({
  color: mode === 'clay' ? 0x5d6474 : 0x38d8f5,
  transparent: true,
  opacity: mode === 'clay' ? 0.25 : 0.36,
  side: THREE.DoubleSide
});
const ring = new THREE.Mesh(ringGeo, ringMat);
ring.rotation.x = -Math.PI / 2;
ring.position.y = 0.001;
scene.add(ring);

// 3-Point Studio Lighting + Rim Light
const hemi = new THREE.HemisphereLight(0xe4ecff, 0x2a2e3f, mode === 'clay' ? 0.78 : 0.90);
scene.add(hemi);

const keyLight = new THREE.DirectionalLight(0xfff7ec, mode === 'clay' ? 2.15 : 2.35);
keyLight.position.set(1.8, 3.0, -2.6);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 8.0;
keyLight.shadow.camera.left = -1.2;
keyLight.shadow.camera.right = 1.2;
keyLight.shadow.camera.top = 2.2;
keyLight.shadow.camera.bottom = -0.2;
keyLight.shadow.bias = -0.0005;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0x9cbcff, mode === 'clay' ? 0.85 : 1.00);
fillLight.position.set(-2.4, 1.6, -1.6);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(mode === 'clay' ? 0xe0eaff : 0x70ecff, mode === 'clay' ? 1.40 : 1.75);
rimLight.position.set(-0.8, 2.3, 2.5);
scene.add(rimLight);

const camera = new THREE.PerspectiveCamera(27, W / H, 0.1, 30);
const target = new THREE.Vector3(0, 0.89, 0);
const dist = 4.05;

let azim = 0;
let elev = 0.10;
if (view === 'front') {
  azim = 0.0;
  elev = 0.04;
} else if (view === '3quarter') {
  azim = 0.50;
  elev = 0.15;
} else if (view === 'side') {
  azim = 1.48;
  elev = 0.04;
} else if (view === 'back') {
  azim = Math.PI - 0.35;
  elev = 0.10;
}

camera.position.set(
  Math.sin(azim) * Math.cos(elev) * dist,
  target.y + Math.sin(elev) * dist,
  -Math.cos(azim) * Math.cos(elev) * dist
);
camera.lookAt(target);

const clayMat = new THREE.MeshStandardMaterial({
  color: 0xc8cdd6,
  roughness: 0.56,
  metalness: 0.04,
});

const loader = new GLTFLoader();
loader.load(glbUrl + '?t=' + Date.now(), (gltf) => {
  const root = gltf.scene;
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (mode === 'clay') {
        obj.material = clayMat;
      }
    }
  });
  scene.add(root);
  // Render a couple frames so shadow maps & compositor flush cleanly
  renderer.render(scene, camera);
  requestAnimationFrame(() => {
    renderer.render(scene, camera);
    document.title = 'RENDER_DONE';
  });
}, undefined, (err) => {
  console.error('GLTF_ERR', err);
  document.title = 'RENDER_ERR';
});
</script>
</body>
</html>
"""


class StudioHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WORKSPACE, **kwargs)

    def guess_type(self, path):
        if path.endswith(".js") or path.endswith(".mjs"):
            return "application/javascript"
        if path.endswith(".glb"):
            return "model/gltf-binary"
        return super().guess_type(path)

    def log_message(self, format, *args):
        pass


class ThreadedHTTPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def start_server():
    httpd = ThreadedHTTPServer(("127.0.0.1", 0), StudioHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def capture_shot(port, mode, view, width, height, out_png):
    url = f"http://127.0.0.1:{port}/models/previews/_studio_render.html?mode={mode}&view={view}&glb={GLB_REL}"
    cmd = [
        "google-chrome",
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu-sandbox",
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-webgl",
        "--hide-scrollbars",
        f"--window-size={width},{height}",
        "--virtual-time-budget=6000",
        f"--screenshot={out_png}",
        url,
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if res.returncode != 0 or not os.path.exists(out_png):
        raise RuntimeError(f"Chrome screenshot failed ({res.returncode}): {res.stderr[:500]}")


def stitch_turnaround(panel_paths, labels, out_png, title):
    imgs = [Image.open(p).convert("RGB") for p in panel_paths]
    pw, ph = imgs[0].size
    header_h = 56
    gap = 6
    total_w = pw * len(imgs) + gap * (len(imgs) - 1)
    total_h = ph + header_h
    canvas = Image.new("RGB", (total_w, total_h), (14, 16, 24))
    draw = ImageDraw.Draw(canvas)
    try:
        font_title = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 22)
        font_lbl = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 18)
    except Exception:
        font_title = ImageFont.load_default()
        font_lbl = ImageFont.load_default()

    draw.text((20, 16), title, fill=(230, 236, 248), font=font_title)
    for i, (im, lbl) in enumerate(zip(imgs, labels)):
        x = i * (pw + gap)
        canvas.paste(im, (x, header_h))
        draw.rectangle([x + 14, total_h - 44, x + 166, total_h - 14], fill=(16, 20, 32))
        draw.text((x + 24, total_h - 39), lbl, fill=(210, 224, 245), font=font_lbl)
    canvas.save(out_png)
    print(f"Saved {out_png} ({total_w}x{total_h})")


def main():
    os.makedirs(PREVIEWS, exist_ok=True)
    html_path = os.path.join(PREVIEWS, "_studio_render.html")
    with open(html_path, "w", encoding="utf-8") as f:
        f.write(HTML_TEMPLATE)

    httpd, port = start_server()
    try:
        hero_out = os.path.join(PREVIEWS, "chrom_proto_3quarter.png")
        capture_shot(port, "color", "3quarter", 1200, 1500, hero_out)
        print(f"Saved {hero_out} (1200x1500)")

        with tempfile.TemporaryDirectory() as tmp:
            color_panels = []
            for v in ("front", "3quarter", "side"):
                p = os.path.join(tmp, f"color_{v}.png")
                capture_shot(port, "color", v, 640, 1240, p)
                color_panels.append(p)
            stitch_turnaround(
                color_panels,
                ["FRONT", "3/4 HERO", "SIDE PROFILE"],
                os.path.join(PREVIEWS, "chrom_proto_turnaround_color.png"),
                "CHROM — SCULPTED ANIME PROTOTYPE (CEL-SHADED COLOR)",
            )

            clay_panels = []
            for v in ("front", "3quarter", "side"):
                p = os.path.join(tmp, f"clay_{v}.png")
                capture_shot(port, "clay", v, 640, 1240, p)
                clay_panels.append(p)
            stitch_turnaround(
                clay_panels,
                ["FRONT", "3/4 HERO", "SIDE PROFILE"],
                os.path.join(PREVIEWS, "chrom_proto_turnaround_clay.png"),
                "CHROM — SCULPTED ANIME PROTOTYPE (STUDIO CLAY)",
            )
    finally:
        httpd.shutdown()
        if os.path.exists(html_path):
            os.remove(html_path)


if __name__ == "__main__":
    main()
