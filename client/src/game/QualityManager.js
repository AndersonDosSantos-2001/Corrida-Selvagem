import { detectTouchDevice } from './InputManager.js';

export const QUALITY_STORAGE_KEY = 'cs_graphics_quality';
export const DISABLE_BLUR_STORAGE_KEY = 'cs_disable_blur';
export const VALID_QUALITY_MODES = ['auto', 'high', 'medium', 'low'];

export const QUALITY_MODE_OPTIONS = [
  {
    id: 'auto',
    label: 'Auto',
    desc: 'Detecta o hardware e ajusta resolução física/detalhes mantendo o jogo nítido e fluido.',
  },
  {
    id: 'high',
    label: 'Alto',
    desc: 'Alvo 1080p, antialias, sombras reais (1024px), horizonte amplo e 100% do cenário. Ideal para PC.',
  },
  {
    id: 'medium',
    label: 'Médio',
    desc: 'Alvo 640p nítido, antialias, Blob Shadow leve e 80% do cenário. Ideal para celulares intermediários.',
  },
  {
    id: 'low',
    label: 'Baixo',
    desc: 'Alvo 480p nítido (mín. 450p), sem antialias, Blob Shadow leve e 55% do cenário. Ideal para celulares de entrada.',
  },
];

const LOW_END_GPU_PATTERN =
  /(powervr|mali-t|mali-4|mali-g31|mali-g51|mali-g52|adreno\s*(?:\(tm\)\s*)?50\d|adreno\s*(?:\(tm\)\s*)?610|adreno\s*(?:\(tm\)\s*)?[34]\d\d|videocore|tegra\s*3|swiftshader|llvmpipe)/i;

const MID_MOBILE_GPU_PATTERN =
  /(mali-g57|mali-g68|mali-g7\d|mali-g8\d|adreno\s*(?:\(tm\)\s*)?61[89]|adreno\s*(?:\(tm\)\s*)?6[2-9]\d|adreno\s*(?:\(tm\)\s*)?7\d\d|apple\s*gpu|immortalis|xclipse)/i;

const DRS_WINDOW_MS = 3000;
const DRS_LOW_FPS = 38;
const DRS_HIGH_FPS = 56;
const DRS_HEIGHT_STEP_DOWN = 70;
const DRS_HEIGHT_STEP_UP = 45;
const MIN_PHYSICAL_HEIGHT = 450;

export function getSavedQualityMode() {
  if (typeof window === 'undefined') return 'auto';
  try {
    const saved = window.localStorage.getItem(QUALITY_STORAGE_KEY);
    return VALID_QUALITY_MODES.includes(saved) ? saved : 'auto';
  } catch {
    return 'auto';
  }
}

export function setSavedQualityMode(mode) {
  const safeMode = VALID_QUALITY_MODES.includes(mode) ? mode : 'auto';
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(QUALITY_STORAGE_KEY, safeMode);
    } catch {
      // Ignora indisponibilidade de localStorage
    }
  }
  return safeMode;
}

export function applyDisableBlurClass(enabled) {
  if (typeof document === 'undefined' || !document.documentElement?.classList) return;
  document.documentElement.classList.toggle('no-blur-mode', Boolean(enabled));
}

export function getSavedDisableBlur() {
  if (typeof window === 'undefined') return true;
  try {
    const saved = window.localStorage.getItem(DISABLE_BLUR_STORAGE_KEY);
    if (saved === 'false') return false;
    return true; // Padrão true para iniciar sempre com nitidez máxima
  } catch {
    return true;
  }
}

export function setSavedDisableBlur(enabled) {
  const value = Boolean(enabled);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DISABLE_BLUR_STORAGE_KEY, value ? 'true' : 'false');
    } catch {
      // Ignora indisponibilidade de localStorage
    }
  }
  applyDisableBlurClass(value);
  return value;
}

export function isMobileDevice() {
  return detectTouchDevice();
}

