import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  Flame,
  Gamepad2,
  Gauge,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCw,
  Smartphone,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import { ANIMALS, KARTS, getAnimalById, getKartById } from '../data/gameConfig';
import { RaceEngine } from '../game/RaceEngine';
import { detectTouchDevice } from '../game/InputManager';
import { getItemMeta } from '../game/itemConfig';
import {
  getServerClockOffset,
  hasServerClockSync,
  socket,
  syncServerClock,
} from '../services/socket';
import PodiumOverlay from './PodiumOverlay';

const SPEED_CARD_BY_LEVEL = [
  'relative min-w-[144px] rounded-2xl border px-3.5 py-2 transition-colors duration-150 border-emerald-400/35 bg-slate-950/85 sm:min-w-[152px] sm:px-4 sm:py-2.5',
  'relative min-w-[144px] rounded-2xl border px-3.5 py-2 transition-colors duration-150 border-orange-400 bg-orange-950/90 ring-2 ring-orange-400/45 sm:min-w-[152px] sm:px-4 sm:py-2.5',
  'relative min-w-[144px] rounded-2xl border px-3.5 py-2 transition-colors duration-150 border-amber-300 bg-amber-950/92 ring-2 ring-amber-300/60 sm:min-w-[152px] sm:px-4 sm:py-2.5',
  'relative min-w-[144px] rounded-2xl border px-3.5 py-2 transition-colors duration-150 border-sky-300 bg-sky-950/95 ring-2 ring-sky-400/80 sm:min-w-[152px] sm:px-4 sm:py-2.5',
];

const SPEED_BAR_BY_LEVEL = [
  'h-full w-full origin-left rounded-full bg-gradient-to-r from-emerald-400 via-teal-400 to-amber-400 will-change-transform',
  'h-full w-full origin-left rounded-full bg-gradient-to-r from-amber-300 via-orange-400 to-red-500 will-change-transform',
  'h-full w-full origin-left rounded-full bg-gradient-to-r from-yellow-200 via-amber-400 to-orange-500 will-change-transform',
  'h-full w-full origin-left rounded-full bg-gradient-to-r from-cyan-200 via-sky-400 to-blue-500 will-change-transform',
];

const SPEED_VALUE_BY_LEVEL = [
  'font-mono text-2xl leading-none font-black tracking-tight text-white sm:text-4xl',
  'font-mono text-2xl leading-none font-black tracking-tight text-orange-300 sm:text-4xl',
  'font-mono text-2xl leading-none font-black tracking-tight text-amber-200 sm:text-4xl',
  'font-mono text-2xl leading-none font-black tracking-tight text-sky-200 sm:text-4xl',
];

const SPEED_ICON_BY_LEVEL = [
  'self-center text-emerald-400',
  'self-center text-orange-400',
  'self-center text-amber-300',
  'self-center text-sky-300',
];

// Speed Fog radial nas bordas (centro 52% 100% limpo e nítido, sem blur!)
const SPEED_FOG_GRADIENTS = [
  'none',
  'radial-gradient(ellipse at center, transparent 52%, rgba(251, 191, 36, 0.22) 100%)',
  'radial-gradient(ellipse at center, transparent 52%, rgba(249, 115, 22, 0.30) 100%)',
  'radial-gradient(ellipse at center, transparent 50%, rgba(56, 189, 248, 0.36) 100%)',
];

const SPEED_LINE_STROKES = [
  'rgba(255,255,255,0)',
  'rgba(253, 224, 71, 0.38)',
  'rgba(251, 146, 60, 0.48)',
  'rgba(125, 211, 252, 0.58)',
];

// 18 linhas radiais leves apenas nas extremidades (fora do centro da pista)
const RADIAL_WIND_LINES = [
  [0, 30, 170, 105],
  [0, 145, 140, 185],
  [0, 295, 125, 298],
  [0, 450, 140, 415],
  [0, 570, 175, 495],
  [145, 0, 245, 110],
  [335, 0, 380, 95],
  [665, 0, 620, 95],
  [855, 0, 755, 110],
  [1000, 30, 830, 105],
  [1000, 145, 860, 185],
  [1000, 295, 875, 298],
  [1000, 450, 860, 415],
  [1000, 570, 825, 495],
  [165, 600, 260, 495],
  [355, 600, 395, 515],
  [645, 600, 605, 515],
  [835, 600, 740, 495],
];

const BOOST_BADGE_LABELS = ['', 'TURBO!', 'TURBO x2!', 'FOGO AZUL!'];
const BOOST_BADGE_CLASS = [
  'mb-1 items-center justify-center gap-1 text-[10px] font-black tracking-widest uppercase text-amber-300',
  'mb-1 items-center justify-center gap-1 text-[10px] font-black tracking-widest uppercase text-orange-300',
  'mb-1 items-center justify-center gap-1 text-[10px] font-black tracking-widest uppercase text-amber-200',
  'mb-1 items-center justify-center gap-1 text-[10px] font-black tracking-widest uppercase text-sky-200',
];

const DRIFT_BAR_BY_ZONE = [
  'h-full w-full origin-left rounded-full bg-yellow-300 will-change-transform',
  'h-full w-full origin-left rounded-full bg-gradient-to-r from-emerald-400 to-amber-400 will-change-transform',
  'h-full w-full origin-left rounded-full bg-gradient-to-r from-orange-400 via-red-500 to-yellow-200 will-change-transform',
];

const TURBO_BTN_BY_STATE = [
  'flex h-13 w-24 items-center justify-center gap-1 rounded-2xl border-2 text-[11px] font-black tracking-wider sm:h-14 sm:w-28 border-white/20 bg-slate-900/75 text-stone-400 opacity-55',
  'flex h-13 w-24 items-center justify-center gap-1 rounded-2xl border-2 text-[11px] font-black tracking-wider sm:h-14 sm:w-28 border-amber-400/70 bg-slate-900/90 text-amber-200 opacity-95',
  'flex h-13 w-24 items-center justify-center gap-1 rounded-2xl border-2 text-[11px] font-black tracking-wider sm:h-14 sm:w-28 border-emerald-300 bg-emerald-500/95 text-stone-950 opacity-100 ring-2 ring-emerald-300/60',
  'flex h-13 w-24 items-center justify-center gap-1 rounded-2xl border-2 text-[11px] font-black tracking-wider sm:h-14 sm:w-28 border-cyan-200 bg-gradient-to-b from-amber-300 via-orange-500 to-cyan-400 text-stone-950 opacity-100 ring-2 ring-cyan-200',
];

const ITEM_BTN_BY_STATE = [
  'flex h-13 w-24 items-center justify-center gap-1 rounded-2xl border-2 text-[11px] font-black tracking-wider sm:h-14 sm:w-28 border-white/20 bg-slate-900/70 text-stone-500 opacity-50',
  'flex h-13 w-24 items-center justify-center gap-1 rounded-2xl border-2 text-[11px] font-black tracking-wider sm:h-14 sm:w-28 border-emerald-300 bg-emerald-500/95 text-stone-950 opacity-100 ring-2 ring-emerald-300/60',
  'flex h-13 w-24 items-center justify-center gap-1 rounded-2xl border-2 text-[11px] font-black tracking-wider sm:h-14 sm:w-28 border-amber-200 bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 text-stone-950 opacity-100 ring-2 ring-amber-200',
];

const JUMP_BTN_NORMAL =
  'flex h-14 w-24 items-center justify-center rounded-2xl border-2 border-amber-300/80 bg-amber-500/90 text-xs font-black tracking-wider text-stone-950 sm:h-15 sm:w-28';
const JUMP_BTN_TNT_ALERT =
  'flex h-14 w-24 items-center justify-center rounded-2xl border-2 border-red-200 bg-red-500 text-xs font-black tracking-wider text-white ring-2 ring-amber-300 sm:h-15 sm:w-28';

