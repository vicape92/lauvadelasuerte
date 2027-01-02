import * as T from "three";

export const TAU = Math.PI * 2;

/** Deterministic PRNG for consistent procedural placement across sessions. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Beveled 3D star (4-point sparkle or 5-point classic star).
 */
export function createStarGeometry(
  outerR: number,
  innerR: number,
  points: number,
  depth = 0.08,
  bevelSize = 0.02,
): T.ExtrudeGeometry {
  const shape = new T.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points + Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new T.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 1,
    curveSegments: 2,
    steps: 1,
    bevelSize,
    bevelThickness: bevelSize,
  });
  geo.center();
  return geo;
}

/**
 * Plump sculpted 3D beveled heart geometry for romantic scenes.
 */
export function createHeartGeometry(
  size = 0.2,
  detailScale = 1,
): T.ExtrudeGeometry {
  const s = size;
  const shape = new T.Shape();
  shape.moveTo(0, -0.82 * s);
  shape.bezierCurveTo(
    0.42 * s,
    -0.46 * s,
    0.98 * s,
    -0.02 * s,
    0.92 * s,
    0.44 * s,
  );
  shape.bezierCurveTo(
    0.86 * s,
    0.86 * s,
    0.32 * s,
    0.96 * s,
    0,
    0.5 * s,
  );
  shape.bezierCurveTo(
    -0.32 * s,
    0.96 * s,
    -0.86 * s,
    0.86 * s,
    -0.92 * s,
    0.44 * s,
  );
  shape.bezierCurveTo(
    -0.98 * s,
    -0.02 * s,
    -0.42 * s,
    -0.46 * s,
    0,
    -0.82 * s,
  );
  shape.closePath();

  const geo = new T.ExtrudeGeometry(shape, {
    depth: s * 0.28,
    bevelEnabled: true,
    bevelSegments: detailScale < 0.7 ? 2 : 3,
    curveSegments: detailScale < 0.7 ? 10 : 16,
    steps: 1,
    bevelSize: s * 0.14,
    bevelThickness: s * 0.16,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

/**
 * True 3D 6-fold branched crystalline snowflake geometry (extruded & beveled).
 */
export function createSnowflakeGeometry(radius = 0.24): T.ExtrudeGeometry {
  const shape = new T.Shape();
  const branches = 6;
  const armW = radius * 0.095;
  const twigL = radius * 0.36;
  const twigStart = radius * 0.56;
  const pts: Array<[number, number]> = [];

  for (let b = 0; b < branches; b++) {
    const baseA = (b * TAU) / branches;
    const cos = Math.cos(baseA);
    const sin = Math.sin(baseA);
    const rot = (x: number, y: number): [number, number] => [
      x * cos - y * sin,
      x * sin + y * cos,
    ];
    // Trace one symmetrical branch arm with angled crystal chevrons.
    const local: Array<[number, number]> = [
      [radius * 0.2, armW],
      [twigStart - armW, armW],
      [twigStart + twigL * 0.45, twigL * 0.85],
      [twigStart + twigL * 0.62, twigL * 0.72],
      [twigStart + armW * 1.15, armW],
      [radius * 0.82, armW * 0.82],
      [radius, 0],
      [radius * 0.82, -armW * 0.82],
      [twigStart + armW * 1.15, -armW],
      [twigStart + twigL * 0.62, -twigL * 0.72],
      [twigStart + twigL * 0.45, -twigL * 0.85],
      [twigStart - armW, -armW],
      [radius * 0.2, -armW],
    ];
    for (const [lx, ly] of local) pts.push(rot(lx, ly));
  }

  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();

  const geo = new T.ExtrudeGeometry(shape, {
    depth: radius * 0.14,
    bevelEnabled: true,
    bevelSegments: 1,
    curveSegments: 2,
    steps: 1,
    bevelSize: radius * 0.028,
    bevelThickness: radius * 0.036,
  });
  geo.center();
  return geo;
}

/**
 * True 3D brass clockwork gear with spoked cutouts.
 */
export function createGearGeometry(
  teeth: number,
  innerR: number,
  outerR: number,
  depth = 0.08,
  detailScale = 1,
): T.ExtrudeGeometry {
  const shape = new T.Shape();
  const step = TAU / teeth;
  const toothOuter = outerR;
  const toothInner = outerR * 0.88;

  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.2;
    const a2 = a0 + step * 0.32;
    const a3 = a0 + step * 0.62;
    const a4 = a0 + step * 0.74;
    const p = (r: number, a: number): [number, number] => [
      Math.cos(a) * r,
      Math.sin(a) * r,
    ];
    const pts = [
      p(toothInner, a0),
      p(toothInner, a1),
      p(toothOuter, a2),
      p(toothOuter, a3),
      p(toothInner, a4),
    ];
    for (let j = 0; j < pts.length; j++) {
      if (i === 0 && j === 0) shape.moveTo(pts[j][0], pts[j][1]);
      else shape.lineTo(pts[j][0], pts[j][1]);
    }
  }
  shape.closePath();

  // Center axle hole
  const hub = new T.Path();
  hub.absarc(0, 0, innerR, 0, TAU, true);
  shape.holes.push(hub);

  // Decorative spoke cutouts
  const spokes = 5;
  const midInner = innerR + (toothInner - innerR) * 0.26;
  const midOuter = toothInner * 0.84;
  if (midOuter - midInner > 0.14) {
    for (let s = 0; s < spokes; s++) {
      const sa0 = (s * TAU) / spokes + 0.14;
      const sa1 = ((s + 1) * TAU) / spokes - 0.14;
      const hole = new T.Path();
      hole.absarc(0, 0, midOuter, sa0, sa1, false);
      hole.absarc(0, 0, midInner, sa1, sa0, true);
      hole.closePath();
      shape.holes.push(hole);
    }
  }

  const geo = new T.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 1,
    curveSegments: detailScale < 0.7 ? 4 : 6,
    steps: 1,
    bevelSize: 0.014,
    bevelThickness: 0.016,
  });
  geo.center();
  return geo;
}

