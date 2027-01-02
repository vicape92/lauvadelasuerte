import * as T from "three";
import { THEME_HINTS, type ThemeWorld, type WorldFrame } from "../backdropTypes";
import { scaledCount, type PerformanceProfile } from "../performance";
import {
  createFluteGeometries,
  createStarGeometry,
  disposeGroup,
  mulberry32,
  TAU,
} from "./helpers";

interface Bubble {
  flute: number; // 0 = left, 1 = right, 2 = ambient air
  x: number;
  y: number;
  z: number;
  speed: number;
  size: number;
  phase: number;
  angle: number;
  rad: number;
}

interface ToastSpark {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  size: number;
}

export function createBrindisWorld(profile: PerformanceProfile): ThemeWorld {
  const group = new T.Group();
  const rand = mulberry32(20271);
  const interactiveObjects: T.Object3D[] = [];

  const { glass, liquid, rim } = createFluteGeometries(profile.detailScale);

  const glassMat = new T.MeshStandardMaterial({
    color: 0xfffaf0,
    roughness: 0.08,
    metalness: 0.14,
    envMapIntensity: 1.5,
    transparent: true,
    opacity: 0.44,
    side: T.DoubleSide,
    depthWrite: false,
  });

  const liquidMat = new T.MeshStandardMaterial({
    color: 0xf7be48,
    emissive: 0xb86f0c,
    emissiveIntensity: 0.24,
    roughness: 0.16,
    metalness: 0.3,
    envMapIntensity: 1.25,
    transparent: true,
    opacity: 0.88,
  });

  const goldRimMat = new T.MeshStandardMaterial({
    color: 0xffd777,
    emissive: 0x7c4806,
    emissiveIntensity: 0.2,
    roughness: 0.18,
    metalness: 0.92,
  });

  const flutes: Array<{ root: T.Group; liquid: T.Mesh; side: number }> = [];
  for (const side of [-1, 1]) {
    const root = new T.Group();
    const liquidMesh = new T.Mesh(liquid, liquidMat);
    const glassMesh = new T.Mesh(glass, glassMat);
    const rimMesh = new T.Mesh(rim, goldRimMat);
    glassMesh.renderOrder = 2;
    liquidMesh.renderOrder = 1;
    root.add(liquidMesh, glassMesh, rimMesh);
    root.scale.setScalar(0.95);
    root.userData.fluteSide = side;
    group.add(root);
    flutes.push({ root, liquid: liquidMesh, side });
    interactiveObjects.push(glassMesh, liquidMesh);
  }

  // Rising 3D effervescent bubbles inside both flutes + floating champagne pearls
  const perFlute = scaledCount(44, profile.particleScale, 20);
  const ambientBubbles = scaledCount(42, profile.particleScale, 18);
  const bubbleCount = perFlute * 2 + ambientBubbles;
  const bubbleGeo = new T.IcosahedronGeometry(0.024, 0);
  const bubbleMat = new T.MeshBasicMaterial({
    color: 0xfff5d6,
    transparent: true,
    opacity: 0.86,
  });
  const bubbleMesh = new T.InstancedMesh(bubbleGeo, bubbleMat, bubbleCount);
  bubbleMesh.frustumCulled = false;
  const bubbles: Bubble[] = Array.from({ length: bubbleCount }, (_, i) => {
    const flute = i < perFlute ? 0 : i < perFlute * 2 ? 1 : 2;
    return {
      flute,
      x: (rand() - 0.5) * 6.5,
      y: flute < 2 ? -0.12 + rand() * 0.92 : (rand() - 0.5) * 4.5,
      z: flute < 2 ? 0 : -1.5 + rand() * 2.1,
      speed: flute < 2 ? 0.32 + rand() * 0.55 : 0.22 + rand() * 0.4,
      size: flute < 2 ? 0.38 + rand() * 0.72 : 0.55 + rand() * 1.15,
      phase: rand() * TAU,
      angle: rand() * TAU,
      rad: rand() * 0.19,
    };
  });
  group.add(bubbleMesh);

  // Floating 3D golden foil flakes & star glints
  const flakeCount = scaledCount(50, profile.particleScale, 22);
  const flakeGeo = createStarGeometry(0.068, 0.025, 4, 0.015, 0.004);
  const flakeMat = new T.MeshStandardMaterial({
    color: 0xffdc7d,
    emissive: 0x9b5a0c,
    emissiveIntensity: 0.22,
    roughness: 0.2,
    metalness: 0.88,
  });
  const flakeMesh = new T.InstancedMesh(flakeGeo, flakeMat, flakeCount);
  flakeMesh.frustumCulled = false;
  const flakes = Array.from({ length: flakeCount }, () => {
    const a = rand() * TAU;
    const r = 1.4 + rand() * 2.5;
    return {
      a,
      r,
      y: (rand() - 0.5) * 3.4,
      z: -1.6 + rand() * 2.2,
      speed: 0.18 + rand() * 0.35,
      phase: rand() * TAU,
      size: 0.55 + rand() * 0.95,
    };
  });
  group.add(flakeMesh);

  // Chin-chin toast burst sparks
  const sparkCount = scaledCount(64, profile.particleScale, 28);
  const sparkGeo = new T.OctahedronGeometry(0.045, 0);
  const sparkMat = new T.MeshBasicMaterial({
    color: 0xfff0a8,
    transparent: true,
    opacity: 0.95,
  });
  const sparkMesh = new T.InstancedMesh(sparkGeo, sparkMat, sparkCount);
  sparkMesh.frustumCulled = false;
  const sparks: ToastSpark[] = Array.from({ length: sparkCount }, () => ({
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    size: 0,
  }));
  const sparkColors = [
    new T.Color("#fffbe0"),
    new T.Color("#ffd768"),
    new T.Color("#ffba3a"),
    new T.Color("#ffffff"),
  ];
  for (let i = 0; i < sparkCount; i++) {
    sparkMesh.setColorAt(i, sparkColors[i % sparkColors.length]);
  }
  sparkMesh.instanceColor!.needsUpdate = true;
  group.add(sparkMesh);

  const dummy = new T.Object3D();
  const worldPos = new T.Vector3();
  let toastTimer = -1;
  let toastIntensity = 0;
  let fizzBoost = 0;
  let sparkCursor = 0;
  let enterScale = 1;

  function emitToastSparks(cx: number, cy: number, count: number) {
    for (let i = 0; i < count; i++) {
      const s = sparks[sparkCursor++ % sparkCount];
      const a = Math.random() * TAU;
      const spd = 1.0 + Math.random() * 2.8;
      s.x = cx + (Math.random() - 0.5) * 0.25;
      s.y = cy + (Math.random() - 0.5) * 0.2;
      s.z = 0.25 + (Math.random() - 0.5) * 0.35;
      s.vx = Math.cos(a) * spd;
      s.vy = Math.sin(a) * spd + 1.15;
      s.vz = (Math.random() - 0.5) * 1.4;
      s.life = 1;
      s.size = 0.65 + Math.random() * 1.0;
    }
  }

  function triggerToast(strength = 1) {
    toastTimer = 0;
    toastIntensity = strength;
    fizzBoost = Math.min(2.6, fizzBoost + 1.4 * strength);
  }

  return {
    id: 1,
    group,
    palette: {
      top: "#f5dfc5",
      mid: "#fff8ec",
      bottom: "#ecd6bd",
      halo: "#fffefa",
      accent: "#ffdc99",
      dark: false,
      shaderMode: 1,
    },
    hint: THEME_HINTS[1],
    sound: "clink",
    interactiveObjects,
    onEnter() {
      enterScale = 0.88;
      fizzBoost = 0.6;
    },
    onInteract(lx, ly) {
      triggerToast(1);
      emitToastSparks(lx * 0.35, Math.max(0.4, ly * 0.35 + 0.5), 34);
    },
    onCelebrate() {
      triggerToast(1.35);
      emitToastSparks(0, 0.72, 60);
    },
    update(f: WorldFrame) {
      enterScale += (1 - enterScale) * Math.min(1, f.dt * 7);
      group.scale.setScalar(enterScale);
      const motion = f.still ? 0 : 1;

      fizzBoost *= Math.exp(-1.5 * f.dt);

      // Animate "Chin-Chin!" toast clink curve (smooth raise -> meet -> recoil)
      let clinkProgress = 0;
      let clinkBounce = 0;
      if (toastTimer >= 0) {
        const prev = toastTimer;
        toastTimer += f.dt;
        if (prev < 0.24 && toastTimer >= 0.24) {
          // Exact moment of glass clink!
          emitToastSparks(0, 0.85, 42);
        }
        if (toastTimer < 0.24) {
          const u = toastTimer / 0.24;
          clinkProgress = u * u * (3 - 2 * u);
        } else if (toastTimer < 1.1) {
          const u = (toastTimer - 0.24) / 0.86;
          clinkProgress = Math.exp(-3.4 * u) * Math.cos(u * Math.PI * 2.2);
          clinkBounce = Math.sin(u * Math.PI * 3) * Math.exp(-3.8 * u) * 0.14;
        } else {
          toastTimer = -1;
        }
      }

      const spread = Math.min(1.82, Math.max(1.36, (f.viewW / Math.max(0.4, f.anchorScale)) * 0.26));

      for (let idx = 0; idx < flutes.length; idx++) {
        const fl = flutes[idx];
        const s = fl.side;
        const idleBob = Math.sin(f.t * 1.1 + s * 1.2) * 0.06 * motion;
        const idleTilt = Math.sin(f.t * 0.85 + s) * 0.04 * motion;

        // Move inward & upward during toast clink or grape charge
        const lift = clinkProgress * 0.34 * toastIntensity + f.charge * 0.28;
        const inward = clinkProgress * 0.68 * toastIntensity + f.charge * 0.18;
        const tx = s * (spread - inward) + f.pointerX * 0.16;
        const ty = -0.14 - s * 0.08 + idleBob + lift + f.pointerY * 0.12;
        const tz = -0.25 + clinkProgress * 0.45;

        fl.root.position.set(tx, ty, tz);
        // Lean flutes inward to clink rims together
        fl.root.rotation.set(
          0.08 - f.pointerY * 0.22 + clinkBounce,
          s * -0.22 + f.pointerX * 0.38 + f.dragX * 0.18,
          s * (-0.28 + clinkProgress * 0.48 * toastIntensity) + idleTilt,
        );

        // Subtle cava liquid slosh inside the bowl
        fl.liquid.rotation.z = -fl.root.rotation.z * 0.22 + clinkBounce * 0.6;
        fl.liquid.rotation.x = -f.pointerY * 0.08;
      }

      // Update rising 3D effervescent bubbles
      for (let i = 0; i < bubbleCount; i++) {
        const b = bubbles[i];
        const spd = b.speed * (1 + fizzBoost * 1.6 + f.charge * 1.4) * (motion || (toastTimer >= 0 ? 1 : 0));
        b.y += spd * f.dt;

        if (b.flute < 2) {
          if (b.y > 0.78) {
            b.y = -0.12;
            b.angle = rand() * TAU;
            b.rad = rand() * 0.18;
          }
          const fl = flutes[b.flute];
          const bowlR = Math.min(b.rad, 0.05 + (b.y + 0.14) * 0.25);
          const lx = Math.cos(b.angle + f.t * 0.6 * motion) * bowlR;
          const lz = Math.sin(b.angle + f.t * 0.6 * motion) * bowlR;
          worldPos.set(lx, b.y, lz).applyMatrix4(fl.root.matrix);
          dummy.position.copy(worldPos);
          dummy.scale.setScalar(b.size * (0.7 + 0.3 * ((b.y + 0.12) / 0.9)));
        } else {
          if (b.y > 2.6) b.y = -2.4;
          const sway = Math.sin(f.t * 0.9 + b.phase) * 0.14 * motion;
          dummy.position.set(b.x + sway + f.pointerX * 0.2, b.y, b.z);
          dummy.scale.setScalar(b.size * (0.8 + 0.25 * Math.sin(f.t * 2 + b.phase) * motion));
        }
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        bubbleMesh.setMatrixAt(i, dummy.matrix);
      }
      bubbleMesh.instanceMatrix.needsUpdate = true;

      // Update floating golden foil glints
      for (let i = 0; i < flakeCount; i++) {
        const fl = flakes[i];
        const a = fl.a + f.t * fl.speed * 0.18 * motion + f.dragX * 0.06;
        const px = Math.cos(a) * fl.r;
        const py = fl.y + Math.sin(f.t * fl.speed + fl.phase) * 0.2 * motion;
        dummy.position.set(px, py, fl.z);
        dummy.rotation.set(f.t * fl.speed * motion + fl.phase, f.t * 0.9 * motion + i, fl.phase);
        dummy.scale.setScalar(fl.size);
        dummy.updateMatrix();
        flakeMesh.setMatrixAt(i, dummy.matrix);
      }
      flakeMesh.instanceMatrix.needsUpdate = true;

      // Update toast clink sparks
      let anySpark = false;
      for (let i = 0; i < sparkCount; i++) {
        const s = sparks[i];
        if (s.life > 0) {
          anySpark = true;
          s.life = Math.max(0, s.life - f.dt * 1.05);
          s.vy -= 2.6 * f.dt;
          s.x += s.vx * f.dt;
          s.y += s.vy * f.dt;
          s.z += s.vz * f.dt;
          s.vx *= Math.exp(-1.5 * f.dt);
          dummy.position.set(s.x, s.y, s.z);
          dummy.rotation.set(s.life * 7, s.life * 5, i);
          dummy.scale.setScalar(Math.max(0.0001, s.size * s.life));
        } else {
          dummy.position.set(0, 0, -50);
          dummy.scale.setScalar(0.0001);
        }
        dummy.updateMatrix();
        sparkMesh.setMatrixAt(i, dummy.matrix);
      }
      sparkMesh.visible = anySpark;
      if (anySpark) sparkMesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      disposeGroup(group);
    },
  };
}
