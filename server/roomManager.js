export const MAX_PLAYERS = 8;
export const DEFAULT_TOTAL_LAPS = 3;
export const COUNTDOWN_MS = 3600;
export const LOADING_TIMEOUT_MS = 15000;
export const FINISH_GRACE_MS = 20000;
export const CRATE_RESPAWN_MS = 6000;
export const MECHANISM_DURATION_MS = 8000;
export const HAZARD_MAX_AGE_MS = 45000;
export const PROJECTILE_MAX_AGE_MS = 7000;
export const MAX_ACTIVE_HAZARDS = 32;
export const MAX_ACTIVE_PROJECTILES = 16;

const VALID_TRACK_IDS = new Set([
  'selva-esmeralda',
  'pico-congelado',
  'desfiladeiro-solar',
]);

const VALID_ANIMAL_IDS = new Set([
  'gorila',
  'onca-pintada',
  'girafa',
  'urso-pardo',
  'chimpanze',
  'leao',
  'zebra',
  'rinoceronte',
]);

const VALID_KART_IDS = new Set([
  'kart-cipo',
  'trovao-turbo',
  'garra-drift',
  'buggy-selvagem',
]);

const VALID_HAZARD_TYPES = new Set(['mud', 'tnt', 'nitro']);
const VALID_PROJECTILE_TYPES = new Set(['coconut']);

// Mapa determinístico de caixas da pista (IDs 0..25 sincronizados com client/src/game/itemConfig.js)
const SERVER_CRATE_BLUEPRINTS = [
  ...Array.from({ length: 16 }, (_, id) => ({ id, type: 'item', mechanismId: null })),
  ...Array.from({ length: 6 }, (_, i) => ({ id: 16 + i, type: 'fruit', mechanismId: null })),
  { id: 22, type: 'multiplier', mechanismId: null },
  { id: 23, type: 'multiplier', mechanismId: null },
  { id: 24, type: 'trigger', mechanismId: 'super_turbo' },
  { id: 25, type: 'trigger', mechanismId: 'moving_logs' },
];

let raceIdSequence = 0;

// Estado da sala e da corrida ativa em memória
const roomState = {
  status: 'lobby', // 'lobby' | 'racing'
  selectedTrack: 'selva-esmeralda',
  totalLaps: DEFAULT_TOTAL_LAPS,
  maxPlayers: MAX_PLAYERS,
  hostId: null,
  players: [],
  race: null,
};

function sanitizeName(rawName, fallbackIndex) {
  if (typeof rawName !== 'string') return `Piloto ${fallbackIndex}`;
  const cleaned = rawName.trim().replace(/\s+/g, ' ').slice(0, 18);
  return cleaned.length > 0 ? cleaned : `Piloto ${fallbackIndex}`;
}

function syncHostFlags() {
  for (const player of roomState.players) {
    player.isHost = player.id === roomState.hostId;
  }
}

