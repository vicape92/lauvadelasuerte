import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createFrameProbe,
  scaledCount,
  selectPerformanceProfile,
} from "../src/scene/performance.ts";

test("selectPerformanceProfile clasifica smartphones básicos y ahorro de datos en tier lite", () => {
  const basicPhone = selectPerformanceProfile({
    hardwareConcurrency: 4,
    deviceMemory: 3,
    coarsePointer: true,
    maxViewportDim: 844,
  });
  assert.equal(basicPhone.tier, "lite");
  assert.ok(basicPhone.particleScale <= 0.5);

  const saver = selectPerformanceProfile({
    hardwareConcurrency: 12,
    deviceMemory: 16,
    saveData: true,
  });
  assert.equal(saver.tier, "lite");
});

test("selectPerformanceProfile diferencia equipos intermedios y potentes", () => {
  const midPhone = selectPerformanceProfile({
    hardwareConcurrency: 8,
    deviceMemory: 6,
    coarsePointer: true,
    maxViewportDim: 932,
  });
  const desktop = selectPerformanceProfile({
    hardwareConcurrency: 12,
    deviceMemory: 16,
    coarsePointer: false,
    maxViewportDim: 1920,
  });
  assert.equal(midPhone.tier, "balanced");
  assert.equal(desktop.tier, "high");
  assert.ok(midPhone.slices < desktop.slices);
  assert.ok(midPhone.particleScale < desktop.particleScale);
});

test("createFrameProbe detecta lentitud sostenida e ignora picos aislados", () => {
  const run = (...deltas) => {
    const probe = createFrameProbe(10, 28);
    let verdict;
    for (const d of deltas) verdict = probe(d);
    return verdict;
  };
  assert.equal(run(...Array(9).fill(40)), undefined);
  assert.equal(run(...Array(10).fill(40)), "slow");
  assert.equal(run(...Array(10).fill(16.6)), "smooth");
  assert.equal(run(900, 2500, ...Array(10).fill(16.6)), "smooth");
});

test("scaledCount respeta el mínimo visual y escala proporcionalmente", () => {
  assert.equal(scaledCount(100, 0.48, 20), 48);
  assert.equal(scaledCount(10, 0.3, 6), 6);
  assert.equal(scaledCount(180, 1, 20), 180);
});
