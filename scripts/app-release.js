#!/usr/bin/env node
// Builds the release bundle and signs the updater artifacts.
// Uses TAURI_SIGNING_PRIVATE_KEY when set; otherwise falls back to
// %USERPROFILE%\.tauri\cs2-profile-checker.key (kept outside the repo).
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '..');
const env = { ...process.env };

if (!env.TAURI_SIGNING_PRIVATE_KEY) {
  const keyPath = path.join(os.homedir(), '.tauri', 'cs2-profile-checker.key');
  if (fs.existsSync(keyPath)) {
    env.TAURI_SIGNING_PRIVATE_KEY = keyPath;
    console.log('Using update signing key:', keyPath);
  } else {
    console.warn('Update signing key not found:', keyPath);
    console.warn('Signed updater artifacts will not be produced.');
  }
}

const tauriBin = path.join(
  root,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'tauri.cmd' : 'tauri'
);
const result = spawnSync(tauriBin, ['build', ...process.argv.slice(2)], {
  cwd: root,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32'
});
if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(typeof result.status === 'number' ? result.status : 1);
