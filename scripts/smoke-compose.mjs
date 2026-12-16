import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const base = process.env.SMOKE_BASE_URL || 'http://127.0.0.1:' + (process.env.FRONTEND_PORT || '8082');
const suffix = randomBytes(6).toString('hex');
const password = randomBytes(18).toString('base64url');

async function request(path, { method = 'GET', token, json } = {}, expected = 200) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (json !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + '/api' + path, {
    method, headers, body: json === undefined ? undefined : JSON.stringify(json), signal: AbortSignal.timeout(15000),
  });
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  assert.equal(response.status, expected, method + ' ' + path + ': ' + (body?.message || response.status));
  return body;
}

assert.ok(process.env.ORGANIZER_EMAIL && process.env.ORGANIZER_PASSWORD, 'Load .env with node --env-file=.env');
assert.ok((await fetch(base)).ok, 'Nginx must serve the frontend');
const conferences = await request('/conferences');
assert.ok(Array.isArray(conferences) && conferences.length > 0, 'Seeded conferences are available');
const conferenceId = conferences[0].id;
const tracks = await request('/tracks?' + new URLSearchParams({ conferenceId }));
assert.ok(tracks.length > 0, 'DashboardAuthAndTracks seeds the conference tracks');
await request('/talk-submissions', {}, 401);
await request('/registrations', {}, 401);
await request('/partners?' + new URLSearchParams({ conferenceId }));

const organizer = await request('/auth/login', { method: 'POST', json: {
  email: process.env.ORGANIZER_EMAIL, password: process.env.ORGANIZER_PASSWORD,
} });
assert.equal(organizer.role, 'Organizer', 'Configured organizer is provisioned at startup');
const listener = await request('/auth/register', { method: 'POST', json: {
  email: 'listener-' + suffix + '@example.com', password, fullName: 'Smoke Listener', role: 'Listener',
} }, 201);
const other = await request('/auth/register', { method: 'POST', json: {
  email: 'other-' + suffix + '@example.com', password, fullName: 'Smoke Other', role: 'Listener',
} }, 201);
const token = listener.access_token;
const organizerToken = organizer.access_token;
assert.ok(token && organizerToken && other.access_token, 'Auth returns JWTs');
assert.equal((await request('/auth/me', { token })).userId, listener.userId);
await request('/talk-submissions', { token }, 403);

const registration = await request('/registrations', { method: 'POST', token, json: { conferenceId } }, 201);
await request('/registrations', { method: 'POST', token, json: { conferenceId } }, 409);
const mine = await request('/registrations', { token });
assert.ok(mine.some((item) => item.id === registration.id));
assert.ok(mine.every((item) => item.userId === listener.userId), 'Listener sees only own registrations');
await request('/registrations/' + registration.id, { method: 'DELETE', token: other.access_token }, 403);
await request('/registrations/' + registration.id, { method: 'DELETE', token }, 204);
assert.ok(!(await request('/registrations', { token })).some((item) => item.id === registration.id));
console.log('Registrations: authenticated create, conflict, ownership and cancellation passed.');

const partnerPayload = { conferenceId, companyName: 'Smoke Partner ' + suffix, tier: 'Gold', logoUrl: '' };
await request('/partners', { method: 'POST', token, json: partnerPayload }, 403);
const partner = await request('/partners', { method: 'POST', token: organizerToken, json: partnerPayload }, 201);
const partners = await request('/partners?' + new URLSearchParams({ conferenceId }));
assert.ok(partners.some((item) => item.id === partner.id && item.companyName === partnerPayload.companyName));
await request('/partners/' + partner.id, { method: 'DELETE', token }, 403);
await request('/partners/' + partner.id, { method: 'DELETE', token: organizerToken }, 204);
console.log('Partners: public list and organizer create/delete passed.');

const talk = await request('/talk-submissions', { method: 'POST', token, json: {
  title: 'Smoke Talk ' + suffix, abstract: 'Contract verification', speakerId: listener.userId, trackId: tracks[0].id,
} }, 201);
await request('/talk-submissions/' + talk.id + '/status', { method: 'PATCH', token, json: { status: 'Approved' } }, 403);
await request('/talk-submissions/' + talk.id + '/status', { method: 'PATCH', token: organizerToken, json: { status: 'Approved' } });
assert.equal((await request('/talk-submissions', { token: organizerToken })).find((item) => item.id === talk.id)?.status, 'Approved');
await request('/talk-submissions/' + talk.id + '/status', { method: 'PATCH', token: organizerToken, json: { status: 'Rejected' } }, 409);
await request('/talk-submissions/' + talk.id, { method: 'DELETE', token: organizerToken }, 204);
console.log('CFP and moderation: seeded track, role checks and persisted approval passed.');

if (process.argv.includes('--restart')) {
  execFileSync('docker', ['compose', 'restart', 'backend'], { stdio: 'inherit' });
  let ready = false;
  for (let attempt = 0; attempt < 45; attempt++) {
    try { await request('/conferences'); ready = true; break; }
    catch { await delay(1000); }
  }
  assert.ok(ready, 'API must return after restart');
  assert.equal((await request('/auth/me', { token })).userId, listener.userId, 'JWT survives API restart');
  console.log('JWT remains valid after container restart with the same signing key.');
}
console.log('All API smoke checks passed.');
