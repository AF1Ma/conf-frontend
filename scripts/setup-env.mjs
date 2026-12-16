import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../.env', import.meta.url));
let content = readFileSync(existsSync(file) ? file : new URL('../.env.example', import.meta.url), 'utf8');
const defaults = {
  AUTH_SIGNING_KEY: () => randomBytes(32).toString('hex'),
  ORGANIZER_EMAIL: () => 'organizer@example.com',
  ORGANIZER_PASSWORD: () => randomBytes(18).toString('base64url'),
};
let changed = !existsSync(file);
for (const [key, generate] of Object.entries(defaults)) {
  const pattern = new RegExp('^' + key + '=[^\\r\\n]*', 'm');
  const assignment = content.match(pattern)?.[0];
  const value = assignment?.slice(key.length + 1).trim();
  if (value && value !== '""' && value !== "''") continue;
  const line = key + '=' + generate();
  content = assignment === undefined ? content.trimEnd() + '\n' + line + '\n' : content.replace(pattern, line);
  changed = true;
}
function valueOf(key) {
  return content.match(new RegExp('^' + key + '=([^\\r\\n]*)', 'm'))?.[1].trim().replace(/^(["'])(.*)\1$/, '$2') || '';
}
if (Buffer.byteLength(valueOf('AUTH_SIGNING_KEY'), 'utf8') < 32)
  throw new Error('AUTH_SIGNING_KEY in .env must contain at least 32 bytes. Existing values were not replaced.');
const passwordLength = valueOf('ORGANIZER_PASSWORD').length;
if (passwordLength < 8 || passwordLength > 128)
  throw new Error('ORGANIZER_PASSWORD in .env must be 8-128 characters. Existing values were not replaced.');
if (changed) writeFileSync(file, content, { mode: 0o600 });
chmodSync(file, 0o600);
console.log(changed ? 'Created or completed .env. Organizer login and password are in .env.' : '.env already configured; credentials and signing key preserved.');
