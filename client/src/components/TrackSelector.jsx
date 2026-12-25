import { Check, MapPin } from 'lucide-react';
import { TRACKS } from '../data/gameConfig';

export default function TrackSelector({ selectedTrackId, isHost, onSelectTrack }) {
  return (
    <section className="rounded-3xl border border-emerald-500/20 bg-stone-950/75 p-5 shadow-xl backdrop-blur-sm sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black text-white">
            <MapPin className="h-5 w-5 text-amber-400" />
            Circuito da Corrida
          </h2>
          <p className="text-xs text-stone-400">
            {isHost
              ? 'Você é o Host — clique em uma pista para selecionar para todos.'
              : 'Acompanhe em tempo real a pista escolhida pelo Host.'}
          </p>
        </div>
        <span
          className={`rounded-full border px-3 py-1 text-xs font-bold ${
            isHost
              ? 'border-amber-400/40 bg-amber-400/15 text-amber-300'
              : 'border-white/10 bg-stone-900 text-stone-400'
          }`}
        >
          {isHost ? 'Controle do Host' : 'Somente leitura'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {TRACKS.map((track) => {
          const isSelected = selectedTrackId === track.id;
          return (
            <button
              key={track.id}
              type="button"
              disabled={!isHost}
              onClick={() => onSelectTrack(track.id)}
              className={`relative flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
                isSelected
                  ? `bg-gradient-to-br ${track.gradient} border-amber-400 shadow-lg shadow-amber-500/15 ring-1 ring-amber-400/40`
                  : 'border-white/10 bg-stone-900/60'
              } ${
                isHost
                  ? 'cursor-pointer hover:-translate-y-0.5 hover:border-emerald-400/50'
                  : isSelected
                    ? 'cursor-default'
                    : 'cursor-default opacity-65'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-3xl">{track.emoji}</span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${track.badgeClass}`}
                  >
                    {track.difficulty}
                  </span>
                </div>
                <h3 className="mt-3 text-sm font-black text-white">{track.name}</h3>
                <p className="mt-1 text-xs leading-relaxed text-stone-300/90">{track.desc}</p>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5 text-[11px]">
                <span className="font-semibold text-stone-400">{track.laps} voltas</span>
                {isSelected && (
                  <span className="inline-flex items-center gap-1 font-bold text-amber-300">
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    Escolhida
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
