import * as THREE from 'three';

const GRAVITY = 42;
const HOP_VELOCITY = 8.8;
const PAD_BOOST_DURATION = 1.5;
const PAD_BOOST_COOLDOWN = 0.35;
const MAX_BOOST_RESERVE = 4.5;

// Curva de velocidade suavizada (Fase 5.5): ~22-25% mais controlável e progressiva
const BOOST_MULTIPLIERS = [1.0, 1.18, 1.26, 1.34];

const DRIFT_FILL_TIME = 0.95; // 0 -> 1 em ~0.95s
const DRIFT_GOOD_MIN = 0.52;
const DRIFT_PERFECT_MIN = 0.80;
const DRIFT_GOOD_RESERVE = 0.85;
const DRIFT_PERFECT_RESERVE = 1.35;
const DRIFT_MAX_CHAINS = 3;
const DRIFT_MIN_START_SPEED = 9;
const DRIFT_MIN_KEEP_SPEED = 8;
const DRIFT_STEER_THRESHOLD = 0.1;

const MAX_FRUITS = 10;
const FRUIT_SPEED_BONUS_PER_UNIT = 0.006; // 10 frutas = +6% velocidade base
const MASK_SPEED_MULT = 1.25;
const TNT_COUNTDOWN_SEC = 3.0;
const TNT_SHAKES_TO_CLEAR = 3;

