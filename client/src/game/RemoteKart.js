import * as THREE from 'three';
import { KartMesh } from './KartMesh.js';

const TELEPORT_DIST_SQ = 25 * 25;
const LERP_RATE = 14;

/**
 * Representa um kart adversário remoto com interpolação suave a 60 FPS (Zero-Allocation),
 * incluindo derrapagem lateral, faíscas, Fogo Azul, escudo, máscara, giro e TNT na cabeça.
 */
export class RemoteKart {
  constructor({ id, name, animal, kart, startTransform, qualityConfig }) {
    this.id = id;
    this.name = name || 'Piloto';
    this.animal = animal;
    this.kart = kart;

    this.kartMesh = new KartMesh({
      animal,
      kart,
      playerName: this.name,
      qualityConfig,
      isRemote: true,
    });
    this.group = this.kartMesh.group;

    // Estado atual interpolado e estado alvo da rede (vetores pré-alocados)
    this.currentPos = new THREE.Vector3();
    this.targetPos = new THREE.Vector3();
    this.currentRy = 0;
    this.targetRy = 0;

    this.speed = 0;
    this.targetSpeed = 0;
    this.steer = 0;
    this.targetSteer = 0;
    this.roll = 0;
    this.targetRoll = 0;
    this.pitch = 0;
    this.targetPitch = 0;
    this.airHeight = 0;
    this.targetAirHeight = 0;
    this.driftAngle = 0;
    this.targetDriftAngle = 0;
    this.driftSparkState = 0;
    this.boostLevel = 0;

    // Flags visuais da Fase 5
    this.shieldState = 0;
    this.hasMask = false;
    this.isSpinning = false;
    this.hasTnt = false;
    this.spinAngle = 0;

    this.hasReceivedNetworkPos = false;

    this._visualParams = {
      speed: 0,
      steerInput: 0,
      bodyRoll: 0,
      pitch: 0,
      isBoosting: false,
      boostLevel: 0,
      driftVisualAngle: 0,
      driftSparkState: 0,
      spinVisualAngle: 0,
      shieldState: 0,
      hasMask: false,
      hasTnt: false,
      tntTimer: 0,
      airHeight: 0,
      dt: 0,
    };

    if (startTransform) {
      this.currentPos.copy(startTransform.position);
      this.targetPos.copy(startTransform.position);
      this.currentRy = startTransform.rotationY;
      this.targetRy = startTransform.rotationY;
      this.group.position.copy(this.currentPos);
      this.group.rotation.y = this.currentRy;
    }
  }

  applyNetworkState(data) {
    if (!data) return;
    if (data.hasPos === 0 || data.hasPos === false) return;

    this.targetPos.set(data.x ?? 0, data.y ?? 0, data.z ?? 0);
    this.targetRy = data.ry ?? 0;
    this.targetSpeed = data.spd ?? 0;
    this.targetSteer = data.str ?? 0;
    this.targetRoll = data.roll ?? 0;
    this.targetPitch = data.pitch ?? 0;
    this.targetAirHeight = data.air ?? 0;
    this.targetDriftAngle = data.da ?? 0;
    this.driftSparkState = data.ds ?? 0;
    this.boostLevel = typeof data.bst === 'number' ? data.bst : data.bst ? 1 : 0;

    this.shieldState = typeof data.shd === 'number' ? data.shd : 0;
    this.hasMask = Boolean(data.msk);
    this.isSpinning = Boolean(data.spn);
    this.hasTnt = Boolean(data.tnt);

    if (!this.hasReceivedNetworkPos) {
      this.hasReceivedNetworkPos = true;
      const dx = this.targetPos.x - this.currentPos.x;
      const dy = this.targetPos.y - this.currentPos.y;
      const dz = this.targetPos.z - this.currentPos.z;
      if (dx * dx + dy * dy + dz * dz > 16) {
        this.currentPos.copy(this.targetPos);
        this.currentRy = this.targetRy;
      }
    }
  }

  update(dt) {
    const dx = this.targetPos.x - this.currentPos.x;
    const dy = this.targetPos.y - this.currentPos.y;
    const dz = this.targetPos.z - this.currentPos.z;
    const distSq = dx * dx + dy * dy + dz * dz;

    if (distSq > TELEPORT_DIST_SQ) {
      this.currentPos.copy(this.targetPos);
      this.currentRy = this.targetRy;
      this.speed = this.targetSpeed;
      this.steer = this.targetSteer;
      this.roll = this.targetRoll;
      this.pitch = this.targetPitch;
      this.airHeight = this.targetAirHeight;
      this.driftAngle = this.targetDriftAngle;
    } else {
      const alpha = 1 - Math.exp(-LERP_RATE * dt);
      this.currentPos.lerp(this.targetPos, alpha);

      const angleDiff = Math.atan2(
        Math.sin(this.targetRy - this.currentRy),
        Math.cos(this.targetRy - this.currentRy)
      );
      this.currentRy += angleDiff * alpha;

      this.speed += (this.targetSpeed - this.speed) * alpha;
      this.steer += (this.targetSteer - this.steer) * alpha;
      this.roll += (this.targetRoll - this.roll) * alpha;
      this.pitch += (this.targetPitch - this.pitch) * alpha;
      this.airHeight += (this.targetAirHeight - this.airHeight) * alpha;
      this.driftAngle += (this.targetDriftAngle - this.driftAngle) * alpha;
    }

    if (this.isSpinning) {
      this.spinAngle += 13.5 * dt;
    } else if (this.spinAngle !== 0) {
      this.spinAngle = 0;
    }

    this.group.position.copy(this.currentPos);
    this.group.rotation.y = this.currentRy;

    const vp = this._visualParams;
    vp.speed = this.speed;
    vp.steerInput = this.steer;
    vp.bodyRoll = this.roll;
    vp.pitch = this.pitch;
    vp.isBoosting = this.boostLevel > 0;
    vp.boostLevel = this.boostLevel;
    vp.driftVisualAngle = this.driftAngle;
    vp.driftSparkState = this.driftSparkState;
    vp.spinVisualAngle = this.spinAngle;
    vp.shieldState = this.shieldState;
    vp.hasMask = this.hasMask;
    vp.hasTnt = this.hasTnt;
    vp.tntTimer = 0;
    vp.airHeight = this.airHeight;
    vp.dt = dt;
    this.kartMesh.updateVisuals(vp);
  }

  getPosition() {
    return this.currentPos;
  }

  setRealShadowsEnabled(enabled) {
    this.kartMesh.setRealShadowsEnabled(enabled);
  }

  dispose() {
    this.kartMesh.dispose();
  }
}
