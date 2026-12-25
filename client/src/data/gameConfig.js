export const MAX_PLAYERS = 8;

export const ANIMALS = [
  {
    id: 'gorila',
    name: 'Gorila',
    emoji: '🦍',
    color: '#f97316',
    role: 'Potência Bruta',
    stats: { speed: 9, accel: 6, turn: 5 },
  },
  {
    id: 'onca-pintada',
    name: 'Onça-Pintada',
    emoji: '🐆',
    color: '#f59e0b',
    role: 'Velocista Ágil',
    stats: { speed: 9, accel: 8, turn: 7 },
  },
  {
    id: 'girafa',
    name: 'Girafa',
    emoji: '🦒',
    color: '#eab308',
    role: 'Equilibrada',
    stats: { speed: 7, accel: 8, turn: 7 },
  },
  {
    id: 'urso-pardo',
    name: 'Urso Pardo',
    emoji: '🐻',
    color: '#d97706',
    role: 'Velocidade Máxima',
    stats: { speed: 10, accel: 5, turn: 5 },
  },
  {
    id: 'chimpanze',
    name: 'Chimpanzé',
    emoji: '🐒',
    color: '#10b981',
    role: 'Mestre das Curvas',
    stats: { speed: 6, accel: 9, turn: 10 },
  },
  {
    id: 'leao',
    name: 'Leão',
    emoji: '🦁',
    color: '#fb923c',
    role: 'Campeão Completo',
    stats: { speed: 8, accel: 8, turn: 8 },
  },
  {
    id: 'zebra',
    name: 'Zebra',
    emoji: '🦓',
    color: '#38bdf8',
    role: 'Arrancada Turbo',
    stats: { speed: 7, accel: 10, turn: 8 },
  },
  {
    id: 'rinoceronte',
    name: 'Rinoceronte',
    emoji: '🦏',
    color: '#94a3b8',
    role: 'Tanque de Reta',
    stats: { speed: 10, accel: 4, turn: 6 },
  },
];

export const KARTS = [
  {
    id: 'kart-cipo',
    name: 'Kart Cipó',
    color: '#10b981',
    desc: 'Chassi leve trançado em cipós reforçados com ótimo controle nas curvas.',
  },
  {
    id: 'trovao-turbo',
    name: 'Trovão Turbo',
    color: '#f59e0b',
    desc: 'Escapamento duplo e motor envenenado para velocidade máxima nas retas.',
  },
  {
    id: 'garra-drift',
    name: 'Garra Drift',
    color: '#06b6d4',
    desc: 'Pneus largos e suspensão baixa calibrados para derrapagens agressivas.',
  },
  {
    id: 'buggy-selvagem',
    name: 'Buggy Selvagem',
    color: '#ef4444',
    desc: 'Todo-terreno robusto com arrancada explosiva em qualquer terreno.',
  },
];

export const TRACKS = [
  {
    id: 'selva-esmeralda',
    name: 'Selva Esmeralda',
    difficulty: 'Fácil',
    laps: 3,
    emoji: '🌴',
    accent: '#10b981',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    gradient: 'from-emerald-950/90 via-emerald-900/40 to-stone-950',
    desc: 'Ruínas antigas, pontes de cipó e curvas amplas perfeitas para aquecer o turbo.',
  },
  {
    id: 'pico-congelado',
    name: 'Pico Congelado',
    difficulty: 'Médio',
    laps: 3,
    emoji: '❄️',
    accent: '#38bdf8',
    badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    gradient: 'from-sky-950/90 via-cyan-900/40 to-stone-950',
    desc: 'Descidas geladas e túneis de cristal que recompensam drifts bem encaixados.',
  },
  {
    id: 'desfiladeiro-solar',
    name: 'Desfiladeiro Solar',
    difficulty: 'Difícil',
    laps: 3,
    emoji: '🏜️',
    accent: '#f59e0b',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    gradient: 'from-amber-950/90 via-orange-900/40 to-stone-950',
    desc: 'Cânions estreitos, saltos radicais e curvas fechadas em altíssima velocidade.',
  },
];

export function getAnimalById(id) {
  return ANIMALS.find((animal) => animal.id === id) ?? ANIMALS[0];
}

export function getKartById(id) {
  return KARTS.find((kart) => kart.id === id) ?? KARTS[0];
}

export function getTrackById(id) {
  return TRACKS.find((track) => track.id === id) ?? TRACKS[0];
}
