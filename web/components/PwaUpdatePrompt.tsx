import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { APP_VERSION } from '../version';

export function PwaUpdatePrompt() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updating, setUpdating] = useState(false);
  const reloadAfterControllerChange = useRef(false);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    let registration: ServiceWorkerRegistration | null = null;
    let installingWorker: ServiceWorker | null = null;
    let updateCheck: ReturnType<typeof setInterval> | null = null;

    const revealWaitingWorker = () => {
      if (registration?.waiting && navigator.serviceWorker.controller) {
        setUpdateAvailable(true);
      }
    };

    const watchInstallingWorker = () => {
      installingWorker?.removeEventListener('statechange', revealWaitingWorker);
      installingWorker = registration?.installing ?? null;
      installingWorker?.addEventListener('statechange', revealWaitingWorker);
    };

    const reloadAfterUpdate = () => {
      if (!reloadAfterControllerChange.current) return;
      reloadAfterControllerChange.current = false;
      window.location.reload();
    };

    let lastUpdateCheck = 0;
    const checkForUpdates = () => {
      if (!registration || document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (lastUpdateCheck && now >= lastUpdateCheck && now - lastUpdateCheck < 60_000) return;
      lastUpdateCheck = now;
      void registration.update().catch(() => undefined);
    };

    const checkOnVisibilityChange = () => {
      if (document.visibilityState === 'visible') checkForUpdates();
    };

    let cancelled = false;
    navigator.serviceWorker.addEventListener('controllerchange', reloadAfterUpdate);
    document.addEventListener('visibilitychange', checkOnVisibilityChange);
    window.addEventListener('focus', checkForUpdates);

    void navigator.serviceWorker.ready.then(readyRegistration => {
      if (cancelled) return;
      registration = readyRegistration;
      registration.addEventListener('updatefound', watchInstallingWorker);
      watchInstallingWorker();
      revealWaitingWorker();
      checkForUpdates();
      updateCheck = setInterval(checkForUpdates, 5 * 60 * 1000);
    }).catch(() => undefined);

    return () => {
      cancelled = true;
      if (updateCheck) clearInterval(updateCheck);
      document.removeEventListener('visibilitychange', checkOnVisibilityChange);
      window.removeEventListener('focus', checkForUpdates);
      navigator.serviceWorker.removeEventListener('controllerchange', reloadAfterUpdate);
      registration?.removeEventListener('updatefound', watchInstallingWorker);
      installingWorker?.removeEventListener('statechange', revealWaitingWorker);
    };
  }, []);

  if (!updateAvailable) return null;

  const applyUpdate = () => {
    const waitingWorker = navigator.serviceWorker.controller
      ? navigator.serviceWorker.getRegistration().then(reg => reg?.waiting ?? null)
      : Promise.resolve(null);

    setUpdating(true);
    void waitingWorker.then(worker => {
      if (!worker) {
        setUpdateAvailable(false);
        setUpdating(false);
        return;
      }
      reloadAfterControllerChange.current = true;
      worker.postMessage({ type: 'SKIP_WAITING' });
    }).catch(() => setUpdating(false));
  };

  return (
    <section
      className="fixed inset-x-3 bottom-3 z-[100] mx-auto flex max-w-lg items-center justify-between gap-3 rounded-xl border border-pink-200 bg-white px-4 py-3 shadow-xl sm:inset-x-auto sm:bottom-5"
      role="status"
      aria-live="polite"
      aria-label="Atualização do aplicativo disponível"
    >
      <p className="text-sm leading-snug text-slate-700">
        <strong className="block text-slate-900">Nova versão v{APP_VERSION} disponível</strong>
        Atualize para receber as melhorias e novos recursos.
      </p>
      <button
        type="button"
        onClick={applyUpdate}
        disabled={updating}
        className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg bg-pink-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-pink-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-700 disabled:cursor-wait disabled:opacity-70"
      >
        <RefreshCw className={`h-4 w-4 ${updating ? 'animate-spin' : ''}`} aria-hidden="true" />
        {updating ? 'Atualizando…' : 'Atualizar agora'}
      </button>
    </section>
  );
}
