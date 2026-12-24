// Minimal fake of firebase/app for integration tests.

const apps = [];

export function initializeApp(config = {}, name = '[DEFAULT]') {
  const app = { name, options: config };
  apps.push(app);
  return app;
}

export function getApps() {
  return apps.slice();
}

export function getApp() {
  if (apps.length === 0) {
    throw new Error('No Firebase app initialized');
  }
  return apps[0];
}

export function __resetFakeApp() {
  apps.length = 0;
}
