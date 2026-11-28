import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Chemin de base : "/" en local ; "/asp-rail/" pour GitHub Pages (BASE_PATH=/asp-rail/).
const base = process.env.BASE_PATH ?? '/';
// Aperçu publié sur claude.ai (VITE_PREVIEW=1) : chemins relatifs, sans service worker ni dossier public.
const preview = process.env.VITE_PREVIEW === '1';

/**
 * Réglage « Taille » (Compact, Normal, Grand) : chaque taille de texte en px des feuilles de style de l'appli
 * devient calc(N px × --fs). --fs vaut 0,93, 1 ou 1,13 selon le réglage. Les champs de saisie ne descendent
 * jamais sous leur taille d'origine : sous 16 px, l'iPhone zoome tout seul en entrant dans le champ.
 */
const echelleTexte = {
  postcssPlugin: 'echelle-texte',
  Rule(rule: { selector: string; walkDecls: (prop: string, cb: (d: { value: string }) => void) => void }) {
    const champ = /input|select|textarea|field|comment|heure|search|champ/i.test(rule.selector);
    rule.walkDecls('font-size', (d) => {
      const m = /^(\d+(?:\.\d+)?)px$/.exec(d.value.trim());
      if (!m) return;
      const n = Number(m[1]);
      const fs = `calc(${n}px * var(--fs, 1))`;
      d.value = champ && n >= 16 ? `max(${n}px, ${fs})` : fs;
    });
  },
};

export default defineConfig({
  base: preview ? './' : base,
  css: { postcss: { plugins: [echelleTexte] } },
  define: { __BUILD__: JSON.stringify(new Date().toISOString()) },
  build: {
    ...(preview ? { outDir: 'dist-preview', copyPublicDir: false } : {}),
    // MapLibre seul pèse ≈ 1 Mo (290 Ko compressé) : c'est attendu, pas un oubli de découpage.
    chunkSizeWarningLimit: 1100,
    rolldownOptions: {
      output: {
        // La carte (MapLibre) et les bibliothèques à part : à chaque mise à jour de l'appli, le téléphone ne
        // retélécharge que le petit fichier de l'appli (≈ 200 Ko au lieu de 1,4 Mo).
        codeSplitting: {
          groups: [
            { name: 'maplibre', test: /node_modules[\\/]maplibre-gl/ },
            // Bibliothèques de l'écran principal seulement : le PDF (jsPDF) et l'espace admin (Supabase) restent
            // dans leurs propres morceaux, chargés à la demande.
            { name: 'vendor', test: /node_modules[\\/](react|react-dom|scheduler|pmtiles|fflate)[\\/]/ },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    // Aperçu sans service worker : module d'enregistrement vide.
    preview && {
      name: 'pwa-register-vide',
      resolveId: (id: string) => (id === 'virtual:pwa-register' ? '\0pwa-register-vide' : null),
      load: (id: string) => (id === '\0pwa-register-vide' ? 'export function registerSW() { return () => Promise.resolve(); }' : null),
    },
    !preview && VitePWA({
      registerType: 'autoUpdate',
      // Enregistrement fait dans main.tsx : l'appli se recharge seule dès qu'une nouvelle version est installée.
      injectRegister: false,
      manifest: {
        name: 'ASP Rail',
        short_name: 'ASP Rail',
        description: 'Pour l’ASP : se repérer (ligne et PK), calculer délai et distance d’annonce, placer son dispositif, réviser.',
        lang: 'fr',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f5b400',
        theme_color: '#0b1220',
        start_url: '.',
        scope: '.',
        // Android : « Partager » un PDF depuis Gmail vers ASP Rail importe le planning (public/partage-sw.js).
        share_target: {
          action: './partage-planning',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { files: [{ name: 'pdf', accept: ['application/pdf', '.pdf'] }] },
        },
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // L'appli elle-même est précachée. Les données (cases, fiches de ligne, carte des voies) sont gardées
        // par l'appli elle-même au fil de l'usage (src/lib/data.ts), même avant que le service worker soit actif.
        // Planche des dessins de signaux (rfn.json) comprise : sans elle, plus de signaux sur la carte hors réseau.
        globPatterns: ['**/*.{js,mjs,css,html,png,svg,pbf,ttf}', 'signaux/*.json'],
        // jsPDF garde à part html2canvas, DOMPurify et canvg (export HTML ou SVG) : l'appli ne s'en sert pas, inutile de les
        // mettre sur le téléphone.
        globIgnores: ['data/**', '**/html2canvas-*.js', '**/purify.es-*.js', '**/index.es-*.js'],
        // La nouvelle version prend la main tout de suite (l'appli se recharge alors toute seule).
        // Réception des PDF partagés vers l'appli (Android).
        importScripts: ['partage-sw.js'],
        clientsClaim: true,
        skipWaiting: true,
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallbackDenylist: [/\/data\//],
        runtimeCaching: [
          {
            // Fond de carte OpenFreeMap (style, tuiles, sprites).
            urlPattern: ({ url }) => url.hostname === 'tiles.openfreemap.org',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'asp-fond-plan', expiration: { maxEntries: 4000, maxAgeSeconds: 60 * 24 * 3600 } },
          },
          {
            // Photo aérienne IGN.
            urlPattern: ({ url }) => url.hostname === 'data.geopf.fr',
            handler: 'CacheFirst',
            options: { cacheName: 'asp-fond-photo', expiration: { maxEntries: 2500, maxAgeSeconds: 90 * 24 * 3600 } },
          },
        ],
      },
    }),
  ],
});
