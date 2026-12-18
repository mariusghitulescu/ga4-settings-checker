// Builds build/chrome and build/ga4-settings-checker-<version>.zip.
// build.config.json is the one place for the two values tied to the Chrome Web Store item:
//   oauthClientId  the OAuth client ID of type "Chrome Extension" (Google Cloud project mariusdigital)
//   key            the item's public key, which pins the extension ID for unpacked builds (optional)
// Usage: node build.mjs [--allow-placeholder]
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const base = JSON.parse(readFileSync('manifest.base.json', 'utf8'));
const config = JSON.parse(readFileSync('build.config.json', 'utf8'));
const placeholder = config.oauthClientId.startsWith('REPLACE_WITH');
if (!/\.apps\.googleusercontent\.com$/.test(config.oauthClientId)) throw new Error('build.config.json: oauthClientId must end in .apps.googleusercontent.com');
if (placeholder) console.warn('warning: oauthClientId is still the placeholder; sign-in will fail until it is set (README, "Steps only Marius can do").');

const manifest = { ...base, oauth2: { ...base.oauth2, client_id: config.oauthClientId } };
if (config.key) manifest.key = config.key;

const dir = 'build/chrome';
rmSync('build', { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
cpSync('src', dir, { recursive: true });
cpSync('icons', `${dir}/icons`, { recursive: true });
writeFileSync(`${dir}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
// The store derives the ID from its own key, so the upload zip leaves `key` out.
const zipName = `ga4-settings-checker-${base.version}.zip`;
if (config.key) {
  const storeDir = 'build/store';
  cpSync(dir, storeDir, { recursive: true });
  const { key, ...storeManifest } = manifest;
  writeFileSync(`${storeDir}/manifest.json`, JSON.stringify(storeManifest, null, 2) + '\n');
  execFileSync('zip', ['-qrX', `../${zipName}`, '.'], { cwd: storeDir });
} else {
  execFileSync('zip', ['-qrX', `../${zipName}`, '.'], { cwd: dir });
}
console.log(`${dir} (load unpacked), build/${zipName} (store upload)`);
