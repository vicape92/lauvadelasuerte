import * as T from "three";
import { THEME_HINTS, type ThemeWorld, type WorldFrame } from "../backdropTypes";
import { scaledCount, type PerformanceProfile } from "../performance";
import {
  createHeartGeometry,
  createStarGeometry,
  disposeGroup,
  mulberry32,
  TAU,
} from "./helpers";

interface OrbitHeart {
  mesh: T.Mesh;
  baseAngle: number;
  orbitR: number;
  baseY: number;
  baseZ: number;
  speed: number;
  phase: number;
  pulseBoost: number;
  spinBoost: number;
  scale: number;
}

interface FloatingHeart {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  rx: number;
  ry: number;
  rz: number;
  phase: number;
  size: number;
}

interface BurstHeart {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  rotSpeed: number;
}

export function createAmorWorld(profile: PerformanceProfile): ThemeWorld {
  const group = new T.Group();
  const rand = mulberry32(20277);
  const interactiveObjects: T.Object3D[] = [];

  // Shared glossy romantic PBR materials (ruby passion, rose quartz, rose gold)
  const rubyMat = new T.MeshStandardMaterial({
    color: 0xe6194b,
    emissive: 0x8a0829,
    emissiveIntensity: 0.28,
    roughness: 0.14,
    metalness: 0.26,
    envMapIntensity: 1.4,
  });

  const roseQuartzMat = new T.MeshStandardMaterial({
    color: 0xff8db1,
    emissive: 0xc23468,
    emissiveIntensity: 0.22,
    roughness: 0.18,
    metalness: 0.24,
    envMapIntensity: 1.32,
  });

  const roseGoldMat = new T.MeshStandardMaterial({
    color: 0xffc7b5,
    emissive: 0xa8473c,
    emissiveIntensity: 0.24,
    roughness: 0.16,
    metalness: 0.78,
    envMapIntensity: 1.4,
  });

  const heroHeartGeo = createHeartGeometry(0.2, profile.detailScale);
  const starGeo = createStarGeometry(0.11, 0.036, 4, 0.032, 0.01);

  // Orbiting sculpted 3D hearts & rose-gold sparkles framing the grape (raycastable!)
  const orbitHearts: OrbitHeart[] = [];
  const totalHeroes = scaledCount(14, profile.particleScale, 8);
  const heroMats = [rubyMat, roseQuartzMat, roseGoldMat];
  for (let i = 0; i < totalHeroes; i++) {
    const isAccentStar = i % 4 === 3;
    const mat = isAccentStar ? roseGoldMat : heroMats[i % heroMats.length];
    const mesh = new T.Mesh(isAccentStar ? starGeo : heroHeartGeo, mat);
    const angle = (i / totalHeroes) * TAU + (rand() - 0.5) * 0.2;
    const orbitR = 1.48 + (i % 3) * 0.36 + rand() * 0.42;
    const scale = (isAccentStar ? 0.85 : 0.78) + rand() * 0.52;
    mesh.scale.setScalar(scale);
    const item: OrbitHeart = {
      mesh,
      baseAngle: angle,
      orbitR,
      baseY: (rand() - 0.5) * 0.65,
      baseZ: -0.75 + (rand() - 0.5) * 1.1,
      speed: (0.12 + rand() * 0.18) * (i % 2 === 0 ? 1 : -1),
      phase: rand() * TAU,
      pulseBoost: 0,
      spinBoost: 0,
      scale,
    };
    mesh.userData.heartIndex = i;
    group.add(mesh);
    orbitHearts.push(item);
    interactiveObjects.push(mesh);
  }

  // Delicate metallic rose-gold halo ring framing the grape
  const ringSegs = Math.max(40, Math.round(72 * profile.detailScale));
  const ringGeo = new T.TorusGeometry(1.52, 0.012, 8, ringSegs);
  const ringMat = new T.MeshStandardMaterial({
    color: 0xffd1c4,
    emissive: 0xe64572,
    emissiveIntensity: 0.3,
    roughness: 0.16,
    metalness: 0.82,
    transparent: true,
    opacity: 0.48,
  });
  const haloRing = new T.Mesh(ringGeo, ringMat);
  haloRing.position.z = -0.58;
  group.add(haloRing);

  // Gently rising mini 3D hearts drifting upward across the romantic scene
  const floatCount = scaledCount(38, profile.particleScale, 18);
  const miniHeartGeo = createHeartGeometry(0.085, Math.min(0.65, profile.detailScale));
  const floatMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x991840,
    emissiveIntensity: 0.22,
    roughness: 0.22,
    metalness: 0.2,
    envMapIntensity: 1.25,
  });
  const floatMesh = new T.InstancedMesh(miniHeartGeo, floatMat, floatCount);
  floatMesh.frustumCulled = false;

  const lovePalette = [
    new T.Color("#e81748"),
    new T.Color("#ff5c8a"),
    new T.Color("#ff9ebc"),
    new T.Color("#ffcab8"),
    new T.Color("#c91242"),
  ];
  for (let i = 0; i < floatCount; i++) {
    floatMesh.setColorAt(i, lovePalette[i % lovePalette.length]);
  }
  floatMesh.instanceColor!.needsUpdate = true;

  const floatHearts: FloatingHeart[] = Array.from({ length: floatCount }, (_, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    return {
      x: side * (0.9 + rand() * 3.1),
      y: (rand() - 0.5) * 5.2,
      z: -1.9 + rand() * 2.4,
      vx: 0,
      vy: 0.18 + rand() * 0.26,
      rx: (rand() - 0.5) * 0.5,
      ry: rand() * TAU,
      rz: (rand() - 0.5) * 0.4,
      phase: rand() * TAU,
      size: 0.55 + rand() * 0.85,
    };
  });
  group.add(floatMesh);

  // Soft warm rose-pearl bokeh stardust twinkling in the air
  const dustCount = scaledCount(70, profile.particleScale, 30);
  const dustGeo = new T.IcosahedronGeometry(0.032, 0);
  const dustMat = new T.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.82,
  });
  const dustMesh = new T.InstancedMesh(dustGeo, dustMat, dustCount);
  dustMesh.frustumCulled = false;
  const dustColors = [
    new T.Color("#ffffff"),
    new T.Color("#ffe3ec"),
    new T.Color("#ffd0df"),
    new T.Color("#ffe5c8"),
  ];
  for (let i = 0; i < dustCount; i++) {
    dustMesh.setColorAt(i, dustColors[i % dustColors.length]);
  }
  dustMesh.instanceColor!.needsUpdate = true;
  const dustData = Array.from({ length: dustCount }, () => ({
    x: (rand() - 0.5) * 8.4,
    y: (rand() - 0.5) * 5.4,
    z: -2.2 + rand() * 2.6,
    phase: rand() * TAU,
    speed: 0.35 + rand() * 0.7,
    size: 0.45 + rand() * 1.1,
  }));
  group.add(dustMesh);

  // Interactive burst of 3D hearts on click/tap & grape celebration
  const burstCount = scaledCount(56, profile.particleScale, 26);
  const burstMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xb8103c,
    emissiveIntensity: 0.32,
    roughness: 0.18,
    metalness: 0.25,
    transparent: true,
    opacity: 0.96,
  });
  const burstMesh = new T.InstancedMesh(miniHeartGeo, burstMat, burstCount);
  burstMesh.frustumCulled = false;
  for (let i = 0; i < burstCount; i++) {
    burstMesh.setColorAt(i, lovePalette[i % lovePalette.length]);
  }
  burstMesh.instanceColor!.needsUpdate = true;
  const bursts: BurstHeart[] = Array.from({ length: burstCount }, () => ({
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 1,
    size: 0,
    rotSpeed: 0,
  }));
  group.add(burstMesh);

  // Expanding warm rosy pulse ring on tap
  const waveMat = new T.MeshBasicMaterial({
    color: 0xff6b95,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const waveRing = new T.Mesh(new T.TorusGeometry(0.9, 0.016, 6, 48), waveMat);
  waveRing.position.z = 0.08;
  group.add(waveRing);

  const dummy = new T.Object3D();
  let burstCursor = 0;
  let orbitAngleOffset = 0;
  let lovePulse = 0;
  let waveAge = 99;
  let enterScale = 1;

  function spawnHeartBurst(lx: number, ly: number, count: number, speedScale = 1) {
    for (let i = 0; i < count; i++) {
      const p = bursts[burstCursor++ % burstCount];
      const a = Math.random() * TAU;
      const spd = (0.85 + Math.random() * 2.1) * speedScale;
      p.x = lx + (Math.random() - 0.5) * 0.22;
      p.y = ly + (Math.random() - 0.5) * 0.22;
      p.z = 0.2 + (Math.random() - 0.5) * 0.45;
      p.vx = Math.cos(a) * spd;
      p.vy = Math.sin(a) * spd + 0.85 * speedScale;
      p.vz = (Math.random() - 0.5) * 1.1;
      p.life = 1;
      p.maxLife = 0.95 + Math.random() * 0.7;
      p.size = 0.65 + Math.random() * 0.95;
      p.rotSpeed = (Math.random() - 0.5) * 5.2;
    }
  }

  return {
    id: 7,
    group,
    palette: {
      top: "#ffd3e2",
      mid: "#fff1f6",
      bottom: "#ffbfd6",
      halo: "#fffbfd",
      accent: "#ff7aa3",
      dark: false,
      shaderMode: 0,
    },
    hint: THEME_HINTS[7],
    sound: "love",
    interactiveObjects,
    onEnter() {
      enterScale = 0.86;
      lovePulse = 0.55;
      spawnHeartBurst(0, 0.1, 14, 0.85);
    },
    onInteract(lx, ly, hit) {
      lovePulse = 1.0;
      waveAge = 0;
      waveRing.position.set(lx * 0.6, ly * 0.6, 0.08);
      spawnHeartBurst(lx, ly, 22, 1.0);

      if (hit && typeof hit.userData.heartIndex === "number") {
        const target = orbitHearts[hit.userData.heartIndex];
        target.pulseBoost = 1.0;
        target.spinBoost = 8.5;
      } else {
        for (const h of orbitHearts) {
          const dist = Math.hypot(h.mesh.position.x - lx, h.mesh.position.y - ly);
          if (dist < 2.2) {
            const k = 1 - dist / 2.2;
            h.pulseBoost = Math.max(h.pulseBoost, 0.85 * k);
            h.spinBoost = Math.max(h.spinBoost, 5.5 * k);
          }
        }
      }
    },
    onCelebrate() {
      lovePulse = 1.45;
      waveAge = 0;
      waveRing.position.set(0, 0, 0.08);
      spawnHeartBurst(0, 0, 48, 1.45);
      for (const h of orbitHearts) {
        h.pulseBoost = 1.1;
        h.spinBoost = 9.0;
      }
    },
    update(f: WorldFrame) {
      enterScale += (1 - enterScale) * Math.min(1, f.dt * 7);
      group.scale.setScalar(enterScale);

      const motion = f.still ? 0 : 1;
      orbitAngleOffset += (f.dragX * 0.2 + f.charge * 0.85) * f.dt;
      lovePulse = Math.max(0, lovePulse - f.dt * 1.4);

      // Subtle rhythmic double-beat heartbeat curve (lub-dub)
      const beatPhase = (f.t * 0.92) % 1;
      const beat =
        motion *
        (Math.exp(-Math.pow((beatPhase - 0.14) / 0.06, 2)) * 0.08 +
          Math.exp(-Math.pow((beatPhase - 0.3) / 0.075, 2)) * 0.045);

      haloRing.rotation.x =
        0.32 + f.pointerY * 0.26 + Math.sin(f.t * 0.42) * 0.07 * motion;
      haloRing.rotation.y = f.pointerX * 0.32 + orbitAngleOffset * 0.45;
      haloRing.scale.setScalar(1 + beat * 0.65 + lovePulse * 0.13 + f.charge * 0.12);
      ringMat.opacity = 0.36 + lovePulse * 0.34 + f.charge * 0.2;

      // Sculpted 3D orbiting hearts
      for (let i = 0; i < orbitHearts.length; i++) {
        const h = orbitHearts[i];
        h.pulseBoost *= Math.exp(-3.2 * f.dt);
        h.spinBoost *= Math.exp(-2.8 * f.dt);

        const a = h.baseAngle + f.t * h.speed * motion + orbitAngleOffset * 0.6;
        const r =
          h.orbitR +
          Math.sin(f.t * 0.85 + h.phase) * 0.1 * motion +
          lovePulse * 0.16 +
          f.charge * 0.18;
        const tx = Math.cos(a) * r;
        const ty =
          Math.sin(a) * r * 0.78 +
          h.baseY * 0.2 +
          Math.sin(f.t * 1.1 + h.phase) * 0.12 * motion;

        const dx = tx - f.localPointerX;
        const dy = ty - f.localPointerY;
        const dist = Math.hypot(dx, dy);
        const push = dist < 1.35 && dist > 0.001 ? (1 - dist / 1.35) * 0.3 : 0;

        h.mesh.position.set(
          tx + (dx / (dist || 1)) * push,
          ty + (dy / (dist || 1)) * push,
          h.baseZ + Math.cos(a) * 0.4 + push * 0.5,
        );
        h.mesh.rotation.x = Math.sin(f.t * 0.55 + h.phase) * 0.22 * motion - f.pointerY * 0.35;
        h.mesh.rotation.y =
          Math.sin(f.t * 0.75 + h.phase) * 0.48 * motion +
          h.spinBoost * 0.45 +
          f.pointerX * 0.52;
        h.mesh.rotation.z = Math.sin(f.t * 0.48 + h.phase) * 0.18 * motion;
        h.mesh.scale.setScalar(
          h.scale * (1 + beat + h.pulseBoost * 0.34 + f.charge * 0.08),
        );
      }

      // Gently rising ambient 3D mini hearts
      const breezeX = f.pointerVX * 0.4 + f.dragX * 0.55;
      for (let i = 0; i < floatCount; i++) {
        const fh = floatHearts[i];
        if (!f.still || lovePulse > 0.05) {
          const dx = fh.x - f.localPointerX;
          const dy = fh.y - f.localPointerY;
          const dist = Math.hypot(dx, dy);
          if (dist < 1.4 && dist > 0.01) {
            const w = (1 - dist / 1.4) * 2.4 * f.dt;
            fh.vx += (dx / dist) * w;
            fh.vy += 0.7 * w;
          }
          const sway = Math.sin(f.t * 0.95 + fh.phase) * 0.24 * motion + breezeX * 0.35;
          const targetVy = (0.2 + (i % 5) * 0.045) * (motion || 0.25);
          fh.vx += (sway - fh.vx) * Math.min(1, f.dt * 2.0);
          fh.vy += (targetVy - fh.vy) * Math.min(1, f.dt * 1.6);
          fh.x += fh.vx * f.dt;
          fh.y += fh.vy * f.dt;
          fh.ry += (0.55 + (i % 3) * 0.2) * f.dt * motion;

          if (fh.y > 2.95) {
            fh.y = -2.9;
            fh.x = (rand() - 0.5) * 7.8;
          }
          if (fh.x < -4.4) fh.x = 4.4;
          if (fh.x > 4.4) fh.x = -4.4;
        }
        dummy.position.set(fh.x, fh.y, fh.z);
        dummy.rotation.set(fh.rx, fh.ry, fh.rz + Math.sin(f.t + fh.phase) * 0.14 * motion);
        dummy.scale.setScalar(fh.size * (1 + beat * 0.7));
        dummy.updateMatrix();
        floatMesh.setMatrixAt(i, dummy.matrix);
      }
      floatMesh.instanceMatrix.needsUpdate = true;

      // Twinkling warm rose-gold bokeh dust
      for (let i = 0; i < dustCount; i++) {
        const d = dustData[i];
        const bx = d.x + Math.sin(f.t * d.speed * 0.45 + d.phase) * 0.2 * motion;
        const by = d.y + Math.cos(f.t * d.speed * 0.4 + d.phase) * 0.2 * motion;
        const twinkle = 0.72 + 0.28 * Math.sin(f.t * (1.4 + d.speed) + d.phase) * motion;
        dummy.position.set(bx, by, d.z);
        dummy.rotation.set(d.phase, f.t * 0.3 * motion, 0);
        dummy.scale.setScalar(d.size * twinkle);
        dummy.updateMatrix();
        dustMesh.setMatrixAt(i, dummy.matrix);
      }
      dustMesh.instanceMatrix.needsUpdate = true;

      // Interactive tap / celebration heart bursts
      let anyBurst = false;
      for (let i = 0; i < burstCount; i++) {
        const p = bursts[i];
        if (p.life > 0) {
          anyBurst = true;
          p.life = Math.max(0, p.life - f.dt / p.maxLife);
          p.x += p.vx * f.dt;
          p.y += p.vy * f.dt;
          p.z += p.vz * f.dt;
          p.vx *= Math.exp(-2.1 * f.dt);
          p.vy = p.vy * Math.exp(-1.5 * f.dt) + 0.45 * f.dt;
          p.vz *= Math.exp(-2.1 * f.dt);
          const s = p.size * Math.sin(p.life * Math.PI);
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0.15, p.life * p.rotSpeed, Math.sin(p.life * 6 + i) * 0.25);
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

      // Expanding warm rosy pulse wave on tap
      if (waveAge < 0.85) {
        waveAge += f.dt;
        const p = Math.min(1, waveAge / 0.85);
        waveRing.scale.setScalar(0.32 + p * 2.1);
        waveMat.opacity = (1 - p) * 0.48;
      } else {
        waveMat.opacity = 0;
      }
    },
    dispose() {
      disposeGroup(group);
    },
  };
}
