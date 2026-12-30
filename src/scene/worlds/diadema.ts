import * as T from "three";
import { THEME_HINTS, type ThemeWorld, type WorldFrame } from "../backdropTypes";
import { scaledCount, type PerformanceProfile } from "../performance";
import {
  createGoldGlyphTexture,
  createStarGeometry,
  disposeGroup,
  mulberry32,
  TAU,
} from "./helpers";

interface GlitterSpark {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  size: number;
}

export function createDiademaWorld(profile: PerformanceProfile): ThemeWorld {
  const group = new T.Group();
  const rand = mulberry32(20274);
  const interactiveObjects: T.Object3D[] = [];

  const crownRoot = new T.Group();
  group.add(crownRoot);

  const goldMat = new T.MeshStandardMaterial({
    color: 0xffd56c,
    emissive: 0x7c4307,
    emissiveIntensity: 0.28,
    roughness: 0.16,
    metalness: 0.94,
    envMapIntensity: 1.35,
  });

  const brightGoldMat = new T.MeshStandardMaterial({
    color: 0xffe48e,
    emissive: 0xa45d0c,
    emissiveIntensity: 0.34,
    roughness: 0.14,
    metalness: 0.92,
    envMapIntensity: 1.45,
  });

  const gemMat = new T.MeshStandardMaterial({
    color: 0xfff5fb,
    emissive: 0xd984ff,
    emissiveIntensity: 0.35,
    roughness: 0.1,
    metalness: 0.3,
    envMapIntensity: 1.4,
  });

  // Sculpted 3D metallic gold curved headband arch crowning the grape
  const archPoints: T.Vector3[] = [];
  const archSteps = 32;
  for (let i = 0; i <= archSteps; i++) {
    const u = i / archSteps;
    const angle = Math.PI * (0.12 + u * 0.76);
    archPoints.push(
      new T.Vector3(
        Math.cos(angle) * 1.18,
        Math.sin(angle) * 1.24 - 0.14,
        -0.16 + Math.sin(u * Math.PI) * 0.12,
      ),
    );
  }
  const archCurve = new T.CatmullRomCurve3(archPoints);
  const archSegs = Math.max(32, Math.round(48 * profile.detailScale));
  const archRadial = profile.tier === "lite" ? 8 : 12;
  const archMesh = new T.Mesh(new T.TubeGeometry(archCurve, archSegs, 0.048, archRadial, false), goldMat);
  crownRoot.add(archMesh);
  interactiveObjects.push(archMesh);

  // Subtle decorative pearl/gem studs along the headband rim
  const studGeo = new T.OctahedronGeometry(0.032, 0);
  for (let i = 1; i < 12; i++) {
    const pt = archCurve.getPoint(i / 12);
    const stud = new T.Mesh(studGeo, i % 2 === 0 ? gemMat : brightGoldMat);
    stud.position.copy(pt).add(new T.Vector3(0, 0, 0.048));
    crownRoot.add(stud);
  }

  // Arched 3D "FELIZ 2027" metallic marquee letters rising above the headband
  const title = "FELIZ 2027";
  const letterNodes: Array<{ pivot: T.Group; baseAngle: number; index: number }> = [];
  const letterPlaneGeo = new T.PlaneGeometry(0.24, 0.24);
  const backingGeo = new T.CylinderGeometry(0.095, 0.095, 0.025, 12);
  backingGeo.rotateX(Math.PI / 2);

  const enamelMat = new T.MeshStandardMaterial({
    color: 0x3b0f3f,
    emissive: 0x1b0520,
    emissiveIntensity: 0.35,
    roughness: 0.22,
    metalness: 0.35,
    envMapIntensity: 1.3,
  });
  const medalRimGeo = new T.TorusGeometry(0.092, 0.011, 6, 20);
  const stemGeo = new T.CylinderGeometry(0.012, 0.012, 0.22, 6);
  const texSize = profile.tier === "lite" ? 96 : 128;
  const fontPx = profile.tier === "lite" ? 64 : 86;
  const aniso = profile.tier === "lite" ? 1 : 2;

  for (let i = 0; i < title.length; i++) {
    const ch = title[i];
    if (ch === " ") continue;
    const angle = (i - 4.5) * 0.165;
    const pivot = new T.Group();
    const rx = Math.sin(angle) * 1.38;
    const ry = Math.cos(angle) * 1.36 - 0.04;
    pivot.position.set(rx, ry, -0.02);
    pivot.rotation.z = -angle;

    // Tiny golden stem connecting each letter to the headband
    const stem = new T.Mesh(stemGeo, goldMat);
    stem.position.y = -0.14;
    pivot.add(stem);

    // Royal plum enamel medallion with golden rim behind each embossed character
    const backing = new T.Mesh(backingGeo, enamelMat);
    backing.position.z = -0.022;
    backing.scale.set(0.84, 0.98, 1);
    const medalRim = new T.Mesh(medalRimGeo, brightGoldMat);
    medalRim.position.z = -0.01;
    medalRim.scale.set(0.84, 0.98, 1);
    pivot.add(backing, medalRim);

    const tex = createGoldGlyphTexture(ch, fontPx, texSize, aniso);
    const mat = new T.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    });
    const glyphMesh = new T.Mesh(letterPlaneGeo, mat);
    glyphMesh.position.z = 0.016;
    pivot.add(glyphMesh);

    crownRoot.add(pivot);
    interactiveObjects.push(backing, glyphMesh);
    letterNodes.push({ pivot, baseAngle: angle, index: i });
  }

  // Twin spring-mounted 3D beveled 5-pointed golden stars on left & right!
  const starGeo = createStarGeometry(0.24, 0.105, 5, 0.075, 0.022);
  const coilPts: T.Vector3[] = [];
  for (let i = 0; i <= 22; i++) {
    const u = i / 22;
    const a = u * TAU * 3.5;
    coilPts.push(new T.Vector3(Math.cos(a) * 0.036, u * 0.36, Math.sin(a) * 0.036));
  }
  const sharedSpringGeo = new T.TubeGeometry(
    new T.CatmullRomCurve3(coilPts),
    profile.tier === "lite" ? 20 : 28,
    0.012,
    6,
    false,
  );
  const starMounts = [-1, 1].map((side) => {
    const basePivot = new T.Group();
    basePivot.position.set(side * 1.06, 0.56, -0.08);
    basePivot.rotation.z = -side * 0.42;

    const springMesh = new T.Mesh(sharedSpringGeo, goldMat);
    const starHead = new T.Mesh(starGeo, brightGoldMat);
    starHead.position.y = 0.46;
    basePivot.add(springMesh, starHead);
    crownRoot.add(basePivot);
    interactiveObjects.push(starHead);

    return {
      pivot: basePivot,
      star: starHead,
      side,
      angle: 0,
      vel: 0,
    };
  });

  // Ambient orbiting gala diamond sparkles
  const ambientCount = scaledCount(68, profile.particleScale, 30);
  const ambientGeo = createStarGeometry(0.065, 0.022, 4, 0.018, 0.005);
  const ambientMat = new T.MeshStandardMaterial({
    color: 0xffe8a6,
    emissive: 0xd98a26,
    emissiveIntensity: 0.48,
    roughness: 0.18,
    metalness: 0.85,
  });
  const ambientMesh = new T.InstancedMesh(ambientGeo, ambientMat, ambientCount);
  ambientMesh.frustumCulled = false;
  const ambientItems = Array.from({ length: ambientCount }, () => ({
    a: rand() * TAU,
    r: 1.5 + rand() * 2.7,
    y: (rand() - 0.5) * 3.8,
    z: -1.7 + rand() * 2.2,
    speed: 0.16 + rand() * 0.3,
    phase: rand() * TAU,
    size: 0.45 + rand() * 1.0,
  }));
  group.add(ambientMesh);

  // Interactive gold glitter shower on tiara boing
  const glitterCount = scaledCount(76, profile.particleScale, 32);
  const glitterGeo = new T.OctahedronGeometry(0.038, 0);
  const glitterMat = new T.MeshBasicMaterial({
    color: 0xffe79b,
    transparent: true,
    opacity: 0.95,
  });
  const glitterMesh = new T.InstancedMesh(glitterGeo, glitterMat, glitterCount);
  glitterMesh.frustumCulled = false;
  const glitters: GlitterSpark[] = Array.from({ length: glitterCount }, () => ({
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    size: 0,
  }));
  const glitterPalette = [
    new T.Color("#fff9d6"),
    new T.Color("#ffd466"),
    new T.Color("#ff9ee3"),
    new T.Color("#ffffff"),
  ];
  for (let i = 0; i < glitterCount; i++) {
    glitterMesh.setColorAt(i, glitterPalette[i % glitterPalette.length]);
  }
  glitterMesh.instanceColor!.needsUpdate = true;
  group.add(glitterMesh);

  const dummy = new T.Object3D();
  let crownBounce = 0;
  let crownVel = 0;
  let letterWave = 0;
  let glitterIdx = 0;
  let enterScale = 1;

  function spawnGlitter(cx: number, cy: number, count: number) {
    for (let i = 0; i < count; i++) {
      const g = glitters[glitterIdx++ % glitterCount];
      const a = Math.random() * TAU;
      const spd = 0.8 + Math.random() * 2.4;
      g.x = cx + (Math.random() - 0.5) * 0.9;
      g.y = cy + (Math.random() - 0.5) * 0.4;
      g.z = 0.1 + (Math.random() - 0.5) * 0.5;
      g.vx = Math.cos(a) * spd;
      g.vy = Math.sin(a) * spd + 1.0;
      g.vz = (Math.random() - 0.5) * 1.2;
      g.life = 1;
      g.size = 0.55 + Math.random() * 1.05;
    }
  }

  function boing(strength = 1, sideBias = 0) {
    crownVel += 5.2 * strength;
    letterWave = 1.0;
    for (const m of starMounts) {
      const hitBoost = sideBias === 0 || Math.sign(sideBias) === m.side ? 1.35 : 0.8;
      m.vel += (m.side * 9.5 + (Math.random() - 0.5) * 3) * strength * hitBoost;
    }
    spawnGlitter(sideBias * 0.5, 1.05, Math.round(32 * strength));
  }

  return {
    id: 4,
    group,
    palette: {
      top: "#2c0a33",
      mid: "#5f2251",
      bottom: "#230b30",
      halo: "#9b56c8",
      accent: "#ff9ed6",
      dark: true,
      shaderMode: 2,
    },
    hint: THEME_HINTS[4],
    sound: "boing",
    interactiveObjects,
    onEnter() {
      enterScale = 0.86;
      boing(0.65, 0);
    },
    onInteract(lx) {
      boing(1.0, lx);
    },
    onCelebrate() {
      boing(1.5, 0);
      spawnGlitter(0, 1.15, 56);
    },
    update(f: WorldFrame) {
      enterScale += (1 - enterScale) * Math.min(1, f.dt * 7);
      group.scale.setScalar(enterScale);
      const motion = f.still ? 0 : 1;

      // Damped harmonic spring for headband crown
      crownVel += (-42 * crownBounce - 5.4 * crownVel) * f.dt;
      crownBounce += crownVel * f.dt;
      letterWave = Math.max(0, letterWave - f.dt * 1.35);

      // Entire tiara follows cursor gaze & grape rotation with playful charm
      crownRoot.position.y = crownBounce * 0.14 + Math.sin(f.t * 1.3) * 0.04 * motion + f.charge * 0.14;
      crownRoot.rotation.x = -f.pointerY * 0.28 + crownBounce * 0.12;
      crownRoot.rotation.y = f.pointerX * 0.34 + f.dragX * 0.28;
      crownRoot.rotation.z = -f.pointerX * 0.08 + Math.sin(f.t * 0.9) * 0.025 * motion;

      // Ripple wave through the "FELIZ 2027" 3D letters
      for (const node of letterNodes) {
        const wave = letterWave > 0
          ? Math.sin(letterWave * Math.PI * 3 - node.index * 0.45) * letterWave * 0.12
          : 0;
        node.pivot.scale.setScalar(1 + Math.max(0, wave) + f.charge * 0.08);
        node.pivot.rotation.y = Math.sin(f.t * 1.6 + node.index * 0.5) * 0.12 * motion + wave * 1.8;
      }

      // Spring physics for the two bouncy 3D stars on coiled wire stems
      for (const m of starMounts) {
        const target = f.dragX * 0.2 + f.pointerVX * 0.08;
        m.vel += (-48 * (m.angle - target) - 4.4 * m.vel) * f.dt;
        m.angle += m.vel * f.dt;
        m.pivot.rotation.z = -m.side * 0.42 + m.angle + Math.sin(f.t * 1.9 + m.side) * 0.06 * motion;
        m.star.rotation.y = f.t * 1.4 * m.side * motion + m.angle * 2.4;
      }

      // Orbiting gala sparkles
      for (let i = 0; i < ambientCount; i++) {
        const aItem = ambientItems[i];
        const a = aItem.a + f.t * aItem.speed * 0.2 * motion;
        const py = aItem.y + Math.sin(f.t * aItem.speed + aItem.phase) * 0.2 * motion;
        const twinkle = 0.72 + 0.28 * Math.sin(f.t * 1.7 + aItem.phase) * motion;
        dummy.position.set(Math.cos(a) * aItem.r, py, aItem.z);
        dummy.rotation.set(f.t * 0.6 * motion + aItem.phase, a, 0);
        dummy.scale.setScalar(aItem.size * twinkle);
        dummy.updateMatrix();
        ambientMesh.setMatrixAt(i, dummy.matrix);
      }
      ambientMesh.instanceMatrix.needsUpdate = true;

      // Falling gold glitter shower
      let anyGlitter = false;
      for (let i = 0; i < glitterCount; i++) {
        const g = glitters[i];
        if (g.life > 0) {
          anyGlitter = true;
          g.life = Math.max(0, g.life - f.dt * 0.9);
          g.vy -= 2.1 * f.dt;
          g.x += g.vx * f.dt;
          g.y += g.vy * f.dt;
          g.z += g.vz * f.dt;
          g.vx *= Math.exp(-1.4 * f.dt);
          dummy.position.set(g.x, g.y, g.z);
          dummy.rotation.set(g.life * 8, g.life * 6, i);
          dummy.scale.setScalar(Math.max(0.0001, g.size * g.life));
        } else {
          dummy.position.set(0, 0, -50);
          dummy.scale.setScalar(0.0001);
        }
        dummy.updateMatrix();
        glitterMesh.setMatrixAt(i, dummy.matrix);
      }
      glitterMesh.visible = anyGlitter;
      if (anyGlitter) glitterMesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      disposeGroup(group);
    },
  };
}
