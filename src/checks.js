import { execSync } from 'node:child_process';

function commandExists(cmd) {
  try {
    execSync(`command -v ${cmd}`, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

export function checkJq() {
  return {
    name: 'jq',
    found: commandExists('jq'),
    required: true,
    installHint: 'brew install jq (macOS) or apt install jq (Linux)',
  };
}

export function checkClaude() {
  return {
    name: 'claude',
    found: commandExists('claude'),
    required: false,
    installHint: 'npm install -g @anthropic-ai/claude-code',
  };
}

export function runChecks() {
  return [checkJq(), checkClaude()];
}
