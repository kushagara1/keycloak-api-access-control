// Portfolio reconstruction of the Week 7 finance-report policy.
// Requires Node.js 22.12+; see README.md. Contains no lab credentials.
'use strict';

const assert = require('node:assert/strict');
const audience = 'protected-api';

const melbourneHour = new Intl.DateTimeFormat('en-AU', {
  hour: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Australia/Melbourne',
});

function mayReadFinanceReport(claims, now = new Date()) {
  const roles = claims.realm_access?.roles;
  const hour = Number(melbourneHour.format(now));
  return Array.isArray(roles) && roles.includes('manager-fin')
    && claims.department === 'finance' && claims.clearance === 'high'
    && hour >= 9 && hour < 17;
}

function testPolicy() {
  const staff = { realm_access: { roles: ['manager-fin'] }, department: 'finance', clearance: 'high' };
  // June is UTC+10 in Melbourne.
  const atOpening = new Date('2026-06-01T23:00:00Z');
  const beforeClose = new Date('2026-06-02T06:59:00Z');
  const atClosing = new Date('2026-06-02T07:00:00Z');
  const cases = [
    ['eligible at opening', staff, atOpening, true],
    ['eligible before closing', staff, beforeClose, true],
    ['at closing', staff, atClosing, false],
    ['HR department', { ...staff, department: 'hr' }, atOpening, false],
    ['low clearance', { ...staff, clearance: 'low' }, atOpening, false],
    ['missing role', { ...staff, realm_access: {} }, atOpening, false],
    ['general manager role', { ...staff, realm_access: { roles: ['manager'] } }, atOpening, false],
    ['missing department', { ...staff, department: undefined }, atOpening, false],
  ];
  for (const [name, claims, time, expected] of cases) {
    assert.equal(mayReadFinanceReport(claims, time), expected, name);
  }
  console.log(cases.length + ' finance policy checks passed.');
}

async function serve() {
  const rawIssuer = process.env.KEYCLOAK_ISSUER;
  if (!rawIssuer) throw new Error('Set KEYCLOAK_ISSUER to the exact realm issuer URL.');
  const realm = new URL(rawIssuer);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(realm.hostname);
  if (realm.protocol !== 'https:' && !(local && realm.protocol === 'http:')) {
    throw new Error('Use HTTPS for remote issuers or HTTP on loopback.');
  }
  if (realm.search || realm.hash || realm.username || realm.password) {
    throw new Error('Use the realm issuer URL without credentials, query or fragment.');
  }
  const express = require('express');
  const { createRemoteJWKSet, jwtVerify } = await import('jose');
  const keyUrl = new URL(rawIssuer.replace(/\/$/, '') + '/protocol/openid-connect/certs');
  const keys = createRemoteJWKSet(keyUrl);
  const app = express();
  app.disable('x-powered-by');
  app.get('/finance-report', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const challenge = () => res.set('WWW-Authenticate', 'Bearer').sendStatus(401);
    const bearer = /^Bearer ([^\s]+)$/i.exec(req.get('authorization') || '');
    if (!bearer) return challenge();
    let claims;
    try {
      const verified = await jwtVerify(bearer[1], keys, {
        issuer: rawIssuer,
        audience,
        algorithms: ['RS256'],
        requiredClaims: ['exp', 'sub'],
      });
      claims = verified.payload;
    } catch (error) {
      if (error.code === 'ERR_JWKS_TIMEOUT' || error instanceof TypeError) {
        return res.sendStatus(503);
      }
      return challenge();
    }
    // Keycloak's default access-token payload type is Bearer.
    if (claims.typ !== 'Bearer') return challenge();
    if (!mayReadFinanceReport(claims)) return res.sendStatus(403);
    return res.json({ report: 'Finance report', content: 'Demonstration data only' });
  });
  app.listen(3000, '127.0.0.1', () => console.log('Listening on http://127.0.0.1:3000'));
}

if (process.argv.includes('--test-policy')) {
  testPolicy();
} else {
  serve().catch(error => { console.error(error.message); process.exitCode = 1; });
}
