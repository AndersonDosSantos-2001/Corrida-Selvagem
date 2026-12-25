import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import { buildNetworkInfo, getLocalIPs } from './utils/network.js';
import {
  LOADING_TIMEOUT_MS,
  forceStartCountdown,
  getPublicLobbyState,
  getRoomHealthMeta,
  hitCrate,
  hitHazard,
  hitProjectile,
  joinLobby,
  markClientReady,
  removePlayer,
  restartRace,
  returnToLobby,
  selectTrack,
  spawnHazard,
  spawnProjectile,
  startRace,
  tickRace,
  updatePlayer,
  updateRacerState,
} from './roomManager.js';

export { getLocalIPs };

const PORT = Number(process.env.PORT) || 3001;
const CLIENT_PORT = Number(process.env.CLIENT_PORT) || 5173;
const SNAPSHOT_INTERVAL_MS = 50; // 20 Hz fixo para evitar tempestade N^2 no Wi-Fi

const getNetworkInfo = () =>
  buildNetworkInfo({ serverPort: PORT, clientPort: CLIENT_PORT });

const app = express();
app.use(cors({ origin: '*' }));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    game: 'Corrida Selvagem',
    phase: 5.5,
    ...getRoomHealthMeta(),
    network: getNetworkInfo(),
  });
});

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

let raceTickTimer = null;
let loadingTimeout = null;

function clearLoadingTimeout() {
  if (loadingTimeout !== null) {
    clearTimeout(loadingTimeout);
    loadingTimeout = null;
  }
}

function scheduleLoadingTimeout(raceId) {
  clearLoadingTimeout();
  loadingTimeout = setTimeout(() => {
    loadingTimeout = null;
    const countdownStart = forceStartCountdown(raceId, Date.now());
    if (countdownStart) {
      console.log(
        `[Corrida #${raceId}] Timeout de carregamento (${LOADING_TIMEOUT_MS / 1000}s) — iniciando contagem regressiva.`
      );
      io.emit('race_countdown_start', countdownStart);
      broadcastLobbyState();
    }
  }, LOADING_TIMEOUT_MS);
}

function stopRaceLoop() {
  if (raceTickTimer !== null) {
    clearInterval(raceTickTimer);
    raceTickTimer = null;
  }
}

function runRaceTick() {
  const result = tickRace(Date.now());
  if (!result) {
    stopRaceLoop();
    return;
  }

  io.emit('race_snapshot', result.snapshot);

  for (let i = 0; i < result.respawnedCrates.length; i += 1) {
    io.emit('crate_respawn', { crateId: result.respawnedCrates[i] });
  }
  for (let i = 0; i < result.expiredHazards.length; i += 1) {
    io.emit('hazard_removed', { hazardId: result.expiredHazards[i] });
  }
  for (let i = 0; i < result.expiredProjectiles.length; i += 1) {
    io.emit('projectile_removed', { projId: result.expiredProjectiles[i] });
  }

  if (result.finishedEvent) {
    console.log(
      `[Corrida #${result.finishedEvent.raceId}] Finalizada! Vencedor: ${result.finishedEvent.standings[0]?.name || '-'}`
    );
    clearLoadingTimeout();
    io.emit('race_finished', result.finishedEvent);
    stopRaceLoop();
  }
}

function startRaceLoop() {
  stopRaceLoop();
  raceTickTimer = setInterval(runRaceTick, SNAPSHOT_INTERVAL_MS);
}

function broadcastLobbyState() {
  io.emit('lobby_state', getPublicLobbyState());
}

function sendAck(callback, data) {
  if (typeof callback === 'function') {
    callback(data);
  }
}

