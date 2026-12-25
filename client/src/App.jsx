import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { MAX_PLAYERS, TRACKS, getTrackById } from './data/gameConfig';
import { socket, syncServerClock } from './services/socket';
import Header from './components/Header';
import ConnectionAlerts from './components/ConnectionAlerts';
import LobbyScreen from './components/LobbyScreen';

const RaceScreen = lazy(() => import('./components/RaceScreen'));

const INITIAL_LOBBY = {
  status: 'lobby',
  selectedTrack: TRACKS[0].id,
  maxPlayers: MAX_PLAYERS,
  hostId: null,
  players: [],
  activeRace: null,
};

const INITIAL_NETWORK = {
  ips: [],
  interfaces: [],
  primaryIp: '',
  serverPort: 3001,
  clientPort: 5173,
};

export default function App() {
  const [isConnected, setIsConnected] = useState(socket.connected);
  const [socketId, setSocketId] = useState(socket.id || '');
  const [networkInfo, setNetworkInfo] = useState(INITIAL_NETWORK);
  const [lobbyState, setLobbyState] = useState(INITIAL_LOBBY);
  const [raceSession, setRaceSession] = useState(null);
  const [raceResults, setRaceResults] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    const handleConnect = () => {
      setIsConnected(true);
      setSocketId(socket.id || '');
      setErrorMessage('');
      syncServerClock();
    };

    const handleDisconnect = () => setIsConnected(false);
    const handleNetworkInfo = (info) => info && setNetworkInfo(info);

    const handleLobbyState = (state) => {
      if (!state) return;
      setLobbyState(state);
      if (state.status !== 'racing') {
        setRaceSession(null);
        setRaceResults(null);
      } else if (state.activeRace) {
        setRaceSession((prev) => {
          if (!prev || prev.raceId !== state.activeRace.raceId) {
            return state.activeRace;
          }
          // Atualiza startTime/phase se o servidor já saiu de 'loading'
          if (prev.phase === 'loading' && state.activeRace.phase !== 'loading') {
            return {
              ...prev,
              phase: state.activeRace.phase,
              startTime: state.activeRace.startTime,
              serverNow: state.activeRace.serverNow,
            };
          }
          return prev;
        });
      }
    };

    const handleRaceStarted = (payload) => {
      if (!payload) return;
      syncServerClock();
      setRaceSession(payload);
      setRaceResults(null);
    };

    const handleRaceCountdownStart = (payload) => {
      if (!payload) return;
      setRaceSession((prev) => {
        if (!prev || (payload.raceId != null && prev.raceId !== payload.raceId)) {
          return prev;
        }
        return {
          ...prev,
          phase: 'countdown',
          startTime: payload.startTime,
          serverNow: payload.serverNow,
        };
      });
    };

    const handleRaceFinished = (payload) => {
      if (!payload) return;
      setRaceResults(payload);
    };

    const handleLobbyError = (err) =>
      setErrorMessage(err?.message || 'Ocorreu um erro na sala.');

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleDisconnect);
    socket.on('network_info', handleNetworkInfo);
    socket.on('lobby_state', handleLobbyState);
    socket.on('race_started', handleRaceStarted);
    socket.on('race_countdown_start', handleRaceCountdownStart);
    socket.on('race_finished', handleRaceFinished);
    socket.on('lobby_error', handleLobbyError);

    if (socket.connected) {
      handleConnect();
    }

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleDisconnect);
      socket.off('network_info', handleNetworkInfo);
      socket.off('lobby_state', handleLobbyState);
      socket.off('race_started', handleRaceStarted);
      socket.off('race_countdown_start', handleRaceCountdownStart);
      socket.off('race_finished', handleRaceFinished);
      socket.off('lobby_error', handleLobbyError);
    };
  }, []);

  const me = useMemo(
    () => lobbyState.players.find((player) => player.id === socketId) ?? null,
    [lobbyState.players, socketId]
  );

  const isInLobby = Boolean(me);
  const isHost = Boolean(me?.isHost || (socketId && lobbyState.hostId === socketId));
  const isRoomFull = lobbyState.players.length >= lobbyState.maxPlayers;
  const activeRaceSession = raceSession || lobbyState.activeRace;
  const activeTrack = getTrackById(
    activeRaceSession?.trackId || lobbyState.selectedTrack
  );

  const handleReturnToLobby = () => {
    if (isHost) {
      socket.emit('return_to_lobby');
    }
  };

  const handleRestartRace = () => {
    if (isHost) {
      socket.emit('restart_race');
    }
  };

  if (lobbyState.status === 'racing') {
    return (
      <Suspense
        fallback={
          <div className="jungle-bg flex h-[100dvh] w-[100vw] items-center justify-center text-sm font-bold text-amber-300">
            Carregando pista 3D...
          </div>
        }
      >
        <RaceScreen
          key={activeRaceSession?.raceId || 'race'}
          activeTrack={activeTrack}
          me={me}
          socketId={socketId}
          raceSession={activeRaceSession}
          raceResults={raceResults}
          isInLobby={isInLobby}
          isHost={isHost}
          onRestartRace={handleRestartRace}
          onReturnToLobby={handleReturnToLobby}
        />
      </Suspense>
    );
  }

  return (
    <div className="jungle-bg min-h-screen text-stone-100">
      <Header
        isConnected={isConnected}
        playersCount={lobbyState.players.length}
        maxPlayers={lobbyState.maxPlayers}
        isRoomFull={isRoomFull}
      />

      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-7">
        <ConnectionAlerts
          isConnected={isConnected}
          errorMessage={errorMessage}
          onDismissError={() => setErrorMessage('')}
        />

        <LobbyScreen
          isConnected={isConnected}
          socketId={socketId}
          lobbyState={lobbyState}
          networkInfo={networkInfo}
          me={me}
          isInLobby={isInLobby}
          isHost={isHost}
          isRoomFull={isRoomFull}
          activeTrack={activeTrack}
          onError={setErrorMessage}
        />
      </main>
    </div>
  );
}
