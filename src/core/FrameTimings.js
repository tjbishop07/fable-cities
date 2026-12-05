/** Rolling statistics for synchronous frame work and visible animation-loop cadence. */
const WINDOW = 90;

export class FrameTimings {
  constructor() {
    this.cpuSamples = new Float32Array(WINDOW);
    this.cpuCount = 0;
    // 91 callback timestamps span 90 complete frame intervals.
    this.timestamps = new Float64Array(WINDOW + 1);
    this.timestampCount = 0;
  }

  resetCadence() {
    this.timestampCount = 0;
  }

  record(cpuMs, timestamp) {
    this.cpuSamples[this.cpuCount++ % this.cpuSamples.length] = cpuMs;
    if (timestamp != null) this.timestamps[this.timestampCount++ % this.timestamps.length] = timestamp;
  }

  stats() {
    const cpuCount = Math.min(this.cpuCount, this.cpuSamples.length);
    let cpuTotal = 0, cpuMax = 0;
    for (let i = 0; i < cpuCount; i++) {
      cpuTotal += this.cpuSamples[i];
      cpuMax = Math.max(cpuMax, this.cpuSamples[i]);
    }

    const count = Math.min(this.timestampCount, this.timestamps.length);
    let fps = 0;
    if (count > 1) {
      const oldest = this.timestamps[(this.timestampCount - count) % this.timestamps.length];
      const newest = this.timestamps[(this.timestampCount - 1) % this.timestamps.length];
      if (newest > oldest) fps = 1000 * (count - 1) / (newest - oldest);
    }
    return {
      cpuFrameMs: cpuCount ? +(cpuTotal / cpuCount).toFixed(2) : 0,
      cpuFrameMaxMs: +cpuMax.toFixed(2),
      fpsEstimate: +fps.toFixed(1),
    };
  }
}
