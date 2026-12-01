import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

/**
 * Tournage de la vidéo de démonstration : un parcours de l'appli, écran par écran, qui enregistre une capture
 * avant chaque toucher (video/out). Les fonds de carte passent par le proxy de la machine ; le reste (serveur)
 * est simulé. Lancer : npm run build && npx playwright test -c video
 */
process.env.TZ = 'Europe/Paris';
const port = 4190;
const chrome = process.env.CHROME_PATH ?? ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => existsSync(p));
const proxy = process.env.https_proxy ?? process.env.HTTPS_PROXY;

export default defineConfig({
  testDir: '.',
  outputDir: 'out/resultats',
  timeout: 240_000,
  expect: { timeout: 20_000 },
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}/`,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    serviceWorkers: 'block',
    ignoreHTTPSErrors: true,
    ...(proxy ? { proxy: { server: proxy, bypass: '127.0.0.1,localhost' } } : {}),
    browserName: 'chromium',
    launchOptions: {
      executablePath: chrome,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
  },
  webServer: {
    command: `npx vite preview --port ${port} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${port}/`,
    cwd: join(import.meta.dirname, '..'),
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