let cachedGpuRenderer = null;

export function probeGpuRenderer(existingGl = null) {
  if (cachedGpuRenderer !== null && !existingGl) return cachedGpuRenderer;

  let gl = existingGl;
  let tempCanvas = null;

  try {
    if (!gl && typeof document !== 'undefined') {
      tempCanvas = document.createElement('canvas');
      gl =
        tempCanvas.getContext('webgl2', { powerPreference: 'high-performance' }) ||
        tempCanvas.getContext('webgl', { powerPreference: 'high-performance' });
    }
    if (!gl) return '';

    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = debugExt
      ? gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);

    cachedGpuRenderer = String(rendererStr || '').trim();
    return cachedGpuRenderer;
  } catch {
    return '';
  } finally {
    if (tempCanvas && gl) {
      try {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {
        // Ignora
      }
    }
  }
}

export function detectHardwareProfile(existingGl = null) {
  const mobile = isMobileDevice();
  const gpuName = probeGpuRenderer(existingGl);
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  const deviceMemory =
    typeof navigator !== 'undefined' && typeof navigator.deviceMemory === 'number'
      ? navigator.deviceMemory
      : null;

  let recommendedTier = 'high';

  if (LOW_END_GPU_PATTERN.test(gpuName)) {
    recommendedTier = 'low';
  } else if (mobile) {
    if (deviceMemory !== null && deviceMemory <= 4) {
      recommendedTier = 'low';
    } else if (MID_MOBILE_GPU_PATTERN.test(gpuName)) {
      recommendedTier = 'medium';
    } else if (cores <= 4) {
      recommendedTier = 'low';
    } else {
      recommendedTier = 'medium';
    }
  } else if (cores <= 2) {
    recommendedTier = 'medium';
  } else {
    recommendedTier = 'high';
  }

  return {
    mobile,
    gpuName,
    cores,
    deviceMemory,
    recommendedTier,
  };
}

export function getViewportBaseHeight(viewportHeight = null) {
  if (typeof viewportHeight === 'number' && viewportHeight > 0) {
    return Math.max(320, viewportHeight);
  }
  if (typeof window === 'undefined') return 720;
  const shortSide = Math.min(window.innerWidth || 720, window.innerHeight || 720);
  return Math.max(320, isMobileDevice() ? shortSide : window.innerHeight || 720);
}

/**
 * Calcula o pixelRatio ideal a partir da altura física alvo (ex: 1080p, 640p, 480p).
 * Quando disableBlur está ativo, garante pixelRatio nítido (mín. min(dpr, 1.5) no mobile e nativo no PC).
 */
export function computePixelRatioForHeight(
  targetHeight,
  viewportHeight = null,
  maxDprCap = 2.0,
  disableBlur = false
) {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const maxAllowed = Math.min(dpr, maxDprCap);

  if (disableBlur) {
    const mobile = isMobileDevice();
    const sharpFloor = mobile ? Math.min(dpr, 1.5) : maxAllowed;
    const baseHeight = getViewportBaseHeight(viewportHeight);
    const desired = Math.max(MIN_PHYSICAL_HEIGHT, targetHeight) / baseHeight;
    const clamped = Math.min(maxAllowed, Math.max(sharpFloor, desired));
    return Number(clamped.toFixed(2));
  }

  const baseHeight = getViewportBaseHeight(viewportHeight);
  const safeTarget = Math.max(MIN_PHYSICAL_HEIGHT, targetHeight);
  const desired = safeTarget / baseHeight;
  const clamped = Math.min(maxAllowed, Math.max(0.5, desired));
  return Number(clamped.toFixed(2));
}

