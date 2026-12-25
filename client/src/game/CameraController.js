import * as THREE from 'three';

const BASE_FOV = 63;
const BOOST_FOV_BY_LEVEL = [63, 71, 75, 80];
const FOLLOW_DISTANCE = 8.4;
const BOOST_DIST_BY_LEVEL = [0, 0.7, 1.1, 1.55];
const FOLLOW_HEIGHT = 3.85;
const LOOK_AHEAD = 5.6;
const LOOK_HEIGHT = 1.65;
const BOOST_SHAKE_DURATION = 0.25;

export class CameraController {
  constructor(aspect = 16 / 9, far = 450) {
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, aspect, 0.25, far);
    this.currentPos = new THREE.Vector3();
    this.currentLook = new THREE.Vector3();
    this.desiredPos = new THREE.Vector3();
    this.desiredLook = new THREE.Vector3();

    // Micro-tremor sutil nos primeiros 0.25s ao estourar um turbo (Zero-Allocation)
    this._shakeTimer = 0;
    this._shakeAmp = 0;
    this._shakeTime = 0;
    this._lastBoostLevel = 0;
    this._lastBoostBurstSeq = 0;
  }

  setFarPlane(far) {
    if (far > 10 && Math.abs(this.camera.far - far) > 0.5) {
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
  }

  _getEffectiveBoostLevel(kartState) {
    const boostLvl = kartState.isBoosting ? Math.min(3, kartState.boostLevel || 1) : 0;
    return kartState.hasMask ? Math.max(boostLvl, 2) : boostLvl;
  }

  _computeTargets(kartState) {
    const forwardX = -Math.sin(kartState.heading);
    const forwardZ = -Math.cos(kartState.heading);
    const lvl = this._getEffectiveBoostLevel(kartState);
    const dist = FOLLOW_DISTANCE + BOOST_DIST_BY_LEVEL[lvl];

    this.desiredPos.set(
      kartState.position.x - forwardX * dist,
      kartState.position.y * 0.72 + FOLLOW_HEIGHT,
      kartState.position.z - forwardZ * dist
    );

    this.desiredLook.set(
      kartState.position.x + forwardX * LOOK_AHEAD,
      kartState.position.y * 0.85 + LOOK_HEIGHT,
      kartState.position.z + forwardZ * LOOK_AHEAD
    );
  }

  snapTo(kartState) {
    this._computeTargets(kartState);
    this.currentPos.copy(this.desiredPos);
    this.currentLook.copy(this.desiredLook);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
    this._shakeTimer = 0;
    this._lastBoostLevel = this._getEffectiveBoostLevel(kartState);
    this._lastBoostBurstSeq = kartState.boostBurstSeq || 0;
  }

  update(dt, kartState) {
    this._computeTargets(kartState);

    const posAlpha = 1 - Math.exp(-9.5 * dt);
    const lookAlpha = 1 - Math.exp(-12.5 * dt);

    this.currentPos.lerp(this.desiredPos, posAlpha);
    this.currentLook.lerp(this.desiredLook, lookAlpha);

    const lvl = this._getEffectiveBoostLevel(kartState);
    const burstSeq = kartState.boostBurstSeq || 0;
    if (lvl > this._lastBoostLevel || (burstSeq > 0 && burstSeq !== this._lastBoostBurstSeq)) {
      this._shakeTimer = BOOST_SHAKE_DURATION;
      this._shakeAmp = 0.055 + Math.max(1, lvl) * 0.024;
    }
    this._lastBoostLevel = lvl;
    this._lastBoostBurstSeq = burstSeq;

    this.camera.position.copy(this.currentPos);
    if (this._shakeTimer > 0) {
      this._shakeTimer = Math.max(0, this._shakeTimer - dt);
      this._shakeTime += dt;
      const decay = this._shakeTimer / BOOST_SHAKE_DURATION;
      const amp = this._shakeAmp * decay;
      this.camera.position.x += Math.sin(this._shakeTime * 62) * amp;
      this.camera.position.y += Math.cos(this._shakeTime * 74) * amp * 0.65;
    }

    this.camera.lookAt(this.currentLook);

    const targetFov = BOOST_FOV_BY_LEVEL[lvl];
    const fovAlpha = 1 - Math.exp(-7.5 * dt);
    const nextFov = this.camera.fov + (targetFov - this.camera.fov) * fovAlpha;

    if (Math.abs(nextFov - this.camera.fov) > 0.02) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }

  resize(width, height) {
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
}
