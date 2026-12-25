import { io } from 'socket.io-client';

const SERVER_PORT = 3001;

export function getServerUrl() {
  if (typeof window === 'undefined') {
    return `http://127.0.0.1:${SERVER_PORT}`;
  }
  const hostname = window.location.hostname || '127.0.0.1';
  return `http://${hostname}:${SERVER_PORT}`;
}

export const SERVER_URL = getServerUrl();

export const socket = io(SERVER_URL, {
  autoConnect: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 4000,
  transports: ['websocket', 'polling'],
});

// Sincronia de relógio com compensação de latência (RTT / 2)
let syncedClockOffsetMs = 0;
let lastRttMs = 0;
let clockSynced = false;

export function getSyncedClockOffset() {
  return syncedClockOffsetMs;
}

export function hasSyncedClock() {
  return clockSynced;
}

export function getLastRttMs() {
  return lastRttMs;
}

export function measureClockOffset() {
  return new Promise((resolve) => {
    if (!socket.connected) {
      resolve(syncedClockOffsetMs);
      return;
    }

    const clientSentAt = Date.now();
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(syncedClockOffsetMs);
      }
    }, 1500);

    socket.emit('time_sync', clientSentAt, (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);

      if (res && typeof res.serverNow === 'number') {
        const now = Date.now();
        const rtt = Math.max(0, now - clientSentAt);
        lastRttMs = rtt;
        syncedClockOffsetMs = res.serverNow - (clientSentAt + rtt / 2);
        clockSynced = true;
      }
      resolve(syncedClockOffsetMs);
    });
  });
}

export {
  getSyncedClockOffset as getServerClockOffset,
  hasSyncedClock as hasServerClockSync,
  measureClockOffset as syncServerClock,
};

socket.on('connect', () => {
  measureClockOffset();
});
