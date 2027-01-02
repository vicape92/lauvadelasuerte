import * as T from "three";
import { THEME_HINTS, type ThemeWorld, type WorldFrame } from "../backdropTypes";
import { scaledCount, type PerformanceProfile } from "../performance";
import {
  createGearGeometry,
  createGoldGlyphTexture,
  disposeGroup,
  mulberry32,
  TAU,
} from "./helpers";

const ROMAN_HOURS = [
  "XII",
  "I",
  "II",
  "III",
  "IV",
  "V",
  "VI",
  "VII",
  "VIII",
  "IX",
  "X",
  "XI",
];

export function createCampanadasWorld(profile: PerformanceProfile): ThemeWorld {
  const group = new T.Group();
  const rand = mulberry32(20272);
  const interactiveObjects: T.Object3D[] = [];

  const clockRoot = new T.Group();
  group.add(clockRoot);

  const goldMat = new T.MeshStandardMaterial({
    color: 0xffd166,
    emissive: 0x6e3d05,
    emissiveIntensity: 0.28,
    roughness: 0.22,
    metalness: 0.94,
  });

  const darkBrassMat = new T.MeshStandardMaterial({
    color: 0xc98b2c,
    emissive: 0x472604,
    emissiveIntensity: 0.22,
    roughness: 0.34,
    metalness: 0.88,
  });

  const ringSegs = Math.max(44, Math.round(72 * profile.detailScale));
  const radialSegs = profile.tier === "lite" ? 8 : 12;

  // Outer & inner beveled 3D metallic clock bezels framing the grape
  const outerBezel = new T.Mesh(new T.TorusGeometry(1.38, 0.036, radialSegs, ringSegs), goldMat);
  const innerBezel = new T.Mesh(new T.TorusGeometry(1.31, 0.014, 8, ringSegs), darkBrassMat);
  const filigreeRing = new T.Mesh(new T.TorusGeometry(0.99, 0.009, 6, Math.max(36, Math.round(56 * profile.detailScale))), darkBrassMat);
  outerBezel.position.z = -0.18;
  innerBezel.position.z = -0.22;
  filigreeRing.position.z = -0.45;
  clockRoot.add(outerBezel, innerBezel, filigreeRing);
  interactiveObjects.push(outerBezel);

  // 60 sculpted 3D golden tick marks around the clock dial
  const tickGeo = new T.BoxGeometry(0.018, 0.068, 0.032);
  const ticks = new T.InstancedMesh(tickGeo, goldMat, 60);
  const dummy = new T.Object3D();
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU;
    const isHour = i % 5 === 0;
    const r = isHour ? 1.245 : 1.265;
    dummy.position.set(Math.sin(a) * r, Math.cos(a) * r, -0.2);
    dummy.rotation.set(0, 0, -a);
    dummy.scale.set(isHour ? 1.55 : 0.85, isHour ? 1.45 : 0.62, isHour ? 1.35 : 0.8);
    dummy.updateMatrix();
    ticks.setMatrixAt(i, dummy.matrix);
  }
  ticks.instanceMatrix.needsUpdate = true;
  clockRoot.add(ticks);

  // 12 floating 3D Roman numeral medallions (XII .. XI)
  const numeralMeshes: T.Mesh[] = [];
  const numeralPlane = new T.PlaneGeometry(0.24, 0.24);
  const texSize = profile.tier === "lite" ? 96 : 128;
  const fontPx = profile.tier === "lite" ? 44 : 60;
  const aniso = profile.tier === "lite" ? 1 : 2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const tex = createGoldGlyphTexture(ROMAN_HOURS[i], fontPx, texSize, aniso);
    const mat = new T.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    });
    const m = new T.Mesh(numeralPlane, mat);
    m.position.set(Math.sin(a) * 1.11, Math.cos(a) * 1.11, -0.15);
    clockRoot.add(m);
    numeralMeshes.push(m);
    interactiveObjects.push(m);
  }

  // Ornate 3D clock hands layered behind the grape (approaching midnight!)
  const hourPivot = new T.Group();
  hourPivot.position.z = -0.34;
  const hourShaft = new T.Mesh(new T.BoxGeometry(0.044, 0.72, 0.028), goldMat);
  hourShaft.position.y = 0.34;
  const hourTip = new T.Mesh(new T.OctahedronGeometry(0.055, 0), goldMat);
  hourTip.position.y = 0.72;
  hourTip.scale.set(0.8, 1.5, 0.5);
  hourPivot.add(hourShaft, hourTip);

  const minPivot = new T.Group();
  minPivot.position.z = -0.30;
  const minShaft = new T.Mesh(new T.BoxGeometry(0.03, 1.02, 0.024), goldMat);
  minShaft.position.y = 0.48;
  const minTip = new T.Mesh(new T.OctahedronGeometry(0.042, 0), goldMat);
  minTip.position.y = 1.02;
  minTip.scale.set(0.75, 1.5, 0.45);
  minPivot.add(minShaft, minTip);

  const secPivot = new T.Group();
  secPivot.position.z = -0.26;
  const secShaft = new T.Mesh(
    new T.BoxGeometry(0.012, 1.15, 0.014),
    new T.MeshStandardMaterial({
      color: 0xffeeb5,
      emissive: 0xffb830,
      emissiveIntensity: 0.6,
      metalness: 0.9,
      roughness: 0.15,
    }),
  );
  secShaft.position.y = 0.48;
  secPivot.add(secShaft);
  clockRoot.add(hourPivot, minPivot, secPivot);

  // Counter-rotating 3D brass clockwork gears in the deep background
  const gearSpecs = [
    { teeth: 18, inner: 0.16, outer: 0.62, x: -1.18, y: 0.92, z: -1.15, dir: 1, speed: 0.28 },
    { teeth: 14, inner: 0.12, outer: 0.48, x: 1.24, y: -0.82, z: -1.05, dir: -1, speed: 0.36 },
    { teeth: 22, inner: 0.22, outer: 0.78, x: 1.48, y: 0.76, z: -1.55, dir: 1, speed: 0.2 },
    { teeth: 12, inner: 0.10, outer: 0.40, x: -1.36, y: -0.98, z: -1.25, dir: -1, speed: 0.42 },
  ];
  const activeGearSpecs = profile.tier === "lite" ? gearSpecs.slice(0, 3) : gearSpecs;
  const gears = activeGearSpecs.map((spec) => {
    const mesh = new T.Mesh(
      createGearGeometry(spec.teeth, spec.inner, spec.outer, 0.07, profile.detailScale),
      darkBrassMat,
    );
    mesh.position.set(spec.x, spec.y, spec.z);
    clockRoot.add(mesh);
    interactiveObjects.push(mesh);
    return { mesh, ...spec };
  });

  // Expanding golden Campanada shockwave rings (up to 3 simultaneous)
  const waveRingGeo = new T.TorusGeometry(1.36, 0.022, 6, ringSegs);
  const waveRings = Array.from({ length: 3 }, () => {
    const mat = new T.MeshBasicMaterial({
      color: 0xffe49e,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new T.Mesh(waveRingGeo, mat);
    mesh.position.z = -0.1;
    clockRoot.add(mesh);
    return { mesh, mat, age: 99 };
  });

  // Orbiting golden midnight embers
  const emberCount = scaledCount(80, profile.particleScale, 34);
  const emberGeo = new T.OctahedronGeometry(0.03, 0);
  const emberMat = new T.MeshBasicMaterial({ color: 0xffe194 });
  const emberMesh = new T.InstancedMesh(emberGeo, emberMat, emberCount);
  emberMesh.frustumCulled = false;
  const embers = Array.from({ length: emberCount }, () => ({
    a: rand() * TAU,
    r: 1.48 + rand() * 2.6,
    y: (rand() - 0.5) * 3.8,
    z: -1.8 + rand() * 2.2,
    speed: 0.14 + rand() * 0.3,
    phase: rand() * TAU,
    size: 0.45 + rand() * 1.15,
  }));
  group.add(emberMesh);

  let chimeCount = 0;
  let waveIdx = 0;
  let gearKick = 0;
  let handProgress = 0;
  let chimeGlow = 0;
  let enterScale = 1;

  function triggerChime(boost = 1) {
    chimeCount = (chimeCount % 12) + 1;
    gearKick = Math.min(8, gearKick + 4.2 * boost);
    chimeGlow = 1;
    handProgress += (TAU / 12) * boost;
    const ring = waveRings[waveIdx++ % waveRings.length];
    ring.age = 0;
  }

  return {
    id: 2,
    group,
    palette: {
      top: "#100e28",
      mid: "#232354",
      bottom: "#0d0b20",
      halo: "#856bdc",
      accent: "#ffc86b",
      dark: true,
      shaderMode: 2,
    },
    hint: THEME_HINTS[2],
    sound: "chime",
    interactiveObjects,
    onEnter() {
      enterScale = 0.88;
      gearKick = 2.2;
    },
    onInteract() {
      triggerChime(1);
    },
    onCelebrate() {
      triggerChime(1.8);
      waveRings.forEach((r, idx) => (r.age = -idx * 0.18));
    },
    update(f: WorldFrame) {
      enterScale += (1 - enterScale) * Math.min(1, f.dt * 7);
      group.scale.setScalar(enterScale);
      const motion = f.still ? 0 : 1;

      gearKick *= Math.exp(-2.1 * f.dt);
      chimeGlow *= Math.exp(-2.2 * f.dt);

      // Smooth 3D perspective tilt of the entire clock assembly toward the cursor
      clockRoot.rotation.x = -f.pointerY * 0.24 + Math.sin(f.t * 0.5) * 0.03 * motion;
      clockRoot.rotation.y = f.pointerX * 0.28 + Math.cos(f.t * 0.42) * 0.03 * motion;
      clockRoot.scale.setScalar(1 + chimeGlow * 0.045);

      goldMat.emissiveIntensity = 0.28 + chimeGlow * 0.55 + f.charge * 0.4;

      // Clock hands sweep gently near midnight (11:59 -> 12:00) and kick on campanadas
      const secAngle = -(f.t * 0.65 * motion + handProgress * 2.5 + f.charge * 4.2);
      const minAngle = -(0.12 * Math.sin(f.t * 0.22 * motion) + handProgress * 0.35 - f.charge * 0.18);
      const hourAngle = -(0.04 + handProgress * 0.06);
      secPivot.rotation.z = secAngle;
      minPivot.rotation.z = minAngle;
      hourPivot.rotation.z = hourAngle;

      // Highlight the current campanada numeral gently
      for (let i = 0; i < numeralMeshes.length; i++) {
        const active = chimeCount > 0 && i === chimeCount % 12;
        const targetS = active ? 1 + chimeGlow * 0.38 : 1;
        numeralMeshes[i].scale.setScalar(targetS);
      }

      // Spin 3D gears smoothly + respond to grape drag & campanada kicks
      for (const g of gears) {
        g.mesh.rotation.z +=
          g.dir * (g.speed * motion + gearKick * 0.75 + f.dragX * 0.65 + f.charge * 2.2) * f.dt;
      }

      // Expanding golden shockwave rings
      for (const r of waveRings) {
        if (r.age < 1.35) {
          r.age += f.dt;
          if (r.age >= 0) {
            const p = Math.min(1, r.age / 1.35);
            const ease = 1 - Math.pow(1 - p, 3);
            r.mesh.scale.setScalar(1 + ease * 1.15);
            r.mat.opacity = (1 - p) * 0.78;
          }
        } else {
          r.mat.opacity = 0;
        }
      }

      // Orbiting golden embers
      for (let i = 0; i < emberCount; i++) {
        const e = embers[i];
        const a = e.a + f.t * e.speed * 0.22 * motion + gearKick * 0.04;
        const r = e.r + chimeGlow * 0.16;
        const py = e.y + Math.sin(f.t * e.speed + e.phase) * 0.22 * motion;
        const pulse = 0.7 + 0.3 * Math.sin(f.t * 1.8 + e.phase) * motion;
        dummy.position.set(Math.cos(a) * r, py, e.z);
        dummy.rotation.set(f.t * motion + e.phase, a, 0);
        dummy.scale.setScalar(e.size * pulse);
        dummy.updateMatrix();
        emberMesh.setMatrixAt(i, dummy.matrix);
      }
      emberMesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      disposeGroup(group);
    },
  };
}
