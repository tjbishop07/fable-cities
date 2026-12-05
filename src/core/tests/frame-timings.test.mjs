import assert from 'node:assert/strict';
import test from 'node:test';
import { FrameTimings } from '../FrameTimings.js';

test('FPS follows callback cadence while CPU statistics measure synchronous work', () => {
  const timings = new FrameTimings();
  assert.deepEqual(timings.stats(), { cpuFrameMs: 0, cpuFrameMaxMs: 0, fpsEstimate: 0 });
  timings.record(2, 0);
  assert.equal(timings.stats().fpsEstimate, 0);
  for (let i = 1; i <= 90; i++) timings.record(2, i * 1000 / 60);
  assert.deepEqual(timings.stats(), { cpuFrameMs: 2, cpuFrameMaxMs: 2, fpsEstimate: 60 });

  // The next 90 intervals replace the entire previous window, including its 60 Hz cadence.
  for (let i = 1; i <= 90; i++) timings.record(i % 2 ? 2 : 8, 1500 + i * 1000 / 30);
  assert.deepEqual(timings.stats(), { cpuFrameMs: 5, cpuFrameMaxMs: 8, fpsEstimate: 30 });
});

test('uneven frame pacing includes the full duration of a foreground stall', () => {
  const timings = new FrameTimings();
  for (const t of [0, 10, 20, 30, 200]) timings.record(1, t);
  assert.equal(timings.stats().fpsEstimate, 20); // Four intervals in 200 ms.
});

test('a fresh window excludes hidden and stopped time and retains the CPU samples', () => {
  const timings = new FrameTimings();
  timings.record(2, 0);
  timings.record(4, 50);
  timings.resetCadence();
  timings.record(6, null);
  timings.record(8, 45000);
  assert.deepEqual(timings.stats(), { cpuFrameMs: 5, cpuFrameMaxMs: 8, fpsEstimate: 0 });
  timings.record(5, 45000 + 1000 / 120);
  assert.equal(timings.stats().fpsEstimate, 120);
});
