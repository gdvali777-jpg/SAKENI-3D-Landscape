import { defineConfig } from '@playwright/test';

// PR gate. Four widths only: desktop, the 768 phone/tablet edge, and the two phone widths.
const chrome = process.env.PLAYWRIGHT_CHROME;
const viewports = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 768, height: 1024 },
  '390': { width: 390, height: 844 },
  '360': { width: 360, height: 800 },
};

export default defineConfig({
  testDir: 'tests/smoke',
  timeout: 90_000,
  expect: { timeout: 12_000 },
  fullyParallel: true,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5199',
    launchOptions: {
      ...(chrome ? { executablePath: chrome } : {}),
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
  },
  projects: Object.entries(viewports).map(([name, viewport]) => ({
    name,
    use: {
      viewport,
      hasTouch: viewport.width <= 768,
      isMobile: viewport.width <= 768,
    },
  })),
  webServer: {
    command: 'npx vite --port 5199 --strictPort',
    url: 'http://localhost:5199/',
    reuseExistingServer: !process.env.CI,
  },
});
