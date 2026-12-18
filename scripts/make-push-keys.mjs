// Makes the key pair for check in notifications and adds it to .dev.vars (gitignored). Prints no keys.
// Usage: node scripts/make-push-keys.mjs https://the-app-address
import { appendFileSync, readFileSync } from 'node:fs';

const file = new URL('../.dev.vars', import.meta.url);
const subject = process.argv[2];
if (!/^https:\/\//.test(subject || '')) throw new Error('Give the app address, starting with https://');
if (/^VAPID_/m.test(readFileSync(file, 'utf8'))) {
  console.log('Push keys are already in .dev.vars. Not changed: new keys would cancel every phone that is signed up.');
} else {
  const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = Buffer.from(await crypto.subtle.exportKey('raw', publicKey)).toString('base64url');
  const { d } = await crypto.subtle.exportKey('jwk', privateKey);
  appendFileSync(file, `\n# Check in notifications (node scripts/make-push-keys.mjs)\nVAPID_PUBLIC_KEY=${pub}\nVAPID_PRIVATE_KEY=${d}\nVAPID_SUBJECT=${subject}\n`);
  console.log('Push keys added to .dev.vars.');
}
