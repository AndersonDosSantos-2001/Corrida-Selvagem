import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { SERVER_URL } from '../services/socket';

export default function ConnectionAlerts({
  isConnected,
  errorMessage,
  onDismissError,
}) {
  return (
    <>
      {errorMessage && (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            className="rounded-lg px-2 py-1 text-xs font-bold text-amber-300 hover:bg-amber-400/15"
          >
            Fechar
          </button>
        </div>
      )}

      {!isConnected && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-red-500/35 bg-red-950/35 px-4 py-3.5 text-sm text-red-200">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
          <div>
            <p className="font-bold text-red-100">Servidor LAN desconectado</p>
            <p className="mt-0.5 text-xs text-red-200/80">
              Tentando reconectar automaticamente em{' '}
              <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-amber-300">
                {SERVER_URL}
              </code>
              . Certifique-se de que o servidor Node.js está rodando no PC Host.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
