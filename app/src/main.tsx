import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Root } from './access/Root';
import './styles.css';
import './asp/asp.css';
import './design.css';
import './responsive.css';
import './ux-tabs.css';
import './saas/saas.css';
import './saas/terrain.css';
import { registerSW } from 'virtual:pwa-register';
import { captureInstallPrompt } from './lib/install';
import { updateReady } from './lib/update';
import { fitStandaloneHeight } from './lib/viewport';
import { appliquerTaille, lireTaille } from './lib/taille';
import { ApercuPdf } from './components/ApercuPdf';

// Taille du texte et des boutons (Compact, Normal, Grand) : avant le premier affichage.
appliquerTaille(lireTaille(), false);
captureInstallPrompt();
// iPhone, appli installée : pas de bande vide en bas de l'écran.
fitStandaloneHeight();

// Mise à jour de l'appli : dès qu'une nouvelle version est publiée, elle s'installe ; la page se recharge
// quand elle est au repos (jamais pendant un suivi du PK). On vérifie à l'ouverture, au retour et toutes les 30 min.
registerSW({
  immediate: true,
  onNeedReload: updateReady,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) void reg.update().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', check);
    setInterval(check, 30 * 60 * 1000);
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
    <ApercuPdf />
  </StrictMode>,
);
