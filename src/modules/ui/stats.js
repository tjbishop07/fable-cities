// A demo fast-forward emits thousands of hourly changes in a single task. Read the latest
// state once when that task finishes, before the browser paints the HUD.
export function watchCityStats(events, refresh) {
  let pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    queueMicrotask(() => {
      if (!pending) return;
      pending = false;
      refresh();
    });
  }

  const subscriptions = ['sim:tick', 'economy:changed', 'milestone'].map(name => events.on(name, schedule));
  return () => {
    pending = false;
    for (const off of subscriptions) off();
  };
}
