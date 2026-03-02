import fs from 'node:fs';

export function readSettings(settingsPath) {
  try {
    const raw = fs.readFileSync(settingsPath, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export function writeSettings(settingsPath, settings) {
  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n', 'utf-8');
}

export function hasStatusLine(settings) {
  return settings.statusLine != null;
}

export function getExistingCommand(settings) {
  return settings.statusLine?.command ?? null;
}

export function mergeStatusLine(settings, command) {
  return {
    ...settings,
    statusLine: {
      type: 'command',
      command,
    },
  };
}

export function removeStatusLine(settings) {
  const { statusLine, ...rest } = settings;
  return rest;
}
