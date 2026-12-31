import * as T from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  THEME_HINTS,
  type BackdropController,
  type InteractionKind,
  type ThemeWorld,
  type WorldFrame,
} from "./backdropTypes";
import {
  createAdaptiveDprGovernor,
  detectDeviceSignals,
  selectPerformanceProfile,
  type PerformanceProfile,
} from "./performance";
import { createAtmosphereMaterial } from "./worlds/helpers";
import { createLavandaWorld } from "./worlds/lavanda";
import { createBrindisWorld } from "./worlds/brindis";
import { createCampanadasWorld } from "./worlds/campanadas";
import { createCotillonWorld } from "./worlds/cotillon";
import { createDiademaWorld } from "./worlds/diadema";
import { createFuegosWorld } from "./worlds/fuegos";
import { createNieveWorld } from "./worlds/nieve";
import { createAmorWorld } from "./worlds/amor";

const WORLD_FACTORIES: ReadonlyArray<(p: PerformanceProfile) => ThemeWorld> = [
  createLavandaWorld,
  createBrindisWorld,
  createCampanadasWorld,
  createCotillonWorld,
  createDiademaWorld,
  createFuegosWorld,
  createNieveWorld,
  createAmorWorld,
];

const INTERACTIVE_UI_SELECTOR =
  "form, dialog, button, a, input, textarea, select, label, .sheet, header, footer, #options, #landing-details";

export interface BackdropOptions {
  onInteractSound?: (kind: InteractionKind) => void;
  onContextLost?: () => void;
}

function readGpuRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext): string | undefined {
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (!ext) return undefined;
    const value = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    return typeof value === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}