io.on('connection', (socket) => {
  console.log(`[Socket] Conectado: ${socket.id}`);

  socket.emit('network_info', getNetworkInfo());
  socket.emit('lobby_state', getPublicLobbyState());

  // Sincronia de relógio com compensação de RTT (Fase 5.5)
  socket.on('time_sync', (clientSentAt, ack) => {
    sendAck(ack, {
      serverNow: Date.now(),
      clientSentAt: Number(clientSentAt) || Date.now(),
    });
  });

  socket.on('join_lobby', (payload = {}, callback) => {
    const result = joinLobby(socket.id, payload);
    if (!result.ok) {
      if (result.code) {
        socket.emit('lobby_error', { code: result.code, message: result.error });
      }
      sendAck(callback, { ok: false, error: result.error });
      return;
    }

    if (!result.updated) {
      const { player, playersCount, maxPlayers } = result;
      console.log(
        `[Lobby] + ${player.name} (${player.animalId} / ${player.kartId})${player.isHost ? ' [HOST]' : ''} (${playersCount}/${maxPlayers})`
      );
    }

    broadcastLobbyState();
    sendAck(callback, { ok: true, player: result.player });
  });

  socket.on('update_player', (payload = {}, callback) => {
    const result = updatePlayer(socket.id, payload);
    if (!result.ok) {
      sendAck(callback, result);
      return;
    }

    broadcastLobbyState();
    sendAck(callback, { ok: true, player: result.player });
  });

  socket.on('select_track', (payload, callback) => {
    const result = selectTrack(socket.id, payload);
    if (!result.ok) {
      if (result.code) {
        socket.emit('lobby_error', { code: result.code, message: result.error });
      }
      sendAck(callback, { ok: false, error: result.error });
      return;
    }

    console.log(`[Lobby] Pista alterada pelo Host: ${result.selectedTrack}`);
    broadcastLobbyState();
    sendAck(callback, { ok: true, selectedTrack: result.selectedTrack });
  });

  socket.on('start_race', (callback) => {
    const result = startRace(socket.id);
    if (!result.ok) {
      if (result.code) {
        socket.emit('lobby_error', { code: result.code, message: result.error });
      }
      sendAck(callback, { ok: false, error: result.error });
      return;
    }

    console.log(
      `[Corrida #${result.race.raceId}] Carregando "${result.race.trackId}" — aguardando ${result.race.players.length} piloto(s).`
    );

    io.emit('race_started', result.race);
    broadcastLobbyState();
    startRaceLoop();
    scheduleLoadingTimeout(result.race.raceId);
    sendAck(callback, { ok: true, race: result.race });
  });

  socket.on('restart_race', (callback) => {
    const result = restartRace(socket.id);
    if (!result.ok) {
      if (result.code) {
        socket.emit('lobby_error', { code: result.code, message: result.error });
      }
      sendAck(callback, { ok: false, error: result.error });
      return;
    }

    console.log(
      `[Corrida #${result.race.raceId}] Reiniciada pelo Host em "${result.race.trackId}" — aguardando ${result.race.players.length} piloto(s).`
    );

    io.emit('race_started', result.race);
    broadcastLobbyState();
    startRaceLoop();
    scheduleLoadingTimeout(result.race.raceId);
    sendAck(callback, { ok: true, race: result.race });
  });

  // Barreira de carregamento sincronizada (PC + Mobile)
  socket.on('race_client_ready', (payload = {}) => {
    const result = markClientReady(socket.id, payload?.raceId, Date.now());
    if (!result.ok) return;

    if (result.alreadyStarted) {
      if (result.countdownStart) {
        socket.emit('race_countdown_start', result.countdownStart);
      }
      return;
    }

    io.emit('race_loading_progress', result.progress);

    if (result.countdownStart) {
      clearLoadingTimeout();
      console.log(
        `[Corrida #${result.countdownStart.raceId}] Todos os pilotos prontos (${result.progress.readyIds.length}/${result.progress.totalExpected}) — iniciando 3-2-1!`
      );
      io.emit('race_countdown_start', result.countdownStart);
      broadcastLobbyState();
    }
  });

  socket.on('player_state', (payload) => {
    if (!payload || typeof payload !== 'object') return;
    updateRacerState(socket.id, payload, Date.now());
  });

  // Fase 5: Caixas, Mecanismos, Armadilhas e Projéteis sincronizados na LAN
  socket.on('crate_hit', (payload) => {
    if (!payload || typeof payload !== 'object') return;
    const result = hitCrate(socket.id, payload.crateId, Date.now());
    if (!result.ok) return;

    io.emit('crate_broken', result.crateEvent);
    if (result.mechanismEvent) {
      io.emit('track_mechanism', result.mechanismEvent);
    }
  });

  socket.on('item_drop_hazard', (payload) => {
    if (!payload || typeof payload !== 'object') return;
    const result = spawnHazard(socket.id, payload, Date.now());
    if (!result.ok) return;

    if (result.evictedHazardId) {
      io.emit('hazard_removed', { hazardId: result.evictedHazardId });
    }
    io.emit('hazard_spawned', result.hazard);
  });

  socket.on('hazard_hit', (payload) => {
    if (!payload || typeof payload !== 'object') return;
    const result = hitHazard(socket.id, payload.hazardId);
    if (!result.ok) return;

    io.emit('hazard_removed', { hazardId: result.hazardId });
    if (result.attackEvent) {
      io.emit('player_attacked', result.attackEvent);
    }
  });

  socket.on('item_fire_projectile', (payload) => {
    if (!payload || typeof payload !== 'object') return;
    const result = spawnProjectile(socket.id, payload, Date.now());
    if (!result.ok) return;

    if (result.evictedProjId) {
      io.emit('projectile_removed', { projId: result.evictedProjId });
    }
    io.emit('projectile_spawned', result.projectile);
  });

  socket.on('projectile_hit', (payload) => {
    if (!payload || typeof payload !== 'object') return;
    const result = hitProjectile(socket.id, payload);
    if (!result.ok) return;

    io.emit('projectile_removed', { projId: result.projId });
    if (result.attackEvent) {
      io.emit('player_attacked', result.attackEvent);
    }
  });

  socket.on('return_to_lobby', (callback) => {
    const result = returnToLobby(socket.id);
    if (!result.ok) {
      if (result.code) {
        socket.emit('lobby_error', { code: result.code, message: result.error });
      }
      sendAck(callback, { ok: false, error: result.error });
      return;
    }

    clearLoadingTimeout();
    stopRaceLoop();
    console.log('[Lobby] Host retornou todos os pilotos para o lobby.');
    broadcastLobbyState();
    sendAck(callback, { ok: true });
  });

  socket.on('disconnect', () => {
    const result = removePlayer(socket.id, Date.now());
    if (!result.removed) {
      console.log(`[Socket] Desconectado (fora do lobby): ${socket.id}`);
      return;
    }

    console.log(
      `[Lobby] - ${result.removed.name} saiu (${result.playersCount}/${result.maxPlayers})`
    );

    if (result.removedFromRace) {
      io.emit('racer_left', { id: socket.id });
    }

    if (result.resetToLobby) {
      clearLoadingTimeout();
      stopRaceLoop();
      console.log('[Lobby] Sala vazia — estado resetado para lobby.');
    } else {
      if (result.promotedHost) {
        console.log(
          `[Lobby] Novo Host promovido automaticamente: ${result.promotedHost.name}`
        );
      }
      if (result.loadingProgress) {
        io.emit('race_loading_progress', result.loadingProgress);
      }
      if (result.countdownStart) {
        clearLoadingTimeout();
        console.log(
          `[Corrida #${result.countdownStart.raceId}] Jogador pendente saiu — liberando contagem!`
        );
        io.emit('race_countdown_start', result.countdownStart);
      }
    }

    broadcastLobbyState();
  });
});

httpServer.listen(PORT, '0.0.0.0', () => {
  const network = getNetworkInfo();
  console.log('\n==================================================');
  console.log('🏁  CORRIDA SELVAGEM — Servidor LAN (Fase 5.5)');
  console.log('==================================================');
  console.log(`Servidor escutando em: http://0.0.0.0:${PORT}`);

  if (network.interfaces.length > 0) {
    console.log('\nIPs locais detectados na rede:');
    network.interfaces.forEach((iface, idx) => {
      const tag = idx === 0 ? ' [RECOMENDADO]' : '';
      const virt = iface.isVirtual ? ' (Virtual)' : '';
      console.log(`  • ${iface.address} — ${iface.name}${virt}${tag}`);
      console.log(`    Frontend LAN: http://${iface.address}:${CLIENT_PORT}`);
    });
  } else {
    console.log('\n⚠ Nenhum IP IPv4 externo detectado. Usando localhost.');
  }
  console.log('==================================================\n');
});
