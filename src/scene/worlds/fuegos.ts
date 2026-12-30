import * as T from "three";
import { THEME_HINTS, type ThemeWorld, type WorldFrame } from "../backdropTypes";
import { scaledCount, type PerformanceProfile } from "../performance";
import { disposeGroup, mulberry32, TAU } from "./helpers";

interface Spark {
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

interface Rocket {
  active: boolean;
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  vx: number;
  vy: number;
  vz: number;
  colorIdx: number;
  ring: boolean;
}

const FIREWORK_HEX = [
  "#ff8fb8",
  "#7be8ff",
  "#ffdc7a",
  "#d5a2ff",
  "#7bffbe",
  "#ffaa6b",
];

export function createFuegosWorld(profile: PerformanceProfile): ThemeWorld {
  const group = new T.Group();
  const rand = mulberry32(20275);
  const interactiveObjects: T.Object3D[] = [];

  const paletteColors = FIREWORK_HEX.map((hex) => new T.Color(hex));
  const sparklerColor = new T.Color("#ffe49e");
  const tailColor = new T.Color("#ffdf94");

  // Deep 3D starry night sky behind the fireworks
  const starCount = scaledCount(120, profile.particleScale, 52);
  const starGeo = new T.OctahedronGeometry(0.024, 0);
  const starMat = new T.MeshBasicMaterial({ color: 0xeef2ff });
  const starMesh = new T.InstancedMesh(starGeo, starMat, starCount);
  starMesh.frustumCulled = false;
  const stars = Array.from({ length: starCount }, () => ({
    x: (rand() - 0.5) * 10.5,
    y: (rand() - 0.5) * 6.5,
    z: -3.2 + rand() * 2.1,
    phase: rand() * TAU,
    speed: 0.6 + rand() * 1.1,
    size: 0.45 + rand() * 1.15,
  }));
  group.add(starMesh);

  // Volumetric 3D firework sparks & cursor sparkler (bengala) particles
  const sparkCount = scaledCount(420, profile.particleScale, 180);
  const sparkGeo = new T.OctahedronGeometry(0.036, 0);
  const sparkMat = new T.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const sparkMesh = new T.InstancedMesh(sparkGeo, sparkMat, sparkCount);
  sparkMesh.frustumCulled = false;

  const sparks: Spark[] = Array.from({ length: sparkCount }, () => ({
    x: 0,
    y: 0,
    z: -50,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 1,
    size: 0,
  }));
  const defaultColor = new T.Color("#ffffff");
  for (let i = 0; i < sparkCount; i++) {
    sparkMesh.setColorAt(i, defaultColor);
  }
  sparkMesh.instanceColor!.needsUpdate = true;
  group.add(sparkMesh);

  // Glowing rocket heads
  const rocketCount = 6;
  const rocketGeo = new T.OctahedronGeometry(0.052, 1);
  const rocketMat = new T.MeshBasicMaterial({
    color: 0xfff3c4,
    blending: T.AdditiveBlending,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const rocketMesh = new T.InstancedMesh(rocketGeo, rocketMat, rocketCount);
  rocketMesh.frustumCulled = false;
  const rockets: Rocket[] = Array.from({ length: rocketCount }, () => ({
    active: false,
    x: 0,
    y: 0,
    z: 0,
    tx: 0,
    ty: 0,
    tz: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    colorIdx: 0,
    ring: false,
  }));
  group.add(rocketMesh);

  const dummy = new T.Object3D();
  const dirVec = new T.Vector3();
  const upVec = new T.Vector3(0, 1, 0);
  const quat = new T.Quaternion();
  let sparkCursor = 0;
  let rocketCursor = 0;
  let colorCursor = 0;
  let autoTimer = 0.2;
  let bengalaAccum = 0;
  let enterScale = 1;
  let colorDirty = false;

  const burstBaseCount = scaledCount(58, profile.particleScale, 28);
  const ringBaseCount = scaledCount(46, profile.particleScale, 24);

  function allocateSpark(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxLife: number,
    size: number,
    color: T.Color,
  ) {
    const idx = sparkCursor++ % sparkCount;
    const s = sparks[idx];
    s.x = x;
    s.y = y;
    s.z = z;
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;
    s.life = 1;
    s.maxLife = maxLife;
    s.size = size;
    sparkMesh.setColorAt(idx, color);
    colorDirty = true;
  }

  function explodeFirework(cx: number, cy: number, cz: number, colorIdx: number, ringMode: boolean, scale = 1) {
    const count = ringMode ? ringBaseCount : burstBaseCount;
    const primary = paletteColors[colorIdx % paletteColors.length];
    const secondary = paletteColors[(colorIdx + 2) % paletteColors.length];
    for (let i = 0; i < count; i++) {
      let vx: number, vy: number, vz: number;
      if (ringMode) {
        const a = (i / count) * TAU;
        const spd = (1.85 + Math.random() * 0.45) * scale;
        vx = Math.cos(a) * spd;
        vy = Math.sin(a) * spd;
        vz = (Math.random() - 0.5) * 0.75 * scale;
      } else {
        // Fibonacci-like 3D spherical burst
        const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
        const theta = Math.PI * (1 + Math.sqrt(5)) * i + Math.random() * 0.25;
        const spd = (1.2 + Math.random() * 1.45) * scale;
        vx = Math.sin(phi) * Math.cos(theta) * spd;
        vy = Math.cos(phi) * spd;
        vz = Math.sin(phi) * Math.sin(theta) * spd;
      }
      allocateSpark(
        cx,
        cy,
        cz,
        vx,
        vy,
        vz,
        1.15 + Math.random() * 0.75,
        (0.75 + Math.random() * 0.85) * scale,
        i % 5 === 0 ? secondary : primary,
      );
    }
  }

  function launchRocket(tx: number, ty: number, immediate = false, scale = 1) {
    const colorIdx = colorCursor++ % paletteColors.length;
    const tz = -0.55 + (Math.random() - 0.5) * 0.85;
    if (immediate) {
      explodeFirework(tx, ty, tz, colorIdx, Math.random() > 0.68, scale);
      return;
    }
    const r = rockets[rocketCursor++ % rocketCount];
    r.active = true;
    r.x = tx * 0.55 + (Math.random() - 0.5) * 0.5;
    r.y = -2.45;
    r.z = tz;
    r.tx = tx;
    r.ty = ty;
    r.tz = tz;
    const travelTime = 0.42;
    r.vx = (tx - r.x) / travelTime;
    r.vy = (ty - r.y) / travelTime;
    r.vz = 0;
    r.colorIdx = colorIdx;
    r.ring = Math.random() > 0.62;
  }

  // Pre-seed 3 gentle bursts around the grape so frame 1 looks rich immediately
  const initialSpots: Array<[number, number]> = [
    [-1.55, 0.78],
    [1.62, 0.52],
    [-1.42, -0.75],
  ];

  return {
    id: 5,
    group,
    palette: {
      top: "#070c2b",
      mid: "#1e1f52",
      bottom: "#0d0a24",
      halo: "#6c58c9",
      accent: "#7be8ff",
      dark: true,
      shaderMode: 2,
    },
    hint: THEME_HINTS[5],
    sound: "firework",
    interactiveObjects,
    onEnter() {
      enterScale = 0.9;
      autoTimer = 0.65;
      initialSpots.forEach(([x, y], idx) => {
        explodeFirework(x, y, -0.5, idx, idx === 1, 0.9);
      });
    },
    onInteract(lx, ly) {
      launchRocket(lx, ly, false, 1.15);
    },
    onCelebrate() {
      const spots: Array<[number, number]> = [
        [-1.6, 0.95],
        [1.65, 0.85],
        [0, 1.35],
        [-1.4, -0.5],
        [1.45, -0.45],
      ];
      spots.forEach(([x, y]) => launchRocket(x, y, true, 1.25));
    },
    update(f: WorldFrame) {
      enterScale += (1 - enterScale) * Math.min(1, f.dt * 7);
      group.scale.setScalar(enterScale);
      const motion = f.still ? 0 : 1;

      // Gentle ambient fireworks cadence (~every 1.25s on lite, 1.05s on desktop)
      if (!f.still) {
        autoTimer -= f.dt * (1 + f.charge * 1.8);
        if (autoTimer <= 0) {
          autoTimer = (profile.tier === "lite" ? 1.35 : 1.05) + Math.random() * 0.65;
          const side = Math.random() > 0.5 ? 1 : -1;
          const tx = side * (1.28 + Math.random() * 1.75);
          const ty = (Math.random() - 0.32) * 2.15;
          launchRocket(tx, ty, false, 0.95);
        }

        // Interactive cursor sparkler (bengala) trail when pointer moves
        const pSpeed = Math.hypot(f.pointerVX, f.pointerVY);
        if (pSpeed > 0.08) {
          bengalaAccum += f.dt * Math.min(profile.tier === "lite" ? 16 : 32, pSpeed * 22);
          while (bengalaAccum >= 1) {
            bengalaAccum -= 1;
            allocateSpark(
              f.localPointerX + (Math.random() - 0.5) * 0.06,
              f.localPointerY + (Math.random() - 0.5) * 0.06,
              0.25,
              (Math.random() - 0.5) * 0.9,
              (Math.random() - 0.5) * 0.9,
              (Math.random() - 0.5) * 0.6,
              0.42 + Math.random() * 0.28,
              0.52 + Math.random() * 0.45,
              sparklerColor,
            );
          }
        }
      }

      // Twinkling 3D stars with subtle parallax
      for (let i = 0; i < starCount; i++) {
        const st = stars[i];
        const tw = 0.65 + 0.35 * Math.sin(f.t * st.speed + st.phase) * motion;
        dummy.position.set(
          st.x + f.pointerX * 0.22,
          st.y + f.pointerY * 0.16,
          st.z,
        );
        dummy.rotation.set(0, f.t * 0.3 * motion, st.phase);
        dummy.scale.setScalar(st.size * tw);
        dummy.updateMatrix();
        starMesh.setMatrixAt(i, dummy.matrix);
      }
      starMesh.instanceMatrix.needsUpdate = true;

      // Update climbing rockets
      let anyRocket = false;
      for (let i = 0; i < rocketCount; i++) {
        const r = rockets[i];
        if (r.active) {
          anyRocket = true;
          r.x += r.vx * f.dt;
          r.y += r.vy * f.dt;
          // Emit soft rocket tail ember
          if (Math.random() < (profile.tier === "lite" ? 0.35 : 0.55)) {
            allocateSpark(
              r.x,
              r.y,
              r.z,
              (Math.random() - 0.5) * 0.35,
              -0.8,
              (Math.random() - 0.5) * 0.35,
              0.3,
              0.45,
              tailColor,
            );
          }
          if (r.y >= r.ty) {
            r.active = false;
            explodeFirework(r.tx, r.ty, r.tz, r.colorIdx, r.ring, 1.05);
          }
          dummy.position.set(r.x, r.y, r.z);
          dummy.scale.setScalar(1);
          dummy.rotation.set(0, 0, 0);
        } else {
          dummy.position.set(0, 0, -50);
          dummy.scale.setScalar(0.0001);
        }
        dummy.updateMatrix();
        rocketMesh.setMatrixAt(i, dummy.matrix);
      }
      rocketMesh.visible = anyRocket;
      if (anyRocket) rocketMesh.instanceMatrix.needsUpdate = true;

      if (colorDirty) {
        sparkMesh.instanceColor!.needsUpdate = true;
        colorDirty = false;
      }

      // Update 3D elongated glowing firework spark streaks
      for (let i = 0; i < sparkCount; i++) {
        const s = sparks[i];
        if (s.life > 0) {
          s.life = Math.max(0, s.life - f.dt / s.maxLife);
          s.vx *= Math.exp(-1.55 * f.dt);
          s.vy = s.vy * Math.exp(-1.35 * f.dt) - 1.15 * f.dt;
          s.vz *= Math.exp(-1.55 * f.dt);
          s.x += s.vx * f.dt;
          s.y += s.vy * f.dt;
          s.z += s.vz * f.dt;

          const speed = Math.hypot(s.vx, s.vy, s.vz);
          const fade = Math.pow(s.life, 0.72);
          dummy.position.set(s.x, s.y, s.z);
          if (speed > 0.05) {
            dirVec.set(s.vx, s.vy, s.vz).divideScalar(speed);
            quat.setFromUnitVectors(upVec, dirVec);
            dummy.quaternion.copy(quat);
          }
          const stretch = Math.min(4.8, 1 + speed * 1.45);
          const w = Math.max(0.0001, s.size * fade);
          dummy.scale.set(w * 0.65, w * stretch, w * 0.65);
        } else {
          dummy.position.set(0, 0, -50);
          dummy.scale.setScalar(0.0001);
        }
        dummy.updateMatrix();
        sparkMesh.setMatrixAt(i, dummy.matrix);
      }
      sparkMesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      disposeGroup(group);
    },
  };
}
