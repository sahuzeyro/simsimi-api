import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adminLoginHandler,
  hasValidSession,
  requireAdminLegacy,
  requireAdminMutation
} from '../lib/adminAuth.js';

process.env.ADMIN_KEY = 'test-admin-secret';

function mockRes() {
  return {
    headers: {},
    body: null,
    setHeader(name, value) { this.headers[name] = value; },
    jsonp(body) { this.body = body; return body; }
  };
}

function loginReq({ key = 'wrong', ip = '203.0.113.1', headers = {}, secure = false } = {}) {
  return {
    body: { key },
    headers,
    ip,
    secure,
    socket: { remoteAddress: ip },
    get(name) { return this.headers[name.toLowerCase()]; }
  };
}

test('login failures are throttled per IP', () => {
  const ip = '203.0.113.10';
  for (let i = 0; i < 5; i++) {
    const res = mockRes();
    adminLoginHandler(loginReq({ ip }), res);
    assert.equal(res.body.code, 401);
  }

  const throttled = mockRes();
  adminLoginHandler(loginReq({ ip, key: 'test-admin-secret' }), throttled);
  assert.equal(throttled.body.code, 429);
});

test('successful login sets Secure cookie on HTTPS and mutation needs CSRF header', () => {
  const res = mockRes();
  adminLoginHandler(
    loginReq({ key: 'test-admin-secret', ip: '203.0.113.20', headers: { 'x-forwarded-proto': 'https' } }),
    res
  );
  assert.equal(res.body.code, 200);
  assert.match(res.headers['Set-Cookie'], /Secure/);

  const token = res.headers['Set-Cookie'].match(/admin_token=([^;]+)/)?.[1];
  assert.ok(token);

  const cookieReq = {
    headers: { cookie: `admin_token=${token}` },
    get(name) { return this.headers[name.toLowerCase()]; }
  };
  assert.equal(hasValidSession(cookieReq), true);

  const deniedRes = mockRes();
  assert.equal(requireAdminMutation(cookieReq, deniedRes), false);
  assert.equal(deniedRes.body.code, 403);

  const allowedReq = {
    headers: { cookie: `admin_token=${token}`, 'x-admin-request': '1' },
    get(name) { return this.headers[name.toLowerCase()]; }
  };
  assert.equal(requireAdminMutation(allowedReq, mockRes()), true);

  // Legacy GET: cookie-only cross-site navigation blocked, query-key client allowed
  const crossSiteReq = {
    method: 'GET',
    headers: { cookie: `admin_token=${token}`, 'sec-fetch-site': 'cross-site' },
    get(name) { return this.headers[name.toLowerCase()]; }
  };
  const crossSiteRes = mockRes();
  assert.equal(requireAdminLegacy(crossSiteReq, crossSiteRes), false);
  assert.equal(crossSiteRes.body.code, 403);

  const queryKeyReq = {
    method: 'GET',
    query: { adminKey: 'test-admin-secret' },
    headers: {},
    get(name) { return this.headers[name.toLowerCase()]; }
  };
  assert.equal(requireAdminLegacy(queryKeyReq, mockRes()), true);
});