/**
 * Sculpted 3D Champagne / Cava Flute geometries via LatheGeometry.
 */
export function createFluteGeometries(detailScale = 1) {
  const segs = Math.max(20, Math.round(32 * detailScale));
  // Outer glass profile from foot to rim (height ~ 2.4 units, centered at y=0)
  const glassPoints = [
    new T.Vector2(0.001, -1.2),
    new T.Vector2(0.36, -1.2),
    new T.Vector2(0.38, -1.16),
    new T.Vector2(0.26, -1.12),
    new T.Vector2(0.045, -1.04),
    new T.Vector2(0.032, -0.34),
    new T.Vector2(0.055, -0.22),
    new T.Vector2(0.18, -0.05),
    new T.Vector2(0.30, 0.32),
    new T.Vector2(0.31, 0.72),
    new T.Vector2(0.275, 1.18),
    new T.Vector2(0.255, 1.18),
    new T.Vector2(0.285, 0.72),
    new T.Vector2(0.272, 0.32),
    new T.Vector2(0.15, -0.02),
    new T.Vector2(0.015, -0.18),
  ];
  const glass = new T.LatheGeometry(glassPoints, segs);
  glass.computeVertexNormals();

  // Golden cava liquid sitting inside the bowl
  const liquidPoints = [
    new T.Vector2(0.001, -0.15),
    new T.Vector2(0.145, -0.01),
    new T.Vector2(0.264, 0.32),
    new T.Vector2(0.276, 0.70),
    new T.Vector2(0.268, 0.80),
    new T.Vector2(0.001, 0.785),
  ];
  const liquid = new T.LatheGeometry(liquidPoints, Math.max(16, Math.round(28 * detailScale)));
  liquid.computeVertexNormals();

  // Thin golden rim accent ring
  const rim = new T.TorusGeometry(0.265, 0.011, 8, segs);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, 1.18, 0);

  return { glass, liquid, rim };
}

/**
 * Generates a crisp metallic-gold embossed canvas texture for Roman numerals
 * or arched tiara typography so 3D text plaques stay sharp at any DPI.
 */
