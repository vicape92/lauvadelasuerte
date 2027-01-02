import * as T from "three";
import { THEME_HINTS, type ThemeWorld, type WorldFrame } from "../backdropTypes";
import { scaledCount, type PerformanceProfile } from "../performance";
import { createStarGeometry, disposeGroup, mulberry32, TAU } from "./helpers";

interface CrystalItem {
  mesh: T.Mesh;
  baseAngle: number;
  orbitR: number;
  baseY: number;
  baseZ: number;
  speed: number;
  phase: number;
  spinBoost: number;
  scale: number;
}

interface BurstParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
}

export function createLavandaWorld(profile: PerformanceProfile): ThemeWorld {
  const group = new T.Group();
  const rand = mulberry32(20270);
  const interactiveObjects: T.Object3D[] = [];

  // Shared PBR materials (no transmission pass, no per-mesh material cloning)
  const crystalMat = new T.MeshStandardMaterial({
    color: 0xd8c2ff,
    emissive: 0x6f3fd6,
    emissiveIntensity: 0.24,
    roughness: 0.16,
    metalness: 0.28,
    envMapIntensity: 1.35,
    transparent: true,
    opacity: 0.9,
  });

  const pearlStarMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xb788ff,
    emissiveIntensity: 0.42,
    roughness: 0.18,
    metalness: 0.45,
    envMapIntensity: 1.25,
  });

  const rosePrismMat = new T.MeshStandardMaterial({
    color: 0xffd1eb,
    emissive: 0xd467b8,
    emissiveIntensity: 0.2,
    roughness: 0.16,
    metalness: 0.3,
    envMapIntensity: 1.3,
  });

  const crystalGeo = new T.OctahedronGeometry(0.18, 0);
  crystalGeo.scale(0.68, 1.45, 0.68);
  const starGeo = createStarGeometry(0.17, 0.052, 4, 0.05, 0.014);

  // Orbiting 3D crystals & 4-point beveled stars around the grape
  const crystals: CrystalItem[] = [];
  const totalOrbs = scaledCount(18, profile.particleScale, 10);
  for (let i = 0; i < totalOrbs; i++) {
    const isStar = i % 3 === 0;
    const mat = isStar ? pearlStarMat : i % 2 === 0 ? crystalMat : rosePrismMat;
    const mesh = new T.Mesh(isStar ? starGeo : crystalGeo, mat);
    const angle = (i / totalOrbs) * TAU + (rand() - 0.5) * 0.25;
    const orbitR = 1.45 + rand() * 1.65;
    const scale = (isStar ? 0.85 : 0.72) + rand() * 0.75;
    mesh.scale.setScalar(scale);
    const item: CrystalItem = {
      mesh,
      baseAngle: angle,
      orbitR,
      baseY: (rand() - 0.5) * 1.8,
      baseZ: -0.9 + (rand() - 0.5) * 1.5,
      speed: (0.14 + rand() * 0.22) * (i % 2 === 0 ? 1 : -1),
      phase: rand() * TAU,
      spinBoost: 0,
      scale,
    };
    mesh.userData.crystalIndex = i;
    group.add(mesh);
    crystals.push(item);
    interactiveObjects.push(mesh);
  }

  // Luminous 3D floating stardust spheres across the lavender sky
  const dustCount = scaledCount(100, profile.particleScale, 44);
  const dustGeo = new T.IcosahedronGeometry(0.036, 0);
  const dustMat = new T.MeshBasicMaterial({
    color: 0xffffff,
  });
  const dustMesh = new T.InstancedMesh(dustGeo, dustMat, dustCount);
  dustMesh.frustumCulled = false;
  const dustData = Array.from({ length: dustCount }, () => ({
    x: (rand() - 0.5) * 8.5,
    y: (rand() - 0.5) * 5.6,
    z: -2.2 + rand() * 2.8,
    phase: rand() * TAU,
    speed: 0.4 + rand() * 0.8,
    size: 0.45 + rand() * 1.25,
    ox: 0,
    oy: 0,
  }));
  const paletteColors = [
    new T.Color("#ffffff"),
    new T.Color("#e4d0ff"),
    new T.Color("#ffd6ee"),
    new T.Color("#c4a8ff"),
  ];
  for (let i = 0; i < dustCount; i++) {
    dustMesh.setColorAt(i, paletteColors[i % paletteColors.length]);
  }
  dustMesh.instanceColor!.needsUpdate = true;
  group.add(dustMesh);

  // Subtle iridescent orbital halo ring framing the grape
  const ringSegs = Math.max(40, Math.round(72 * profile.detailScale));
  const ringGeo = new T.TorusGeometry(1.56, 0.011, 8, ringSegs);
  const ringMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x9b6eff,
    emissiveIntensity: 0.35,
    roughness: 0.15,
    metalness: 0.7,
    transparent: true,
    opacity: 0.45,
  });
  const haloRing = new T.Mesh(ringGeo, ringMat);
  haloRing.position.z = -0.55;
  group.add(haloRing);

  // Interactive burst sparkles on click/tap
  const burstCount = scaledCount(68, profile.particleScale, 32);
  const burstGeo = createStarGeometry(0.08, 0.025, 4, 0.02, 0.005);
  const burstMat = new T.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
  });
  const burstMesh = new T.InstancedMesh(burstGeo, burstMat, burstCount);
  burstMesh.frustumCulled = false;
  const bursts: BurstParticle[] = Array.from({ length: burstCount }, () => ({
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 1,
    size: 0,
  }));
  for (let i = 0; i < burstCount; i++) {
    burstMesh.setColorAt(i, paletteColors[i % paletteColors.length]);
  }
  burstMesh.instanceColor!.needsUpdate = true;
  group.add(burstMesh);

  const dummy = new T.Object3D();
  let burstCursor = 0;
  let orbitAngleOffset = 0;
  let pulseWave = 0;
  let enterScale = 1;

  function spawnBurst(lx: number, ly: number, count: number, speedScale = 1) {
    for (let i = 0; i < count; i++) {
      const p = bursts[burstCursor++ % burstCount];
      const a = Math.random() * TAU;
      const elev = (Math.random() - 0.5) * 1.4;
      const spd = (1.1 + Math.random() * 2.4) * speedScale;
      p.x = lx;
      p.y = ly;
      p.z = 0.25 + (Math.random() - 0.5) * 0.4;
      p.vx = Math.cos(a) * spd;
      p.vy = Math.sin(a) * spd;
      p.vz = elev * spd * 0.7;
      p.life = 1;
      p.maxLife = 0.8 + Math.random() * 0.65;
      p.size = 0.65 + Math.random() * 0.95;
    }
  }

  return {
    id: 0,
    group,
    palette: {
      top: "#d9ccff",
      mid: "#efe5ff",
      bottom: "#dfcaff",
      halo: "#fffdf9",
      accent: "#ffdaed",
      dark: false,
      shaderMode: 0,
    },
    hint: THEME_HINTS[0],
    sound: "sparkle",
    interactiveObjects,
    onEnter() {
      enterScale = 0.86;
      pulseWave = 0.45;
    },
    onInteract(lx, ly, hit) {
      pulseWave = 1;
      spawnBurst(lx, ly, 26, 1);
      if (hit && typeof hit.userData.crystalIndex === "number") {
        crystals[hit.userData.crystalIndex].spinBoost = 9.5;
      } else {
        for (const c of crystals) {
          const dist = Math.hypot(c.mesh.position.x - lx, c.mesh.position.y - ly);
          if (dist < 2.1) c.spinBoost = Math.max(c.spinBoost, 6.5 * (1 - dist / 2.1));
        }
      }
    },
    onCelebrate() {
      pulseWave = 1.4;
      spawnBurst(0, 0, 56, 1.55);
      for (const c of crystals) c.spinBoost = 10;
    },
    update(f: WorldFrame) {
      enterScale += (1 - enterScale) * Math.min(1, f.dt * 7);
      group.scale.setScalar(enterScale);

      const motionScale = f.still ? 0 : 1;
      orbitAngleOffset += (f.dragX * 0.22 + f.charge * 0.9) * f.dt;
      pulseWave = Math.max(0, pulseWave - f.dt * 1.4);

      // Gentle 3D tilt of the constellation ring toward pointer
      haloRing.rotation.x = 0.35 + f.pointerY * 0.28 + Math.sin(f.t * 0.45) * 0.08 * motionScale;
      haloRing.rotation.y = f.pointerX * 0.34 + orbitAngleOffset * 0.5;
      haloRing.scale.setScalar(1 + pulseWave * 0.14 + f.charge * 0.12);
      ringMat.opacity = 0.35 + pulseWave * 0.35 + f.charge * 0.2;

      for (let i = 0; i < crystals.length; i++) {
        const c = crystals[i];
        c.spinBoost *= Math.exp(-2.8 * f.dt);
        const a = c.baseAngle + f.t * c.speed * motionScale + orbitAngleOffset * 0.65;
        const r = c.orbitR + Math.sin(f.t * 0.9 + c.phase) * 0.12 * motionScale + pulseWave * 0.18 + f.charge * 0.2;
        const tx = Math.cos(a) * r;
        const ty = Math.sin(a) * r * 0.72 + Math.sin(f.t * 1.15 + c.phase) * 0.15 * motionScale;

        // Magnetic cursor attraction/repulsion in 3D space
        const dx = tx - f.localPointerX;
        const dy = ty - f.localPointerY;
        const dist = Math.hypot(dx, dy);
        const push = dist < 1.35 && dist > 0.001 ? (1 - dist / 1.35) * 0.32 : 0;

        c.mesh.position.set(
          tx + (dx / (dist || 1)) * push,
          ty + (dy / (dist || 1)) * push,
          c.baseZ + Math.cos(a) * 0.45 + push * 0.6,
        );
        c.mesh.rotation.x = f.t * 0.55 * motionScale + c.phase + f.pointerY * 0.5;
        c.mesh.rotation.y = f.t * 0.72 * motionScale + c.spinBoost * 0.4 + f.pointerX * 0.6;
        c.mesh.rotation.z = Math.sin(f.t * 0.4 + c.phase) * 0.3;
        c.mesh.scale.setScalar(c.scale * (1 + Math.min(0.45, c.spinBoost * 0.045)));
      }

      // Floating stardust with soft magnetic cursor wake
      for (let i = 0; i < dustCount; i++) {
        const d = dustData[i];
        const bx = d.x + Math.sin(f.t * d.speed * 0.5 + d.phase) * 0.22 * motionScale;
        const by = d.y + Math.cos(f.t * d.speed * 0.45 + d.phase) * 0.22 * motionScale;
        const dx = bx - f.localPointerX;
        const dy = by - f.localPointerY;
        const dist = Math.hypot(dx, dy);
        if (dist < 1.5 && dist > 0.001) {
          const force = (1 - dist / 1.5) * 0.55;
          d.ox += ((dx / dist) * force - d.ox) * Math.min(1, f.dt * 6);
          d.oy += ((dy / dist) * force - d.oy) * Math.min(1, f.dt * 6);
        } else {
          d.ox *= Math.exp(-3 * f.dt);
          d.oy *= Math.exp(-3 * f.dt);
        }
        const twinkle = 0.75 + 0.25 * Math.sin(f.t * (1.5 + d.speed) + d.phase) * motionScale;
        dummy.position.set(bx + d.ox, by + d.oy, d.z);
        dummy.rotation.set(f.t * 0.4 + d.phase, d.phase, 0);
        dummy.scale.setScalar(d.size * twinkle);
        dummy.updateMatrix();
        dustMesh.setMatrixAt(i, dummy.matrix);
      }
      dustMesh.instanceMatrix.needsUpdate = true;

      // Update click-spawned sparkle bursts
      let anyBurst = false;
      for (let i = 0; i < burstCount; i++) {
        const p = bursts[i];
        if (p.life > 0) {
          anyBurst = true;
          p.life = Math.max(0, p.life - f.dt / p.maxLife);
          p.x += p.vx * f.dt;
          p.y += p.vy * f.dt;
          p.z += p.vz * f.dt;
          p.vx *= Math.exp(-2.4 * f.dt);
          p.vy *= Math.exp(-2.4 * f.dt);
          p.vz *= Math.exp(-2.4 * f.dt);
          const s = p.size * Math.sin(p.life * Math.PI);
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(p.life * 4, p.life * 6, i);
          dummy.scale.setScalar(Math.max(0.0001, s));
        } else {
          dummy.position.set(0, 0, -50);
          dummy.scale.setScalar(0.0001);
        }
        dummy.updateMatrix();
        burstMesh.setMatrixAt(i, dummy.matrix);
      }
      burstMesh.visible = anyBurst;
      if (anyBurst) burstMesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      disposeGroup(group);
    },
  };
}
