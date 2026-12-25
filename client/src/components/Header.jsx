import { useState } from 'react';
import { Flag, Settings, Users, Wifi, WifiOff } from 'lucide-react';
import { SERVER_URL } from '../services/socket';
import {
  QUALITY_MODE_OPTIONS,
  getSavedDisableBlur,
  getSavedQualityMode,
  setSavedDisableBlur,
  setSavedQualityMode,
} from '../game/QualityManager';
import SettingsModal from './SettingsModal';

export default function Header({
  isConnected,
  playersCount,
  maxPlayers,
  isRoomFull,
}) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [qualityMode, setQualityMode] = useState(getSavedQualityMode);
  const [disableBlur, setDisableBlur] = useState(getSavedDisableBlur);

  const activeQualityLabel =
    QUALITY_MODE_OPTIONS.find((opt) => opt.id === qualityMode)?.label || 'Auto';

  const handleChangeQualityMode = (nextMode) => {
    const saved = setSavedQualityMode(nextMode);
    setQualityMode(saved);
  };

  const handleToggleDisableBlur = (nextEnabled) => {
    const saved = setSavedDisableBlur(nextEnabled);
    setDisableBlur(saved);
  };

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-emerald-500/20 bg-[#050d0a]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 via-orange-500 to-emerald-600 shadow-lg shadow-amber-500/20 ring-1 ring-amber-300/40">
              <Flag className="h-6 w-6 text-stone-950" strokeWidth={2.5} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="bg-gradient-to-r from-amber-300 via-yellow-200 to-emerald-300 bg-clip-text text-xl font-black tracking-tight text-transparent sm:text-2xl">
                  CORRIDA SELVAGEM
                </h1>
                <span className="hidden rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold tracking-wider text-amber-300 uppercase sm:inline-block">
                  Fase 5.5 • LAN
                </span>
              </div>
              <p className="text-xs text-stone-400">
                Arcade 3D Multiplayer em Rede Local • Até {maxPlayers} Jogadores
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Botão de Configurações / Qualidade Gráfica & Nitidez */}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title="Configurações de Qualidade Gráfica e Nitidez"
              className="flex cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-stone-900/90 px-3 py-1.5 text-xs font-bold text-stone-200 transition hover:border-amber-400/50 hover:text-amber-200 active:scale-95"
            >
              <Settings className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden sm:inline">Gráficos:</span>
              <span className="text-emerald-300">{activeQualityLabel}</span>
            </button>

            {/* Indicador de Status do Servidor Local */}
            <div
              title={SERVER_URL}
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                isConnected
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-red-500/40 bg-red-500/10 text-red-300'
              }`}
            >
              <span className="relative flex h-2.5 w-2.5">
                {isConnected && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                )}
                <span
                  className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                    isConnected ? 'bg-emerald-400' : 'bg-red-500'
                  }`}
                />
              </span>
              {isConnected ? (
                <>
                  <Wifi className="h-3.5 w-3.5" />
                  <span>Online</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5" />
                  <span>Offline</span>
                </>
              )}
            </div>

            {/* Contador de Jogadores */}
            <div
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold ${
                isRoomFull
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                  : 'border-emerald-500/30 bg-stone-900/90 text-stone-200'
              }`}
            >
              <Users className="h-3.5 w-3.5 text-amber-400" />
              <span className="font-mono">
                {playersCount}/{maxPlayers}
              </span>
            </div>
          </div>
        </div>
      </header>

      <SettingsModal
        isOpen={settingsOpen}
        qualityMode={qualityMode}
        disableBlur={disableBlur}
        onChangeQualityMode={handleChangeQualityMode}
        onToggleDisableBlur={handleToggleDisableBlur}
        onClose={() => setSettingsOpen(false)}
      />
    </>
  );
}