export function createGoldGlyphTexture(
  glyph: string,
  fontPx = 92,
  canvasSize = 128,
  anisotropy = 2,
): T.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = canvasSize;
  c.height = canvasSize;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, canvasSize, canvasSize);

  const grad = ctx.createLinearGradient(0, 12, canvasSize, canvasSize - 12);
  grad.addColorStop(0, "#fff8cf");
  grad.addColorStop(0.28, "#ffd56b");
  grad.addColorStop(0.54, "#fffbe0");
  grad.addColorStop(0.8, "#d59226");
  grad.addColorStop(1, "#ffdf82");

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 ${fontPx}px "Manrope Variable", system-ui, sans-serif`;

  // Subtle metallic outline / depth bevel
  ctx.lineWidth = Math.max(3, fontPx * 0.09);
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#7a4408";
  ctx.strokeText(glyph, canvasSize / 2, canvasSize / 2 + 2);

  ctx.fillStyle = grad;
  ctx.fillText(glyph, canvasSize / 2, canvasSize / 2);

  // Specular top sheen
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = "rgba(255, 253, 236, 0.72)";
  ctx.strokeText(glyph, canvasSize / 2, canvasSize / 2 - 1);

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

/**
 * Full-screen atmospheric gradient + subtle aurora/caustic GLSL shader material.
 * Smoothly blends palettes on theme changes and responds gently to pointer & grape center.
 */
export function createAtmosphereMaterial(): T.ShaderMaterial {
  return new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uTop: { value: new T.Color("#d9ccff") },
      uMid: { value: new T.Color("#efe5ff") },
      uBottom: { value: new T.Color("#dfcaff") },
      uHalo: { value: new T.Color("#fffdf9") },
      uAccent: { value: new T.Color("#ffdaed") },
      uCenter: { value: new T.Vector2(0.32, 0.5) },
      uPointer: { value: new T.Vector2(0.5, 0.5) },
      uMode: { value: 0 },
      uDark: { value: 0 },
      uPulse: { value: 0 },
      uAspect: { value: 1.5 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.9999, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uBottom;
      uniform vec3 uHalo;
      uniform vec3 uAccent;
      uniform vec2 uCenter;
      uniform vec2 uPointer;
      uniform float uMode;
      uniform float uDark;
      uniform float uPulse;
      uniform float uAspect;

      float wave(vec2 p, float t) {
        return sin(p.x * 3.1 + t * 0.45) * cos(p.y * 2.4 - t * 0.35)
             + 0.5 * sin((p.x - p.y) * 4.7 + t * 0.6);
      }

      void main() {
        vec2 uv = vUv;
        // Diagonal base gradient matching the app's rich aesthetic
        float diag = clamp(uv.x * 0.38 + (1.0 - uv.y) * 0.78, 0.0, 1.0);
        vec3 col = diag < 0.52
          ? mix(uTop, uMid, smoothstep(0.0, 0.52, diag))
          : mix(uMid, uBottom, smoothstep(0.52, 1.0, diag));

        // Aspect-corrected distance from the grape's live screen center
        vec2 dCenter = (uv - uCenter) * vec2(uAspect, 1.0);
        float distC = length(dCenter);

        // Soft glowing stage halo behind the 3D grape & motifs
        float haloRadius = mix(0.68, 0.58, uDark);
        float halo = exp(-distC * distC / (haloRadius * haloRadius * 0.42));
        col = mix(col, uHalo, halo * mix(0.58, 0.38, uDark));

        // Subtle atmospheric ribbons / caustics / aurora depending on world mode
        vec2 flowUv = (uv - 0.5) * vec2(uAspect, 1.0);
        float w = wave(flowUv * 1.45, uTime);
        if (uMode < 0.5) {
          // Lavanda dreamy iridescent corners
          float corner1 = exp(-length((uv - vec2(0.08, 0.06)) * vec2(uAspect, 1.0)) * 2.2);
          float corner2 = exp(-length((uv - vec2(0.92, 0.12)) * vec2(uAspect, 1.0)) * 1.9);
          col = mix(col, uAccent, corner1 * 0.42 + corner2 * 0.28);
          col += vec3(0.025, 0.015, 0.035) * w;
        } else if (uMode < 1.5) {
          // Warm champagne / party silk caustics
          float silk = smoothstep(-0.2, 1.1, w) * 0.07;
          col += uAccent * silk;
        } else if (uMode < 2.5) {
          // Midnight starry gala glow
          float nebula = smoothstep(-0.1, 1.2, wave(flowUv * 1.1 + vec2(0.2, -0.1), uTime * 0.7));
          col += uAccent * nebula * 0.14;
        } else {
          // Arctic northern lights aurora ribbons (Noche de nieve)
          float band = exp(-pow((uv.y - 0.72 - 0.09 * sin(uv.x * 4.2 + uTime * 0.35)), 2.0) * 28.0);
          float shimmer = 0.55 + 0.45 * sin(uv.x * 11.0 - uTime * 0.7 + uv.y * 5.0);
          col += uAccent * band * shimmer * 0.34;
        }

        // Interactive cursor spotlight glow (gentle, never strobing)
        vec2 dPtr = (uv - uPointer) * vec2(uAspect, 1.0);
        float ptrGlow = exp(-dot(dPtr, dPtr) * 7.5);
        col += mix(uHalo, uAccent, 0.45) * ptrGlow * mix(0.11, 0.18, uDark);

        // Gentle radial ripple pulse on click/tap interaction
        if (uPulse > 0.001) {
          float ring = exp(-pow((distC - (1.0 - uPulse) * 0.95) * 9.0, 2.0));
          col += mix(uHalo, uAccent, 0.3) * ring * uPulse * 0.24;
        }

        // Subtle vignette for depth on dark themes
        float vig = smoothstep(1.35, 0.25, length((uv - 0.5) * vec2(uAspect * 0.72, 1.0)));
        col *= mix(1.0, 0.84 + 0.16 * vig, uDark);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/** Dispose all geometries & materials inside a THREE.Group safely. */
export function disposeGroup(root: T.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as T.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => disposeMaterial(m));
    } else if (mat) {
      disposeMaterial(mat);
    }
  });
}

function disposeMaterial(mat: T.Material) {
  const rec = mat as unknown as Record<string, unknown>;
  for (const key of ["map", "alphaMap", "emissiveMap", "roughnessMap", "metalnessMap"]) {
    const tex = rec[key];
    if (tex && typeof (tex as T.Texture).dispose === "function") {
      (tex as T.Texture).dispose();
    }
  }
  mat.dispose();
}
