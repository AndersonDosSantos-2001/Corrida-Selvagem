export const MAX_FRUITS = 10;
export const CRATE_RESPAWN_MS = 6000;
export const MECHANISM_DURATION_MS = 8000;
export const ROULETTE_DURATION_SEC = 0.9;

export const ITEM_IDS = ['mud', 'tnt', 'coconut', 'turbo', 'shield', 'mask'];
export const MULTIPLIER_ITEM_IDS = ['mud', 'tnt', 'coconut'];

export const ITEMS_CATALOG = {
  mud: {
    id: 'mud',
    name: 'Poção de Lama',
    shortLabel: 'LAMA',
    juicedLabel: 'LAMA+',
    emoji: '🧪',
    juicedEmoji: '🟣',
    accent: '#a855f7',
    kind: 'hazard',
  },
  tnt: {
    id: 'tnt',
    name: 'Caixa TNT',
    shortLabel: 'TNT',
    juicedLabel: 'NITRO!',
    emoji: '💣',
    juicedEmoji: '☢️',
    accent: '#ef4444',
    kind: 'hazard',
  },
  coconut: {
    id: 'coconut',
    name: 'Coco Teleguiado',
    shortLabel: 'COCO',
    juicedLabel: 'COCO+',
    emoji: '🥥',
    juicedEmoji: '🔥',
    accent: '#f97316',
    kind: 'projectile',
  },
  turbo: {
    id: 'turbo',
    name: 'Turbo Selvagem',
    shortLabel: 'TURBO',
    juicedLabel: 'FOGO AZUL',
    emoji: '⚡',
    juicedEmoji: '💙',
    accent: '#38bdf8',
    kind: 'self',
  },
  shield: {
    id: 'shield',
    name: 'Escudo Totem',
    shortLabel: 'ESCUDO',
    juicedLabel: 'ESCUDO+',
    emoji: '🛡️',
    juicedEmoji: '🌟',
    accent: '#34d399',
    kind: 'self',
  },
  mask: {
    id: 'mask',
    name: 'Máscara da Selva',
    shortLabel: 'MÁSCARA',
    juicedLabel: 'MÁSCARA+',
    emoji: '👺',
    juicedEmoji: '👑',
    accent: '#fbbf24',
    kind: 'self',
  },
};

export function getItemMeta(itemId) {
  return ITEMS_CATALOG[itemId] || null;
}

/**
 * Layout determinístico dos 4 tipos de caixa ao longo da pista (IDs 0..25).
 * Sincronizado por ID entre servidor (roomManager.js) e cliente (CrateManager.js).
 */
export const CRATE_BLUEPRINTS = [
  // 0..3: Fileira 1 — Caixas de Item (?) após o 1º pad de turbo
  { id: 0, type: 'item', u: 0.165, lateral: -5.1 },
  { id: 1, type: 'item', u: 0.165, lateral: -1.7 },
  { id: 2, type: 'item', u: 0.165, lateral: 1.7 },
  { id: 3, type: 'item', u: 0.165, lateral: 5.1 },

  // 4..7: Fileira 2 — Caixas de Item (?) no trecho elevado do fundo
  { id: 4, type: 'item', u: 0.395, lateral: -5.1 },
  { id: 5, type: 'item', u: 0.395, lateral: -1.7 },
  { id: 6, type: 'item', u: 0.395, lateral: 1.7 },
  { id: 7, type: 'item', u: 0.395, lateral: 5.1 },

  // 8..11: Fileira 3 — Caixas de Item (?) antes da rampa
  { id: 8, type: 'item', u: 0.625, lateral: -5.1 },
  { id: 9, type: 'item', u: 0.625, lateral: -1.7 },
  { id: 10, type: 'item', u: 0.625, lateral: 1.7 },
  { id: 11, type: 'item', u: 0.625, lateral: 5.1 },

  // 12..15: Fileira 4 — Caixas de Item (?) na reta final
  { id: 12, type: 'item', u: 0.875, lateral: -5.1 },
  { id: 13, type: 'item', u: 0.875, lateral: -1.7 },
  { id: 14, type: 'item', u: 0.875, lateral: 1.7 },
  { id: 15, type: 'item', u: 0.875, lateral: 5.1 },

  // 16..21: Caixas de Frutas Selvagens (+2 frutas cada) em linhas alternativas
  { id: 16, type: 'fruit', u: 0.255, lateral: -5.8 },
  { id: 17, type: 'fruit', u: 0.255, lateral: 5.8 },
  { id: 18, type: 'fruit', u: 0.495, lateral: -5.5 },
  { id: 19, type: 'fruit', u: 0.495, lateral: 5.5 },
  { id: 20, type: 'fruit', u: 0.815, lateral: -5.5 },
  { id: 21, type: 'fruit', u: 0.815, lateral: 5.5 },

  // 22..23: Caixas Multiplicadoras (x3) em 2 pontos estratégicos
  { id: 22, type: 'multiplier', u: 0.32, lateral: 6.4 },
  { id: 23, type: 'multiplier', u: 0.735, lateral: 0.0 },

  // 24..25: Caixas de Ativação (!) que disparam mecanismos na pista por 8s
  { id: 24, type: 'trigger', u: 0.205, lateral: -5.6, mechanismId: 'super_turbo' },
  { id: 25, type: 'trigger', u: 0.535, lateral: 5.4, mechanismId: 'moving_logs' },
];

