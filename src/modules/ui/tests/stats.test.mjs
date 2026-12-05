import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../../../core/EventBus.js';
import { watchCityStats } from '../stats.js';

test('a synchronous simulation burst renders its final state once, then live ticks still refresh', async () => {
  const events = new EventBus();
  const rendered = [];
  let population = 0;
  const stop = watchCityStats(events, () => rendered.push(population));
  for (let hour = 0; hour < 24 * 7 * 17; hour++) {
    population++;
    events.emit('economy:changed');
  }
  events.emit('milestone');
  events.emit('sim:tick');
  assert.deepEqual(rendered, []);
  await Promise.resolve();
  assert.deepEqual(rendered, [population]);

  for (const event of ['sim:tick', 'milestone', 'economy:changed']) {
    population++;
    events.emit(event);
    await Promise.resolve();
    assert.equal(rendered.at(-1), population);
  }
  assert.equal(rendered.length, 4);
  stop();
});

test('disposing the HUD cancels its pending refresh and removes all three listeners', async () => {
  const events = new EventBus();
  let refreshes = 0;
  const stop = watchCityStats(events, () => { refreshes++; });
  events.emit('sim:tick');
  stop();
  for (const event of ['sim:tick', 'milestone', 'economy:changed']) {
    assert.equal(events.listenerCount(event), 0);
    events.emit(event);
  }
  await Promise.resolve();
  assert.equal(refreshes, 0);
});
