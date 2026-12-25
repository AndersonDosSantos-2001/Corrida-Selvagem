import { useMemo } from 'react';
import { Check, Cpu, Eye, Gauge, SlidersHorizontal, X } from 'lucide-react';
import {
  QUALITY_MODE_OPTIONS,
  detectHardwareProfile,
  getTierConfig,
} from '../game/QualityManager';

export default function SettingsModal({
  isOpen,
  qualityMode,
  disableBlur,
  onChangeQualityMode,
  onToggleDisableBlur,
  onClose,
}) {
  const hardware = useMemo(() => (isOpen ? detectHardwareProfile() : null), [isOpen]);

  if (!isOpen) return null;

  const detectedTier = hardware
    ? getTierConfig(hardware.recommendedTier, null, disableBlur)
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-emerald-500/30 bg-[#081410] p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-black text-white">Configurações</h2>
              <p className="text-xs text-stone-400">
                Ajustes locais salvos automaticamente neste dispositivo
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-stone-900/80 text-stone-300 transition hover:border-amber-400/40 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5">
          {/* Toggle: Desativar Efeito Blur (Nitidez Máxima) */}
          <div className="rounded-2xl border border-emerald-400/30 bg-stone-900/85 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Eye className="h-4 w-4 text-amber-400" />
                  <span className="text-sm font-black text-white">
                    Desativar Efeito Blur (Nitidez Máxima)
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-stone-400">
                  Remove blur de toda a interface, desliga a redução automática de resolução (DRS),
                  ativa filtragem anisotrópica no asfalto e desliga a neblina do horizonte.
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={disableBlur}
                onClick={() => onToggleDisableBlur(!disableBlur)}
                className={`relative mt-0.5 inline-flex h-7 w-13 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                  disableBlur
                    ? 'border-emerald-400 bg-emerald-500'
                    : 'border-white/20 bg-stone-800'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    disableBlur ? 'translate-x-6.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Qualidade Gráfica */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-stone-300 uppercase">
                <Gauge className="h-4 w-4 text-emerald-400" />
                Qualidade Gráfica 3D
              </span>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                Salvo no aparelho
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {QUALITY_MODE_OPTIONS.map((option) => {
                const isSelected = qualityMode === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => onChangeQualityMode(option.id)}
                    className={`flex cursor-pointer flex-col items-start rounded-2xl border p-3.5 text-left transition-all active:scale-[0.98] ${
                      isSelected
                        ? 'border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/40'
                        : 'border-white/10 bg-stone-900/70 hover:border-emerald-400/40 hover:bg-stone-900'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-black text-white">{option.label}</span>
                      {isSelected && (
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-stone-950">
                          <Check className="h-3 w-3" strokeWidth={3} />
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-stone-400">
                      {option.desc}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Diagnóstico discreto do dispositivo */}
            {hardware && detectedTier && (
              <div className="rounded-2xl border border-white/10 bg-stone-900/75 p-3.5 text-xs text-stone-300">
                <div className="flex items-center gap-2 font-bold text-emerald-300">
                  <Cpu className="h-4 w-4 shrink-0" />
                  <span>
                    Perfil sugerido no modo Auto: {detectedTier.displayName} (
                    {detectedTier.shortLabel} {detectedTier.initialPixelRatio}x)
                  </span>
                </div>
                <p className="mt-1 truncate text-[11px] text-stone-400">
                  GPU: {hardware.gpuName || 'WebGL Padrão'} • {hardware.cores} núcleos
                  {hardware.deviceMemory ? ` • ~${hardware.deviceMemory} GB RAM` : ''}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 px-5 py-2.5 text-xs font-black tracking-wide text-stone-950 transition hover:brightness-110 active:scale-95"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
}
