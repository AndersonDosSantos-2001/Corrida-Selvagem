import { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Network, QrCode } from 'lucide-react';

export default function QrCodeCard({ networkInfo, onCopyError }) {
  const [selectedIp, setSelectedIp] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const ipOptions = useMemo(() => {
    if (networkInfo?.interfaces?.length > 0) {
      return networkInfo.interfaces;
    }
    return (networkInfo?.ips || []).map((address) => ({
      address,
      name: 'Rede Local',
      isVirtual: false,
    }));
  }, [networkInfo]);

  const effectiveIp = useMemo(() => {
    if (selectedIp && networkInfo?.ips?.includes(selectedIp)) {
      return selectedIp;
    }
    return (
      networkInfo?.primaryIp ||
      networkInfo?.ips?.[0] ||
      window.location.hostname ||
      'localhost'
    );
  }, [selectedIp, networkInfo]);

  const qrUrl = `http://${effectiveIp}:${networkInfo?.clientPort || 5173}`;

  const handleCopyUrl = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(qrUrl);
      } else {
        const input = document.createElement('input');
        input.value = qrUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      onCopyError?.('Copie manualmente o link exibido abaixo do QR Code.');
    }
  };

  return (
    <section className="rounded-3xl border border-amber-500/25 bg-stone-950/80 p-5 shadow-xl backdrop-blur-sm sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black text-white">
            <QrCode className="h-5 w-5 text-amber-400" />
            Parear Celulares (Wi-Fi)
          </h2>
          <p className="text-xs text-stone-400">
            Escaneie com a câmera do celular na mesma rede Wi-Fi.
          </p>
        </div>
        <Network className="h-5 w-5 text-emerald-400" />
      </div>

      {/* Seletor automático de IP caso múltiplos IPs locais sejam detectados */}
      {ipOptions.length > 1 && (
        <div className="mb-4">
          <label
            htmlFor="lan-ip-select"
            className="mb-1.5 block text-[11px] font-bold tracking-wider text-stone-400 uppercase"
          >
            Interface de Rede Local ({ipOptions.length} IPs detectados)
          </label>
          <select
            id="lan-ip-select"
            value={effectiveIp}
            onChange={(e) => setSelectedIp(e.target.value)}
            className="w-full rounded-xl border border-emerald-500/30 bg-stone-900 px-3 py-2 text-xs font-semibold text-stone-100 outline-none focus:border-amber-400"
          >
            {ipOptions.map((iface) => (
              <option key={iface.address} value={iface.address}>
                {iface.address} — {iface.name}
                {iface.isVirtual ? ' (Virtual)' : ''}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="flex flex-col items-center gap-4 rounded-2xl border border-white/10 bg-stone-900/70 p-4 sm:flex-row">
        <div className="shrink-0 rounded-2xl bg-white p-3 shadow-lg ring-4 ring-amber-400/20">
          <QRCodeSVG
            value={qrUrl}
            size={148}
            bgColor="#ffffff"
            fgColor="#050d0a"
            level="M"
          />
        </div>

        <div className="w-full min-w-0 space-y-2.5 text-center sm:text-left">
          <span className="inline-block rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
            Mesma rede Wi-Fi / LAN
          </span>
          <div>
            <p className="text-[11px] font-semibold text-stone-400">
              Endereço para abrir no navegador:
            </p>
            <p className="mt-1 break-all rounded-xl border border-white/10 bg-black/50 px-3 py-2 font-mono text-xs font-bold text-amber-300">
              {qrUrl}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyUrl}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/10 px-3 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-400/20 sm:w-auto"
          >
            {copiedUrl ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                Link copiado!
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copiar endereço
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
