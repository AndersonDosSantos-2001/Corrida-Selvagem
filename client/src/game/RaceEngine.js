import * as THREE from 'three';
import { getAnimalById, getKartById } from '../data/gameConfig';
import { TrackBuilder } from './TrackBuilder';
import { KartMesh } from './KartMesh';
import { KartPhysics } from './KartPhysics';
import { InputManager } from './InputManager';
import { CameraController } from './CameraController';
import {
  QualityManager,
  getSavedDisableBlur,
  getSavedQualityMode,
} from './QualityManager';
import { RemoteKart } from './RemoteKart';
import { CrateManager } from './CrateManager';
import { ItemSystem } from './ItemSystem';
import {
  CRATE_RESPAWN_MS,
  MECHANISM_DURATION_MS,
  TRACK_MECHANISMS,
  getItemMeta,
} from './itemConfig';

const TELEMETRY_INTERVAL_MS = 66; // ~15 Hz direto no DOM via refs (zero setState)
const NETWORK_SEND_INTERVAL_MS = 50; // 20 Hz para o servidor LAN
const KART_COLLISION_RADIUS = 2.15;
const KART_COLLISION_RADIUS_SQ = KART_COLLISION_RADIUS * KART_COLLISION_RADIUS;
const KART_COLLISION_MAX_DY = 1.8;

function round2(n) {
  return Math.round(n * 100) / 100;
}

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

