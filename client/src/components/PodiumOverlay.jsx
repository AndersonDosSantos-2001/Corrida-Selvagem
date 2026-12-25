import { ArrowLeft, Clock, RotateCcw, Trophy } from 'lucide-react';
import { getAnimalById, getKartById } from '../data/gameConfig';

function formatRaceTime(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '--:--.--';
  const totalCentis = Math.floor(ms / 10);
  const centis = totalCentis % 100;
  const totalSeconds = Math.floor(totalCentis / 100);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

const PODIUM_STYLES = [
  {
    medal: '🥇',
    label: '1º LUGAR',
    border: 'border-amber-400 bg-amber-950/75',
    badge: 'bg-amber-400 text-stone-950',
  },
  {
    medal: '🥈',
    label: '2º LUGAR',
    border: 'border-slate-300/60 bg-slate-900/90',
    badge: 'bg-slate-200 text-slate-950',
  },
  {
    medal: '🥉',
    label: '3º LUGAR',
    border: 'border-orange-500/60 bg-orange-950/65',
    badge: 'bg-orange-400 text-stone-950',
  },
];

export default function PodiumOverlay({
  activeTrack,
  standings,
  isFinal,
  finishCountdownSec,
  socketId,
  isHost,
  onRestartRace,
  onReturnToLobby,
}) {
  const topThree = standings.slice(0, 3);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/90 p-3 sm:p-6">
      <div className="w-full max-w-3xl rounded-3xl border border-amber-400/35 bg-[#071410] p-4 sm:p-6">
        {/* Cabeçalho do Pódio */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-black tracking-wide text-amber-300 sm:text-2xl">
                {isFinal ? 'RESULTADO FINAL' : 'LINHA DE CHEGADA!'}
              </h2>
              <p className="text-xs font-semibold text-stone-300">
                {activeTrack.emoji} {activeTrack.name} • {activeTrack.laps} voltas
              </p>
            </div>
          </div>

          {!isFinal && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-950/80 px-3 py-1 text-xs font-bold text-emerald-200">
              <Clock className="h-3.5 w-3.5 text-amber-300" />
              <span>
                {typeof finishCountdownSec === 'number'
                  ? `Encerrando em ${finishCountdownSec}s...`
                  : 'Aguardando demais pilotos...'}
              </span>
            </div>
          )}
        </div>

        {/* Cards do Top 3 */}
        {topThree.length > 0 && (
          <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {topThree.map((entry, idx) => {
              const style = PODIUM_STYLES[idx] || PODIUM_STYLES[2];
              const animal = getAnimalById(entry.animalId);
              const kart = getKartById(entry.kartId);
              const isMe = entry.id === socketId;

              return (
                <div
                  key={entry.id}
                  className={`rounded-2xl border p-3 ${style.border}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${style.badge}`}>
                      {style.medal} {style.label}
                    </span>
                    {isMe && (
                      <span className="rounded-full bg-emerald-400/25 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                        Você
                      </span>
                    )}
                  </div>

                  <div className="mt-2.5 flex items-center gap-2.5">
                    <div
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-2xl ring-1 ring-white/15"
                      style={{ backgroundColor: `${animal.color}28` }}
                    >
                      {animal.emoji}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-black text-white">{entry.name}</p>
                      <p className="truncate text-[11px] text-stone-300">{kart.name}</p>
                      <p className="mt-0.5 font-mono text-xs font-extrabold text-amber-300">
                        {entry.finishTime !== null
                          ? formatRaceTime(entry.finishTime)
                          : entry.dnf
                            ? 'DNF'
                            : 'Correndo...'}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Tabela Completa de Classificação */}
        <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
          {standings.map((entry) => {
            const animal = getAnimalById(entry.animalId);
            const kart = getKartById(entry.kartId);
            const isMe = entry.id === socketId;

            return (
              <div
                key={entry.id}
                className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 ${
                  isMe
                    ? 'border-emerald-400/55 bg-emerald-950/60'
                    : 'border-white/10 bg-slate-900/80'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-7 w-8 shrink-0 items-center justify-center rounded-lg bg-black/50 font-mono text-xs font-black text-amber-300">
                    {entry.rank}º
                  </span>
                  <span className="text-xl">{animal.emoji}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-extrabold text-white">
                        {entry.name}
                      </span>
                      {isMe && (
                        <span className="rounded-full bg-emerald-400/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          (Você)
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-stone-400">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: kart.color }}
                      />
                      <span className="truncate">{kart.name}</span>
                    </div>
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  {entry.finishTime !== null ? (
                    <span className="font-mono text-xs font-black text-emerald-300 sm:text-sm">
                      {formatRaceTime(entry.finishTime)}
                    </span>
                  ) : entry.dnf ? (
                    <span className="rounded-full border border-red-400/40 bg-red-950/70 px-2.5 py-0.5 font-mono text-[11px] font-bold text-red-300">
                      DNF
                    </span>
                  ) : (
                    <span className="rounded-full border border-amber-400/35 bg-amber-950/60 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                      Volta {entry.lap}/{activeTrack.laps} • Correndo...
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Ações Pós-Corrida */}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5 border-t border-white/10 pt-4">
          {isHost ? (
            <>
              <button
                type="button"
                onClick={onReturnToLobby}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/20 bg-slate-900 px-4 py-2.5 text-xs font-extrabold text-stone-200 transition hover:border-amber-400/50 active:scale-95 sm:text-sm"
              >
                <ArrowLeft className="h-4 w-4" />
                Voltar ao Lobby
              </button>
              <button
                type="button"
                onClick={onRestartRace}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 px-5 py-2.5 text-xs font-black text-stone-950 transition hover:brightness-110 active:scale-95 sm:text-sm"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={2.5} />
                Correr Novamente
              </button>
            </>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-slate-900/90 px-4 py-2.5 text-xs font-bold text-stone-300">
              <Clock className="h-4 w-4 text-amber-400" />
              <span>Aguardando o Host reiniciar ou voltar ao Lobby...</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