export const TRACK_MECHANISMS = {
  super_turbo: {
    id: 'super_turbo',
    label: 'Super-Turbo ativado na pista!',
    emoji: '⚡',
    uStart: 0.228,
    uEnd: 0.288,
    halfWidth: 4.5,
  },
  moving_logs: {
    id: 'moving_logs',
    label: 'Barreiras móveis levantadas na pista!',
    emoji: '🪵',
    uPositions: [0.562, 0.578, 0.594],
    halfLength: 2.75,
    radius: 0.72,
    swingAmplitude: 5.3,
  },
};

function pickWeighted(entries) {
  let total = 0;
  for (let i = 0; i < entries.length; i += 1) {
    total += entries[i][1];
  }
  let roll = Math.random() * total;
  for (let i = 0; i < entries.length; i += 1) {
    roll -= entries[i][1];
    if (roll <= 0) return entries[i][0];
  }
  return entries[entries.length - 1][0];
}

/**
 * Sorteia um item balanceado pela posição relativa (rank / totalRacers).
 * Em corrida solo (totalRacers === 1), oferece mix completo para testar todos os itens.
 */
export function rollItemForPosition(rank = 1, totalRacers = 1, isMultiplier = false) {
  if (isMultiplier) {
    if (totalRacers <= 1) {
      return pickWeighted([
        ['coconut', 38],
        ['tnt', 32],
        ['mud', 30],
      ]);
    }
    const ratio = rank / totalRacers;
    if (rank <= 2 && ratio <= 0.45) {
      return pickWeighted([
        ['mud', 45],
        ['tnt', 40],
        ['coconut', 15],
      ]);
    }
    if (ratio > 0.7) {
      return pickWeighted([
        ['coconut', 70],
        ['tnt', 18],
        ['mud', 12],
      ]);
    }
    return pickWeighted([
      ['coconut', 44],
      ['tnt', 30],
      ['mud', 26],
    ]);
  }

  if (totalRacers <= 1) {
    return pickWeighted([
      ['mud', 16],
      ['tnt', 18],
      ['coconut', 20],
      ['turbo', 20],
      ['shield', 16],
      ['mask', 10],
    ]);
  }

  const ratio = rank / totalRacers;
  // 1º–2º colocados: mais defesa e armadilhas
  if (rank <= 2 && ratio <= 0.45) {
    return pickWeighted([
      ['mud', 34],
      ['tnt', 30],
      ['shield', 26],
      ['turbo', 10],
    ]);
  }
  // Últimas posições: alta chance de recuperação
  if (ratio > 0.72) {
    return pickWeighted([
      ['turbo', 34],
      ['coconut', 30],
      ['mask', 26],
      ['shield', 10],
    ]);
  }
  // Meio do pelotão: mix equilibrado
  return pickWeighted([
    ['coconut', 28],
    ['turbo', 24],
    ['shield', 22],
    ['tnt', 16],
    ['mud', 10],
  ]);
}
