import { useEffect, useState } from 'react';
import { Check, Download, Share } from 'lucide-react';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function InstallAppPrompt() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;

  useEffect(() => {
    if (isStandalone) {
      setInstalled(true);
      return;
    }

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [isStandalone]);

  if (installed) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-2 text-[10px] font-semibold text-emerald-700 sm:px-2 sm:text-xs" role="status">
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">App instalado</span>
      </span>
    );
  }

  const install = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') setInstalled(true);
      setInstallPrompt(null);
      return;
    }
    setShowInstallHelp(value => !value);
  };

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={install}
        title="Baixar app"
        aria-expanded={showInstallHelp}
        aria-controls="install-app-help"
        className="inline-flex min-h-8 min-w-8 justify-center items-center gap-1 rounded-lg px-1.5 py-1.5 text-[10px] font-semibold text-pink-800 transition-colors hover:bg-pink-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-700 sm:min-h-9 sm:gap-1.5 sm:px-2.5 sm:text-xs"
      >
        {isIos && !installPrompt ? <Share className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" /> : <Download className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />}
        <span className="sr-only sm:not-sr-only sm:whitespace-nowrap">Baixar app</span>
      </button>
      {showInstallHelp && !installPrompt && (
        <p id="install-app-help" className="absolute right-0 top-full z-50 mt-2 w-56 rounded-xl border border-pink-100 bg-white p-3 text-xs leading-relaxed text-slate-600 shadow-lg" role="status">
          {isIos ? (
            <>No Safari, toque em <Share className="mx-0.5 inline h-3.5 w-3.5" aria-label="Compartilhar" /> Compartilhar e escolha <strong>Adicionar à Tela de Início</strong>.</>
          ) : (
            <>Abra o menu do navegador e escolha <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.</>
          )}
        </p>
      )}
    </div>
  );
}
