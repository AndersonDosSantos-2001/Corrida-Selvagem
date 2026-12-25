import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ANIMALS,
  KARTS,
  getAnimalById,
  getKartById,
} from '../data/gameConfig';
import { socket } from '../services/socket';
import PilotCustomizer from './PilotCustomizer';
import TrackSelector from './TrackSelector';
import PlayerGrid from './PlayerGrid';
import QrCodeCard from './QrCodeCard';

function loadSavedPilotName() {
  try {
    return window.localStorage.getItem('cs_pilot_name') || '';
  } catch {
    return '';
  }
}

export default function LobbyScreen({
  isConnected,
  socketId,
  lobbyState,
  networkInfo,
  me,
  isInLobby,
  isHost,
  isRoomFull,
  activeTrack,
  onError,
}) {
  const [pilotName, setPilotName] = useState(() => me?.name || loadSavedPilotName());
  const [selectedAnimalId, setSelectedAnimalId] = useState(
    () => me?.animalId || ANIMALS[0].id
  );
  const [selectedKartId, setSelectedKartId] = useState(
    () => me?.kartId || KARTS[0].id
  );
  const [isJoining, setIsJoining] = useState(false);
  const nameSyncTimeoutRef = useRef(null);

  useEffect(() => {
    return () => {
      if (nameSyncTimeoutRef.current) {
        clearTimeout(nameSyncTimeoutRef.current);
      }
    };
  }, []);

  const activeAnimal = getAnimalById(me ? me.animalId : selectedAnimalId);
  const activeKart = getKartById(me ? me.kartId : selectedKartId);

  const readyCount = useMemo(
    () => lobbyState.players.filter((player) => player.ready).length,
    [lobbyState.players]
  );
  const allReady =
    lobbyState.players.length > 0 && readyCount === lobbyState.players.length;

  const handleNameChange = (value) => {
    setPilotName(value);
    try {
      window.localStorage.setItem('cs_pilot_name', value);
    } catch {
      // Ignora indisponibilidade de storage
    }

    if (isInLobby && lobbyState.status === 'lobby') {
      if (nameSyncTimeoutRef.current) clearTimeout(nameSyncTimeoutRef.current);
      nameSyncTimeoutRef.current = setTimeout(() => {
        const trimmed = value.trim();
        if (trimmed) {
          socket.emit('update_player', { name: trimmed });
        }
      }, 260);
    }
  };

  const handleSelectAnimal = (animalId) => {
    setSelectedAnimalId(animalId);
    if (isInLobby && lobbyState.status === 'lobby') {
      socket.emit('update_player', { animalId });
    }
  };

  const handleSelectKart = (kartId) => {
    setSelectedKartId(kartId);
    if (isInLobby && lobbyState.status === 'lobby') {
      socket.emit('update_player', { kartId });
    }
  };

  const handleJoinLobby = (event) => {
    event.preventDefault();
    if (!isConnected || isJoining) return;

    const trimmedName = pilotName.trim();
    if (!trimmedName) {
      onError('Digite o nome do seu piloto antes de entrar no grid!');
      return;
    }

    onError('');
    setIsJoining(true);

    socket.emit(
      'join_lobby',
      {
        name: trimmedName,
        animalId: selectedAnimalId,
        kartId: selectedKartId,
      },
      (response) => {
        setIsJoining(false);
        if (response && !response.ok) {
          onError(response.error || 'Não foi possível entrar no lobby.');
        }
      }
    );
  };

  const handleToggleReady = () => {
    if (me && lobbyState.status === 'lobby') {
      socket.emit('update_player', { ready: !me.ready });
    }
  };

  const handleSelectTrack = (trackId) => {
    if (isHost && lobbyState.status === 'lobby') {
      socket.emit('select_track', { trackId });
    }
  };

  const handleStartRace = () => {
    if (!isHost || lobbyState.status !== 'lobby') return;
    onError('');
    socket.emit('start_race', (response) => {
      if (response && !response.ok) {
        onError(response.error || 'Não foi possível iniciar a corrida.');
      }
    });
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Coluna Esquerda: Cadastro/Customização do Piloto + Seleção de Pista */}
      <div className="space-y-6 lg:col-span-7">
        <PilotCustomizer
          isInLobby={isInLobby}
          isConnected={isConnected}
          isRoomFull={isRoomFull}
          isJoining={isJoining}
          pilotName={pilotName}
          activeAnimal={activeAnimal}
          activeKart={activeKart}
          onNameChange={handleNameChange}
          onSelectAnimal={handleSelectAnimal}
          onSelectKart={handleSelectKart}
          onJoinLobby={handleJoinLobby}
        />

        <TrackSelector
          selectedTrackId={lobbyState.selectedTrack}
          isHost={isHost}
          onSelectTrack={handleSelectTrack}
        />
      </div>

      {/* Coluna Direita: Grid de Largada ao Vivo + Botões + QR Code LAN */}
      <div className="space-y-6 lg:col-span-5">
        <PlayerGrid
          players={lobbyState.players}
          maxPlayers={lobbyState.maxPlayers}
          socketId={socketId}
          me={me}
          isInLobby={isInLobby}
          isHost={isHost}
          readyCount={readyCount}
          allReady={allReady}
          activeTrack={activeTrack}
          onToggleReady={handleToggleReady}
          onStartRace={handleStartRace}
        />

        <QrCodeCard networkInfo={networkInfo} onCopyError={onError} />
      </div>
    </div>
  );
}
