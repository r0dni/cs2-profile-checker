#!/usr/bin/env node
// Generates the Tauri updater manifest (latest.json) from the signed NSIS bundle.
// Usage: node scripts/make-latest-json.js [--tag v1.14.0] [--notes "..."]
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const repo = 'r0dni/cs2-profile-checker';
const args = process.argv.slice(2);

function argValue(name) {
  const index = args.indexOf(name);
  return index !== -1 && args[index + 1] ? args[index + 1] : '';
}

const tag = argValue('--tag') || `v${version}`;
const notes =
  argValue('--notes') ||
  process.env.CS2PC_RELEASE_NOTES ||
  `CS2 Profile Checker ${version}`;
const bundleDir = path.join(root, 'src-tauri', 'target', 'release', 'bundle');
const nsisDir = path.join(bundleDir, 'nsis');
const originalName = `CS2 Profile Checker_${version}_x64-setup.exe`;
const originalPath = path.join(nsisDir, originalName);
const sigPath = `${originalPath}.sig`;
const assetName = `CS2-Profile-Checker_${version}_x64-setup.exe`;
const assetPath = path.join(nsisDir, assetName);

if (!fs.existsSync(originalPath)) {
  console.error('NSIS installer not found:', originalPath);
  console.error('Run `npm run app:release` first.');
  process.exit(1);
}
if (!fs.existsSync(sigPath)) {
  console.error('Updater signature not found:', sigPath);
  console.error(
    'Make sure the build was signed (TAURI_SIGNING_PRIVATE_KEY) and bundle.createUpdaterArtifacts is enabled.'
  );
  process.exit(1);
}
// Always refresh the release asset name (no spaces) so it matches the signature.
fs.copyFileSync(originalPath, assetPath);
console.log('Copied installer to', assetName);

const signature = fs.readFileSync(sigPath, 'utf8').trim();
const latest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms: {
    'windows-x86_64': {
      signature,
      url: `https://github.com/${repo}/releases/download/${tag}/${assetName}`
    }
  }
};
const outPath = path.join(bundleDir, 'latest.json');
fs.writeFileSync(outPath, `${JSON.stringify(latest, null, 2)}\n`, 'utf8');
console.log('Wrote', outPath);
console.log('Installer asset:', assetName);
