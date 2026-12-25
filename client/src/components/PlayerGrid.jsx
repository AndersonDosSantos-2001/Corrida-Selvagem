import { CheckCircle2, Clock, Crown, Flag, Play } from 'lucide-react';
import { getAnimalById, getKartById } from '../data/gameConfig';

export default function PlayerGrid({
  players,
  maxPlayers,
  socketId,
  me,
  isInLobby,
  isHost,
  readyCount,
  allReady,
  activeTrack,
  onToggleReady,
  onStartRace,
}) {
  return (
    <section className="rounded-3xl border border-emerald-500/20 bg-stone-950/75 p-5 shadow-xl backdrop-blur-sm sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black text-white">
            <Flag className="h-5 w-5 text-emerald-400" />
            Grid de Largada
          </h2>
          <p className="text-xs text-stone-400">
            {players.length === 0
              ? 'Nenhum piloto no grid ainda — seja o primeiro (Host)!'
              : `${readyCount} de ${players.length} pronto(s)`}
          </p>
        </div>
        <span className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-xs font-extrabold text-emerald-300">
          {players.length}/{maxPlayers}
        </span>
      </div>

      {/* Lista de Pilotos + Vagas Abertas */}
      <div className="space-y-2">
        {Array.from({ length: maxPlayers }).map((_, index) => {
          const player = players[index];

          if (!player) {
            return (
              <div
                key={`empty-slot-${index}`}
                className="flex items-center justify-between rounded-xl border border-dashed border-white/10 bg-stone-900/30 px-3 py-2 text-xs text-stone-500"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex h-6 w-7 items-center justify-center rounded-md bg-stone-900 font-mono text-[11px] font-bold text-stone-600">
                    P{index + 1}
                  </span>
                  <span>Vaga disponível</span>
                </div>
                <span className="text-[10px] tracking-wider text-stone-600 uppercase">LAN</span>
              </div>
            );
          }

          const animal = getAnimalById(player.animalId);
          const kart = getKartById(player.kartId);
          const isMe = player.id === socketId;

          return (
            <div
              key={player.id}
              className={`flex items-center justify-between gap-2.5 rounded-2xl border px-3 py-2.5 transition-all ${
                isMe
                  ? 'border-emerald-400/50 bg-emerald-950/35 ring-1 ring-emerald-400/20'
                  : 'border-white/10 bg-stone-900/80'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-7 w-8 shrink-0 items-center justify-center rounded-lg bg-black/50 font-mono text-xs font-black text-amber-300">
                  {index + 1}º
                </span>
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-2xl ring-1 ring-white/10"
                  style={{ backgroundColor: `${animal.color}28` }}
                >
                  {animal.emoji}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-extrabold text-white">
                      {player.name}
                    </span>
                    {player.isHost && (
                      <span
                        title="Host da Sala"
                        className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300"
                      >
                        <Crown className="h-3 w-3" />
                        Host
                      </span>
                    )}
                    {isMe && (
                      <span className="rounded-full bg-emerald-400/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        (Você)
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-stone-400">
                    <span className="truncate">{animal.name}</span>
                    <span>•</span>
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: kart.color }}
                    />
                    <span className="truncate">{kart.name}</span>
                  </div>
                </div>
              </div>

              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                  player.ready
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-white/10 bg-stone-800/80 text-stone-400'
                }`}
              >
                {player.ready ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Pronto
                  </>
                ) : (
                  <>
                    <Clock className="h-3.5 w-3.5" />
                    Aguardando
                  </>
                )}
              </span>
            </div>
          );
        })}
      </div>

      {/* Botões de Ação do Lobby */}
      {isInLobby && (
        <div className="mt-5 space-y-2.5 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={onToggleReady}
            className={`flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border px-4 py-3.5 text-sm font-black tracking-wide transition active:scale-[0.98] ${
              me.ready
                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                : 'border-emerald-400 bg-gradient-to-r from-emerald-400 to-teal-400 text-stone-950 shadow-lg shadow-emerald-500/20 hover:brightness-110'
            }`}
          >
            <CheckCircle2 className="h-5 w-5" strokeWidth={2.5} />
            {me.ready ? 'Pronto! (Cancelar)' : 'Estou Pronto!'}
          </button>

          {isHost ? (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={onStartRace}
                disabled={players.length === 0}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 via-orange-500 to-amber-500 px-5 py-4 text-base font-black tracking-wider text-stone-950 shadow-lg shadow-amber-500/25 transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Play className="h-5 w-5 fill-stone-950" />
                INICIAR CORRIDA
              </button>
              <p className="text-center text-[11px] text-stone-400">
                {allReady
                  ? 'Todos os pilotos estão prontos para a largada!'
                  : `Pista selecionada: ${activeTrack.name} • Você pode iniciar agora ou aguardar todos ficarem prontos.`}
              </p>
            </div>
          ) : (
            <p className="rounded-xl border border-white/10 bg-stone-900/60 px-3 py-2.5 text-center text-xs text-stone-400">
              Aguardando o Host iniciar a corrida em{' '}
              <strong className="text-amber-300">{activeTrack.name}</strong>...
            </p>
          )}
        </div>
      )}
    </section>
  );
}
