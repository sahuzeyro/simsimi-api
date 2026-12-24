// lib/adminAuth.js — Admin তালা + Login Session
// ADMIN_KEY (hosting env) সেট করা থাকলে:
//   - Login: POST /admin/login {key} -> HttpOnly cookie session (12 ঘণ্টা)
//   - পুরোনো API client-এর জন্য: x-admin-key header অথবা ?adminKey=... অথবা session চলবে
// ADMIN_KEY সেট না থাকলে সব admin endpoint fail-closed (503) থাকবে।
// Public API-র সঙ্গে এর কোনো সম্পর্ক নেই — সেগুলো আগের মতোই খোলা/unlimited।

import crypto from "node:crypto";

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;
const sessions = new Map(); // token -> expiresAt
const loginAttempts = new Map(); // ip -> failure timestamps[]

export function isAdminConfigured() {
  return !!process.env.ADMIN_KEY;
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyAdminKey(key) {
  if (!isAdminConfigured() || key === undefined || key === null || key === "") return false;
  return safeEqual(key, process.env.ADMIN_KEY);
}

function getHeader(req, name) {
  const value = (typeof req.get === "function" ? req.get(name) : null) || req.headers?.[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

function getProvidedKey(req) {
  // পুরোনো ব্যবহার বজায় রাখতে header-এর পাশাপাশি ?adminKey=...-ও গ্রহণ করা হয়।
  const queryKey = req.query?.adminKey;
  return getHeader(req, "x-admin-key") || (Array.isArray(queryKey) ? queryKey[0] : queryKey) || undefined;
}

function getSessionToken(req) {
  const headerToken = getHeader(req, "x-admin-token");
  if (headerToken) return { token: String(headerToken), source: "header" };

  const cookie = req.headers?.cookie || "";
  for (const part of cookie.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === "admin_token") {
      try {
        return { token: decodeURIComponent(rest.join("=")), source: "cookie" };
      } catch {
        return { token: rest.join("="), source: "cookie" };
      }
    }
  }
  return { token: null, source: null };
}

export function hasValidSession(req) {
  if (!isAdminConfigured()) return false;
  const { token } = getSessionToken(req);
  if (!token) return false;
  const expiresAt = sessions.get(token);
  if (expiresAt && expiresAt > Date.now()) return true;
  if (expiresAt) sessions.delete(token);
  return false;
}

export function isAdminAuthed(req) {
  if (!isAdminConfigured()) return false;
  return hasValidSession(req) || verifyAdminKey(getProvidedKey(req));
}

function deny(req, res, status, message) {
  return res.jsonp({ code: status, message, author: "ULLASH" });
}

// Legacy /edit ও /delete-এর জন্য: পুরোনো GET ব্যবহার + session/header/query key চলবে।
// Cookie-session-only GET হলে cross-site top-level navigation আটকানো হয় (CSRF রক্ষা),
// কিন্তু header/query key দেওয়া API client আগের মতোই সরাসরি ব্যবহার করতে পারবে।
export function requireAdminLegacy(req, res) {
  if (!isAdminConfigured()) {
    deny(req, res, 503, "Admin access is disabled: ADMIN_KEY is not configured on the server");
    return false;
  }
  if (verifyAdminKey(getProvidedKey(req))) return true;

  const { token, source } = getSessionToken(req);
  if (!token || !hasValidSession(req)) {
    deny(req, res, 403, "Forbidden: valid admin session, x-admin-key header, or adminKey query required");
    return false;
  }
  if (source === "header") return true;
  if (String(req.method || "GET").toUpperCase() === "POST") {
    return requireAdminMutation(req, res);
  }

  const fetchSite = getHeader(req, "sec-fetch-site");
  if (!fetchSite || fetchSite === "same-origin" || fetchSite === "none") return true;
  deny(req, res, 403, "CSRF protection: cross-site admin requests are blocked");
  return false;
}

export function requireAdmin(req, res) {
  if (!isAdminConfigured()) {
    deny(req, res, 503, "Admin access is disabled: ADMIN_KEY is not configured on the server");
    return false;
  }
  if (isAdminAuthed(req)) return true;
  deny(req, res, 401, "Admin login required");
  return false;
}

// State-changing admin request-এর জন্য: POST + (header key/token) অথবা
// cookie session-এর সঙ্গে CSRF-safe custom header/fetch metadata লাগবে।
export function requireAdminMutation(req, res) {
  if (!isAdminConfigured()) {
    deny(req, res, 503, "Admin access is disabled: ADMIN_KEY is not configured on the server");
    return false;
  }
  if (verifyAdminKey(getProvidedKey(req))) return true;

  const { token, source } = getSessionToken(req);
  if (!token || !hasValidSession(req)) {
    deny(req, res, 401, "Admin login required");
    return false;
  }
  if (source === "header") return true;

  const customHeader = getHeader(req, "x-admin-request");
  const fetchSite = getHeader(req, "sec-fetch-site");
  if (customHeader === "1" || fetchSite === "same-origin" || fetchSite === "none") return true;

  deny(req, res, 403, "CSRF protection: send x-admin-request: 1 for admin mutations");
  return false;
}

function getClientIp(req) {
  const forwarded = getHeader(req, "x-forwarded-for");
  return String(
    req.ip ||
    (Array.isArray(forwarded) ? forwarded[0] : forwarded) ||
    req.socket?.remoteAddress ||
    "unknown"
  ).split(",")[0].trim();
}

function pruneLoginAttempts(now) {
  for (const [ip, stamps] of loginAttempts) {
    const fresh = stamps.filter((t) => now - t < LOGIN_WINDOW_MS);
    if (fresh.length) loginAttempts.set(ip, fresh);
    else loginAttempts.delete(ip);
  }
}

function loginFailureCount(ip, now) {
  pruneLoginAttempts(now);
  return (loginAttempts.get(ip) || []).length;
}

function recordLoginFailure(ip, now) {
  const stamps = (loginAttempts.get(ip) || []).filter((t) => now - t < LOGIN_WINDOW_MS);
  stamps.push(now);
  loginAttempts.set(ip, stamps);
}

function cookieAttributes(req, maxAgeSeconds) {
  const forwardedProto = String(getHeader(req, "x-forwarded-proto") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const secure =
    process.env.ADMIN_COOKIE_SECURE === "true" ||
    req.secure === true ||
    forwardedProto === "https";
  return [
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
    `Max-Age=${maxAgeSeconds}`
  ].join("; ");
}

export function adminLoginHandler(req, res) {
  if (!isAdminConfigured()) {
    return deny(req, res, 503, "Admin login is disabled: ADMIN_KEY is not configured on the server");
  }

  const now = Date.now();
  const ip = getClientIp(req);
  if (loginFailureCount(ip, now) >= LOGIN_MAX_FAILURES) {
    return deny(req, res, 429, "Too many failed login attempts. Try again later.");
  }

  const key = req.body?.key ?? req.body?.password ?? req.body?.adminKey;
  if (!verifyAdminKey(key)) {
    recordLoginFailure(ip, now);
    return deny(req, res, 401, "Invalid admin password");
  }
  loginAttempts.delete(ip);

  // পুরোনো মেয়াদোত্তীর্ণ session পরিষ্কার
  for (const [token, expiresAt] of sessions) {
    if (expiresAt <= now) sessions.delete(token);
  }

  const token = crypto.randomUUID();
  sessions.set(token, now + SESSION_TTL_MS);
  res.setHeader(
    "Set-Cookie",
    `admin_token=${token}; ${cookieAttributes(req, Math.floor(SESSION_TTL_MS / 1000))}`
  );
  return res.jsonp({ code: 200, message: "✅ Logged in as Admin", loggedIn: true, author: "ULLASH" });
}

export function adminLogoutHandler(req, res) {
  const { token } = getSessionToken(req);
  if (token) sessions.delete(token);
  res.setHeader("Set-Cookie", `admin_token=; ${cookieAttributes(req, 0)}`);
  return res.jsonp({ code: 200, message: "Logged out", loggedIn: false, author: "ULLASH" });
}

export function adminSessionHandler(req, res) {
  return res.jsonp({
    code: 200,
    configured: isAdminConfigured(),
    loggedIn: isAdminAuthed(req),
    author: "ULLASH"
  });
}
