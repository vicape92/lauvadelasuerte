import * as T from "three";
import { THEME_HINTS, type ThemeWorld, type WorldFrame } from "../backdropTypes";
import { scaledCount, type PerformanceProfile } from "../performance";
import { createSnowflakeGeometry, disposeGroup, mulberry32, TAU } from "./helpers";

interface FlakeState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  size: number;
  phase: number;
}

export function createNieveWorld(profile: PerformanceProfile): ThemeWorld {
  const group = new T.Group();
  const rand = mulberry32(20276);
  const interactiveObjects: T.Object3D[] = [];

  // Sculpted true-3D beveled 6-fold crystalline snowflakes
  const flakeCount = scaledCount(48, profile.particleScale, 22);
  const flakeGeo = createSnowflakeGeometry(0.18);
  const flakeMat = new T.MeshStandardMaterial({
    color: 0xdffbff,
    emissive: 0x3b96b8,
    emissiveIntensity: 0.34,
    roughness: 0.16,
    metalness: 0.3,
    envMapIntensity: 1.35,
    transparent: true,
    opacity: 0.92,
  });
  const flakeMesh = new T.InstancedMesh(flakeGeo, flakeMat, flakeCount);
  flakeMesh.frustumCulled = false;

  const flakes: FlakeState[] = Array.from({ length: flakeCount }, (_, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    return {
      x: side * (0.95 + rand() * 3.2),
      y: (rand() - 0.5) * 5.2,
      z: -1.8 + rand() * 2.5,
      vx: 0,
      vy: -(0.22 + rand() * 0.32),
      vz: 0,
      rx: rand() * TAU,
      ry: rand() * TAU,
      rz: rand() * TAU,
      vrx: (rand() - 0.5) * 0.9,
      vry: (rand() - 0.5) * 1.1,
      vrz: (rand() - 0.5) * 0.8,
      size: 0.45 + rand() * 1.05,
      phase: rand() * TAU,
    };
  });
  group.add(flakeMesh);

  // Fine soft 3D snow flurry motes drifting across deep winter space
  const flurryCount = scaledCount(130, profile.particleScale, 56);
  const flurryGeo = new T.OctahedronGeometry(0.028, 0);
  const flurryMat = new T.MeshBasicMaterial({
    color: 0xe6fbff,
    transparent: true,
    opacity: 0.82,
  });
  const flurryMesh = new T.InstancedMesh(flurryGeo, flurryMat, flurryCount);
  flurryMesh.frustumCulled = false;
  const flurries = Array.from({ length: flurryCount }, () => ({
    x: (rand() - 0.5) * 9.0,
    y: (rand() - 0.5) * 5.8,
    z: -2.4 + rand() * 3.0,
    vx: 0,
    vy: -(0.26 + rand() * 0.42),
    size: 0.4 + rand() * 1.05,
    phase: rand() * TAU,
  }));
  group.add(flurryMesh);

  // Larger faceted 3D Arctic ice crystals framing the grape (directly raycastable!)
  const iceGeo = new T.OctahedronGeometry(0.16, 0);
  iceGeo.scale(0.65, 1.5, 0.65);
  const iceMat = new T.MeshStandardMaterial({
    color: 0xbaf6ff,
    emissive: 0x1d799c,
    emissiveIntensity: 0.3,
    roughness: 0.12,
    metalness: 0.25,
    envMapIntensity: 1.4,
    transparent: true,
    opacity: 0.84,
  });
  const crystalTotal = profile.tier === "lite" ? 6 : 8;
  const iceCrystals = Array.from({ length: crystalTotal }, (_, i) => {
    const a = (i / crystalTotal) * TAU + 0.35;
    const r = 1.6 + (i % 2) * 0.45;
    const mesh = new T.Mesh(iceGeo, iceMat);
    mesh.position.set(Math.cos(a) * r, Math.sin(a) * r * 0.78, -0.55 + (i % 3) * 0.25);
    mesh.scale.setScalar(0.75 + (i % 3) * 0.24);
    group.add(mesh);
    interactiveObjects.push(mesh);
    return { mesh, a, r, baseZ: mesh.position.z, phase: rand() * TAU, spin: 0 };
  });

  // Expanding frost-glint shockwave ring when shaking the snow globe
  const frostRingMat = new T.MeshBasicMaterial({
    color: 0xbef8ff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const frostRing = new T.Mesh(new T.TorusGeometry(0.95, 0.018, 6, 48), frostRingMat);
  frostRing.position.z = 0.05;
  group.add(frostRing);

  const dummy = new T.Object3D();
  let swirlEnergy = 0;
  let frostWaveAge = 99;
  let enterScale = 1;

  function triggerSnowSwirl(lx: number, ly: number, strength = 1) {
    swirlEnergy = Math.min(2.6, swirlEnergy + 1.45 * strength);
    frostWaveAge = 0;
    frostRing.position.set(lx * 0.55, ly * 0.55, 0.08);

    // Lift & swirl snowflakes upward like shaking a real snow globe
    for (const fl of flakes) {
      const dx = fl.x - lx;
      const dy = fl.y - ly;
      const dist = Math.hypot(dx, dy) + 0.4;
      const lift = (1.65 / Math.sqrt(dist)) * strength;
      fl.vx += (-dy / dist) * lift * 1.4 + (Math.random() - 0.5) * 0.9 * strength;
      fl.vy += lift * 1.85 + 0.65 * strength;
      fl.vrx += (Math.random() - 0.5) * 6 * strength;
      fl.vry += (Math.random() - 0.5) * 6 * strength;
    }
    for (const fl of flurries) {
      fl.vx += (Math.random() - 0.5) * 2.4 * strength;
      fl.vy += (1.2 + Math.random() * 1.8) * strength;
    }
    for (const ic of iceCrystals) ic.spin = 7.5 * strength;
  }

  return {
    id: 6,
    group,
    palette: {
      top: "#042133",
      mid: "#124b64",
      bottom: "#05192e",
      halo: "#3aa6c9",
      accent: "#72f5e6",
      dark: true,
      shaderMode: 3,
    },
    hint: THEME_HINTS[6],
    sound: "frost",
    interactiveObjects,
    onEnter() {
      enterScale = 0.88;
      swirlEnergy = 0.5;
    },
    onInteract(lx, ly) {
      triggerSnowSwirl(lx, ly, 1.0);
    },
    onCelebrate() {
      triggerSnowSwirl(0, 0, 1.6);
    },
    update(f: WorldFrame) {
      enterScale += (1 - enterScale) * Math.min(1, f.dt * 7);
      group.scale.setScalar(enterScale);
      const motion = f.still ? 0 : 1;

      swirlEnergy *= Math.exp(-1.5 * f.dt);

      const breezeX = f.pointerVX * 0.65 + f.dragX * 0.75 + Math.sin(f.t * 0.45) * 0.25 * motion;

      // Update sculpted 3D crystalline snowflakes
      for (let i = 0; i < flakeCount; i++) {
        const fl = flakes[i];
        if (!f.still || swirlEnergy > 0.08) {
          // Local cursor snow-globe breeze push
          const dx = fl.x - f.localPointerX;
          const dy = fl.y - f.localPointerY;
          const dist = Math.hypot(dx, dy);
          if (dist < 1.5 && dist > 0.01) {
            const w = (1 - dist / 1.5) * 3.2 * f.dt;
            fl.vx += ((dx / dist) * 1.1 + f.pointerVX * 0.7) * w;
            fl.vy += ((dy / dist) * 0.8 + f.pointerVY * 0.7) * w;
          }

          const targetVy = -(0.24 + (i % 5) * 0.055) * motion;
          const sway = Math.sin(f.t * 1.1 + fl.phase) * 0.28 * motion + breezeX * 0.45;
          fl.vx += (sway - fl.vx) * Math.min(1, f.dt * 1.9);
          fl.vy += (targetVy - fl.vy) * Math.min(1, f.dt * 1.4);

          fl.x += fl.vx * f.dt;
          fl.y += fl.vy * f.dt;
          fl.rx += fl.vrx * f.dt * (motion || 1);
          fl.ry += fl.vry * f.dt * (motion || 1);
          fl.rz += fl.vrz * f.dt * (motion || 1);
          fl.vrx *= Math.exp(-0.9 * f.dt);
          fl.vry *= Math.exp(-0.9 * f.dt);

          if (fl.y < -2.9) {
            fl.y = 2.9;
            fl.x = (rand() - 0.5) * 7.8;
          } else if (fl.y > 3.2) {
            fl.y = -2.7;
          }
          if (fl.x < -4.4) fl.x = 4.4;
          if (fl.x > 4.4) fl.x = -4.4;
        }

        dummy.position.set(fl.x, fl.y, fl.z);
        dummy.rotation.set(fl.rx, fl.ry, fl.rz);
        dummy.scale.setScalar(fl.size);
        dummy.updateMatrix();
        flakeMesh.setMatrixAt(i, dummy.matrix);
      }
      flakeMesh.instanceMatrix.needsUpdate = true;

      // Update fine 3D snow flurries
      for (let i = 0; i < flurryCount; i++) {
        const fl = flurries[i];
        if (!f.still || swirlEnergy > 0.08) {
          const sway = Math.cos(f.t * 1.3 + fl.phase) * 0.35 * motion + breezeX * 0.5;
          fl.vx += (sway - fl.vx) * Math.min(1, f.dt * 2.2);
          fl.vy += (-(0.32 + (i % 4) * 0.08) * motion - fl.vy) * Math.min(1, f.dt * 1.6);
          fl.x += fl.vx * f.dt;
          fl.y += fl.vy * f.dt;
          if (fl.y < -2.95) {
            fl.y = 2.95;
            fl.x = (rand() - 0.5) * 8.6;
          } else if (fl.y > 3.1) {
            fl.y = -2.8;
          }
          if (fl.x < -4.6) fl.x = 4.6;
          if (fl.x > 4.6) fl.x = -4.6;
        }
        dummy.position.set(fl.x, fl.y, fl.z);
        dummy.rotation.set(0, fl.phase + f.t * 0.4 * motion, 0);
        dummy.scale.setScalar(fl.size);
        dummy.updateMatrix();
        flurryMesh.setMatrixAt(i, dummy.matrix);
      }
      flurryMesh.instanceMatrix.needsUpdate = true;

      // Orbiting faceted Arctic ice crystals
      for (const ic of iceCrystals) {
        ic.spin *= Math.exp(-2.4 * f.dt);
        const a = ic.a + f.t * 0.14 * motion + swirlEnergy * 0.16 + f.charge * 0.4;
        ic.mesh.position.set(
          Math.cos(a) * ic.r + f.pointerX * 0.18,
          Math.sin(a) * ic.r * 0.78 + Math.sin(f.t * 0.9 + ic.phase) * 0.12 * motion,
          ic.baseZ,
        );
        ic.mesh.rotation.set(
          f.t * 0.45 * motion + ic.phase + f.pointerY * 0.4,
          f.t * 0.65 * motion + ic.spin,
          Math.sin(f.t * 0.4 + ic.phase) * 0.25,
        );
      }

      // Expanding frost shockwave ring
      if (frostWaveAge < 0.95) {
        frostWaveAge += f.dt;
        const p = Math.min(1, frostWaveAge / 0.95);
        frostRing.scale.setScalar(0.35 + p * 2.2);
        frostRingMat.opacity = (1 - p) * 0.55;
      } else {
        frostRingMat.opacity = 0;
      }
    },
    dispose() {
      disposeGroup(group);
    },
  };
}
