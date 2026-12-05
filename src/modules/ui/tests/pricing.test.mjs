import assert from 'node:assert/strict';
import test from 'node:test';
import { World } from '../../../core/World.js';
import { EventBus } from '../../../core/EventBus.js';
import { Economy } from '../../simulation/economy.js';
import { ServicesModel } from '../../simulation/services.js';
import { CATEGORIES } from '../catalog.js';

function useBrowserStorage(t, localStorage) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else delete globalThis.window;
  });
}

test('currency defaults to city units and restores the selected display after reload', async (t) => {
  const storage = new Map([['fable.currency', 'unknown']]);
  useBrowserStorage(t, {
    getItem: (key) => storage.get(key),
    setItem: (key, value) => storage.set(key, value),
  });
  const display = await import('../../../shared/currency.js?first-load');
  assert.equal(display.fmtMoney(32000), '₡32,000');
  assert.equal(display.setCurrency('USD'), true);
  assert.equal(display.fmtMoney(0), '$0');
  assert.equal(display.fmtMoney(-260), '−\u2060$260');
  assert.equal(display.fmtMoney(16000, { sign: true }), '+\u2060$16,000');
  assert.equal(display.fmtMoney(2500000, { compact: true }), '$2.5M');
  assert.equal(display.fmtMoney(-0.3, { fractional: true }), '−\u2060$0.30');
  const message = 'Income ¤120, expenses ₡100.';
  assert.equal(display.localizeMoneyText(message), 'Income $120, expenses $100.');
  const reloaded = await import('../../../shared/currency.js?reloaded');
  assert.equal(reloaded.getCurrency(), 'USD');
  reloaded.setCurrency('city');
  assert.equal(reloaded.localizeMoneyText(message), 'Income ₡120, expenses ₡100.');
  assert.equal(storage.get('fable.currency'), 'city');
});

test('currency switches for the session when browser storage is blocked', async (t) => {
  const blocked = () => { throw Error('Storage blocked'); };
  useBrowserStorage(t, { getItem: blocked, setItem: blocked });
  const display = await import('../../../shared/currency.js?blocked-storage');
  assert.equal(display.getCurrency(), 'city');
  display.setCurrency('USD');
  assert.equal(display.fmtMoney(32000), '$32,000');
});

test('catalogue prices match each purchase and its contribution to weekly expenses', () => {
  const world = new World({ mapSize: 2048, seed: 1, time: 12 });
  const events = new EventBus();
  const services = new ServicesModel(world, events, world.economy);
  const economy = new Economy(world, events, services, world.rng);
  world.economy.money = 1_000_000;
  economy.recomputeRates();
  const catalogue = (id) => CATEGORIES.find((category) => category.id === id).items;
  assert.deepEqual(catalogue('services').map((item) => item.id).sort(), [...services.api.ids].sort());
  for (const [index, item] of catalogue('services').entries()) {
    const { money, expenses } = world.economy;
    assert.ok(services.place(item.id, index * 100, 0));
    economy.recomputeRates();
    assert.equal(money - world.economy.money, item.cost, item.id);
    assert.equal(world.economy.expenses - expenses, item.upkeep, item.id);
    assert.equal(item.options.upkeep, item.upkeep);
  }
  for (const item of catalogue('roads')) {
    const expenses = world.economy.expenses;
    world.roads.segments.set(item.id, { type: item.id, length: 100 });
    economy.recomputeRates();
    const ratePerMetre = (world.economy.expenses - expenses) / 100;
    assert.equal(item.options.upkeep, ratePerMetre, item.id);
    assert.ok(item.rows.find((row) => row.k === 'Upkeep').v.endsWith('₡' + ratePerMetre + '/m'), item.id);
  }
});
