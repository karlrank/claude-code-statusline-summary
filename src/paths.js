import path from 'node:path';
import os from 'node:os';

const SCRIPT_FILENAME = 'statusline-command.sh';
const SETTINGS_FILENAME = 'settings.json';
const CACHE_DIR_NAME = 'statusline-cache';

export function getClaudeDir(level) {
  if (level === 'user') {
    return path.join(os.homedir(), '.claude');
  }
  return path.join(process.cwd(), '.claude');
}

export function getScriptPath(level) {
  return path.join(getClaudeDir(level), SCRIPT_FILENAME);
}

export function getSettingsPath(level) {
  return path.join(getClaudeDir(level), SETTINGS_FILENAME);
}

export function getCachePath() {
  return path.join(os.homedir(), '.claude', CACHE_DIR_NAME);
}

export function getStatusLineCommand(level) {
  if (level === 'user') {
    return `bash ~/.claude/${SCRIPT_FILENAME}`;
  }
  return `bash .claude/${SCRIPT_FILENAME}`;
}
