// Token checks of the managed API (node --test test/). No Azure needed: tokens
// are signed with a local key, the way the sign-in service signs them.
const test = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPair, SignJWT, createLocalJWKSet, exportJWK } = require('jose');

process.env.AUTH_ISSUER = 'https://auth.example/';
process.env.API_AUDIENCE = 'https://site.example/api';
const { principal, authConfig } = require('../src/lib');

const UID = 'c'.repeat(32);
let key;
let keys;

test.before(async () => {
  key = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(key.publicKey)), kid: 'k1', alg: 'RS256' };
  keys = createLocalJWKSet({ keys: [jwk] });
});

const sign = (over = {}, signingKey = key.privateKey) => new SignJWT({ scope: 'heatmap', email: 'r@example.com', ...over })
  .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
  .setIssuer(over.iss || 'https://auth.example')
  .setAudience(over.aud || 'https://site.example/api')
  .setSubject(over.sub === undefined ? UID : over.sub)
  .setExpirationTime(over.exp || '10m')
  .sign(signingKey);

const req = (token) => ({ headers: new Map(token ? [['x-auth-token', token]] : []) });

test('config is trimmed and public', () => {
  assert.deepEqual(authConfig(), {
    issuer: 'https://auth.example', clientId: 'heatmap-site', audience: 'https://site.example/api', mcpUrl: '',
  });
});

test('a valid token gives the rider uid and email', async () => {
  assert.deepEqual(await principal(req(await sign()), keys), { user: { uid: UID, name: 'r@example.com' } });
});

test('rejections', async () => {
  const other = await generateKeyPair('RS256');
  const cases = [
    [null, 401],
    [await sign({ aud: 'https://mcp.example/mcp' }), 401],
    [await sign({ iss: 'https://evil.example' }), 401],
    [await sign({ exp: Math.floor(Date.now() / 1000) - 600 }), 401],
    [await sign({ sub: 'auth0|abc' }), 401],
    [await sign({ scope: 'rides:read' }), 403],
    [await sign({}, other.privateKey), 401],
  ];
  for (const [token, status] of cases) {
    const r = await principal(req(token), keys);
    assert.equal(r.status, status, String(token).slice(0, 20));
  }
});
