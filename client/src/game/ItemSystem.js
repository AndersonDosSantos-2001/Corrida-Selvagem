import * as THREE from 'three';
import {
  ITEM_IDS,
  ROULETTE_DURATION_SEC,
  rollItemForPosition,
} from './itemConfig.js';

const MAX_MUD = 20;
const MAX_TNT = 20;
const MAX_NITRO = 20;
const MAX_PROJECTILES = 16;

const MUD_BASE_RADIUS = 2.1;
const MUD_JUICED_SCALE = 1.4;
const CRATE_HAZARD_RADIUS = 1.85;
const PROJECTILE_HIT_RADIUS = 2.4;
const PROJECTILE_HIT_RADIUS_SQ = PROJECTILE_HIT_RADIUS * PROJECTILE_HIT_RADIUS;
const PROJECTILE_SPEED_NORMAL = 48;
const PROJECTILE_SPEED_JUICED = 62.4; // +30%
const PROJECTILE_MAX_LIFE = 5.5;

export function createHazardCrateTexture(kind = 'tnt') {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  if (kind === 'nitro') {
    ctx.fillStyle = '#14532d';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(9, 9, 110, 110);
    ctx.strokeStyle = '#bef264';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 112, 112);

    ctx.fillStyle = '#052e16';
    ctx.fillRect(10, 40, 108, 48);

    ctx.fillStyle = '#d9f99d';
    ctx.font = '900 31px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NITRO', 64, 65);
  } else {
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(9, 9, 110, 110);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 112, 112);

    ctx.fillStyle = '#18181b';
    ctx.fillRect(10, 40, 108, 48);

    ctx.fillStyle = '#fef08a';
    ctx.font = '900 40px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TNT', 64, 66);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMudTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, 128, 128);
  const grad = ctx.createRadialGradient(64, 64, 14, 64, 64, 60);
  grad.addColorStop(0, '#581c87');
  grad.addColorStop(0.45, '#4c1d0f');
  grad.addColorStop(0.82, '#3b2110');
  grad.addColorStop(1, 'rgba(59, 33, 16, 0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.fill();

  // Bolhas brilhantes de poção
  ctx.fillStyle = 'rgba(192, 132, 252, 0.72)';
  for (const [bx, by, br] of [
    [48, 52, 9],
    [82, 58, 7],
    [64, 80, 10],
    [54, 72, 5],
  ]) {
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCoconutTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#6b3a17';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#451a03';
  for (let i = 0; i < 24; i += 1) {
    ctx.fillRect(0, i * 6, 128, 2);
  }
  // 3 olhinhos clássicos do coco
  ctx.fillStyle = '#1c1917';
  for (const [cx, cy] of [
    [52, 54],
    [76, 54],
    [64, 74],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function wrapDeltaForwardU(fromU, toU) {
  let d = toU - fromU;
  if (d < 0) d += 1;
  return d;
}

/**
 * Gerencia inventário local, roleta balanceada, pool InstancedMesh de armadilhas (lama, TNT, NITRO)
 * e projéteis teleguiados (Coco). 0 Draw Calls extras quando vazio; máx 4 DC com itens ativos.
 */
export class ItemSystem {
  constructor(track, scene) {
    this.track = track;
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.disposables = { geometries: [], materials: [], textures: [] };

    // Inventário e roleta do jogador local
    this.heldItem = null;
    this.heldCharges = 0;
    this.rouletteTimer = 0;
    this.rouletteTickAcc = 0;
    this.rouletteDisplayIndex = 0;
    this.rouletteDisplayItem = null;
    this.roulettePendingMultiplier = false;

    // Coleções ativas na pista (sincronizadas com servidor)
    this.hazards = new Map();
    this.projectiles = new Map();

    // Objetos pré-alocados para Zero-Allocation
    this._dummy = new THREE.Object3D();
    this._tmpPos = new THREE.Vector3();
    this._tmpColor = new THREE.Color();
    this._elapsed = 0;

    this._buildPools();
  }

  _track(type, item) {
    this.disposables[type].push(item);
    return item;
  }

  _buildPools() {
    // 1. Pool Poças de Lama (0–1 DC)
    const mudGeo = this._track('geometries', new THREE.PlaneGeometry(4.2, 4.2));
    mudGeo.rotateX(-Math.PI / 2);
    const mudTex = this._track('textures', createMudTexture());
    const mudMat = this._track(
      'materials',
      new THREE.MeshBasicMaterial({
        map: mudTex,
        transparent: true,
        depthWrite: false,
      })
    );
    this.mudMesh = new THREE.InstancedMesh(mudGeo, mudMat, MAX_MUD);
    this.mudMesh.frustumCulled = false;
    this.mudMesh.visible = false;
    this.group.add(this.mudMesh);

    // 2. Pool Caixas TNT (0–1 DC)
    const crateGeo = this._track('geometries', new THREE.BoxGeometry(1.42, 1.42, 1.42));
    const tntTex = this._track('textures', createHazardCrateTexture('tnt'));
    const tntMat = this._track('materials', new THREE.MeshLambertMaterial({ map: tntTex }));
    this.tntMesh = new THREE.InstancedMesh(crateGeo, tntMat, MAX_TNT);
    this.tntMesh.frustumCulled = false;
    this.tntMesh.visible = false;
    this.group.add(this.tntMesh);

    // 3. Pool Caixas NITRO (0–1 DC)
    const nitroTex = this._track('textures', createHazardCrateTexture('nitro'));
    const nitroMat = this._track(
      'materials',
      new THREE.MeshLambertMaterial({
        map: nitroTex,
        emissive: 0x22c55e,
        emissiveIntensity: 0.35,
      })
    );
    this.nitroMesh = new THREE.InstancedMesh(crateGeo, nitroMat, MAX_NITRO);
    this.nitroMesh.frustumCulled = false;
    this.nitroMesh.visible = false;
    this.group.add(this.nitroMesh);

    // 4. Pool Cocos Teleguiados (0–1 DC)
    const cocoGeo = this._track('geometries', new THREE.DodecahedronGeometry(0.62, 1));
    const cocoTex = this._track('textures', createCoconutTexture());
    const cocoMat = this._track(
      'materials',
      new THREE.MeshLambertMaterial({ map: cocoTex, color: 0xffffff })
    );
    this.projMesh = new THREE.InstancedMesh(cocoGeo, cocoMat, MAX_PROJECTILES);
    this.projMesh.frustumCulled = false;
    this.projMesh.visible = false;
    for (let i = 0; i < MAX_PROJECTILES; i += 1) {
      this.projMesh.setColorAt(i, this._tmpColor.setHex(0xffffff));
    }
    if (this.projMesh.instanceColor) this.projMesh.instanceColor.needsUpdate = true;
    this.group.add(this.projMesh);
  }

  get isRolling() {
    return this.rouletteTimer > 0;
  }

  get hasItem() {
    return Boolean(this.heldItem && this.heldCharges > 0);
  }

  /**
   * Inicia roleta de 0.9s se o slot estiver livre.
   * Retorna false se já segurar item ou estiver rolando (para conceder frutas bônus).
   */
  startRoulette(isMultiplier = false) {
    if (this.hasItem || this.isRolling) return false;
    this.rouletteTimer = ROULETTE_DURATION_SEC;
    this.rouletteTickAcc = 0;
    this.roulettePendingMultiplier = Boolean(isMultiplier);
    this.rouletteDisplayIndex = Math.floor(Math.random() * ITEM_IDS.length);
    this.rouletteDisplayItem = ITEM_IDS[this.rouletteDisplayIndex];
    return true;
  }

  /**
   * Atualiza roleta e devolve o item sorteado no instante em que trava, ou null.
   */
  updateRoulette(dt, rank, totalRacers) {
    if (this.rouletteTimer <= 0) return null;

    this.rouletteTimer = Math.max(0, this.rouletteTimer - dt);
    this.rouletteTickAcc += dt;
    if (this.rouletteTickAcc >= 0.075) {
      this.rouletteTickAcc = 0;
      this.rouletteDisplayIndex = (this.rouletteDisplayIndex + 1) % ITEM_IDS.length;
      this.rouletteDisplayItem = ITEM_IDS[this.rouletteDisplayIndex];
    }

    if (this.rouletteTimer === 0) {
      const rolled = rollItemForPosition(rank, totalRacers, this.roulettePendingMultiplier);
      this.heldItem = rolled;
      this.heldCharges = this.roulettePendingMultiplier ? 3 : 1;
      this.rouletteDisplayItem = rolled;
      this.roulettePendingMultiplier = false;
      return { itemId: rolled, charges: this.heldCharges };
    }

    return null;
  }

  /**
   * Usa 1 carga do item atual do jogador local.
   * Retorna descritor de ação ('self' | 'hazard' | 'projectile') ou null.
   */
  consumeLocalItem(physics, currentU, remoteKarts) {
    if (!this.hasItem || this.isRolling) return null;

    const itemId = this.heldItem;
    const juiced = physics.isJuiced;
    this.heldCharges -= 1;
    if (this.heldCharges <= 0) {
      this.heldItem = null;
      this.heldCharges = 0;
    }

    if (itemId === 'turbo') {
      physics.triggerItemTurbo(juiced);
      return { kind: 'self', itemId, juiced };
    }

    if (itemId === 'shield') {
      physics.activateShield(juiced);
      return { kind: 'self', itemId, juiced };
    }

    if (itemId === 'mask') {
      physics.activateMask(juiced);
      return { kind: 'self', itemId, juiced };
    }

    const forwardX = -Math.sin(physics.heading);
    const forwardZ = -Math.cos(physics.heading);

    if (itemId === 'mud' || itemId === 'tnt') {
      const dropPos = this._tmpPos.set(
        physics.position.x - forwardX * 3.1,
        physics.position.y,
        physics.position.z - forwardZ * 3.1
      );
      const info = this.track.findClosestPoint(dropPos);
      const maxLat = this.track.getMaxLateral() - 0.9;
      const clampedLat = Math.max(-maxLat, Math.min(maxLat, info.lateralOffset));
      const x = info.centerX + info.rightX * clampedLat;
      const z = info.centerZ + info.rightZ * clampedLat;
      const y = info.groundY;

      return {
        kind: 'hazard',
        itemId,
        type: itemId === 'tnt' && juiced ? 'nitro' : itemId,
        juiced,
        x,
        y,
        z,
        u: info.u,
      };
    }

    if (itemId === 'coconut') {
      const trackLen = this.track.getTrackLength() || 600;
      const launchU = ((currentU + 2.8 / trackLen) % 1 + 1) % 1;
      const launchPos = this._tmpPos.set(
        physics.position.x + forwardX * 2.8,
        physics.position.y,
        physics.position.z + forwardZ * 2.8
      );
      const info = this.track.findClosestPoint(launchPos);
      const targetId = this._findBestTargetAhead(launchU, remoteKarts, juiced ? 0.44 : 0.32);

      return {
        kind: 'projectile',
        itemId,
        type: 'coconut',
        juiced,
        x: launchPos.x,
        y: info.groundY + 0.72,
        z: launchPos.z,
        u: launchU,
        lateral: info.lateralOffset,
        targetId,
      };
    }

    return null;
  }

  _findBestTargetAhead(fromU, remoteKarts, maxAheadU) {
    if (!remoteKarts || remoteKarts.size === 0) return null;
    let bestId = null;
    let bestDelta = maxAheadU;

    for (const remote of remoteKarts.values()) {
      const rInfo = this.track.findClosestPoint(remote.getPosition());
      const dU = wrapDeltaForwardU(fromU, rInfo.u);
      if (dU > 0.004 && dU < bestDelta) {
        bestDelta = dU;
        bestId = remote.id;
      }
    }
    return bestId;
  }

  addHazard(data, localPlayerId, now = Date.now()) {
    if (!data?.hazardId) return;
    if (this.hazards.size >= MAX_MUD + MAX_TNT + MAX_NITRO) {
      const oldestKey = this.hazards.keys().next().value;
      if (oldestKey) this.hazards.delete(oldestKey);
    }

    this.hazards.set(data.hazardId, {
      hazardId: data.hazardId,
      ownerId: data.ownerId || '',
      type: data.type || 'mud',
      juiced: Boolean(data.juiced),
      x: data.x ?? 0,
      y: data.y ?? 0,
      z: data.z ?? 0,
      u: data.u ?? 0,
      phase: (this.hazards.size * 1.13) % (Math.PI * 2),
      ownerIgnoreUntil: data.ownerId === localPlayerId ? now + 700 : 0,
    });
  }

  removeHazard(hazardId) {
    this.hazards.delete(hazardId);
  }

  checkLocalHazardCollision(kartPos, groundY, now = Date.now()) {
    if (this.hazards.size === 0) return null;
    // Permite saltar por cima de poças e caixas baixas se estiver bem alto no ar
    if (kartPos.y - groundY > 1.55) return null;

    const kx = kartPos.x;
    const kz = kartPos.z;

    for (const h of this.hazards.values()) {
      if (h.ownerIgnoreUntil > now) continue;
      const radius =
        h.type === 'mud'
          ? MUD_BASE_RADIUS * (h.juiced ? MUD_JUICED_SCALE : 1)
          : CRATE_HAZARD_RADIUS;
      const dx = kx - h.x;
      const dz = kz - h.z;
      if (dx * dx + dz * dz <= radius * radius) {
        return h;
      }
    }
    return null;
  }

  addProjectile(data) {
    if (!data?.projId) return;
    if (this.projectiles.size >= MAX_PROJECTILES) {
      const oldestKey = this.projectiles.keys().next().value;
      if (oldestKey) this.projectiles.delete(oldestKey);
    }

    let lateral = typeof data.lateral === 'number' ? data.lateral : 0;
    if (typeof data.lateral !== 'number') {
      this._tmpPos.set(data.x ?? 0, data.y ?? 0, data.z ?? 0);
      lateral = this.track.findClosestPoint(this._tmpPos).lateralOffset;
    }

    this.projectiles.set(data.projId, {
      projId: data.projId,
      ownerId: data.ownerId || '',
      type: data.type || 'coconut',
      juiced: Boolean(data.juiced),
      x: data.x ?? 0,
      y: data.y ?? 0.72,
      z: data.z ?? 0,
      u: data.u ?? 0,
      lateral,
      targetId: data.targetId || null,
      speed: data.juiced ? PROJECTILE_SPEED_JUICED : PROJECTILE_SPEED_NORMAL,
      life: 0,
      resolved: false,
    });
  }

  removeProjectile(projId) {
    this.projectiles.delete(projId);
  }

  update(dt, remoteKarts, localPlayerId, onProjectileHit) {
    this._elapsed += dt;
    const t = this._elapsed;
    const trackLen = this.track.getTrackLength() || 600;
    const maxLat = this.track.getMaxLateral() - 1.0;

    // 1. Atualiza projéteis teleguiados (Coco segue a curva da pista e trava no alvo à frente)
    let projCount = 0;
    for (const p of this.projectiles.values()) {
      p.life += dt;
      const du = (p.speed * dt) / trackLen;
      p.u = (p.u + du) % 1;

      // Rastreamento dinâmico do adversário à frente
      let targetKart = p.targetId ? remoteKarts?.get(p.targetId) : null;
      if (!targetKart && remoteKarts && remoteKarts.size > 0) {
        const acquired = this._findBestTargetAhead(p.u, remoteKarts, p.juiced ? 0.42 : 0.30);
        if (acquired) {
          p.targetId = acquired;
          targetKart = remoteKarts.get(acquired);
        }
      }

      if (targetKart) {
        const tInfo = this.track.findClosestPoint(targetKart.getPosition());
        const dU = wrapDeltaForwardU(p.u, tInfo.u);
        if (dU < (p.juiced ? 0.45 : 0.34)) {
          const steerSpeed = p.juiced ? 18 : 11;
          const alpha = 1 - Math.exp(-steerSpeed * dt);
          p.lateral += (tInfo.lateralOffset - p.lateral) * alpha;
        }
      } else {
        // Sem alvo: estabiliza próximo ao centro da pista seguindo a curva
        p.lateral *= 1 - Math.min(1, 2.2 * dt);
      }

      if (p.lateral < -maxLat) p.lateral = -maxLat;
      else if (p.lateral > maxLat) p.lateral = maxLat;

      this.track.sampleTrackPoint(p.u, p.lateral, this._tmpPos);
      p.x = this._tmpPos.x;
      p.y = this._tmpPos.y + 0.72;
      p.z = this._tmpPos.z;

      // Detecção de colisão autoritativa pelo atirador (evita duplicatas em LAN)
      if (!p.resolved && p.ownerId === localPlayerId) {
        if (p.life >= 0.16 && remoteKarts && remoteKarts.size > 0) {
          for (const remote of remoteKarts.values()) {
            const rPos = remote.getPosition();
            if (Math.abs(p.y - (rPos.y + 0.7)) > 2.2) continue;
            const dx = p.x - rPos.x;
            const dz = p.z - rPos.z;
            if (dx * dx + dz * dz <= PROJECTILE_HIT_RADIUS_SQ) {
              p.resolved = true;
              onProjectileHit?.(p.projId, remote.id);
              break;
            }
          }
        }
        if (!p.resolved && p.life >= PROJECTILE_MAX_LIFE) {
          p.resolved = true;
          onProjectileHit?.(p.projId, null);
        }
      }

      if (!p.resolved && projCount < MAX_PROJECTILES) {
        const s = p.juiced ? 1.2 : 1.0;
        this._dummy.position.set(p.x, p.y, p.z);
        this._dummy.rotation.set(t * 14, t * 8, 0);
        this._dummy.scale.set(s, s, s);
        this._dummy.updateMatrix();
        this.projMesh.setMatrixAt(projCount, this._dummy.matrix);
        this.projMesh.setColorAt(
          projCount,
          this._tmpColor.setHex(p.juiced ? 0xfbbf24 : 0xffffff)
        );
        projCount += 1;
      }
    }

    this.projMesh.count = projCount;
    this.projMesh.visible = projCount > 0;
    if (projCount > 0) {
      this.projMesh.instanceMatrix.needsUpdate = true;
      if (this.projMesh.instanceColor) this.projMesh.instanceColor.needsUpdate = true;
    }

    // 2. Atualiza InstancedMeshes das armadilhas (lama, TNT, NITRO)
    let mudCount = 0;
    let tntCount = 0;
    let nitroCount = 0;

    for (const h of this.hazards.values()) {
      if (h.type === 'mud') {
        if (mudCount >= MAX_MUD) continue;
        const s = h.juiced ? MUD_JUICED_SCALE : 1.0;
        this._dummy.position.set(h.x, h.y + 0.085, h.z);
        this._dummy.rotation.set(0, h.phase, 0);
        this._dummy.scale.set(s, 1, s);
        this._dummy.updateMatrix();
        this.mudMesh.setMatrixAt(mudCount, this._dummy.matrix);
        mudCount += 1;
      } else if (h.type === 'nitro') {
        if (nitroCount >= MAX_NITRO) continue;
        // Nitro verde pula e pulsa freneticamente como no Crash!
        const hop = Math.abs(Math.sin(t * 6.5 + h.phase)) * 0.34;
        const pulse = 1 + Math.sin(t * 12 + h.phase) * 0.08;
        this._dummy.position.set(h.x, h.y + 0.74 + hop, h.z);
        this._dummy.rotation.set(0, t * 1.1 + h.phase, Math.sin(t * 8 + h.phase) * 0.08);
        this._dummy.scale.set(pulse, pulse, pulse);
        this._dummy.updateMatrix();
        this.nitroMesh.setMatrixAt(nitroCount, this._dummy.matrix);
        nitroCount += 1;
      } else {
        if (tntCount >= MAX_TNT) continue;
        this._dummy.position.set(h.x, h.y + 0.74, h.z);
        this._dummy.rotation.set(0, h.phase, 0);
        this._dummy.scale.set(1, 1, 1);
        this._dummy.updateMatrix();
        this.tntMesh.setMatrixAt(tntCount, this._dummy.matrix);
        tntCount += 1;
      }
    }

    this.mudMesh.count = mudCount;
    this.mudMesh.visible = mudCount > 0;
    if (mudCount > 0) this.mudMesh.instanceMatrix.needsUpdate = true;

    this.tntMesh.count = tntCount;
    this.tntMesh.visible = tntCount > 0;
    if (tntCount > 0) this.tntMesh.instanceMatrix.needsUpdate = true;

    this.nitroMesh.count = nitroCount;
    this.nitroMesh.visible = nitroCount > 0;
    if (nitroCount > 0) this.nitroMesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.group);
    this.disposables.geometries.forEach((g) => g.dispose());
    this.disposables.materials.forEach((m) => m.dispose());
    this.disposables.textures.forEach((t) => t.dispose());
    this.hazards.clear();
    this.projectiles.clear();
  }
}
