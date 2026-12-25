import * as THREE from 'three';
import { createChevronTexture } from './TrackBuilder.js';
import {
  CRATE_BLUEPRINTS,
  CRATE_RESPAWN_MS,
  MECHANISM_DURATION_MS,
  TRACK_MECHANISMS,
} from './itemConfig.js';

const CRATE_SIZE = 1.55;
const CRATE_HIT_RADIUS = 2.08;
const CRATE_HIT_RADIUS_SQ = CRATE_HIT_RADIUS * CRATE_HIT_RADIUS;
const CRATE_RESPAWN_POP_SEC = 0.28;
const MAX_SHARDS = 32;

const CRATE_COLORS = {
  item: 0xf59e0b,
  fruit: 0x22c55e,
  multiplier: 0xa855f7,
  trigger: 0xef4444,
};

function createCrateTexture(type) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  if (type === 'item') {
    ctx.fillStyle = '#c26912';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(10, 10, 108, 108);
    // Tábuas diagonais estilizadas
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 112, 112);
    ctx.beginPath();
    ctx.moveTo(12, 12);
    ctx.lineTo(116, 116);
    ctx.stroke();

    ctx.fillStyle = '#78350f';
    ctx.font = '900 80px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 67, 72);

    ctx.fillStyle = '#fef08a';
    ctx.fillText('?', 64, 68);
  } else if (type === 'fruit') {
    ctx.fillStyle = '#5c3a1a';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#15803d';
    ctx.fillRect(10, 10, 108, 108);
    ctx.strokeStyle = '#854d0e';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 112, 112);

    // Fruta tropical selvagem estilizada (estilo Wumpa/Manga vibrante)
    const grad = ctx.createRadialGradient(58, 56, 8, 64, 68, 36);
    grad.addColorStop(0, '#fef08a');
    grad.addColorStop(0.55, '#f97316');
    grad.addColorStop(1, '#dc2626');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(64, 70, 30, 34, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Folhinha verde no topo
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.ellipse(74, 34, 16, 8, -0.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'multiplier') {
    ctx.fillStyle = '#4c1d95';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#7c3aed';
    ctx.fillRect(10, 10, 108, 108);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 9;
    ctx.strokeRect(8, 8, 112, 112);

    // Cantoneiras douradas
    ctx.fillStyle = '#fde047';
    ctx.fillRect(4, 4, 20, 20);
    ctx.fillRect(104, 4, 20, 20);
    ctx.fillRect(4, 104, 20, 20);
    ctx.fillRect(104, 104, 20, 20);

    ctx.fillStyle = '#2e1065';
    ctx.font = '900 58px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('x3', 67, 71);

    ctx.fillStyle = '#fef08a';
    ctx.fillText('x3', 64, 67);
  } else {
    // Caixa de Ativação (!) metálica/vermelha
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#475569';
    ctx.fillRect(10, 10, 108, 108);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 9;
    ctx.strokeRect(8, 8, 112, 112);

    // Rebites metálicos
    ctx.fillStyle = '#cbd5e1';
    for (const [rx, ry] of [
      [20, 20],
      [108, 20],
      [20, 108],
      [108, 108],
    ]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#7f1d1d';
    ctx.font = '900 84px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 67, 72);

    ctx.fillStyle = '#fca5a5';
    ctx.fillText('!', 64, 68);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Gerencia todas as caixas (4 InstancedMeshes = 4 Draw Calls),
 * bursts de quebra em pool (0–1 DC) e os 2 mecanismos temporários da pista (0–2 DC).
 * Loop 100% Zero-Allocation.
 */
export class CrateManager {
  constructor(track, scene) {
    this.track = track;
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.disposables = { geometries: [], materials: [], textures: [] };
    this.crates = [];
    this.crateById = new Map();
    this.typeBuckets = {
      item: { mesh: null, crates: [] },
      fruit: { mesh: null, crates: [] },
      multiplier: { mesh: null, crates: [] },
      trigger: { mesh: null, crates: [] },
    };

    // Estado dos 2 mecanismos de pista (ativados por 8s ao quebrar caixa !)
    this.mechanisms = {
      super_turbo: { activeUntil: 0, mesh: null, texture: null },
      moving_logs: { activeUntil: 0, mesh: null, logs: [] },
    };

    // Pool de estilhaços (burst simples ao quebrar caixa)
    this.shards = [];
    this.activeShardCount = 0;
    this.burstMesh = null;

    // Objetos temporários pré-alocados (Zero-Allocation)
    this._dummy = new THREE.Object3D();
    this._tmpPos = new THREE.Vector3();
    this._tmpTan = new THREE.Vector3();
    this._tmpRight = new THREE.Vector3();
    this._tmpColor = new THREE.Color();
    this._mechResult = {
      onSuperTurbo: false,
      hitBarrier: false,
    };

    this.elapsed = 0;

    this._buildCrates();
    this._buildBurstPool();
    this._buildMechanisms();
  }

  _track(type, item) {
    this.disposables[type].push(item);
    return item;
  }

  _buildCrates() {
    const sharedGeo = this._track(
      'geometries',
      new THREE.BoxGeometry(CRATE_SIZE, CRATE_SIZE, CRATE_SIZE)
    );

    const grouped = {
      item: [],
      fruit: [],
      multiplier: [],
      trigger: [],
    };

    for (let i = 0; i < CRATE_BLUEPRINTS.length; i += 1) {
      const bp = CRATE_BLUEPRINTS[i];
      this.track.sampleTrackPoint(bp.u, bp.lateral, this._tmpPos);
      const bucketList = grouped[bp.type];
      const instanceIndex = bucketList.length;

      const crate = {
        id: bp.id,
        type: bp.type,
        mechanismId: bp.mechanismId || null,
        u: bp.u,
        lateral: bp.lateral,
        x: this._tmpPos.x,
        baseY: this._tmpPos.y + 1.08,
        z: this._tmpPos.z,
        phase: (bp.id * 0.73) % (Math.PI * 2),
        instanceIndex,
        active: true,
        respawnAt: 0,
        popTimer: 0,
      };

      bucketList.push(crate);
      this.crates.push(crate);
      this.crateById.set(crate.id, crate);
    }

    const types = ['item', 'fruit', 'multiplier', 'trigger'];
    for (let t = 0; t < types.length; t += 1) {
      const type = types[t];
      const list = grouped[type];
      if (list.length === 0) continue;

      const tex = this._track('textures', createCrateTexture(type));
      const mat = this._track(
        'materials',
        new THREE.MeshLambertMaterial({ map: tex })
      );
      const mesh = new THREE.InstancedMesh(sharedGeo, mat, list.length);
      mesh.frustumCulled = false;

      for (let i = 0; i < list.length; i += 1) {
        const c = list[i];
        this._dummy.position.set(c.x, c.baseY, c.z);
        this._dummy.rotation.set(0, c.phase, 0);
        this._dummy.scale.set(1, 1, 1);
        this._dummy.updateMatrix();
        mesh.setMatrixAt(i, this._dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;

      this.group.add(mesh);
      this.typeBuckets[type].mesh = mesh;
      this.typeBuckets[type].crates = list;
    }
  }

  _buildBurstPool() {
    const shardGeo = this._track('geometries', new THREE.BoxGeometry(0.36, 0.36, 0.36));
    const shardMat = this._track(
      'materials',
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    const mesh = new THREE.InstancedMesh(shardGeo, shardMat, MAX_SHARDS);
    mesh.frustumCulled = false;
    mesh.visible = false;

    this._dummy.position.set(0, -100, 0);
    this._dummy.scale.set(0, 0, 0);
    this._dummy.updateMatrix();

    for (let i = 0; i < MAX_SHARDS; i += 1) {
      mesh.setMatrixAt(i, this._dummy.matrix);
      mesh.setColorAt(i, this._tmpColor.setHex(0xf59e0b));
      this.shards.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        life: 0,
        maxLife: 0.42,
      });
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    this.burstMesh = mesh;
    this.group.add(mesh);
  }

  _buildMechanisms() {
    // Mecanismo A: Faixa extra de super-turbo ciano brilhante
    const turboCfg = TRACK_MECHANISMS.super_turbo;
    const segs = 12;
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= segs; i += 1) {
      const t = i / segs;
      const u = turboCfg.uStart + (turboCfg.uEnd - turboCfg.uStart) * t;
      this.track.sampleTrackPoint(u, -turboCfg.halfWidth, this._tmpPos);
      positions.push(this._tmpPos.x, this._tmpPos.y + 0.095, this._tmpPos.z);

      this.track.sampleTrackPoint(u, turboCfg.halfWidth, this._tmpPos);
      positions.push(this._tmpPos.x, this._tmpPos.y + 0.095, this._tmpPos.z);

      uvs.push(0, t * 4.2, 1, t * 4.2);

      if (i < segs) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const turboGeo = this._track('geometries', new THREE.BufferGeometry());
    turboGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    turboGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    turboGeo.setIndex(indices);
    turboGeo.computeVertexNormals();

    const turboTex = this._track(
      'textures',
      createChevronTexture({ bg: '#083344', primary: '#22d3ee', secondary: '#e0f2fe' })
    );
    const turboMat = this._track(
      'materials',
      new THREE.MeshLambertMaterial({
        map: turboTex,
        emissive: 0x06b6d4,
        emissiveMap: turboTex,
        emissiveIntensity: 0.85,
      })
    );
    const turboMesh = new THREE.Mesh(turboGeo, turboMat);
    turboMesh.visible = false;
    this.group.add(turboMesh);

    this.mechanisms.super_turbo.mesh = turboMesh;
    this.mechanisms.super_turbo.texture = turboTex;

    // Mecanismo B: 3 barreiras/troncos móveis em 1 único InstancedMesh (0–1 DC)
    const logCfg = TRACK_MECHANISMS.moving_logs;
    const logGeo = this._track(
      'geometries',
      new THREE.CylinderGeometry(logCfg.radius, logCfg.radius, logCfg.halfLength * 2, 8)
    );
    logGeo.rotateZ(Math.PI / 2); // Alinha o cilindro horizontalmente (eixo X local = largura da pista)

    const logColor =
      this.track.theme.propStyle === 'ice'
        ? 0x38bdf8
        : this.track.theme.propStyle === 'canyon'
          ? 0xc2410c
          : 0x78350f;
    const logMat = this._track(
      'materials',
      new THREE.MeshLambertMaterial({
        color: logColor,
        emissive: 0x451a03,
        emissiveIntensity: 0.22,
      })
    );
    const logMesh = new THREE.InstancedMesh(logGeo, logMat, logCfg.uPositions.length);
    logMesh.frustumCulled = false;
    logMesh.visible = false;

    const logs = [];
    for (let i = 0; i < logCfg.uPositions.length; i += 1) {
      const u = logCfg.uPositions[i];
      this.track.sampleTrackPoint(u, 0, this._tmpPos, this._tmpTan, this._tmpRight);
      const rotY = Math.atan2(-this._tmpTan.x, -this._tmpTan.z);
      logs.push({
        u,
        centerX: this._tmpPos.x,
        groundY: this._tmpPos.y,
        centerZ: this._tmpPos.z,
        rightX: this._tmpRight.x,
        rightZ: this._tmpRight.z,
        rotY,
        phase: i * 2.15,
        currentLat: 0,
        worldX: this._tmpPos.x,
        worldZ: this._tmpPos.z,
      });
    }

    this.group.add(logMesh);
    this.mechanisms.moving_logs.mesh = logMesh;
    this.mechanisms.moving_logs.logs = logs;
  }

  setAnisotropy(level = 2) {
    const safeLevel = Math.max(1, Math.min(16, Math.floor(level) || 1));
    for (let i = 0; i < this.disposables.textures.length; i += 1) {
      const tex = this.disposables.textures[i];
      if (tex) {
        tex.anisotropy = safeLevel;
        tex.needsUpdate = true;
      }
    }
  }

  _spawnBurst(x, y, z, colorHex) {
    let spawned = 0;
    this._tmpColor.setHex(colorHex);

    for (let i = 0; i < MAX_SHARDS && spawned < 4; i += 1) {
      const shard = this.shards[i];
      if (shard.active) continue;

      const angle = (spawned * Math.PI) / 2 + (this.elapsed % 1.5);
      shard.active = true;
      shard.x = x;
      shard.y = y;
      shard.z = z;
      shard.vx = Math.cos(angle) * (5.2 + spawned * 0.7);
      shard.vy = 6.2 + (spawned % 2) * 2.4;
      shard.vz = Math.sin(angle) * (5.2 + spawned * 0.7);
      shard.rx = angle;
      shard.ry = angle * 1.3;
      shard.life = 0;
      shard.maxLife = 0.42;
      this.burstMesh.setColorAt(i, this._tmpColor);
      spawned += 1;
      this.activeShardCount += 1;
    }

    if (spawned > 0) {
      this.burstMesh.visible = true;
      if (this.burstMesh.instanceColor) {
        this.burstMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  markCrateBroken(crateId, respawnAt = Date.now() + CRATE_RESPAWN_MS) {
    const crate = this.crateById.get(crateId);
    if (!crate) return;

    const wasActive = crate.active;
    crate.active = false;
    crate.respawnAt = respawnAt;
    crate.popTimer = 0;

    if (wasActive) {
      this._spawnBurst(crate.x, crate.baseY, crate.z, CRATE_COLORS[crate.type] || 0xf59e0b);
    }

    // Esconde imediatamente na InstancedMesh
    const bucket = this.typeBuckets[crate.type];
    if (bucket?.mesh) {
      this._dummy.position.set(crate.x, -100, crate.z);
      this._dummy.scale.set(0, 0, 0);
      this._dummy.updateMatrix();
      bucket.mesh.setMatrixAt(crate.instanceIndex, this._dummy.matrix);
      bucket.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  markCrateRespawned(crateId) {
    const crate = this.crateById.get(crateId);
    if (!crate || crate.active) return;
    crate.active = true;
    crate.respawnAt = 0;
    crate.popTimer = CRATE_RESPAWN_POP_SEC;
  }

  activateMechanism(mechanismId, activeUntil = Date.now() + MECHANISM_DURATION_MS) {
    const mech = this.mechanisms[mechanismId];
    if (!mech) return;
    mech.activeUntil = Math.max(mech.activeUntil, activeUntil);
  }

  /**
   * Verifica colisão do kart local contra caixas ativas (Zero-Allocation).
   * Retorna o objeto da caixa atingida ou null.
   */
  checkLocalCrateHit(kartPos, serverNow) {
    const kx = kartPos.x;
    const ky = kartPos.y;
    const kz = kartPos.z;

    for (let i = 0; i < this.crates.length; i += 1) {
      const c = this.crates[i];
      if (!c.active) continue;
      if (c.respawnAt > serverNow) continue;

      const dx = kx - c.x;
      const dz = kz - c.z;
      if (dx * dx + dz * dz > CRATE_HIT_RADIUS_SQ) continue;
      if (Math.abs(ky + 0.7 - c.baseY) > 2.35) continue;
      return c;
    }
    return null;
  }

  /**
   * Verifica interação do kart local com os mecanismos temporários ativos (Zero-Allocation).
   */
  checkMechanisms(kartPos, kartU, lateralOffset, groundY, serverNow) {
    const out = this._mechResult;
    out.onSuperTurbo = false;
    out.hitBarrier = false;

    // Mecanismo A: Faixa Super-Turbo
    const turboMech = this.mechanisms.super_turbo;
    if (turboMech.activeUntil > serverNow) {
      const cfg = TRACK_MECHANISMS.super_turbo;
      if (
        kartU >= cfg.uStart &&
        kartU <= cfg.uEnd &&
        Math.abs(lateralOffset) <= cfg.halfWidth
      ) {
        out.onSuperTurbo = true;
      }
    }

    // Mecanismo B: Barreiras / Troncos Móveis (pode pular por cima com Espaço!)
    const logMech = this.mechanisms.moving_logs;
    if (logMech.activeUntil > serverNow && kartPos.y - groundY < 1.25) {
      const cfg = TRACK_MECHANISMS.moving_logs;
      const logs = logMech.logs;
      const kx = kartPos.x;
      const kz = kartPos.z;
      const hitHalfLen = cfg.halfLength + 0.85;
      const hitDepth = cfg.radius + 1.05;

      for (let i = 0; i < logs.length; i += 1) {
        const log = logs[i];
        const dx = kx - log.worldX;
        const dz = kz - log.worldZ;
        // Projeção no eixo do tronco (right) e perpendicular (tangent)
        const along = dx * log.rightX + dz * log.rightZ;
        if (Math.abs(along) > hitHalfLen) continue;
        const perp = -dx * log.rightZ + dz * log.rightX;
        if (Math.abs(perp) <= hitDepth) {
          out.hitBarrier = true;
          break;
        }
      }
    }

    return out;
  }

  update(dt, serverNow) {
    this.elapsed += dt;
    const t = this.elapsed;

    // 1. Atualiza rotação, flutuação e respawn sincronizado das caixas por bucket
    const types = ['item', 'fruit', 'multiplier', 'trigger'];
    for (let ti = 0; ti < types.length; ti += 1) {
      const bucket = this.typeBuckets[types[ti]];
      if (!bucket.mesh) continue;

      const list = bucket.crates;
      let dirty = false;

      for (let i = 0; i < list.length; i += 1) {
        const c = list[i];
        if (!c.active) {
          if (c.respawnAt > 0 && serverNow >= c.respawnAt) {
            c.active = true;
            c.respawnAt = 0;
            c.popTimer = CRATE_RESPAWN_POP_SEC;
          } else {
            continue;
          }
        }

        let scale = 1;
        if (c.popTimer > 0) {
          c.popTimer = Math.max(0, c.popTimer - dt);
          scale = 1 - c.popTimer / CRATE_RESPAWN_POP_SEC;
          if (scale < 0.05) scale = 0.05;
        }

        const bob = Math.sin(t * 2.8 + c.phase) * 0.16;
        this._dummy.position.set(c.x, c.baseY + bob, c.z);
        this._dummy.rotation.set(0.12, t * 1.45 + c.phase, 0.08);
        this._dummy.scale.set(scale, scale, scale);
        this._dummy.updateMatrix();
        bucket.mesh.setMatrixAt(c.instanceIndex, this._dummy.matrix);
        dirty = true;
      }

      if (dirty) {
        bucket.mesh.instanceMatrix.needsUpdate = true;
      }
    }

    // 2. Atualiza estilhaços em pool (0 DC quando inativos)
    if (this.activeShardCount > 0) {
      let alive = 0;
      for (let i = 0; i < MAX_SHARDS; i += 1) {
        const s = this.shards[i];
        if (!s.active) continue;

        s.life += dt;
        if (s.life >= s.maxLife) {
          s.active = false;
          this._dummy.position.set(0, -100, 0);
          this._dummy.scale.set(0, 0, 0);
          this._dummy.updateMatrix();
          this.burstMesh.setMatrixAt(i, this._dummy.matrix);
          continue;
        }

        alive += 1;
        s.vy -= 26 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        s.rx += 9 * dt;
        s.ry += 11 * dt;

        const scale = Math.max(0.01, 1 - s.life / s.maxLife);
        this._dummy.position.set(s.x, s.y, s.z);
        this._dummy.rotation.set(s.rx, s.ry, 0);
        this._dummy.scale.set(scale, scale, scale);
        this._dummy.updateMatrix();
        this.burstMesh.setMatrixAt(i, this._dummy.matrix);
      }

      this.activeShardCount = alive;
      this.burstMesh.instanceMatrix.needsUpdate = true;
      if (alive === 0) {
        this.burstMesh.visible = false;
      }
    }

    // 3. Atualiza Mecanismo A (Super-Turbo)
    const turboMech = this.mechanisms.super_turbo;
    const turboActive = turboMech.activeUntil > serverNow;
    turboMech.mesh.visible = turboActive;
    if (turboActive && turboMech.texture) {
      turboMech.texture.offset.y = (turboMech.texture.offset.y - dt * 3.8) % 1;
    }

    // 4. Atualiza Mecanismo B (Barreiras / Troncos Móveis)
    const logMech = this.mechanisms.moving_logs;
    const logsActive = logMech.activeUntil > serverNow;
    logMech.mesh.visible = logsActive;
    if (logsActive) {
      const cfg = TRACK_MECHANISMS.moving_logs;
      const logs = logMech.logs;
      const timeSec = serverNow * 0.001; // Sincronizado pelo relógio do servidor entre todos os aparelhos!
      for (let i = 0; i < logs.length; i += 1) {
        const log = logs[i];
        const lat = Math.sin(timeSec * 2.3 + log.phase) * cfg.swingAmplitude;
        log.currentLat = lat;
        log.worldX = log.centerX + log.rightX * lat;
        log.worldZ = log.centerZ + log.rightZ * lat;

        this._dummy.position.set(log.worldX, log.groundY + cfg.radius + 0.05, log.worldZ);
        this._dummy.rotation.set(timeSec * 3.2, log.rotY, 0);
        this._dummy.scale.set(1, 1, 1);
        this._dummy.updateMatrix();
        logMech.mesh.setMatrixAt(i, this._dummy.matrix);
      }
      logMech.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.disposables.geometries.forEach((g) => g.dispose());
    this.disposables.materials.forEach((m) => m.dispose());
    this.disposables.textures.forEach((t) => t.dispose());
  }
}
