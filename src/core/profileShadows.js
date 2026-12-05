// Open a demo with ?demo=1&quality=low&debug=1&profile=shadows. Keep the tab visible.
export async function profileShadows(game) {
  const { engine } = game;
  await game.waitStable(90);
  const { info, shadowMap } = engine.renderer;
  const original = shadowMap.render;
  let shadowCalls = 0;
  let totalCalls = 0;
  const quality = engine.quality.name;
  let interrupted = document.hidden;
  const interrupt = () => { interrupted = true; };
  document.addEventListener('visibilitychange', interrupt);
  shadowMap.render = function (...args) {
    const before = info.render.calls;
    original.apply(this, args);
    shadowCalls += info.render.calls - before;
  };
  try {
    const first = engine.frame;
    const start = performance.now();
    for (let i = 0; i < 180; i++) {
      await game.waitStable(1);
      if (interrupted || engine.quality.name !== quality) {
        console.info('[shadow profile] Discarded sample after a visibility or quality change.');
        return;
      }
      totalCalls += info.render.calls;
    }
    const frames = engine.frame - first;
    const frameMs = (performance.now() - start) / frames;
    console.info('[shadow profile]', JSON.stringify({
      quality, cascades: engine.csm.lights.length, frames,
      shadowDrawsPerFrame: +(shadowCalls / frames).toFixed(1),
      totalDrawsPerFrame: +(totalCalls / frames).toFixed(1),
      frameMs: +frameMs.toFixed(2), fps: +(1000 / frameMs).toFixed(1),
    }));
  } finally {
    shadowMap.render = original;
    document.removeEventListener('visibilitychange', interrupt);
  }
}