const REVERSE_MAX_SPEED = -12;
const BRAKE_DECEL = 42;
const COAST_DECEL = 11;
const SPEED_TO_KMH = 4.0;

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export class KartPhysics {
  constructor({ stats = { speed: 7, accel: 7, turn: 7 }, startTransform }) {
    const statSpeed = clamp(stats.speed ?? 7, 1, 10);
    const statAccel = clamp(stats.accel ?? 7, 1, 10);
    const statTurn = clamp(stats.turn ?? 7, 1, 10);

    // Fase 5.5: Velocidade geral suavizada para controle preciso nas curvas
    this.baseMaxSpeed = 25.5 + (statSpeed - 1) * 0.85;
    this.acceleration = 19 + (statAccel - 1) * 1.35;
    this.turnRate = 1.65 + (statTurn - 1) * 0.065;

    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.heading = 0;
    this.speed = 0;
    this.vy = 0;
    this.groundY = 0;
    this.grounded = true;

    // Sistema de Reserva e Níveis de Turbo (1 = Laranja, 2 = Dourado, 3 = Fogo Azul)
    this.boostTimer = 0;
    this.boostLevel = 0;
    this.boostBurstSeq = 0;
    this.hadPerfectInReserve = false;
    this.hopCooldown = 0;
    this.rampCooldown = 0;
    this.padCooldown = 0;

    // Máquina de estados do Power Slide Lateral Autêntico (sem pulo vertical!)
    this.isDrifting = false;
    this.driftDir = 0;
    this.driftGauge = 0;
    this.driftChain = 0;
    this.driftFailPause = 0;
    this.driftVisualAngle = 0;
    this.driftSparkState = 0; // 0 = off, 1 = enchendo, 2 = bom, 3 = perfeito
    this.driftSquatTimer = 0; // Leve balanço tátil na suspensão ao engatar o drift (rodas no chão)
    this.lateralSlipRatio = 0; // Vetor real de deslizamento lateral (0..0.32 da velocidade)
    this.slipDir = 0;

    // Fase 5: Frutas (0..10) e Efeitos de Combate/Itens
    this.fruits = 0;
    this.spinTimer = 0;
    this.spinVisualAngle = 0;
    this.slowTimer = 0;
    this.slowFactor = 1;
    this.tntTimer = 0;
    this.tntShakes = 0;
    this.tntShakeDebounce = 0;
    this.shieldTimer = 0;
    this.shieldJuiced = false;
    this.maskTimer = 0;
    this.maskJuiced = false;
    this.invulnTimer = 0;

    // Eventos discretos produzidos no update (lidos pelo RaceEngine sem alocar)
    this.frameEvents = {
      tntExploded: false,
      tntShookOff: false,
    };

    // Feedback pré-alocado para HUD sem alocações por frame
    this.lastDriftFeedback = {
      type: '',
      chain: 0,
      boostLevel: 0,
      seq: 0,
    };

    this.bodyRoll = 0;
    this.pitch = 0;
    this.steerVisual = 0;
    this.onRamp = false;

    this.reset(startTransform);
  }

  reset(startTransform) {
    if (startTransform) {
      this.position.copy(startTransform.position);
      this.heading = startTransform.rotationY;
      this.groundY = startTransform.position.y;
    } else {
      this.position.set(0, 0, 0);
      this.heading = 0;
      this.groundY = 0;
    }
    this.velocity.set(0, 0, 0);
    this.speed = 0;
    this.vy = 0;
    this.grounded = true;
    this.boostTimer = 0;
    this.boostLevel = 0;
    this.boostBurstSeq = 0;
    this.hadPerfectInReserve = false;
    this.hopCooldown = 0;
    this.rampCooldown = 0;
    this.padCooldown = 0;
    this._endDrift();
    this.driftVisualAngle = 0;
    this.driftSquatTimer = 0;
    this.lateralSlipRatio = 0;
    this.slipDir = 0;

    this.fruits = 0;
    this.spinTimer = 0;
    this.spinVisualAngle = 0;
    this.slowTimer = 0;
    this.slowFactor = 1;
    this.tntTimer = 0;
    this.tntShakes = 0;
    this.tntShakeDebounce = 0;
    this.shieldTimer = 0;
    this.shieldJuiced = false;
    this.maskTimer = 0;
    this.maskJuiced = false;
    this.invulnTimer = 0;
    this.frameEvents.tntExploded = false;
    this.frameEvents.tntShookOff = false;

    this.bodyRoll = 0;
    this.pitch = 0;
    this.steerVisual = 0;
    this.onRamp = false;
  }

  get isBoosting() {
    return this.boostTimer > 0 && this.boostLevel > 0;
  }

  get speedKmh() {
    return Math.round(Math.abs(this.speed) * SPEED_TO_KMH);
  }

  get airHeight() {
    const h = this.position.y - this.groundY;
    return h > 0 ? h : 0;
  }

  get isJuiced() {
    return this.fruits >= MAX_FRUITS;
  }

  get shieldState() {
    if (this.shieldTimer <= 0) return 0;
    return this.shieldJuiced ? 2 : 1;
  }

  get hasMask() {
    return this.maskTimer > 0;
  }

  get isSpinning() {
    return this.spinTimer > 0;
  }

  get hasTnt() {
    return this.tntTimer > 0;
  }

  addFruits(amount) {
    const prev = this.fruits;
    this.fruits = clamp(this.fruits + amount, 0, MAX_FRUITS);
    return this.fruits - prev;
  }

  loseFruits(amount = 3) {
    const prev = this.fruits;
    this.fruits = clamp(this.fruits - amount, 0, MAX_FRUITS);
    return prev - this.fruits;
  }

  activateShield(juiced = false) {
    this.shieldTimer = juiced ? 14 : 8;
    this.shieldJuiced = Boolean(juiced);
  }

  activateMask(juiced = false) {
    this.maskTimer = juiced ? 10 : 7;
    this.maskJuiced = Boolean(juiced);
    this.tntTimer = 0;
    this.tntShakes = 0;
    this.spinTimer = 0;
    this.slowTimer = 0;
    this.boostBurstSeq += 1;
    const minMaskSpeed =
      this.baseMaxSpeed * (1 + this.fruits * FRUIT_SPEED_BONUS_PER_UNIT) * 1.08;
    if (this.speed < minMaskSpeed) {
      this.speed = minMaskSpeed;
    }
  }

  triggerItemTurbo(juiced = false) {
    const addSec = juiced ? 2.5 : 1.6;
    const targetLevel = juiced ? 3 : 2;
    this._applyBoostReserve(addSec, targetLevel, Boolean(juiced));
  }

  triggerSuperTurboPad() {
    if (this.padCooldown > 0) return;
    this.padCooldown = PAD_BOOST_COOLDOWN;
    const nextLevel = this.boostTimer > 0 ? 3 : 2;
    this._applyBoostReserve(1.8, nextLevel, nextLevel >= 3);
  }

  /**
   * Aplica dano / giro (Poção de Lama, Coco Teleguiado, Explosão Nitro/TNT, Máscara rival, Barreira).
   * Retorna 'mask_immune' | 'shield_blocked' | 'invuln' | 'hit'.
   */
  triggerSpinOut(
    duration = 1.1,
    speedKeepFactor = 0.35,
    { popUp = false, extraSlowSec = 0, ignoreInvuln = false } = {}
  ) {
    if (this.maskTimer > 0) return 'mask_immune';
    if (!ignoreInvuln && this.invulnTimer > 0) return 'invuln';

    if (this.shieldTimer > 0) {
      this.shieldTimer = 0;
      this.shieldJuiced = false;
      this.invulnTimer = 0.65;
      return 'shield_blocked';
    }

    this._endDrift();
    this.lateralSlipRatio = 0;
    this.boostTimer = 0;
    this.boostLevel = 0;
    this.hadPerfectInReserve = false;

    this.spinTimer = Math.max(this.spinTimer, duration);
    this.invulnTimer = duration + 0.55;
    this.speed *= speedKeepFactor;
    this.loseFruits(3);

    if (extraSlowSec > 0) {
      this.slowTimer = Math.max(this.slowTimer, extraSlowSec);
      this.slowFactor = 0.65;
    }

    if (popUp && this.grounded) {
      this.vy = Math.max(this.vy, 9.0);
      this.grounded = false;
    }
    return 'hit';
  }

  /**
   * Gruda Caixa TNT acima do kart (3s de contagem; 3 saltos para soltar).
   * Retorna 'mask_immune' | 'shield_blocked' | 'ignored' | 'attached'.
   */
  attachTNT() {
    if (this.maskTimer > 0) return 'mask_immune';
    if (this.invulnTimer > 0 || this.tntTimer > 0) return 'ignored';

    if (this.shieldTimer > 0) {
      this.shieldTimer = 0;
      this.shieldJuiced = false;
      this.invulnTimer = 0.65;
      return 'shield_blocked';
    }

    this.tntTimer = TNT_COUNTDOWN_SEC;
    this.tntShakes = 0;
    this.tntShakeDebounce = 0.08;
    return 'attached';
  }

  _emitFeedback(type, chain = this.driftChain, boostLevel = this.boostLevel) {
    this.lastDriftFeedback.type = type;
    this.lastDriftFeedback.chain = chain;
    this.lastDriftFeedback.boostLevel = boostLevel;
    this.lastDriftFeedback.seq += 1;
  }

  _startDrift(dir) {
    this.isDrifting = true;
    this.driftDir = dir;
    this.slipDir = dir;
    this.driftGauge = 0;
    this.driftChain = 0;
    this.driftFailPause = 0;
    this.driftSquatTimer = 0.14; // Leve compressão tátil na suspensão (sem pular!)
  }

  _endDrift() {
    this.isDrifting = false;
    this.driftDir = 0;
    this.driftGauge = 0;
    this.driftChain = 0;
    this.driftFailPause = 0;
    this.driftSparkState = 0;
  }

  _getFruitSpeedMult() {
    return 1 + this.fruits * FRUIT_SPEED_BONUS_PER_UNIT;
  }

  _applyBoostReserve(addSeconds, targetLevel, isPerfect = false) {
    const nextLevel = Math.max(this.boostLevel, Math.min(3, targetLevel));
    this.boostLevel = nextLevel;
    this.boostTimer = Math.min(MAX_BOOST_RESERVE, this.boostTimer + addSeconds);
    this.boostBurstSeq += 1;
    if (isPerfect) {
      this.hadPerfectInReserve = true;
    }

    const levelMax =
      this.baseMaxSpeed * this._getFruitSpeedMult() * BOOST_MULTIPLIERS[this.boostLevel];
    const kickSpeed = levelMax * (isPerfect ? 0.96 : 0.91);
    if (this.speed < kickSpeed) {
      this.speed = kickSpeed;
    }
  }

  triggerBoost(duration = PAD_BOOST_DURATION) {
    if (this.padCooldown > 0 || this.spinTimer > 0) return;
    this.padCooldown = PAD_BOOST_COOLDOWN;

    let padLevel = 1;
    if (this.boostTimer > 0) {
      if (this.hadPerfectInReserve || this.boostLevel >= 2) {
        padLevel = 3;
      } else if (this.boostLevel >= 1) {
        padLevel = 2;
      }
    }

    const nextTimer = Math.min(MAX_BOOST_RESERVE, Math.max(this.boostTimer + 0.95, duration));
    this.boostTimer = nextTimer;
    this.boostLevel = Math.max(this.boostLevel, padLevel);
    this.boostBurstSeq += 1;

    const levelMax =
      this.baseMaxSpeed * this._getFruitSpeedMult() * BOOST_MULTIPLIERS[this.boostLevel];
    const kickSpeed = levelMax * 0.93;
    if (this.speed < kickSpeed) {
      this.speed = kickSpeed;
    }
  }

  _handleDriftBoostPress() {
    if (!this.isDrifting || !this.grounded || this.driftChain >= DRIFT_MAX_CHAINS) return;
    if (this.driftFailPause > 0) return;

    if (this.driftGauge < DRIFT_GOOD_MIN) {
      this.driftGauge = 0;
      this.driftFailPause = 0.28;
      this._emitFeedback('early', this.driftChain, this.boostLevel);
      return;
    }

    const isPerfect = this.driftGauge >= DRIFT_PERFECT_MIN;
    this.driftChain += 1;
    this.driftGauge = 0;

    let nextLevel = this.driftChain;
    if (isPerfect && this.boostLevel >= 2) {
      nextLevel = 3;
    }
    const reserveAdd = isPerfect ? DRIFT_PERFECT_RESERVE : DRIFT_GOOD_RESERVE;
    this._applyBoostReserve(reserveAdd, nextLevel, isPerfect);
    this._emitFeedback(isPerfect ? 'perfect' : 'good', this.driftChain, this.boostLevel);
  }

  update(dt, input, track, lapTracker) {
    this.frameEvents.tntExploded = false;
    this.frameEvents.tntShookOff = false;

    if (this.hopCooldown > 0) this.hopCooldown = Math.max(0, this.hopCooldown - dt);
    if (this.rampCooldown > 0) this.rampCooldown = Math.max(0, this.rampCooldown - dt);
    if (this.padCooldown > 0) this.padCooldown = Math.max(0, this.padCooldown - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.tntShakeDebounce > 0) this.tntShakeDebounce = Math.max(0, this.tntShakeDebounce - dt);
    if (this.driftSquatTimer > 0) this.driftSquatTimer = Math.max(0, this.driftSquatTimer - dt);

    if (this.shieldTimer > 0) {
      this.shieldTimer = Math.max(0, this.shieldTimer - dt);
      if (this.shieldTimer === 0) this.shieldJuiced = false;
    }

    if (this.maskTimer > 0) {
      this.maskTimer = Math.max(0, this.maskTimer - dt);
      if (this.maskTimer === 0) this.maskJuiced = false;
    }

    if (this.slowTimer > 0) {
      this.slowTimer = Math.max(0, this.slowTimer - dt);
      if (this.slowTimer === 0) this.slowFactor = 1;
    }

    // Contagem da Caixa TNT na cabeça (3 saltos rápidos com Espaço/PULAR para soltar!)
    if (this.tntTimer > 0) {
      if (input.jumpJustPressed && this.tntShakeDebounce <= 0) {
        this.tntShakes += 1;
        this.tntShakeDebounce = 0.07;
        if (this.tntShakes >= TNT_SHAKES_TO_CLEAR) {
          this.tntTimer = 0;
          this.tntShakes = 0;
          this.invulnTimer = Math.max(this.invulnTimer, 0.35);
          this.frameEvents.tntShookOff = true;
        }
      }

      if (this.tntTimer > 0) {
        this.tntTimer = Math.max(0, this.tntTimer - dt);
        if (this.tntTimer === 0) {
          this.tntShakes = 0;
          this.frameEvents.tntExploded = true;
          this.triggerSpinOut(1.35, 0.22, { popUp: true, ignoreInvuln: true });
        }
      }
    }

    if (this.spinTimer > 0) {
      this.spinTimer = Math.max(0, this.spinTimer - dt);
      this.spinVisualAngle += 13.5 * dt;
      if (this.spinTimer === 0) {
        this.spinVisualAngle = 0;
      }
    } else if (this.spinVisualAngle !== 0) {
      this.spinVisualAngle = 0;
    }

    if (this.boostTimer > 0) {
      this.boostTimer = Math.max(0, this.boostTimer - dt);
      if (this.boostTimer === 0) {
        this.boostLevel = 0;
        this.hadPerfectInReserve = false;
      }
    }

    const spinning = this.spinTimer > 0;
    const boosting = !spinning && this.boostTimer > 0 && this.boostLevel > 0;
    const fruitMult = this._getFruitSpeedMult();
    const boostMult = BOOST_MULTIPLIERS[boosting ? this.boostLevel : 0];
    const maskMult = this.maskTimer > 0 ? MASK_SPEED_MULT : 1.0;
    const slowMult = this.slowTimer > 0 ? this.slowFactor : 1.0;
    const targetMaxSpeed =
      this.baseMaxSpeed * fruitMult * Math.max(boostMult, maskMult) * slowMult;

    // 1. Aceleração, freio, marcha à ré e reserva de turbo
    if (spinning) {
      if (this.isDrifting) this._endDrift();
      this.speed = Math.max(0, this.speed - 22 * dt);
    } else if (input.brake > 0) {
      if (this.isDrifting) this._endDrift();
      if (this.speed > 0.8) {
        this.speed = Math.max(0, this.speed - BRAKE_DECEL * input.brake * dt);
      } else {
        this.speed = Math.max(
          REVERSE_MAX_SPEED,
          this.speed - this.acceleration * 0.72 * input.brake * dt
        );
      }
    } else if (boosting || this.maskTimer > 0) {
      const accelMult = boosting ? 1.65 + this.boostLevel * 0.22 : 1.45;
      this.speed = Math.min(targetMaxSpeed, this.speed + this.acceleration * accelMult * dt);
    } else if (input.throttle > 0) {
      const cruiseCap = this.isDrifting ? targetMaxSpeed * 0.98 : targetMaxSpeed;
      if (this.speed < cruiseCap) {
        this.speed = Math.min(cruiseCap, this.speed + this.acceleration * input.throttle * dt);
      } else {
        this.speed = Math.max(cruiseCap, this.speed - COAST_DECEL * 1.5 * dt);
      }
    } else if (this.speed > 0) {
      this.speed = Math.max(0, this.speed - COAST_DECEL * dt);
    } else if (this.speed < 0) {
      this.speed = Math.min(0, this.speed + COAST_DECEL * 1.4 * dt);
    }

    // 2. Engate imediato de Drift (Ctrl / C / Mobile DRIFT) — SEM pular verticalmente!
    if (
      !spinning &&
      !this.isDrifting &&
      this.grounded &&
      input.driftHold &&
      input.brake <= 0.15 &&
      this.speed > DRIFT_MIN_START_SPEED &&
      Math.abs(input.steer) > DRIFT_STEER_THRESHOLD
    ) {
      this._startDrift(Math.sign(input.steer));
    }

    // 3. Direção arcade + arco controlável por contra-esterço durante o Power Slide
    const steerSmooth = 1 - Math.exp(-14 * dt);
    this.steerVisual += ((spinning ? 0 : input.steer) - this.steerVisual) * steerSmooth;

    const absSpeed = Math.abs(this.speed);
    let steerAlign = 0;

    if (!spinning) {
      if (this.isDrifting) {
        const speedFactor = clamp(absSpeed / 7.5, 0.35, 1);
        const airFactor = this.grounded ? 1 : 0.45;
        // steerAlign: +1 esterço para dentro (1.05x), 0 neutro (0.62x), -1 contra-esterço (0.16x)
        steerAlign = clamp(input.steer * this.driftDir, -1, 1);
        const driftTurnMult =
          steerAlign >= 0 ? 0.62 + steerAlign * 0.43 : 0.62 + steerAlign * 0.46;
        this.heading += this.driftDir * this.turnRate * driftTurnMult * speedFactor * airFactor * dt;
      } else if (absSpeed > 0.35 && Math.abs(input.steer) > 0.01) {
        const speedFactor = clamp(absSpeed / 7.5, 0.25, 1);
        const airFactor = this.grounded ? 1 : 0.45;
        const reverseSign = this.speed >= -0.1 ? 1 : -1;
        this.heading += input.steer * this.turnRate * speedFactor * airFactor * reverseSign * dt;
      }
    }

    // 4. Vetor real de deslizamento lateral (traseira escorrega para o lado externo da curva!)
    const targetSlipRatio =
      this.isDrifting && !spinning
        ? 0.24 + (steerAlign >= 0 ? steerAlign * 0.08 : steerAlign * 0.04)
        : 0;
    const slipSmooth = 1 - Math.exp((this.isDrifting ? -7.5 : -9.5) * dt);
    this.lateralSlipRatio += (targetSlipRatio - this.lateralSlipRatio) * slipSmooth;
    if (this.lateralSlipRatio < 0.002 && !this.isDrifting) {
      this.lateralSlipRatio = 0;
      this.slipDir = 0;
    }

    const forwardX = -Math.sin(this.heading);
    const forwardZ = -Math.cos(this.heading);
    // Vetor direito do kart: forward × up = (cos(h), 0, -sin(h))
    const rightX = Math.cos(this.heading);
    const rightZ = -Math.sin(this.heading);

    const slipAmt = this.lateralSlipRatio;
    const normFactor = slipAmt > 0 ? 1 / Math.sqrt(1 + slipAmt * slipAmt) : 1;
    const moveDirX = (forwardX + rightX * this.slipDir * slipAmt) * normFactor;
    const moveDirZ = (forwardZ + rightZ * this.slipDir * slipAmt) * normFactor;

    this.velocity.set(moveDirX * this.speed, this.vy, moveDirZ * this.speed);
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;

    // 5. Colisão suave nas bordas (raspão na zebra NÃO cancela o drift e usa atrito por dt!)
    const preWallSpeed = this.speed;
    const constraint = track.constrainToTrack(this.position, this.velocity);
    if (constraint.hitWall) {
      const projectedSpeed = this.velocity.x * moveDirX + this.velocity.z * moveDirZ;
      if (this.isDrifting && preWallSpeed > 0) {
        // Atrito suave proporcional a dt (~1.2/s): raspar a traseira na zebra mantém o fluxo do drift
        const minDriftSlideSpeed = preWallSpeed * Math.max(0.92, 1 - 1.2 * dt);
        this.speed =
          projectedSpeed > preWallSpeed * 0.25
            ? Math.max(projectedSpeed, minDriftSlideSpeed)
            : Math.max(projectedSpeed, preWallSpeed * 0.85);
      } else {
        this.speed = projectedSpeed;
      }
    }

    // 6. Zonas especiais (pads de turbo, rampa, voltas)
    const zones = track.checkSpecialZones(this.position, lapTracker, constraint);
    this.onRamp = zones.onRamp;

    if (zones.onBoostPad) {
      this.triggerBoost(PAD_BOOST_DURATION);
    }

    const groundY = zones.groundY;
    this.groundY = groundY;

    // 7. Salto Puro EXCLUSIVO para Space / Gamepad A / Mobile PULAR (DRIFT nunca pula!)
    if (!spinning && input.jumpJustPressed && this.grounded && this.hopCooldown <= 0) {
      this.vy = HOP_VELOCITY;
      this.grounded = false;
      this.hopCooldown = 0.24;
      if (this.isDrifting) {
        this._endDrift();
      }
    }

    if (zones.rampLaunch && this.grounded && this.speed > 7 && this.rampCooldown <= 0) {
      this.position.y = Math.max(this.position.y, groundY + 0.05);
      this.vy = Math.max(this.vy, 19.8 + this.speed * 0.15);
      this.grounded = false;
      this.rampCooldown = 0.65;
    }

    if (!this.grounded) {
      this.vy -= GRAVITY * dt;
      this.position.y += this.vy * dt;
      if (this.position.y <= groundY) {
        this.position.y = groundY;
        if (this.vy <= 0) {
          this.vy = 0;
          this.grounded = true;
        }
      }
    } else if (this.position.y - groundY > 0.45) {
      this.grounded = false;
    } else {
      this.position.y = groundY;
      this.vy = 0;
    }

    // 8. Atualização do Medidor de Turbo e Encadeamento (1x -> 2x -> 3x Fogo Azul)
    if (this.isDrifting) {
      if (!input.driftHold || this.speed < DRIFT_MIN_KEEP_SPEED || input.brake > 0.15 || spinning) {
        this._endDrift();
      } else {
        if (input.driftBoostJustPressed) {
          this._handleDriftBoostPress();
        }

        if (this.grounded && this.driftChain < DRIFT_MAX_CHAINS) {
          if (this.driftFailPause > 0) {
            this.driftFailPause = Math.max(0, this.driftFailPause - dt);
            this.driftGauge = 0;
          } else {
            this.driftGauge += dt / DRIFT_FILL_TIME;
            if (this.driftGauge >= 1.0) {
              this.driftGauge = 0;
              this.driftFailPause = 0.24;
              this._emitFeedback('overflow', this.driftChain, this.boostLevel);
            }
          }
        }
      }
    }

    // Estado de faíscas para o KartMesh e sincronização multiplayer (0..3)
    if (
      !this.isDrifting ||
      !this.grounded ||
      this.driftChain >= DRIFT_MAX_CHAINS ||
      this.driftFailPause > 0
    ) {
      this.driftSparkState = 0;
    } else if (this.driftGauge >= DRIFT_PERFECT_MIN) {
      this.driftSparkState = 3;
    } else if (this.driftGauge >= DRIFT_GOOD_MIN) {
      this.driftSparkState = 2;
    } else {
      this.driftSparkState = 1;
    }

    // 9. Inclinação visual: kart atravessado lateralmente (0.36..0.48 rad) + balanço da suspensão
    const speedNorm = clamp(absSpeed / 18, 0, 1);
    const targetDriftAngle = this.isDrifting
      ? this.driftDir * (0.42 + steerAlign * 0.06)
      : 0;
    const driftAngleSmooth = 1 - Math.exp(-10 * dt);
    this.driftVisualAngle += (targetDriftAngle - this.driftVisualAngle) * driftAngleSmooth;

    const squatImpulse = this.driftSquatTimer > 0 ? this.driftSquatTimer / 0.14 : 0;
    const effectiveRollInput = this.isDrifting
      ? this.driftDir * (0.85 + squatImpulse * 0.45) + this.steerVisual * 0.35
      : this.steerVisual;
    const targetRoll = -clamp(effectiveRollInput, -1.35, 1.35) * 0.16 * speedNorm;
    let targetPitch = 0;
    if (!this.grounded) {
      targetPitch = clamp(this.vy * 0.018, -0.18, 0.28);
    } else if (zones.onRamp) {
      targetPitch = 0.22;
    } else if (squatImpulse > 0) {
      targetPitch = -0.055 * squatImpulse;
    } else if (boosting) {
      targetPitch = 0.04 + this.boostLevel * 0.015;
    }

    const tiltSmooth = 1 - Math.exp(-11 * dt);
    this.bodyRoll += (targetRoll - this.bodyRoll) * tiltSmooth;
    this.pitch += (targetPitch - this.pitch) * tiltSmooth;

    return zones;
  }
}
