import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const manifestPath = 'android/app/src/main/AndroidManifest.xml';

if (!existsSync(manifestPath)) {
  console.error(`[configure-android] ${manifestPath} not found; run "npx cap add android" first`);
  process.exit(1);
}

let manifest = readFileSync(manifestPath, 'utf8');

if (manifest.includes('android:screenOrientation="landscape"')) {
  console.log('[configure-android] landscape orientation already configured');
  process.exit(0);
}

let patched = false;
manifest = manifest.replace(/<activity\b([^>]*)>/g, (match, attributes) => {
  if (patched) return match;
  patched = true;
  return `<activity${attributes}\n            android:screenOrientation="landscape">`;
});

if (!patched) {
  console.error('[configure-android] no <activity> tag found in AndroidManifest.xml');
  process.exit(1);
}

writeFileSync(manifestPath, manifest);
console.log('[configure-android] set android:screenOrientation="landscape"');
