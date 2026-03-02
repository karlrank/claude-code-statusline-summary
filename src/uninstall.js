import fs from 'node:fs';
import * as p from '@clack/prompts';
import pc from 'picocolors';
import { getScriptPath, getSettingsPath, getCachePath } from './paths.js';
import { readSettings, writeSettings, hasStatusLine, removeStatusLine } from './settings.js';

function handleCancel() {
  p.cancel('Uninstall cancelled.');
  process.exit(0);
}

function isCancel(value) {
  if (p.isCancel(value)) {
    handleCancel();
    return true;
  }
  return false;
}

export async function uninstall() {
  p.intro(pc.bold('Uninstall Claude Code Statusline Summary'));

  const level = await p.select({
    message: 'Which installation do you want to remove?',
    options: [
      { value: 'user', label: 'User level', hint: '~/.claude/' },
      { value: 'project', label: 'Project level', hint: '.claude/' },
    ],
  });
  if (isCancel(level)) return;

  const scriptPath = getScriptPath(level);
  const settingsPath = getSettingsPath(level);
  let removedAnything = false;

  // Remove script file
  if (fs.existsSync(scriptPath)) {
    fs.unlinkSync(scriptPath);
    p.log.success(`Removed ${pc.dim(scriptPath)}`);
    removedAnything = true;
  } else {
    p.log.info(`Script not found at ${pc.dim(scriptPath)}`);
  }

  // Remove statusLine from settings.json
  if (fs.existsSync(settingsPath)) {
    const settings = readSettings(settingsPath);
    if (hasStatusLine(settings)) {
      const updated = removeStatusLine(settings);
      writeSettings(settingsPath, updated);
      p.log.success(`Removed statusLine config from ${pc.dim(settingsPath)}`);
      removedAnything = true;
    } else {
      p.log.info('No statusLine config found in settings.json');
    }
  }

  // Optionally clean up cache
  const cachePath = getCachePath();
  if (fs.existsSync(cachePath)) {
    const cleanCache = await p.confirm({
      message: `Remove summary cache directory? ${pc.dim(cachePath)}`,
      initialValue: false,
    });
    if (isCancel(cleanCache)) return;

    if (cleanCache) {
      fs.rmSync(cachePath, { recursive: true, force: true });
      p.log.success(`Removed cache directory ${pc.dim(cachePath)}`);
      removedAnything = true;
    }
  }

  if (removedAnything) {
    p.outro(pc.green('Uninstall complete. Restart Claude Code to apply changes.'));
  } else {
    p.outro('Nothing to remove.');
  }
}
