/** Browser regression exercised by `npm run check -- --quality-switch`. */
export async function checkQualitySwitch() {
  const { world, engine, waitStable } = window.__game;
  const built = world.roads.api.build([{ x: 0, z: 0 }, { x: 80, z: 0 }], 'local');
  const road = world.roads.segments.get(built.segments[0]);
  if (!road) throw new Error('Quality check could not build its test road');
  const treasury = world.economy.money;
  document.querySelector('button[aria-label="Settings"]').click();
  const buttons = document.querySelectorAll('[aria-label="Graphics quality"] button');
  const url = new URL(window.location.href);

  for (const [preset, ratio] of [['low', 1], ['high', 1.5]]) {
    const button = Array.from(buttons).find((item) => item.textContent === preset);
    if (!button) throw new Error(`Missing graphics preset button: ${preset}`);
    button.click();
    await waitStable(2);

    if (window.__game.world !== world || world.roads.segments.get(road.id) !== road || world.economy.money !== treasury) {
      throw new Error(`City or treasury changed when selecting ${preset}`);
    }
    url.searchParams.set('quality', preset);
    if (window.location.href !== url.href || engine.quality.name !== preset || !button.classList.contains('is-on')) {
      throw new Error(`Settings did not apply and retain the ${preset} preset`);
    }
    const reflectionStrength = world.terrain.api.water.uniforms.uReflectionStrength.value;
    if (reflectionStrength !== (preset === 'high' ? 1 : 0)) {
      throw new Error(`Water reflection strength was ${reflectionStrength} at ${preset}`);
    }
    const { width, height } = engine.renderer.domElement;
    if (engine.renderer.getPixelRatio() !== ratio || width !== Math.floor(window.innerWidth * ratio) || height !== Math.floor(window.innerHeight * ratio)) {
      throw new Error(`Unexpected drawing-buffer size at ${preset}: ${width} × ${height}`);
    }
    for (const target of [engine.composer.readBuffer, engine.composer.writeBuffer]) {
      if (target.width !== width || target.height !== height) {
        throw new Error(`Post-processing target is ${target.width} × ${target.height} at ${preset}, expected ${width} × ${height}`);
      }
    }
  }
}
