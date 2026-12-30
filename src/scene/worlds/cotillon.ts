import * as T from "three";
import { THEME_HINTS, type ThemeWorld, type WorldFrame } from "../backdropTypes";
import { scaledCount, type PerformanceProfile } from "../performance";
import { disposeGroup, mulberry32, TAU } from "./helpers";

interface ConfettiPiece {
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
  w: number;
  h: number;
  phase: number;
}

export function createCotillonWorld(profile: PerformanceProfile): ThemeWorld {
  const group = new T.Group();
  const rand = mulberry32(20273);
  const interactiveObjects: T.Object3D[] = [];

  const palette = ["#ff578a", "#36c9bf", "#ffba36", "#8850ed", "#ff7db8"];

  // Sculpted 3D helical party streamers (serpentinas) framing both sides
  const streamerConfigs = [
    { side: -1, color: 0xdd2865, x: -1.52, z: -0.25, turns: 4.5, radius: 0.24, height: 2.35 },
    { side: 1, color: 0x643ae3, x: 1.52, z: -0.25, turns: 4.5, radius: 0.24, height: 2.35 },
    { side: -1, color: 0x36c9bf, x: -2.05, z: -0.85, turns: 3.8, radius: 0.19, height: 2.1 },
    { side: 1, color: 0xffba36, x: 2.05, z: -0.85, turns: 3.8, radius: 0.19, height: 2.1 },
  ];

  const tubeSegs = Math.max(40, Math.round(68 * profile.detailScale));
  const radialSegs = profile.tier === "lite" ? 5 : 7;

  const streamers = streamerConfigs.map((cfg, idx) => {
    const pts: T.Vector3[] = [];
    const steps = Math.max(36, Math.round(52 * profile.detailScale));
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const a = u * TAU * cfg.turns * cfg.side;
      const taper = 0.65 + 0.35 * Math.sin(u * Math.PI);
      pts.push(
        new T.Vector3(
          Math.cos(a) * cfg.radius * taper,
          (0.5 - u) * cfg.height,
          Math.sin(a) * cfg.radius * taper,
        ),
      );
    }
    const curve = new T.CatmullRomCurve3(pts);
    const tubeGeo = new T.TubeGeometry(curve, tubeSegs, 0.034, radialSegs, false);
    const mat = new T.MeshStandardMaterial({
      color: cfg.color,
      roughness: 0.22,
      metalness: 0.4,
      envMapIntensity: 1.3,
    });
    const mesh = new T.Mesh(tubeGeo, mat);
    mesh.position.set(cfg.x, 0, cfg.z);
    group.add(mesh);
    interactiveObjects.push(mesh);
    return {
      mesh,
      baseX: cfg.x,
      baseZ: cfg.z,
      side: cfg.side,
      springY: 0,
      springVel: 0,
      swayZ: 0,
      phase: idx * 1.4,
    };
  });

  // Glossy floating 3D festive party spheres / balloons in the outer depth
  const balloonSpecs = [
    { x: -2.4, y: 1.25, z: -1.45, r: 0.34, color: 0xff578a },
    { x: 2.45, y: 1.12, z: -1.35, r: 0.30, color: 0x36c9bf },
    { x: -2.2, y: -1.25, z: -1.25, r: 0.26, color: 0xffba36 },
    { x: 2.25, y: -1.18, z: -1.5, r: 0.32, color: 0x8850ed },
  ];
  const balloonSegW = profile.tier === "lite" ? 14 : 18;
  const balloonSegH = profile.tier === "lite" ? 10 : 14;
  const balloons = balloonSpecs.map((b, i) => {
    const geo = new T.SphereGeometry(b.r, balloonSegW, balloonSegH);
    geo.scale(1, 1.12, 1);
    const mat = new T.MeshStandardMaterial({
      color: b.color,
      roughness: 0.14,
      metalness: 0.28,
      envMapIntensity: 1.45,
    });
    const mesh = new T.Mesh(geo, mat);
    mesh.position.set(b.x, b.y, b.z);
    group.add(mesh);
    interactiveObjects.push(mesh);
    return { mesh, ...b, bounce: 0, phase: i * 1.7 };
  });

  // True 3D tumbling foil confetti ribbons with interactive physics
  const confettiCount = scaledCount(180, profile.particleScale, 78);
  const confettiGeo = new T.BoxGeometry(0.055, 0.12, 0.008);
  const confettiMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.22,
    metalness: 0.65,
  });
  const confettiMesh = new T.InstancedMesh(confettiGeo, confettiMat, confettiCount);
  confettiMesh.frustumCulled = false;

  const pieces: ConfettiPiece[] = Array.from({ length: confettiCount }, (_, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    return {
      x: side * (0.95 + rand() * 3.1),
      y: (rand() - 0.5) * 5.2,
      z: -1.6 + rand() * 2.4,
      vx: (rand() - 0.5) * 0.25,
      vy: -(0.35 + rand() * 0.55),
      vz: (rand() - 0.5) * 0.2,
      rx: rand() * TAU,
      ry: rand() * TAU,
      rz: rand() * TAU,
      vrx: (rand() - 0.5) * 4.5,
      vry: (rand() - 0.5) * 4.5,
      vrz: (rand() - 0.5) * 3.5,
      w: 0.75 + rand() * 0.85,
      h: 0.75 + rand() * 0.95,
      phase: rand() * TAU,
    };
  });
  const colorObj = new T.Color();
  for (let i = 0; i < confettiCount; i++) {
    confettiMesh.setColorAt(i, colorObj.set(palette[i % palette.length]));
  }
  confettiMesh.instanceColor!.needsUpdate = true;
  group.add(confettiMesh);

  const dummy = new T.Object3D();
  let cannonIdx = 0;
  let enterScale = 1;

  function fireConfettiCannon(lx: number, ly: number, count: number, power = 1) {
    for (let i = 0; i < count; i++) {
      const p = pieces[cannonIdx++ % confettiCount];
      const a = Math.random() * TAU;
      const spd = (1.6 + Math.random() * 3.4) * power;
      p.x = lx + (Math.random() - 0.5) * 0.15;
      p.y = ly + (Math.random() - 0.5) * 0.15;
      p.z = 0.2 + (Math.random() - 0.5) * 0.5;
      p.vx = Math.cos(a) * spd;
      p.vy = Math.sin(a) * spd + 1.5 * power;
      p.vz = (Math.random() - 0.5) * 2.2 * power;
      p.vrx = (Math.random() - 0.5) * 12;
      p.vry = (Math.random() - 0.5) * 12;
      p.vrz = (Math.random() - 0.5) * 10;
    }
    for (const st of streamers) {
      st.springVel += (st.side * lx >= 0 ? 5.5 : 3.2) * power;
    }
    for (const b of balloons) b.bounce = Math.min(1.2, b.bounce + 0.6 * power);
  }

  return {
    id: 3,
    group,
    palette: {
      top: "#ffcfce",
      mid: "#fff6df",
      bottom: "#ffd9ed",
      halo: "#fffefa",
      accent: "#ffc0df",
      dark: false,
      shaderMode: 1,
    },
    hint: THEME_HINTS[3],
    sound: "confetti",
    interactiveObjects,
    onEnter() {
      enterScale = 0.88;
      for (const st of streamers) st.springVel = 3.2;
    },
    onInteract(lx, ly) {
      fireConfettiCannon(lx, ly, 42, 1);
    },
    onCelebrate() {
      fireConfettiCannon(-0.8, 0.2, 45, 1.35);
      fireConfettiCannon(0.8, 0.2, 45, 1.35);
    },
    update(f: WorldFrame) {
      enterScale += (1 - enterScale) * Math.min(1, f.dt * 7);
      group.scale.setScalar(enterScale);
      const motion = f.still ? 0 : 1;

      // Update springy 3D helical party streamers
      for (const st of streamers) {
        // Damped spring physics
        const acc = -34 * st.springY - 5.2 * st.springVel;
        st.springVel += acc * f.dt;
        st.springY += st.springVel * f.dt;

        const targetSway = f.pointerX * 0.26 + f.dragX * 0.22;
        st.swayZ += (targetSway - st.swayZ) * Math.min(1, f.dt * 6);

        st.mesh.position.set(
          st.baseX + Math.sin(f.t * 1.1 + st.phase) * 0.06 * motion + st.swayZ * 0.35,
          Math.sin(f.t * 0.9 + st.phase) * 0.08 * motion + st.springY * 0.12,
          st.baseZ,
        );
        st.mesh.rotation.y = f.t * 0.55 * st.side * motion + st.springY * 0.6 + f.dragX * 0.4;
        st.mesh.rotation.z = -st.swayZ * 0.32 + Math.sin(f.t * 1.3 + st.phase) * 0.06 * motion;
        const stretch = 1 + Math.max(-0.22, Math.min(0.32, st.springY * 0.22)) + f.charge * 0.14;
        st.mesh.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
      }

      // Floating party balloons
      for (const b of balloons) {
        b.bounce *= Math.exp(-3.2 * f.dt);
        b.mesh.position.set(
          b.x + Math.sin(f.t * 0.7 + b.phase) * 0.12 * motion + f.pointerX * 0.22,
          b.y + Math.cos(f.t * 0.9 + b.phase) * 0.16 * motion + b.bounce * 0.25,
          b.z,
        );
        b.mesh.scale.setScalar(1 + b.bounce * 0.12);
      }

      // Interactive 3D tumbling confetti physics
      const windX = f.pointerVX * 0.85 + f.dragX * 0.6;
      const windY = f.pointerVY * 0.85;
      for (let i = 0; i < confettiCount; i++) {
        const p = pieces[i];
        if (!f.still || Math.hypot(p.vx, p.vy) > 0.65) {
          // Pointer air-vortex push
          const dx = p.x - f.localPointerX;
          const dy = p.y - f.localPointerY;
          const dist = Math.hypot(dx, dy);
          if (dist < 1.45 && dist > 0.01) {
            const strength = (1 - dist / 1.45) * 4.2 * f.dt;
            p.vx += ((dx / dist) * 1.6 + windX) * strength;
            p.vy += ((dy / dist) * 1.6 + windY) * strength;
          }

          // Aerodynamic flutter + gravity
          const flutter = Math.sin(f.t * 3.1 + p.phase) * 0.65 * motion;
          p.vx += (flutter - p.vx * 1.25) * f.dt;
          p.vy += (-1.35 * motion - p.vy * 0.95) * f.dt;
          p.vz += -p.vz * 1.4 * f.dt;

          p.x += p.vx * f.dt;
          p.y += p.vy * f.dt;
          p.z += p.vz * f.dt;

          p.rx += p.vrx * f.dt * (motion || 1);
          p.ry += p.vry * f.dt * (motion || 1);
          p.rz += p.vrz * f.dt * (motion || 1);
          p.vrx *= Math.exp(-0.5 * f.dt);
          p.vry *= Math.exp(-0.5 * f.dt);

          // Wrap fallen confetti smoothly back to top
          if (p.y < -2.9) {
            p.y = 2.8 + rand() * 0.5;
            p.x = (rand() - 0.5) * 7.6;
            p.vx = (rand() - 0.5) * 0.3;
            p.vy = -(0.35 + rand() * 0.5);
          }
          if (p.x < -4.4) p.x = 4.3;
          if (p.x > 4.4) p.x = -4.3;
        }

        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx, p.ry, p.rz);
        dummy.scale.set(p.w, p.h, 1);
        dummy.updateMatrix();
        confettiMesh.setMatrixAt(i, dummy.matrix);
      }
      confettiMesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      disposeGroup(group);
    },
  };
}
