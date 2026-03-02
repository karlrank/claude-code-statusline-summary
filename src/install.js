import fs from 'node:fs';
import * as p from '@clack/prompts';
import pc from 'picocolors';
import { runChecks } from './checks.js';
import { getClaudeDir, getScriptPath, getSettingsPath, getStatusLineCommand } from './paths.js';
import { readSettings, writeSettings, hasStatusLine, getExistingCommand, mergeStatusLine } from './settings.js';
import { generateScript, DEFAULTS } from './template.js';

function handleCancel() {
  p.cancel('Installation cancelled.');
  process.exit(0);
}

function isCancel(value) {
  if (p.isCancel(value)) {
    handleCancel();
    return true;
  }
  return false;
}

export async function install() {
  p.intro(pc.bold('Claude Code Statusline Summary'));

  // Step 1: Dependency checks
  const checks = runChecks();
  for (const check of checks) {
    if (check.found) {
      p.log.success(`${pc.green('Found')} ${check.name}`);
    } else if (check.required) {
      p.log.error(`${pc.red('Missing')} ${check.name} (required) - Install: ${pc.dim(check.installHint)}`);
    } else {
      p.log.warn(`${pc.yellow('Missing')} ${check.name} (optional, needed for AI summaries) - Install: ${pc.dim(check.installHint)}`);
    }
  }

  const missingRequired = checks.filter((c) => c.required && !c.found);
  if (missingRequired.length > 0) {
    p.log.error('Install required dependencies before continuing.');
    p.outro(pc.red('Installation aborted.'));
    process.exit(1);
  }

  // Step 2: Install level
  const level = await p.select({
    message: 'Where should the statusline be installed?',
    options: [
      { value: 'user', label: 'User level', hint: '~/.claude/ - applies to all projects' },
      { value: 'project', label: 'Project level', hint: '.claude/ - applies to current project only' },
    ],
  });
  if (isCancel(level)) return;

  // Step 3: Feature selection via multi-select
  const claudeFound = checks.find((c) => c.name === 'claude')?.found ?? false;

  const features = await p.multiselect({
    message: 'Which segments should the statusline show?',
    options: [
      { value: 'summary', label: 'AI session summary', hint: claudeFound ? 'Uses Claude to describe your current task' : 'Requires claude CLI (not found)' },
      { value: 'context', label: 'Context usage %', hint: 'How much of the context window is used' },
      { value: 'cost', label: 'Session cost', hint: 'Running cost in USD' },
      { value: 'gitDiff', label: 'Git diff stats', hint: 'Lines added/removed vs HEAD' },
      { value: 'model', label: 'Model name', hint: 'Which Claude model is active' },
      { value: 'duration', label: 'Session duration', hint: 'Elapsed time since session start' },
    ],
    initialValues: ['summary', 'context', 'cost', 'gitDiff'],
    required: true,
  });
  if (isCancel(features)) return;

  const config = {
    summaryEnabled: features.includes('summary'),
    summaryModel: DEFAULTS.summaryModel,
    summaryMaxLength: DEFAULTS.summaryMaxLength,
    refreshFirstN: DEFAULTS.refreshFirstN,
    refreshInterval: DEFAULTS.refreshInterval,
    cacheMaxAgeDays: DEFAULTS.cacheMaxAgeDays,
    contextEnabled: features.includes('context'),
    costEnabled: features.includes('cost'),
    gitDiffEnabled: features.includes('gitDiff'),
    modelEnabled: features.includes('model'),
    durationEnabled: features.includes('duration'),
  };

  // Step 4: Per-feature configuration for AI summary
  if (config.summaryEnabled) {
    if (!claudeFound) {
      p.log.warn('Claude CLI not found. AI summaries will not work until it is installed.');
    }

    const summaryModel = await p.select({
      message: 'Which model should generate summaries?',
      options: [
        { value: 'sonnet', label: 'Sonnet', hint: 'Good balance of speed and quality (recommended)' },
        { value: 'haiku', label: 'Haiku', hint: 'Fastest and cheapest' },
        { value: 'opus', label: 'Opus', hint: 'Highest quality, slowest' },
      ],
    });
    if (isCancel(summaryModel)) return;
    config.summaryModel = summaryModel;

    const wantAdvanced = await p.confirm({
      message: 'Configure advanced summary settings?',
      initialValue: false,
    });
    if (isCancel(wantAdvanced)) return;

    if (wantAdvanced) {
      const summaryMaxLength = await p.text({
        message: 'Max summary length (characters)?',
        initialValue: String(DEFAULTS.summaryMaxLength),
        validate: (v) => {
          const n = parseInt(v, 10);
          if (isNaN(n) || n < 20 || n > 200) return 'Enter a number between 20 and 200';
        },
      });
      if (isCancel(summaryMaxLength)) return;
      config.summaryMaxLength = parseInt(summaryMaxLength, 10);

      const refreshFirstN = await p.text({
        message: 'Refresh on every message for the first N messages?',
        initialValue: String(DEFAULTS.refreshFirstN),
        validate: (v) => {
          const n = parseInt(v, 10);
          if (isNaN(n) || n < 1 || n > 20) return 'Enter a number between 1 and 20';
        },
      });
      if (isCancel(refreshFirstN)) return;
      config.refreshFirstN = parseInt(refreshFirstN, 10);

      const refreshInterval = await p.text({
        message: 'After that, refresh every N messages?',
        initialValue: String(DEFAULTS.refreshInterval),
        validate: (v) => {
          const n = parseInt(v, 10);
          if (isNaN(n) || n < 1 || n > 50) return 'Enter a number between 1 and 50';
        },
      });
      if (isCancel(refreshInterval)) return;
      config.refreshInterval = parseInt(refreshInterval, 10);

      const cacheMaxAgeDays = await p.text({
        message: 'Remove cached summaries older than N days?',
        initialValue: String(DEFAULTS.cacheMaxAgeDays),
        validate: (v) => {
          const n = parseInt(v, 10);
          if (isNaN(n) || n < 1 || n > 90) return 'Enter a number between 1 and 90';
        },
      });
      if (isCancel(cacheMaxAgeDays)) return;
      config.cacheMaxAgeDays = parseInt(cacheMaxAgeDays, 10);
    }
  }

  // Step 5: Check for existing installation
  const scriptPath = getScriptPath(level);
  const settingsPath = getSettingsPath(level);

  if (fs.existsSync(scriptPath)) {
    const overwrite = await p.confirm({
      message: `Script already exists at ${pc.dim(scriptPath)}. Overwrite?`,
      initialValue: true,
    });
    if (isCancel(overwrite)) return;
    if (!overwrite) {
      p.log.info('Keeping existing script.');
      p.outro('Installation skipped.');
      return;
    }
  }

  // Step 6: Generate and install
  const s = p.spinner();
  s.start('Installing statusline script...');

  const script = generateScript(config);
  const claudeDir = getClaudeDir(level);

  fs.mkdirSync(claudeDir, { recursive: true });
  fs.writeFileSync(scriptPath, script, 'utf-8');
  fs.chmodSync(scriptPath, 0o755);

  s.stop(`Script installed to ${pc.dim(scriptPath)}`);

  // Step 7: Update settings.json
  const settings = readSettings(settingsPath);
  const command = getStatusLineCommand(level);

  if (hasStatusLine(settings)) {
    const existing = getExistingCommand(settings);
    if (existing !== command) {
      p.log.warn(`Existing statusLine command: ${pc.dim(existing)}`);
      const overwriteConfig = await p.confirm({
        message: 'Replace existing statusLine config?',
        initialValue: true,
      });
      if (isCancel(overwriteConfig)) return;
      if (!overwriteConfig) {
        p.log.info('Keeping existing settings.json config.');
        p.outro(pc.green('Script installed. Update settings.json manually if needed.'));
        return;
      }
    }
  }

  const updated = mergeStatusLine(settings, command);
  writeSettings(settingsPath, updated);
  p.log.success(`Updated ${pc.dim(settingsPath)}`);

  // Summary
  const enabledSegments = [
    config.summaryEnabled && `AI summary (${config.summaryModel})`,
    config.contextEnabled && 'Context %',
    config.costEnabled && 'Cost',
    config.gitDiffEnabled && 'Git diff',
    config.modelEnabled && 'Model name',
    config.durationEnabled && 'Duration',
  ].filter(Boolean);

  p.note(
    [
      `${pc.bold('Script:')}     ${scriptPath}`,
      `${pc.bold('Config:')}     ${settingsPath}`,
      `${pc.bold('Segments:')}   ${enabledSegments.join(', ')}`,
    ].join('\n'),
    'Installation complete'
  );

  p.outro(pc.green('Restart Claude Code to activate the statusline.'));
}