const ITEM_SLOT_CLASSES = {
  empty:
    'relative flex h-14 min-w-[74px] cursor-pointer items-center gap-2 rounded-2xl border-2 border-white/20 bg-slate-950/88 px-3 transition active:scale-95',
  rolling:
    'relative flex h-14 min-w-[74px] cursor-pointer items-center gap-2 rounded-2xl border-2 border-amber-300 bg-amber-950/92 px-3 ring-2 ring-amber-400/60 transition active:scale-95',
  ready:
    'relative flex h-14 min-w-[74px] cursor-pointer items-center gap-2 rounded-2xl border-2 border-emerald-400 bg-emerald-950/92 px-3 ring-2 ring-emerald-400/45 transition active:scale-95',
  juiced:
    'relative flex h-14 min-w-[74px] cursor-pointer items-center gap-2 rounded-2xl border-2 border-amber-300 bg-amber-950/95 px-3 ring-2 ring-amber-300/80 transition active:scale-95',
};

const FRUIT_PILL_NORMAL =
  'flex h-14 flex-col items-center justify-center rounded-2xl border-2 border-emerald-400/40 bg-slate-950/88 px-3 text-stone-100';
const FRUIT_PILL_MAX =
  'flex h-14 flex-col items-center justify-center rounded-2xl border-2 border-amber-300 bg-amber-950/95 px-3 text-amber-200 ring-2 ring-amber-400/70';

const FEED_TONE_CLASSES = {
  info: 'rounded-full border border-white/20 bg-slate-950/92 px-3.5 py-1 text-xs font-extrabold text-stone-100',
  good: 'rounded-full border border-emerald-400/65 bg-emerald-950/95 px-3.5 py-1 text-xs font-extrabold text-emerald-200',
  warn: 'rounded-full border border-amber-400/70 bg-amber-950/95 px-3.5 py-1 text-xs font-extrabold text-amber-200',
  danger: 'rounded-full border border-red-400/75 bg-red-950/95 px-3.5 py-1 text-xs font-extrabold text-red-200',
};

const COUNTDOWN_STYLE = {
  3: 'text-red-400 border-red-400/50 bg-slate-950/90',
  2: 'text-amber-400 border-amber-400/50 bg-slate-950/90',
  1: 'text-yellow-300 border-yellow-300/55 bg-slate-950/90',
  GO: 'text-emerald-300 border-emerald-400/65 bg-emerald-950/95',
};

function formatDriftFeedback(type, chain, boostLevel) {
  if (type === 'early') {
    return {
      text: 'CEDO!',
      cls: 'rounded-full border border-stone-500/60 bg-slate-950/95 px-3.5 py-1 text-xs font-black tracking-wider text-stone-300 uppercase',
    };
  }
  if (type === 'overflow') {
    return {
      text: 'PASSOU!',
      cls: 'rounded-full border border-red-500/60 bg-red-950/95 px-3.5 py-1 text-xs font-black tracking-wider text-red-300 uppercase',
    };
  }
  if (boostLevel >= 3 || chain >= 3) {
    return {
      text: `FOGO AZUL x${Math.max(1, chain)}!`,
      cls: 'rounded-full border border-sky-300 bg-sky-950/95 px-4 py-1 text-sm font-black tracking-wider text-sky-200 uppercase ring-2 ring-sky-400/60',
    };
  }
  if (type === 'perfect') {
    return {
      text: chain >= 2 ? `PERFEITO x${chain}!` : 'PERFEITO!',
      cls: 'rounded-full border border-amber-300 bg-amber-950/95 px-4 py-1 text-sm font-black tracking-wider text-amber-200 uppercase',
    };
  }
  return {
    text: chain >= 2 ? `TURBO x${chain}!` : 'BOM!',
    cls: 'rounded-full border border-emerald-400 bg-emerald-950/95 px-3.5 py-1 text-xs font-black tracking-wider text-emerald-200 uppercase',
  };
}

function TouchControlButton({
  controlKey,
  onTouchChange,
  className,
  children,
  ariaLabel,
  onNodeReady = null,
}) {
  const internalRef = useRef(null);

  const assignRef = (node) => {
    internalRef.current = node;
    onNodeReady?.(node);
  };

  const setActiveVisual = (active) => {
    const el = internalRef.current;
    if (!el) return;
    if (active) {
      el.classList.add('scale-95', 'brightness-125');
    } else {
      el.classList.remove('scale-95', 'brightness-125');
    }
  };

  const handleDown = (event) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setActiveVisual(true);
    onTouchChange(controlKey, true);
  };

  const handleRelease = (event) => {
    event.preventDefault();
    setActiveVisual(false);
    onTouchChange(controlKey, false);
  };

  return (
    <button
      ref={assignRef}
      type="button"
      aria-label={ariaLabel}
      onPointerDown={handleDown}
      onPointerUp={handleRelease}
      onPointerCancel={handleRelease}
      onLostPointerCapture={handleRelease}
      onPointerLeave={(e) => {
        if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          handleRelease(e);
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`select-none touch-none transition-transform duration-75 will-change-transform ${className}`}
    >
      {children}
    </button>
  );
}

