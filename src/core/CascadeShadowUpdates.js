import { Matrix4, Vector3 } from 'three';

const HALF_DEGREE_COS = Math.cos(Math.PI / 360);

export class CascadeShadowUpdates {
  constructor() {
    this.view = new Matrix4();
    this.projection = new Matrix4();
    this.lightDirection = new Vector3();
  }

  update(csm, camera, quality, frame) {
    const reuseDistant = quality === 'low' &&
      this.view.equals(camera.matrixWorld) && this.projection.equals(camera.projectionMatrix) &&
      this.lightDirection.dot(csm.lightDirection) >= HALF_DEGREE_COS;
    // Cascade zero follows nearby traffic every frame. Stagger the others so a stationary
    // view can use last frame's depth map and its matching shadow matrix for one more frame.
    for (let i = 1; i < csm.lights.length; i++) {
      const shadow = csm.lights[i].shadow;
      shadow.autoUpdate = !reuseDistant || !shadow.map || (frame + i) % 2 === 0;
    }
    this.view.copy(camera.matrixWorld);
    this.projection.copy(camera.projectionMatrix);
    this.lightDirection.copy(csm.lightDirection);
  }
}
