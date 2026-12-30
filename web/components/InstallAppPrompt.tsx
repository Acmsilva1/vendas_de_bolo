import { useEffect, useState } from 'react';
import { Download, Share } from 'lucide-react';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function InstallAppPrompt() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [showIosHelp, setShowIosHelp] = useState(false);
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
    return <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800" role="status">App instalado</p>;
  }

  const install = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') setInstalled(true);
      setInstallPrompt(null);
      return;
    }
    if (isIos) setShowIosHelp(value => !value);
  };

  return (
    <div className="mb-3 sm:mb-6 rounded-xl border border-pink-200 bg-white/90 px-3 py-2.5 shadow-sm sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs sm:text-sm text-slate-700">Tenha o cardápio sempre à mão no seu celular.</p>
        <button
          type="button"
          onClick={install}
          aria-expanded={isIos ? showIosHelp : undefined}
          className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-pink-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-pink-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-700"
        >
          {isIos && !installPrompt ? <Share className="h-4 w-4" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
          {isIos && !installPrompt ? 'Como instalar' : 'Baixar o app'}
        </button>
      </div>
      {isIos && showIosHelp && (
        <p className="mt-2 text-xs leading-relaxed text-slate-600" role="status">
          No Safari, toque em <Share className="mx-0.5 inline h-3.5 w-3.5" aria-label="Compartilhar" /> Compartilhar e escolha <strong>Adicionar à Tela de Início</strong>.
        </p>
      )}
      {!isIos && !installPrompt && (
        <p className="mt-1 text-[11px] text-slate-500">Se o navegador não abrir a instalação, use o menu dele e escolha “Instalar app” ou “Adicionar à tela inicial”.</p>
      )}
    </div>
  );
}
