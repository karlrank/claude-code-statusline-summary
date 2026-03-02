#!/usr/bin/env node

import { install } from './install.js';
import { uninstall } from './uninstall.js';

const args = process.argv.slice(2);

if (args.includes('--uninstall') || args.includes('-u')) {
  await uninstall();
} else if (args.includes('--help') || args.includes('-h')) {
  console.log(`
  claude-code-statusline-summary

  AI-powered statusline for Claude Code with session summaries,
  context tracking, and git diff stats.

  Usage:
    npx claude-code-statusline-summary           Interactive install
    npx claude-code-statusline-summary --uninstall   Remove installation

  Options:
    --uninstall, -u   Remove statusline script and config
    --help, -h        Show this help message
`);
} else {
  await install();
}
