import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createAdaptiveDprGovernor,
  scaledCount,
  selectPerformanceProfile,
} from "../src/scene/performance.ts";

test("selectPerformanceProfile clasifica smartphones básicos y GPUs modestas en tier lite", () => {
  const basicPhone = selectPerformanceProfile({
    hardwareConcurrency: 4,
    deviceMemory: 3,
    coarsePointer: true,
    maxViewportDim: 844,
  });
  assert.equal(basicPhone.tier, "lite");
  assert.equal(basicPhone.maxBackdropDpr, 1);
  assert.equal(basicPhone.backdropAntialias, false);
  assert.equal(basicPhone.cursorLight, false);
  assert.equal(basicPhone.rimLight, false);
  assert.ok(basicPhone.particleScale <= 0.5);

  const softwareGpu = selectPerformanceProfile({
    hardwareConcurrency: 8,
    deviceMemory: 8,
    coarsePointer: false,
    maxViewportDim: 1440,
    gpuRenderer: "Google SwiftShader",
  });
  assert.equal(softwareGpu.tier, "lite");

  const lowEndMali = selectPerformanceProfile({
    hardwareConcurrency: 8,
    deviceMemory: 4,
    coarsePointer: true,
    maxViewportDim: 890,
    gpuRenderer: "Mali-G52 MC2",
  });
  assert.equal(lowEndMali.tier, "lite");
});

test("selectPerformanceProfile diferencia equipos intermedios y potentes", () => {
  const midPhone = selectPerformanceProfile({
    hardwareConcurrency: 8,
    deviceMemory: 6,
    coarsePointer: true,
    maxViewportDim: 932,
  });
  assert.equal(midPhone.tier, "balanced");
  assert.ok(midPhone.maxBackdropDpr <= 1.5);
  assert.equal(midPhone.cursorLight, false);

  const strongDesktop = selectPerformanceProfile({
    hardwareConcurrency: 12,
    deviceMemory: 16,
    coarsePointer: false,
    maxViewportDim: 1920,
    gpuRenderer: "ANGLE (Apple, Apple M3, OpenGL 4.1)",
  });
  assert.equal(strongDesktop.tier, "high");
  assert.equal(strongDesktop.particleScale, 1);
  assert.equal(strongDesktop.cursorLight, true);
});

test("createAdaptiveDprGovernor reduce DPR ante caídas sostenidas de FPS y recupera al estabilizarse", () => {
  const gov = createAdaptiveDprGovernor(1.5, 0.75);
  assert.equal(gov.dpr, 1.5);

  // Un pico aislado (ej. cambio de pestaña) no debe bajar la resolución
  assert.equal(gov.sample(250), undefined);
  assert.equal(gov.dpr, 1.5);

  // Caída sostenida (~38ms/frame -> ~26fps) reduce DPR progresivamente
  let stepped;
  for (let i = 0; i < 60; i++) {
    const res = gov.sample(38);
    if (res !== undefined) stepped = res;
  }
  assert.ok(stepped !== undefined && stepped < 1.5);
  assert.ok(gov.dpr >= 0.75);

  // Cuando el dispositivo recupera 60fps sostenidos, sube suavemente sin superar el inicial
  const lowDpr = gov.dpr;
  for (let i = 0; i < 400; i++) {
    gov.sample(16.6);
  }
  assert.ok(gov.dpr > lowDpr);
  assert.ok(gov.dpr <= 1.5);
});

test("scaledCount respeta el mínimo visual y escala proporcionalmente", () => {
  assert.equal(scaledCount(100, 0.48, 20), 48);
  assert.equal(scaledCount(10, 0.3, 6), 6);
  assert.equal(scaledCount(180, 1, 20), 180);
});
