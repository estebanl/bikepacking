// Shared helpers for the managed API.
//
// Identity comes from an access token issued by the stack's own sign-in
// service (auth/, Google is its only login), sent in the X-Auth-Token header
// (Azure Static Web Apps overwrites Authorization before reaching Managed
// Functions). The token is verified against the sign-in service's JWKS. It is
// only ever issued to riders on the allow-list, and its `sub` is the rider's
// opaque storage id.
const crypto = require('node:crypto');
const { createRemoteJWKSet, jwtVerify } = require('jose');
const { TableClient } = require('@azure/data-tables');
const { BlobServiceClient } = require('@azure/storage-blob');
const { QueueClient } = require('@azure/storage-queue');

const conn = () => {
  const c = process.env.STORAGE_CONNECTION;
  if (!c) throw new Error('STORAGE_CONNECTION is not configured');
  return c;
};

const profiles = () => TableClient.fromConnectionString(conn(), 'profiles');
const blobs = () => BlobServiceClient.fromConnectionString(conn());
const jobs = () => new QueueClient(conn(), 'jobs');

const SITE_SCOPE = 'heatmap';
const UID_RE = /^[0-9a-f]{32}$/;

function authConfig() {
  const issuer = (process.env.AUTH_ISSUER || '').trim().replace(/\/+$/, '');
  const clientId = (process.env.AUTH_CLIENT_ID || '').trim() || 'heatmap-site';
  const audience = (process.env.API_AUDIENCE || '').trim().replace(/\/+$/, '');
  const mcpUrl = (process.env.MCP_URL || '').trim();
  return { issuer, clientId, audience, mcpUrl };
}

let jwksCache = { issuer: '', fn: null };
function getJwks(issuer) {
  if (jwksCache.issuer !== issuer || !jwksCache.fn) {
    jwksCache = { issuer, fn: createRemoteJWKSet(new URL(`${issuer}/jwks`)) };
  }
  return jwksCache.fn;
}

async function principal(request, keys) {
  const { issuer, audience } = authConfig();
  if (!issuer || !audience) {
    return { status: 503, error: 'Sign-in is not configured.' };
  }
  const raw = (request.headers.get('x-auth-token') || '').trim();
  const token = raw.replace(/^Bearer\s+/i, '');
  if (!token) return { status: 401, error: 'Sign in required.' };
  let payload;
  try {
    ({ payload } = await jwtVerify(token, keys || getJwks(issuer), {
      issuer,
      audience,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'sub'],
    }));
  } catch {
    return { status: 401, error: 'Invalid or expired session.' };
  }
  if (typeof payload.sub !== 'string' || !UID_RE.test(payload.sub)) return { status: 401, error: 'Invalid token.' };
  const scopes = typeof payload.scope === 'string' ? payload.scope.split(' ') : [];
  if (!scopes.includes(SITE_SCOPE)) return { status: 403, error: 'This token is not for the heatmap.' };
  const name = typeof payload.email === 'string' ? payload.email : '';
  return { user: { uid: payload.sub, name } };
}

const json = (status, body) => ({
  status,
  jsonBody: body,
  headers: { 'Cache-Control': 'no-store' },
});

// Queue messages are base64-encoded JSON. After enqueueing, send an empty
// wake-up ping to the Logic App webhook (returns 202 immediately) so the
// worker drains the queue on demand without 10-second background polling.
async function enqueue(msg) {
  await jobs().sendMessage(Buffer.from(JSON.stringify(msg)).toString('base64'));
  const wakeUrl = (process.env.WORKER_WAKE_URL || '').trim();
  if (wakeUrl) {
    try {
      await fetch(wakeUrl, { method: 'POST', signal: AbortSignal.timeout(5000) });
    } catch {
      // Message is safely in the queue; the next wake-up or daily run will drain it.
    }
  }
}

async function getProfile(uid) {
  try {
    return await profiles().getEntity('user', uid);
  } catch (e) {
    if (e.statusCode === 404) return null;
    throw e;
  }
}

async function mergeProfile(uid, fields) {
  await profiles().upsertEntity({ partitionKey: 'user', rowKey: uid, ...fields }, 'Merge');
}

// RSA public key published by the worker from Key Vault; cached per instance.
let wrapKey = null;
async function wrapPublicKey() {
  if (wrapKey) return wrapKey;
  const buf = await blobs().getContainerClient('config').getBlobClient('wrap-public.json').downloadToBuffer();
  wrapKey = JSON.parse(buf.toString('utf8')).pem;
  return wrapKey;
}

// Hybrid encryption: RSA-OAEP with a 2048-bit key can only hold 190 bytes, and
// a Garmin key may be longer. The key is sealed with a one-time AES-256-GCM key,
// and only that AES key is wrapped with the Key Vault public key.
// Format: v2.<wrapped AES key>.<iv>.<ciphertext>.<tag>, each part base64.
async function encryptForVault(text) {
  const pem = await wrapPublicKey();
  const aesKey = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
  const sealed = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const wrapped = crypto.publicEncrypt(
    { key: pem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
    aesKey,
  );
  return ['v2', ...[wrapped, iv, sealed, cipher.getAuthTag()].map((b) => b.toString('base64'))].join('.');
}

module.exports = { authConfig, principal, json, enqueue, getProfile, mergeProfile, blobs, encryptForVault };
