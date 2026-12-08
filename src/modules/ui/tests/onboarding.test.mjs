import assert from 'node:assert/strict';
import test from 'node:test';
import { onboardingSteps } from '../onboarding.js';

const [road, zone, water, power, speed, grow] = onboardingSteps;

test('the guide waits for land that can actually be zoned', () => {
  const world = { roads: { segments: new Map([[1, { type: 'highway' }]]) }, zones: { api: { cellCount: 0 } } };
  assert.equal(road.done(world), false);
  world.zones.api.cellCount = 16;
  assert.equal(road.done(world), true);
});

test('only residential tools and lots satisfy the housing instructions', () => {
  for (const [type, residential] of [['res-low', true], ['res-high', true], ['com-low', false], ['ind', false], ['office', false]]) {
    const world = { tool: { active: 'zone', options: { type } }, zones: { lots: [{ type: 'com-high' }, { type }] } };
    assert.equal(zone.armed(world), residential, type);
    assert.equal(zone.done(world), residential, type);
  }
});

test('speeding up is optional once residents arrive, and construction alone cannot finish the guide', () => {
  const world = { time: { speed: 1, paused: false }, buildings: { list: [{ type: 'res-low' }] }, economy: { population: 0 } };
  assert.equal(speed.done(world), false);
  for (const setting of [2, 3]) {
    world.time.speed = setting;
    assert.equal(speed.done(world), true);
  }
  world.time.paused = true;
  assert.equal(speed.done(world), false);
  assert.equal(grow.done(world), false);
  world.time.speed = 1;
  world.economy.population = 2;
  assert.equal(speed.done(world), true);
  assert.equal(grow.done(world), true);
});

test('both utilities must reach the first residential frontage, including when built out of order', () => {
  const connected = new Set(['A:power', 'B:water']);
  const world = { zones: { lots: [{ type: 'com-low', roadSegmentId: 'B' }, { type: 'res-low', roadSegmentId: 'A' },
    { type: 'res-low', roadSegmentId: 'B' }] }, services: { api: { roadSupply: (id, type) => Number(connected.has(id + ':' + type)) } } };
  assert.equal(water.done(world), false);
  assert.equal(power.done(world), true);
  connected.add('A:water');
  assert.equal(water.done(world), true);
});