export default function RaceScreen({
  activeTrack,
  me,
  socketId,
  raceSession,
  raceResults,
  isInLobby,
  isHost,
  onRestartRace,
  onReturnToLobby,
}) {
  const containerRef = useRef(null);
  const engineRef = useRef(null);

  // Refs DOM do Speed Fog + Linhas de Vento nas bordas (zero setState, zero blur!)
  const speedFogOverlayRef = useRef(null);
  const speedFogGlowRef = useRef(null);
  const speedLinesSvgRef = useRef(null);

  // Refs DOM para atualização rápida sem re-renderizar o React durante a corrida
  const fpsRef = useRef(null);
  const diagRef = useRef(null);
  const rankRef = useRef(null);
  const topStandingsRef = useRef(null);
  const graceBannerRef = useRef(null);
  const graceTextRef = useRef(null);
  const speedCardRef = useRef(null);
  const boostBadgeRef = useRef(null);
  const boostBadgeTextRef = useRef(null);
  const speedIconRef = useRef(null);
  const speedValueRef = useRef(null);
  const speedBarRef = useRef(null);

  // Refs DOM do Medidor de Power Slide, Bolinhas x3, Feedback e Botões Touch reativos
  const driftMeterRef = useRef(null);
  const driftBarRef = useRef(null);
  const driftDot0Ref = useRef(null);
  const driftDot1Ref = useRef(null);
  const driftDot2Ref = useRef(null);
  const driftFeedbackRef = useRef(null);
  const turboTouchBtnRef = useRef(null);
  const itemTouchBtnRef = useRef(null);
  const itemTouchEmojiRef = useRef(null);
  const itemTouchLabelRef = useRef(null);
  const jumpTouchBtnRef = useRef(null);

  // Refs DOM da Fase 5: Slot de Item, Frutas (0/10), Banner TNT e Feed de Combate
  const itemSlotRef = useRef(null);
  const itemEmojiRef = useRef(null);
  const itemNameRef = useRef(null);
  const itemChargesRef = useRef(null);
  const itemJuicedBadgeRef = useRef(null);
  const fruitPillRef = useRef(null);
  const fruitCountRef = useRef(null);
  const fruitMaxTagRef = useRef(null);
  const tntBannerRef = useRef(null);
  const tntCountdownRef = useRef(null);
  const tntShake0Ref = useRef(null);
  const tntShake1Ref = useRef(null);
  const tntShake2Ref = useRef(null);
  const feedToastRef = useRef(null);

  const lastBoostLevelRef = useRef(-1);
  const lastSpeedFogLevelRef = useRef(-1);
  const lastFpsBandRef = useRef('');
  const lastDriftVisibleRef = useRef(false);
  const lastDriftZoneRef = useRef(-1);
  const lastDriftChainRef = useRef(-1);
  const lastTurboTouchStateRef = useRef(-1);
  const lastItemTouchStateRef = useRef(-1);
  const lastJumpTntAlertRef = useRef(false);
  const lastFeedbackSeqRef = useRef(0);
  const lastFeedSeqRef = useRef(0);
  const lastItemSigRef = useRef('');
  const lastFruitsRef = useRef(-1);
  const lastTntVisibleRef = useRef(false);
  const lastTntSecRef = useRef(-1);
  const lastTntShakesRef = useRef(-1);
  const localFinishedRef = useRef(false);
  const lastLiveStandingsSyncRef = useRef(0);

  const isTouchHardware = useMemo(() => detectTouchDevice(), []);
  const [autoAccelerate, setAutoAccelerate] = useState(isTouchHardware);
  const [showTouchControls, setShowTouchControls] = useState(isTouchHardware);
  const [showPcControlsHint, setShowPcControlsHint] = useState(!isTouchHardware);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPortrait, setIsPortrait] = useState(
    () => typeof window !== 'undefined' && window.innerHeight > window.innerWidth
  );

  // Estados React apenas para eventos raros (barreira de carregamento, largada, volta, fim e pódio)
  const [loadingBarrier, setLoadingBarrier] = useState(() => ({
    active: (raceSession?.phase || 'loading') === 'loading' && raceSession?.startTime == null,
    readyIds: Array.isArray(raceSession?.readyIds) ? raceSession.readyIds : [],
    totalExpected:
      raceSession?.totalExpected || Math.max(1, raceSession?.players?.length || 1),
  }));
  const [countdownStage, setCountdownStage] = useState(null);
  const [raceState, setRaceState] = useState({
    lap: 1,
    totalLaps: raceSession?.totalLaps || activeTrack.laps || 3,
    finished: false,
  });
  const [liveStandings, setLiveStandings] = useState([]);
  const [finishCountdownSec, setFinishCountdownSec] = useState(null);

  const autoAccelInitialRef = useRef(autoAccelerate);
  const initialSessionRef = useRef({
    phase: raceSession?.phase || 'loading',
    startTime: raceSession?.startTime ?? null,
    serverNow: raceSession?.serverNow ?? null,
  });

  const sessionRaceId = raceSession?.raceId ?? 0;
  const sessionPlayers = useMemo(
    () => raceSession?.players || [],
    [raceSession?.players]
  );

  const animalId = me?.animalId;
  const kartId = me?.kartId;
  const animal = useMemo(
    () => (animalId ? getAnimalById(animalId) : ANIMALS[0]),
    [animalId]
  );
  const kart = useMemo(
    () => (kartId ? getKartById(kartId) : KARTS[0]),
    [kartId]
  );
  const playerName = me?.name || 'Piloto Teste';

  // Dica discreta de controles no PC some automaticamente após 10.5 segundos
  useEffect(() => {
    if (isTouchHardware) return undefined;
    const timer = setTimeout(() => setShowPcControlsHint(false), 10500);
    return () => clearTimeout(timer);
  }, [isTouchHardware]);

  // Callback de telemetria rápida: atualiza DOM diretamente (zero setState)
  const handleFastTelemetry = useCallback((t) => {
    if (fpsRef.current) {
      fpsRef.current.textContent = `${t.fps} FPS`;
      const band = t.fps >= 50 ? 'good' : t.fps >= 35 ? 'mid' : 'low';
      if (lastFpsBandRef.current !== band) {
        lastFpsBandRef.current = band;
        fpsRef.current.className =
          band === 'good'
            ? 'font-mono font-bold text-emerald-300'
            : band === 'mid'
              ? 'font-mono font-bold text-amber-300'
              : 'font-mono font-bold text-red-400';
      }
    }

    if (diagRef.current) {
      const scaleStr = Number.isInteger(t.resolutionScale * 10)
        ? t.resolutionScale.toFixed(1)
        : t.resolutionScale.toFixed(2);
      diagRef.current.textContent = `${t.frameMs.toFixed(1)}ms • ${t.qualityTier} ${scaleStr}x • ${t.drawCalls} DC`;
    }

    if (rankRef.current) {
      rankRef.current.textContent = `${t.rank}º / ${t.totalRacers}`;
    }

    if (topStandingsRef.current && t.topStandingsText) {
      topStandingsRef.current.textContent = t.topStandingsText;
    }

    if (graceBannerRef.current && graceTextRef.current) {
      if (typeof t.graceSecondsLeft === 'number') {
        graceBannerRef.current.style.display = 'flex';
        graceTextRef.current.textContent = `1º colocado cruzou! Encerrando em ${t.graceSecondsLeft}s`;
      } else {
        graceBannerRef.current.style.display = 'none';
      }
    }

    if (speedValueRef.current) {
      speedValueRef.current.textContent = String(t.speedKmh);
    }

    if (speedBarRef.current) {
      const ratio = Math.min(1, t.speedKmh / 185);
      speedBarRef.current.style.transform = `scaleX(${ratio.toFixed(3)})`;
    }

    // Visual do Velocímetro por Nível de Turbo (0=normal, 1=Laranja, 2=Dourado, 3=Fogo Azul)
    const boostLvl = t.isBoosting ? Math.max(1, Math.min(3, t.boostLevel || 1)) : 0;
    if (lastBoostLevelRef.current !== boostLvl) {
      lastBoostLevelRef.current = boostLvl;
      if (speedCardRef.current) {
        speedCardRef.current.className = SPEED_CARD_BY_LEVEL[boostLvl];
      }
      if (boostBadgeRef.current) {
        boostBadgeRef.current.style.display = boostLvl > 0 ? 'flex' : 'none';
        boostBadgeRef.current.className = BOOST_BADGE_CLASS[boostLvl];
      }
      if (boostBadgeTextRef.current && boostLvl > 0) {
        boostBadgeTextRef.current.textContent = BOOST_BADGE_LABELS[boostLvl];
      }
      if (speedValueRef.current) {
        speedValueRef.current.className = SPEED_VALUE_BY_LEVEL[boostLvl];
      }
      if (speedIconRef.current) {
        speedIconRef.current.className = SPEED_ICON_BY_LEVEL[boostLvl];
      }
      if (speedBarRef.current) {
        speedBarRef.current.className = SPEED_BAR_BY_LEVEL[boostLvl];
      }
    }

    // Speed Fog radial nas bordas + Linhas de Vento (inclui Máscara como nível 2)
    const fogLvl = t.hasMask ? Math.max(boostLvl, 2) : boostLvl;
    if (lastSpeedFogLevelRef.current !== fogLvl) {
      lastSpeedFogLevelRef.current = fogLvl;
      if (speedFogOverlayRef.current) {
        speedFogOverlayRef.current.style.opacity = fogLvl > 0 ? '1' : '0';
      }
      if (speedFogGlowRef.current) {
        speedFogGlowRef.current.style.background = SPEED_FOG_GRADIENTS[fogLvl];
      }
      if (speedLinesSvgRef.current) {
        speedLinesSvgRef.current.style.stroke = SPEED_LINE_STROKES[fogLvl];
        if (fogLvl > 0) {
          speedLinesSvgRef.current.classList.add('animate-speed-lines');
        } else {
          speedLinesSvgRef.current.classList.remove('animate-speed-lines');
        }
      }
    }

    // Medidor de Power Slide (visível apenas enquanto isDrifting === true)
    const drifting = Boolean(t.isDrifting);
    if (driftMeterRef.current && lastDriftVisibleRef.current !== drifting) {
      lastDriftVisibleRef.current = drifting;
      driftMeterRef.current.style.display = drifting ? 'block' : 'none';
    }

    if (drifting) {
      const gauge = Math.max(0, Math.min(1, t.driftGauge || 0));
      if (driftBarRef.current) {
        driftBarRef.current.style.transform = `scaleX(${gauge.toFixed(3)})`;
        const zone = gauge >= 0.8 ? 2 : gauge >= 0.52 ? 1 : 0;
        if (lastDriftZoneRef.current !== zone) {
          lastDriftZoneRef.current = zone;
          driftBarRef.current.className = DRIFT_BAR_BY_ZONE[zone];
        }
      }

      const chain = t.driftChain || 0;
      if (lastDriftChainRef.current !== chain) {
        lastDriftChainRef.current = chain;
        const dots = [driftDot0Ref.current, driftDot1Ref.current, driftDot2Ref.current];
        for (let i = 0; i < 3; i += 1) {
          const dot = dots[i];
          if (!dot) continue;
          const active = i < chain;
          if (!active) {
            dot.className = 'h-2.5 w-2.5 rounded-full border border-white/25 bg-slate-800';
          } else if (i === 2) {
            dot.className = 'h-2.5 w-2.5 rounded-full bg-sky-400 ring-2 ring-sky-300/60';
          } else {
            dot.className = 'h-2.5 w-2.5 rounded-full bg-amber-400 ring-1 ring-amber-200/70';
          }
        }
      }
    }

    // Destaque tátil/visual do botão TURBO no Touch conforme zona do drift
    const touchTurboState = !drifting
      ? 0
      : t.driftSparkState >= 3
        ? 3
        : t.driftSparkState === 2
          ? 2
          : 1;
    if (turboTouchBtnRef.current && lastTurboTouchStateRef.current !== touchTurboState) {
      lastTurboTouchStateRef.current = touchTurboState;
      turboTouchBtnRef.current.className = `select-none touch-none transition-transform duration-75 will-change-transform ${TURBO_BTN_BY_STATE[touchTurboState]}`;
    }

    // Badge flutuante rápido de feedback de Power Slide
    if (
      driftFeedbackRef.current &&
      t.driftFeedbackSeq > 0 &&
      t.driftFeedbackSeq !== lastFeedbackSeqRef.current
    ) {
      lastFeedbackSeqRef.current = t.driftFeedbackSeq;
      const fb = formatDriftFeedback(
        t.driftFeedbackType,
        t.driftFeedbackChain,
        t.driftFeedbackBoostLevel
      );
      const el = driftFeedbackRef.current;
      el.textContent = fb.text;
      el.className = fb.cls;
      el.style.display = 'inline-block';
      void el.offsetWidth;
      el.classList.add('animate-drift-pop');
    }

    // --- FASE 5: Contador de Frutas (0..10 + modo TURBINADO dourado) ---
    const fruits = t.fruits || 0;
    if (lastFruitsRef.current !== fruits) {
      lastFruitsRef.current = fruits;
      const isMax = fruits >= 10;
      if (fruitCountRef.current) {
        fruitCountRef.current.textContent = `${fruits}/10`;
      }
      if (fruitPillRef.current) {
        fruitPillRef.current.className = isMax ? FRUIT_PILL_MAX : FRUIT_PILL_NORMAL;
      }
      if (fruitMaxTagRef.current) {
        fruitMaxTagRef.current.style.display = isMax ? 'inline-block' : 'none';
      }
    }

    // --- FASE 5: Slot de Item (topo) + Botão Touch ITEM ---
    const itemSig = `${t.itemId}|${t.itemCharges}|${t.isRollingItem ? 1 : 0}|${t.isJuiced ? 1 : 0}`;
    if (lastItemSigRef.current !== itemSig) {
      lastItemSigRef.current = itemSig;
      const meta = t.itemId ? getItemMeta(t.itemId) : null;
      const rolling = Boolean(t.isRollingItem);
      const hasReady = Boolean(meta && !rolling && t.itemCharges > 0);
      const juiced = Boolean(t.isJuiced);

      if (itemSlotRef.current) {
        itemSlotRef.current.className = rolling
          ? ITEM_SLOT_CLASSES.rolling
          : hasReady
            ? juiced
              ? ITEM_SLOT_CLASSES.juiced
              : ITEM_SLOT_CLASSES.ready
            : ITEM_SLOT_CLASSES.empty;
      }

      if (itemEmojiRef.current) {
        itemEmojiRef.current.textContent = meta
          ? juiced && !rolling
            ? meta.juicedEmoji
            : meta.emoji
          : '❓';
      }

      if (itemNameRef.current) {
        itemNameRef.current.textContent = rolling
          ? 'SORTEIO...'
          : hasReady
            ? juiced
              ? meta.juicedLabel
              : meta.shortLabel
            : 'SEM ITEM';
      }

      if (itemChargesRef.current) {
        if (hasReady && t.itemCharges > 1) {
          itemChargesRef.current.style.display = 'inline-flex';
          itemChargesRef.current.textContent = `x${t.itemCharges}`;
        } else {
          itemChargesRef.current.style.display = 'none';
        }
      }

      if (itemJuicedBadgeRef.current) {
        itemJuicedBadgeRef.current.style.display = hasReady && juiced ? 'inline-flex' : 'none';
      }

      const touchItemState = !hasReady ? 0 : juiced ? 2 : 1;
      if (itemTouchBtnRef.current && lastItemTouchStateRef.current !== touchItemState) {
        lastItemTouchStateRef.current = touchItemState;
        itemTouchBtnRef.current.className = `select-none touch-none transition-transform duration-75 will-change-transform ${ITEM_BTN_BY_STATE[touchItemState]}`;
      }
      if (itemTouchEmojiRef.current) {
        itemTouchEmojiRef.current.textContent = hasReady
          ? juiced
            ? meta.juicedEmoji
            : meta.emoji
          : '🎯';
      }
      if (itemTouchLabelRef.current) {
        itemTouchLabelRef.current.textContent = hasReady
          ? t.itemCharges > 1
            ? `ITEM x${t.itemCharges}`
            : 'ITEM'
          : 'ITEM';
      }
    }

    // --- FASE 5: Banner Urgente de Caixa TNT (3... 2... 1... + 3 saltos para soltar) ---
    const hasTnt = (t.tntTimer || 0) > 0;
    if (tntBannerRef.current && lastTntVisibleRef.current !== hasTnt) {
      lastTntVisibleRef.current = hasTnt;
      tntBannerRef.current.style.display = hasTnt ? 'flex' : 'none';
    }
    if (jumpTouchBtnRef.current && lastJumpTntAlertRef.current !== hasTnt) {
      lastJumpTntAlertRef.current = hasTnt;
      jumpTouchBtnRef.current.className = `select-none touch-none transition-transform duration-75 will-change-transform ${
        hasTnt ? JUMP_BTN_TNT_ALERT : JUMP_BTN_NORMAL
      }`;
    }
    if (hasTnt) {
      const sec = Math.max(1, Math.ceil(t.tntTimer));
      if (tntCountdownRef.current && lastTntSecRef.current !== sec) {
        lastTntSecRef.current = sec;
        tntCountdownRef.current.textContent = `${sec}...`;
      }
      const shakes = t.tntShakes || 0;
      if (lastTntShakesRef.current !== shakes) {
        lastTntShakesRef.current = shakes;
        const shakeDots = [tntShake0Ref.current, tntShake1Ref.current, tntShake2Ref.current];
        for (let i = 0; i < 3; i += 1) {
          const el = shakeDots[i];
          if (!el) continue;
          el.className =
            i < shakes
              ? 'h-2.5 w-2.5 rounded-full bg-emerald-300 ring-1 ring-white'
              : 'h-2.5 w-2.5 rounded-full border border-amber-200/70 bg-red-950';
        }
      }
    }

    // --- FASE 5: Feed rápido de eventos de combate ---
    if (
      feedToastRef.current &&
      t.feedSeq > 0 &&
      t.feedSeq !== lastFeedSeqRef.current
    ) {
      lastFeedSeqRef.current = t.feedSeq;
      const el = feedToastRef.current;
      el.textContent = t.feedText;
      el.className = FEED_TONE_CLASSES[t.feedTone] || FEED_TONE_CLASSES.info;
      el.style.display = 'inline-block';
      void el.offsetWidth;
      el.classList.add('animate-combat-feed');
    }
  }, []);

  const handleSceneReady = useCallback(() => {
    // Pré-aquecimento de 2 frames concluído: sincroniza RTT e libera a barreira no servidor
    syncServerClock().then((offset) => {
      engineRef.current?.setClockOffset(offset);
      socket.emit('race_client_ready', { raceId: sessionRaceId });
    });
  }, [sessionRaceId]);

  const handleSendState = useCallback((statePayload) => {
    socket.emit('player_state', statePayload);
  }, []);

  const handleCrateHit = useCallback((payload) => {
    socket.emit('crate_hit', payload);
  }, []);

  const handleDropHazard = useCallback((payload) => {
    socket.emit('item_drop_hazard', payload);
  }, []);

  const handleHazardHit = useCallback((payload) => {
    socket.emit('hazard_hit', payload);
  }, []);

  const handleFireProjectile = useCallback((payload) => {
    socket.emit('item_fire_projectile', payload);
  }, []);

  const handleProjectileHit = useCallback((payload) => {
    socket.emit('projectile_hit', payload);
  }, []);

  const handleLocalFinish = useCallback(() => {
    localFinishedRef.current = true;
  }, []);

  const sessionTotalLaps = raceSession?.totalLaps || activeTrack.laps || 3;

  // Monta e destrói o motor Three.js UMA única vez por raceId (não reinicia ao receber startTime!)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    lastBoostLevelRef.current = -1;
    lastSpeedFogLevelRef.current = -1;
    lastFpsBandRef.current = '';
    lastDriftVisibleRef.current = false;
    lastDriftZoneRef.current = -1;
    lastDriftChainRef.current = -1;
    lastTurboTouchStateRef.current = -1;
    lastItemTouchStateRef.current = -1;
    lastJumpTntAlertRef.current = false;
    lastFeedbackSeqRef.current = 0;
    lastFeedSeqRef.current = 0;
    lastItemSigRef.current = '';
    lastFruitsRef.current = -1;
    lastTntVisibleRef.current = false;
    lastTntSecRef.current = -1;
    lastTntShakesRef.current = -1;
    localFinishedRef.current = false;

    const init = initialSessionRef.current;
    const engine = new RaceEngine({
      container,
      trackId: activeTrack.id,
      totalLaps: sessionTotalLaps,
      localPlayerId: socketId,
      players: sessionPlayers,
      animal,
      kart,
      playerName,
      initialPhase: init.phase,
      startTime: init.startTime,
      serverNow: init.serverNow,
      clockOffset: hasServerClockSync() ? getServerClockOffset() : null,
      autoAccelerate: autoAccelInitialRef.current,
      onSceneReady: handleSceneReady,
      onFastTelemetry: handleFastTelemetry,
      onRaceStateChange: (nextState) => setRaceState(nextState),
      onCountdownChange: (stage) => setCountdownStage(stage),
      onSendState: handleSendState,
      onCrateHit: handleCrateHit,
      onDropHazard: handleDropHazard,
      onHazardHit: handleHazardHit,
      onFireProjectile: handleFireProjectile,
      onProjectileHit: handleProjectileHit,
      onLocalFinish: handleLocalFinish,
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [
    sessionRaceId,
    activeTrack.id,
    sessionTotalLaps,
    socketId,
    sessionPlayers,
    animal,
    kart,
    playerName,
    handleSceneReady,
    handleFastTelemetry,
    handleSendState,
    handleCrateHit,
    handleDropHazard,
    handleHazardHit,
    handleFireProjectile,
    handleProjectileHit,
    handleLocalFinish,
  ]);

  // Se raceSession já atualizar startTime vindo do App.jsx (ex: após lazy-load), dispara contagem
  useEffect(() => {
    if (
      raceSession &&
      raceSession.phase !== 'loading' &&
      typeof raceSession.startTime === 'number' &&
      engineRef.current?.racePhase === 'loading'
    ) {
      setLoadingBarrier((prev) => (prev.active ? { ...prev, active: false } : prev));
      engineRef.current.startCountdown(
        raceSession.startTime,
        raceSession.serverNow,
        hasServerClockSync() ? getServerClockOffset() : null
      );
    }
  }, [raceSession]);

  // Recebe barreira de largada, snapshots 20 Hz, caixas, mecanismos, armadilhas, projéteis e ataques
  useEffect(() => {
    const onLoadingProgress = (payload) => {
      if (!payload) return;
      if (payload.raceId != null && sessionRaceId && payload.raceId !== sessionRaceId) return;
      setLoadingBarrier((prev) => ({
        ...prev,
        readyIds: Array.isArray(payload.readyIds) ? payload.readyIds : prev.readyIds,
        totalExpected:
          typeof payload.totalExpected === 'number'
            ? payload.totalExpected
            : prev.totalExpected,
      }));
    };

    const onCountdownStart = (payload) => {
      if (!payload) return;
      if (payload.raceId != null && sessionRaceId && payload.raceId !== sessionRaceId) return;
      setLoadingBarrier((prev) => ({ ...prev, active: false }));
      engineRef.current?.startCountdown(
        payload.startTime,
        payload.serverNow,
        hasServerClockSync() ? getServerClockOffset() : null
      );
    };

    const onRaceSnapshot = (snapshot) => {
      if (!snapshot) return;
      engineRef.current?.applyRaceSnapshot(snapshot);

      if (localFinishedRef.current && Array.isArray(snapshot.racers)) {
        const now = performance.now();
        if (now - lastLiveStandingsSyncRef.current >= 450) {
          lastLiveStandingsSyncRef.current = now;
          setFinishCountdownSec(snapshot.finishCountdownSec ?? null);
          setLiveStandings(
            snapshot.racers.map((r) => ({
              rank: r.rank,
              id: r.id,
              name: r.name,
              animalId: r.animalId,
              kartId: r.kartId,
              finishTime: r.fin ? r.ft : null,
              dnf: false,
              lap: r.lap,
            }))
          );
        }
      }
    };

    const onRacerLeft = (payload) => {
      if (payload?.id) {
        engineRef.current?.removeRemotePlayer(payload.id);
      }
    };

    const onCrateBroken = (payload) => engineRef.current?.handleCrateBroken(payload);
    const onCrateRespawn = (payload) => engineRef.current?.handleCrateRespawn(payload);
    const onTrackMechanism = (payload) => engineRef.current?.handleTrackMechanism(payload);
    const onHazardSpawned = (payload) => engineRef.current?.handleHazardSpawned(payload);
    const onHazardRemoved = (payload) => engineRef.current?.handleHazardRemoved(payload);
    const onProjectileSpawned = (payload) => engineRef.current?.handleProjectileSpawned(payload);
    const onProjectileRemoved = (payload) => engineRef.current?.handleProjectileRemoved(payload);
    const onPlayerAttacked = (payload) => engineRef.current?.handlePlayerAttacked(payload);

    socket.on('race_loading_progress', onLoadingProgress);
    socket.on('race_countdown_start', onCountdownStart);
    socket.on('race_snapshot', onRaceSnapshot);
    socket.on('racer_left', onRacerLeft);
    socket.on('crate_broken', onCrateBroken);
    socket.on('crate_respawn', onCrateRespawn);
    socket.on('track_mechanism', onTrackMechanism);
    socket.on('hazard_spawned', onHazardSpawned);
    socket.on('hazard_removed', onHazardRemoved);
    socket.on('projectile_spawned', onProjectileSpawned);
    socket.on('projectile_removed', onProjectileRemoved);
    socket.on('player_attacked', onPlayerAttacked);

    return () => {
      socket.off('race_loading_progress', onLoadingProgress);
      socket.off('race_countdown_start', onCountdownStart);
      socket.off('race_snapshot', onRaceSnapshot);
      socket.off('racer_left', onRacerLeft);
      socket.off('crate_broken', onCrateBroken);
      socket.off('crate_respawn', onCrateRespawn);
      socket.off('track_mechanism', onTrackMechanism);
      socket.off('hazard_spawned', onHazardSpawned);
      socket.off('hazard_removed', onHazardRemoved);
      socket.off('projectile_spawned', onProjectileSpawned);
      socket.off('projectile_removed', onProjectileRemoved);
      socket.off('player_attacked', onPlayerAttacked);
    };
  }, [sessionRaceId]);

  // Sincroniza Auto-Acelerar sem recriar a cena 3D
  useEffect(() => {
    autoAccelInitialRef.current = autoAccelerate;
    engineRef.current?.setAutoAccelerate(autoAccelerate);
  }, [autoAccelerate]);

  // Detecta orientação da tela e estado de Tela Cheia
  useEffect(() => {
    const checkOrientation = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);
    document.addEventListener('fullscreenchange', handleFullscreenChange);

    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const handleTouchChange = useCallback((key, active) => {
    engineRef.current?.setTouchState(key, active);
  }, []);

  const handleTapItemSlot = useCallback(() => {
    engineRef.current?.triggerUseItem();
  }, []);

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // Alguns navegadores móveis não expõem Fullscreen API
    }
  };

  const showPodium = Boolean(raceResults) || raceState.finished;
  const podiumStandings = useMemo(() => {
    if (raceResults?.standings) return raceResults.standings;
    if (liveStandings.length > 0) return liveStandings;
    return sessionPlayers.map((p, idx) => ({
      rank: idx + 1,
      id: p.id,
      name: p.name,
      animalId: p.animalId,
      kartId: p.kartId,
      finishTime: null,
      dnf: false,
      lap: raceState.lap,
    }));
  }, [raceResults, liveStandings, sessionPlayers, raceState.lap]);

  const readySet = useMemo(
    () => new Set(loadingBarrier.readyIds),
    [loadingBarrier.readyIds]
  );

  return (
    <div className="fixed inset-0 h-[100dvh] w-[100vw] overflow-hidden bg-slate-950 select-none touch-none">
      {/* Canvas 3D Three.js */}
      <div ref={containerRef} className="h-full w-full" />

      {/* Speed Fog nas bordas + Linhas sutis de vento no Nitro (100% via DOM ref, centro limpo, sem blur) */}
      <div
        ref={speedFogOverlayRef}
        style={{ opacity: 0 }}
        className="pointer-events-none fixed inset-0 z-10 overflow-hidden transition-opacity duration-200"
      >
        <div ref={speedFogGlowRef} className="absolute inset-0" />
        <svg
          ref={speedLinesSvgRef}
          viewBox="0 0 1000 600"
          preserveAspectRatio="none"
          className="h-full w-full"
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
        >
          {RADIAL_WIND_LINES.map(([x1, y1, x2, y2], idx) => (
            <line key={idx} x1={x1} y1={y1} x2={x2} y2={y2} />
          ))}
        </svg>
      </div>

      {/* Aviso discreto de modo paisagem no celular */}
      {isPortrait && (isTouchHardware || showTouchControls) && !showPodium && (
        <div className="pointer-events-none fixed top-20 left-1/2 z-30 -translate-x-1/2 px-3">
          <div className="flex items-center gap-2 rounded-full border border-amber-400/45 bg-slate-950/92 px-3.5 py-1 text-[11px] font-bold text-amber-200">
            <RotateCw className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>Gire para modo paisagem</span>
          </div>
        </div>
      )}

      {/* HUD Topo Central: Slot de Item (clicável/tocável) + Contador de Frutas (0/10) */}
      {!showPodium && (
        <div className="fixed top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2">
          <button
            ref={itemSlotRef}
            type="button"
            title="Usar item atual (F / Q / Enter ou tocar)"
            onPointerDown={(e) => {
              e.preventDefault();
              handleTapItemSlot();
            }}
            className={ITEM_SLOT_CLASSES.empty}
          >
            <span ref={itemEmojiRef} className="text-2xl leading-none sm:text-3xl">
              ❓
            </span>
            <div className="flex flex-col items-start text-left">
              <span className="text-[9px] font-extrabold tracking-widest text-stone-400 uppercase">
                ITEM
              </span>
              <span
                ref={itemNameRef}
                className="text-xs leading-tight font-black tracking-wide text-white uppercase"
              >
                SEM ITEM
              </span>
            </div>

            <span
              ref={itemChargesRef}
              style={{ display: 'none' }}
              className="absolute -top-2 -right-2 items-center justify-center rounded-full border border-amber-200 bg-purple-600 px-1.5 py-0.5 font-mono text-[10px] font-black text-white"
            >
              x3
            </span>

            <span
              ref={itemJuicedBadgeRef}
              style={{ display: 'none' }}
              className="absolute -bottom-2 left-1/2 -translate-x-1/2 items-center gap-0.5 rounded-full border border-amber-200 bg-amber-400 px-1.5 py-0.5 text-[8px] font-black tracking-wider text-stone-950 uppercase"
            >
              <Sparkles className="h-2.5 w-2.5" />
              MAX
            </span>
          </button>

          <div ref={fruitPillRef} className={FRUIT_PILL_NORMAL}>
            <div className="flex items-center gap-1">
              <span className="text-lg leading-none">🥭</span>
              <span
                ref={fruitCountRef}
                className="font-mono text-sm leading-none font-black sm:text-base"
              >
                0/10
              </span>
            </div>
            <span
              ref={fruitMaxTagRef}
              style={{ display: 'none' }}
              className="mt-0.5 text-[8px] font-black tracking-widest text-amber-300 uppercase"
            >
              TURBINADO!
            </span>
          </div>
        </div>
      )}

      {/* Pilha Central de Alertas Urgentes (TNT 3x Pular, Chegada 20s e Feed de Combate) */}
      {!showPodium && (
        <div className="pointer-events-none fixed top-20 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-1.5 px-2">
          {/* Banner Urgente: Caixa TNT grudada */}
          <div
            ref={tntBannerRef}
            style={{ display: 'none' }}
            className="items-center gap-2.5 rounded-2xl border-2 border-amber-300 bg-red-950/95 px-4 py-2 text-white ring-2 ring-red-500/80"
          >
            <span className="text-xs font-black tracking-wide text-amber-200 uppercase sm:text-sm">
              💣 TNT! PULE 3x PARA SOLTAR!
            </span>
            <span
              ref={tntCountdownRef}
              className="font-mono text-lg leading-none font-black text-red-300"
            >
              3...
            </span>
            <div className="flex items-center gap-1">
              <span
                ref={tntShake0Ref}
                className="h-2.5 w-2.5 rounded-full border border-amber-200/70 bg-red-950"
              />
              <span
                ref={tntShake1Ref}
                className="h-2.5 w-2.5 rounded-full border border-amber-200/70 bg-red-950"
              />
              <span
                ref={tntShake2Ref}
                className="h-2.5 w-2.5 rounded-full border border-amber-200/70 bg-red-950"
              />
            </div>
          </div>

          {/* Aviso de contagem de tolerância (quando o 1º já cruzou a chegada) */}
          <div
            ref={graceBannerRef}
            style={{ display: 'none' }}
            className="items-center gap-2 rounded-full border border-amber-400/60 bg-slate-950/90 px-4 py-1 text-xs font-black text-amber-300"
          >
            <Flag className="h-3.5 w-3.5 text-emerald-400" />
            <span ref={graceTextRef}>1º colocado cruzou!</span>
          </div>

          {/* Feed rápido discreto de eventos de combate/itens */}
          <span ref={feedToastRef} style={{ display: 'none' }} />
        </div>
      )}

      {/* Overlay de Barreira de Carregamento Sincronizada (PC x Mobile) */}
      {loadingBarrier.active && !showPodium && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center px-4">
          <div className="w-full max-w-md rounded-3xl border-2 border-emerald-400/55 bg-slate-950/92 px-6 py-5 text-center">
            <div className="mb-2 flex items-center justify-center gap-2.5 text-amber-300">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-base font-black tracking-wider uppercase sm:text-lg">
                CARREGANDO PISTA...
              </span>
            </div>
            <p className="text-xs font-bold text-stone-300">
              Aguardando pilotos ({loadingBarrier.readyIds.length}/{loadingBarrier.totalExpected})
            </p>

            {sessionPlayers.length > 0 && (
              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
                {sessionPlayers.map((p) => {
                  const isReady = readySet.has(p.id);
                  const pAnimal = getAnimalById(p.animalId);
                  return (
                    <span
                      key={p.id}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                        isReady
                          ? 'border-emerald-400/70 bg-emerald-950/90 text-emerald-200'
                          : 'border-white/15 bg-slate-900/90 text-stone-400'
                      }`}
                    >
                      <span>{pAnimal?.emoji || '🏁'}</span>
                      <span>{p.name}</span>
                      {isReady ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Loader2 className="h-3 w-3 animate-spin text-amber-400" />
                      )}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Overlay de Contagem Regressiva Sincronizada (3, 2, 1, JÁ!) */}
      {!loadingBarrier.active && countdownStage && !showPodium && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center">
          <div
            key={countdownStage}
            className={`animate-countdown-pop rounded-3xl border-2 px-10 py-5 text-center ${
              COUNTDOWN_STYLE[countdownStage] || COUNTDOWN_STYLE[3]
            }`}
          >
            <span className="block font-mono text-7xl leading-none font-black tracking-tight sm:text-9xl">
              {countdownStage === 'GO' ? 'JÁ!' : countdownStage}
            </span>
            <span className="mt-1 block text-xs font-bold tracking-widest text-stone-300 uppercase">
              {countdownStage === 'GO' ? 'ACELERA!' : 'PREPARE-SE NO GRID'}
            </span>
          </div>
        </div>
      )}

      {/* HUD Superior Esquerdo: Posição, Volta, Pista e Diagnóstico via DOM refs */}
      <div className="pointer-events-none fixed top-3 left-3 z-20 flex flex-col gap-1.5 sm:top-4 sm:left-4">
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-400/35 bg-slate-950/85 px-3 py-2 sm:px-3.5">
          <div className="flex flex-col items-center justify-center rounded-xl border border-amber-400/45 bg-amber-950/75 px-2 py-1 sm:px-2.5">
            <span className="text-[9px] font-extrabold tracking-wider text-amber-200/80 uppercase">
              POS
            </span>
            <span
              ref={rankRef}
              className="font-mono text-sm leading-tight font-black text-amber-300 sm:text-base"
            >
              1º / {Math.max(1, sessionPlayers.length)}
            </span>
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-black tracking-wide text-white sm:text-base">
                VOLTA {raceState.lap}/{raceState.totalLaps}
              </span>
              {raceState.finished && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-black text-emerald-300 uppercase">
                  <Trophy className="h-3 w-3" />
                  Chegada!
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] font-semibold text-stone-300 sm:text-[11px]">
              <span className="hidden sm:inline">
                {activeTrack.emoji} {activeTrack.name}
              </span>
              <span className="hidden text-stone-500 sm:inline">•</span>
              <span ref={fpsRef} className="font-mono font-bold text-emerald-300">
                60 FPS
              </span>
              <span className="text-stone-500">•</span>
              <span ref={diagRef} className="font-mono text-[10px] font-bold text-stone-300">
                0.0ms • MED 1.0x • 0 DC
              </span>
            </div>
          </div>
        </div>

        <div className="hidden w-fit items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/80 px-3 py-1 text-[11px] font-bold text-stone-200 sm:inline-flex">
          <span>{animal.emoji}</span>
          <span>{playerName}</span>
          <span className="text-stone-500">•</span>
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: kart.color }} />
          <span className="text-stone-300">{kart.name}</span>
          {!isInLobby && (
            <span className="ml-1 rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] text-amber-300">
              Espectador
            </span>
          )}
        </div>

        {sessionPlayers.length > 1 && (
          <div className="hidden w-fit items-center gap-1.5 rounded-full border border-emerald-400/25 bg-slate-950/80 px-3 py-1 text-[10px] font-bold text-stone-200 sm:inline-flex">
            <Trophy className="h-3 w-3 shrink-0 text-amber-400" />
            <span ref={topStandingsRef} className="font-mono">
              Sincronizando posições...
            </span>
          </div>
        )}
      </div>

      {/* HUD Superior Direito: Auto-Acelerar, Touch Teste, Tela Cheia e Voltar ao Lobby */}
      <div className="fixed top-3 right-3 z-20 flex flex-wrap items-center justify-end gap-1.5 sm:top-4 sm:right-4 sm:gap-2">
        <button
          type="button"
          onClick={() => setAutoAccelerate((prev) => !prev)}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-extrabold transition active:scale-95 ${
            autoAccelerate
              ? 'border-emerald-400/60 bg-emerald-950/90 text-emerald-200'
              : 'border-white/15 bg-slate-950/85 text-stone-300 hover:border-amber-400/40'
          }`}
        >
          <Zap className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Auto-Acelerar:</span>
          <span>{autoAccelerate ? 'ON' : 'OFF'}</span>
        </button>

        {!isTouchHardware && (
          <button
            type="button"
            title="Mostrar/ocultar controles touch na tela (modo teste PC)"
            onClick={() => setShowTouchControls((prev) => !prev)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-bold transition active:scale-95 ${
              showTouchControls
                ? 'border-amber-400/60 bg-amber-950/90 text-amber-200'
                : 'border-white/15 bg-slate-950/85 text-stone-300 hover:border-emerald-400/40'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Touch</span>
          </button>
        )}

        <button
          type="button"
          title="Alternar Tela Cheia"
          onClick={handleToggleFullscreen}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/85 px-2.5 py-2 text-xs font-bold text-stone-200 transition hover:border-amber-400/40 active:scale-95"
        >
          {isFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
          <span className="hidden md:inline">Tela Cheia</span>
        </button>

        {isHost && (
          <button
            type="button"
            onClick={onReturnToLobby}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-3 py-2 text-xs font-black text-stone-950 transition hover:brightness-110 active:scale-95"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2.75} />
            <span>Lobby</span>
          </button>
        )}
      </div>

      {/* Velocímetro + Medidor de Power Slide + Feedback Flutuante (100% via DOM refs) */}
      {!showPodium && (
        <div
          className={`pointer-events-none fixed bottom-3 z-20 flex flex-col items-center gap-1.5 sm:bottom-4 sm:gap-2 ${
            showTouchControls
              ? 'left-1/2 -translate-x-1/2'
              : 'right-4 items-end sm:right-6'
          }`}
        >
          {/* Badge flutuante rápido: BOM!, PERFEITO!, TURBO x2!, FOGO AZUL x3!, CEDO! */}
          <div className="flex h-7 items-center justify-center">
            <span ref={driftFeedbackRef} style={{ display: 'none' }} />
          </div>

          {/* Medidor de Power Slide (visível somente durante derrapagem) */}
          <div
            ref={driftMeterRef}
            style={{ display: 'none' }}
            className="w-48 rounded-2xl border border-amber-400/45 bg-slate-950/90 px-3 py-2 sm:w-56 sm:px-3.5"
          >
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-[10px] font-black tracking-widest text-amber-300 uppercase">
                POWER SLIDE
              </span>
              <div className="flex items-center gap-1.5">
                <span
                  ref={driftDot0Ref}
                  className="h-2.5 w-2.5 rounded-full border border-white/25 bg-slate-800"
                />
                <span
                  ref={driftDot1Ref}
                  className="h-2.5 w-2.5 rounded-full border border-white/25 bg-slate-800"
                />
                <span
                  ref={driftDot2Ref}
                  className="h-2.5 w-2.5 rounded-full border border-white/25 bg-slate-800"
                />
              </div>
            </div>

            <div className="relative h-3.5 w-full overflow-hidden rounded-full bg-slate-900 ring-1 ring-white/15">
              <div
                className="pointer-events-none absolute top-0 bottom-0 border-l border-emerald-400/75 bg-emerald-500/30"
                style={{ left: '52%', width: '28%' }}
              />
              <div
                className="pointer-events-none absolute top-0 bottom-0 border-x border-amber-300/90 bg-red-500/45"
                style={{ left: '80%', width: '16%' }}
              />
              <div
                ref={driftBarRef}
                className={DRIFT_BAR_BY_ZONE[0]}
                style={{ transform: 'scaleX(0)' }}
              />
            </div>

            <div className="mt-1 flex justify-between text-[9px] font-bold tracking-wider uppercase">
              <span className="text-stone-500">Enchendo</span>
              <span className="text-emerald-300">Bom</span>
              <span className="text-red-300">Perfeito!</span>
            </div>
          </div>

          {/* Velocímetro Arcade */}
          <div ref={speedCardRef} className={SPEED_CARD_BY_LEVEL[0]}>
            <div
              ref={boostBadgeRef}
              style={{ display: 'none' }}
              className={BOOST_BADGE_CLASS[1]}
            >
              <Flame className="h-3.5 w-3.5" />
              <span ref={boostBadgeTextRef}>TURBO!</span>
            </div>

            <div className="flex items-baseline justify-center gap-1.5">
              <span ref={speedIconRef} className={SPEED_ICON_BY_LEVEL[0]}>
                <Gauge className="h-4 w-4" />
              </span>
              <span ref={speedValueRef} className={SPEED_VALUE_BY_LEVEL[0]}>
                0
              </span>
              <span className="text-[11px] font-extrabold text-stone-400">KM/H</span>
            </div>

            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-900 ring-1 ring-white/10">
              <div
                ref={speedBarRef}
                className={SPEED_BAR_BY_LEVEL[0]}
                style={{ transform: 'scaleX(0)' }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Dica discreta de Teclado / Gamepad no PC (some após 10.5s) */}
      {!showTouchControls && !showPodium && showPcControlsHint && (
        <div className="pointer-events-none fixed bottom-4 left-4 z-20 hidden items-center gap-2 rounded-xl border border-white/15 bg-slate-950/88 px-3.5 py-2 text-[11px] font-semibold text-stone-200 sm:inline-flex">
          <Gamepad2 className="h-4 w-4 text-amber-400" />
          <span>
            Setas/WASD: Dirigir • <strong className="text-violet-300">Ctrl (ou C): Drift</strong> •{' '}
            <strong className="text-emerald-300">Shift/E: Turbo</strong> •{' '}
            <strong className="text-amber-300">Espaço: Pular</strong> •{' '}
            <strong className="text-cyan-300">F: Item</strong>
          </span>
        </div>
      )}

      {/* Controles Touch Ergonômicos Separados (Modo Paisagem, Multi-Touch, sem blur) */}
      {showTouchControls && !showPodium && (
        <>
          {/* Lado Esquerdo: Direção */}
          <div className="fixed bottom-3 left-3 z-20 flex items-center gap-2.5 sm:bottom-5 sm:left-5 sm:gap-3">
            <TouchControlButton
              controlKey="left"
              onTouchChange={handleTouchChange}
              ariaLabel="Virar para a esquerda"
              className="flex h-20 w-20 items-center justify-center rounded-3xl border-2 border-emerald-400/55 bg-slate-950/88 text-white sm:h-22 sm:w-22"
            >
              <ChevronLeft className="h-11 w-11" strokeWidth={3} />
            </TouchControlButton>

            <TouchControlButton
              controlKey="right"
              onTouchChange={handleTouchChange}
              ariaLabel="Virar para a direita"
              className="flex h-20 w-20 items-center justify-center rounded-3xl border-2 border-emerald-400/55 bg-slate-950/88 text-white sm:h-22 sm:w-22"
            >
              <ChevronRight className="h-11 w-11" strokeWidth={3} />
            </TouchControlButton>
          </div>

          {/* Lado Direito: ITEM + TURBO (topo) | DRIFT + PULAR (meio) | RÉ/FREIO + ACELERAR (base) */}
          <div className="fixed right-3 bottom-3 z-20 flex flex-col items-end gap-1.5 sm:right-5 sm:bottom-5 sm:gap-2">
            {/* Linha 1: ITEM e TURBO */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <TouchControlButton
                controlKey="useItem"
                onNodeReady={(node) => {
                  itemTouchBtnRef.current = node;
                }}
                onTouchChange={handleTouchChange}
                ariaLabel="Usar item atual"
                className={ITEM_BTN_BY_STATE[0]}
              >
                <span ref={itemTouchEmojiRef} className="text-base leading-none">
                  🎯
                </span>
                <span ref={itemTouchLabelRef}>ITEM</span>
              </TouchControlButton>

              <TouchControlButton
                controlKey="driftBoost"
                onNodeReady={(node) => {
                  turboTouchBtnRef.current = node;
                }}
                onTouchChange={handleTouchChange}
                ariaLabel="Disparar Turbo de Drift"
                className={TURBO_BTN_BY_STATE[0]}
              >
                <Flame className="h-4 w-4" />
                <span>TURBO</span>
              </TouchControlButton>
            </div>

            {/* Linha 2: DRIFT (roxo, sem pular) e PULAR (amarelo, exclusivo) */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <TouchControlButton
                controlKey="drift"
                onTouchChange={handleTouchChange}
                ariaLabel="Segurar para Power Slide / Drift"
                className="flex h-14 w-24 items-center justify-center rounded-2xl border-2 border-violet-300/80 bg-violet-600/90 text-xs font-black tracking-wider text-white sm:h-15 sm:w-28"
              >
                DRIFT
              </TouchControlButton>

              <TouchControlButton
                controlKey="jump"
                onNodeReady={(node) => {
                  jumpTouchBtnRef.current = node;
                }}
                onTouchChange={handleTouchChange}
                ariaLabel="Pular ou sacudir TNT"
                className={JUMP_BTN_NORMAL}
              >
                PULAR
              </TouchControlButton>
            </div>

            {/* Linha 3: RÉ / FREIO compacto e ACELERAR (quando Auto-Acelerar estiver OFF) */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <TouchControlButton
                controlKey="brake"
                onTouchChange={handleTouchChange}
                ariaLabel="Frear ou dar ré"
                className="flex h-11 w-24 items-center justify-center rounded-2xl border-2 border-red-400/70 bg-red-600/88 text-[11px] font-black tracking-wider text-white sm:h-12 sm:w-28"
              >
                RÉ / FREIO
              </TouchControlButton>

              {!autoAccelerate && (
                <TouchControlButton
                  controlKey="accelerate"
                  onTouchChange={handleTouchChange}
                  ariaLabel="Acelerar"
                  className="flex h-11 w-24 items-center justify-center rounded-2xl border-2 border-emerald-300/80 bg-emerald-500/90 text-[11px] font-black tracking-wider text-stone-950 sm:h-12 sm:w-28"
                >
                  ACELERAR
                </TouchControlButton>
              )}
            </div>
          </div>
        </>
      )}

      {/* Tela de Pódio e Classificação Final */}
      {showPodium && (
        <PodiumOverlay
          activeTrack={activeTrack}
          standings={podiumStandings}
          isFinal={Boolean(raceResults)}
          finishCountdownSec={finishCountdownSec}
          socketId={socketId}
          isHost={isHost}
          onRestartRace={onRestartRace}
          onReturnToLobby={onReturnToLobby}
        />
      )}
    </div>
  );
}