export class RaceEngine {
  constructor({
    container,
    trackId = 'selva-esmeralda',
    totalLaps = 3,
    localPlayerId = '',
    players = [],
    animal,
    kart,
    playerName = 'Piloto',
    autoAccelerate = false,
    qualityMode = getSavedQualityMode(),
    disableBlur = getSavedDisableBlur(),
    initialPhase = 'loading',
    startTime = null,
    serverNow = null,
    clockOffset = null,
    onSceneReady = null,
    onFastTelemetry = null,
    onRaceStateChange = null,
    onSendState = null,
    onCrateHit = null,
    onDropHazard = null,
    onHazardHit = null,
    onFireProjectile = null,
    onProjectileHit = null,
    onCountdownChange = null,
    onLocalFinish = null,
  }) {
    this.container = container;
    this.totalLaps = totalLaps;
    this.localPlayerId = localPlayerId;
    this.onSceneReady = onSceneReady;
    this.onFastTelemetry = onFastTelemetry;
    this.onRaceStateChange = onRaceStateChange;
    this.onSendState = onSendState;
    this.onCrateHit = onCrateHit;
    this.onDropHazard = onDropHazard;
    this.onHazardHit = onHazardHit;
    this.onFireProjectile = onFireProjectile;
    this.onProjectileHit = onProjectileHit;
    this.onCountdownChange = onCountdownChange;
    this.onLocalFinish = onLocalFinish;
    this.disposed = false;
    this.rafId = null;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    // 1. Qualidade baseada em altura física alvo + Modo Nitidez (disableBlur) + DRS
    this.quality = new QualityManager(qualityMode, null, disableBlur);
    const initialCfg = this.quality.config;

    // 2. Renderer WebGL (ACESFilmic + stencil desligado)
    this.renderer = new THREE.WebGLRenderer({
      antialias: initialCfg.antialias,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.quality.refineWithWebGLContext(this.renderer.getContext());

    const cfg = this.quality.config;
    this.renderer.setPixelRatio(this.quality.pixelRatio);
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = Boolean(cfg.shadows);
    if (cfg.shadows) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 3. Cena, Pista com Anisotropia máxima (Modo Nitidez) e Neblina opcional
    this.scene = new THREE.Scene();
    this.track = new TrackBuilder(trackId, cfg);
    const maxAniso = this.renderer.capabilities?.getMaxAnisotropy?.() || 4;
    const anisoLevel = this.quality.disableBlur ? Math.min(8, maxAniso) : 2;
    this.track.setAnisotropy(anisoLevel);
    this.scene.background = new THREE.Color(this.track.theme.sky);
    this.scene.fog = this.quality.disableBlur
      ? null
      : new THREE.Fog(this.track.theme.fog, cfg.fogNear, cfg.fogFar);
    this.scene.add(this.track.group);

    // 3b. Fase 5: Caixas instanciadas, Mecanismos de pista e Sistema de Itens em pool
    this.crates = new CrateManager(this.track, this.scene);
    this.crates.setAnisotropy(anisoLevel);
    this.items = new ItemSystem(this.track, this.scene);

    // 4. Iluminação vibrante para materiais Lambert/Phong
    this.hemiLight = new THREE.HemisphereLight(
      this.track.theme.hemiSky,
      this.track.theme.hemiGround,
      1.1
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(this.track.theme.sun, 1.45);
    this.sunLight.position.set(45, 75, 35);
    this._configureSunShadows(cfg);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 5. Grid de largada escalonado (até 8 jogadores) + Karts Remotos
    const roster = Array.isArray(players) ? players : [];
    const localPlayerEntry = roster.find((p) => p.id === localPlayerId) || null;
    this.isActiveRacer = Boolean(localPlayerEntry);
    const localSlot =
      typeof localPlayerEntry?.gridSlot === 'number' ? localPlayerEntry.gridSlot : 0;
    const totalSlots = Math.max(1, roster.length);

    this.startTransform = this.track.getStartTransform(localSlot, totalSlots, true);
    this.kartMesh = new KartMesh({
      animal,
      kart,
      playerName,
      qualityConfig: cfg,
      isRemote: false,
    });
    this.scene.add(this.kartMesh.group);

    this.physics = new KartPhysics({
      stats: animal?.stats,
      startTransform: this.startTransform,
    });

    this.remoteKarts = new Map();
    this.playerMetaById = new Map();
    this._maskBumpCooldown = new Map();
    for (let i = 0; i < roster.length; i += 1) {
      const p = roster[i];
      this.playerMetaById.set(p.id, p);
      if (p.id === localPlayerId) continue;

      const slot = typeof p.gridSlot === 'number' ? p.gridSlot : i;
      const remoteStart = this.track.getStartTransform(slot, totalSlots, false);
      const remoteKart = new RemoteKart({
        id: p.id,
        name: p.name,
        animal: getAnimalById(p.animalId),
        kart: getKartById(p.kartId),
        startTransform: remoteStart,
        qualityConfig: cfg,
      });
      this.remoteKarts.set(p.id, remoteKart);
      this.scene.add(remoteKart.group);
    }

    this.input = new InputManager({ autoAccelerate });
    this.cameraController = new CameraController(width / height, cfg.cameraFar);

    // 6. Barreira de carregamento (loading -> 2 frames de warm-up -> countdown sincronizado RTT)
    this.clockOffset =
      typeof clockOffset === 'number'
        ? clockOffset
        : typeof serverNow === 'number'
          ? serverNow - Date.now()
          : 0;
    this.raceStartTime = typeof startTime === 'number' ? startTime : null;
    this.racePhase =
      this.raceStartTime !== null && initialPhase !== 'loading' ? initialPhase : 'loading';
    this.warmupFramesRendered = 0;
    this.sceneReadyNotified = false;
    this.lastCountdownStage = undefined;

    // 7. Estado de voltas, progresso, ranking e feed de eventos
    this.lap = 1;
    this.finished = false;
    this.currentU = this.startTransform.u;
    this.currentLateral = 0;
    this.lapTracker = {
      lastU: this.startTransform.u,
      checkpoints: new Set(),
    };
    this.localRank = localSlot + 1;
    this.totalRacers = totalSlots;
    this.graceSecondsLeft = null;
    this.topRacersText = '';
    this.feedText = '';
    this.feedTone = 'info';
    this.feedSeq = 0;
    this._localFallbackSeq = 1;

    // 8. Objetos pré-alocados (Zero-Allocation Loop)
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
    this._postFinishInput = {
      throttle: 0,
      brake: 0,
      steer: 0,
      jump: false,
      jumpJustPressed: false,
      driftHold: false,
      driftJustPressed: false,
      driftBoostJustPressed: false,
      useItemJustPressed: false,
    };
    this._outgoingState = {
      x: 0,
      y: 0,
      z: 0,
      ry: 0,
      spd: 0,
      str: 0,
      roll: 0,
      pitch: 0,
      bst: 0,
      da: 0,
      ds: 0,
      shd: 0,
      msk: 0,
      spn: 0,
      tnt: 0,
      air: 0,
      lap: 1,
      prg: 0,
      fin: false,
    };
    this._telemetryPayload = {
      speedKmh: 0,
      isBoosting: false,
      boostLevel: 0,
      isDrifting: false,
      driftGauge: 0,
      driftChain: 0,
      driftSparkState: 0,
      driftFeedbackType: '',
      driftFeedbackChain: 0,
      driftFeedbackBoostLevel: 0,
      driftFeedbackSeq: 0,
      fruits: 0,
      isJuiced: false,
      itemId: '',
      itemCharges: 0,
      isRollingItem: false,
      tntTimer: 0,
      tntShakes: 0,
      shieldState: 0,
      hasMask: false,
      feedText: '',
      feedTone: 'info',
      feedSeq: 0,
      fps: 60,
      frameMs: 0,
      qualityTier: this.quality.getShortTierLabel(),
      resolutionScale: this.quality.getResolutionScale(),
      drawCalls: 0,
      rank: this.localRank,
      totalRacers: this.totalRacers,
      graceSecondsLeft: null,
      topStandingsText: '',
    };

    this._onProjectileHitCallback = (projId, victimId) => {
      this.items.removeProjectile(projId);
      if (this.onProjectileHit) {
        this.onProjectileHit({ projId, victimId });
      }
    };

    this._syncKartTransform();
    this.cameraController.snapTo(this.physics);

    // 9. Controle de tempo, FPS, frameMs, 20 Hz net send e HUD throttle
    this.lastFrameTime = performance.now();
    this.lastTelemetryEmit = 0;
    this.lastNetworkSend = 0;
    this.fpsFrames = 0;
    this.fpsLastSample = performance.now();
    this.currentFps = 60;
    this.smoothedFrameMs = 2.0;
    this.lastDrawCalls = 0;

    this._onResize = () => {
      if (this.disposed) return;
      const nextW = this.container.clientWidth || window.innerWidth;
      const nextH = this.container.clientHeight || window.innerHeight;
      const nextDpr = this.quality.updateViewport();
      this.renderer.setPixelRatio(nextDpr);
      this.renderer.setSize(nextW, nextH);
      this.cameraController.resize(nextW, nextH);
    };
    window.addEventListener('resize', this._onResize);

    // Render inicial e emissão de estado inicial
    const initStart = performance.now();
    this.renderer.render(this.scene, this.cameraController.camera);
    this.smoothedFrameMs = performance.now() - initStart;
    this.lastDrawCalls = this.renderer.info.render.calls;

    this._updateCountdownStage();
    this._emitRaceState();
    this._emitFastTelemetry(performance.now(), true);
    this._emitNetworkState(performance.now(), true);

    this._loop = this._loop.bind(this);
    this.rafId = requestAnimationFrame(this._loop);
  }

  _pushFeed(text, tone = 'info') {
    this.feedText = text;
    this.feedTone = tone;
    this.feedSeq += 1;
  }

  _configureSunShadows(cfg) {
    const enabled = Boolean(cfg.shadows);
    this.sunLight.castShadow = enabled;
    if (enabled) {
      const size = cfg.shadowMapSize || 1024;
      this.sunLight.shadow.mapSize.width = size;
      this.sunLight.shadow.mapSize.height = size;
      this.sunLight.shadow.camera.near = 5;
      this.sunLight.shadow.camera.far = 120;
      const shadowBound = 24;
      this.sunLight.shadow.camera.left = -shadowBound;
      this.sunLight.shadow.camera.right = shadowBound;
      this.sunLight.shadow.camera.top = shadowBound;
      this.sunLight.shadow.camera.bottom = -shadowBound;
      this.sunLight.shadow.bias = -0.001;
    }
  }

  _applyDynamicQuality(drs) {
    if (!drs.changed) return;

    this.renderer.setPixelRatio(drs.pixelRatio);

    if (drs.tierChanged) {
      const cfg = drs.config;
      this.cameraController.setFarPlane(cfg.cameraFar);
      if (this.scene.fog) {
        this.scene.fog.near = cfg.fogNear;
        this.scene.fog.far = cfg.fogFar;
      }
      this.track.applyQualityConfig(cfg);

      if (!cfg.shadows && this.renderer.shadowMap.enabled) {
        this.renderer.shadowMap.enabled = false;
        this.sunLight.castShadow = false;
        this.kartMesh.setRealShadowsEnabled(false);
        for (const remote of this.remoteKarts.values()) {
          remote.setRealShadowsEnabled(false);
        }
      }
    }
  }

  _getServerNow() {
    return Date.now() + this.clockOffset;
  }

  setClockOffset(offsetMs) {
    if (typeof offsetMs === 'number' && Number.isFinite(offsetMs)) {
      this.clockOffset = offsetMs;
    }
  }

  startCountdown(startTime, serverNow = null, preciseClockOffset = null) {
    if (typeof preciseClockOffset === 'number' && Number.isFinite(preciseClockOffset)) {
      this.clockOffset = preciseClockOffset;
    } else if (typeof serverNow === 'number' && Number.isFinite(serverNow)) {
      this.clockOffset = serverNow - Date.now();
    }
    this.raceStartTime = typeof startTime === 'number' ? startTime : this._getServerNow() + 3600;
    this.racePhase = 'countdown';
    this.lastCountdownStage = undefined;
    this._updateCountdownStage();
  }

  _updateCountdownStage() {
    if (this.racePhase === 'loading' || this.raceStartTime === null) {
      if (this.lastCountdownStage !== null) {
        this.lastCountdownStage = null;
        this.onCountdownChange?.(null);
      }
      return true;
    }

    const remainingMs = this.raceStartTime - this._getServerNow();
    let stage = null;
    if (remainingMs > 2000) stage = '3';
    else if (remainingMs > 1000) stage = '2';
    else if (remainingMs > 0) stage = '1';
    else if (remainingMs > -900) stage = 'GO';

    if (remainingMs <= 0 && this.racePhase === 'countdown') {
      this.racePhase = 'racing';
    }

    if (stage !== this.lastCountdownStage) {
      this.lastCountdownStage = stage;
      this.onCountdownChange?.(stage);
    }

    return remainingMs > 0;
  }

  _resolveKartCollisions(now) {
    if (this.remoteKarts.size === 0) return;

    const pos = this.physics.position;
    let collided = false;
    let pushedHardByShield = false;

    for (const remote of this.remoteKarts.values()) {
      const rPos = remote.getPosition();
      if (Math.abs(pos.y - rPos.y) >= KART_COLLISION_MAX_DY) continue;

      const dx = pos.x - rPos.x;
      const dz = pos.z - rPos.z;
      const distSq = dx * dx + dz * dz;
      if (distSq >= KART_COLLISION_RADIUS_SQ) continue;

      let nx;
      let nz;
      let dist;
      if (distSq < 0.0001) {
        nx = Math.cos(this.physics.heading);
        nz = -Math.sin(this.physics.heading);
        dist = 0;
      } else {
        dist = Math.sqrt(distSq);
        nx = dx / dist;
        nz = dz / dist;
      }

      const overlap = KART_COLLISION_RADIUS - dist;
      const remoteHasShield = remote.shieldState > 0 && !this.physics.hasMask;
      const pushMult = remoteHasShield ? 1.35 : 0.65;
      pos.x += nx * overlap * pushMult;
      pos.z += nz * overlap * pushMult;
      collided = true;
      if (remoteHasShield) pushedHardByShield = true;

      // Colisão com Máscara da Selva rival -> gira o kart local (se não estiver imune)
      if (remote.hasMask && !this.physics.hasMask) {
        const res = this.physics.triggerSpinOut(1.15, 0.32);
        if (res === 'shield_blocked') {
          this._pushFeed('🛡️ Escudo bloqueou a Máscara rival!', 'good');
        } else if (res === 'hit') {
          this._pushFeed(`👺 ${remote.name} te acertou com a Máscara!`, 'danger');
        }
      } else if (this.physics.hasMask && !remote.hasMask) {
        const lastAt = this._maskBumpCooldown.get(remote.id) || 0;
        if (now - lastAt > 1400) {
          this._maskBumpCooldown.set(remote.id, now);
          this._pushFeed(`👺 Máscara derrubou ${remote.name}!`, 'good');
        }
      }
    }

    if (collided) {
      if (!this.physics.hasMask && this.physics.shieldState === 0) {
        this.physics.speed *= pushedHardByShield ? 0.84 : 0.94;
      }
      this.track.constrainToTrack(pos, this.physics.velocity);
    }
  }

  _handleLocalUseItem() {
    const action = this.items.consumeLocalItem(
      this.physics,
      this.currentU,
      this.remoteKarts
    );
    if (!action) return;

    if (action.kind === 'self') {
      if (action.itemId === 'turbo') {
        this._pushFeed(
          action.juiced ? '💙 TURBO TURBINADO! FOGO AZUL!' : '⚡ Turbo Selvagem!',
          'good'
        );
      } else if (action.itemId === 'shield') {
        this._pushFeed(
          action.juiced ? '🌟 Escudo Dourado ativado (14s)!' : '🛡️ Escudo Totem ativado (8s)!',
          'good'
        );
      } else if (action.itemId === 'mask') {
        this._pushFeed(
          action.juiced ? '👑 Máscara da Selva TURBINADA!' : '👺 Máscara da Selva ativada!',
          'good'
        );
      }
      return;
    }

    if (action.kind === 'hazard') {
      const payload = {
        type: action.type,
        juiced: action.juiced,
        x: round2(action.x),
        y: round2(action.y),
        z: round2(action.z),
        u: round4(action.u),
      };
      if (this.onDropHazard) {
        this.onDropHazard(payload);
      } else {
        this.items.addHazard(
          {
            ...payload,
            hazardId: `local_h_${this._localFallbackSeq++}`,
            ownerId: this.localPlayerId,
          },
          this.localPlayerId
        );
      }

      if (action.type === 'nitro') {
        this._pushFeed('☢️ Caixa NITRO solta na pista!', 'warn');
      } else if (action.type === 'tnt') {
        this._pushFeed('💣 Caixa TNT solta atrás do kart!', 'info');
      } else {
        this._pushFeed(
          action.juiced ? '🟣 Poção de Lama GIGANTE solta!' : '🧪 Poção de Lama solta!',
          'info'
        );
      }
      return;
    }

    if (action.kind === 'projectile') {
      const payload = {
        type: action.type,
        juiced: action.juiced,
        x: round2(action.x),
        y: round2(action.y),
        z: round2(action.z),
        u: round4(action.u),
        lateral: round2(action.lateral),
        targetId: action.targetId,
      };
      if (this.onFireProjectile) {
        this.onFireProjectile(payload);
      } else {
        this.items.addProjectile({
          ...payload,
          projId: `local_p_${this._localFallbackSeq++}`,
          ownerId: this.localPlayerId,
        });
      }
      this._pushFeed(
        action.juiced ? '🔥 Coco Teleguiado TURBINADO disparado!' : '🥥 Coco Teleguiado disparado!',
        'info'
      );
    }
  }

  _handleLocalCrateAndItems(dt, activeInput, serverNow, wallNow) {
    // 1. Atualiza roleta de item (0.9s)
    const rolled = this.items.updateRoulette(dt, this.localRank, this.totalRacers);
    if (rolled) {
      const meta = getItemMeta(rolled.itemId);
      if (meta) {
        const qty = rolled.charges > 1 ? ` x${rolled.charges}` : '';
        const label =
          this.physics.isJuiced && rolled.itemId === 'tnt' ? 'Caixa NITRO' : meta.name;
        this._pushFeed(`${meta.emoji} ${label}${qty}!`, 'good');
      }
    }

    // 2. Uso de item (Teclado F/Q/Enter, Gamepad Y, Touch ITEM ou toque no slot)
    if (activeInput.useItemJustPressed && !this.physics.isSpinning) {
      this._handleLocalUseItem();
    }

    // 3. Eventos discretos da TNT (soltou com 3 saltos ou explodiu!)
    if (this.physics.frameEvents.tntShookOff) {
      this._pushFeed('✅ TNT sacudida e derrubada!', 'good');
    } else if (this.physics.frameEvents.tntExploded) {
      this._pushFeed('💥 BOOM! A Caixa TNT explodiu! (-3 frutas)', 'danger');
    }

    // 4. Colisão com caixas da pista
    const hitCrate = this.crates.checkLocalCrateHit(this.physics.position, serverNow);
    if (hitCrate) {
      this.crates.markCrateBroken(hitCrate.id, serverNow + CRATE_RESPAWN_MS);
      this.onCrateHit?.({ crateId: hitCrate.id });

      if (hitCrate.type === 'item') {
        const started = this.items.startRoulette(false);
        if (!started) {
          const added = this.physics.addFruits(1);
          if (added > 0) {
            this._pushFeed(
              this.physics.isJuiced ? '🌟 10/10 FRUTAS! ITENS TURBINADOS!' : '🥭 +1 fruta!',
              this.physics.isJuiced ? 'good' : 'info'
            );
          }
        }
      } else if (hitCrate.type === 'fruit') {
        const wasJuiced = this.physics.isJuiced;
        const added = this.physics.addFruits(2);
        if (!wasJuiced && this.physics.isJuiced) {
          this._pushFeed('🌟 10/10 FRUTAS! ITENS TURBINADOS!', 'good');
        } else if (added > 0) {
          this._pushFeed(`🥭 +${added} frutas selvagens!`, 'good');
        }
      } else if (hitCrate.type === 'multiplier') {
        const started = this.items.startRoulette(true);
        if (!started) {
          const wasJuiced = this.physics.isJuiced;
          const added = this.physics.addFruits(4);
          if (!wasJuiced && this.physics.isJuiced) {
            this._pushFeed('🌟 10/10 FRUTAS! ITENS TURBINADOS!', 'good');
          } else if (added > 0) {
            this._pushFeed(`🥭 +${added} frutas bônus (x3)!`, 'good');
          }
        }
      } else if (hitCrate.type === 'trigger' && hitCrate.mechanismId) {
        this.crates.activateMechanism(hitCrate.mechanismId, serverNow + MECHANISM_DURATION_MS);
        const mechCfg = TRACK_MECHANISMS[hitCrate.mechanismId];
        if (mechCfg) {
          this._pushFeed(`${mechCfg.emoji} ${mechCfg.label}`, 'warn');
        }
      }
    }

    // 5. Interação com mecanismos temporários ativos (Super-Turbo e Barreiras Móveis)
    const mech = this.crates.checkMechanisms(
      this.physics.position,
      this.currentU,
      this.currentLateral,
      this.physics.groundY,
      serverNow
    );
    if (mech.onSuperTurbo) {
      this.physics.triggerSuperTurboPad();
    }
    if (mech.hitBarrier) {
      const res = this.physics.triggerSpinOut(1.0, 0.32, { popUp: true });
      if (res === 'shield_blocked') {
        this._pushFeed('🛡️ Escudo destruiu o impacto da barreira!', 'good');
      } else if (res === 'hit') {
        this._pushFeed('🪵 Bateu na barreira móvel! Pule com Espaço!', 'danger');
      }
    }

    // 6. Colisão com armadilhas (Poção de Lama, TNT, NITRO)
    const hitHazard = this.items.checkLocalHazardCollision(
      this.physics.position,
      this.physics.groundY,
      wallNow
    );
    if (hitHazard) {
      this.items.removeHazard(hitHazard.hazardId);
      this.onHazardHit?.({ hazardId: hitHazard.hazardId });

      if (hitHazard.type === 'tnt') {
        const res = this.physics.attachTNT();
        if (res === 'shield_blocked') {
          this._pushFeed('🛡️ Escudo bloqueou a Caixa TNT!', 'good');
        } else if (res === 'mask_immune') {
          this._pushFeed('👺 Máscara destruiu a Caixa TNT!', 'good');
        } else if (res === 'attached') {
          this._pushFeed('💣 TNT grudada! PULE 3x rápido!', 'danger');
        }
      } else if (hitHazard.type === 'nitro') {
        const res = this.physics.triggerSpinOut(1.4, 0.22, { popUp: true });
        if (res === 'shield_blocked') {
          this._pushFeed('🛡️ Escudo bloqueou a Caixa NITRO!', 'good');
        } else if (res === 'mask_immune') {
          this._pushFeed('👺 Máscara ignorou a Caixa NITRO!', 'good');
        } else if (res === 'hit') {
          this._pushFeed('☢️ BOOM! Caixa NITRO explodiu! (-3 frutas)', 'danger');
        }
      } else {
        // Poção de Lama
        const res = this.physics.triggerSpinOut(
          hitHazard.juiced ? 1.6 : 1.1,
          hitHazard.juiced ? 0.25 : 0.38,
          { extraSlowSec: hitHazard.juiced ? 1.0 : 0 }
        );
        if (res === 'shield_blocked') {
          this._pushFeed('🛡️ Escudo bloqueou a Poção de Lama!', 'good');
        } else if (res === 'mask_immune') {
          this._pushFeed('👺 Máscara passou direto pela lama!', 'good');
        } else if (res === 'hit') {
          this._pushFeed(
            hitHazard.juiced
              ? '🟣 Lama TURBINADA! (-3 frutas)'
              : '🧪 Escorregou na Poção de Lama! (-3 frutas)',
            'danger'
          );
        }
      }
    }
  }

  _buildPostFinishInput() {
    const info = this.track.findClosestPoint(this.physics.position);
    const targetHeading = Math.atan2(-info.tanX, -info.tanZ);
    const angleDiff = Math.atan2(
      Math.sin(targetHeading - this.physics.heading),
      Math.cos(targetHeading - this.physics.heading)
    );
    const steer = Math.max(-0.6, Math.min(0.6, angleDiff * 1.6));

    const out = this._postFinishInput;
    out.throttle = this.physics.speed < 8 ? 0.3 : 0;
    out.brake = this.physics.speed > 14 ? 0.3 : 0;
    out.steer = steer;
    out.jump = false;
    out.jumpJustPressed = false;
    out.driftHold = false;
    out.driftJustPressed = false;
    out.driftBoostJustPressed = false;
    out.useItemJustPressed = false;
    return out;
  }

  _syncKartTransform() {
    this.kartMesh.group.position.copy(this.physics.position);
    this.kartMesh.group.rotation.y = this.physics.heading;

    if (this.sunLight.castShadow) {
      this.sunLight.position.set(
        this.physics.position.x + 26,
        this.physics.position.y + 42,
        this.physics.position.z + 22
      );
      this.sunLight.target.position.copy(this.physics.position);
    }
  }

  _emitRaceState() {
    this.onRaceStateChange?.({
      lap: this.lap,
      totalLaps: this.totalLaps,
      finished: this.finished,
    });
  }

  _emitNetworkState(now, force = false) {
    if (!this.onSendState || !this.isActiveRacer) return;
    if (!force && now - this.lastNetworkSend < NETWORK_SEND_INTERVAL_MS) return;

    this.lastNetworkSend = now;
    const p = this.physics;
    const prg = this.finished
      ? this.totalLaps + 1
      : this.track.computeRaceProgress(
          this.currentU,
          this.lap,
          this.lapTracker.checkpoints.size
        );

    const out = this._outgoingState;
    out.x = round2(p.position.x);
    out.y = round2(p.position.y);
    out.z = round2(p.position.z);
    out.ry = round2(p.heading);
    out.spd = round2(p.speed);
    out.str = round2(p.steerVisual);
    out.roll = round2(p.bodyRoll);
    out.pitch = round2(p.pitch);
    out.bst = p.boostLevel;
    out.da = round2(p.driftVisualAngle);
    out.ds = p.driftSparkState;
    out.shd = p.shieldState;
    out.msk = p.hasMask ? 1 : 0;
    out.spn = p.isSpinning ? 1 : 0;
    out.tnt = p.hasTnt ? 1 : 0;
    out.air = round2(p.airHeight);
    out.lap = this.lap;
    out.prg = round4(prg);
    out.fin = this.finished;

    this.onSendState(out);
  }

  _emitFastTelemetry(now, force = false) {
    if (!this.onFastTelemetry) return;
    const highRate =
      this.physics.isDrifting || this.items.isRolling || this.physics.hasTnt;
    const interval = highRate ? 33 : TELEMETRY_INTERVAL_MS;
    if (!force && now - this.lastTelemetryEmit < interval) return;

    this.lastTelemetryEmit = now;
    const p = this.physics;
    const t = this._telemetryPayload;
    t.speedKmh = p.speedKmh;
    t.isBoosting = p.isBoosting;
    t.boostLevel = p.boostLevel;
    t.isDrifting = p.isDrifting;
    t.driftGauge = p.driftGauge;
    t.driftChain = p.driftChain;
    t.driftSparkState = p.driftSparkState;
    t.driftFeedbackType = p.lastDriftFeedback.type;
    t.driftFeedbackChain = p.lastDriftFeedback.chain;
    t.driftFeedbackBoostLevel = p.lastDriftFeedback.boostLevel;
    t.driftFeedbackSeq = p.lastDriftFeedback.seq;

    t.fruits = p.fruits;
    t.isJuiced = p.isJuiced;
    t.itemId = this.items.isRolling
      ? this.items.rouletteDisplayItem || ''
      : this.items.heldItem || '';
    t.itemCharges = this.items.isRolling ? 0 : this.items.heldCharges;
    t.isRollingItem = this.items.isRolling;
    t.tntTimer = p.tntTimer;
    t.tntShakes = p.tntShakes;
    t.shieldState = p.shieldState;
    t.hasMask = p.hasMask;
    t.feedText = this.feedText;
    t.feedTone = this.feedTone;
    t.feedSeq = this.feedSeq;

    t.fps = this.currentFps;
    t.frameMs = this.smoothedFrameMs;
    t.qualityTier = this.quality.getShortTierLabel();
    t.resolutionScale = this.quality.getResolutionScale();
    t.drawCalls = this.lastDrawCalls;
    t.rank = this.localRank;
    t.totalRacers = this.totalRacers;
    t.graceSecondsLeft = !this.finished ? this.graceSecondsLeft : null;
    t.topStandingsText = this.topRacersText;
    this.onFastTelemetry(t);
  }

  // --- Handlers de eventos multiplayer vindos do Socket.io ---

  applyRaceSnapshot(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.racers)) return;

    this.totalRacers = Math.max(1, snapshot.racers.length);
    this.graceSecondsLeft =
      typeof snapshot.finishCountdownSec === 'number' ? snapshot.finishCountdownSec : null;

    let topText = '';
    const topLimit = Math.min(3, snapshot.racers.length);

    for (let i = 0; i < snapshot.racers.length; i += 1) {
      const r = snapshot.racers[i];
      if (r.id === this.localPlayerId) {
        this.localRank = r.rank || i + 1;
      } else {
        const remote = this.remoteKarts.get(r.id);
        if (remote) {
          remote.applyNetworkState(r);
        }
      }

      if (i < topLimit) {
        const meta = this.playerMetaById.get(r.id);
        const label = (meta?.name || r.name || `P${i + 1}`).slice(0, 9);
        topText += `${i > 0 ? '  •  ' : ''}${r.rank || i + 1}º ${label}`;
      }
    }

    this.topRacersText = topText;
  }

  handleCrateBroken(payload) {
    if (!payload) return;
    this.crates.markCrateBroken(payload.crateId, payload.respawnAt);
  }

  handleCrateRespawn(payload) {
    if (!payload) return;
    this.crates.markCrateRespawned(payload.crateId);
  }

  handleTrackMechanism(payload) {
    if (!payload?.mechanismId) return;
    this.crates.activateMechanism(payload.mechanismId, payload.activeUntil);
    const actorId = payload.triggeredBy || payload.playerId;
    if (actorId && actorId !== this.localPlayerId) {
      const cfg = TRACK_MECHANISMS[payload.mechanismId];
      if (cfg) {
        const who = payload.triggeredByName || payload.playerName || 'Alguém';
        this._pushFeed(`${cfg.emoji} ${who}: ${cfg.label}`, 'warn');
      }
    }
  }

  handleHazardSpawned(hazard) {
    if (!hazard) return;
    this.items.addHazard(hazard, this.localPlayerId, Date.now());
  }

  handleHazardRemoved(payload) {
    if (!payload?.hazardId) return;
    this.items.removeHazard(payload.hazardId);
  }

  handleProjectileSpawned(projectile) {
    if (!projectile) return;
    this.items.addProjectile(projectile);
  }

  handleProjectileRemoved(payload) {
    if (!payload?.projId) return;
    this.items.removeProjectile(payload.projId);
  }

  handlePlayerAttacked(payload) {
    if (!payload) return;
    const { victimId, victimName, attackerId, attackerName, effect, itemType, source } = payload;

    if (victimId === this.localPlayerId && source === 'projectile') {
      const res =
        effect === 'tnt'
          ? this.physics.attachTNT()
          : this.physics.triggerSpinOut(1.25, 0.28, { popUp: true });
      if (res === 'shield_blocked') {
        this._pushFeed('🛡️ Escudo bloqueou o Coco Teleguiado!', 'good');
      } else if (res === 'mask_immune') {
        this._pushFeed('👺 Máscara ignorou o Coco Teleguiado!', 'good');
      } else if (res === 'hit') {
        this._pushFeed(
          `🥥 ${attackerName || 'Rival'} acertou você com um Coco! (-3 frutas)`,
          'danger'
        );
      }
    } else if (attackerId === this.localPlayerId && victimId !== this.localPlayerId) {
      const emoji =
        itemType === 'coconut'
          ? '🥥'
          : itemType === 'nitro'
            ? '☢️'
            : itemType === 'tnt'
              ? '💣'
              : '🧪';
      this._pushFeed(`${emoji} Você acertou ${victimName || 'um rival'}!`, 'good');
    }
  }

  removeRemotePlayer(playerId) {
    const remote = this.remoteKarts.get(playerId);
    if (!remote) return;
    this.scene.remove(remote.group);
    remote.dispose();
    this.remoteKarts.delete(playerId);
    this._maskBumpCooldown.delete(playerId);
    this.totalRacers = Math.max(1, this.remoteKarts.size + (this.isActiveRacer ? 1 : 0));
  }

  _loop(now) {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this._loop);

    const frameStart = performance.now();
    const dt = Math.min(Math.max((now - this.lastFrameTime) / 1000, 0.001), 0.05);
    this.lastFrameTime = now;
    const wallNow = Date.now();
    const serverNow = wallNow + this.clockOffset;

    // Medição leve de FPS (janela de 500ms)
    this.fpsFrames += 1;
    const fpsElapsed = now - this.fpsLastSample;
    if (fpsElapsed >= 500) {
      this.currentFps = Math.round((this.fpsFrames * 1000) / fpsElapsed);
      this.fpsFrames = 0;
      this.fpsLastSample = now;
    }

    // Dynamic Resolution Scaling (DRS) no modo auto
    const drs = this.quality.recordFrame(dt);
    if (drs.changed) {
      this._applyDynamicQuality(drs);
    }

    const isCountdownLocked = this._updateCountdownStage();
    const rawInput = this.input.getState();

    // 1. Atualiza física local (travada no grid durante 3-2-1, piloto suave após cruzar a chegada)
    if (isCountdownLocked) {
      const steerSmooth = 1 - Math.exp(-14 * dt);
      this.physics.steerVisual += (rawInput.steer - this.physics.steerVisual) * steerSmooth;
      this.physics.speed = 0;
    } else {
      const activeInput = this.finished ? this._buildPostFinishInput() : rawInput;
      const zones = this.physics.update(dt, activeInput, this.track, this.lapTracker);
      this.currentU = zones.u;
      this.currentLateral = this.track._constraintResult.lateralOffset;

      if (!this.finished) {
        if (this.isActiveRacer) {
          this._handleLocalCrateAndItems(dt, activeInput, serverNow, wallNow);
        }

        if (zones.lapCompleted) {
          if (this.lap < this.totalLaps) {
            this.lap += 1;
            this._emitRaceState();
          } else {
            this.finished = true;
            this._emitRaceState();
            this._emitNetworkState(now, true);
            this.onLocalFinish?.();
          }
        }
      }

      // Colisão elástica suave entre karts + efeitos de Máscara / Escudo
      this._resolveKartCollisions(wallNow);
    }

    // 2. Interpola suavemente todos os karts remotos (60 FPS, Zero-Allocation)
    for (const remote of this.remoteKarts.values()) {
      remote.update(dt);
    }

    // 3. Atualiza pista, caixas instanciadas, mecanismos, itens/projéteis e visuais do kart local
    this.track.update(dt);
    this.crates.update(dt, serverNow);
    this.items.update(dt, this.remoteKarts, this.localPlayerId, this._onProjectileHitCallback);
    this._syncKartTransform();

    const vp = this._visualParams;
    vp.speed = this.physics.speed;
    vp.steerInput = this.physics.steerVisual;
    vp.bodyRoll = this.physics.bodyRoll;
    vp.pitch = this.physics.pitch;
    vp.isBoosting = this.physics.isBoosting;
    vp.boostLevel = this.physics.boostLevel;
    vp.driftVisualAngle = this.physics.driftVisualAngle;
    vp.driftSparkState = this.physics.driftSparkState;
    vp.spinVisualAngle = this.physics.spinVisualAngle;
    vp.shieldState = this.physics.shieldState;
    vp.hasMask = this.physics.hasMask;
    vp.hasTnt = this.physics.hasTnt;
    vp.tntTimer = this.physics.tntTimer;
    vp.airHeight = this.physics.airHeight;
    vp.dt = dt;
    this.kartMesh.updateVisuals(vp);

    // 4. Câmera 3ª pessoa e renderização
    this.cameraController.update(dt, this.physics);
    this.renderer.render(this.scene, this.cameraController.camera);
    this.lastDrawCalls = this.renderer.info.render.calls;

    // Executa 2 frames de warm-up (compilação de shaders WebGL) antes de avisar o servidor
    if (!this.sceneReadyNotified) {
      this.warmupFramesRendered += 1;
      if (this.warmupFramesRendered >= 2) {
        this.sceneReadyNotified = true;
        this.onSceneReady?.();
      }
    }

    // Mede tempo de frame (JS + Three.js)
    const rawFrameMs = performance.now() - frameStart;
    this.smoothedFrameMs = this.smoothedFrameMs * 0.9 + rawFrameMs * 0.1;

    // 5. Envia estado para a LAN a 20 Hz e atualiza DOM refs sem setState
    this._emitNetworkState(now);
    this._emitFastTelemetry(now);
  }

  setTouchState(key, active) {
    this.input?.setTouchState(key, active);
  }

  triggerUseItem() {
    this.input?.queueItemUse();
  }

  setAutoAccelerate(enabled) {
    this.input?.setAutoAccelerate(enabled);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    window.removeEventListener('resize', this._onResize);

    for (const remote of this.remoteKarts.values()) {
      this.scene.remove(remote.group);
      remote.dispose();
    }
    this.remoteKarts.clear();

    this.input?.dispose();
    this.crates?.dispose();
    this.items?.dispose();
    this.track?.dispose();
    this.kartMesh?.dispose();
    this.renderer?.dispose();

    if (this.renderer?.domElement?.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
