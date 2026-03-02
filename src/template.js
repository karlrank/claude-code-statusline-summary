import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_PATH = path.resolve(__dirname, '..', 'templates', 'statusline-command.sh');

const ALLOWED_MODELS = new Set(['sonnet', 'haiku', 'opus']);

const CONFIG_VARS = [
  'SUMMARY_ENABLED',
  'SUMMARY_MODEL',
  'SUMMARY_MAX_LENGTH',
  'REFRESH_FIRST_N',
  'REFRESH_INTERVAL',
  'CACHE_MAX_AGE_DAYS',
  'CONTEXT_ENABLED',
  'COST_ENABLED',
  'GIT_DIFF_ENABLED',
  'MODEL_ENABLED',
  'DURATION_ENABLED',
];

export const DEFAULTS = {
  summaryEnabled: true,
  summaryModel: 'sonnet',
  summaryMaxLength: 100,
  refreshFirstN: 3,
  refreshInterval: 7,
  cacheMaxAgeDays: 7,
  contextEnabled: true,
  costEnabled: true,
  gitDiffEnabled: true,
  modelEnabled: false,
  durationEnabled: false,
};

export function generateScript(config) {
  if (typeof config.summaryModel === 'string' && !ALLOWED_MODELS.has(config.summaryModel)) {
    throw new Error(`Invalid model: ${config.summaryModel}. Allowed: ${[...ALLOWED_MODELS].join(', ')}`);
  }

  let template = fs.readFileSync(TEMPLATE_PATH, 'utf-8');

  const values = {
    SUMMARY_ENABLED: config.summaryEnabled,
    SUMMARY_MODEL: config.summaryModel,
    SUMMARY_MAX_LENGTH: config.summaryMaxLength,
    REFRESH_FIRST_N: config.refreshFirstN,
    REFRESH_INTERVAL: config.refreshInterval,
    CACHE_MAX_AGE_DAYS: config.cacheMaxAgeDays,
    CONTEXT_ENABLED: config.contextEnabled,
    COST_ENABLED: config.costEnabled,
    GIT_DIFF_ENABLED: config.gitDiffEnabled,
    MODEL_ENABLED: config.modelEnabled,
    DURATION_ENABLED: config.durationEnabled,
  };

  for (const varName of CONFIG_VARS) {
    const value = values[varName];
    const pattern = new RegExp(`^${varName}=.*$`, 'm');
    const formatted = typeof value === 'string' ? `${varName}="${value}"` : `${varName}=${value}`;
    template = template.replace(pattern, formatted);
  }

  return template;
}
