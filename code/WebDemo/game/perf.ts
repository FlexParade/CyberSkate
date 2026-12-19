/**
 * CyberSkate WebDemo — Runtime Performance & Software-WebGL Adaptation.
 *
 * Detects software rasterizers (SwiftShader, llvmpipe, Microsoft Basic Render) so the
 * WebDemo automatically scales backing resolution, light count, texture size, and
 * duplicate skinned outlines to hold 50-60 FPS on CPU-rendered Chrome while keeping
 * full native quality on hardware GPUs.
 */
import * as THREE from "three";

export type GpuProfile = {
  isSoftware: boolean;
  rendererName: string;
  vendorName: string;
};

let softwareMode = false;

export function isSoftwareWebGLMode(): boolean {
  return softwareMode;
}

export function setSoftwareWebGLMode(enabled: boolean): void {
  softwareMode = enabled;
}

const SOFTWARE_RE = /swiftshader|llvmpipe|software|mesa offscreen|microsoft basic render|subzero/i;

export function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): GpuProfile {
  let rendererName = "unknown";
  let vendorName = "unknown";
  try {
    const gl = renderer.getContext();
    if (gl) {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      if (ext) {
        rendererName = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "unknown");
        vendorName = String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || "unknown");
      } else {
        rendererName = String(gl.getParameter(gl.RENDERER) || "unknown");
        vendorName = String(gl.getParameter(gl.VENDOR) || "unknown");
      }
    }
  } catch {
    // ignore in headless/Node environments
  }
  const isSoftware = SOFTWARE_RE.test(rendererName);
  return { isSoftware, rendererName, vendorName };
}

const optimizedTextures = new WeakSet<THREE.Texture>();

/**
 * Downscale oversized (>512px) textures and disable mipmap/anisotropy overhead on software
 * WebGL so character & billboard textures stay hot in CPU L2/L3 cache.
 */
export function optimizeTextureForSoftwareWebGL(
  tex: THREE.Texture | null | undefined,
  maxDim = 512,
): void {
  if (!softwareMode || !tex || optimizedTextures.has(tex)) return;
  optimizedTextures.add(tex);
  tex.anisotropy = 1;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const img = tex.image as
    | { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number }
    | undefined;
  if (!img || typeof document === "undefined") {
    tex.needsUpdate = true;
    return;
  }
  const w = img.naturalWidth || img.width || 0;
  const h = img.naturalHeight || img.height || 0;
  if (w > maxDim || h > maxDim) {
    try {
      const scale = maxDim / Math.max(w, h);
      const nw = Math.max(32, Math.round(w * scale));
      const nh = Math.max(32, Math.round(h * scale));
      const off = document.createElement("canvas");
      off.width = nw;
      off.height = nh;
      const ctx = off.getContext("2d");
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "medium";
        ctx.drawImage(img as CanvasImageSource, 0, 0, nw, nh);
        tex.image = off;
      }
    } catch {
      // keep original image if drawImage fails (e.g. ImageBitmap detached)
    }
  }
  tex.needsUpdate = true;
}

export class AdaptiveResolution {
  scale: number;
  private readonly minScale: number;
  private readonly maxScale: number;
  private readonly enabled: boolean;
  private accMs = 0;
  private frames = 0;
  private lastAdjustAt = 0;

  constructor(isSoftware: boolean) {
    this.enabled = isSoftware;
    this.scale = isSoftware ? 0.45 : 1.0;
    this.minScale = 0.36;
    this.maxScale = 0.72;
  }

  /** Feed frame delta (ms); returns true if scale changed and renderer should resize. */
  sample(frameMs: number, now: number): boolean {
    if (!this.enabled) return false;
    // Ignore huge outliers from tab switches or initial load spikes
    if (frameMs > 250 || frameMs <= 0) return false;
    this.accMs += frameMs;
    this.frames++;
    if (now - this.lastAdjustAt < 900 || this.frames < 12) return false;

    const avgMs = this.accMs / this.frames;
    this.accMs = 0;
    this.frames = 0;
    this.lastAdjustAt = now;

    let next = this.scale;
    if (avgMs > 20.8 && this.scale > this.minScale) {
      // Below ~48 FPS -> step down smoothly
      const step = avgMs > 28 ? 0.06 : 0.04;
      next = Math.max(this.minScale, +(this.scale - step).toFixed(3));
    } else if (avgMs < 15.2 && this.scale < this.maxScale) {
      // Plenty of headroom (>65 FPS theoretical) -> sharpen slightly
      next = Math.min(this.maxScale, +(this.scale + 0.03).toFixed(3));
    }
    if (Math.abs(next - this.scale) >= 0.025) {
      this.scale = next;
      return true;
    }
    return false;
  }
}
