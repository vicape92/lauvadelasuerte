import * as T from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { shell, finishes } from "../materials/shell";
import { createCore } from "./core";
import {
  detectDeviceSignals,
  scaledCount,
  selectPerformanceProfile,
} from "./performance";
export function scene(canvas: HTMLCanvasElement) {
  const profile = selectPerformanceProfile(detectDeviceSignals());
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: profile.tier === "high" ? "high-performance" : "default",
    stencil: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.maxGrapeDpr));
  const world = new T.Scene(),
    camera = new T.OrthographicCamera(-2, 2, 2, -2, 0.1, 20);
  camera.position.z = 6;
  const room = new RoomEnvironment(),
    pmrem = new T.PMREMGenerator(renderer);
  world.environment = pmrem.fromScene(room, 0.05, 0.1, 100, {
    size: 64,
  }).texture;
  room.dispose();
  pmrem.dispose();
  const group = new T.Group();
  world.add(group);
  const material = shell();
  const segW = profile.tier === "lite" ? 44 : 60;
  const segH = profile.tier === "lite" ? 30 : 40;
  const geo = new T.SphereGeometry(1, segW, segH);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const r = 1 + 0.032 * y + 0.012 * Math.sin(4 * x + 2 * z + y);
    pos.setXYZ(i, x * r, 1.1 * y - 0.072 * Math.pow(Math.max(0, y), 18), z * r);
  }
  geo.computeVertexNormals();
  const skin = new T.Mesh(geo, material);
  skin.renderOrder = 3;
  const back = new T.Mesh(geo, new T.MeshBasicMaterial({ side: T.BackSide }));
  group.add(skin, back);
  const core = createCore();
  const planes = [0, 1].map((i) => {
    const mesh = new T.Mesh(
      new T.PlaneGeometry(1.68, 0.84),
      new T.MeshBasicMaterial({
        map: core.texture,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    mesh.renderOrder = i + 1;
    mesh.position.z = 0.06 * i;
    world.add(mesh);
    return mesh;
  });
  const curve = new T.CatmullRomCurve3([
    new T.Vector3(0, 0.98, 0),
    new T.Vector3(-0.018, 1.13, 0),
    new T.Vector3(0.026, 1.24, 0.02),
    new T.Vector3(0.106, 1.32, 0.04),
  ]);
  const stemMat = new T.MeshStandardMaterial({
    color: 0x735025,
    roughness: 0.65,
  });
  const stem = new T.Mesh(
    new T.TubeGeometry(curve, profile.tier === "lite" ? 14 : 20, 0.039, 8, false),
    stemMat,
  );
  group.add(stem);
  const cap = new T.Mesh(new T.SphereGeometry(0.039, 10, 6), stemMat);
  cap.position.copy(curve.getPoint(1));
  group.add(cap);
  const light = new T.DirectionalLight(0xfff4da, 2.3);
  light.position.set(-3, 4, 3);
  world.add(light);
  const burst = new T.InstancedMesh(
    new T.OctahedronGeometry(1, 0),
    new T.MeshBasicMaterial(),
    scaledCount(220, profile.particleScale, 110),
  );
  const seeds = Array.from({ length: burst.count }, () => [
    Math.random() * 6.28,
    1 + Math.random() * 5,
    Math.random(),
  ]);
  burst.visible = false;
  burst.frustumCulled = false;
  world.add(burst);
  const obj = new T.Object3D(),
    color = new T.Color();
  let id = 0,
    spin = 0,
    tilt = 0,
    dx = 0,
    dy = 0,
    power = 0,
    start = -1,
    previous = 0;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let pageHidden = document.hidden;
  document.addEventListener("visibilitychange", () => {
    pageHidden = document.hidden;
    if (!pageHidden) previous = performance.now();
  });
  function set(kind: number, text: string) {
    id = kind;
    material.uniforms.kind.value = kind;
    back.material.color.set(
      ["#9ce938", "#b4efff", "#ffca55", "#420375", "#ffdae3", "#b80d34"][kind],
    );
    core.update(text);
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const half = Math.max(1.45, (1.24 * h) / w);
    camera.top = half;
    camera.bottom = -half;
    camera.right = (half * w) / h;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  function frame(now: number) {
    if (pageHidden) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - previous) / 1000));
    previous = now;
    const t = reduced ? 0 : now * 0.001;
    spin += dx * dt;
    tilt += dy * dt;
    dx *= Math.exp(-5 * dt);
    dy *= Math.exp(-5 * dt);
    tilt *= Math.exp(-2 * dt);
    group.rotation.set(
      0.08 + Math.max(-0.8, Math.min(0.8, tilt)),
      spin + 0.23 * Math.sin(t * 0.72),
      0.11 + 0.045 * Math.sin(t),
    );
    group.position.set(
      power * 0.032 * Math.sin(89 * t),
      -0.098 + 0.035 * Math.sin(1.6 * t),
      0,
    );
    group.scale.set(1 + 0.07 * power, 1 - 0.08 * power, 1);
    material.uniforms.power.value = power;
    planes.forEach((plane, i) => {
      plane.position.y = group.position.y + 0.06 * Math.sin(t + i * 0.5);
      plane.rotation.z = 0.08 * Math.sin(t * 0.74 + i * 0.3);
      plane.material.opacity = 0.86 + power * 0.14;
    });
    if (start >= 0) {
      const a = (now - start) / 1000;
      burst.visible = a < 3;
      if (burst.visible) {
        seeds.forEach(([angle, speed, r], i) => {
          const d =
            (0.2 + speed * (1 - Math.exp(-a * 1.7))) * (reduced ? 0.35 : 1);
          obj.position.set(
            Math.sin(angle) * d,
            Math.cos(angle) * d + 1.6 * a - 1.6 * a * a,
            r * 2,
          );
          obj.rotation.set(angle + a * 3, r + a * 7, angle + a);
          const size = (0.015 + 0.05 * r) * Math.max(0, 1 - a / 3);
          obj.scale.set(size, size * 1.9, size * 0.65);
          obj.updateMatrix();
          burst.setMatrixAt(i, obj.matrix);
        });
        burst.instanceMatrix.needsUpdate = true;
      } else return;
    }
    renderer.render(world, camera);
  }
  renderer.setAnimationLoop(frame);
  function visible(show: boolean) {
    group.visible = show;
    planes.forEach((p) => (p.visible = show));
  }
  return {
    set,
    drag(x: number, y: number) {
      spin += x * 0.012;
      tilt += y * 0.008;
      dx = x * 0.27;
      dy = y * 0.15;
    },
    charge(value: number) {
      power = reduced ? 0 : value;
    },
    reset() {
      start = -1;
      visible(true);
      burst.visible = false;
      power = 0;
      spin = tilt = dx = dy = 0;
    },
    explode() {
      visible(false);
      start = performance.now();
      seeds.forEach((_, i) =>
        burst.setColorAt(
          i,
          color.set([finishes[id][3], "#a976fa", "#fff", "#ffba41"][i % 4]),
        ),
      );
      burst.instanceColor!.needsUpdate = true;
    },
    capture(draw: (c: HTMLCanvasElement) => void) {
      const prevW = canvas.clientWidth || 320;
      const prevH = canvas.clientHeight || 320;
      const prevDpr = renderer.getPixelRatio();
      const prevRot = group.rotation.clone();
      const prevPos = group.position.clone();
      const prevScale = group.scale.clone();

      const snapSize = profile.tier === "lite" ? 540 : 680;
      renderer.setPixelRatio(1);
      renderer.setSize(snapSize, snapSize, false);
      camera.top = 1.45;
      camera.bottom = -1.45;
      camera.right = 1.45;
      camera.left = -1.45;
      camera.updateProjectionMatrix();

      group.rotation.set(0.08, 0.16, 0.11);
      group.position.set(0, -0.09, 0);
      group.scale.set(1, 1, 1);
      material.uniforms.power.value = 0;

      visible(true);
      burst.visible = false;
      renderer.render(world, camera);
      draw(canvas);

      group.rotation.copy(prevRot);
      group.position.copy(prevPos);
      group.scale.copy(prevScale);
      material.uniforms.power.value = power;
      renderer.setPixelRatio(prevDpr);
      renderer.setSize(prevW, prevH, false);
      resize();
      visible(start < 0);
      burst.visible = start >= 0 && performance.now() - start < 3000;
      renderer.render(world, camera);
    },
  };
}
