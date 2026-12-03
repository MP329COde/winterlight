import { defineConfig } from '@playwright/test';

const port = Number(process.env.PLAYWRIGHT_PORT ?? 49187);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PLAYWRIGHT_PORT invalide');

export default defineConfig({
  testDir: './e2e',
  // Le rendu photoréaliste (PBR, IBL, post-traitement) est émulé sur CPU par SwiftShader :
  // la compilation des shaders et les premières images sont nettement plus lentes que sur GPU.
  timeout: process.env.CI ? 240000 : 120000,
  // Rendu logiciel sur machine partagée : un test sur dix échoue au hasard du chargement.
  retries: process.env.CI ? 1 : 0,
  // En CI, chaque test est réparti individuellement entre les machines (app.spec.js à lui seul en compte 37).
  fullyParallel: !!process.env.CI,
  expect: { timeout: 20000 },
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    browserName: 'chromium',
    launchOptions: {
      ...(process.env.PLAYWRIGHT_CHROME ? { executablePath: process.env.PLAYWRIGHT_CHROME } : {}),
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    }
  },
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    env: { WINTERLIGHT_E2E: '1' },
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false
  }
});