export function createBackdrop(
  canvas: HTMLCanvasElement,
  fruit: HTMLElement,
  options: BackdropOptions = {},
): BackdropController {
  const initialSignals = detectDeviceSignals();
  let profile = selectPerformanceProfile(initialSignals);

  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: false,
    antialias: profile.backdropAntialias,
    powerPreference: profile.tier === "high" ? "high-performance" : "default",
    stencil: false,
    preserveDrawingBuffer: false,
  });

  // Refine tier once we can inspect the actual WebGL GPU string (e.g. Mali-G52, SwiftShader)
  const gpuRenderer = readGpuRenderer(renderer.getContext());
  if (gpuRenderer) {
    const refined = selectPerformanceProfile({ ...initialSignals, gpuRenderer });
    if (refined.tier === "lite" && profile.tier !== "lite") {
      profile = refined;
    }
  }

  const baseDpr = Math.min(window.devicePixelRatio || 1, profile.maxBackdropDpr);
  const dprGovernor = createAdaptiveDprGovernor(baseDpr, 0.75);
  renderer.setPixelRatio(dprGovernor.dpr);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(42, 1, 0.1, 45);
  camera.position.set(0, 0, 10);

  // Compact 64px studio IBL cubemap (16x less VRAM & faster startup than 256px default)
  const room = new RoomEnvironment();
  const pmrem = new T.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(room, 0.05, 0.1, 100, { size: 64 });
  scene.environment = envRT.texture;
  room.dispose();
  pmrem.dispose();

  // Full-screen atmospheric gradient / aurora / caustic backdrop quad
  const atmoMat = createAtmosphereMaterial();
  const atmoQuad = new T.Mesh(new T.PlaneGeometry(2, 2), atmoMat);
  atmoQuad.frustumCulled = false;
  atmoQuad.renderOrder = -10;
  scene.add(atmoQuad);

  // Adaptive lighting budget (2 lights on lite mobile, 3 balanced, 4 high)
  const hemiLight = new T.HemisphereLight(0xfff6ff, 0x3b2c68, profile.rimLight ? 0.95 : 1.18);
  const keyLight = new T.DirectionalLight(0xfff4de, profile.rimLight ? 2.2 : 2.45);
  keyLight.position.set(-4, 5.5, 6);
  scene.add(hemiLight, keyLight);

  if (profile.rimLight) {
    const rimLight = new T.DirectionalLight(0xb7d4ff, 1.15);
    rimLight.position.set(5, -2.5, 4);
    scene.add(rimLight);
  }

  let cursorLight: T.PointLight | undefined;
  if (profile.cursorLight) {
    cursorLight = new T.PointLight(0xffe6b3, 1.8, 12, 1.6);
    cursorLight.position.set(0, 0, 3.2);
    scene.add(cursorLight);
  }

  // Anchor group dynamically tracks #fruit's live center & bounding box in 3D space
  const anchorGroup = new T.Group();
  scene.add(anchorGroup);

  // Lazy-created theme worlds cached for instant switching
  const worlds = new Map<number, ThemeWorld>();
  let activeWorld: ThemeWorld | undefined;
  let activeId = 0;

  function getWorld(id: number): ThemeWorld {
    const safeId = id >= 0 && id < WORLD_FACTORIES.length ? id : 0;
    let w = worlds.get(safeId);
    if (!w) {
      w = WORLD_FACTORIES[safeId](profile);
      w.group.visible = false;
      anchorGroup.add(w.group);
      worlds.set(safeId, w);
    }
    return w;
  }

  // Smooth palette interpolation targets
  const targetTop = new T.Color("#d9ccff");
  const targetMid = new T.Color("#efe5ff");
  const targetBottom = new T.Color("#dfcaff");
  const targetHalo = new T.Color("#fffdf9");
  const targetAccent = new T.Color("#ffdaed");
  let targetDark = 0;
  let targetMode = 0;

  // Viewport + anchor layout state (only recomputed when anchorDirty is true — zero per-frame reflows)
  let vpW = window.innerWidth || 1;
  let vpH = window.innerHeight || 1;
  let viewH = 2 * camera.position.z * Math.tan(T.MathUtils.degToRad(camera.fov * 0.5));
  let viewW = viewH * (vpW / vpH);
  let anchorX = 0;
  let anchorY = 0;
  let anchorScale = 1;
  let screenCenterU = 0.5;
  let screenCenterV = 0.5;
  let anchorDirty = true;

  // Pointer, raycasting & interaction state
  const raycaster = new T.Raycaster();
  const ndc = new T.Vector2(0, 0);
  const pointerWorld = new T.Vector3();
  const rayPlane = new T.Plane(new T.Vector3(0, 0, 1), 0);
  let rawPtrX = 0;
  let rawPtrY = 0;
  let ptrX = 0;
  let ptrY = 0;
  let prevPtrX = 0;
  let prevPtrY = 0;
  let ptrVX = 0;
  let ptrVY = 0;
  let hoverActive = false;
  let lastHoverCheck = 0;

  // Grape coupling & click pulse
  let charge = 0;
  let dragX = 0;
  let dragY = 0;
  let atmoPulse = 0;

  // Motion, pause, visibility & zero-GPU idle sleep state
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionQuery.matches;
  let userPaused = false;
  let pageHidden = document.hidden;
  let animTime = 0;
  let lastFrame = performance.now();
  let disposed = false;
  let stillGraceFrames = 30;
  let contextLost = false;

  function wakeStill(frames = 28) {
    stillGraceFrames = Math.max(stillGraceFrames, frames);
  }

  function updateAnchorLayout() {
    vpW = Math.max(1, window.innerWidth);
    vpH = Math.max(1, window.innerHeight);
    renderer.setSize(vpW, vpH, false);
    camera.aspect = vpW / vpH;
    camera.updateProjectionMatrix();

    viewH = 2 * camera.position.z * Math.tan(T.MathUtils.degToRad(camera.fov * 0.5));
    viewW = viewH * camera.aspect;
    atmoMat.uniforms.uAspect.value = camera.aspect;

    anchorDirty = true;
    wakeStill(8);
  }

  function syncFruitAnchor() {
    anchorDirty = false;
    const revealed = document.body.classList.contains("revealed");
    const rect = fruit.getBoundingClientRect();
    const dark = activeWorld?.palette.dark ?? false;

    const cx = revealed || rect.width < 10 ? vpW * 0.5 : rect.left + rect.width * 0.5;
    const cy = revealed || rect.height < 10 ? vpH * 0.52 : rect.top + rect.height * 0.51;
    const d = revealed || rect.width < 10
      ? Math.min(vpW * 0.88, vpH * 0.72)
      : Math.min(rect.height, rect.width * (dark ? 1.04 : 0.88));

    screenCenterU = cx / vpW;
    screenCenterV = 1 - cy / vpH;
    anchorX = (screenCenterU - 0.5) * viewW;
    anchorY = (screenCenterV - 0.5) * viewH + (dark ? (d / vpH) * viewH * 0.02 : 0);
    // 1.0 anchor-local unit === 100 units in the original table.ts composition
    anchorScale = Math.max(0.28, (d / vpH) * viewH * (1 / 3.0));

    anchorGroup.position.set(anchorX, anchorY, 0);
    anchorGroup.scale.setScalar(anchorScale);
    atmoMat.uniforms.uCenter.value.set(screenCenterU, screenCenterV);
  }

  function clientToLocal(clientX: number, clientY: number): { lx: number; ly: number } {
    if (anchorDirty) syncFruitAnchor();
    ndc.set((clientX / vpW) * 2 - 1, -(clientY / vpH) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    raycaster.ray.intersectPlane(rayPlane, pointerWorld);
    return {
      lx: (pointerWorld.x - anchorX) / anchorScale,
      ly: (pointerWorld.y - anchorY) / anchorScale,
    };
  }

  function hitTest(clientX: number, clientY: number): T.Object3D | undefined {
    if (!activeWorld || activeWorld.interactiveObjects.length === 0) return undefined;
    ndc.set((clientX / vpW) * 2 - 1, -(clientY / vpH) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(activeWorld.interactiveObjects, true);
    return hits.length > 0 ? hits[0].object : undefined;
  }

  function isTargetBlocked(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    if (target.closest("#open")) return true;
    return Boolean(target.closest(INTERACTIVE_UI_SELECTOR));
  }

  // Pointer listeners: smooth parallax everywhere + click/tap 3D interaction on stage & backdrop
  let downX = 0;
  let downY = 0;
  let downTime = 0;
  let downAllowed = false;

  const onPointerMove = (e: PointerEvent) => {
    rawPtrX = (e.clientX / vpW) * 2 - 1;
    rawPtrY = -(e.clientY / vpH) * 2 + 1;
    wakeStill(14);

    if (e.pointerType === "mouse") {
      const now = performance.now();
      if (now - lastHoverCheck < profile.hoverRaycastMs) return;
      lastHoverCheck = now;
      if (!isTargetBlocked(e.target)) {
        const hit = hitTest(e.clientX, e.clientY);
        const nowHover = Boolean(hit);
        if (nowHover !== hoverActive) {
          hoverActive = nowHover;
          document.body.classList.toggle("motif-hover", hoverActive);
        }
      } else if (hoverActive) {
        hoverActive = false;
        document.body.classList.remove("motif-hover");
      }
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    rawPtrX = (e.clientX / vpW) * 2 - 1;
    rawPtrY = -(e.clientY / vpH) * 2 + 1;
    downX = e.clientX;
    downY = e.clientY;
    downTime = performance.now();
    downAllowed = !isTargetBlocked(e.target);
  };

  const onPointerUp = (e: PointerEvent) => {
    if (!downAllowed || !e.isPrimary || !activeWorld) return;
    downAllowed = false;
    const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
    const elapsed = performance.now() - downTime;
    if (dist < 10 && elapsed < 420) {
      const { lx, ly } = clientToLocal(e.clientX, e.clientY);
      const hit = hitTest(e.clientX, e.clientY);
      activeWorld.onInteract(lx, ly, hit);
      atmoPulse = 1;
      wakeStill(75);
      options.onInteractSound?.(activeWorld.sound);
    }
  };

  const onPointerLeave = () => {
    rawPtrX = 0;
    rawPtrY = 0;
    wakeStill(14);
    if (hoverActive) {
      hoverActive = false;
      document.body.classList.remove("motif-hover");
    }
  };

  const onScroll = () => {
    anchorDirty = true;
    wakeStill(6);
  };

  const onVisibilityChange = () => {
    pageHidden = document.hidden;
    if (!pageHidden) {
      lastFrame = performance.now();
      anchorDirty = true;
      wakeStill(10);
    }
  };

  const onMotionChange = (e: MediaQueryListEvent) => {
    reducedMotion = e.matches;
    wakeStill(10);
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
    options.onContextLost?.();
  };

  const onContextRestored = () => {
    contextLost = false;
    lastFrame = performance.now();
    anchorDirty = true;
    wakeStill(20);
  };

  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerdown", onPointerDown, { passive: true });
  window.addEventListener("pointerup", onPointerUp, { passive: true });
  document.addEventListener("pointerleave", onPointerLeave, { passive: true });
  document.addEventListener("visibilitychange", onVisibilityChange);
  motionQuery.addEventListener("change", onMotionChange);
  window.addEventListener("scroll", onScroll, { passive: true });
  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);

  const resizeObserver = new ResizeObserver(updateAnchorLayout);
  resizeObserver.observe(fruit);
  resizeObserver.observe(document.body);

  const classObserver = new MutationObserver(() => {
    anchorDirty = true;
    wakeStill(12);
  });
  classObserver.observe(document.body, {
    attributes: true,
    attributeFilter: ["class", "data-theme", "data-dark"],
  });

  function setTheme(id: number) {
    const safeId = id >= 0 && id < WORLD_FACTORIES.length ? id : 0;
    const isSame = activeWorld !== undefined && activeId === safeId;
    activeId = safeId;
    const next = getWorld(safeId);
    if (activeWorld && activeWorld !== next) {
      activeWorld.group.visible = false;
    }
    activeWorld = next;
    activeWorld.group.visible = true;
    if (!isSame) activeWorld.onEnter();

    const p = activeWorld.palette;
    targetTop.set(p.top);
    targetMid.set(p.mid);
    targetBottom.set(p.bottom);
    targetHalo.set(p.halo);
    targetAccent.set(p.accent);
    targetDark = p.dark ? 1 : 0;
    targetMode = p.shaderMode;
    atmoMat.uniforms.uMode.value = targetMode;

    if (cursorLight) {
      cursorLight.color.set(p.dark ? p.accent : p.halo);
      cursorLight.intensity = p.dark ? 2.4 : 1.5;
    }

    anchorDirty = true;
    wakeStill(35);
  }

  function frame(now: number) {
    if (disposed || pageHidden || contextLost) return;
    const rawDeltaMs = now - lastFrame;
    if (profile.minFrameMs > 0 && rawDeltaMs < profile.minFrameMs) return;
    const dt = Math.min(0.05, Math.max(0.001, rawDeltaMs / 1000));
    lastFrame = now;

    const still = reducedMotion || userPaused;
    if (still) {
      if (stillGraceFrames <= 0 && !anchorDirty && atmoPulse <= 0.001 && charge <= 0.001) {
        return;
      }
      stillGraceFrames = Math.max(0, stillGraceFrames - 1);
    } else {
      animTime += dt;
      // Dynamically step down pixelRatio if sustained frame times exceed mobile budget
      const adjustedDpr = dprGovernor.sample(rawDeltaMs);
      if (adjustedDpr !== undefined) {
        renderer.setPixelRatio(adjustedDpr);
        renderer.setSize(vpW, vpH, false);
      }
    }

    if (anchorDirty) syncFruitAnchor();

    // Spring-damped pointer tracking + velocity
    const smooth = 1 - Math.exp(-9.5 * dt);
    prevPtrX = ptrX;
    prevPtrY = ptrY;
    ptrX += (rawPtrX - ptrX) * smooth;
    ptrY += (rawPtrY - ptrY) * smooth;
    ptrVX = (ptrX - prevPtrX) / dt;
    ptrVY = (ptrY - prevPtrY) / dt;

    // Decay grape drag impulse
    dragX *= Math.exp(-4.5 * dt);
    dragY *= Math.exp(-4.5 * dt);

    // Subtle 3D parallax camera orbit
    const parallaxStrength = still ? 0.12 : 0.42;
    camera.position.x = ptrX * parallaxStrength;
    camera.position.y = ptrY * parallaxStrength * 0.72;
    camera.lookAt(0, 0, 0);

    // Project pointer onto z=0 anchor-local space
    const wx = ptrX * (viewW * 0.5);
    const wy = ptrY * (viewH * 0.5);
    const localPointerX = (wx - anchorX) / anchorScale;
    const localPointerY = (wy - anchorY) / anchorScale;

    if (cursorLight) {
      cursorLight.position.set(wx * 0.85, wy * 0.85, 3.2);
    }

    // Smooth palette crossfade on atmosphere shader
    const blend = 1 - Math.exp(-7.5 * dt);
    atmoMat.uniforms.uTop.value.lerp(targetTop, blend);
    atmoMat.uniforms.uMid.value.lerp(targetMid, blend);
    atmoMat.uniforms.uBottom.value.lerp(targetBottom, blend);
    atmoMat.uniforms.uHalo.value.lerp(targetHalo, blend);
    atmoMat.uniforms.uAccent.value.lerp(targetAccent, blend);
    atmoMat.uniforms.uDark.value += (targetDark - atmoMat.uniforms.uDark.value) * blend;
    atmoMat.uniforms.uTime.value = animTime;
    atmoMat.uniforms.uPointer.value.set(ptrX * 0.5 + 0.5, ptrY * 0.5 + 0.5);
    atmoPulse = Math.max(0, atmoPulse - dt * 1.45);
    atmoMat.uniforms.uPulse.value = atmoPulse;

    if (activeWorld) {
      const worldFrame: WorldFrame = {
        dt,
        t: animTime,
        pointerX: ptrX,
        pointerY: ptrY,
        pointerVX: ptrVX,
        pointerVY: ptrVY,
        localPointerX,
        localPointerY,
        charge,
        dragX,
        dragY,
        still,
        aspect: camera.aspect,
        viewW,
        viewH,
        anchorScale,
        revealed: document.body.classList.contains("revealed"),
      };
      activeWorld.update(worldFrame);
    }

    renderer.render(scene, camera);
  }

  // Initialize default theme & start render loop
  updateAnchorLayout();
  setTheme(0);
  atmoMat.uniforms.uTop.value.copy(targetTop);
  atmoMat.uniforms.uMid.value.copy(targetMid);
  atmoMat.uniforms.uBottom.value.copy(targetBottom);
  atmoMat.uniforms.uHalo.value.copy(targetHalo);
  atmoMat.uniforms.uAccent.value.copy(targetAccent);
  atmoMat.uniforms.uDark.value = targetDark;
  renderer.setAnimationLoop(frame);

  function captureCard(
    themeId: number,
    draw: (c: HTMLCanvasElement) => void,
  ) {
    if (disposed || contextLost) return;
    const prevWorld = activeWorld;
    const prevId = activeId;
    const prevDpr = renderer.getPixelRatio();
    const prevCamPos = camera.position.clone();
    const prevAnchorPos = anchorGroup.position.clone();
    const prevAnchorScale = anchorGroup.scale.x;
    const prevTop = atmoMat.uniforms.uTop.value.clone();
    const prevMid = atmoMat.uniforms.uMid.value.clone();
    const prevBottom = atmoMat.uniforms.uBottom.value.clone();
    const prevHalo = atmoMat.uniforms.uHalo.value.clone();
    const prevAccent = atmoMat.uniforms.uAccent.value.clone();
    const prevDark = atmoMat.uniforms.uDark.value;
    const prevMode = atmoMat.uniforms.uMode.value;
    const prevCenter = atmoMat.uniforms.uCenter.value.clone();
    const prevPointer = atmoMat.uniforms.uPointer.value.clone();
    const prevPulse = atmoMat.uniforms.uPulse.value;
    const prevAspect = atmoMat.uniforms.uAspect.value;

    const safeId = themeId >= 0 && themeId < WORLD_FACTORIES.length ? themeId : 0;
    const wasCached = worlds.has(safeId);
    const world = getWorld(safeId);
    if (prevWorld && prevWorld !== world) prevWorld.group.visible = false;
    world.group.visible = true;

    // 9:16 Story capture resolution (1080x1920 on desktop/balanced, 810x1440 on lite mobile)
    const cardLogicalW = 540;
    const cardLogicalH = 960;
    const cardDpr = profile.tier === "lite" ? 1.5 : 2;
    const cardAspect = cardLogicalW / cardLogicalH;
    const cardViewH =
      2 * 10 * Math.tan(T.MathUtils.degToRad(camera.fov * 0.5));
    const cardViewW = cardViewH * cardAspect;

    renderer.setPixelRatio(cardDpr);
    renderer.setSize(cardLogicalW, cardLogicalH, false);
    camera.aspect = cardAspect;
    camera.position.set(0.16, 0.14, 10);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();

    // Align 3D motifs around the grape's exact Story card center (540, 515 in 1080x1920)
    const p = world.palette;
    const centerU = 0.5;
    const centerV = 1 - 515 / 1920;
    const cardAnchorY =
      (centerV - 0.5) * cardViewH + (p.dark ? (700 / 1920) * cardViewH * 0.02 : 0);
    const cardScale = (700 / 1920) * cardViewH * (1 / 3.0);

    anchorGroup.position.set(0, cardAnchorY, 0);
    anchorGroup.scale.setScalar(cardScale);

    atmoMat.uniforms.uTop.value.set(p.top);
    atmoMat.uniforms.uMid.value.set(p.mid);
    atmoMat.uniforms.uBottom.value.set(p.bottom);
    atmoMat.uniforms.uHalo.value.set(p.halo);
    atmoMat.uniforms.uAccent.value.set(p.accent);
    atmoMat.uniforms.uDark.value = p.dark ? 1 : 0;
    atmoMat.uniforms.uMode.value = p.shaderMode;
    atmoMat.uniforms.uCenter.value.set(centerU, centerV);
    atmoMat.uniforms.uPointer.value.set(0.56, 0.72);
    atmoMat.uniforms.uPulse.value = 0;
    atmoMat.uniforms.uAspect.value = cardAspect;

    if (cursorLight) {
      cursorLight.color.set(p.dark ? p.accent : p.halo);
      cursorLight.intensity = p.dark ? 2.4 : 1.5;
      cursorLight.position.set(0.6, cardAnchorY + 0.6, 3.2);
    }

    // Ensure freshly created worlds (or fireworks) have lively, settled 3D motifs for the snapshot
    const stepFrame = (stepT: number) => {
      world.update({
        dt: 0.033,
        t: stepT,
        pointerX: 0.14,
        pointerY: 0.16,
        pointerVX: 0,
        pointerVY: 0,
        localPointerX: 0.4,
        localPointerY: 0.35,
        charge: 0,
        dragX: 0,
        dragY: 0,
        still: false,
        aspect: cardAspect,
        viewW: cardViewW,
        viewH: cardViewH,
        anchorScale: cardScale,
        revealed: false,
      });
    };

    if (!wasCached || safeId === 5) {
      world.onEnter();
      const warmupSteps = safeId === 5 ? 14 : 18;
      for (let i = 0; i < warmupSteps; i++) {
        stepFrame(animTime + 1.2 + i * 0.033);
      }
    } else {
      stepFrame(animTime || 1.8);
    }

    world.group.scale.setScalar(1);
    renderer.render(scene, camera);
    draw(canvas);

    // Restore live viewport state immediately
    if (prevWorld && prevWorld !== world) {
      world.group.visible = false;
      prevWorld.group.visible = true;
    }
    activeWorld = prevWorld;
    activeId = prevId;
    renderer.setPixelRatio(prevDpr);
    renderer.setSize(vpW, vpH, false);
    camera.aspect = vpW / vpH;
    camera.position.copy(prevCamPos);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    anchorGroup.position.copy(prevAnchorPos);
    anchorGroup.scale.setScalar(prevAnchorScale);

    atmoMat.uniforms.uTop.value.copy(prevTop);
    atmoMat.uniforms.uMid.value.copy(prevMid);
    atmoMat.uniforms.uBottom.value.copy(prevBottom);
    atmoMat.uniforms.uHalo.value.copy(prevHalo);
    atmoMat.uniforms.uAccent.value.copy(prevAccent);
    atmoMat.uniforms.uDark.value = prevDark;
    atmoMat.uniforms.uMode.value = prevMode;
    atmoMat.uniforms.uCenter.value.copy(prevCenter);
    atmoMat.uniforms.uPointer.value.copy(prevPointer);
    atmoMat.uniforms.uPulse.value = prevPulse;
    atmoMat.uniforms.uAspect.value = prevAspect;
    anchorDirty = true;
    wakeStill(8);
    renderer.render(scene, camera);
  }

  return {
    setTheme,
    setGrapeDrag(dx: number, dy: number) {
      dragX = Math.max(-6, Math.min(6, dragX + dx * 0.08));
      dragY = Math.max(-6, Math.min(6, dragY + dy * 0.08));
      wakeStill(20);
    },
    setCharge(power: number) {
      charge = Math.max(0, Math.min(1, power));
      wakeStill(15);
    },
    celebrate() {
      atmoPulse = 1.3;
      anchorDirty = true;
      wakeStill(90);
      activeWorld?.onCelebrate();
    },
    setPaused(paused: boolean) {
      userPaused = paused;
      if (!paused) lastFrame = performance.now();
      wakeStill(4);
    },
    isPaused() {
      return userPaused;
    },
    getHint(id: number) {
      return THEME_HINTS[id] ?? THEME_HINTS[0];
    },
    captureCard,
    resize: updateAnchorLayout,
    dispose() {
      disposed = true;
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      classObserver.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      motionQuery.removeEventListener("change", onMotionChange);
      window.removeEventListener("scroll", onScroll);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      document.body.classList.remove("motif-hover");
      worlds.forEach((w) => w.dispose());
      worlds.clear();
      atmoQuad.geometry.dispose();
      atmoMat.dispose();
      envRT.dispose();
      renderer.dispose();
    },
  };
}