export function getTierConfig(tier, viewportHeight = null, disableBlur = false) {
  if (tier === 'low') {
    const targetHeight = 480;
    return {
      tier: 'low',
      shortLabel: 'LOW',
      displayName: 'Baixo',
      targetHeight,
      minTargetHeight: MIN_PHYSICAL_HEIGHT,
      maxDprCap: 2.0,
      initialPixelRatio: computePixelRatioForHeight(targetHeight, viewportHeight, 2.0, disableBlur),
      antialias: false,
      shadows: false,
      shadowMapSize: 0,
      cameraFar: disableBlur ? 420 : 200,
      fogNear: 64,
      fogFar: 192,
      propDensity: 0.55,
      trackSamples: 180,
      wheelSegments: 8,
      sphereSegments: 6,
      showSecondaryProps: true,
    };
  }

  if (tier === 'medium') {
    const targetHeight = 640;
    return {
      tier: 'medium',
      shortLabel: 'MED',
      displayName: 'Médio',
      targetHeight,
      minTargetHeight: MIN_PHYSICAL_HEIGHT,
      maxDprCap: 2.0,
      initialPixelRatio: computePixelRatioForHeight(targetHeight, viewportHeight, 2.0, disableBlur),
      antialias: true,
      shadows: false,
      shadowMapSize: 0,
      cameraFar: disableBlur ? 440 : 280,
      fogNear: 90,
      fogFar: 268,
      propDensity: 0.8,
      trackSamples: 220,
      wheelSegments: 10,
      sphereSegments: 8,
      showSecondaryProps: true,
    };
  }

  // Perfil Alto
  const targetHeight = 1080;
  return {
    tier: 'high',
    shortLabel: 'HIGH',
    displayName: 'Alto',
    targetHeight,
    minTargetHeight: 640,
    maxDprCap: 2.0,
    initialPixelRatio: computePixelRatioForHeight(targetHeight, viewportHeight, 2.0, disableBlur),
    antialias: true,
    shadows: true,
    shadowMapSize: 1024,
    cameraFar: disableBlur ? 480 : 420,
    fogNear: 120,
    fogFar: 400,
    propDensity: 1.0,
    trackSamples: 260,
    wheelSegments: 12,
    sphereSegments: 10,
    showSecondaryProps: true,
  };
}

export class QualityManager {
  constructor(
    mode = getSavedQualityMode(),
    viewportHeight = null,
    disableBlur = getSavedDisableBlur()
  ) {
    this.mode = VALID_QUALITY_MODES.includes(mode) ? mode : 'auto';
    this.viewportHeight = viewportHeight;
    this.disableBlur = Boolean(disableBlur);
    this.hardware = detectHardwareProfile();
    this.activeTier = this.mode === 'auto' ? this.hardware.recommendedTier : this.mode;
    this.config = getTierConfig(this.activeTier, this.viewportHeight, this.disableBlur);
    this.currentTargetHeight = this.config.targetHeight;
    this.pixelRatio = computePixelRatioForHeight(
      this.currentTargetHeight,
      this.viewportHeight,
      this.config.maxDprCap,
      this.disableBlur
    );

    // DRS desativado quando o Modo Nitidez Máxima (disableBlur) está ligado
    this.drsEnabled = this.mode === 'auto' && !this.disableBlur;
    this.windowFrames = 0;
    this.windowElapsedMs = 0;
    this.consecutiveLowWindows = 0;
    this.consecutiveHighWindows = 0;

    // Objeto reutilizável para Zero-Allocation no loop 60 FPS
    this._drsResult = {
      changed: false,
      tierChanged: false,
      pixelRatio: this.pixelRatio,
      config: this.config,
    };
  }

  refineWithWebGLContext(gl) {
    if (!gl || this.hardware.gpuName) return;
    const refined = detectHardwareProfile(gl);
    this.hardware = refined;
    if (this.mode === 'auto' && refined.recommendedTier !== this.activeTier) {
      this._applyTier(refined.recommendedTier);
    }
  }

