import {
  Car,
  Check,
  CheckCircle2,
  Flame,
  Gauge,
  LogIn,
  Sparkles,
  Zap,
} from 'lucide-react';
import { ANIMALS, KARTS } from '../data/gameConfig';

const STAT_META = [
  { key: 'speed', label: 'Velocidade', icon: Gauge, barClass: 'from-amber-400 to-orange-500' },
  { key: 'accel', label: 'Aceleração', icon: Zap, barClass: 'from-emerald-400 to-teal-500' },
  { key: 'turn', label: 'Curva', icon: Flame, barClass: 'from-cyan-400 to-sky-500' },
];

function StatBar({ label, value, icon: Icon, barClass }) {
  const pct = Math.max(10, Math.min(100, value * 10));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-stone-300">
          <Icon className="h-3.5 w-3.5 text-amber-400" />
          {label}
        </span>
        <span className="font-mono font-bold text-amber-300">{value}/10</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-900/90 ring-1 ring-white/10">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${barClass} transition-all duration-500 ease-out`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function PilotCustomizer({
  isInLobby,
  isConnected,
  isRoomFull,
  isJoining,
  pilotName,
  activeAnimal,
  activeKart,
  onNameChange,
  onSelectAnimal,
  onSelectKart,
  onJoinLobby,
}) {
  return (
    <section className="rounded-3xl border border-emerald-500/20 bg-stone-950/75 p-5 shadow-xl backdrop-blur-sm sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black text-white sm:text-xl">
            <Sparkles className="h-5 w-5 text-amber-400" />
            {isInLobby ? 'Seu Piloto no Grid' : 'Monte seu Piloto'}
          </h2>
          <p className="text-xs text-stone-400">
            {isInLobby
              ? 'Você pode trocar nome, animal ou kart em tempo real antes da largada.'
              : 'Escolha seu nome, animal da floresta e kart para entrar na sala LAN.'}
          </p>
        </div>
        {isInLobby && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            No Lobby
          </span>
        )}
      </div>

      <form onSubmit={onJoinLobby} className="space-y-6">
        {/* Nome do Piloto */}
        <div>
          <label
            htmlFor="pilot-name"
            className="mb-2 block text-xs font-bold tracking-wider text-stone-300 uppercase"
          >
            Nome do Piloto
          </label>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              id="pilot-name"
              type="text"
              maxLength={18}
              value={pilotName}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Ex: Rei da Selva, NitroMax..."
              className="w-full rounded-2xl border border-emerald-500/25 bg-stone-900/90 px-4 py-3 text-sm font-semibold text-white placeholder-stone-500 outline-none transition focus:border-amber-400 focus:ring-2 focus:ring-amber-400/25"
            />
            {!isInLobby && (
              <button
                type="submit"
                disabled={!isConnected || isRoomFull || isJoining}
                className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-500 px-6 py-3 text-sm font-black tracking-wide text-stone-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <LogIn className="h-4 w-4" strokeWidth={2.5} />
                {isRoomFull ? 'Sala Lotada' : isJoining ? 'Entrando...' : 'ENTRAR NO LOBBY'}
              </button>
            )}
          </div>
        </div>

        {/* Seleção de Animal + Atributos Animados */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wider text-stone-300 uppercase">
              Escolha seu Animal (8 corredores)
            </span>
            <span className="text-xs font-semibold text-amber-300">
              {activeAnimal.emoji} {activeAnimal.name} • {activeAnimal.role}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {ANIMALS.map((animal) => {
              const isSelected = activeAnimal.id === animal.id;
              return (
                <button
                  key={animal.id}
                  type="button"
                  onClick={() => onSelectAnimal(animal.id)}
                  className={`group relative flex cursor-pointer flex-col items-center rounded-2xl border p-3 text-center transition-all active:scale-[0.97] ${
                    isSelected
                      ? 'border-amber-400 bg-gradient-to-b from-amber-500/20 to-stone-900/95 shadow-lg shadow-amber-500/15 ring-1 ring-amber-400/40'
                      : 'border-white/10 bg-stone-900/60 hover:border-emerald-400/40 hover:bg-stone-900'
                  }`}
                >
                  {isSelected && (
                    <span className="absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-stone-950">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  )}
                  <div
                    className="mb-1.5 flex h-12 w-12 items-center justify-center rounded-2xl text-3xl transition-transform group-hover:scale-110"
                    style={{ backgroundColor: `${animal.color}24` }}
                  >
                    {animal.emoji}
                  </div>
                  <span className="text-xs font-extrabold text-white">{animal.name}</span>
                  <span
                    className="mt-1 h-1 w-8 rounded-full"
                    style={{ backgroundColor: animal.color }}
                  />
                </button>
              );
            })}
          </div>

          {/* Painel de Barras Animadas de Atributos */}
          <div className="rounded-2xl border border-white/10 bg-stone-900/75 p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-2xl"
                  style={{ backgroundColor: `${activeAnimal.color}28` }}
                >
                  {activeAnimal.emoji}
                </span>
                <div>
                  <p className="text-sm font-black text-white">{activeAnimal.name}</p>
                  <p className="text-[11px] font-medium text-stone-400">
                    Estilo: {activeAnimal.role}
                  </p>
                </div>
              </div>
              <span
                className="rounded-full px-2.5 py-0.5 text-[11px] font-bold text-stone-950"
                style={{ backgroundColor: activeAnimal.color }}
              >
                Atributos Base
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {STAT_META.map((stat) => (
                <StatBar
                  key={stat.key}
                  label={stat.label}
                  value={activeAnimal.stats[stat.key]}
                  icon={stat.icon}
                  barClass={stat.barClass}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Seleção de Kart */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-stone-300 uppercase">
              <Car className="h-4 w-4 text-emerald-400" />
              Escolha seu Kart (4 modelos)
            </span>
            <span className="text-xs font-semibold text-emerald-300">{activeKart.name}</span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {KARTS.map((kart) => {
              const isSelected = activeKart.id === kart.id;
              return (
                <button
                  key={kart.id}
                  type="button"
                  onClick={() => onSelectKart(kart.id)}
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 text-left transition-all active:scale-[0.98] ${
                    isSelected
                      ? 'border-emerald-400 bg-emerald-950/40 shadow-md shadow-emerald-500/10 ring-1 ring-emerald-400/35'
                      : 'border-white/10 bg-stone-900/60 hover:border-amber-400/35 hover:bg-stone-900'
                  }`}
                >
                  <div
                    className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15"
                    style={{ backgroundColor: `${kart.color}28` }}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full shadow"
                      style={{ backgroundColor: kart.color }}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-white">{kart.name}</span>
                      {isSelected && (
                        <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          Selecionado
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-stone-400">{kart.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </form>
    </section>
  );
}