function safeNum(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function sortRacersForRanking(racersList) {
  return racersList.sort((a, b) => {
    if (a.fin !== b.fin) return a.fin ? -1 : 1;
    if (a.fin && b.fin) {
      if (a.finishTime !== b.finishTime) return a.finishTime - b.finishTime;
      return a.gridSlot - b.gridSlot;
    }
    if (b.prg !== a.prg) return b.prg - a.prg;
    return a.gridSlot - b.gridSlot;
  });
}

function createInitialCratesMap() {
  const map = new Map();
  for (const bp of SERVER_CRATE_BLUEPRINTS) {
    map.set(bp.id, {
      id: bp.id,
      type: bp.type,
      mechanismId: bp.mechanismId,
      brokenUntil: 0,
    });
  }
  return map;
}

function serializeCratesState(cratesMap) {
  return Array.from(cratesMap.values()).map((c) => ({
    id: c.id,
    type: c.type,
    mechanismId: c.mechanismId,
    brokenUntil: c.brokenUntil,
  }));
}

function allExpectedPlayersLoaded(race) {
  if (race.expectedPlayers.size === 0) return true;
  for (const id of race.expectedPlayers) {
    if (!race.loadedPlayers.has(id)) return false;
  }
  return true;
}

function createRaceSession() {
  raceIdSequence += 1;
  const serverNow = Date.now();
  const totalLaps = roomState.totalLaps || DEFAULT_TOTAL_LAPS;
  const racers = new Map();
  const expectedPlayers = new Set();

  const startPlayers = roomState.players.map((player, index) => {
    const gridSlot = index;
    const row = Math.floor(gridSlot / 2);
    const initialPrg = Number(
      (1 - 0.012 - row * 0.017 - (gridSlot % 2) * 0.0005).toFixed(4)
    );

    expectedPlayers.add(player.id);
    racers.set(player.id, {
      id: player.id,
      name: player.name,
      animalId: player.animalId,
      kartId: player.kartId,
      gridSlot,
      hasState: false,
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
      prg: initialPrg,
      fin: false,
      finishTime: null,
      rank: gridSlot + 1,
    });

    return {
      id: player.id,
      name: player.name,
      animalId: player.animalId,
      kartId: player.kartId,
      ready: player.ready,
      isHost: player.id === roomState.hostId,
      gridSlot,
    };
  });

  const crates = createInitialCratesMap();

  // Fase 5.5: Inicia em 'loading' com barreira até todos os dispositivos pré-aquecerem o 3D
  roomState.status = 'racing';
  roomState.race = {
    raceId: raceIdSequence,
    trackId: roomState.selectedTrack,
    totalLaps,
    countdownMs: COUNTDOWN_MS,
    startTime: null,
    phase: 'loading', // 'loading' | 'countdown' | 'racing' | 'finished'
    loadingStartedAt: serverNow,
    expectedPlayers,
    loadedPlayers: new Set(),
    firstFinishAt: null,
    finishDeadline: null,
    racers,
    crates,
    mechanisms: {
      super_turbo: 0,
      moving_logs: 0,
    },
    hazards: new Map(),
    projectiles: new Map(),
    nextHazardSeq: 1,
    nextProjSeq: 1,
    playersSnapshot: startPlayers,
    results: null,
  };

  return {
    raceId: roomState.race.raceId,
    trackId: roomState.race.trackId,
    selectedTrack: roomState.race.trackId,
    hostId: roomState.hostId,
    totalLaps,
    countdownMs: COUNTDOWN_MS,
    phase: 'loading',
    startTime: null,
    serverNow,
    startedAt: serverNow,
    players: startPlayers,
    readyIds: [],
    totalExpected: expectedPlayers.size,
    crates: serializeCratesState(crates),
  };
}

export function getActiveRaceStartPayload() {
  const race = roomState.race;
  if (roomState.status !== 'racing' || !race) return null;

  return {
    raceId: race.raceId,
    trackId: race.trackId,
    selectedTrack: race.trackId,
    hostId: roomState.hostId,
    totalLaps: race.totalLaps,
    countdownMs: race.countdownMs,
    startTime: race.startTime,
    serverNow: Date.now(),
    startedAt: race.loadingStartedAt,
    phase: race.phase,
    players: race.playersSnapshot,
    readyIds: Array.from(race.loadedPlayers),
    totalExpected: race.expectedPlayers.size,
    crates: serializeCratesState(race.crates),
  };
}

export function getPublicLobbyState() {
  return {
    status: roomState.status,
    selectedTrack: roomState.selectedTrack,
    totalLaps: roomState.totalLaps,
    maxPlayers: roomState.maxPlayers,
    hostId: roomState.hostId,
    players: roomState.players.map((player) => ({
      id: player.id,
      name: player.name,
      animalId: player.animalId,
      kartId: player.kartId,
      ready: player.ready,
      isHost: player.id === roomState.hostId,
    })),
    activeRace: roomState.status === 'racing' ? getActiveRaceStartPayload() : null,
  };
}

export function getRoomHealthMeta() {
  return {
    status: roomState.status,
    playersCount: roomState.players.length,
    maxPlayers: roomState.maxPlayers,
    racePhase: roomState.race?.phase ?? null,
    activeRacers: roomState.race ? roomState.race.racers.size : 0,
    loadedRacers: roomState.race ? roomState.race.loadedPlayers.size : 0,
    activeHazards: roomState.race ? roomState.race.hazards.size : 0,
    activeProjectiles: roomState.race ? roomState.race.projectiles.size : 0,
  };
}

export function joinLobby(socketId, payload = {}) {
  const existingPlayer = roomState.players.find((p) => p.id === socketId);

  if (roomState.status === 'racing' && !existingPlayer) {
    return {
      ok: false,
      code: 'RACE_IN_PROGRESS',
      error: 'A corrida já começou! Aguarde o Host retornar ao lobby.',
    };
  }

  if (!existingPlayer && roomState.players.length >= roomState.maxPlayers) {
    return {
      ok: false,
      code: 'ROOM_FULL',
      error: `Sala lotada! Máximo de ${roomState.maxPlayers} pilotos por partida.`,
    };
  }

  const animalId = VALID_ANIMAL_IDS.has(payload.animalId)
    ? payload.animalId
    : 'gorila';
  const kartId = VALID_KART_IDS.has(payload.kartId)
    ? payload.kartId
    : 'kart-cipo';

  if (existingPlayer) {
    existingPlayer.name = sanitizeName(
      payload.name,
      roomState.players.indexOf(existingPlayer) + 1
    );
    existingPlayer.animalId = animalId;
    existingPlayer.kartId = kartId;
    syncHostFlags();
    return { ok: true, player: existingPlayer, updated: true };
  }

  const name = sanitizeName(payload.name, roomState.players.length + 1);
  if (!roomState.hostId || roomState.players.length === 0) {
    roomState.hostId = socketId;
  }

  const newPlayer = {
    id: socketId,
    name,
    animalId,
    kartId,
    ready: false,
    isHost: roomState.hostId === socketId,
  };

  roomState.players.push(newPlayer);
  syncHostFlags();

  return {
    ok: true,
    player: newPlayer,
    updated: false,
    playersCount: roomState.players.length,
    maxPlayers: roomState.maxPlayers,
  };
}

export function updatePlayer(socketId, payload = {}) {
  const player = roomState.players.find((p) => p.id === socketId);
  if (!player) {
    return { ok: false, error: 'Jogador não está no lobby.' };
  }

  if (roomState.status !== 'lobby') {
    return { ok: false, error: 'Não é possível alterar o piloto durante a corrida.' };
  }

  if (typeof payload.name === 'string') {
    const idx = roomState.players.indexOf(player) + 1;
    player.name = sanitizeName(payload.name, idx);
  }

  if (typeof payload.animalId === 'string' && VALID_ANIMAL_IDS.has(payload.animalId)) {
    player.animalId = payload.animalId;
  }

  if (typeof payload.kartId === 'string' && VALID_KART_IDS.has(payload.kartId)) {
    player.kartId = payload.kartId;
  }

  if (typeof payload.ready === 'boolean') {
    player.ready = payload.ready;
  }

  return { ok: true, player };
}

export function selectTrack(socketId, payload) {
  if (socketId !== roomState.hostId) {
    return {
      ok: false,
      code: 'NOT_HOST',
      error: 'Apenas o Host pode alterar a pista.',
    };
  }

  if (roomState.status !== 'lobby') {
    return { ok: false, error: 'A pista só pode ser alterada no lobby.' };
  }

  const trackId = typeof payload === 'string' ? payload : payload?.trackId;
  if (!VALID_TRACK_IDS.has(trackId)) {
    return { ok: false, error: 'Pista inválida.' };
  }

  roomState.selectedTrack = trackId;
  return { ok: true, selectedTrack: trackId };
}

export function startRace(socketId) {
  if (socketId !== roomState.hostId) {
    return {
      ok: false,
      code: 'NOT_HOST',
      error: 'Apenas o Host pode iniciar a corrida.',
    };
  }

  if (roomState.status === 'racing') {
    return { ok: false, error: 'A corrida já está em andamento.' };
  }

  if (roomState.players.length === 0) {
    return { ok: false, error: 'É necessário pelo menos 1 piloto para iniciar.' };
  }

  const racePayload = createRaceSession();
  return { ok: true, race: racePayload };
}

export function restartRace(socketId) {
  if (socketId !== roomState.hostId) {
    return {
      ok: false,
      code: 'NOT_HOST',
      error: 'Apenas o Host pode reiniciar a corrida.',
    };
  }

  if (roomState.players.length === 0) {
    return { ok: false, error: 'Não há pilotos na sala para reiniciar.' };
  }

  const racePayload = createRaceSession();
  return { ok: true, race: racePayload };
}

/**
 * Barreira de carregamento (Fase 5.5): marca cliente pronto após 2 frames de warm-up WebGL
 * e libera a contagem sincronizada para toda a sala somente quando todos estiverem prontos.
 */
export function markClientReady(socketId, raceId, now = Date.now()) {
  const race = roomState.race;
  if (roomState.status !== 'racing' || !race) {
    return { ok: false };
  }

  if (raceId != null && Number(raceId) !== race.raceId) {
    return { ok: false };
  }

  // Se a contagem já disparou (ex: timeout de 15s ou cliente lento), devolve startTime direto
  if (race.phase !== 'loading') {
    return {
      ok: true,
      alreadyStarted: true,
      countdownStart:
        race.startTime !== null
          ? { raceId: race.raceId, startTime: race.startTime, serverNow: now }
          : null,
    };
  }

  if (race.expectedPlayers.has(socketId)) {
    race.loadedPlayers.add(socketId);
  }

  const progress = {
    raceId: race.raceId,
    readyIds: Array.from(race.loadedPlayers),
    totalExpected: race.expectedPlayers.size,
  };

  let countdownStart = null;
  if (allExpectedPlayersLoaded(race)) {
    race.phase = 'countdown';
    race.startTime = now + COUNTDOWN_MS;
    countdownStart = {
      raceId: race.raceId,
      startTime: race.startTime,
      serverNow: now,
    };
  }

  return { ok: true, alreadyStarted: false, progress, countdownStart };
}

export function forceStartCountdown(raceId, now = Date.now()) {
  const race = roomState.race;
  if (
    roomState.status !== 'racing' ||
    !race ||
    race.raceId !== raceId ||
    race.phase !== 'loading'
  ) {
    return null;
  }

  race.phase = 'countdown';
  race.startTime = now + COUNTDOWN_MS;
  return {
    raceId: race.raceId,
    startTime: race.startTime,
    serverNow: now,
  };
}

export function updateRacerState(socketId, data, now = Date.now()) {
  const race = roomState.race;
  if (roomState.status !== 'racing' || !race || race.phase === 'finished') {
    return { ok: false };
  }

  const racer = race.racers.get(socketId);
  if (!racer) return { ok: false };

  racer.hasState = true;
  racer.x = round2(safeNum(data.x, racer.x));
  racer.y = round2(safeNum(data.y, racer.y));
  racer.z = round2(safeNum(data.z, racer.z));
  racer.ry = round2(safeNum(data.ry, racer.ry));
  racer.spd = round2(safeNum(data.spd, racer.spd));
  racer.str = round2(safeNum(data.str, racer.str));
  racer.roll = round2(safeNum(data.roll, racer.roll));
  racer.pitch = round2(safeNum(data.pitch, racer.pitch));
  racer.bst =
    typeof data.bst === 'number'
      ? Math.max(0, Math.min(3, Math.floor(data.bst)))
      : data.bst
        ? 1
        : 0;
  racer.da = round2(safeNum(data.da, 0));
  racer.ds = Math.max(0, Math.min(3, Math.floor(safeNum(data.ds, 0))));
  racer.shd = Math.max(0, Math.min(2, Math.floor(safeNum(data.shd, 0))));
  racer.msk = data.msk ? 1 : 0;
  racer.spn = data.spn ? 1 : 0;
  racer.tnt = data.tnt ? 1 : 0;
  racer.air = round2(Math.max(0, safeNum(data.air, 0)));

  if (Number.isFinite(data.lap)) {
    racer.lap = Math.max(1, Math.min(race.totalLaps, Math.floor(data.lap)));
  }
  if (!racer.fin && Number.isFinite(data.prg)) {
    racer.prg = Number(data.prg.toFixed(4));
  }

  if (
    data.fin === true &&
    !racer.fin &&
    race.startTime !== null &&
    now >= race.startTime - 500
  ) {
    racer.fin = true;
    racer.finishTime = Math.max(100, now - race.startTime);
    racer.prg = Math.max(racer.prg, race.totalLaps + 1);
  }

  return { ok: true };
}

export function hitCrate(socketId, crateId, now = Date.now()) {
  const race = roomState.race;
  if (roomState.status !== 'racing' || !race || race.phase === 'finished') {
    return { ok: false };
  }
  const racer = race.racers.get(socketId);
  if (!racer) return { ok: false };

  const idNum = Number(crateId);
  const crate = race.crates.get(idNum);
  if (!crate || crate.brokenUntil > now) {
    return { ok: false };
  }

  crate.brokenUntil = now + CRATE_RESPAWN_MS;

  let mechanismEvent = null;
  if (crate.type === 'trigger' && crate.mechanismId) {
    const activeUntil = now + MECHANISM_DURATION_MS;
    race.mechanisms[crate.mechanismId] = activeUntil;
    mechanismEvent = {
      mechanismId: crate.mechanismId,
      activeUntil,
      playerId: socketId,
      playerName: racer.name,
    };
  }

  return {
    ok: true,
    crateEvent: {
      crateId: crate.id,
      type: crate.type,
      playerId: socketId,
      respawnAt: crate.brokenUntil,
    },
    mechanismEvent,
  };
}

export function spawnHazard(socketId, payload = {}, now = Date.now()) {
  const race = roomState.race;
  if (roomState.status !== 'racing' || !race || race.phase === 'finished') {
    return { ok: false };
  }
  const racer = race.racers.get(socketId);
  if (!racer) return { ok: false };

  const type = VALID_HAZARD_TYPES.has(payload.type) ? payload.type : null;
  if (!type) return { ok: false };

  let evictedHazardId = null;
  if (race.hazards.size >= MAX_ACTIVE_HAZARDS) {
    evictedHazardId = race.hazards.keys().next().value || null;
    if (evictedHazardId) race.hazards.delete(evictedHazardId);
  }

  const hazardId = `h_${race.raceId}_${race.nextHazardSeq}`;
  race.nextHazardSeq += 1;

  const hazard = {
    hazardId,
    ownerId: socketId,
    ownerName: racer.name,
    type,
    juiced: Boolean(payload.juiced),
    x: round2(safeNum(payload.x, racer.x)),
    y: round2(safeNum(payload.y, racer.y)),
    z: round2(safeNum(payload.z, racer.z)),
    u: round4(safeNum(payload.u, 0)),
    createdAt: now,
  };

  race.hazards.set(hazardId, hazard);
  return { ok: true, hazard, evictedHazardId };
}

export function hitHazard(socketId, hazardId) {
  const race = roomState.race;
  if (roomState.status !== 'racing' || !race) {
    return { ok: false };
  }
  const victim = race.racers.get(socketId);
  const hazard = race.hazards.get(hazardId);
  if (!victim || !hazard) {
    return { ok: false };
  }

  race.hazards.delete(hazardId);
  const attackEvent =
    hazard.ownerId && hazard.ownerId !== socketId
      ? {
          victimId: socketId,
          victimName: victim.name,
          attackerId: hazard.ownerId,
          attackerName: hazard.ownerName,
          effect: hazard.type === 'tnt' ? 'tnt' : 'spin',
          itemType: hazard.type,
          source: 'hazard',
        }
      : null;

  return { ok: true, hazardId, attackEvent };
}

export function spawnProjectile(socketId, payload = {}, now = Date.now()) {
  const race = roomState.race;
  if (roomState.status !== 'racing' || !race || race.phase === 'finished') {
    return { ok: false };
  }
  const racer = race.racers.get(socketId);
  if (!racer) return { ok: false };

  const type = VALID_PROJECTILE_TYPES.has(payload.type) ? payload.type : null;
  if (!type) return { ok: false };

  let evictedProjId = null;
  if (race.projectiles.size >= MAX_ACTIVE_PROJECTILES) {
    evictedProjId = race.projectiles.keys().next().value || null;
    if (evictedProjId) race.projectiles.delete(evictedProjId);
  }

  const projId = `p_${race.raceId}_${race.nextProjSeq}`;
  race.nextProjSeq += 1;

  const projectile = {
    projId,
    ownerId: socketId,
    ownerName: racer.name,
    type,
    juiced: Boolean(payload.juiced),
    x: round2(safeNum(payload.x, racer.x)),
    y: round2(safeNum(payload.y, racer.y)),
    z: round2(safeNum(payload.z, racer.z)),
    u: round4(safeNum(payload.u, 0)),
    lateral: round2(safeNum(payload.lateral, 0)),
    targetId:
      typeof payload.targetId === 'string' && race.racers.has(payload.targetId)
        ? payload.targetId
        : null,
    createdAt: now,
  };

  race.projectiles.set(projId, projectile);
  return { ok: true, projectile, evictedProjId };
}

export function hitProjectile(socketId, payload = {}) {
  const race = roomState.race;
  if (roomState.status !== 'racing' || !race) {
    return { ok: false };
  }

  const projId = payload?.projId;
  const proj = race.projectiles.get(projId);
  if (!proj) return { ok: false };

  race.projectiles.delete(projId);

  let attackEvent = null;
  if (payload.victimId && race.racers.has(payload.victimId)) {
    const victim = race.racers.get(payload.victimId);
    attackEvent = {
      victimId: payload.victimId,
      victimName: victim.name,
      attackerId: proj.ownerId,
      attackerName: proj.ownerName,
      effect: 'spin',
      itemType: proj.type,
      juiced: proj.juiced,
      source: 'projectile',
    };
  }

  return { ok: true, projId, attackEvent };
}

export function tickRace(now = Date.now()) {
  const race = roomState.race;
  if (roomState.status !== 'racing' || !race) return null;

  if (race.phase === 'countdown' && race.startTime !== null && now >= race.startTime) {
    race.phase = 'racing';
  }

  // Respawn de caixas e limpeza de armadilhas/projéteis expirados
  const respawnedCrates = [];
  for (const crate of race.crates.values()) {
    if (crate.brokenUntil > 0 && now >= crate.brokenUntil) {
      crate.brokenUntil = 0;
      respawnedCrates.push(crate.id);
    }
  }

  const expiredHazards = [];
  for (const [hId, h] of race.hazards.entries()) {
    if (now - h.createdAt >= HAZARD_MAX_AGE_MS) {
      race.hazards.delete(hId);
      expiredHazards.push(hId);
    }
  }

  const expiredProjectiles = [];
  for (const [pId, p] of race.projectiles.entries()) {
    if (now - p.createdAt >= PROJECTILE_MAX_AGE_MS) {
      race.projectiles.delete(pId);
      expiredProjectiles.push(pId);
    }
  }

  const sorted = sortRacersForRanking(Array.from(race.racers.values()));
  let finishedCount = 0;

  for (let i = 0; i < sorted.length; i += 1) {
    sorted[i].rank = i + 1;
    if (sorted[i].fin) finishedCount += 1;
  }

  let finishedEvent = null;

  if (race.phase === 'racing' && sorted.length > 0) {
    if (finishedCount === sorted.length) {
      race.phase = 'finished';
    } else if (finishedCount >= 1) {
      if (race.finishDeadline === null) {
        race.firstFinishAt = now;
        race.finishDeadline = now + FINISH_GRACE_MS;
      } else if (now >= race.finishDeadline) {
        race.phase = 'finished';
      }
    }

    if (race.phase === 'finished') {
      const standings = sorted.map((r, index) => ({
        rank: index + 1,
        id: r.id,
        name: r.name,
        animalId: r.animalId,
        kartId: r.kartId,
        gridSlot: r.gridSlot,
        finishTime: r.fin ? r.finishTime : null,
        dnf: !r.fin,
        lap: r.lap,
      }));
      finishedEvent = {
        raceId: race.raceId,
        trackId: race.trackId,
        totalLaps: race.totalLaps,
        standings,
      };
      race.results = finishedEvent;
    }
  }

  const finishCountdownSec =
    race.finishDeadline !== null && race.phase !== 'finished'
      ? Math.max(0, Math.ceil((race.finishDeadline - now) / 1000))
      : null;

  const snapshot = {
    raceId: race.raceId,
    phase: race.phase,
    finishCountdownSec,
    serverNow: now,
    racers: sorted.map((r) => ({
      id: r.id,
      name: r.name,
      animalId: r.animalId,
      kartId: r.kartId,
      slot: r.gridSlot,
      hasPos: r.hasState ? 1 : 0,
      x: r.x,
      y: r.y,
      z: r.z,
      ry: r.ry,
      spd: r.spd,
      str: r.str,
      roll: r.roll,
      pitch: r.pitch,
      bst: r.bst,
      da: r.da,
      ds: r.ds,
      shd: r.shd,
      msk: r.msk,
      spn: r.spn,
      tnt: r.tnt,
      air: r.air,
      lap: r.lap,
      prg: r.prg,
      fin: r.fin ? 1 : 0,
      ft: r.finishTime,
      rank: r.rank,
    })),
  };

  return {
    snapshot,
    finishedEvent,
    respawnedCrates,
    expiredHazards,
    expiredProjectiles,
  };
}

export function returnToLobby(socketId) {
  if (socketId !== roomState.hostId) {
    return {
      ok: false,
      code: 'NOT_HOST',
      error: 'Apenas o Host pode retornar todos ao lobby.',
    };
  }

  roomState.status = 'lobby';
  roomState.race = null;
  for (const player of roomState.players) {
    player.ready = false;
  }

  return { ok: true };
}

export function removePlayer(socketId, now = Date.now()) {
  const playerIndex = roomState.players.findIndex((p) => p.id === socketId);
  if (playerIndex === -1) {
    return { removed: null, removedFromRace: false };
  }

  const [removed] = roomState.players.splice(playerIndex, 1);
  let removedFromRace = false;
  let loadingProgress = null;
  let countdownStart = null;

  if (roomState.race) {
    if (roomState.race.racers?.has(socketId)) {
      roomState.race.racers.delete(socketId);
      removedFromRace = true;
    }
    roomState.race.expectedPlayers?.delete(socketId);
    roomState.race.loadedPlayers?.delete(socketId);

    if (roomState.race.phase === 'loading' && roomState.players.length > 0) {
      loadingProgress = {
        raceId: roomState.race.raceId,
        readyIds: Array.from(roomState.race.loadedPlayers),
        totalExpected: roomState.race.expectedPlayers.size,
      };
      if (allExpectedPlayersLoaded(roomState.race)) {
        roomState.race.phase = 'countdown';
        roomState.race.startTime = now + COUNTDOWN_MS;
        countdownStart = {
          raceId: roomState.race.raceId,
          startTime: roomState.race.startTime,
          serverNow: now,
        };
      }
    }
  }

  let resetToLobby = false;
  let promotedHost = null;

  if (roomState.players.length === 0) {
    roomState.hostId = null;
    roomState.status = 'lobby';
    roomState.race = null;
    resetToLobby = true;
    loadingProgress = null;
    countdownStart = null;
  } else if (roomState.hostId === socketId) {
    roomState.hostId = roomState.players[0].id;
    syncHostFlags();
    promotedHost = roomState.players[0];
  } else {
    syncHostFlags();
  }

  return {
    removed,
    removedFromRace,
    resetToLobby,
    promotedHost,
    loadingProgress,
    countdownStart,
    playersCount: roomState.players.length,
    maxPlayers: roomState.maxPlayers,
  };
}