  updateViewport(viewportHeight = null) {
    this.viewportHeight = viewportHeight;
    this.pixelRatio = computePixelRatioForHeight(
      this.currentTargetHeight,
      this.viewportHeight,
      this.config.maxDprCap,
      this.disableBlur
    );
    return this.pixelRatio;
  }

  _applyTier(nextTier) {
    this.activeTier = nextTier;
    this.config = getTierConfig(nextTier, this.viewportHeight, this.disableBlur);
    this.currentTargetHeight = Math.max(
      MIN_PHYSICAL_HEIGHT,
      Math.min(this.currentTargetHeight, this.config.targetHeight)
    );
    this.pixelRatio = computePixelRatioForHeight(
      this.currentTargetHeight,
      this.viewportHeight,
      this.config.maxDprCap,
      this.disableBlur
    );
  }

  /**
   * Monitora janelas de 3 segundos no modo auto (quando disableBlur está desligado).
   */
  recordFrame(dtSeconds) {
    const out = this._drsResult;
    out.changed = false;
    out.tierChanged = false;

    if (!this.drsEnabled) return out;

    this.windowFrames += 1;
    this.windowElapsedMs += dtSeconds * 1000;

    if (this.windowElapsedMs < DRS_WINDOW_MS) {
      return out;
    }

    const avgFps = (this.windowFrames * 1000) / this.windowElapsedMs;
    this.windowFrames = 0;
    this.windowElapsedMs = 0;

    if (avgFps < DRS_LOW_FPS) {
      this.consecutiveLowWindows += 1;
      this.consecutiveHighWindows = 0;

      if (this.consecutiveLowWindows >= 2) {
        this.consecutiveLowWindows = 0;

        const nextHeight = Math.max(
          MIN_PHYSICAL_HEIGHT,
          this.currentTargetHeight - DRS_HEIGHT_STEP_DOWN
        );
        const nextScale = computePixelRatioForHeight(
          nextHeight,
          this.viewportHeight,
          this.config.maxDprCap,
          false
        );

        if (nextHeight < this.currentTargetHeight) {
          this.currentTargetHeight = nextHeight;
          if (Math.abs(nextScale - this.pixelRatio) > 0.01) {
            this.pixelRatio = nextScale;
            out.changed = true;
          }
        }

        if (this.activeTier === 'high' && this.currentTargetHeight <= 720) {
          this._applyTier('medium');
          out.changed = true;
          out.tierChanged = true;
        } else if (this.activeTier === 'medium' && this.currentTargetHeight <= 500) {
          this._applyTier('low');
          out.changed = true;
          out.tierChanged = true;
        } else if (!out.changed && this.activeTier !== 'low') {
          this._applyTier(this.activeTier === 'high' ? 'medium' : 'low');
          out.changed = true;
          out.tierChanged = true;
        }
      }
    } else if (avgFps > DRS_HIGH_FPS) {
      this.consecutiveHighWindows += 1;
      this.consecutiveLowWindows = 0;

      if (this.consecutiveHighWindows >= 3) {
        this.consecutiveHighWindows = 0;
        const ceilingHeight = this.config.targetHeight;
        if (this.currentTargetHeight < ceilingHeight) {
          this.currentTargetHeight = Math.min(
            ceilingHeight,
            this.currentTargetHeight + DRS_HEIGHT_STEP_UP
          );
          const nextScale = computePixelRatioForHeight(
            this.currentTargetHeight,
            this.viewportHeight,
            this.config.maxDprCap,
            false
          );
          if (Math.abs(nextScale - this.pixelRatio) > 0.01) {
            this.pixelRatio = nextScale;
            out.changed = true;
          }
        }
      }
    } else {
      this.consecutiveLowWindows = 0;
      this.consecutiveHighWindows = 0;
    }

    out.pixelRatio = this.pixelRatio;
    out.config = this.config;
    return out;
  }

  getResolutionScale() {
    return Number(this.pixelRatio.toFixed(2));
  }

  getShortTierLabel() {
    return this.config.shortLabel;
  }
}
