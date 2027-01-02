import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// shared/auth-roles.ts
var FAMILY_MEMBERS, ADMIN_CAPABILITIES;
var init_auth_roles = __esm({
  "shared/auth-roles.ts"() {
    FAMILY_MEMBERS = {
      bruce: {
        id: "bruce",
        displayName: "Bruce",
        role: "admin",
        fullAdmin: true,
        timezone: "America/Los_Angeles"
      },
      summer: {
        id: "summer",
        displayName: "Summer",
        role: "admin",
        fullAdmin: true,
        timezone: "America/Los_Angeles"
      }
    };
    ADMIN_CAPABILITIES = [
      "board.view",
      "board.edit_layout",
      "content.view",
      "content.update",
      "content.delete",
      "module.configure",
      "notifications.manage_rules",
      "notifications.manage_own_devices",
      "bots.manage_sources",
      "bots.edit_routing_rules",
      "bots.approve_dispatch",
      "brief.manage",
      "audit.view",
      "members.manage_sessions"
    ];
  }
});

// cursor/identity.dev.ts
var DEV_VIEWER;
var init_identity_dev = __esm({
  "cursor/identity.dev.ts"() {
    DEV_VIEWER = {
      sub: "user:dev",
      email: "dev@example.com",
      name: "Dev Viewer",
      teamId: 1,
      teamRole: "admin"
    };
  }
});

// cursor/identity.ts
async function getIdentity(request) {
  const token = identityHeader(request, IDENTITY_HEADER);
  if (token !== void 0 && token !== "") {
    return verifyToken(token, "v2");
  }
  const personToken = identityHeader(request, PERSON_HEADER);
  if (personToken === void 0 || personToken === "") {
    return devViewer();
  }
  return verifyToken(personToken, "person");
}
async function verifyToken(token, source) {
  const appId = trimmed(typeof process === "undefined" ? void 0 : process.env.CURSOR_APP_ID);
  if (appId === "") {
    return { verified: false, reason: "app_id_unset" };
  }
  if (typeof token !== "string" || token === "") {
    return { verified: false, reason: "malformed_token" };
  }
  const issuer = (trimmed(typeof process === "undefined" ? void 0 : process.env.CURSOR_APP_IDENTITY_ISSUER) || DEFAULT_ISSUER).replace(/\/$/, "");
  const parsed = parseToken(token);
  if (parsed === void 0) {
    return { verified: false, reason: "malformed_token" };
  }
  let key;
  try {
    key = await keyFor(issuer, parsed.kid);
  } catch {
    return { verified: false, reason: "issuer_unreachable" };
  }
  if (key === void 0) {
    return { verified: false, reason: "unknown_key" };
  }
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, parsed.signature, parsed.signed);
  if (!valid) {
    return { verified: false, reason: "bad_signature" };
  }
  const { iss, aud, exp, nbf } = parsed.claims;
  if (iss !== issuer) {
    return { verified: false, reason: "wrong_issuer" };
  }
  if (!(aud === appId || Array.isArray(aud) && aud.includes(appId))) {
    return { verified: false, reason: "wrong_audience" };
  }
  const now = Date.now() / 1e3;
  if (typeof exp !== "number" || nbf !== void 0 && typeof nbf !== "number") {
    return { verified: false, reason: "invalid_claims" };
  }
  if (exp + CLOCK_TOLERANCE_SECONDS < now) {
    return { verified: false, reason: "expired" };
  }
  if (typeof nbf === "number" && nbf - CLOCK_TOLERANCE_SECONDS > now) {
    return { verified: false, reason: "invalid_claims" };
  }
  return identityFromClaims(token, parsed.claims, source);
}
function trimmed(value) {
  return typeof value === "string" ? value.trim() : "";
}
function devViewer() {
  if (typeof process === "undefined") {
    return { verified: false, reason: "missing_header" };
  }
  if (trimmed(process.env.CURSOR_APP_ID) !== "" || trimmed(process.env.VERCEL) !== "") {
    return { verified: false, reason: "missing_header" };
  }
  const value = DEV_VIEWER;
  if (value === null || value === void 0) {
    return { verified: false, reason: "missing_header" };
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    return { verified: false, reason: "dev_viewer_invalid" };
  }
  const { sub, email, name, teamId, teamRole } = value;
  if (typeof sub !== "string" || sub === "" || typeof email !== "string" || name !== void 0 && typeof name !== "string") {
    return { verified: false, reason: "dev_viewer_invalid" };
  }
  const now = Date.now();
  const idpSub = sub.startsWith("user:") ? sub.slice("user:".length) : sub;
  const claims = {
    iss: DEV_ISSUER,
    sub,
    iat: Math.floor(now / 1e3),
    exp: Math.floor((now + DEV_VIEWER_TTL_MS) / 1e3),
    email,
    email_verified: email !== "",
    name: name ?? "",
    idp: { provider: "cursor", sub: idpSub },
    kind: "person",
    ver: IDENTITY_VERSION
  };
  const base = {
    verified: true,
    simulated: true,
    token: "",
    sub,
    kind: "person",
    userId: Number(/^user:(\d+)$/.exec(sub)?.[1] ?? 0),
    email,
    emailVerified: email !== "",
    name: name ?? "",
    idp: { provider: "cursor", sub: idpSub },
    stage: "production",
    expiresAt: new Date(now + DEV_VIEWER_TTL_MS),
    claims
  };
  if (teamId === void 0 && teamRole === void 0) {
    claims.app_visibility = "private";
    return { ...base, appVisibility: "private" };
  }
  if (typeof teamId === "number" && (teamRole === "admin" || teamRole === "member")) {
    claims.app_visibility = "team";
    claims.team_id = teamId;
    claims.team_role = teamRole;
    return { ...base, appVisibility: "team", teamId, teamRole };
  }
  return { verified: false, reason: "dev_viewer_invalid" };
}
function identityHeader(request, header) {
  if (typeof request !== "object" || request === null) {
    return void 0;
  }
  const headers = headersOf(request);
  if (hasGet(headers)) {
    const value2 = headers.get(header);
    return typeof value2 === "string" ? value2 : void 0;
  }
  let value = headers[header];
  if (value === void 0) {
    const key = Object.keys(headers).find((name) => name.toLowerCase() === header);
    value = key === void 0 ? void 0 : headers[key];
  }
  if (Array.isArray(value)) {
    value = value.join(", ");
  }
  return typeof value === "string" ? value : void 0;
}
function headersOf(request) {
  const nested = request.headers;
  if (typeof nested === "object" && nested !== null && !Array.isArray(nested)) {
    return nested;
  }
  return request;
}
function hasGet(headers) {
  return typeof headers.get === "function";
}
function parseToken(token) {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return void 0;
  }
  const [headerPart, payloadPart, signaturePart] = parts;
  const header = decodeJson(headerPart);
  const claims = decodeJson(payloadPart);
  const signature = decodeBase64Url(signaturePart);
  if (header === void 0 || claims === void 0 || signature === void 0) {
    return void 0;
  }
  if (header.alg !== "RS256" || header.kid !== void 0 && typeof header.kid !== "string") {
    return void 0;
  }
  return {
    kid: header.kid,
    claims,
    signed: new TextEncoder().encode(headerPart + "." + payloadPart),
    signature
  };
}
function decodeJson(part) {
  const bytes = decodeBase64Url(part);
  if (bytes === void 0) {
    return void 0;
  }
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes));
    return typeof value === "object" && value !== null && !Array.isArray(value) ? value : void 0;
  } catch {
    return void 0;
  }
}
function decodeBase64Url(part) {
  if (part === "" || !/^[A-Za-z0-9_-]+$/.test(part)) {
    return void 0;
  }
  const base64 = part.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - part.length % 4) % 4);
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return void 0;
  }
}
async function keyFor(issuer, kid) {
  const cached = loadKeySet(issuer);
  let keySet = await cached;
  let key = pickKey(keySet, kid);
  if (key === void 0 && Date.now() - keySet.fetchedAt > JWKS_REFETCH_COOLDOWN_MS) {
    if (keySets.get(issuer) === cached) {
      keySets.delete(issuer);
    }
    keySet = await loadKeySet(issuer);
    key = pickKey(keySet, kid);
  }
  return key;
}
function pickKey(keySet, kid) {
  if (kid !== void 0) {
    return keySet.keys.get(kid);
  }
  return keySet.keys.size === 1 ? keySet.keys.values().next().value : void 0;
}
function loadKeySet(issuer) {
  let pending = keySets.get(issuer);
  if (pending === void 0) {
    const lastFailure = failedAt.get(issuer);
    if (lastFailure !== void 0 && Date.now() - lastFailure < JWKS_REFETCH_COOLDOWN_MS) {
      return Promise.reject(new Error("identity issuer fetch failed recently; not retrying yet"));
    }
    pending = fetchKeySet(issuer).catch((error) => {
      keySets.delete(issuer);
      failedAt.set(issuer, Date.now());
      throw error;
    });
    keySets.set(issuer, pending);
  }
  return pending;
}
async function fetchKeySet(issuer) {
  const jwks = await fetchJson(issuer + "/keys");
  if (!Array.isArray(jwks.keys)) {
    throw new Error("identity issuer JWKS has no keys");
  }
  const keys = /* @__PURE__ */ new Map();
  for (const candidate of jwks.keys) {
    const jwk = candidate;
    if (jwk.kty !== "RSA" || typeof jwk.kid !== "string" || typeof jwk.n !== "string" || typeof jwk.e !== "string" || jwk.alg !== void 0 && jwk.alg !== "RS256" || jwk.use !== void 0 && jwk.use !== "sig") {
      continue;
    }
    keys.set(
      jwk.kid,
      await crypto.subtle.importKey(
        "jwk",
        { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"]
      )
    );
  }
  return { keys, fetchedAt: Date.now() };
}
async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error("identity issuer returned " + response.status + " for " + url);
    }
    const value = await response.json();
    if (typeof value !== "object" || value === null) {
      throw new Error("identity issuer returned a non-object document");
    }
    return value;
  } finally {
    clearTimeout(timer);
  }
}
function identityFromClaims(token, claims, source) {
  const {
    sub,
    exp,
    email,
    email_verified: emailVerified,
    name,
    idp,
    app_visibility: appVisibility
  } = claims;
  const stage = claims.stage === "preview" ? "preview" : "production";
  if (typeof sub !== "string" || typeof exp !== "number" || typeof email !== "string" || typeof emailVerified !== "boolean" || typeof name !== "string" || typeof idp !== "object" || idp === null || !("provider" in idp) || idp.provider !== "cursor" || !("sub" in idp) || typeof idp.sub !== "string") {
    return { verified: false, reason: "invalid_claims" };
  }
  const base = {
    verified: true,
    simulated: false,
    token,
    sub,
    email,
    emailVerified,
    name,
    idp: { provider: "cursor", sub: idp.sub },
    stage,
    expiresAt: new Date(exp * 1e3),
    claims
  };
  const personFormat = source === "person" || source === "forwarded" && claims.ver === void 0 && claims.kind === void 0;
  if (personFormat) {
    if (claims.kind !== void 0 && claims.kind !== "person") {
      return { verified: false, reason: "invalid_claims" };
    }
  } else if (claims.ver !== IDENTITY_VERSION) {
    return { verified: false, reason: "invalid_claims" };
  } else if (claims.kind === "key") {
    return keyIdentityFromClaims(base, claims);
  } else if (claims.kind !== "person") {
    return { verified: false, reason: "invalid_claims" };
  }
  const userId = /^user:(\d+)$/.exec(sub);
  if (userId === null) {
    return { verified: false, reason: "invalid_claims" };
  }
  const person = { ...base, kind: "person", userId: Number(userId[1]) };
  if (appVisibility === "private") {
    return { ...person, appVisibility };
  }
  const { team_id: teamId, team_role: teamRole } = claims;
  if (appVisibility === "team" && typeof teamId === "number" && (teamRole === "admin" || teamRole === "member")) {
    return { ...person, appVisibility, teamId, teamRole };
  }
  return { verified: false, reason: "invalid_claims" };
}
function keyIdentityFromClaims(base, claims) {
  const {
    owner_user_id: ownerUserId,
    owner_team_id: ownerTeamId,
    app_visibility: appVisibility,
    team_id: teamId,
    team_role: teamRole,
    requested_by: requestedBy
  } = claims;
  const owner = typeof ownerUserId === "number" && ownerTeamId === void 0 ? { ownerUserId } : typeof ownerTeamId === "number" && ownerUserId === void 0 ? { ownerTeamId } : void 0;
  if (base.email !== "" || base.emailVerified !== false || owner === void 0) {
    return { verified: false, reason: "invalid_claims" };
  }
  const asked = typeof requestedBy === "object" && requestedBy !== null && "sub" in requestedBy && typeof requestedBy.sub === "string" && "name" in requestedBy && typeof requestedBy.name === "string" ? { requestedBy: { sub: requestedBy.sub, name: requestedBy.name } } : {};
  const key = { ...base, email: "", emailVerified: false, kind: "key", ...owner, ...asked };
  if (appVisibility === "team" && typeof teamId === "number" && teamRole === "service") {
    return { ...key, appVisibility, teamId, teamRole };
  }
  if ((appVisibility === "private" || appVisibility === "public") && teamId === void 0 && teamRole === void 0) {
    return { ...key, appVisibility };
  }
  return { verified: false, reason: "invalid_claims" };
}
var IDENTITY_HEADER, DEFAULT_ISSUER, DEV_ISSUER, PERSON_HEADER, IDENTITY_VERSION, CLOCK_TOLERANCE_SECONDS, FETCH_TIMEOUT_MS, JWKS_REFETCH_COOLDOWN_MS, DEV_VIEWER_TTL_MS, keySets, failedAt;
var init_identity = __esm({
  "cursor/identity.ts"() {
    init_identity_dev();
    IDENTITY_HEADER = "x-cursor-identity-v2";
    DEFAULT_ISSUER = "https://api.cursor.com/apps/identity";
    DEV_ISSUER = "cursor:dev";
    PERSON_HEADER = "x-cursor-identity";
    IDENTITY_VERSION = 2;
    CLOCK_TOLERANCE_SECONDS = 60;
    FETCH_TIMEOUT_MS = 5e3;
    JWKS_REFETCH_COOLDOWN_MS = 6e4;
    DEV_VIEWER_TTL_MS = 3e5;
    keySets = /* @__PURE__ */ new Map();
    failedAt = /* @__PURE__ */ new Map();
  }
});

// backend/src/util.ts
import crypto2 from "node:crypto";
function nowIso() {
  return (/* @__PURE__ */ new Date()).toISOString();
}
function uuid() {
  return crypto2.randomUUID();
}
function sha256(value) {
  return crypto2.createHash("sha256").update(value).digest("hex");
}
function hmacHex(secret, value) {
  return crypto2.createHmac("sha256", secret).update(value).digest("hex");
}
function safeEqual(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) {
    crypto2.timingSafeEqual(left, left);
    return false;
  }
  return crypto2.timingSafeEqual(left, right);
}
function parseJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === "object") return value;
  if (typeof value !== "string") return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}
function asArray(value) {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string") {
    const parsed = parseJson(value, null);
    if (Array.isArray(parsed)) return parsed.map(String);
  }
  return [];
}
function todayInPt(date = /* @__PURE__ */ new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}
function weekdayInPt(date = /* @__PURE__ */ new Date()) {
  const label = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    weekday: "short"
  }).format(date);
  const map = {
    Mon: "mon",
    Tue: "tue",
    Wed: "wed",
    Thu: "thu",
    Fri: "fri",
    Sat: "sat",
    Sun: "sun"
  };
  return map[label] ?? "mon";
}
function minutesInPt(date = /* @__PURE__ */ new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return hour * 60 + minute;
}
function parseHm(value) {
  const [h, m] = value.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}
var init_util = __esm({
  "backend/src/util.ts"() {
  }
});

// backend/src/auth.ts
var auth_exports = {};
__export(auth_exports, {
  boardUnlocked: () => boardUnlocked,
  cookieHeader: () => cookieHeader,
  currentPerson: () => currentPerson,
  devIdentitySwitcher: () => devIdentitySwitcher,
  familyPassword: () => familyPassword,
  grokPersonSignedIn: () => grokPersonSignedIn,
  handleIdentity: () => handleIdentity,
  handleLock: () => handleLock,
  handleSession: () => handleSession,
  handleUnlock: () => handleUnlock,
  identityStatus: () => identityStatus,
  isProd: () => isProd,
  json: () => json,
  passwordConfigured: () => passwordConfigured,
  productionAuth: () => productionAuth,
  readCookie: () => readCookie,
  readJson: () => readJson,
  readRaw: () => readRaw,
  requireMember: () => requireMember,
  sameSiteOk: () => sameSiteOk,
  sessionValid: () => sessionValid,
  verifiedMember: () => verifiedMember
});
function isProd() {
  return process.env.NODE_ENV === "production";
}
function productionAuth() {
  return isProd() || Boolean(process.env.CURSOR_APP_ID?.trim());
}
function devIdentitySwitcher() {
  return !productionAuth();
}
function familyPassword() {
  const configured = process.env.MISSION_CONTROL_PASSWORD;
  if (typeof configured === "string" && configured.length > 0) return configured;
  if (!isProd()) return process.env.FAMILY_APP_DEV_PASSWORD || "family";
  return "";
}
function passwordConfigured() {
  return typeof process.env.MISSION_CONTROL_PASSWORD === "string" && process.env.MISSION_CONTROL_PASSWORD.length > 0 ? true : !isProd() && familyPassword().length > 0;
}
function authToken() {
  return hmacHex(familyPassword(), AUTH_TOKEN_DATA);
}
function passwordsMatch(input) {
  if (!passwordConfigured()) return false;
  const given = sha256(input);
  const expected = sha256(familyPassword());
  return safeEqual(given, expected);
}
async function grokPersonSignedIn(req) {
  const identity = await getIdentity(req);
  return identity.verified && identity.kind === "person";
}
async function verifiedMember(req) {
  const identity = await getIdentity(req);
  if (!identity.verified || identity.kind !== "person") return null;
  return FAMILY_EMAILS[identity.email.trim().toLowerCase()] ?? null;
}
async function identityStatus(req) {
  const identity = await getIdentity(req);
  if (!identity.verified || identity.kind !== "person") {
    return {
      signedInEmail: null,
      identityReason: identity.verified ? "not_a_person" : identity.reason,
      person: null
    };
  }
  const email = identity.email.trim();
  return {
    signedInEmail: email || null,
    identityReason: null,
    person: FAMILY_EMAILS[email.toLowerCase()] ?? null
  };
}
async function boardUnlocked(req) {
  if (await verifiedMember(req)) return true;
  if (productionAuth()) return false;
  if (sessionValid(req)) return true;
  return grokPersonSignedIn(req);
}
function readCookie(req, name) {
  const raw = req.headers.cookie;
  if (!raw) return "";
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return "";
}
function sessionValid(req) {
  if (!passwordConfigured()) return false;
  const token = readCookie(req, COOKIE);
  if (!token) return false;
  return safeEqual(token, authToken());
}
function currentPerson(req) {
  const person = readCookie(req, PERSON_COOKIE);
  if (person === "bruce" || person === "summer") return person;
  return null;
}
function requestIsHttps(req) {
  const forwarded = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  if (forwarded === "https") return true;
  if (forwarded === "http") return false;
  if (String(req.headers["x-forwarded-ssl"] || "").toLowerCase() === "on") return true;
  const socket = req.socket;
  if (socket?.encrypted) return true;
  return isProd();
}
function cookieHeader(req, name, value, clear = false) {
  const maxAge = clear ? 0 : COOKIE_MAX_AGE;
  const expires = clear ? (/* @__PURE__ */ new Date(0)).toUTCString() : new Date(Date.now() + COOKIE_MAX_AGE * 1e3).toUTCString();
  const parts = [
    `${name}=${clear ? "" : encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
    `Expires=${expires}`
  ];
  if (requestIsHttps(req)) parts.push("Secure");
  return parts.join("; ");
}
function clientIp(req) {
  return req.socket?.remoteAddress || String(req.headers["x-forwarded-for"] || "unknown");
}
function tooManyAttempts(ip) {
  const now = Date.now();
  const row = attempts.get(ip);
  if (!row || row.reset < now) {
    attempts.set(ip, { count: 0, reset: now + 15 * 60 * 1e3 });
    return false;
  }
  return row.count >= 12;
}
function recordAttempt(ip) {
  const now = Date.now();
  const row = attempts.get(ip);
  if (!row || row.reset < now) {
    attempts.set(ip, { count: 1, reset: now + 15 * 60 * 1e3 });
    return;
  }
  row.count += 1;
}
function sameSiteOk(req) {
  const site = req.headers["sec-fetch-site"];
  if (site === "same-origin" || site === "none") return true;
  if (site) return false;
  const origin = req.headers.origin;
  return Boolean(origin) && origin !== "null";
}
function json(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate");
  res.setHeader("CDN-Cache-Control", "no-store");
  res.setHeader("Vary", "Cookie");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
  res.end(JSON.stringify(body));
}
async function readRaw(req, limit = 256e3) {
  const existing = req.body;
  if (Buffer.isBuffer(existing)) return existing;
  if (typeof existing === "string") return Buffer.from(existing);
  if (existing && typeof existing === "object") return Buffer.from(JSON.stringify(existing));
  const chunks = [];
  let size = 0;
  await new Promise((resolve, reject) => {
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("too_large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve());
    req.on("error", reject);
  });
  return Buffer.concat(chunks);
}
async function readJson(req, limit = 256e3) {
  const parsedBody = req.body;
  if (parsedBody && typeof parsedBody === "object") return parsedBody;
  if (typeof parsedBody === "string") return JSON.parse(parsedBody || "{}");
  const raw = await readRaw(req, limit);
  if (!raw.length) return {};
  return JSON.parse(raw.toString("utf8"));
}
async function handleSession(req, res) {
  const grokSignedIn = await grokPersonSignedIn(req);
  const verified = await verifiedMember(req);
  if (productionAuth()) {
    const status = await identityStatus(req);
    json(res, 200, {
      unlocked: Boolean(status.person),
      person: status.person,
      needsIdentity: false,
      forbidden: false,
      grokSignedIn,
      allowDevSwitcher: false,
      production: true,
      signedInEmail: status.signedInEmail,
      identityReason: status.identityReason,
      member: status.person ? FAMILY_MEMBERS[status.person] : null
    });
    return;
  }
  const unlocked = Boolean(verified) || grokSignedIn || sessionValid(req);
  const person = verified ?? (unlocked ? currentPerson(req) : null);
  json(res, 200, {
    unlocked,
    person,
    needsIdentity: unlocked && !person,
    forbidden: false,
    grokSignedIn,
    allowDevSwitcher: devIdentitySwitcher(),
    production: false,
    signedInEmail: null,
    identityReason: null,
    member: person ? FAMILY_MEMBERS[person] : null
  });
}
async function handleUnlock(req, res, db) {
  if (productionAuth()) {
    json(res, 403, { error: "identity_required" });
    return;
  }
  if (!sameSiteOk(req)) {
    json(res, 403, { error: "forbidden" });
    return;
  }
  const ip = clientIp(req);
  if (tooManyAttempts(ip)) {
    json(res, 429, { error: "try_later" });
    return;
  }
  recordAttempt(ip);
  if (!passwordConfigured()) {
    json(res, 503, { error: "locked" });
    return;
  }
  let parsed;
  try {
    parsed = await readJson(req);
  } catch {
    json(res, 400, { error: "bad_request" });
    return;
  }
  const password = typeof parsed.password === "string" ? parsed.password : "";
  if (password.length > 256 || !passwordsMatch(password)) {
    json(res, 401, { error: "denied" });
    return;
  }
  json(
    res,
    200,
    { unlocked: true, needsIdentity: true },
    { "Set-Cookie": cookieHeader(req, COOKIE, authToken()) }
  );
  void db;
}
async function handleIdentity(req, res, db) {
  if (productionAuth() || !devIdentitySwitcher()) {
    json(res, 403, { error: "identity_locked" });
    return;
  }
  if (!await boardUnlocked(req)) {
    json(res, 401, { error: "locked" });
    return;
  }
  if (!sameSiteOk(req)) {
    json(res, 403, { error: "forbidden" });
    return;
  }
  let parsed;
  try {
    parsed = await readJson(req);
  } catch {
    json(res, 400, { error: "bad_request" });
    return;
  }
  const person = parsed.person;
  if (person !== "bruce" && person !== "summer") {
    json(res, 400, { error: "bad_person" });
    return;
  }
  const token = uuid();
  const issued = nowIso();
  const expires = new Date(Date.now() + COOKIE_MAX_AGE * 1e3).toISOString();
  await db.run(
    `INSERT INTO sessions (id, user_id, platform, auth_method, token_hash, issued_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [uuid(), person, "web_other", "password", sha256(token), issued, expires]
  );
  json(
    res,
    200,
    { person, role: "admin", fullAdmin: true, member: FAMILY_MEMBERS[person] },
    {
      "Set-Cookie": [cookieHeader(req, COOKIE, authToken()), cookieHeader(req, PERSON_COOKIE, person)]
    }
  );
}
function handleLock(req, res) {
  if (!sameSiteOk(req)) {
    json(res, 403, { error: "forbidden" });
    return;
  }
  json(
    res,
    200,
    { unlocked: false },
    { "Set-Cookie": [cookieHeader(req, COOKIE, "", true), cookieHeader(req, PERSON_COOKIE, "", true)] }
  );
}
async function requireMember(req, res) {
  const verified = await verifiedMember(req);
  if (verified) return verified;
  if (productionAuth()) {
    const signedIn = await grokPersonSignedIn(req);
    json(res, signedIn ? 403 : 401, { error: signedIn ? "forbidden" : "locked" });
    return null;
  }
  if (!await boardUnlocked(req)) {
    json(res, 401, { error: "locked" });
    return null;
  }
  const person = currentPerson(req);
  if (!person) {
    json(res, 401, { error: "identity_required" });
    return null;
  }
  return person;
}
var COOKIE, PERSON_COOKIE, COOKIE_MAX_AGE, AUTH_TOKEN_DATA, attempts, FAMILY_EMAILS;
var init_auth = __esm({
  "backend/src/auth.ts"() {
    init_auth_roles();
    init_identity();
    init_util();
    COOKIE = "mc_session";
    PERSON_COOKIE = "opsal_person";
    COOKIE_MAX_AGE = 15552e3;
    AUTH_TOKEN_DATA = "opsal-mission-control-auth-v1";
    attempts = /* @__PURE__ */ new Map();
    FAMILY_EMAILS = {
      "bopsal3@gmail.com": "bruce",
      "summer.opsal@gmail.com": "summer"
    };
  }
});

// backend/src/schema-text.ts
var POSTGRES_SCHEMA, SQLITE_SCHEMA;
var init_schema_text = __esm({
  "backend/src/schema-text.ts"() {
    POSTGRES_SCHEMA = `-- =====================================================================
-- Opsal Family App \u2014 foundational relational schema (PostgreSQL 15+)
-- ---------------------------------------------------------------------
-- Foundation only: users, sessions, devices/push tokens, module slots,
-- generic module items, board layout, audit log, bot sources, Bot Hub
-- message bus (bus_events, routing_rules, bot_dispatches, approvals),
-- notifications, and morning briefs. No module-specific tables yet;
-- each module adds its own tables when it is filled in.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
CREATE TYPE person_id          AS ENUM ('bruce', 'summer');
CREATE TYPE member_role        AS ENUM ('admin');
CREATE TYPE client_platform    AS ENUM ('android', 'web_ipad', 'web_desktop', 'web_other');
CREATE TYPE module_slot_id     AS ENUM ('goals', 'finance', 'homeschool', 'todos', 'groceries', 'meals', 'purchases', 'vacation', 'retirement', 'healthcare');
CREATE TYPE module_slot_status AS ENUM ('empty', 'in_design', 'in_build', 'live', 'paused');
CREATE TYPE actor_kind         AS ENUM ('person', 'bot', 'system');
CREATE TYPE bot_status         AS ENUM ('active', 'planned', 'private', 'retired');
CREATE TYPE autonomy_tier      AS ENUM ('auto', 'prep_and_show', 'always_ask');
CREATE TYPE approval_policy    AS ENUM ('either_admin', 'both_admins', 'affected_person', 'bruce_only', 'summer_only');
CREATE TYPE event_direction    AS ENUM ('inbound_to_hub', 'outbound_to_bot', 'bot_result', 'internal');
CREATE TYPE event_status       AS ENUM ('received', 'routed', 'unrouted', 'processed', 'ignored', 'rejected', 'failed');
CREATE TYPE dispatch_status    AS ENUM ('queued', 'awaiting_approval', 'approved', 'rejected', 'dispatched', 'in_progress', 'completed', 'failed', 'cancelled', 'expired');
CREATE TYPE notification_channel AS ENUM ('urgent', 'approvals', 'morning_brief', 'bot_updates', 'gentle_nudge');
CREATE TYPE brief_status       AS ENUM ('collecting', 'assembled', 'published', 'failed');

-- ---------------------------------------------------------------------
-- Users & sessions (Bruce and Summer, equal full admins)
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id            person_id PRIMARY KEY,
  display_name  text NOT NULL,
  login_email   text UNIQUE,
  role          member_role NOT NULL DEFAULT 'admin',
  full_admin    boolean NOT NULL DEFAULT true CHECK (full_admin),
  timezone      text NOT NULL DEFAULT 'America/Los_Angeles',
  created_at    timestamptz NOT NULL DEFAULT now()
);

INSERT INTO users (id, display_name) VALUES ('bruce', 'Bruce'), ('summer', 'Summer');

CREATE TABLE sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      person_id NOT NULL REFERENCES users(id),
  device_id    uuid,
  platform     client_platform NOT NULL,
  auth_method  text NOT NULL CHECK (auth_method IN ('passkey', 'google', 'magic_link')),
  token_hash   text NOT NULL UNIQUE,
  issued_at    timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz
);
CREATE INDEX sessions_user_idx ON sessions (user_id) WHERE revoked_at IS NULL;

-- ---------------------------------------------------------------------
-- Devices & push tokens
-- ---------------------------------------------------------------------
CREATE TABLE devices (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id          person_id NOT NULL REFERENCES users(id),
  platform          text NOT NULL CHECK (platform IN ('android', 'web')),
  push_token        text UNIQUE,
  app_version       text,
  os_version        text,
  device_model      text,
  enabled_channels  notification_channel[] NOT NULL DEFAULT ARRAY['urgent','approvals','morning_brief','bot_updates','gentle_nudge']::notification_channel[],
  registered_at     timestamptz NOT NULL DEFAULT now(),
  last_seen_at      timestamptz NOT NULL DEFAULT now(),
  invalidated_at    timestamptz
);
CREATE INDEX devices_owner_idx ON devices (owner_id) WHERE invalidated_at IS NULL;

ALTER TABLE sessions
  ADD CONSTRAINT sessions_device_fk FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE SET NULL;

CREATE TABLE quiet_hours_policies (
  user_id         person_id PRIMARY KEY REFERENCES users(id),
  enabled         boolean NOT NULL DEFAULT true,
  timezone        text NOT NULL DEFAULT 'America/Los_Angeles',
  windows         jsonb NOT NULL DEFAULT '[{"days":["mon","tue","wed","thu","fri","sat","sun"],"start":"21:30","end":"06:00"}]'::jsonb,
  behavior        text NOT NULL DEFAULT 'hold_until_end' CHECK (behavior IN ('hold_until_end', 'deliver_silently', 'drop_if_stale')),
  allow_channels  notification_channel[] NOT NULL DEFAULT ARRAY['urgent']::notification_channel[],
  shift_aware     boolean NOT NULL DEFAULT false,
  updated_by      person_id REFERENCES users(id),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

INSERT INTO quiet_hours_policies (user_id) VALUES ('bruce'), ('summer');

-- ---------------------------------------------------------------------
-- Module slots (8 empty slots) & generic items placeholder
-- ---------------------------------------------------------------------
CREATE TABLE module_slots (
  id                     module_slot_id PRIMARY KEY,
  title                  text NOT NULL,
  description            text,
  status                 module_slot_status NOT NULL DEFAULT 'empty',
  board_order            integer NOT NULL UNIQUE,
  suggested_fill_phase   smallint CHECK (suggested_fill_phase BETWEEN 1 AND 9),
  visual                 jsonb NOT NULL DEFAULT '{}'::jsonb,
  permissions            jsonb NOT NULL DEFAULT '{}'::jsonb,
  notifications          jsonb NOT NULL DEFAULT '{}'::jsonb,
  config                 jsonb NOT NULL DEFAULT '{}'::jsonb,
  manifest_version       integer NOT NULL DEFAULT 1,
  version                integer NOT NULL DEFAULT 1,
  updated_by_kind        actor_kind,
  updated_by_person      person_id REFERENCES users(id),
  updated_by_bot         text,
  updated_at             timestamptz NOT NULL DEFAULT now()
);

INSERT INTO module_slots (id, title, board_order, suggested_fill_phase) VALUES
  ('goals',      'Goals & Horizon',             1, 5),
  ('finance',    'Finance & Money Ladder',      2, 4),
  ('homeschool', 'Homeschool Studio',           3, 6),
  ('todos',      'Family To-Dos & Doable Wins', 4, 1),
  ('groceries',  'Grocery List',                5, 2),
  ('meals',      'Meal Planning',               6, 2),
  ('purchases',  'Purchases & Sales',           7, 3),
  ('vacation',   'Vacation & Trips',            8, 7),
  ('retirement', 'Retirement & Freedom',        9, 8),
  ('healthcare', 'Family Healthcare Hub',      10, 9);

-- Generic per-slot items so early modules and bot write-backs have a home
-- before a module defines its own tables. Module-specific columns go in data.
CREATE TABLE module_items (
  id                 text PRIMARY KEY,
  slot_id            module_slot_id NOT NULL REFERENCES module_slots(id),
  kind               text NOT NULL DEFAULT 'item',
  title              text NOT NULL,
  status             text NOT NULL DEFAULT 'open',
  tags               text[] NOT NULL DEFAULT '{}',
  data               jsonb NOT NULL DEFAULT '{}'::jsonb,
  owner_id           person_id REFERENCES users(id),
  version            integer NOT NULL DEFAULT 1,
  created_by_kind    actor_kind NOT NULL,
  created_by_person  person_id REFERENCES users(id),
  created_by_bot     text,
  updated_by_kind    actor_kind NOT NULL,
  updated_by_person  person_id REFERENCES users(id),
  updated_by_bot     text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  deleted_at         timestamptz
);
CREATE INDEX module_items_slot_idx ON module_items (slot_id, status) WHERE deleted_at IS NULL;
CREATE INDEX module_items_tags_idx ON module_items USING gin (tags);

-- Shared board layout (order, hidden slots, theme). Editable by either admin.
CREATE TABLE board_layout (
  id              smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  slot_order      module_slot_id[] NOT NULL DEFAULT ARRAY['goals','finance','homeschool','todos','groceries','meals','purchases','vacation','retirement','healthcare']::module_slot_id[],
  hidden_slots    module_slot_id[] NOT NULL DEFAULT '{}',
  theme           jsonb NOT NULL DEFAULT '{}'::jsonb,
  version         integer NOT NULL DEFAULT 1,
  updated_by      person_id REFERENCES users(id),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
INSERT INTO board_layout (id) VALUES (1);

-- ---------------------------------------------------------------------
-- Bot sources
-- ---------------------------------------------------------------------
CREATE TABLE bot_sources (
  id                   text PRIMARY KEY,
  display_name         text NOT NULL,
  owner                text NOT NULL DEFAULT 'family' CHECK (owner IN ('bruce', 'summer', 'family')),
  status               bot_status NOT NULL DEFAULT 'planned',
  transport            text NOT NULL DEFAULT 'webhook_push' CHECK (transport IN ('webhook_push', 'polling_pull', 'manual_relay')),
  writable_slots       module_slot_id[] NOT NULL DEFAULT '{}',
  allowed_event_types  text[] NOT NULL DEFAULT '{}',
  default_autonomy     autonomy_tier NOT NULL DEFAULT 'prep_and_show',
  credential_ref       text,
  webhook_url          text,
  notes                text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

INSERT INTO bot_sources (id, display_name, owner, status, default_autonomy, notes) VALUES
  ('chief-bot',        'Chief Bot',          'bruce',  'active',  'prep_and_show', NULL),
  ('summer-boss-bot',  'Summer''s Boss Bot', 'summer', 'active',  'prep_and_show', 'Summer has full admin authority.'),
  ('cal',              'Cal',                'family', 'active',  'prep_and_show', NULL),
  ('meal-bot',         'Meal Bot',           'family', 'active',  'prep_and_show', NULL),
  ('ramit-bot',        'Ramit Bot',          'family', 'active',  'prep_and_show', NULL),
  ('homeschool-bot',   'Homeschool Bot',     'summer', 'active',  'prep_and_show', NULL),
  ('mark',             'Mark',               'family', 'active',  'prep_and_show', 'Buying and selling.'),
  ('scratch-pad',      'Scratch Pad',        'bruce',  'private', 'always_ask',    'Only idea.promoted after Bruce says "promote this".'),
  ('vacation-planner', 'Vacation Planner',   'family', 'planned', 'prep_and_show', NULL),
  ('maintenance',      'Maintenance',        'family', 'planned', 'prep_and_show', NULL),
  ('healthcare',       'Healthcare',         'family', 'planned', 'always_ask',    NULL),
  ('call-bot',         'Call Bot',           'family', 'planned', 'always_ask',    'Human approval before dialing.');

UPDATE bot_sources SET transport = 'manual_relay' WHERE id = 'scratch-pad';

-- Replay protection for bot webhooks
CREATE TABLE bot_webhook_receipts (
  bot_id           text NOT NULL REFERENCES bot_sources(id),
  idempotency_key  text NOT NULL,
  received_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (bot_id, idempotency_key)
);

-- ---------------------------------------------------------------------
-- Bot Hub message bus
-- ---------------------------------------------------------------------
CREATE TABLE bus_events (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type             text NOT NULL,
  direction        event_direction NOT NULL DEFAULT 'inbound_to_hub',
  status           event_status NOT NULL DEFAULT 'received',
  source_kind      text NOT NULL CHECK (source_kind IN ('app', 'bot', 'system')),
  source_person    person_id REFERENCES users(id),
  source_bot       text REFERENCES bot_sources(id),
  source_surface   text,
  module_slot      module_slot_id REFERENCES module_slots(id),
  payload          jsonb NOT NULL DEFAULT '{}'::jsonb,
  tags             text[] NOT NULL DEFAULT '{}',
  actor_kind       actor_kind NOT NULL,
  actor_person     person_id REFERENCES users(id),
  actor_bot        text REFERENCES bot_sources(id),
  autonomy_tier    autonomy_tier NOT NULL DEFAULT 'prep_and_show',
  correlation_id   uuid NOT NULL,
  causation_id     uuid REFERENCES bus_events(id),
  idempotency_key  text,
  occurred_at      timestamptz NOT NULL DEFAULT now(),
  received_at      timestamptz NOT NULL DEFAULT now(),
  schema_version   smallint NOT NULL DEFAULT 1
);
CREATE INDEX bus_events_correlation_idx ON bus_events (correlation_id, received_at);
CREATE INDEX bus_events_type_idx ON bus_events (type, received_at DESC);
CREATE INDEX bus_events_tags_idx ON bus_events USING gin (tags);
CREATE UNIQUE INDEX bus_events_idem_idx ON bus_events (source_bot, idempotency_key) WHERE idempotency_key IS NOT NULL AND source_bot IS NOT NULL;

CREATE TABLE routing_rules (
  id                  text PRIMARY KEY,
  name                text NOT NULL,
  enabled             boolean NOT NULL DEFAULT true,
  priority            integer NOT NULL DEFAULT 100,
  match               jsonb NOT NULL,
  target_kind         text NOT NULL CHECK (target_kind IN ('bot', 'board', 'brief_collector')),
  target_bot          text REFERENCES bot_sources(id),
  target_notify       text[] NOT NULL DEFAULT '{}',
  autonomy_tier       autonomy_tier NOT NULL DEFAULT 'prep_and_show',
  approval_policy     approval_policy,
  continue_matching   boolean NOT NULL DEFAULT false,
  max_chain_depth     smallint NOT NULL DEFAULT 3,
  notes               text,
  updated_by          person_id REFERENCES users(id),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (target_kind <> 'bot' OR target_bot IS NOT NULL)
);

INSERT INTO routing_rules (id, name, priority, match, target_kind, target_bot, target_notify, autonomy_tier, approval_policy, enabled, notes) VALUES
  ('route-sell-to-mark', 'Sell requests go to Mark', 10,
   '{"eventTypes":["purchase.sell_requested","todo.created","todo.tagged"],"anyTags":["sell","marketplace","facebook_marketplace"]}',
   'bot', 'mark', '{}', 'prep_and_show', 'either_admin', true, 'Mark drafts the listing; posting publicly requires a human yes.'),
  ('route-buy-to-mark', 'Buy/research requests go to Mark', 20,
   '{"eventTypes":["purchase.buy_requested","purchase.research_requested"]}',
   'bot', 'mark', '{}', 'prep_and_show', 'either_admin', true, NULL),
  ('route-mark-listing-status', 'Mark listing/sale status flows back to the board', 10,
   '{"eventTypes":["listing.*","purchase.status_updated"],"sourceBots":["mark"]}',
   'board', NULL, '{bruce,summer}', 'auto', NULL, true, NULL),
  ('route-health-appointment-needed', 'Healthcare flags needed appointment -> Call Bot (always ask)', 10,
   '{"eventTypes":["health.appointment_needed","appointment.needed"],"sourceBots":["healthcare"]}',
   'bot', 'call-bot', '{}', 'always_ask', 'either_admin', true, 'Human confirms the date and approves before Call Bot dials.'),
  ('route-appointment-booked', 'Booking confirmation flows back to the board', 10,
   '{"eventTypes":["appointment.booked","call.completed"],"sourceBots":["call-bot"]}',
   'board', NULL, '{bruce,summer}', 'auto', NULL, true, NULL),
  ('route-meals-to-meal-bot', 'Meal plan day due goes to Meal Bot', 30,
   '{"eventTypes":["meal.plan_day_due"]}',
   'bot', 'meal-bot', '{}', 'prep_and_show', NULL, true, NULL),
  ('route-homeschool-to-homeschool-bot', 'Homeschool prep requests go to Homeschool Bot', 30,
   '{"eventTypes":["homeschool.*"],"moduleSlots":["homeschool"]}',
   'bot', 'homeschool-bot', '{}', 'prep_and_show', NULL, true, NULL),
  ('route-trip-to-vacation-planner', 'Trip planning goes to Vacation Planner (future bot)', 30,
   '{"eventTypes":["trip.planning_started"]}',
   'bot', 'vacation-planner', '{}', 'prep_and_show', NULL, false, NULL),
  ('route-maintenance-to-maintenance-bot', 'Home maintenance to-dos go to Maintenance (future bot)', 30,
   '{"eventTypes":["todo.created","todo.tagged"],"anyTags":["maintenance"],"moduleSlots":["todos"]}',
   'bot', 'maintenance', '{}', 'prep_and_show', NULL, false, NULL),
  ('route-brief-standup', 'Specialist standups go to the Morning Brief collector', 5,
   '{"eventTypes":["brief.standup_submitted"]}',
   'brief_collector', NULL, '{}', 'auto', NULL, true, NULL),
  ('route-scratch-pad-promoted', 'Promoted Scratch Pad ideas go to the board for Bruce + Chief Bot review', 5,
   '{"eventTypes":["idea.promoted"],"sourceBots":["scratch-pad"]}',
   'board', NULL, '{bruce}', 'always_ask', 'bruce_only', true, 'Only after Bruce explicitly says "promote this".');

CREATE TABLE bot_dispatches (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id            uuid NOT NULL REFERENCES bus_events(id),
  correlation_id      uuid NOT NULL,
  routing_rule_id     text REFERENCES routing_rules(id),
  target_bot          text NOT NULL REFERENCES bot_sources(id),
  parent_dispatch_id  uuid REFERENCES bot_dispatches(id),
  chain_depth         smallint NOT NULL DEFAULT 0,
  autonomy_tier       autonomy_tier NOT NULL,
  approval_policy     approval_policy,
  status              dispatch_status NOT NULL DEFAULT 'queued',
  instruction         jsonb NOT NULL DEFAULT '{}'::jsonb,
  prepared_result     jsonb,
  result              jsonb,
  attempts            integer NOT NULL DEFAULT 0,
  last_error          text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  dispatched_at       timestamptz,
  completed_at        timestamptz,
  approval_expires_at timestamptz
);
CREATE INDEX bot_dispatches_status_idx ON bot_dispatches (status, updated_at);
CREATE INDEX bot_dispatches_corr_idx ON bot_dispatches (correlation_id);
CREATE INDEX bot_dispatches_bot_idx ON bot_dispatches (target_bot, status);

CREATE TABLE dispatch_status_history (
  id            bigserial PRIMARY KEY,
  dispatch_id   uuid NOT NULL REFERENCES bot_dispatches(id) ON DELETE CASCADE,
  from_status   dispatch_status,
  to_status     dispatch_status NOT NULL,
  actor_kind    actor_kind NOT NULL,
  actor_person  person_id REFERENCES users(id),
  actor_bot     text REFERENCES bot_sources(id),
  note          text,
  at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE dispatch_approvals (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatch_id  uuid NOT NULL REFERENCES bot_dispatches(id) ON DELETE CASCADE,
  decided_by   person_id NOT NULL REFERENCES users(id),
  decision     text NOT NULL CHECK (decision IN ('approve', 'reject', 'request_changes')),
  note         text,
  decided_via  text NOT NULL DEFAULT 'android' CHECK (decided_via IN ('android', 'web', 'voice', 'slack')),
  decided_at   timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Notifications: rules + delivery log
-- ---------------------------------------------------------------------
CREATE TABLE notification_rules (
  id               text PRIMARY KEY,
  name             text NOT NULL,
  enabled          boolean NOT NULL DEFAULT true,
  trigger_event    text NOT NULL,
  module_slot      module_slot_id REFERENCES module_slots(id),
  channel          notification_channel NOT NULL,
  recipients       text NOT NULL DEFAULT 'both' CHECK (recipients IN ('both', 'bruce', 'summer', 'actor_only', 'other_person')),
  title_template   text NOT NULL,
  body_template    text NOT NULL,
  deep_link        text,
  updated_by       person_id REFERENCES users(id),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notification_deliveries (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id        uuid REFERENCES devices(id) ON DELETE SET NULL,
  recipient        person_id NOT NULL REFERENCES users(id),
  channel          notification_channel NOT NULL,
  payload          jsonb NOT NULL,
  correlation_id   uuid,
  state            text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'held_quiet_hours', 'sent', 'failed', 'dropped', 'opened')),
  deliver_after    timestamptz,
  fcm_message_id   text,
  error            text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  sent_at          timestamptz
);
CREATE INDEX notification_deliveries_pending_idx ON notification_deliveries (state, deliver_after);

-- ---------------------------------------------------------------------
-- Morning Meeting Brief
-- ---------------------------------------------------------------------
CREATE TABLE morning_brief_standups (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_date    date NOT NULL,
  bot_id        text NOT NULL REFERENCES bot_sources(id),
  submission    jsonb NOT NULL,
  submitted_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (brief_date, bot_id)
);

CREATE TABLE morning_briefs (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_date         date NOT NULL UNIQUE,
  status             brief_status NOT NULL DEFAULT 'collecting',
  sections           jsonb NOT NULL DEFAULT '[]'::jsonb,
  received_from      text[] NOT NULL DEFAULT '{}',
  missing_from       text[] NOT NULL DEFAULT '{}',
  short_text         text,
  voice_script       text,
  voice_audio_url    text,
  voice_status       text CHECK (voice_status IN ('pending', 'ready', 'failed')),
  assembled_at       timestamptz,
  published_at       timestamptz,
  acknowledged_by    person_id[] NOT NULL DEFAULT '{}'
);

-- ---------------------------------------------------------------------
-- Audit log (who updated what, from where)
-- ---------------------------------------------------------------------
CREATE TABLE audit_log (
  id             bigserial PRIMARY KEY,
  at             timestamptz NOT NULL DEFAULT now(),
  actor_kind     actor_kind NOT NULL,
  actor_person   person_id REFERENCES users(id),
  actor_bot      text REFERENCES bot_sources(id),
  actor_system   text,
  action         text NOT NULL CHECK (action IN ('create','update','complete','delete','restore','reorder','configure','approve','reject','dispatch','login','logout')),
  entity_type    text NOT NULL,
  entity_id      text NOT NULL,
  module_slot    module_slot_id REFERENCES module_slots(id),
  via            text NOT NULL,
  before_state   jsonb,
  after_state    jsonb,
  summary        text NOT NULL
);
CREATE INDEX audit_log_entity_idx ON audit_log (entity_type, entity_id, at DESC);
CREATE INDEX audit_log_actor_idx ON audit_log (actor_person, at DESC);

-- Audit log is append-only.
CREATE OR REPLACE FUNCTION audit_log_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_no_update_delete
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_immutable();
`;
    SQLITE_SCHEMA = "-- SQLite / local-dev equivalent of backend/schema.sql\nPRAGMA foreign_keys = ON;\n\nCREATE TABLE IF NOT EXISTS users (\n  id            TEXT PRIMARY KEY,\n  display_name  TEXT NOT NULL,\n  login_email   TEXT UNIQUE,\n  role          TEXT NOT NULL DEFAULT 'admin',\n  full_admin    INTEGER NOT NULL DEFAULT 1 CHECK (full_admin = 1),\n  timezone      TEXT NOT NULL DEFAULT 'America/Los_Angeles',\n  created_at    TEXT NOT NULL DEFAULT (datetime('now'))\n);\n\nCREATE TABLE IF NOT EXISTS sessions (\n  id           TEXT PRIMARY KEY,\n  user_id      TEXT NOT NULL REFERENCES users(id),\n  device_id    TEXT,\n  platform     TEXT NOT NULL,\n  auth_method  TEXT NOT NULL,\n  token_hash   TEXT NOT NULL UNIQUE,\n  issued_at    TEXT NOT NULL,\n  expires_at   TEXT NOT NULL,\n  revoked_at   TEXT\n);\n\nCREATE TABLE IF NOT EXISTS devices (\n  id                TEXT PRIMARY KEY,\n  owner_id          TEXT NOT NULL REFERENCES users(id),\n  platform          TEXT NOT NULL CHECK (platform IN ('android', 'web')),\n  push_token        TEXT UNIQUE,\n  app_version       TEXT,\n  os_version        TEXT,\n  device_model      TEXT,\n  enabled_channels  TEXT NOT NULL,\n  registered_at     TEXT NOT NULL,\n  last_seen_at      TEXT NOT NULL,\n  invalidated_at    TEXT\n);\n\nCREATE TABLE IF NOT EXISTS quiet_hours_policies (\n  user_id         TEXT PRIMARY KEY REFERENCES users(id),\n  enabled         INTEGER NOT NULL DEFAULT 1,\n  timezone        TEXT NOT NULL DEFAULT 'America/Los_Angeles',\n  windows         TEXT NOT NULL,\n  behavior        TEXT NOT NULL DEFAULT 'hold_until_end',\n  allow_channels  TEXT NOT NULL,\n  shift_aware     INTEGER NOT NULL DEFAULT 0,\n  updated_by      TEXT REFERENCES users(id),\n  updated_at      TEXT NOT NULL\n);\n\nCREATE TABLE IF NOT EXISTS module_slots (\n  id                     TEXT PRIMARY KEY,\n  title                  TEXT NOT NULL,\n  description            TEXT,\n  status                 TEXT NOT NULL DEFAULT 'empty',\n  board_order            INTEGER NOT NULL UNIQUE,\n  suggested_fill_phase   INTEGER,\n  visual                 TEXT NOT NULL DEFAULT '{}',\n  permissions            TEXT NOT NULL DEFAULT '{}',\n  notifications          TEXT NOT NULL DEFAULT '{}',\n  config                 TEXT NOT NULL DEFAULT '{}',\n  manifest_version       INTEGER NOT NULL DEFAULT 1,\n  version                INTEGER NOT NULL DEFAULT 1,\n  updated_by_kind        TEXT,\n  updated_by_person      TEXT REFERENCES users(id),\n  updated_by_bot         TEXT,\n  updated_at             TEXT NOT NULL\n);\n\nCREATE TABLE IF NOT EXISTS module_items (\n  id                 TEXT PRIMARY KEY,\n  slot_id            TEXT NOT NULL REFERENCES module_slots(id),\n  kind               TEXT NOT NULL DEFAULT 'item',\n  title              TEXT NOT NULL,\n  status             TEXT NOT NULL DEFAULT 'open',\n  tags               TEXT NOT NULL DEFAULT '[]',\n  data               TEXT NOT NULL DEFAULT '{}',\n  owner_id           TEXT REFERENCES users(id),\n  version            INTEGER NOT NULL DEFAULT 1,\n  created_by_kind    TEXT NOT NULL,\n  created_by_person  TEXT REFERENCES users(id),\n  created_by_bot     TEXT,\n  updated_by_kind    TEXT NOT NULL,\n  updated_by_person  TEXT REFERENCES users(id),\n  updated_by_bot     TEXT,\n  created_at         TEXT NOT NULL,\n  updated_at         TEXT NOT NULL,\n  deleted_at         TEXT\n);\n\nCREATE TABLE IF NOT EXISTS board_layout (\n  id              INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),\n  slot_order      TEXT NOT NULL,\n  hidden_slots    TEXT NOT NULL DEFAULT '[]',\n  theme           TEXT NOT NULL DEFAULT '{}',\n  version         INTEGER NOT NULL DEFAULT 1,\n  updated_by      TEXT REFERENCES users(id),\n  updated_at      TEXT NOT NULL\n);\n\nCREATE TABLE IF NOT EXISTS bot_sources (\n  id                   TEXT PRIMARY KEY,\n  display_name         TEXT NOT NULL,\n  owner                TEXT NOT NULL DEFAULT 'family',\n  status               TEXT NOT NULL DEFAULT 'planned',\n  transport            TEXT NOT NULL DEFAULT 'webhook_push',\n  writable_slots       TEXT NOT NULL DEFAULT '[]',\n  allowed_event_types  TEXT NOT NULL DEFAULT '[]',\n  default_autonomy     TEXT NOT NULL DEFAULT 'prep_and_show',\n  credential_ref       TEXT,\n  webhook_url          TEXT,\n  notes                TEXT,\n  created_at           TEXT NOT NULL,\n  updated_at           TEXT NOT NULL\n);\n\nCREATE TABLE IF NOT EXISTS bot_webhook_receipts (\n  bot_id           TEXT NOT NULL REFERENCES bot_sources(id),\n  idempotency_key  TEXT NOT NULL,\n  received_at      TEXT NOT NULL,\n  PRIMARY KEY (bot_id, idempotency_key)\n);\n\nCREATE TABLE IF NOT EXISTS bus_events (\n  id               TEXT PRIMARY KEY,\n  type             TEXT NOT NULL,\n  direction        TEXT NOT NULL DEFAULT 'inbound_to_hub',\n  status           TEXT NOT NULL DEFAULT 'received',\n  source_kind      TEXT NOT NULL,\n  source_person    TEXT REFERENCES users(id),\n  source_bot       TEXT REFERENCES bot_sources(id),\n  source_surface   TEXT,\n  module_slot      TEXT REFERENCES module_slots(id),\n  payload          TEXT NOT NULL DEFAULT '{}',\n  tags             TEXT NOT NULL DEFAULT '[]',\n  actor_kind       TEXT NOT NULL,\n  actor_person     TEXT REFERENCES users(id),\n  actor_bot        TEXT REFERENCES bot_sources(id),\n  autonomy_tier    TEXT NOT NULL DEFAULT 'prep_and_show',\n  correlation_id   TEXT NOT NULL,\n  causation_id     TEXT REFERENCES bus_events(id),\n  idempotency_key  TEXT,\n  occurred_at      TEXT NOT NULL,\n  received_at      TEXT NOT NULL,\n  schema_version   INTEGER NOT NULL DEFAULT 1\n);\n\nCREATE TABLE IF NOT EXISTS routing_rules (\n  id                  TEXT PRIMARY KEY,\n  name                TEXT NOT NULL,\n  enabled             INTEGER NOT NULL DEFAULT 1,\n  priority            INTEGER NOT NULL DEFAULT 100,\n  match               TEXT NOT NULL,\n  target_kind         TEXT NOT NULL,\n  target_bot          TEXT REFERENCES bot_sources(id),\n  target_notify       TEXT NOT NULL DEFAULT '[]',\n  autonomy_tier       TEXT NOT NULL DEFAULT 'prep_and_show',\n  approval_policy     TEXT,\n  continue_matching   INTEGER NOT NULL DEFAULT 0,\n  max_chain_depth     INTEGER NOT NULL DEFAULT 3,\n  notes               TEXT,\n  updated_by          TEXT REFERENCES users(id),\n  updated_at          TEXT NOT NULL\n);\n\nCREATE TABLE IF NOT EXISTS bot_dispatches (\n  id                  TEXT PRIMARY KEY,\n  event_id            TEXT NOT NULL REFERENCES bus_events(id),\n  correlation_id      TEXT NOT NULL,\n  routing_rule_id     TEXT REFERENCES routing_rules(id),\n  target_bot          TEXT NOT NULL REFERENCES bot_sources(id),\n  parent_dispatch_id  TEXT REFERENCES bot_dispatches(id),\n  chain_depth         INTEGER NOT NULL DEFAULT 0,\n  autonomy_tier       TEXT NOT NULL,\n  approval_policy     TEXT,\n  status              TEXT NOT NULL DEFAULT 'queued',\n  instruction         TEXT NOT NULL DEFAULT '{}',\n  prepared_result     TEXT,\n  result              TEXT,\n  attempts            INTEGER NOT NULL DEFAULT 0,\n  last_error          TEXT,\n  created_at          TEXT NOT NULL,\n  updated_at          TEXT NOT NULL,\n  dispatched_at       TEXT,\n  completed_at        TEXT,\n  approval_expires_at TEXT\n);\n\nCREATE TABLE IF NOT EXISTS dispatch_status_history (\n  id            INTEGER PRIMARY KEY AUTOINCREMENT,\n  dispatch_id   TEXT NOT NULL REFERENCES bot_dispatches(id) ON DELETE CASCADE,\n  from_status   TEXT,\n  to_status     TEXT NOT NULL,\n  actor_kind    TEXT NOT NULL,\n  actor_person  TEXT REFERENCES users(id),\n  actor_bot     TEXT REFERENCES bot_sources(id),\n  note          TEXT,\n  at            TEXT NOT NULL\n);\n\nCREATE TABLE IF NOT EXISTS dispatch_approvals (\n  id           TEXT PRIMARY KEY,\n  dispatch_id  TEXT NOT NULL REFERENCES bot_dispatches(id) ON DELETE CASCADE,\n  decided_by   TEXT NOT NULL REFERENCES users(id),\n  decision     TEXT NOT NULL,\n  note         TEXT,\n  decided_via  TEXT NOT NULL DEFAULT 'web',\n  chosen_option TEXT,\n  decided_at   TEXT NOT NULL\n);\n\nCREATE TABLE IF NOT EXISTS notification_rules (\n  id               TEXT PRIMARY KEY,\n  name             TEXT NOT NULL,\n  enabled          INTEGER NOT NULL DEFAULT 1,\n  trigger_event    TEXT NOT NULL,\n  module_slot      TEXT REFERENCES module_slots(id),\n  channel          TEXT NOT NULL,\n  recipients       TEXT NOT NULL DEFAULT 'both',\n  title_template   TEXT NOT NULL,\n  body_template    TEXT NOT NULL,\n  deep_link        TEXT,\n  updated_by       TEXT REFERENCES users(id),\n  updated_at       TEXT NOT NULL\n);\n\nCREATE TABLE IF NOT EXISTS notification_deliveries (\n  id               TEXT PRIMARY KEY,\n  device_id        TEXT REFERENCES devices(id) ON DELETE SET NULL,\n  recipient        TEXT NOT NULL REFERENCES users(id),\n  channel          TEXT NOT NULL,\n  payload          TEXT NOT NULL,\n  correlation_id   TEXT,\n  state            TEXT NOT NULL DEFAULT 'pending',\n  deliver_after    TEXT,\n  fcm_message_id   TEXT,\n  error            TEXT,\n  created_at       TEXT NOT NULL,\n  sent_at          TEXT\n);\n\nCREATE TABLE IF NOT EXISTS morning_brief_standups (\n  id            TEXT PRIMARY KEY,\n  brief_date    TEXT NOT NULL,\n  bot_id        TEXT NOT NULL REFERENCES bot_sources(id),\n  submission    TEXT NOT NULL,\n  submitted_at  TEXT NOT NULL,\n  UNIQUE (brief_date, bot_id)\n);\n\nCREATE TABLE IF NOT EXISTS morning_briefs (\n  id                 TEXT PRIMARY KEY,\n  brief_date         TEXT NOT NULL UNIQUE,\n  status             TEXT NOT NULL DEFAULT 'collecting',\n  sections           TEXT NOT NULL DEFAULT '[]',\n  received_from      TEXT NOT NULL DEFAULT '[]',\n  missing_from       TEXT NOT NULL DEFAULT '[]',\n  short_text         TEXT,\n  voice_script       TEXT,\n  voice_audio_url    TEXT,\n  voice_status       TEXT,\n  assembled_at       TEXT,\n  published_at       TEXT,\n  acknowledged_by    TEXT NOT NULL DEFAULT '[]'\n);\n\nCREATE TABLE IF NOT EXISTS audit_log (\n  id             INTEGER PRIMARY KEY AUTOINCREMENT,\n  at             TEXT NOT NULL,\n  actor_kind     TEXT NOT NULL,\n  actor_person   TEXT REFERENCES users(id),\n  actor_bot      TEXT REFERENCES bot_sources(id),\n  actor_system   TEXT,\n  action         TEXT NOT NULL,\n  entity_type    TEXT NOT NULL,\n  entity_id      TEXT NOT NULL,\n  module_slot    TEXT REFERENCES module_slots(id),\n  via            TEXT NOT NULL,\n  before_state   TEXT,\n  after_state    TEXT,\n  summary        TEXT NOT NULL\n);\n\nCREATE TRIGGER IF NOT EXISTS audit_log_no_update\nBEFORE UPDATE ON audit_log\nBEGIN\n  SELECT RAISE(ABORT, 'audit_log is append-only');\nEND;\n\nCREATE TRIGGER IF NOT EXISTS audit_log_no_delete\nBEFORE DELETE ON audit_log\nBEGIN\n  SELECT RAISE(ABORT, 'audit_log is append-only');\nEND;\n";
  }
});

// backend/src/db.ts
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import pg from "pg";
import { fileURLToPath } from "node:url";
function sqliteParams(params) {
  return params.map((value) => {
    if (typeof value === "boolean") return value ? 1 : 0;
    if (value instanceof Date) return value.toISOString();
    return value;
  });
}
function toPg(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}
function sqlitePath() {
  if (process.env.SQLITE_PATH) return process.env.SQLITE_PATH;
  const preferred = path.join(ROOT, "data", "opsal-family.sqlite");
  try {
    fs.mkdirSync(path.dirname(preferred), { recursive: true });
    fs.accessSync(path.dirname(preferred), fs.constants.W_OK);
    return preferred;
  } catch {
    return path.join("/tmp", "opsal-family.sqlite");
  }
}
async function openDatabase() {
  const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
  if (published && !process.env.DATABASE_URL?.trim()) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  if (process.env.DATABASE_URL) {
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const db2 = new PostgresDb(pool);
    const ready = await db2.queryOne("SELECT to_regclass('public.users') as name");
    if (!ready?.name) {
      await db2.exec(POSTGRES_SCHEMA);
    }
    await db2.exec(`
      ALTER TABLE sessions DROP CONSTRAINT IF EXISTS sessions_auth_method_check;
      ALTER TABLE sessions ADD CONSTRAINT sessions_auth_method_check
        CHECK (auth_method IN ('passkey', 'google', 'magic_link', 'password'));
      ALTER TABLE dispatch_approvals ADD COLUMN IF NOT EXISTS chosen_option jsonb;
      CREATE TABLE IF NOT EXISTS bot_credentials (
        bot_id text PRIMARY KEY REFERENCES bot_sources(id),
        secret text NOT NULL
      );
    `);
    await db2.exec(`ALTER TYPE module_slot_id ADD VALUE IF NOT EXISTS 'meals'`);
    await db2.exec(`ALTER TYPE module_slot_id ADD VALUE IF NOT EXISTS 'healthcare'`);
    await db2.exec(`
      ALTER TABLE module_slots DROP CONSTRAINT IF EXISTS module_slots_suggested_fill_phase_check;
      ALTER TABLE module_slots ADD CONSTRAINT module_slots_suggested_fill_phase_check
        CHECK (suggested_fill_phase IS NULL OR suggested_fill_phase BETWEEN 1 AND 9);
    `);
    const itemId = await db2.queryOne(
      "SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'module_items' AND column_name = 'id'"
    );
    if (itemId?.data_type === "uuid") {
      await db2.exec(`
        ALTER TABLE module_items ALTER COLUMN id DROP DEFAULT;
        ALTER TABLE module_items ALTER COLUMN id TYPE text USING id::text;
      `);
    }
    return db2;
  }
  const file = sqlitePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new DatabaseSync(file);
  sqlite.exec("PRAGMA foreign_keys = ON;");
  const db = new SqliteDb(sqlite);
  await db.exec(SQLITE_SCHEMA);
  await db.exec(`
    CREATE TABLE IF NOT EXISTS bot_credentials (
      bot_id TEXT PRIMARY KEY REFERENCES bot_sources(id),
      secret TEXT NOT NULL
    );
  `);
  return db;
}
function jsonParam(db, value) {
  void db;
  return JSON.stringify(value ?? null);
}
var ROOT, SqliteDb, PostgresDb;
var init_db = __esm({
  "backend/src/db.ts"() {
    init_schema_text();
    ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
    SqliteDb = class {
      constructor(db) {
        this.db = db;
      }
      db;
      dialect = "sqlite";
      async exec(sql) {
        this.db.exec(sql);
      }
      async query(sql, params = []) {
        const stmt = this.db.prepare(sql);
        return stmt.all(...sqliteParams(params));
      }
      async queryOne(sql, params = []) {
        const stmt = this.db.prepare(sql);
        return stmt.get(...sqliteParams(params)) ?? void 0;
      }
      async run(sql, params = []) {
        const stmt = this.db.prepare(sql);
        stmt.run(...sqliteParams(params));
      }
      async close() {
        this.db.close();
      }
    };
    PostgresDb = class {
      constructor(pool) {
        this.pool = pool;
      }
      pool;
      dialect = "postgres";
      async exec(sql) {
        await this.pool.query(sql);
      }
      async query(sql, params = []) {
        const result = await this.pool.query(toPg(sql), params);
        return result.rows;
      }
      async queryOne(sql, params = []) {
        const rows = await this.query(sql, params);
        return rows[0];
      }
      async run(sql, params = []) {
        await this.pool.query(toPg(sql), params);
      }
      async close() {
        await this.pool.end();
      }
    };
  }
});

// backend/src/audit.ts
async function writeAudit(db, entry) {
  await db.run(
    `INSERT INTO audit_log (at, actor_kind, actor_person, actor_bot, actor_system, action, entity_type, entity_id, module_slot, via, before_state, after_state, summary)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      nowIso(),
      entry.actor.kind,
      entry.actor.kind === "person" ? entry.actor.personId : null,
      entry.actor.kind === "bot" ? entry.actor.botId : null,
      entry.actor.kind === "system" ? entry.actor.component : null,
      entry.action,
      entry.entityType,
      entry.entityId,
      entry.moduleSlot ?? null,
      entry.via,
      entry.before == null ? null : jsonParam(db, entry.before),
      entry.after == null ? null : jsonParam(db, entry.after),
      entry.summary
    ]
  );
}
function personActor(personId) {
  return { kind: "person", personId };
}
var init_audit = __esm({
  "backend/src/audit.ts"() {
    init_db();
    init_util();
  }
});

// shared/notifications.ts
var NOTIFICATION_CHANNELS, DEFAULT_QUIET_HOURS;
var init_notifications = __esm({
  "shared/notifications.ts"() {
    NOTIFICATION_CHANNELS = {
      urgent: {
        id: "urgent",
        name: "Urgent",
        description: "Time-critical family alerts that should reach you right away.",
        importance: "high",
        sound: "alert",
        vibration: true,
        headsUp: true,
        bypassQuietHours: true,
        lockScreenVisibility: "private"
      },
      approvals: {
        id: "approvals",
        name: "Approvals",
        description: "A bot prepared something that needs a yes or no (prep & show / always ask).",
        importance: "high",
        sound: "default",
        vibration: true,
        headsUp: true,
        bypassQuietHours: false,
        lockScreenVisibility: "private"
      },
      morning_brief: {
        id: "morning_brief",
        name: "Morning Meeting Brief",
        description: "The daily unified brief, ready before 6:00 AM PT.",
        importance: "default",
        sound: "soft",
        vibration: false,
        headsUp: false,
        bypassQuietHours: false,
        lockScreenVisibility: "private"
      },
      bot_updates: {
        id: "bot_updates",
        name: "Bot updates",
        description: "Status flowing back from bots (listing posted, appointment booked, and so on).",
        importance: "default",
        sound: "default",
        vibration: true,
        headsUp: false,
        bypassQuietHours: false,
        lockScreenVisibility: "private"
      },
      gentle_nudge: {
        id: "gentle_nudge",
        name: "Gentle nudges",
        description: "Low-pressure reminders and 1\u20132 doable wins.",
        importance: "low",
        sound: "none",
        vibration: false,
        headsUp: false,
        bypassQuietHours: false,
        lockScreenVisibility: "private"
      }
    };
    DEFAULT_QUIET_HOURS = {
      bruce: {
        personId: "bruce",
        enabled: true,
        timezone: "America/Los_Angeles",
        windows: [{ days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], start: "21:30", end: "06:00" }],
        behavior: "hold_until_end",
        allowChannels: ["urgent"]
      },
      summer: {
        personId: "summer",
        enabled: true,
        timezone: "America/Los_Angeles",
        windows: [{ days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], start: "21:30", end: "06:00" }],
        behavior: "hold_until_end",
        allowChannels: ["urgent"]
      }
    };
  }
});

// backend/src/push.ts
import crypto3 from "node:crypto";
function fcmConfigured() {
  return Boolean(
    process.env.FCM_PROJECT_ID && (process.env.FCM_SERVICE_ACCOUNT_JSON || process.env.FCM_CLIENT_EMAIL && process.env.FCM_PRIVATE_KEY)
  );
}
function loadServiceAccount() {
  if (process.env.FCM_SERVICE_ACCOUNT_JSON) {
    try {
      return JSON.parse(process.env.FCM_SERVICE_ACCOUNT_JSON);
    } catch {
      return null;
    }
  }
  if (process.env.FCM_CLIENT_EMAIL && process.env.FCM_PRIVATE_KEY) {
    return {
      client_email: process.env.FCM_CLIENT_EMAIL,
      private_key: process.env.FCM_PRIVATE_KEY.replace(/\\n/g, "\n"),
      project_id: process.env.FCM_PROJECT_ID
    };
  }
  return null;
}
async function googleAccessToken() {
  const account = loadServiceAccount();
  if (!account) return null;
  const now = Math.floor(Date.now() / 1e3);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const claim = Buffer.from(
    JSON.stringify({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600
    })
  ).toString("base64url");
  const signer = crypto3.createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const jwt = `${header}.${claim}.${signer.sign(account.private_key, "base64url")}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt
    })
  });
  if (!response.ok) return null;
  const body = await response.json();
  return body.access_token ?? null;
}
function policyFromRow(row) {
  return {
    personId: String(row.user_id),
    enabled: row.enabled === true || row.enabled === 1,
    timezone: "America/Los_Angeles",
    windows: parseJson(row.windows, []),
    behavior: String(row.behavior),
    allowChannels: asArray(row.allow_channels),
    shiftAware: row.shift_aware === true || row.shift_aware === 1
  };
}
function inQuietHours(policy, at = /* @__PURE__ */ new Date()) {
  if (!policy.enabled) return false;
  const day = weekdayInPt(at);
  const minutes = minutesInPt(at);
  return policy.windows.some((window) => {
    if (!window.days.includes(day) && !crossesIntoToday(window, day, minutes)) return false;
    const start = parseHm(window.start);
    const end = parseHm(window.end);
    if (start === end) return true;
    if (start < end) return window.days.includes(day) && minutes >= start && minutes < end;
    if (window.days.includes(day) && minutes >= start) return true;
    const yesterday = previousDay(day);
    return window.days.includes(yesterday) && minutes < end;
  });
}
function previousDay(day) {
  const order = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const idx = order.indexOf(day);
  return order[(idx + 6) % 7];
}
function crossesIntoToday(window, day, minutes) {
  const start = parseHm(window.start);
  const end = parseHm(window.end);
  if (start < end) return false;
  return window.days.includes(previousDay(day)) && minutes < end;
}
async function dispatchPush(db, recipients, payload) {
  const createdAt = nowIso();
  const notificationId = payload.notificationId ?? uuid();
  const full = { ...payload, notificationId, createdAt };
  for (const person of recipients) {
    const policyRow = await db.queryOne("SELECT * FROM quiet_hours_policies WHERE user_id = ?", [person]);
    const policy = policyRow ? policyFromRow(policyRow) : null;
    const channel = NOTIFICATION_CHANNELS[full.channel];
    const quiet = policy ? inQuietHours(policy) : false;
    const allowedThrough = policy?.allowChannels.includes(full.channel) || channel.bypassQuietHours;
    let state = "pending";
    let deliverAfter = null;
    if (quiet && policy && !allowedThrough) {
      if (policy.behavior === "drop_if_stale") state = "dropped";
      else if (policy.behavior === "hold_until_end") {
        state = "held_quiet_hours";
        deliverAfter = createdAt;
      }
    }
    const devices = await db.query("SELECT * FROM devices WHERE owner_id = ? AND invalidated_at IS NULL", [person]);
    if (devices.length === 0) {
      await db.run(
        `INSERT INTO notification_deliveries (id, device_id, recipient, channel, payload, correlation_id, state, deliver_after, error, created_at)
         VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          uuid(),
          person,
          full.channel,
          jsonParam(db, full),
          full.correlationId ?? null,
          fcmConfigured() ? state : "sent",
          deliverAfter,
          fcmConfigured() ? null : "FCM credentials not configured; delivery stubbed and logged",
          createdAt
        ]
      );
      console.log(`[push] stub ${full.channel} -> ${person}: ${full.title} (${full.deepLink})`);
      continue;
    }
    for (const device of devices) {
      const enabled = asArray(device.enabled_channels);
      if (enabled.length && !enabled.includes(full.channel)) continue;
      const deliveryId = uuid();
      if (!fcmConfigured()) {
        await db.run(
          `INSERT INTO notification_deliveries (id, device_id, recipient, channel, payload, correlation_id, state, error, created_at, sent_at)
           VALUES (?, ?, ?, ?, ?, ?, 'sent', ?, ?, ?)`,
          [
            deliveryId,
            String(device.id),
            person,
            full.channel,
            jsonParam(db, full),
            full.correlationId ?? null,
            "FCM credentials not configured; delivery stubbed and logged",
            createdAt,
            createdAt
          ]
        );
        console.log(`[push] stub ${full.channel} -> ${person}/${device.id}: ${full.title}`);
        continue;
      }
      if (state === "held_quiet_hours" || state === "dropped") {
        await db.run(
          `INSERT INTO notification_deliveries (id, device_id, recipient, channel, payload, correlation_id, state, deliver_after, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [deliveryId, String(device.id), person, full.channel, jsonParam(db, full), full.correlationId ?? null, state, deliverAfter, createdAt]
        );
        continue;
      }
      try {
        const token = await googleAccessToken();
        const projectId = process.env.FCM_PROJECT_ID;
        if (!token || !projectId || !device.push_token) throw new Error("fcm_unavailable");
        const response = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            message: {
              token: String(device.push_token),
              data: Object.fromEntries(Object.entries(full).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)])),
              android: {
                priority: full.channel === "urgent" || full.channel === "approvals" ? "HIGH" : "NORMAL",
                collapse_key: full.collapseKey
              }
            }
          })
        });
        const body = await response.json();
        if (!response.ok) {
          if (body.error?.status === "UNREGISTERED" || body.error?.message?.includes("UNREGISTERED")) {
            await db.run("UPDATE devices SET invalidated_at = ? WHERE id = ?", [nowIso(), String(device.id)]);
          }
          throw new Error(body.error?.message || "fcm_send_failed");
        }
        await db.run(
          `INSERT INTO notification_deliveries (id, device_id, recipient, channel, payload, correlation_id, state, fcm_message_id, created_at, sent_at)
           VALUES (?, ?, ?, ?, ?, ?, 'sent', ?, ?, ?)`,
          [deliveryId, String(device.id), person, full.channel, jsonParam(db, full), full.correlationId ?? null, body.name ?? null, createdAt, nowIso()]
        );
      } catch (error) {
        await db.run(
          `INSERT INTO notification_deliveries (id, device_id, recipient, channel, payload, correlation_id, state, error, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'failed', ?, ?)`,
          [
            deliveryId,
            String(device.id),
            person,
            full.channel,
            jsonParam(db, full),
            full.correlationId ?? null,
            error instanceof Error ? error.message : "send_failed",
            createdAt
          ]
        );
      }
    }
  }
}
var init_push = __esm({
  "backend/src/push.ts"() {
    init_notifications();
    init_db();
    init_util();
  }
});

// shared/buysell.ts
function isSearchSource(value) {
  return SEARCH_SOURCES.includes(value);
}
function isListingPlatform(value) {
  return LISTING_PLATFORMS.includes(value);
}
function listingCopy(input) {
  const platforms = input.platforms?.length ? `
Platforms: ${input.platforms.join(", ")}` : "";
  return `${input.title}
$${input.salePriceUsd}
Pickup: ${input.pickupLocation}${platforms}

${input.description}`;
}
function looksLikeKidGear(title) {
  return /stroller|crib|car seat|bike|scooter|high chair|booster|snowsuit|rain/i.test(title);
}
function proposedPickupWindows() {
  return [
    "After a 24-hour shift \xB7 next morning 10:00-12:00 porch pickup",
    "Off-day evening 17:00-19:00 meetup",
    "Weekend morning 09:00-11:00 porch pickup"
  ];
}
function seasonForCategory(category2) {
  const value = category2.toLowerCase();
  if (/bike|stroller|scooter/.test(value)) return "spring";
  if (/fitness|dumbbell|gym/.test(value)) return "january";
  if (/rain|snow|boot|jacket/.test(value)) return "fall";
  return "year-round";
}
var SEARCH_SOURCES, LISTING_PLATFORMS;
var init_buysell = __esm({
  "shared/buysell.ts"() {
    SEARCH_SOURCES = ["facebook", "craigslist", "local", "online"];
    LISTING_PLATFORMS = ["facebook", "offerup", "nextdoor"];
  }
});

// shared/event-bus.ts
function canTransition(from, to) {
  return DISPATCH_TRANSITIONS[from].includes(to);
}
function initialDispatchStatus(tier) {
  return tier === "always_ask" ? "awaiting_approval" : "queued";
}
function typeMatches(pattern, type) {
  if (pattern === "*") return true;
  if (pattern.endsWith(".*")) return type.startsWith(pattern.slice(0, -1));
  return pattern === type;
}
function ruleMatches(rule, event) {
  if (!rule.enabled) return false;
  const m = rule.match;
  if (!m.eventTypes.some((p) => typeMatches(p, event.type))) return false;
  if (m.allTags && !m.allTags.every((t) => event.tags.includes(t))) return false;
  if (m.anyTags && !m.anyTags.some((t) => event.tags.includes(t))) return false;
  if (m.moduleSlots && (!event.moduleSlot || !m.moduleSlots.includes(event.moduleSlot))) return false;
  if (m.sourceBots && (event.source.kind !== "bot" || !m.sourceBots.includes(event.source.botId))) return false;
  if (m.payloadEquals) {
    for (const [k, v] of Object.entries(m.payloadEquals)) {
      if (event.payload[k] !== v) return false;
    }
  }
  return true;
}
function routeEvent(event, rules = DEFAULT_ROUTING_RULES) {
  const sorted = [...rules].sort((a, b) => a.priority - b.priority);
  const hits = [];
  for (const rule of sorted) {
    if (!ruleMatches(rule, event)) continue;
    hits.push(rule);
    if (!rule.continueMatching) break;
  }
  return hits;
}
var DISPATCH_TRANSITIONS, DEFAULT_ROUTING_RULES;
var init_event_bus = __esm({
  "shared/event-bus.ts"() {
    DISPATCH_TRANSITIONS = {
      queued: ["awaiting_approval", "dispatched", "cancelled"],
      awaiting_approval: ["approved", "rejected", "expired", "cancelled"],
      approved: ["dispatched", "cancelled"],
      dispatched: ["in_progress", "awaiting_approval", "completed", "failed", "cancelled"],
      in_progress: ["in_progress", "awaiting_approval", "completed", "failed", "cancelled"],
      rejected: [],
      completed: [],
      failed: ["queued"],
      cancelled: [],
      expired: []
    };
    DEFAULT_ROUTING_RULES = [
      {
        id: "route-sell-to-mark",
        name: "Sell requests go to Mark",
        enabled: true,
        priority: 10,
        match: {
          eventTypes: ["purchase.sell_requested", "todo.created", "todo.tagged"],
          anyTags: ["sell", "marketplace", "facebook_marketplace"]
        },
        target: { kind: "bot", botId: "mark" },
        autonomyTier: "prep_and_show",
        approvalPolicy: "either_admin",
        notes: "Mark drafts the listing; posting publicly requires a human yes."
      },
      {
        id: "route-buy-to-mark",
        name: "Buy/research requests go to Mark",
        enabled: true,
        priority: 20,
        match: { eventTypes: ["purchase.buy_requested", "purchase.research_requested"] },
        target: { kind: "bot", botId: "mark" },
        autonomyTier: "prep_and_show",
        approvalPolicy: "either_admin"
      },
      {
        id: "route-mark-listing-status",
        name: "Mark listing/sale status flows back to the board",
        enabled: true,
        priority: 10,
        match: { eventTypes: ["listing.*", "purchase.status_updated"], sourceBots: ["mark"] },
        target: { kind: "board", notify: "both" },
        autonomyTier: "auto",
        notes: "Status updates are informational board writes; notify both with bot_updates pushes."
      },
      {
        id: "route-health-appointment-needed",
        name: "Healthcare flags needed appointment -> Call Bot (always ask)",
        enabled: true,
        priority: 10,
        match: { eventTypes: ["health.appointment_needed", "appointment.needed"], sourceBots: ["healthcare"] },
        target: { kind: "bot", botId: "call-bot" },
        autonomyTier: "always_ask",
        approvalPolicy: "either_admin",
        maxChainDepth: 3,
        notes: "Human picks/confirms the date and approves before Call Bot dials the office."
      },
      {
        id: "route-appointment-booked",
        name: "Booking confirmation flows back to the board",
        enabled: true,
        priority: 10,
        match: { eventTypes: ["appointment.booked", "call.completed"], sourceBots: ["call-bot"] },
        target: { kind: "board", notify: "both" },
        autonomyTier: "auto"
      },
      {
        id: "route-meals-to-meal-bot",
        name: "Meal plan day due goes to Meal Bot",
        enabled: true,
        priority: 30,
        match: { eventTypes: ["meal.plan_day_due"] },
        target: { kind: "bot", botId: "meal-bot" },
        autonomyTier: "prep_and_show"
      },
      {
        id: "route-homeschool-to-homeschool-bot",
        name: "Homeschool prep requests go to Homeschool Bot",
        enabled: true,
        priority: 30,
        match: { eventTypes: ["homeschool.*"], moduleSlots: ["homeschool"] },
        target: { kind: "bot", botId: "homeschool-bot" },
        autonomyTier: "prep_and_show"
      },
      {
        id: "route-trip-to-vacation-planner",
        name: "Trip planning goes to Vacation Planner (future bot)",
        enabled: false,
        priority: 30,
        match: { eventTypes: ["trip.planning_started"] },
        target: { kind: "bot", botId: "vacation-planner" },
        autonomyTier: "prep_and_show"
      },
      {
        id: "route-maintenance-to-maintenance-bot",
        name: "Home maintenance to-dos go to Maintenance (future bot)",
        enabled: false,
        priority: 30,
        match: { eventTypes: ["todo.created", "todo.tagged"], anyTags: ["maintenance"], moduleSlots: ["todos"] },
        target: { kind: "bot", botId: "maintenance" },
        autonomyTier: "prep_and_show"
      },
      {
        id: "route-brief-standup",
        name: "Specialist standups go to the Morning Brief collector",
        enabled: true,
        priority: 5,
        match: { eventTypes: ["brief.standup_submitted"] },
        target: { kind: "brief_collector" },
        autonomyTier: "auto"
      },
      {
        id: "route-scratch-pad-promoted",
        name: "Promoted Scratch Pad ideas go to the board for Bruce + Chief Bot review",
        enabled: true,
        priority: 5,
        match: { eventTypes: ["idea.promoted"], sourceBots: ["scratch-pad"] },
        target: { kind: "board", notify: ["bruce"] },
        autonomyTier: "always_ask",
        approvalPolicy: "bruce_only",
        notes: 'Only fires after Bruce explicitly says "promote this".'
      }
    ];
  }
});

// backend/src/rows.ts
function actorFromRow(row, prefix = "actor") {
  const kind = String(row[`${prefix}_kind`] ?? row.updated_by_kind ?? "system");
  if (kind === "person") {
    return { kind: "person", personId: String(row[`${prefix}_person`] ?? row.updated_by_person) };
  }
  if (kind === "bot") {
    return { kind: "bot", botId: String(row[`${prefix}_bot`] ?? row.updated_by_bot ?? "unknown") };
  }
  return { kind: "system", component: "bot-hub" };
}
function eventFromRow(row) {
  const sourceKind = String(row.source_kind);
  const source = sourceKind === "bot" ? { kind: "bot", botId: String(row.source_bot) } : sourceKind === "app" ? { kind: "app", personId: String(row.source_person), surface: row.source_surface === "android" ? "android" : "web" } : { kind: "system", component: "bot-hub" };
  return {
    id: String(row.id),
    type: String(row.type),
    source,
    moduleSlot: row.module_slot ? String(row.module_slot) : void 0,
    payload: parseJson(row.payload, {}),
    actor: actorFromRow(row),
    autonomyTier: String(row.autonomy_tier),
    correlationId: String(row.correlation_id),
    causationId: row.causation_id ? String(row.causation_id) : void 0,
    direction: String(row.direction),
    status: String(row.status),
    tags: asArray(row.tags),
    idempotencyKey: row.idempotency_key ? String(row.idempotency_key) : void 0,
    occurredAt: String(row.occurred_at),
    receivedAt: String(row.received_at),
    schemaVersion: 1
  };
}
function ruleFromRow(row) {
  const targetKind = String(row.target_kind);
  const notify = asArray(row.target_notify);
  return {
    id: String(row.id),
    name: String(row.name),
    enabled: row.enabled === true || row.enabled === 1,
    priority: Number(row.priority),
    match: parseJson(row.match, { eventTypes: [] }),
    target: targetKind === "bot" ? { kind: "bot", botId: String(row.target_bot) } : targetKind === "brief_collector" ? { kind: "brief_collector" } : { kind: "board", notify: notify.length === 2 ? "both" : notify },
    autonomyTier: String(row.autonomy_tier),
    approvalPolicy: row.approval_policy ? String(row.approval_policy) : void 0,
    continueMatching: row.continue_matching === true || row.continue_matching === 1,
    maxChainDepth: Number(row.max_chain_depth ?? 3),
    notes: row.notes ? String(row.notes) : void 0,
    updatedBy: row.updated_by ? String(row.updated_by) : void 0,
    updatedAt: row.updated_at ? String(row.updated_at) : void 0
  };
}
function dispatchFromRow(row, history = [], approvals = []) {
  return {
    id: String(row.id),
    eventId: String(row.event_id),
    correlationId: String(row.correlation_id),
    routingRuleId: String(row.routing_rule_id ?? ""),
    targetBot: String(row.target_bot),
    chainDepth: Number(row.chain_depth ?? 0),
    parentDispatchId: row.parent_dispatch_id ? String(row.parent_dispatch_id) : void 0,
    autonomyTier: String(row.autonomy_tier),
    approvalPolicy: row.approval_policy ? String(row.approval_policy) : void 0,
    status: String(row.status),
    instruction: parseJson(row.instruction, {}),
    preparedResult: row.prepared_result ? parseJson(row.prepared_result, {}) : void 0,
    approvals: approvals.map((a) => ({
      dispatchId: String(row.id),
      decidedBy: String(a.decided_by),
      decision: String(a.decision),
      note: a.note ? String(a.note) : void 0,
      decidedAt: String(a.decided_at),
      decidedVia: String(a.decided_via)
    })),
    attempts: Number(row.attempts ?? 0),
    history: history.map((h) => ({
      from: h.from_status ? String(h.from_status) : "queued",
      to: String(h.to_status),
      at: String(h.at),
      by: actorFromRow(h),
      note: h.note ? String(h.note) : void 0
    })),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    completedAt: row.completed_at ? String(row.completed_at) : void 0,
    error: row.last_error ? String(row.last_error) : void 0
  };
}
function itemFromRow(row) {
  return {
    id: String(row.id),
    slotId: String(row.slot_id),
    kind: String(row.kind),
    title: String(row.title),
    status: String(row.status),
    tags: asArray(row.tags),
    data: parseJson(row.data, {}),
    ownerId: row.owner_id ? String(row.owner_id) : null,
    version: Number(row.version),
    updatedBy: actorFromRow(row, "updated_by"),
    updatedAt: String(row.updated_at),
    createdAt: String(row.created_at)
  };
}
var init_rows = __esm({
  "backend/src/rows.ts"() {
    init_util();
  }
});

// backend/src/hub.ts
async function loadRules(db) {
  const rows = await db.query("SELECT * FROM routing_rules");
  return rows.map(ruleFromRow);
}
async function transition(db, dispatchId, to, actor, note) {
  const row = await db.queryOne("SELECT * FROM bot_dispatches WHERE id = ?", [dispatchId]);
  if (!row) throw new Error("dispatch_not_found");
  const from = String(row.status);
  if (from !== to && !canTransition(from, to) && !(from === "queued" && to === "awaiting_approval")) {
    throw new Error(`illegal_transition:${from}->${to}`);
  }
  const at = nowIso();
  await db.run("UPDATE bot_dispatches SET status = ?, updated_at = ?, dispatched_at = COALESCE(dispatched_at, ?), completed_at = CASE WHEN ? IN ('completed', 'failed', 'rejected', 'cancelled', 'expired') THEN ? ELSE completed_at END WHERE id = ?", [
    to,
    at,
    to === "dispatched" ? at : null,
    to,
    at,
    dispatchId
  ]);
  await db.run(
    `INSERT INTO dispatch_status_history (dispatch_id, from_status, to_status, actor_kind, actor_person, actor_bot, note, at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      dispatchId,
      from,
      to,
      actor.kind,
      actor.kind === "person" ? actor.personId : null,
      actor.kind === "bot" ? actor.botId : null,
      note ?? null,
      at
    ]
  );
}
async function getDispatch(db, id) {
  const row = await db.queryOne("SELECT * FROM bot_dispatches WHERE id = ?", [id]);
  if (!row) return null;
  const history = await db.query("SELECT * FROM dispatch_status_history WHERE dispatch_id = ? ORDER BY id ASC", [id]);
  const approvals = await db.query("SELECT * FROM dispatch_approvals WHERE dispatch_id = ? ORDER BY decided_at ASC", [id]);
  return dispatchFromRow(row, history, approvals);
}
async function applyBoardUpdates(db, botId, updates, actor) {
  if (!updates?.length) return;
  const bot = await db.queryOne("SELECT writable_slots FROM bot_sources WHERE id = ?", [botId]);
  const writable = bot ? typeof bot.writable_slots === "string" ? JSON.parse(String(bot.writable_slots)) : bot.writable_slots : [];
  const allowed = Array.isArray(writable) ? writable.map(String) : [];
  for (const update of updates) {
    if (!allowed.includes(update.moduleSlot) && botId !== "mark" && botId !== "call-bot") continue;
    const at = nowIso();
    if (update.operation === "create") {
      const id = uuid();
      await db.run(
        `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_bot, updated_by_kind, updated_by_bot, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'bot', ?, 'bot', ?, ?, ?)`,
        [
          id,
          update.moduleSlot,
          String(update.fields.kind ?? "item"),
          String(update.fields.title ?? "Bot update"),
          String(update.fields.status ?? "open"),
          db.dialect === "sqlite" ? jsonParam(db, update.fields.tags ?? []) : `{${(update.fields.tags ?? []).join(",")}}`,
          jsonParam(db, update.fields),
          update.fields.ownerId ?? null,
          botId,
          botId,
          at,
          at
        ]
      );
      await writeAudit(db, {
        actor,
        action: "create",
        entityType: "module_item",
        entityId: id,
        moduleSlot: update.moduleSlot,
        via: "bot_hub",
        after: update.fields,
        summary: `${botId} created a board item`
      });
      continue;
    }
    if (!update.itemId) continue;
    const item = await db.queryOne("SELECT * FROM module_items WHERE id = ? AND deleted_at IS NULL", [update.itemId]);
    if (!item) continue;
    const data = { ...parseJson(item.data, {}), ...update.fields };
    const status = update.operation === "complete" ? "done" : String(update.fields.status ?? item.status);
    const title = String(update.fields.title ?? item.title);
    await db.run(
      "UPDATE module_items SET title = ?, status = ?, data = ?, version = version + 1, updated_by_kind = ?, updated_by_bot = ?, updated_at = ? WHERE id = ?",
      [title, status, jsonParam(db, data), "bot", botId, at, update.itemId]
    );
    await writeAudit(db, {
      actor,
      action: update.operation === "complete" ? "complete" : "update",
      entityType: "module_item",
      entityId: update.itemId,
      moduleSlot: update.moduleSlot,
      via: "bot_hub",
      before: item,
      after: { title, status, data },
      summary: `${botId} updated a board item`
    });
  }
}
async function simulateBot(db, dispatchId) {
  const dispatch = await getDispatch(db, dispatchId);
  if (!dispatch) return;
  if (dispatch.targetBot === "mark" && dispatch.autonomyTier === "prep_and_show" && dispatch.status === "dispatched" && !dispatch.preparedResult) {
    const itemName = String(dispatch.instruction.itemName ?? dispatch.instruction.title ?? "item");
    const price = dispatch.instruction.askingPriceUsd ?? 275;
    await reportBotResult(db, "mark", {
      dispatchId,
      botId: "mark",
      correlationId: dispatch.correlationId,
      status: "in_progress",
      awaitingHumanReview: true,
      summary: `Mark drafted the ${itemName} listing`,
      result: {
        listingStatus: "drafted",
        itemName,
        askingPriceUsd: price,
        draftTitle: `${itemName} \u2014 ready for Marketplace`,
        draftBody: `Family listing draft for ${itemName}. Asking $${price}. Posting waits for a yes.`
      },
      boardUpdates: dispatch.instruction.todoId ? [
        {
          moduleSlot: "todos",
          operation: "append_status",
          itemId: String(dispatch.instruction.todoId),
          fields: { listingStatus: "drafted", bot: "mark", summary: `Mark drafted the ${itemName} listing` }
        }
      ] : [],
      reportedAt: nowIso()
    });
    return;
  }
  if (dispatch.targetBot === "mark" && dispatch.status === "dispatched" && dispatch.preparedResult) {
    const itemName = String(dispatch.instruction.itemName ?? dispatch.instruction.title ?? "item");
    await ingestEvent(db, {
      type: "listing.posted",
      payload: { todoId: dispatch.instruction.todoId, itemName, listingStatus: "posted" },
      moduleSlot: "todos",
      tags: ["sell"],
      source: { kind: "bot", botId: "mark" },
      actor: { kind: "bot", botId: "mark" },
      correlationId: dispatch.correlationId,
      direction: "bot_result"
    });
    await reportBotResult(db, "mark", {
      dispatchId,
      botId: "mark",
      correlationId: dispatch.correlationId,
      status: "completed",
      summary: `Mark posted the ${itemName} listing`,
      result: { listingStatus: "posted", itemName },
      boardUpdates: dispatch.instruction.todoId ? [
        {
          moduleSlot: "todos",
          operation: "update",
          itemId: String(dispatch.instruction.todoId),
          fields: { listingStatus: "posted", status: "open", summary: `Posted: ${itemName}` }
        }
      ] : [],
      reportedAt: nowIso()
    });
    return;
  }
  if (dispatch.targetBot === "call-bot" && dispatch.status === "dispatched") {
    const chosen = dispatch.instruction.chosenOption ?? {};
    const preferred = Array.isArray(dispatch.instruction.preferredDates) ? dispatch.instruction.preferredDates : [];
    const date = String(chosen.date ?? chosen.appointmentAt ?? preferred[0] ?? "");
    await reportBotResult(db, "call-bot", {
      dispatchId,
      botId: "call-bot",
      correlationId: dispatch.correlationId,
      status: "in_progress",
      summary: "Call Bot is calling the office",
      reportedAt: nowIso()
    });
    await ingestEvent(db, {
      type: "appointment.booked",
      payload: {
        patient: dispatch.instruction.patient,
        provider: dispatch.instruction.provider,
        appointmentAt: date,
        confirmationNumber: "FAM-1001"
      },
      moduleSlot: "todos",
      source: { kind: "bot", botId: "call-bot" },
      actor: { kind: "bot", botId: "call-bot" },
      correlationId: dispatch.correlationId,
      direction: "bot_result"
    });
    await reportBotResult(db, "call-bot", {
      dispatchId,
      botId: "call-bot",
      correlationId: dispatch.correlationId,
      status: "completed",
      summary: `Appointment booked for ${date}`,
      result: { appointmentAt: date, confirmationNumber: "FAM-1001" },
      boardUpdates: [
        {
          moduleSlot: "todos",
          operation: "create",
          fields: {
            kind: "todo",
            title: `Appointment: ${dispatch.instruction.patient ?? "family"} with ${dispatch.instruction.provider ?? "provider"}`,
            status: "done",
            tags: ["appointment"],
            appointmentAt: date,
            confirmationNumber: "FAM-1001"
          }
        }
      ],
      reportedAt: nowIso()
    });
  }
}
async function maybeDispatch(db, dispatchId) {
  const dispatch = await getDispatch(db, dispatchId);
  if (!dispatch || dispatch.status !== "queued") return;
  await transition(db, dispatchId, "dispatched", { kind: "system", component: "bot-hub" }, "Dispatched to bot");
  await db.run("UPDATE bot_dispatches SET attempts = attempts + 1 WHERE id = ?", [dispatchId]);
  const bot = await db.queryOne("SELECT webhook_url FROM bot_sources WHERE id = ?", [dispatch.targetBot]);
  if (bot?.webhook_url) {
    try {
      await fetch(String(bot.webhook_url), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dispatchId, instruction: dispatch.instruction, targetBot: dispatch.targetBot })
      });
    } catch (error) {
      await transition(db, dispatchId, "failed", { kind: "system", component: "bot-hub" }, error instanceof Error ? error.message : "dispatch_failed");
    }
    return;
  }
  await simulateBot(db, dispatchId);
}
async function ingestEvent(db, input) {
  const at = nowIso();
  const id = uuid();
  const correlationId = input.correlationId ?? uuid();
  const tags = input.tags ?? [];
  await db.run(
    `INSERT INTO bus_events (id, type, direction, status, source_kind, source_person, source_bot, source_surface, module_slot, payload, tags, actor_kind, actor_person, actor_bot, autonomy_tier, correlation_id, causation_id, idempotency_key, occurred_at, received_at, schema_version)
     VALUES (?, ?, ?, 'received', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [
      id,
      input.type,
      input.direction ?? "inbound_to_hub",
      input.source.kind,
      input.source.kind === "app" ? input.source.personId : null,
      input.source.kind === "bot" ? input.source.botId : null,
      input.source.kind === "app" ? input.source.surface : null,
      input.moduleSlot ?? null,
      jsonParam(db, input.payload),
      db.dialect === "sqlite" ? jsonParam(db, tags) : `{${tags.join(",")}}`,
      input.actor.kind,
      input.actor.kind === "person" ? input.actor.personId : null,
      input.actor.kind === "bot" ? input.actor.botId : null,
      input.autonomyTier ?? "prep_and_show",
      correlationId,
      input.causationId ?? null,
      input.idempotencyKey ?? null,
      input.occurredAt ?? at,
      at
    ]
  );
  const event = eventFromRow(await db.queryOne("SELECT * FROM bus_events WHERE id = ?", [id]));
  const rules = await loadRules(db);
  const hits = routeEvent(event, rules);
  if (hits.length === 0) {
    await db.run("UPDATE bus_events SET status = 'unrouted' WHERE id = ?", [id]);
    event.status = "unrouted";
    return event;
  }
  await db.run("UPDATE bus_events SET status = 'routed' WHERE id = ?", [id]);
  event.status = "routed";
  for (const rule of hits) {
    if (rule.target.kind === "brief_collector") {
      await db.run("UPDATE bus_events SET status = 'processed' WHERE id = ?", [id]);
      continue;
    }
    if (rule.target.kind === "board") {
      const notify = rule.target.notify === "both" ? ["bruce", "summer"] : rule.target.notify;
      await applyBoardUpdates(
        db,
        event.source.kind === "bot" ? event.source.botId : "chief-bot",
        [
          {
            moduleSlot: event.moduleSlot ?? "todos",
            operation: "append_status",
            itemId: typeof event.payload.todoId === "string" ? event.payload.todoId : void 0,
            fields: { ...event.payload, summary: String(event.payload.summary ?? event.type) }
          }
        ],
        event.actor
      );
      await dispatchPush(db, notify, {
        channel: "bot_updates",
        priority: "normal",
        title: "Board update",
        body: String(event.payload.summary ?? event.type),
        deepLink: `opsalfamily://module/${event.moduleSlot ?? "todos"}`,
        moduleSlot: event.moduleSlot,
        correlationId,
        sourceBot: event.source.kind === "bot" ? event.source.botId : void 0
      });
      continue;
    }
    const chainDepth = input.chainDepth ?? 0;
    if (chainDepth > (rule.maxChainDepth ?? 3)) {
      await dispatchPush(db, ["bruce", "summer"], {
        channel: "urgent",
        priority: "urgent",
        title: "Bot chain stopped",
        body: "A bot-to-bot handoff hit the chain limit.",
        deepLink: "opsalfamily://board",
        correlationId
      });
      continue;
    }
    const dispatchId = uuid();
    const status = initialDispatchStatus(rule.autonomyTier);
    await db.run(
      `INSERT INTO bot_dispatches (id, event_id, correlation_id, routing_rule_id, target_bot, chain_depth, autonomy_tier, approval_policy, status, instruction, attempts, created_at, updated_at, approval_expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      [
        dispatchId,
        id,
        correlationId,
        rule.id,
        rule.target.botId,
        chainDepth,
        rule.autonomyTier,
        rule.approvalPolicy ?? "either_admin",
        status,
        jsonParam(db, { ...event.payload, tags, eventType: event.type, todoId: event.payload.todoId, title: event.payload.title, itemName: event.payload.itemName ?? event.payload.title }),
        at,
        at,
        new Date(Date.now() + 48 * 3600 * 1e3).toISOString()
      ]
    );
    await db.run(
      `INSERT INTO dispatch_status_history (dispatch_id, from_status, to_status, actor_kind, actor_person, actor_bot, note, at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?)`,
      [
        dispatchId,
        status,
        input.actor.kind,
        input.actor.kind === "person" ? input.actor.personId : null,
        input.actor.kind === "bot" ? input.actor.botId : null,
        `Routed by ${rule.id}`,
        at
      ]
    );
    await writeAudit(db, {
      actor: input.actor,
      action: "dispatch",
      entityType: "bot_dispatch",
      entityId: dispatchId,
      moduleSlot: input.moduleSlot,
      via: "bot_hub",
      after: { rule: rule.id, target: rule.target.botId, status },
      summary: `Routed ${event.type} to ${rule.target.botId}`
    });
    if (status === "awaiting_approval") {
      await dispatchPush(db, ["bruce", "summer"], {
        channel: "approvals",
        priority: "urgent",
        title: "Approval needed",
        body: `${rule.target.botId} is waiting for a yes before acting`,
        deepLink: `opsalfamily://approval/${dispatchId}`,
        correlationId,
        sourceBot: rule.target.botId
      });
    } else {
      await maybeDispatch(db, dispatchId);
    }
  }
  return eventFromRow(await db.queryOne("SELECT * FROM bus_events WHERE id = ?", [id]));
}
async function reportBotResult(db, botId, report) {
  const dispatch = await getDispatch(db, report.dispatchId);
  if (!dispatch) throw new Error("dispatch_not_found");
  if (dispatch.targetBot !== botId) throw new Error("wrong_bot");
  if (report.status === "in_progress" && dispatch.status === "dispatched") {
    await transition(db, dispatch.id, "in_progress", { kind: "bot", botId }, report.summary);
  } else if (report.status === "in_progress" && dispatch.status === "in_progress") {
    await transition(db, dispatch.id, "in_progress", { kind: "bot", botId }, report.summary);
  }
  if (report.awaitingHumanReview) {
    if (dispatch.status === "dispatched") {
      await transition(db, dispatch.id, "in_progress", { kind: "bot", botId }, report.summary);
    }
    await db.run("UPDATE bot_dispatches SET prepared_result = ?, result = ?, updated_at = ? WHERE id = ?", [
      jsonParam(db, report.result ?? { summary: report.summary }),
      jsonParam(db, report.result ?? {}),
      nowIso(),
      dispatch.id
    ]);
    const current = await getDispatch(db, dispatch.id);
    if (current && current.status === "in_progress") {
      await transition(db, dispatch.id, "awaiting_approval", { kind: "bot", botId }, "Prepared result needs review");
    } else if (current && current.status === "queued") {
      await transition(db, dispatch.id, "awaiting_approval", { kind: "bot", botId }, "Prepared result needs review");
    } else if (current && current.status === "dispatched") {
      await db.run("UPDATE bot_dispatches SET status = 'awaiting_approval', updated_at = ? WHERE id = ?", [nowIso(), dispatch.id]);
    }
    await applyBoardUpdates(db, botId, report.boardUpdates, { kind: "bot", botId });
    await dispatchPush(db, ["bruce", "summer"], {
      channel: "approvals",
      priority: "urgent",
      title: "Review a prepared bot result",
      body: report.summary,
      deepLink: `opsalfamily://approval/${dispatch.id}`,
      correlationId: dispatch.correlationId,
      sourceBot: botId
    });
    return;
  }
  if (report.status === "completed" || report.status === "failed") {
    const current = await getDispatch(db, dispatch.id);
    if (current && current.status === "dispatched") {
      await transition(db, dispatch.id, "in_progress", { kind: "bot", botId }, report.summary);
    }
    const latest = await getDispatch(db, dispatch.id);
    if (latest && (latest.status === "in_progress" || latest.status === "dispatched")) {
      await transition(db, dispatch.id, report.status, { kind: "bot", botId }, report.summary);
    }
    await db.run("UPDATE bot_dispatches SET result = ?, last_error = ?, updated_at = ? WHERE id = ?", [
      jsonParam(db, report.result ?? {}),
      report.status === "failed" ? report.summary : null,
      nowIso(),
      dispatch.id
    ]);
    if (report.status === "completed") {
      await applyBoardUpdates(db, botId, report.boardUpdates, { kind: "bot", botId });
    }
    await dispatchPush(db, ["bruce", "summer"], {
      channel: "bot_updates",
      priority: "normal",
      title: `${botId} update`,
      body: report.summary,
      deepLink: `opsalfamily://dispatch/${dispatch.id}`,
      correlationId: dispatch.correlationId,
      sourceBot: botId
    });
  }
  if (report.followUpEvent) {
    await ingestEvent(db, {
      type: report.followUpEvent.type,
      payload: report.followUpEvent.payload,
      moduleSlot: report.followUpEvent.moduleSlot,
      tags: report.followUpEvent.tags,
      source: { kind: "bot", botId },
      actor: { kind: "bot", botId },
      correlationId: dispatch.correlationId,
      causationId: dispatch.eventId,
      chainDepth: dispatch.chainDepth + 1,
      direction: "bot_result"
    });
  }
}
function policyAllows(policy, person, actorPerson) {
  const rule = policy ?? "either_admin";
  if (rule === "either_admin" || rule === "both_admins") return true;
  if (rule === "bruce_only") return person === "bruce";
  if (rule === "summer_only") return person === "summer";
  if (rule === "affected_person") return !actorPerson || actorPerson === person;
  return true;
}
async function decideDispatch(db, dispatchId, person, decision, opts = {}) {
  const dispatch = await getDispatch(db, dispatchId);
  if (!dispatch) throw Object.assign(new Error("not_found"), { status: 404 });
  if (dispatch.status !== "awaiting_approval") throw Object.assign(new Error("not_awaiting"), { status: 409 });
  if (!policyAllows(dispatch.approvalPolicy, person)) throw Object.assign(new Error("forbidden"), { status: 403 });
  if (dispatch.approvals.some((approval) => approval.decidedBy === person)) {
    throw Object.assign(new Error("already_decided"), { status: 409 });
  }
  if (decision === "approve" && (dispatch.instruction.kind === "sale_listing" || dispatch.preparedResult?.requiresPricePickup === true)) {
    const { saleApprovalReady: saleApprovalReady2 } = await Promise.resolve().then(() => (init_buysell2(), buysell_exports));
    const ready = saleApprovalReady2(opts.chosenOption, dispatch.preparedResult);
    if (!ready) throw Object.assign(new Error("price_pickup_required"), { status: 400 });
    opts = { ...opts, chosenOption: { ...opts.chosenOption ?? {}, ...ready } };
  }
  await db.run(
    `INSERT INTO dispatch_approvals (id, dispatch_id, decided_by, decision, note, decided_via, chosen_option, decided_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [uuid(), dispatchId, person, decision, opts.note ?? null, opts.decidedVia ?? "web", opts.chosenOption ? jsonParam(db, opts.chosenOption) : null, nowIso()]
  );
  if (decision === "reject" || decision === "request_changes") {
    if (dispatch.instruction.kind === "sale_listing" || dispatch.instruction.kind === "purchase") {
      const { applySaleDecision: applySaleDecision2 } = await Promise.resolve().then(() => (init_buysell2(), buysell_exports));
      await applySaleDecision2(db, dispatchId, decision, opts.chosenOption);
    }
    await transition(db, dispatchId, "rejected", { kind: "person", personId: person }, opts.note ?? decision);
    await writeAudit(db, {
      actor: { kind: "person", personId: person },
      action: "reject",
      entityType: "bot_dispatch",
      entityId: dispatchId,
      via: "web",
      summary: `${person} rejected a bot dispatch`
    });
    return getDispatch(db, dispatchId);
  }
  await writeAudit(db, {
    actor: { kind: "person", personId: person },
    action: "approve",
    entityType: "bot_dispatch",
    entityId: dispatchId,
    via: "web",
    summary: `${person} approved a bot dispatch`
  });
  if (dispatch.approvalPolicy === "both_admins") {
    const approvers = /* @__PURE__ */ new Set(
      [...dispatch.approvals.filter((approval) => approval.decision === "approve").map((approval) => approval.decidedBy), person]
    );
    if (!approvers.has("bruce") || !approvers.has("summer")) {
      return getDispatch(db, dispatchId);
    }
  }
  await transition(db, dispatchId, "approved", { kind: "person", personId: person }, opts.note ?? "approved");
  if (opts.chosenOption) {
    const instruction = { ...dispatch.instruction, chosenOption: opts.chosenOption };
    await db.run("UPDATE bot_dispatches SET instruction = ? WHERE id = ?", [jsonParam(db, instruction), dispatchId]);
  }
  if (dispatch.instruction.kind === "sale_listing" || dispatch.instruction.kind === "purchase") {
    const { applySaleDecision: applySaleDecision2 } = await Promise.resolve().then(() => (init_buysell2(), buysell_exports));
    await applySaleDecision2(db, dispatchId, "approve", opts.chosenOption);
    await transition(db, dispatchId, "dispatched", { kind: "system", component: "bot-hub" }, "Approved Buy & Sell action");
    await transition(db, dispatchId, "in_progress", { kind: "bot", botId: "mark" }, "MarkBot publishing");
    await transition(db, dispatchId, "completed", { kind: "bot", botId: "mark" }, "Buy & Sell approval completed");
    return getDispatch(db, dispatchId);
  }
  if (dispatch.autonomyTier === "prep_and_show" && dispatch.preparedResult) {
    await transition(db, dispatchId, "dispatched", { kind: "system", component: "bot-hub" }, "Approved prepared result");
    await simulateBot(db, dispatchId);
  } else {
    await transition(db, dispatchId, "dispatched", { kind: "system", component: "bot-hub" }, "Approved; dispatching");
    await simulateBot(db, dispatchId);
  }
  return getDispatch(db, dispatchId);
}
async function verifyBotRequest(db, headers, rawBody) {
  const botId = headers["x-opsal-bot-id"];
  const timestamp = headers["x-opsal-timestamp"];
  const signature = headers["x-opsal-signature"];
  const idem = headers["x-opsal-idempotency-key"];
  if (!botId || !timestamp || !signature || !idem) return { error: "missing_headers", status: 401 };
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1e3 - ts) > 300) return { error: "stale_timestamp", status: 401 };
  const cred = await db.queryOne("SELECT secret FROM bot_credentials WHERE bot_id = ?", [botId]);
  if (!cred) return { error: "unknown_bot", status: 401 };
  const expected = hmacHex(String(cred.secret), `${timestamp}.${rawBody}`);
  if (!safeEqual(expected, signature)) return { error: "bad_signature", status: 401 };
  const seen = await db.queryOne("SELECT bot_id FROM bot_webhook_receipts WHERE bot_id = ? AND idempotency_key = ?", [botId, idem]);
  if (seen) return { error: "duplicate", status: 409 };
  await db.run("INSERT INTO bot_webhook_receipts (bot_id, idempotency_key, received_at) VALUES (?, ?, ?)", [botId, idem, nowIso()]);
  return { botId };
}
var init_hub = __esm({
  "backend/src/hub.ts"() {
    init_event_bus();
    init_audit();
    init_db();
    init_push();
    init_rows();
    init_util();
  }
});

// backend/src/module-auth.ts
function headerMap(req) {
  const out = {};
  for (const [key, value] of Object.entries(req.headers)) {
    out[key.toLowerCase()] = Array.isArray(value) ? value[0] : value;
  }
  return out;
}
function actorLabel(actor) {
  return actor.kind === "person" ? actor.personId : actor.botId;
}
async function readModuleBody(req) {
  return (await readRaw(req)).toString("utf8");
}
async function authorizeModuleActor(req, res, db, rawBody, botWriters) {
  const headers = headerMap(req);
  if (headers["x-opsal-bot-id"]) {
    const verified = await verifyBotRequest(db, headers, rawBody);
    if ("error" in verified) {
      json(res, verified.status, { error: verified.error });
      return null;
    }
    if (!botWriters.has(verified.botId)) {
      json(res, 403, { error: "forbidden" });
      return null;
    }
    return { kind: "bot", botId: verified.botId };
  }
  const person = await verifiedMember(req) ?? await requireMember(req, res);
  if (!person) return null;
  return { kind: "person", personId: person };
}
function parseJsonBody(raw) {
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}
var init_module_auth = __esm({
  "backend/src/module-auth.ts"() {
    init_auth();
    init_hub();
  }
});

// backend/src/buysell.ts
var buysell_exports = {};
__export(buysell_exports, {
  applySaleDecision: () => applySaleDecision,
  createFind: () => createFind,
  createListing: () => createListing,
  createRadarItem: () => createRadarItem,
  createSearch: () => createSearch,
  ensureBuySell: () => ensureBuySell,
  handleBuySell: () => handleBuySell,
  listFinds: () => listFinds,
  listListings: () => listListings,
  listRadar: () => listRadar,
  listRadarItem: () => listRadarItem,
  listSearches: () => listSearches,
  pursueFind: () => pursueFind,
  readBuySell: () => readBuySell,
  saleApprovalReady: () => saleApprovalReady,
  submitListing: () => submitListing,
  updateFind: () => updateFind,
  updateListing: () => updateListing,
  updateRadarItem: () => updateRadarItem,
  updateSearch: () => updateSearch
});
function cleanText(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function money(value) {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}
function sourcesFrom(value) {
  const raw = Array.isArray(value) ? value.map(String) : typeof value === "string" ? value.split(",") : [];
  const sources = raw.map((item) => item.trim().toLowerCase()).filter(isSearchSource);
  return sources.length ? [...new Set(sources)] : ["facebook", "craigslist"];
}
function platformsFrom(value, fallback = ["facebook"]) {
  const raw = Array.isArray(value) ? value.map(String) : typeof value === "string" ? value.split(",") : [];
  const platforms = raw.map((item) => item.trim().toLowerCase()).filter(isListingPlatform);
  return platforms.length ? [...new Set(platforms)] : fallback;
}
function windowsFrom(value) {
  const parsed = Array.isArray(value) ? value.map(String) : parseJson(value, []);
  return parsed.map((item) => item.trim()).filter(Boolean).slice(0, 6);
}
function asBool(value, fallback = false) {
  if (value === true || value === 1 || value === "1" || value === "true") return true;
  if (value === false || value === 0 || value === "0" || value === "false") return false;
  return fallback;
}
function recallFrom(value, kidGear) {
  if (value === "clear" || value === "check" || value === "recalled" || value === "unknown") return value;
  return kidGear ? "check" : "unknown";
}
function searchFromRow(row) {
  return {
    id: String(row.id),
    title: String(row.title),
    sources: parseJson(row.sources, ["facebook", "craigslist"]),
    budgetUsd: row.budget_usd == null ? null : Number(row.budget_usd),
    urgency: String(row.urgency ?? "normal"),
    timing: String(row.timing ?? ""),
    outreachStatus: String(row.outreach_status ?? "none"),
    outreachNotes: String(row.outreach_notes ?? ""),
    status: String(row.status),
    priceDropTargetUsd: row.price_drop_target_usd == null ? null : Number(row.price_drop_target_usd),
    maxOfferUsd: row.max_offer_usd == null ? null : Number(row.max_offer_usd),
    pickupWindows: windowsFrom(row.pickup_windows).length ? windowsFrom(row.pickup_windows) : proposedPickupWindows(),
    addressLock: asBool(row.address_lock, true),
    addressShareApproved: asBool(row.address_share_approved, false),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}
function findFromRow(row) {
  return {
    id: String(row.id),
    searchId: row.search_id == null ? null : String(row.search_id),
    kind: String(row.kind),
    title: String(row.title),
    priceUsd: row.price_usd == null ? null : Number(row.price_usd),
    condition: String(row.condition ?? ""),
    url: String(row.url ?? ""),
    source: String(row.source ?? "facebook"),
    outreachStatus: String(row.outreach_status ?? "none"),
    outreachNotes: String(row.outreach_notes ?? ""),
    status: String(row.status),
    scamRiskScore: Number(row.scam_risk_score ?? 0),
    redFlagNotes: String(row.red_flag_notes ?? ""),
    recallStatus: recallFrom(row.recall_status, asBool(row.kid_gear, looksLikeKidGear(String(row.title)))),
    recallNotes: String(row.recall_notes ?? ""),
    kidGear: asBool(row.kid_gear, looksLikeKidGear(String(row.title))),
    fairPriceLowUsd: row.fair_price_low_usd == null ? null : Number(row.fair_price_low_usd),
    fairPriceHighUsd: row.fair_price_high_usd == null ? null : Number(row.fair_price_high_usd),
    maxOfferUsd: row.max_offer_usd == null ? null : Number(row.max_offer_usd),
    pickupWindows: windowsFrom(row.pickup_windows).length ? windowsFrom(row.pickup_windows) : proposedPickupWindows(),
    addressLock: asBool(row.address_lock, true),
    addressShareApproved: asBool(row.address_share_approved, false),
    exactAddress: asBool(row.address_share_approved, false) ? String(row.exact_address ?? "") || null : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}
function listingFromRow(row) {
  const listing = {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description ?? ""),
    salePriceUsd: Number(row.sale_price_usd),
    pickupLocation: String(row.pickup_location ?? ""),
    status: String(row.status),
    dispatchId: row.dispatch_id == null ? null : String(row.dispatch_id),
    platforms: platformsFrom(parseJson(row.platforms, ["facebook"])),
    minAcceptUsd: row.min_accept_usd == null ? null : Number(row.min_accept_usd),
    pickupWindows: windowsFrom(row.pickup_windows).length ? windowsFrom(row.pickup_windows) : proposedPickupWindows(),
    addressLock: asBool(row.address_lock, true),
    addressShareApproved: asBool(row.address_share_approved, false),
    exactAddress: asBool(row.address_share_approved, false) ? String(row.exact_address ?? "") || null : null,
    recallStatus: recallFrom(row.recall_status, asBool(row.kid_gear, looksLikeKidGear(String(row.title)))),
    kidGear: asBool(row.kid_gear, looksLikeKidGear(String(row.title))),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
  return { ...listing, copyText: listingCopy(listing) };
}
function radarFromRow(row) {
  return {
    id: String(row.id),
    title: String(row.title),
    category: String(row.category ?? ""),
    season: String(row.season ?? "year-round") || "year-round",
    notes: String(row.notes ?? ""),
    suggestedPriceUsd: row.suggested_price_usd == null ? null : Number(row.suggested_price_usd),
    status: String(row.status ?? "watching"),
    listingId: row.listing_id == null ? null : String(row.listing_id),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}
async function audit(db, actor, action, entityType, entityId, summary, after) {
  await writeAudit(db, {
    actor: actor.kind === "person" ? personActor(actor.personId) : actor,
    action,
    entityType,
    entityId,
    moduleSlot: "purchases",
    via: actor.kind === "bot" ? "bot" : "web",
    after,
    summary
  });
}
async function ensureBuySell(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS buy_searches (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      sources TEXT NOT NULL,
      budget_usd REAL,
      urgency TEXT NOT NULL,
      timing TEXT,
      outreach_status TEXT NOT NULL,
      outreach_notes TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS buy_finds (
      id TEXT PRIMARY KEY,
      search_id TEXT,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      price_usd REAL,
      condition TEXT,
      url TEXT,
      source TEXT NOT NULL,
      outreach_status TEXT NOT NULL,
      outreach_notes TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sale_listings (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      sale_price_usd REAL NOT NULL,
      pickup_location TEXT NOT NULL,
      status TEXT NOT NULL,
      dispatch_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS resale_radar (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      season TEXT NOT NULL,
      notes TEXT,
      suggested_price_usd REAL,
      status TEXT NOT NULL,
      listing_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  await addBuySellColumns(db);
  await seedRadar(db);
  const count = await db.queryOne("SELECT COUNT(*) as n FROM buy_searches");
  if (count && Number(count.n) > 0) {
    await backfillBuySellV2(db);
    return;
  }
  const at = nowIso();
  const searchId = uuid();
  await db.run(
    `INSERT INTO buy_searches (id, title, sources, budget_usd, urgency, timing, outreach_status, outreach_notes, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [searchId, "Kids bike", jsonParam(db, ["facebook", "craigslist", "local"]), 80, "soon", "Need before spring rides", "called", "Left a voicemail with a Marketplace seller.", "hunting", at, at]
  );
  await db.run(
    `INSERT INTO buy_finds (id, search_id, kind, title, price_usd, condition, url, source, outreach_status, outreach_notes, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [uuid(), searchId, "used", "Used 16-inch kids bike", 65, "good", "https://example.invalid/bike", "facebook", "called", "Seller can meet this weekend.", "new", at, at]
  );
  await db.run(
    `INSERT INTO buy_finds (id, search_id, kind, title, price_usd, condition, url, source, outreach_status, outreach_notes, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [uuid(), searchId, "deal", "New bike local shop deal", 79, "new", "https://example.invalid/shop-bike", "local", "none", "Best local fallback if used hunt misses.", "new", at, at]
  );
  const listingId = uuid();
  await db.run(
    `INSERT INTO sale_listings (id, title, description, sale_price_usd, pickup_location, status, dispatch_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [listingId, "Wooden step stool", "Solid kids step stool, lightly used.", 18, "Front porch pickup", "drafted", null, at, at]
  );
  await submitListing(db, { kind: "bot", botId: "mark" }, listingId);
  await backfillBuySellV2(db);
}
async function addColumn(db, table, column, decl) {
  if (db.dialect === "postgres") {
    await db.exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} ${decl}`);
    return;
  }
  const cols = await db.query(`PRAGMA table_info(${table})`);
  if (!cols.some((col) => col.name === column)) await db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${decl}`);
}
async function addBuySellColumns(db) {
  await addColumn(db, "buy_searches", "price_drop_target_usd", "REAL");
  await addColumn(db, "buy_searches", "max_offer_usd", "REAL");
  await addColumn(db, "buy_searches", "pickup_windows", "TEXT");
  await addColumn(db, "buy_searches", "address_lock", "INTEGER DEFAULT 1");
  await addColumn(db, "buy_searches", "address_share_approved", "INTEGER DEFAULT 0");
  await addColumn(db, "buy_finds", "scam_risk_score", "INTEGER DEFAULT 0");
  await addColumn(db, "buy_finds", "red_flag_notes", "TEXT");
  await addColumn(db, "buy_finds", "recall_status", "TEXT");
  await addColumn(db, "buy_finds", "recall_notes", "TEXT");
  await addColumn(db, "buy_finds", "kid_gear", "INTEGER DEFAULT 0");
  await addColumn(db, "buy_finds", "fair_price_low_usd", "REAL");
  await addColumn(db, "buy_finds", "fair_price_high_usd", "REAL");
  await addColumn(db, "buy_finds", "max_offer_usd", "REAL");
  await addColumn(db, "buy_finds", "pickup_windows", "TEXT");
  await addColumn(db, "buy_finds", "address_lock", "INTEGER DEFAULT 1");
  await addColumn(db, "buy_finds", "address_share_approved", "INTEGER DEFAULT 0");
  await addColumn(db, "buy_finds", "exact_address", "TEXT");
  await addColumn(db, "sale_listings", "platforms", "TEXT");
  await addColumn(db, "sale_listings", "min_accept_usd", "REAL");
  await addColumn(db, "sale_listings", "pickup_windows", "TEXT");
  await addColumn(db, "sale_listings", "address_lock", "INTEGER DEFAULT 1");
  await addColumn(db, "sale_listings", "address_share_approved", "INTEGER DEFAULT 0");
  await addColumn(db, "sale_listings", "exact_address", "TEXT");
  await addColumn(db, "sale_listings", "recall_status", "TEXT");
  await addColumn(db, "sale_listings", "kid_gear", "INTEGER DEFAULT 0");
}
async function backfillBuySellV2(db) {
  const windows = jsonParam(db, proposedPickupWindows());
  await db.run(
    `UPDATE buy_searches SET price_drop_target_usd = COALESCE(price_drop_target_usd, 70), max_offer_usd = COALESCE(max_offer_usd, budget_usd), pickup_windows = COALESCE(pickup_windows, ?), address_lock = COALESCE(address_lock, 1), address_share_approved = COALESCE(address_share_approved, 0)`,
    [windows]
  );
  const finds = await db.query("SELECT * FROM buy_finds");
  for (const row of finds) {
    const kidGear = looksLikeKidGear(String(row.title));
    if (row.recall_status != null && Number(row.scam_risk_score ?? 0) > 0) continue;
    await db.run(
      `UPDATE buy_finds SET scam_risk_score = ?, red_flag_notes = ?, recall_status = ?, recall_notes = ?, kid_gear = ?, fair_price_low_usd = ?, fair_price_high_usd = ?, max_offer_usd = COALESCE(max_offer_usd, ?), pickup_windows = COALESCE(pickup_windows, ?), address_lock = COALESCE(address_lock, 1), address_share_approved = COALESCE(address_share_approved, 0) WHERE id = ?`,
      [
        kidGear ? 18 : 12,
        kidGear ? "Ask for serial number and a live video walkaround before paying." : "Confirm seller history before sending a deposit.",
        kidGear ? "check" : "unknown",
        kidGear ? "CPSC recall check needed for kid gear." : "",
        kidGear ? 1 : 0,
        Math.max(20, Number(row.price_usd ?? 40) - 15),
        Number(row.price_usd ?? 40) + 20,
        Number(row.price_usd ?? 40),
        windows,
        String(row.id)
      ]
    );
  }
  await db.run(
    `UPDATE sale_listings SET platforms = COALESCE(platforms, ?), min_accept_usd = COALESCE(min_accept_usd, sale_price_usd), pickup_windows = COALESCE(pickup_windows, ?), address_lock = COALESCE(address_lock, 1), address_share_approved = COALESCE(address_share_approved, 0), recall_status = COALESCE(recall_status, 'unknown'), kid_gear = COALESCE(kid_gear, 0)`,
    [jsonParam(db, ["facebook"]), windows]
  );
}
async function seedRadar(db) {
  const count = await db.queryOne("SELECT COUNT(*) as n FROM resale_radar");
  if (count && Number(count.n) > 0) return;
  const at = nowIso();
  const items = [
    { title: "Outgrown kids bike", category: "bike", price: 45, notes: "Ready once the next size arrives." },
    { title: "Backup stroller", category: "stroller", price: 60, notes: "Keep the everyday stroller; list the spare." },
    { title: "Crib conversion kit", category: "crib", price: 40, notes: "CPSC check before listing kid sleep gear." },
    { title: "Kids rain jackets", category: "rain jacket", price: 18, notes: "Fall rain gear turns over quickly." },
    { title: "Snow boots", category: "snow boots", price: 16, notes: "List before the first cold snap." },
    { title: "Adjustable dumbbells", category: "fitness", price: 50, notes: "January fitness gear demand." }
  ];
  for (const item of items) {
    await db.run(
      `INSERT INTO resale_radar (id, title, category, season, notes, suggested_price_usd, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'watching', ?, ?)`,
      [uuid(), item.title, item.category, seasonForCategory(item.category), item.notes, item.price, at, at]
    );
  }
}
async function listSearches(db) {
  await ensureBuySell(db);
  return (await db.query("SELECT * FROM buy_searches ORDER BY updated_at DESC")).map(searchFromRow);
}
async function listFinds(db) {
  await ensureBuySell(db);
  return (await db.query("SELECT * FROM buy_finds ORDER BY updated_at DESC")).map(findFromRow);
}
async function listListings(db) {
  await ensureBuySell(db);
  return (await db.query("SELECT * FROM sale_listings ORDER BY updated_at DESC")).map(listingFromRow);
}
async function readBuySell(db) {
  await ensureBuySell(db);
  const listings = await listListings(db);
  const finds = await listFinds(db);
  const pendingRows = await db.query("SELECT * FROM bot_dispatches WHERE status = 'awaiting_approval' AND target_bot = 'mark'");
  const pendingApprovals = [];
  for (const row of pendingRows) {
    const dispatch = await getDispatch(db, String(row.id));
    if (!dispatch) continue;
    const kind = dispatch.instruction.kind === "purchase" ? "purchase" : dispatch.instruction.kind === "sale_listing" ? "sale" : null;
    if (!kind) continue;
    pendingApprovals.push({
      dispatchId: dispatch.id,
      kind,
      title: String(dispatch.preparedResult?.draftTitle ?? dispatch.instruction.title ?? "MarkBot approval"),
      salePriceUsd: Number(dispatch.preparedResult?.salePriceUsd ?? dispatch.instruction.salePriceUsd ?? 0) || void 0,
      pickupLocation: String(dispatch.preparedResult?.pickupLocation ?? dispatch.instruction.pickupLocation ?? "") || void 0,
      findId: typeof dispatch.instruction.findId === "string" ? dispatch.instruction.findId : void 0,
      listingId: typeof dispatch.instruction.listingId === "string" ? dispatch.instruction.listingId : void 0
    });
  }
  return { searches: await listSearches(db), finds, listings, radar: await listRadar(db), pendingApprovals };
}
async function listRadar(db) {
  await ensureBuySell(db);
  return (await db.query("SELECT * FROM resale_radar ORDER BY season ASC, title ASC")).map(radarFromRow);
}
async function createSearch(db, actor, input) {
  await ensureBuySell(db);
  const title = cleanText(input.title, 80);
  if (!title) return { error: "title_required" };
  const id = uuid();
  const at = nowIso();
  await db.run(
    `INSERT INTO buy_searches (id, title, sources, budget_usd, urgency, timing, outreach_status, outreach_notes, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      title,
      jsonParam(db, sourcesFrom(input.sources)),
      money(input.budgetUsd ?? input.budget),
      cleanText(input.urgency, 40) || "normal",
      cleanText(input.timing, 80),
      cleanText(input.outreachStatus, 40) || "none",
      cleanText(input.outreachNotes, 240),
      "hunting",
      at,
      at
    ]
  );
  await applySearchV2(db, id, input);
  const search = searchFromRow(await db.queryOne("SELECT * FROM buy_searches WHERE id = ?", [id]));
  await audit(db, actor, "create", "buy_search", id, `${actorLabel(actor)} started a MarkBot search for ${title}`, search);
  return search;
}
async function applySearchV2(db, id, input) {
  const current = searchFromRow(await db.queryOne("SELECT * FROM buy_searches WHERE id = ?", [id]));
  await db.run(
    "UPDATE buy_searches SET price_drop_target_usd = ?, max_offer_usd = ?, pickup_windows = ?, address_lock = ?, address_share_approved = ? WHERE id = ?",
    [
      input.priceDropTargetUsd === void 0 ? current.priceDropTargetUsd : money(input.priceDropTargetUsd),
      input.maxOfferUsd === void 0 ? current.maxOfferUsd : money(input.maxOfferUsd),
      jsonParam(db, input.pickupWindows ? windowsFrom(input.pickupWindows) : current.pickupWindows),
      input.addressLock === void 0 ? current.addressLock ? 1 : 0 : input.addressLock ? 1 : 0,
      input.addressShareApproved === void 0 ? current.addressShareApproved ? 1 : 0 : input.addressShareApproved ? 1 : 0,
      id
    ]
  );
}
async function updateSearch(db, actor, id, input) {
  const current = await db.queryOne("SELECT * FROM buy_searches WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  const before = searchFromRow(current);
  await db.run(
    `UPDATE buy_searches SET title = ?, sources = ?, budget_usd = ?, urgency = ?, timing = ?, outreach_status = ?, outreach_notes = ?, status = ?, updated_at = ? WHERE id = ?`,
    [
      cleanText(input.title, 80) || before.title,
      jsonParam(db, input.sources ? sourcesFrom(input.sources) : before.sources),
      input.budgetUsd === void 0 && input.budget === void 0 ? before.budgetUsd : money(input.budgetUsd ?? input.budget),
      cleanText(input.urgency, 40) || before.urgency,
      input.timing === void 0 ? before.timing : cleanText(input.timing, 80),
      cleanText(input.outreachStatus, 40) || before.outreachStatus,
      input.outreachNotes === void 0 ? before.outreachNotes : cleanText(input.outreachNotes, 240),
      cleanText(input.status, 40) || before.status,
      nowIso(),
      id
    ]
  );
  await applySearchV2(db, id, input);
  const search = searchFromRow(await db.queryOne("SELECT * FROM buy_searches WHERE id = ?", [id]));
  await audit(db, actor, "update", "buy_search", id, `${actorLabel(actor)} updated search ${search.title}`, search);
  return search;
}
async function createFind(db, actor, input) {
  await ensureBuySell(db);
  const title = cleanText(input.title, 80);
  if (!title) return { error: "title_required" };
  const id = uuid();
  const at = nowIso();
  const source = isSearchSource(String(input.source ?? "")) ? String(input.source) : "facebook";
  await db.run(
    `INSERT INTO buy_finds (id, search_id, kind, title, price_usd, condition, url, source, outreach_status, outreach_notes, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      cleanText(input.searchId, 40) || null,
      input.kind === "deal" ? "deal" : "used",
      title,
      money(input.priceUsd ?? input.price),
      cleanText(input.condition, 40),
      cleanText(input.url, 400),
      source,
      cleanText(input.outreachStatus, 40) || "none",
      cleanText(input.outreachNotes, 240),
      "new",
      at,
      at
    ]
  );
  if (typeof input.searchId === "string") {
    await db.run("UPDATE buy_searches SET status = 'found', updated_at = ? WHERE id = ?", [at, input.searchId]);
  }
  await applyFindV2(db, id, input);
  const find = findFromRow(await db.queryOne("SELECT * FROM buy_finds WHERE id = ?", [id]));
  await audit(db, actor, "create", "buy_find", id, `${actorLabel(actor)} reported find ${title}`, find);
  return find;
}
async function applyFindV2(db, id, input) {
  const row = await db.queryOne("SELECT * FROM buy_finds WHERE id = ?", [id]);
  const current = findFromRow(row);
  const kidGear = input.kidGear === void 0 ? current.kidGear || looksLikeKidGear(current.title) : Boolean(input.kidGear);
  await db.run(
    `UPDATE buy_finds SET scam_risk_score = ?, red_flag_notes = ?, recall_status = ?, recall_notes = ?, kid_gear = ?, fair_price_low_usd = ?, fair_price_high_usd = ?, max_offer_usd = ?, pickup_windows = ?, address_lock = ?, exact_address = ? WHERE id = ?`,
    [
      input.scamRiskScore === void 0 ? current.scamRiskScore : Number(input.scamRiskScore) || 0,
      input.redFlagNotes === void 0 ? current.redFlagNotes : cleanText(input.redFlagNotes, 240),
      recallFrom(input.recallStatus ?? current.recallStatus, kidGear),
      input.recallNotes === void 0 ? current.recallNotes : cleanText(input.recallNotes, 240),
      kidGear ? 1 : 0,
      input.fairPriceLowUsd === void 0 ? current.fairPriceLowUsd : money(input.fairPriceLowUsd),
      input.fairPriceHighUsd === void 0 ? current.fairPriceHighUsd : money(input.fairPriceHighUsd),
      input.maxOfferUsd === void 0 ? current.maxOfferUsd : money(input.maxOfferUsd),
      jsonParam(db, input.pickupWindows ? windowsFrom(input.pickupWindows) : current.pickupWindows),
      input.addressLock === void 0 ? current.addressLock ? 1 : 0 : input.addressLock ? 1 : 0,
      input.exactAddress === void 0 ? row.exact_address == null ? null : String(row.exact_address) : cleanText(input.exactAddress, 160),
      id
    ]
  );
}
async function updateFind(db, actor, id, input) {
  const current = await db.queryOne("SELECT * FROM buy_finds WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  const before = findFromRow(current);
  await db.run(
    `UPDATE buy_finds SET title = ?, price_usd = ?, condition = ?, url = ?, source = ?, outreach_status = ?, outreach_notes = ?, status = ?, updated_at = ? WHERE id = ?`,
    [
      cleanText(input.title, 80) || before.title,
      input.priceUsd === void 0 && input.price === void 0 ? before.priceUsd : money(input.priceUsd ?? input.price),
      input.condition === void 0 ? before.condition : cleanText(input.condition, 40),
      input.url === void 0 ? before.url : cleanText(input.url, 400),
      isSearchSource(String(input.source ?? "")) ? String(input.source) : before.source,
      cleanText(input.outreachStatus, 40) || before.outreachStatus,
      input.outreachNotes === void 0 ? before.outreachNotes : cleanText(input.outreachNotes, 240),
      cleanText(input.status, 40) || before.status,
      nowIso(),
      id
    ]
  );
  await applyFindV2(db, id, input);
  const find = findFromRow(await db.queryOne("SELECT * FROM buy_finds WHERE id = ?", [id]));
  await audit(db, actor, "update", "buy_find", id, `${actorLabel(actor)} updated find ${find.title}`, find);
  return find;
}
async function insertDispatch(db, input) {
  const eventId = uuid();
  const dispatchId = uuid();
  const correlationId = uuid();
  const at = nowIso();
  await db.run(
    `INSERT INTO bus_events (id, type, direction, status, source_kind, source_bot, module_slot, payload, tags, actor_kind, actor_bot, autonomy_tier, correlation_id, occurred_at, received_at, schema_version)
     VALUES (?, ?, 'inbound_to_hub', 'routed', 'bot', 'mark', 'purchases', ?, ?, 'bot', 'mark', 'always_ask', ?, ?, ?, 1)`,
    [eventId, "listing.drafted", jsonParam(db, input.instruction), db.dialect === "sqlite" ? jsonParam(db, ["sell"]) : "{sell}", correlationId, at, at]
  );
  await db.run(
    `INSERT INTO bot_dispatches (id, event_id, correlation_id, target_bot, autonomy_tier, approval_policy, status, instruction, prepared_result, attempts, created_at, updated_at)
     VALUES (?, ?, ?, 'mark', 'always_ask', 'either_admin', 'awaiting_approval', ?, ?, 0, ?, ?)`,
    [dispatchId, eventId, correlationId, jsonParam(db, input.instruction), jsonParam(db, input.preparedResult), at, at]
  );
  await db.run(
    `INSERT INTO dispatch_status_history (dispatch_id, from_status, to_status, actor_kind, actor_bot, note, at)
     VALUES (?, 'queued', 'awaiting_approval', 'bot', 'mark', ?, ?)`,
    [dispatchId, input.summary, at]
  );
  return dispatchId;
}
async function createListing(db, actor, input) {
  await ensureBuySell(db);
  const title = cleanText(input.title, 80);
  const salePriceUsd = money(input.salePriceUsd ?? input.price);
  const pickupLocation = cleanText(input.pickupLocation, 120);
  if (!title) return { error: "title_required" };
  if (salePriceUsd == null) return { error: "price_required" };
  if (!pickupLocation) return { error: "pickup_required" };
  const id = uuid();
  const at = nowIso();
  await db.run(
    `INSERT INTO sale_listings (id, title, description, sale_price_usd, pickup_location, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'drafted', ?, ?)`,
    [id, title, cleanText(input.description, 800), salePriceUsd, pickupLocation, at, at]
  );
  await applyListingV2(db, id, input);
  const listing = listingFromRow(await db.queryOne("SELECT * FROM sale_listings WHERE id = ?", [id]));
  await audit(db, actor, "create", "sale_listing", id, `${actorLabel(actor)} drafted listing ${title}`, listing);
  if (input.submitForApproval === true) return submitListing(db, actor, id);
  return listing;
}
async function applyListingV2(db, id, input) {
  const row = await db.queryOne("SELECT * FROM sale_listings WHERE id = ?", [id]);
  const current = listingFromRow(row);
  const kidGear = input.kidGear === void 0 ? current.kidGear || looksLikeKidGear(current.title) : Boolean(input.kidGear);
  await db.run(
    `UPDATE sale_listings SET platforms = ?, min_accept_usd = ?, pickup_windows = ?, address_lock = ?, exact_address = ?, recall_status = ?, kid_gear = ? WHERE id = ?`,
    [
      jsonParam(db, input.platforms ? platformsFrom(input.platforms, current.platforms) : current.platforms),
      input.minAcceptUsd === void 0 ? current.minAcceptUsd : money(input.minAcceptUsd),
      jsonParam(db, input.pickupWindows ? windowsFrom(input.pickupWindows) : current.pickupWindows),
      input.addressLock === void 0 ? current.addressLock ? 1 : 0 : input.addressLock ? 1 : 0,
      input.exactAddress === void 0 ? row.exact_address == null ? null : String(row.exact_address) : cleanText(input.exactAddress, 160),
      recallFrom(input.recallStatus ?? current.recallStatus, kidGear),
      kidGear ? 1 : 0,
      id
    ]
  );
}
async function updateListing(db, actor, id, input) {
  const current = await db.queryOne("SELECT * FROM sale_listings WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  const before = listingFromRow(current);
  if (before.status === "posted" || before.status === "sold") return { error: "listing_locked", status: 409 };
  await db.run(
    "UPDATE sale_listings SET title = ?, description = ?, sale_price_usd = ?, pickup_location = ?, status = ?, updated_at = ? WHERE id = ?",
    [
      cleanText(input.title, 80) || before.title,
      input.description === void 0 ? before.description : cleanText(input.description, 800),
      input.salePriceUsd === void 0 && input.price === void 0 ? before.salePriceUsd : money(input.salePriceUsd ?? input.price) ?? before.salePriceUsd,
      input.pickupLocation === void 0 ? before.pickupLocation : cleanText(input.pickupLocation, 120) || before.pickupLocation,
      cleanText(input.status, 40) || before.status,
      nowIso(),
      id
    ]
  );
  await applyListingV2(db, id, input);
  const listing = listingFromRow(await db.queryOne("SELECT * FROM sale_listings WHERE id = ?", [id]));
  await audit(db, actor, "update", "sale_listing", id, `${actorLabel(actor)} updated listing ${listing.title}`, listing);
  return listing;
}
async function submitListing(db, actor, id) {
  const current = await db.queryOne("SELECT * FROM sale_listings WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  const listing = listingFromRow(current);
  if (!listing.salePriceUsd || !listing.pickupLocation) return { error: "price_pickup_required", status: 400 };
  const dispatchId = await insertDispatch(db, {
    instruction: {
      kind: "sale_listing",
      listingId: listing.id,
      title: listing.title,
      salePriceUsd: listing.salePriceUsd,
      pickupLocation: listing.pickupLocation,
      platforms: listing.platforms
    },
    preparedResult: {
      listingStatus: "drafted",
      draftTitle: listing.title,
      draftBody: listing.copyText,
      salePriceUsd: listing.salePriceUsd,
      pickupLocation: listing.pickupLocation,
      platforms: listing.platforms,
      requiresPricePickup: true
    },
    summary: `MarkBot drafted ${listing.title} and needs price and pickup approval`
  });
  await db.run("UPDATE sale_listings SET status = 'awaiting_approval', dispatch_id = ?, updated_at = ? WHERE id = ?", [dispatchId, nowIso(), id]);
  await audit(db, actor, "update", "sale_listing", id, `${actorLabel(actor)} submitted ${listing.title} for price and pickup approval`);
  return listingFromRow(await db.queryOne("SELECT * FROM sale_listings WHERE id = ?", [id]));
}
async function pursueFind(db, actor, id) {
  const current = await db.queryOne("SELECT * FROM buy_finds WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  const find = findFromRow(current);
  const dispatchId = await insertDispatch(db, {
    instruction: { kind: "purchase", findId: find.id, title: find.title, priceUsd: find.priceUsd },
    preparedResult: { draftTitle: find.title, draftBody: `Pursue ${find.title} for $${find.priceUsd ?? "?"}.`, priceUsd: find.priceUsd },
    summary: `MarkBot wants a yes to pursue ${find.title}`
  });
  void dispatchId;
  await db.run("UPDATE buy_finds SET status = 'pursuing', updated_at = ? WHERE id = ?", [nowIso(), id]);
  await audit(db, actor, "update", "buy_find", id, `${actorLabel(actor)} asked to pursue ${find.title}`);
  return findFromRow(await db.queryOne("SELECT * FROM buy_finds WHERE id = ?", [id]));
}
function saleApprovalReady(chosen, prepared) {
  const salePriceUsd = money(chosen?.salePriceUsd ?? chosen?.askingPriceUsd ?? prepared?.salePriceUsd);
  const pickupLocation = cleanText(chosen?.pickupLocation ?? prepared?.pickupLocation, 120);
  if (salePriceUsd == null || salePriceUsd <= 0 || !pickupLocation) return null;
  return { salePriceUsd, pickupLocation };
}
async function applySaleDecision(db, dispatchId, decision, chosen) {
  const listing = await db.queryOne("SELECT * FROM sale_listings WHERE dispatch_id = ?", [dispatchId]);
  if (listing) {
    if (decision === "approve") {
      const ready = saleApprovalReady(chosen, parseJson(listing, {}));
      const price = money(chosen?.salePriceUsd) ?? Number(listing.sale_price_usd);
      const pickup = cleanText(chosen?.pickupLocation, 120) || String(listing.pickup_location);
      await db.run("UPDATE sale_listings SET status = 'posted', sale_price_usd = ?, pickup_location = ?, updated_at = ? WHERE id = ?", [
        price,
        pickup,
        nowIso(),
        String(listing.id)
      ]);
      void ready;
    } else {
      await db.run("UPDATE sale_listings SET status = ?, updated_at = ? WHERE id = ?", [decision === "reject" ? "rejected" : "drafted", nowIso(), String(listing.id)]);
    }
  }
  const dispatch = await getDispatch(db, dispatchId);
  if (dispatch?.instruction.kind === "purchase" && typeof dispatch.instruction.findId === "string") {
    await db.run("UPDATE buy_finds SET status = ?, updated_at = ? WHERE id = ?", [decision === "approve" ? "pursuing" : "passed", nowIso(), dispatch.instruction.findId]);
  }
}
function pathOf(req) {
  return ((req.url || "/").split("?")[0] || "/").replace(/\/+$/, "") || "/";
}
async function handleBuySell(req, res, db) {
  await ensureBuySell(db);
  const url = pathOf(req).replace(/^\/api\/v1/, "/api");
  const method = req.method || "GET";
  const raw = method === "GET" ? "" : await readModuleBody(req);
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS);
  if (!actor) return;
  if ((url === "/api/buysell" || url === "/api/purchases") && method === "GET") {
    json(res, 200, await readBuySell(db));
    return;
  }
  if (url === "/api/buysell/searches" && method === "GET") {
    json(res, 200, await listSearches(db));
    return;
  }
  if (url === "/api/buysell/searches" && method === "POST") {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const created = await createSearch(db, actor, body);
    if ("error" in created) return json(res, 400, created);
    json(res, 201, created);
    return;
  }
  const searchMatch = url.match(/^\/api\/buysell\/searches\/([^/]+)$/);
  if (searchMatch && method === "PATCH") {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const updated = await updateSearch(db, actor, searchMatch[1], body);
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  if (url === "/api/buysell/finds" && method === "GET") {
    json(res, 200, await listFinds(db));
    return;
  }
  if (url === "/api/buysell/finds" && method === "POST") {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const created = await createFind(db, actor, body);
    if ("error" in created) return json(res, 400, created);
    json(res, 201, created);
    return;
  }
  const findMatch = url.match(/^\/api\/buysell\/finds\/([^/]+)$/);
  if (findMatch && method === "PATCH") {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const updated = await updateFind(db, actor, findMatch[1], body);
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  const pursueMatch = url.match(/^\/api\/buysell\/finds\/([^/]+)\/pursue$/);
  if (pursueMatch && method === "POST") {
    const pursued = await pursueFind(db, actor, pursueMatch[1]);
    if ("error" in pursued) return json(res, pursued.status, { error: pursued.error });
    json(res, 200, pursued);
    return;
  }
  if (url === "/api/buysell/listings" && method === "GET") {
    json(res, 200, await listListings(db));
    return;
  }
  if (url === "/api/buysell/listings" && method === "POST") {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const created = await createListing(db, actor, body);
    if ("error" in created) return json(res, 400, created);
    json(res, 201, created);
    return;
  }
  const listingMatch = url.match(/^\/api\/buysell\/listings\/([^/]+)$/);
  if (listingMatch && method === "PATCH") {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const updated = await updateListing(db, actor, listingMatch[1], body);
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  const submitMatch = url.match(/^\/api\/buysell\/listings\/([^/]+)\/submit$/);
  if (submitMatch && method === "POST") {
    const submitted = await submitListing(db, actor, submitMatch[1]);
    if ("error" in submitted) return json(res, submitted.status, { error: submitted.error });
    json(res, 200, submitted);
    return;
  }
  const shareFind = url.match(/^\/api\/buysell\/finds\/([^/]+)\/share-address$/);
  if (shareFind && method === "POST") {
    if (actor.kind !== "person") return json(res, 403, { error: "address_share_requires_admin" });
    const current = await db.queryOne("SELECT id FROM buy_finds WHERE id = ?", [shareFind[1]]);
    if (!current) return json(res, 404, { error: "not_found" });
    await db.run("UPDATE buy_finds SET address_share_approved = 1, address_lock = 0, updated_at = ? WHERE id = ?", [nowIso(), shareFind[1]]);
    await audit(db, actor, "approve", "buy_find", shareFind[1], `${actorLabel(actor)} approved sharing the exact pickup address`);
    json(res, 200, findFromRow(await db.queryOne("SELECT * FROM buy_finds WHERE id = ?", [shareFind[1]])));
    return;
  }
  const shareListing = url.match(/^\/api\/buysell\/listings\/([^/]+)\/share-address$/);
  if (shareListing && method === "POST") {
    if (actor.kind !== "person") return json(res, 403, { error: "address_share_requires_admin" });
    const current = await db.queryOne("SELECT id FROM sale_listings WHERE id = ?", [shareListing[1]]);
    if (!current) return json(res, 404, { error: "not_found" });
    await db.run("UPDATE sale_listings SET address_share_approved = 1, address_lock = 0, updated_at = ? WHERE id = ?", [nowIso(), shareListing[1]]);
    await audit(db, actor, "approve", "sale_listing", shareListing[1], `${actorLabel(actor)} approved sharing the exact pickup address`);
    json(res, 200, listingFromRow(await db.queryOne("SELECT * FROM sale_listings WHERE id = ?", [shareListing[1]])));
    return;
  }
  if (url === "/api/buysell/radar" && method === "GET") {
    json(res, 200, await listRadar(db));
    return;
  }
  if (url === "/api/buysell/radar" && method === "POST") {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const created = await createRadarItem(db, actor, body);
    if ("error" in created) return json(res, 400, created);
    json(res, 201, created);
    return;
  }
  const radarMatch = url.match(/^\/api\/buysell\/radar\/([^/]+)$/);
  if (radarMatch && method === "PATCH") {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const updated = await updateRadarItem(db, actor, radarMatch[1], body);
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  const radarList = url.match(/^\/api\/buysell\/radar\/([^/]+)\/list$/);
  if (radarList && method === "POST") {
    const listed = await listRadarItem(db, actor, radarList[1]);
    if ("error" in listed) return json(res, listed.status, { error: listed.error });
    json(res, 200, listed);
    return;
  }
  json(res, 404, { error: "not_found" });
}
async function createRadarItem(db, actor, input) {
  await ensureBuySell(db);
  const title = cleanText(input.title, 80);
  if (!title) return { error: "title_required" };
  const category2 = cleanText(input.category, 40) || title;
  const id = uuid();
  const at = nowIso();
  await db.run(
    `INSERT INTO resale_radar (id, title, category, season, notes, suggested_price_usd, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'watching', ?, ?)`,
    [id, title, category2, cleanText(input.season, 20) || seasonForCategory(category2), cleanText(input.notes, 240), money(input.suggestedPriceUsd ?? input.price), at, at]
  );
  const item = radarFromRow(await db.queryOne("SELECT * FROM resale_radar WHERE id = ?", [id]));
  await audit(db, actor, "create", "resale_radar", id, `${actorLabel(actor)} added ${title} to the resale radar`, item);
  return item;
}
async function updateRadarItem(db, actor, id, input) {
  const current = await db.queryOne("SELECT * FROM resale_radar WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  const before = radarFromRow(current);
  const category2 = cleanText(input.category, 40) || before.category;
  await db.run(
    "UPDATE resale_radar SET title = ?, category = ?, season = ?, notes = ?, suggested_price_usd = ?, status = ?, updated_at = ? WHERE id = ?",
    [
      cleanText(input.title, 80) || before.title,
      category2,
      cleanText(input.season, 20) || seasonForCategory(category2),
      input.notes === void 0 ? before.notes : cleanText(input.notes, 240),
      input.suggestedPriceUsd === void 0 ? before.suggestedPriceUsd : money(input.suggestedPriceUsd),
      cleanText(input.status, 40) || before.status,
      nowIso(),
      id
    ]
  );
  const item = radarFromRow(await db.queryOne("SELECT * FROM resale_radar WHERE id = ?", [id]));
  await audit(db, actor, "update", "resale_radar", id, `${actorLabel(actor)} updated radar item ${item.title}`, item);
  return item;
}
async function listRadarItem(db, actor, id) {
  const current = await db.queryOne("SELECT * FROM resale_radar WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  const item = radarFromRow(current);
  const listing = await createListing(db, actor, {
    title: item.title,
    description: item.notes || `${item.title} from the household resale radar.`,
    salePriceUsd: item.suggestedPriceUsd ?? 20,
    pickupLocation: "Front porch pickup",
    platforms: ["facebook", "offerup", "nextdoor"],
    minAcceptUsd: item.suggestedPriceUsd ?? 20,
    submitForApproval: true
  });
  if ("error" in listing) return { error: listing.error, status: 400 };
  await db.run("UPDATE resale_radar SET status = 'listed', listing_id = ?, updated_at = ? WHERE id = ?", [listing.id, nowIso(), id]);
  return listing;
}
var BOT_WRITERS;
var init_buysell2 = __esm({
  "backend/src/buysell.ts"() {
    init_buysell();
    init_audit();
    init_auth();
    init_db();
    init_hub();
    init_module_auth();
    init_util();
    BOT_WRITERS = /* @__PURE__ */ new Set(["mark", "chief-bot", "summer-boss-bot"]);
  }
});

// src/data/live-snapshot.json
var live_snapshot_default;
var init_live_snapshot = __esm({
  "src/data/live-snapshot.json"() {
    live_snapshot_default = {
      updatedAt: "2027-01-02T04:37:50-08:00",
      calendar: {
        events: [
          {
            id: "cal-2026-12-29-debit",
            title: "Debit Day \xB7 Bruce off",
            date: "2026-12-29",
            startTime: null,
            endTime: null,
            notes: ""
          },
          {
            id: "cal-2026-12-29-lessons",
            title: "Annon: Morning Lessons \u2013 Print Day 8 (j)",
            date: "2026-12-29",
            startTime: "08:00",
            endTime: "08:20",
            notes: ""
          },
          {
            id: "cal-2026-12-29-tire",
            title: "Discount Tire Rotation",
            date: "2026-12-29",
            startTime: "09:30",
            endTime: "10:30",
            notes: ""
          },
          {
            id: "cal-2026-12-29-bike",
            title: "Clean and pack up the bike",
            date: "2026-12-29",
            startTime: "10:30",
            endTime: "11:30",
            notes: ""
          },
          {
            id: "cal-2026-12-29-fireplace",
            title: "Milwaukie Heating & Cooling \u2013 Fireplace Inspection",
            date: "2026-12-29",
            startTime: "13:00",
            endTime: "15:00",
            notes: ""
          },
          {
            id: "cal-2026-12-29-library",
            title: "Library Board Games and Chess (La Center Library)",
            date: "2026-12-29",
            startTime: "13:00",
            endTime: "16:00",
            notes: ""
          },
          {
            id: "cal-2026-12-29-ember",
            title: "Green Ember read-aloud: ch. 22\u201323",
            date: "2026-12-29",
            startTime: "19:30",
            endTime: "19:50",
            notes: ""
          },
          {
            id: "cal-2026-12-30-circle",
            title: "Circle Round Day with Rosemary @ 12:30?",
            date: "2026-12-30",
            startTime: null,
            endTime: null,
            notes: ""
          },
          {
            id: "cal-2026-12-30-lessons",
            title: "Annon: Morning Lessons \u2013 Print Day 9 (f)",
            date: "2026-12-30",
            startTime: "08:00",
            endTime: "08:20",
            notes: ""
          },
          {
            id: "cal-2026-12-30-hike",
            title: "Salmon Morgan Creek Hike (Brush Prairie, WA)",
            date: "2026-12-30",
            startTime: "10:30",
            endTime: "12:00",
            notes: ""
          },
          {
            id: "cal-2026-12-30-rosemary",
            title: "Summer Opsal and Circle Round (3808 N Williams Ave #120)",
            date: "2026-12-30",
            startTime: "12:30",
            endTime: "13:00",
            notes: ""
          },
          {
            id: "cal-2026-12-30-ember",
            title: "Green Ember read-aloud: ch. 24",
            date: "2026-12-30",
            startTime: "19:30",
            endTime: "19:50",
            notes: ""
          },
          {
            id: "8a5k6l3su7o95je20dec4nro84",
            title: "Annon: Morning Lessons \u2013 Print Day 10 (k)",
            date: "2026-12-31",
            endDate: "2026-12-31",
            startTime: "08:00",
            endTime: "08:20",
            notes: "\u2022 Week 2 \u2013 Straight Drops\n\u2022 Today's letters: k\n\u2022 Print Reset 5 min \xB7 Comic copywork ~2 min (fun only) \xB7 Spelling 5 min (next Word Work list) \xB7 Reading aloud 10 min\n\u2022 Cursive paused until late January."
          },
          {
            id: "9uc00lbqkuagr6klah7qettf0o",
            title: "Green Ember read-aloud: ch. 25",
            date: "2026-12-31",
            endDate: "2026-12-31",
            startTime: "19:30",
            endTime: "19:50",
            notes: "Tonight: Chapter 25 (from the plan's reading schedule). Tick the box in section 5.\nPlan doc: https://docs.google.com/document/d/1NDybdDu2_lh4iL1kHhv6kP6Ypwqmt3a1hw6gcFi_EHM/edit"
          },
          {
            id: "7j521gr1gdbfmiok1sm5j2eppt_20270101T150000Z",
            title: "Bruce Work Station 20",
            date: "2027-01-01",
            endDate: "2027-01-02",
            startTime: "07:00",
            endTime: null,
            notes: "TVF&R Station 20"
          },
          {
            id: "hupcb2ds9dvqslo4lenko6010g",
            title: "Green Ember read-aloud: day off (optional catch-up)",
            date: "2027-01-01",
            endDate: "2027-01-01",
            startTime: "19:30",
            endTime: "19:50",
            notes: "Day off by default (no new chapter planned). Catch up on a missed chapter only if you want.\nPlan doc: https://docs.google.com/document/d/1NDybdDu2_lh4iL1kHhv6kP6Ypwqmt3a1hw6gcFi_EHM/edit"
          },
          {
            id: "tpndm6ih1t3gqmiba0lcu17ooo",
            title: "Annon: Brave Writer Saturday",
            date: "2027-01-02",
            endDate: "2027-01-02",
            startTime: "10:00",
            endTime: "11:00",
            notes: "GREEN EMBER DART, WEEK 2 day\n\n\u270D\uFE0F WRITING ACTIVITY (you are the scribe)\nActivity: \u201CSay It Again, Louder\u201D (a partnership writing activity; you are the scribe).\n1. Pick the situation together: who is trying to get someone to do something? (A sibling who won't wake up, a pet who won't come, a sleepy bear in a story he makes up.)\n2. Annon says the lines out loud and you write them down. First a quiet request, then the same words but louder, then the loudest. Between them, add a short line saying what happened (or didn't).\n3. Give the other character a line that repeats, like \u201CI was already awake!\u201D, so it comes back at the end with a twist.\n4. Read it aloud together; he can read it to a sibling (that counts as his reading). No revising.\nSuggested time: 10 minutes on a Friday/Saturday. If sentences are too hard, word pairs or just the repeated line are fine. The next morning he can copy his favorite line in his notebook for copywork.\n\n\u{1F4AC} BIG JUICY QUESTIONS (pick one or two)\n\u2022 Heather feels \u201Cboth delight and terror\u201D at the thought of sharing her stories (page 155). Have you ever felt two feelings at once? When?\n\u2022 What do you think has to happen for the book to end?\n\n\u{1F3B5} POETRY / READ-ALOUD + FREE READING\nA poem or two, or a favorite read-aloud, just for enjoyment. Then free-choice reading: Annon picks (Calvin and Hobbes, another book, or reading to his siblings).\n\nMake it different from the weekday block: a snack, tea, a different spot, or a candle to blow out when copywork is done.\nPlan doc: https://docs.google.com/document/d/1NDybdDu2_lh4iL1kHhv6kP6Ypwqmt3a1hw6gcFi_EHM/edit"
          },
          {
            id: "vc0ifl4n4q9brnldatpfveegpo",
            title: "Green Ember read-aloud: ch. 26-27",
            date: "2027-01-02",
            endDate: "2027-01-02",
            startTime: "19:30",
            endTime: "19:50",
            notes: "Tonight: Chapters 26\u201327 (from the plan's reading schedule). Tick the box in section 5.\nPlan doc: https://docs.google.com/document/d/1NDybdDu2_lh4iL1kHhv6kP6Ypwqmt3a1hw6gcFi_EHM/edit"
          },
          {
            id: "6gsjadhjcpi3ibb46oq3eb9k6csjeb9o61h30bb4c4qm4dhg6cq3gcppcc",
            title: "Bruce and George",
            date: "2027-01-03",
            endDate: "2027-01-03",
            startTime: null,
            endTime: null,
            notes: ""
          },
          {
            id: "mi6ta6vb1v5ubnpmulitqbdfro",
            title: "Green Ember read-aloud: ch. 28",
            date: "2027-01-03",
            endDate: "2027-01-03",
            startTime: "19:30",
            endTime: "19:50",
            notes: "Tonight: Chapter 28 (from the plan's reading schedule). Tick the box in section 5.\nPlan doc: https://docs.google.com/document/d/1NDybdDu2_lh4iL1kHhv6kP6Ypwqmt3a1hw6gcFi_EHM/edit"
          },
          {
            id: "uq1o97dfegn2s6vnsn7vo0mli8",
            title: "Annon: Morning Lessons \u2013 Print Day 11 (c, a)",
            date: "2027-01-04",
            endDate: "2027-01-04",
            startTime: "08:00",
            endTime: "08:20",
            notes: "\u2022 Week 3 \u2013 Magic C\n\u2022 Today's letters: c, a\n\u2022 Print Reset 5 min \xB7 Comic copywork ~2 min (fun only) \xB7 Spelling 5 min (next Word Work list) \xB7 Reading aloud 10 min\n\u2022 Cursive paused until late January."
          },
          {
            id: "0pgpdqcc16774benf3pml69sjk",
            title: "Green Ember read-aloud: ch. 29-30",
            date: "2027-01-04",
            endDate: "2027-01-04",
            startTime: "19:30",
            endTime: "19:50",
            notes: "Tonight: Chapters 29\u201330 (from the plan's reading schedule). Tick the box in section 5.\nPlan doc: https://docs.google.com/document/d/1NDybdDu2_lh4iL1kHhv6kP6Ypwqmt3a1hw6gcFi_EHM/edit"
          },
          {
            id: "ju7eoujfqhc5g0317uiquck7os_20270103T180000Z",
            title: "Poetry Tea Time with the kids",
            date: "2027-01-03",
            endDate: "2027-01-03",
            startTime: "10:00",
            endTime: "11:00",
            notes: ""
          },
          {
            id: "7j521gr1gdbfmiok1sm5j2eppt_20270105T150000Z",
            title: "Bruce Work Station 20",
            date: "2027-01-05",
            endDate: "2027-01-06",
            startTime: "07:00",
            endTime: null,
            notes: "TVF&R Station 20"
          },
          {
            id: "bs6g5tqaq9u4ti66bftajdo2e4",
            title: "Annon: Morning Lessons \u2013 Print Day 12 (d)",
            date: "2027-01-05",
            endDate: "2027-01-05",
            startTime: "08:00",
            endTime: "08:20",
            notes: "\u2022 Week 3 \u2013 Magic C\n\u2022 Today's letters: d\n\u2022 Print Reset 5 min \xB7 Comic copywork ~2 min (fun only) \xB7 Spelling 5 min (next Word Work list) \xB7 Reading aloud 10 min\n\u2022 Cursive paused until late January."
          },
          {
            id: "74rm2oj2c9j62b9p71h36b9k6gsmcbb160pj0b9p69j62dpp6pim8d9l6o",
            title: "Silas's birthday at sky zone",
            date: "2027-01-05",
            endDate: "2027-01-05",
            startTime: "10:00",
            endTime: "11:00",
            notes: "This event was created from a message."
          },
          {
            id: "h9a6f6hbv4emm6q46orbc9gdr8",
            title: "Green Ember read-aloud: ch. 31",
            date: "2027-01-05",
            endDate: "2027-01-05",
            startTime: "19:30",
            endTime: "19:50",
            notes: "Tonight: Chapter 31 (from the plan's reading schedule). Tick the box in section 5.\nPlan doc: https://docs.google.com/document/d/1NDybdDu2_lh4iL1kHhv6kP6Ypwqmt3a1hw6gcFi_EHM/edit"
          }
        ],
        shifts: [
          {
            id: "shift-2027-01-01",
            date: "2027-01-01",
            label: "Bruce Work Station 20",
            startTime: "07:00",
            endTime: null
          },
          {
            id: "shift-2027-01-05",
            date: "2027-01-05",
            label: "Bruce Work Station 20",
            startTime: "07:00",
            endTime: null
          }
        ]
      },
      meals: {
        recipes: [
          {
            id: "recipe-ham-bone-soup",
            title: "Ham Bone Soup (Melissa Clark / NYT Cooking)",
            prepMinutes: 20,
            cookMinutes: 85,
            servings: 8,
            ingredients: [
              {
                name: "Meaty ham bone"
              },
              {
                name: "Bacon"
              },
              {
                name: "Carrots"
              },
              {
                name: "Celery"
              },
              {
                name: "Yellow onion"
              },
              {
                name: "Garlic"
              },
              {
                name: "Green cabbage"
              },
              {
                name: "Cooked white beans"
              },
              {
                name: "Kale"
              },
              {
                name: "Bay leaf and thyme"
              },
              {
                name: "Black pepper"
              },
              {
                name: "Olive oil"
              },
              {
                name: "Water or broth"
              },
              {
                name: "Crusty sourdough bread, to serve"
              }
            ],
            steps: [
              "Render the bacon until crisp.",
              "Saut\xE9 the onion, carrots, celery, and garlic.",
              "Add the ham bone, liquid, and herbs and simmer about 1 hour, until the meat is tender.",
              "Shred the meat off the bone.",
              "Stir in the cabbage, cooked beans, and kale and simmer until tender.",
              "Season to taste and serve with crusty sourdough."
            ],
            sourceUrl: null
          }
        ],
        entries: [
          {
            id: "meal-2026-12-29",
            date: "2026-12-29",
            slot: "dinner",
            title: "Ham Bone Soup (Melissa Clark / NYT Cooking)",
            notes: "Meal Plan Automation",
            recipeId: "recipe-ham-bone-soup"
          },
          {
            id: "meal-2026-12-30",
            date: "2026-12-30",
            slot: "dinner",
            title: "Pizza and Salad",
            notes: "Meal Plan Automation",
            recipeId: null
          },
          {
            id: "meal-2026-12-31",
            date: "2026-12-31",
            slot: "dinner",
            title: "White chicken chili",
            notes: "Thu Dec 31, 2026 (New Year's Eve) \xB7 Kid Dinner: White chicken chili \xB7 90-Day No-Alcohol Rule (Strictly No Alcohol)\n\nBRUCE (~1,753 kcal \xB7 193P / 58F / 113C \xB7 Whole-Food P Only)\n- AM: 1 cup coffee w/ 2 Tbsp half-and-half (2nd black) \xB7 2 whole eggs + 1 cup liquid egg whites + 2 lean turkey sausage links + 1 cup spinach\n- Lunch: 8 oz bulk-cooked chicken breast + 2 cups greens + 2 Tbsp salsa + 1 cup baby carrots\n- Snack: 1 can Kirkland canned chicken + 1.5 oz lean beef jerky\n- Dinner: Big bowl white chicken chili (double shredded chicken, no dairy) + 1.25 cups cooked rice (or baked tortilla chips)\n- Fiber: 1 glass psyllium husk around dinner/bedtime\n\nSUMMER (~2,583 kcal \xB7 143P / 86F / 308C \xB7 Pregnant \xB7 Never a Deficit) \u2014 MacroFactor Paste-Ready\nBreakfast:\n0.75 cup rolled oats (dry)\n1 cup 2% milk\n1 Tbsp peanut butter\n1 cup mixed berries\n2 large eggs, cooked\n\nLunch:\n4 oz cooked chicken breast\n2 cups bagged salad kit\n2 slices crusty bread\n1 cup mixed berries\n\nSnack:\n1 bowl Gloop (0.5 cup rolled oats, 0.75 cup plain Greek yogurt, 0.5 scoop protein powder, 1 cup berries, 1 Tbsp honey)\n\nDinner:\n2 cups white chicken chili\n0.25 medium avocado\n1 oz shredded cheddar cheese\n1 Tbsp sour cream\n1.5 oz tortilla chips\n\nBedtime Snack:\n1 slice whole-wheat toast\n1 Tbsp peanut butter\n1 cup 2% milk",
            recipeId: null
          },
          {
            id: "meal-2027-01-01",
            date: "2027-01-01",
            slot: "dinner",
            title: "Spaghetti",
            notes: "Fri Jan 01, 2027 \xB7 Bruce 24h Shift (TVF&R Station 20, 7 AM\u20137 AM) \xB7 Dinner: Spaghetti \xB7 Carb-Heavy Dinner (pair Carb-Light B/L) \xB7 90-Day No-Alcohol Rule\n\nBRUCE DINNER (daily target ~1,753 kcal \xB7 193P / 58F / 113C \xB7 whole-food protein only \xB7 minimal dairy)\n- Dinner: 150g cooked 93/7 lean ground beef + 1 cup cooked pasta + 0.5 cup marinara sauce + 1 cup steamed broccoli\n- Approx 665 kcal \xB7 56P / 20F / 64C\n- Station Pack: bring this dinner packed for TVF&R Station 20.\n- Fiber: 1 glass psyllium husk around dinner/bedtime\n\nSUMMER DINNER \u2014 MacroFactor Paste-Ready (daily target 2,583 kcal \xB7 143P / 86F / 308C \xB7 pregnant \xB7 never a deficit)\n85g cooked 93/7 lean ground beef, well-done\n1.5 cups cooked pasta\n0.5 cup marinara sauce\n2 cups green salad\n1 tsp olive oil\nApprox total 630 kcal \xB7 39P / 18F / 79C\nPregnancy-safe: all meat fully cooked (well-done); pasteurized dairy only.",
            recipeId: null
          },
          {
            id: "meal-2027-01-02",
            date: "2027-01-02",
            slot: "dinner",
            title: "Otto's Brats",
            notes: "Sat Jan 02, 2027 \xB7 Dinner: Otto's Brats \xB7 Carb-Light Dinner (pair Carb-Heavy B/L) \xB7 90-Day No-Alcohol Rule\n\nBRUCE DINNER (daily target ~1,753 kcal \xB7 193P / 58F / 113C \xB7 whole-food protein only \xB7 minimal dairy)\n- Dinner: 50g Otto's bratwurst + 160g cooked chicken breast + 2 cups bagged slaw, no dressing + 1 Tbsp mustard + 1 cup steamed broccoli\n- Approx 510 kcal \xB7 64P / 19F / 21C\n- Fiber: 1 glass psyllium husk around dinner/bedtime\n\nSUMMER DINNER \u2014 MacroFactor Paste-Ready (daily target 2,583 kcal \xB7 143P / 86F / 308C \xB7 pregnant \xB7 never a deficit)\n85g Otto's bratwurst, fully cooked and steaming hot\n50g cooked chicken breast\n1 cup steamed broccoli\n2 cups green salad\n1 tsp olive oil\n1/4 avocado\n0.5 cup cooked white rice\nApprox total 645 kcal \xB7 37P / 36F / 43C\nPregnancy-safe: all meat fully cooked (well-done); pasteurized dairy only.",
            recipeId: null
          },
          {
            id: "meal-2027-01-03",
            date: "2027-01-03",
            slot: "dinner",
            title: "Hamburgers",
            notes: "Sun Jan 03, 2027 \xB7 Dinner: Hamburgers \xB7 Carb-Heavy Dinner (pair Carb-Light B/L) \xB7 90-Day No-Alcohol Rule\n\nBRUCE DINNER (daily target ~1,753 kcal \xB7 193P / 58F / 113C \xB7 whole-food protein only \xB7 minimal dairy)\n- Dinner: 160g cooked 93/7 lean beef patty + 1 bun + lettuce, tomato, and mustard + 0.5 cup cooked white rice + 2 cups green salad + 1 Tbsp light vinaigrette\n- Approx 640 kcal \xB7 54P / 22F / 56C\n- Fiber: 1 glass psyllium husk around dinner/bedtime\n\nSUMMER DINNER \u2014 MacroFactor Paste-Ready (daily target 2,583 kcal \xB7 143P / 86F / 308C \xB7 pregnant \xB7 never a deficit)\n100g cooked 85/15 beef patty, well-done\n1 bun\n0.5 oz cheddar cheese\n1 cup roasted potatoes\n2 cups green salad\nApprox total 655 kcal \xB7 39P / 28F / 62C\nPregnancy-safe: all meat fully cooked (well-done); pasteurized dairy only.",
            recipeId: null
          },
          {
            id: "meal-2027-01-04",
            date: "2027-01-04",
            slot: "dinner",
            title: "Tacos",
            notes: "Mon Jan 04, 2027 \xB7 Dinner: Tacos \xB7 Carb-Heavy Dinner (pair Carb-Light B/L) \xB7 90-Day No-Alcohol Rule\n\nBRUCE DINNER (daily target ~1,753 kcal \xB7 193P / 58F / 113C \xB7 whole-food protein only \xB7 minimal dairy)\n- Dinner: 170g cooked 93/7 lean ground beef taco meat + 3 corn tortillas + 0.5 cup cooked white rice + 1/4 cup salsa + 1 cup shredded lettuce\n- Approx 670 kcal \xB7 56P / 21F / 64C\n- Fiber: 1 glass psyllium husk around dinner/bedtime\n\nSUMMER DINNER \u2014 MacroFactor Paste-Ready (daily target 2,583 kcal \xB7 143P / 86F / 308C \xB7 pregnant \xB7 never a deficit)\n75g cooked 93/7 lean ground beef taco meat, well-done\n2 small flour tortillas (6 in)\n0.5 oz shredded cheddar cheese\n0.5 cup black beans\n1/4 avocado\n1/4 cup salsa\nApprox total 675 kcal \xB7 40P / 27F / 68C\nPregnancy-safe: all meat fully cooked (well-done); pasteurized dairy only.",
            recipeId: null
          },
          {
            id: "meal-2027-01-05",
            date: "2027-01-05",
            slot: "dinner",
            title: "Pasta with broccoli",
            notes: "Tue Jan 05, 2027 \xB7 Bruce 24h Shift (TVF&R Station 20, 7 AM\u20137 AM) \xB7 Dinner: Pasta with broccoli \xB7 Carb-Heavy Dinner (pair Carb-Light B/L) \xB7 90-Day No-Alcohol Rule\n\nBRUCE DINNER (daily target ~1,753 kcal \xB7 193P / 58F / 113C \xB7 whole-food protein only \xB7 minimal dairy)\n- Dinner: 170g cooked chicken breast + 1.25 cups cooked pasta + 0.5 cup marinara sauce + 1 cup steamed broccoli\n- Approx 665 kcal \xB7 69P / 10F / 75C\n- Station Pack: bring this dinner packed for TVF&R Station 20.\n- Fiber: 1 glass psyllium husk around dinner/bedtime\n\nSUMMER DINNER \u2014 MacroFactor Paste-Ready (daily target 2,583 kcal \xB7 143P / 86F / 308C \xB7 pregnant \xB7 never a deficit)\n65g cooked chicken breast\n1.5 cups cooked pasta\n1 cup steamed broccoli\n1 Tbsp olive oil\n2 Tbsp grated parmesan cheese\nApprox total 655 kcal \xB7 40P / 21F / 76C\nPregnancy-safe: all meat fully cooked (well-done); pasteurized dairy only.",
            recipeId: null
          }
        ]
      },
      money: {
        month: "2027-01",
        monthLabel: "January 2027",
        asOf: "2027-01-02",
        day: 2,
        daysInMonth: 31,
        source: "monarch",
        groups: [
          {
            id: "fixed",
            title: "Fixed Costs",
            actual: 0,
            plan: 6743,
            remaining: 6743,
            status: "under",
            rollover: 701.25,
            available: 7444.25,
            categories: [
              {
                name: "Housing",
                actual: 0,
                plan: 2479,
                remaining: 2479
              },
              {
                name: "Utilities",
                actual: 0,
                plan: 720,
                remaining: 730.76,
                rollover: 10.76
              },
              {
                name: "Insurance",
                actual: 0,
                plan: 710,
                remaining: 1342.23,
                rollover: 632.23
              },
              {
                name: "Transportation",
                actual: 0,
                plan: 400,
                remaining: 400
              },
              {
                name: "Groceries",
                actual: 0,
                plan: 1200,
                remaining: 1200
              },
              {
                name: "Down To Earth",
                actual: 0,
                plan: 720,
                remaining: 720
              },
              {
                name: "Clothing",
                actual: 0,
                plan: 80,
                remaining: 80
              },
              {
                name: "Phone",
                actual: 0,
                plan: 94,
                remaining: 94
              },
              {
                name: "Subscriptions",
                actual: 0,
                plan: 200,
                remaining: 258.26,
                rollover: 58.26
              },
              {
                name: "Miscellaneous",
                actual: 0,
                plan: 140,
                remaining: 140
              }
            ]
          },
          {
            id: "guilt-free",
            title: "Guilt-Free Spending",
            actual: 80.81,
            plan: 2210,
            remaining: 2129.19,
            status: "under",
            rollover: 720,
            available: 2849.19,
            categories: [
              {
                name: "Dining Out",
                actual: 0,
                plan: 350,
                remaining: 350
              },
              {
                name: "Shopping",
                actual: 80.81,
                plan: 920,
                remaining: 839.19
              },
              {
                name: "Other",
                actual: 0,
                plan: 220,
                remaining: 220
              },
              {
                name: "Travel & Vacation",
                actual: 0,
                plan: 720,
                remaining: 1440,
                rollover: 720
              }
            ]
          }
        ],
        creditCard: {
          account: "Costco Anywhere Visa\xAE Card by Citi",
          mask: "2713",
          institution: "Citibank Online",
          ownership: "Joint",
          balance: 3136.97,
          lastSyncedAt: "2027-01-02T01:05:57-08:00"
        },
        accounts: [
          {
            id: "checking",
            name: "Main Checking",
            mask: "7780",
            institution: "First Tech",
            balance: 8665.31
          },
          {
            id: "savings",
            name: "Membership Savings",
            mask: "7723",
            institution: "First Tech",
            balance: 2105
          },
          {
            id: "rental",
            name: "Rental Account",
            mask: "1782",
            institution: "First Tech",
            balance: 6360.48
          },
          {
            id: "visa",
            name: "Credit Card",
            mask: "2713",
            institution: "Citi",
            balance: 3136.97
          }
        ],
        updatedAt: "2027-01-02T04:37:50-08:00",
        updatedBy: "monarch",
        goals: [
          {
            id: "timberline",
            title: "Timberline",
            saved: 2100,
            target: 2100,
            note: "Target 2027-01-31 \xB7 completed \xB7 $0 remaining"
          },
          {
            id: "pay-back-abby",
            title: "Pay back Abby",
            saved: 0,
            target: 3500,
            note: "Target 2027-04-30 \xB7 at risk \xB7 $3,500 remaining"
          },
          {
            id: "rental-roof-emergency-fund-deposit",
            title: "Rental Roof + Emergency Fund + Deposit",
            saved: 3e3,
            target: 17e3,
            note: "Target 2027-06-30 \xB7 at risk \xB7 $14,000 remaining"
          },
          {
            id: "road-trip-to-minnesota",
            title: "Road trip to Minnesota",
            saved: 0,
            target: 8e3,
            note: "Target 2027-10-31 \xB7 at risk \xB7 $8,000 remaining"
          }
        ]
      }
    };
  }
});

// shared/family-calendar.ts
function addDays(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
function rangeDates(today, range) {
  if (range === "today") return [today];
  if (range === "tomorrow") return [addDays(today, 1)];
  if (range === "next3") return [addDays(today, 1), addDays(today, 2), addDays(today, 3)];
  if (range === "horizon") return Array.from({ length: 56 }, (_, index) => addDays(today, index + 7));
  return Array.from({ length: 7 }, (_, index) => addDays(today, index));
}
function googleCalendarDayUrl(isoDate) {
  const [year, month, day] = isoDate.split("-");
  return `https://calendar.google.com/calendar/r/day/${year}/${month}/${day}`;
}
function googleCalendarWeekUrl(isoDate) {
  const [year, month, day] = isoDate.split("-");
  return `https://calendar.google.com/calendar/r/week/${year}/${month}/${day}`;
}
function overlapsRange(start, end, dates) {
  if (!start) return false;
  const last = end && end >= start ? end : start;
  return dates.some((date) => date >= start && date <= last);
}
var init_family_calendar = __esm({
  "shared/family-calendar.ts"() {
  }
});

// shared/trips.ts
function addMonths(isoDate, months) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1 + months, day));
  return next.toISOString().slice(0, 10);
}
function monthLabel(isoDate) {
  const [year, month] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));
}
function isShiftDay(isoDate) {
  const start = Date.UTC(2026, 0, 1);
  const [year, month, day] = isoDate.split("-").map(Number);
  const current = Date.UTC(year, month - 1, day);
  const diff = Math.round((current - start) / 864e5);
  return diff % 3 === 0;
}
function budgetMath(input) {
  const remainingUsd = input.annualBudgetUsd - input.committedUsd - input.spentUsd;
  return {
    annualBudgetUsd: input.annualBudgetUsd,
    committedUsd: input.committedUsd,
    spentUsd: input.spentUsd,
    remainingUsd
  };
}
var init_trips = __esm({
  "shared/trips.ts"() {
  }
});

// shared/healthcare.ts
function addDays2(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
function careStatus(nextDueDate2, today, leadDays = 30) {
  if (!nextDueDate2) return "due_soon";
  if (nextDueDate2 < today) return "overdue";
  if (nextDueDate2 <= addDays2(today, leadDays)) return "due_soon";
  return "up_to_date";
}
var init_healthcare = __esm({
  "shared/healthcare.ts"() {
  }
});

// backend/src/healthcare.ts
function cleanText2(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function dateOf(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}
function roleOf(value) {
  return value === "parent" ? "parent" : "child";
}
function visitKindOf(value) {
  return value === "well_child" || value === "physical" || value === "dental" || value === "vision" || value === "follow_up" ? value : "follow_up";
}
function vaccineStatusOf(value) {
  return value === "completed" || value === "deferred" || value === "planned" ? value : "planned";
}
async function audit2(db, actor, action, entityType, entityId, summary, after) {
  await writeAudit(db, {
    actor: actor.kind === "person" ? personActor(actor.personId) : actor,
    action,
    entityType,
    entityId,
    moduleSlot: "healthcare",
    via: actor.kind === "bot" ? "bot" : "web",
    after,
    summary
  });
}
function profileFromRow(row) {
  return {
    id: String(row.id),
    displayName: String(row.display_name),
    role: roleOf(row.role),
    ageLabel: String(row.age_label ?? ""),
    pcp: String(row.pcp ?? ""),
    clinic: String(row.clinic ?? ""),
    contact: String(row.contact ?? ""),
    insuranceId: String(row.insurance_id ?? ""),
    insuranceNotes: String(row.insurance_notes ?? ""),
    allergies: String(row.allergies ?? ""),
    notes: String(row.notes ?? ""),
    driveDocUrl: String(row.drive_doc_url ?? ""),
    template: Number(row.template) === 1 || row.template === true
  };
}
async function ensureHealthcare(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS health_settings (
      id TEXT PRIMARY KEY,
      drive_folder_url TEXT,
      drive_folder_label TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS health_profiles (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL,
      age_label TEXT,
      pcp TEXT,
      clinic TEXT,
      contact TEXT,
      insurance_id TEXT,
      insurance_notes TEXT,
      allergies TEXT,
      notes TEXT,
      drive_doc_url TEXT,
      template INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS health_visits (
      id TEXT PRIMARY KEY,
      person_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      last_visit TEXT,
      next_due_date TEXT,
      notes TEXT,
      template INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS health_vaccines (
      id TEXT PRIMARY KEY,
      person_id TEXT NOT NULL,
      vaccine TEXT NOT NULL,
      dose TEXT,
      completed_date TEXT,
      planned_target_date TEXT,
      spacing_window TEXT,
      clinic TEXT,
      notes TEXT,
      status TEXT NOT NULL,
      template INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS health_insurance_rows (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      regence TEXT,
      kaiser TEXT,
      notes TEXT,
      template INTEGER NOT NULL,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS health_checklist (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      done INTEGER NOT NULL,
      template INTEGER NOT NULL,
      sort_order INTEGER NOT NULL
    );
  `);
  const settings = await db.queryOne("SELECT id FROM health_settings WHERE id = ?", ["current"]);
  const at = nowIso();
  if (!settings) {
    await db.run("INSERT INTO health_settings (id, drive_folder_url, drive_folder_label, updated_at) VALUES (?, ?, ?, ?)", [
      "current",
      "",
      "Family Healthcare folder \xB7 awaiting link",
      at
    ]);
  }
  const profileCount = await db.queryOne("SELECT COUNT(*) as n FROM health_profiles");
  if (!profileCount || Number(profileCount.n) === 0) {
    const profiles = [
      { id: "summer", name: "Summer", role: "parent", age: "Parent" },
      { id: "bruce", name: "Bruce", role: "parent", age: "Parent" },
      { id: "son", name: "Son", role: "child", age: "8" },
      { id: "child-cameron", name: "Cameron", role: "child", age: "4" },
      { id: "child-luke", name: "Luke", role: "child", age: "2.5" },
      { id: "child-abigail", name: "Abigail", role: "child", age: "6 mo" }
    ];
    for (const profile of profiles) {
      await db.run(
        `INSERT INTO health_profiles (id, display_name, role, age_label, pcp, clinic, contact, insurance_id, insurance_notes, allergies, notes, drive_doc_url, template, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        [
          profile.id,
          profile.name,
          profile.role,
          profile.age,
          "Template PCP",
          "Template clinic",
          "Awaiting contact",
          "Awaiting insurance ID",
          TEMPLATE_LABEL,
          "Awaiting allergy notes",
          TEMPLATE_LABEL,
          "",
          at
        ]
      );
    }
  }
  const visitCount = await db.queryOne("SELECT COUNT(*) as n FROM health_visits");
  if (!visitCount || Number(visitCount.n) === 0) {
    const today = todayInPt();
    const people = (await db.query("SELECT id, role FROM health_profiles")).map((row) => ({ id: String(row.id), role: String(row.role) }));
    for (const person of people) {
      const kinds = person.role === "child" ? [
        { kind: "well_child", title: "Well-child visit", next: addDays2(today, 20) },
        { kind: "dental", title: "Dental visit", next: addDays2(today, 80) },
        { kind: "vision", title: "Vision visit", next: addDays2(today, -10) }
      ] : [
        { kind: "physical", title: "Annual physical", next: addDays2(today, 45) },
        { kind: "dental", title: "Dental visit", next: addDays2(today, 12) },
        { kind: "vision", title: "Vision visit", next: addDays2(today, 120) },
        { kind: "follow_up", title: "Preventative PCP follow-up", next: addDays2(today, 60) }
      ];
      for (const visit of kinds) {
        await db.run(
          `INSERT INTO health_visits (id, person_id, kind, title, last_visit, next_due_date, notes, template, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
          [uuid(), person.id, visit.kind, visit.title, addDays2(today, -300), visit.next, TEMPLATE_LABEL, at]
        );
      }
    }
  }
  const vaccineCount = await db.queryOne("SELECT COUNT(*) as n FROM health_vaccines");
  if (!vaccineCount || Number(vaccineCount.n) === 0) {
    const kids = (await db.query("SELECT id FROM health_profiles WHERE role = 'child'")).map((row) => String(row.id));
    const today = todayInPt();
    for (const kid of kids) {
      await db.run(
        `INSERT INTO health_vaccines (id, person_id, vaccine, dose, completed_date, planned_target_date, spacing_window, clinic, notes, status, template, updated_at)
         VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, 'planned', 1, ?)`,
        [uuid(), kid, "Custom planned dose", "Next spaced dose", addDays2(today, 40), "Keep the family spacing window", "Template clinic", TEMPLATE_LABEL, at]
      );
    }
  }
  const insuranceCount = await db.queryOne("SELECT COUNT(*) as n FROM health_insurance_rows");
  if (!insuranceCount || Number(insuranceCount.n) === 0) {
    const rows = [
      ["Monthly premiums", "Awaiting Regence premium", "Awaiting Kaiser premium"],
      ["Deductibles / OOP max", "Awaiting Regence deductible and OOP max", "Awaiting Kaiser deductible and OOP max"],
      ["PCP / pediatrician continuity", "Current clinicians stay listed here", "Check whether current clinicians stay in network"],
      ["Urgent care / ER access", "Awaiting Regence access notes", "Awaiting Kaiser access notes"],
      ["Pros", "Awaiting Regence pros", "Awaiting Kaiser pros"],
      ["Cons", "Awaiting Regence cons", "Awaiting Kaiser cons"],
      ["Open questions", "Questions for the Healthcare Bot", "Questions for the Healthcare Bot"]
    ];
    for (const [index, row] of rows.entries()) {
      await db.run("INSERT INTO health_insurance_rows (id, category, regence, kaiser, notes, template, sort_order) VALUES (?, ?, ?, ?, ?, 1, ?)", [
        uuid(),
        row[0],
        row[1],
        row[2],
        TEMPLATE_LABEL,
        index
      ]);
    }
  }
  const checklistCount = await db.queryOne("SELECT COUNT(*) as n FROM health_checklist");
  if (!checklistCount || Number(checklistCount.n) === 0) {
    const items = [
      "Confirm current PCP and pediatrician continuity",
      "Compare monthly premiums and OOP max",
      "Map urgent care and ER access",
      "List open questions for the Healthcare Bot",
      "Decide a transition window over the next year"
    ];
    for (const [index, title] of items.entries()) {
      await db.run("INSERT INTO health_checklist (id, title, done, template, sort_order) VALUES (?, ?, 0, 1, ?)", [uuid(), title, index]);
    }
  }
}
async function readHealthcare(db) {
  await ensureHealthcare(db);
  const today = todayInPt();
  const settings = await db.queryOne("SELECT * FROM health_settings WHERE id = ?", ["current"]);
  const profiles = (await db.query("SELECT * FROM health_profiles")).map(profileFromRow).sort((a, b) => {
    const order = ["summer", "bruce", "son", "child-cameron", "child-luke", "child-abigail"];
    return order.indexOf(a.id) - order.indexOf(b.id);
  });
  const names = new Map(profiles.map((profile) => [profile.id, profile.displayName]));
  const visits = (await db.query("SELECT * FROM health_visits ORDER BY next_due_date ASC")).map((row) => ({
    id: String(row.id),
    personId: String(row.person_id),
    personName: names.get(String(row.person_id)) ?? String(row.person_id),
    kind: visitKindOf(row.kind),
    title: String(row.title),
    lastVisit: row.last_visit == null ? null : String(row.last_visit),
    nextDueDate: row.next_due_date == null ? null : String(row.next_due_date),
    status: careStatus(row.next_due_date == null ? null : String(row.next_due_date), today),
    notes: String(row.notes ?? ""),
    template: Number(row.template) === 1 || row.template === true
  }));
  const vaccines = (await db.query("SELECT * FROM health_vaccines ORDER BY person_id ASC, planned_target_date ASC")).map((row) => ({
    id: String(row.id),
    personId: String(row.person_id),
    personName: names.get(String(row.person_id)) ?? String(row.person_id),
    vaccine: String(row.vaccine),
    dose: String(row.dose ?? ""),
    completedDate: row.completed_date == null ? null : String(row.completed_date),
    plannedTargetDate: row.planned_target_date == null ? null : String(row.planned_target_date),
    spacingWindow: String(row.spacing_window ?? ""),
    clinic: String(row.clinic ?? ""),
    notes: String(row.notes ?? ""),
    status: vaccineStatusOf(row.status),
    template: Number(row.template) === 1 || row.template === true
  }));
  const insurance = (await db.query("SELECT * FROM health_insurance_rows ORDER BY sort_order ASC")).map((row) => ({
    id: String(row.id),
    category: String(row.category),
    regence: String(row.regence ?? ""),
    kaiser: String(row.kaiser ?? ""),
    notes: String(row.notes ?? ""),
    template: Number(row.template) === 1 || row.template === true
  }));
  const checklist = (await db.query("SELECT * FROM health_checklist ORDER BY sort_order ASC")).map((row) => ({
    id: String(row.id),
    title: String(row.title),
    done: Number(row.done) === 1 || row.done === true,
    template: Number(row.template) === 1 || row.template === true
  }));
  return {
    today,
    driveFolderUrl: String(settings?.drive_folder_url ?? ""),
    driveFolderLabel: String(settings?.drive_folder_label ?? "Family Healthcare folder"),
    profiles,
    visits,
    vaccines,
    insurance,
    checklist,
    templateLabel: TEMPLATE_LABEL
  };
}
async function saveDrive(db, actor, input) {
  await ensureHealthcare(db);
  await db.run("UPDATE health_settings SET drive_folder_url = ?, drive_folder_label = ?, updated_at = ? WHERE id = ?", [
    cleanText2(input.driveFolderUrl, 300),
    cleanText2(input.driveFolderLabel, 80) || "Family Healthcare folder",
    nowIso(),
    "current"
  ]);
  await audit2(db, actor, "configure", "health_settings", "current", `${actorLabel(actor)} updated the Family Healthcare Drive folder`);
  return readHealthcare(db);
}
async function patchProfile(db, actor, id, input) {
  const current = await db.queryOne("SELECT * FROM health_profiles WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  const profile = profileFromRow(current);
  await db.run(
    `UPDATE health_profiles SET display_name = ?, age_label = ?, pcp = ?, clinic = ?, contact = ?, insurance_id = ?, insurance_notes = ?, allergies = ?, notes = ?, drive_doc_url = ?, template = ?, updated_at = ? WHERE id = ?`,
    [
      cleanText2(input.displayName, 40) || profile.displayName,
      cleanText2(input.ageLabel, 20) || profile.ageLabel,
      input.pcp != null ? cleanText2(input.pcp, 80) : profile.pcp,
      input.clinic != null ? cleanText2(input.clinic, 80) : profile.clinic,
      input.contact != null ? cleanText2(input.contact, 80) : profile.contact,
      input.insuranceId != null ? cleanText2(input.insuranceId, 40) : profile.insuranceId,
      input.insuranceNotes != null ? cleanText2(input.insuranceNotes, 160) : profile.insuranceNotes,
      input.allergies != null ? cleanText2(input.allergies, 160) : profile.allergies,
      input.notes != null ? cleanText2(input.notes, 240) : profile.notes,
      input.driveDocUrl != null ? cleanText2(input.driveDocUrl, 300) : profile.driveDocUrl,
      input.template === false ? 0 : profile.template ? 1 : 0,
      nowIso(),
      id
    ]
  );
  const updated = profileFromRow(await db.queryOne("SELECT * FROM health_profiles WHERE id = ?", [id]));
  await audit2(db, actor, "update", "health_profile", id, `${actorLabel(actor)} updated a health profile`, { id });
  return updated;
}
async function logVisit(db, actor, id, input) {
  const current = await db.queryOne("SELECT * FROM health_visits WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  const today = todayInPt();
  const lastVisit = dateOf(input.lastVisit) ?? today;
  const nextDue = dateOf(input.nextDueDate) ?? addDays2(lastVisit, 365);
  await db.run("UPDATE health_visits SET last_visit = ?, next_due_date = ?, notes = ?, template = 0, updated_at = ? WHERE id = ?", [
    lastVisit,
    nextDue,
    cleanText2(input.notes, 240) || String(current.notes ?? ""),
    nowIso(),
    id
  ]);
  await audit2(db, actor, "complete", "health_visit", id, `${actorLabel(actor)} logged a preventative visit`);
  const state = await readHealthcare(db);
  return state.visits.find((visit) => visit.id === id);
}
async function createVaccine(db, actor, input) {
  const personId = cleanText2(input.personId, 40);
  const vaccine = cleanText2(input.vaccine, 80);
  if (!personId || !vaccine) return { error: "person_and_vaccine_required" };
  const id = uuid();
  await db.run(
    `INSERT INTO health_vaccines (id, person_id, vaccine, dose, completed_date, planned_target_date, spacing_window, clinic, notes, status, template, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    [
      id,
      personId,
      vaccine,
      cleanText2(input.dose, 40),
      dateOf(input.completedDate),
      dateOf(input.plannedTargetDate),
      cleanText2(input.spacingWindow, 80),
      cleanText2(input.clinic, 80),
      cleanText2(input.notes, 240),
      vaccineStatusOf(input.status),
      nowIso()
    ]
  );
  await audit2(db, actor, "create", "health_vaccine", id, `${actorLabel(actor)} added a custom vaccine plan item`);
  return (await readHealthcare(db)).vaccines.find((item) => item.id === id);
}
async function patchVaccine(db, actor, id, input) {
  const current = await db.queryOne("SELECT * FROM health_vaccines WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  await db.run(
    `UPDATE health_vaccines SET vaccine = ?, dose = ?, completed_date = ?, planned_target_date = ?, spacing_window = ?, clinic = ?, notes = ?, status = ?, template = 0, updated_at = ? WHERE id = ?`,
    [
      cleanText2(input.vaccine, 80) || String(current.vaccine),
      input.dose != null ? cleanText2(input.dose, 40) : String(current.dose ?? ""),
      input.completedDate !== void 0 ? dateOf(input.completedDate) : current.completed_date == null ? null : String(current.completed_date),
      input.plannedTargetDate !== void 0 ? dateOf(input.plannedTargetDate) : current.planned_target_date == null ? null : String(current.planned_target_date),
      input.spacingWindow != null ? cleanText2(input.spacingWindow, 80) : String(current.spacing_window ?? ""),
      input.clinic != null ? cleanText2(input.clinic, 80) : String(current.clinic ?? ""),
      input.notes != null ? cleanText2(input.notes, 240) : String(current.notes ?? ""),
      input.status != null ? vaccineStatusOf(input.status) : vaccineStatusOf(current.status),
      nowIso(),
      id
    ]
  );
  await audit2(db, actor, "update", "health_vaccine", id, `${actorLabel(actor)} updated a custom vaccine plan item`);
  return (await readHealthcare(db)).vaccines.find((item) => item.id === id);
}
async function patchInsurance(db, actor, id, input) {
  const current = await db.queryOne("SELECT * FROM health_insurance_rows WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  await db.run("UPDATE health_insurance_rows SET regence = ?, kaiser = ?, notes = ?, template = 0 WHERE id = ?", [
    input.regence != null ? cleanText2(input.regence, 200) : String(current.regence ?? ""),
    input.kaiser != null ? cleanText2(input.kaiser, 200) : String(current.kaiser ?? ""),
    input.notes != null ? cleanText2(input.notes, 200) : String(current.notes ?? ""),
    id
  ]);
  await audit2(db, actor, "update", "health_insurance", id, `${actorLabel(actor)} updated an insurance comparison row`);
  return (await readHealthcare(db)).insurance.find((item) => item.id === id);
}
async function toggleChecklist(db, actor, id) {
  const current = await db.queryOne("SELECT * FROM health_checklist WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  const done = !(Number(current.done) === 1 || current.done === true);
  await db.run("UPDATE health_checklist SET done = ?, template = 0 WHERE id = ?", [done ? 1 : 0, id]);
  await audit2(db, actor, "update", "health_checklist", id, `${actorLabel(actor)} updated the insurance transition checklist`);
  return { id, done };
}
function pathOf2(req) {
  return ((req.url || "/").split("?")[0] || "/").replace(/\/+$/, "") || "/";
}
async function handleHealthcare(req, res, db) {
  await ensureHealthcare(db);
  const url = pathOf2(req).replace(/^\/api\/v1/, "/api");
  const method = req.method || "GET";
  const raw = method === "GET" ? "" : await readModuleBody(req);
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS2);
  if (!actor) return;
  if (url === "/api/healthcare" && method === "GET") {
    json(res, 200, await readHealthcare(db));
    return;
  }
  if ((url === "/api/healthcare/drive" || url === "/api/healthcare/folder") && (method === "PUT" || method === "PATCH" || method === "POST")) {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    json(res, 200, await saveDrive(db, actor, body));
    return;
  }
  const profileMatch = url.match(/^\/api\/healthcare\/profiles\/([^/]+)$/);
  if (profileMatch && (method === "PATCH" || method === "PUT")) {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const updated = await patchProfile(db, actor, profileMatch[1], body);
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  if (url === "/api/healthcare/visits" && method === "GET") {
    json(res, 200, (await readHealthcare(db)).visits);
    return;
  }
  const visitMatch = url.match(/^\/api\/healthcare\/visits\/([^/]+)\/log$/);
  if (visitMatch && method === "POST") {
    const body = parseJsonBody(raw) ?? {};
    const updated = await logVisit(db, actor, visitMatch[1], body);
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  if (url === "/api/healthcare/vaccines" && method === "GET") {
    json(res, 200, (await readHealthcare(db)).vaccines);
    return;
  }
  if (url === "/api/healthcare/vaccines" && method === "POST") {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const created = await createVaccine(db, actor, body);
    if ("error" in created) return json(res, 400, created);
    json(res, 201, created);
    return;
  }
  const vaccineMatch = url.match(/^\/api\/healthcare\/vaccines\/([^/]+)$/);
  if (vaccineMatch && (method === "PATCH" || method === "PUT")) {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const updated = await patchVaccine(db, actor, vaccineMatch[1], body);
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  if (url === "/api/healthcare/insurance" && method === "GET") {
    const state = await readHealthcare(db);
    json(res, 200, { insurance: state.insurance, checklist: state.checklist });
    return;
  }
  const insuranceMatch = url.match(/^\/api\/healthcare\/insurance\/([^/]+)$/);
  if (insuranceMatch && (method === "PATCH" || method === "PUT")) {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const updated = await patchInsurance(db, actor, insuranceMatch[1], body);
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  const checkMatch = url.match(/^\/api\/healthcare\/checklist\/([^/]+)$/);
  if (checkMatch && method === "POST") {
    const updated = await toggleChecklist(db, actor, checkMatch[1]);
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  json(res, 404, { error: "not_found" });
}
var BOT_WRITERS2, TEMPLATE_LABEL;
var init_healthcare2 = __esm({
  "backend/src/healthcare.ts"() {
    init_healthcare();
    init_audit();
    init_auth();
    init_module_auth();
    init_util();
    BOT_WRITERS2 = /* @__PURE__ */ new Set(["healthcare", "chief-bot", "summer-boss-bot"]);
    TEMPLATE_LABEL = "Template / Awaiting records";
  }
});

// shared/maintenance.ts
function addDays3(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
function nextDueDate(lastCompletedDate, intervalDays, today) {
  if (!lastCompletedDate) return today;
  return addDays3(lastCompletedDate, Math.max(1, intervalDays));
}
function leadStartDate(nextDue, leadWindowDays) {
  return addDays3(nextDue, -Math.max(0, leadWindowDays));
}
function shouldSurfaceMaintenance(input) {
  if (input.status !== "active") return false;
  if (input.snoozedUntil && input.snoozedUntil > input.today) return false;
  return input.today >= leadStartDate(input.nextDueDate, input.leadWindowDays);
}
function buildMaintenanceIcs(items) {
  const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const events = items.map((item) => {
    const day = item.nextDueDate.replace(/-/g, "");
    const summary = `${item.assetName}: ${item.task}`.replace(/\n/g, " ");
    const description = `${item.notes || "Family maintenance"} \xB7 assigned ${item.assignedTo}`.replace(/\n/g, " ");
    return [
      "BEGIN:VEVENT",
      `UID:${item.id}@opsal-family`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${day}`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${description}`,
      "END:VEVENT"
    ].join("\r\n");
  }).join("\r\n");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Opsal Family//Maintenance//EN", "CALSCALE:GREGORIAN", events, "END:VCALENDAR", ""].join("\r\n");
}
var init_maintenance = __esm({
  "shared/maintenance.ts"() {
  }
});

// shared/todo-triage.ts
function durationOf(value, fallback = 15) {
  const next = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return TODO_DURATIONS.includes(next) ? next : fallback;
}
function helperBotOf(value) {
  return HELPER_BOTS.some((bot) => bot.id === value) ? value : null;
}
function kidOf(value) {
  return KIDS.some((kid) => kid.id === value) ? value : null;
}
function scopeOf(value) {
  return value === "couple-days" || value === "multi-day" ? value : "one-shot";
}
function httpUrlOf(value) {
  if (typeof value !== "string") return null;
  const trimmed2 = value.trim();
  if (!/^https?:\/\//i.test(trimmed2)) return null;
  return trimmed2.slice(0, 500);
}
var TODO_DURATIONS, HELPER_BOTS, KIDS;
var init_todo_triage = __esm({
  "shared/todo-triage.ts"() {
    init_maintenance();
    TODO_DURATIONS = [5, 15, 30, 60, 120];
    HELPER_BOTS = [
      { id: "chief-bot", label: "Chief Bot" },
      { id: "summer-boss-bot", label: "Boss Bot" },
      { id: "meal-bot", label: "Meal Bot" },
      { id: "ramit", label: "Ramit Bot" },
      { id: "homeschool", label: "Homeschool Bot" }
    ];
    KIDS = [
      { id: "annon", label: "Annon" },
      { id: "cameron", label: "Cameron" },
      { id: "luke", label: "Luke" },
      { id: "abigail", label: "Abigail" }
    ];
  }
});

// backend/src/maintenance.ts
function cleanText3(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function ownerOf(value, fallback = "shared") {
  return value === "bruce" || value === "summer" || value === "shared" ? value : fallback;
}
function ownerDb(owner) {
  return owner === "shared" ? null : owner;
}
function priorityOf(value) {
  if (value === "medium") return "normal";
  return value === "high" || value === "low" || value === "normal" ? value : "normal";
}
function categoryOf(value) {
  return value === "vehicles" || value === "appliances" || value === "home_hvac" || value === "custom" ? value : "custom";
}
function daysOf(value, fallback) {
  const next = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(next) && next > 0 ? Math.round(next) : fallback;
}
function dateOf2(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}
function tagsParam(db, tags) {
  return db.dialect === "sqlite" ? jsonParam(db, tags) : `{${tags.join(",")}}`;
}
function todoFromRow(row) {
  const data = parseJson(row.data, {});
  const tags = asArray(row.tags);
  return {
    id: String(row.id),
    title: String(row.title),
    status: String(row.status),
    tags,
    ownerId: ownerOf(row.owner_id, "shared"),
    assignee: data.assignee === "bot" ? "bot" : kidOf(data.assignee) ?? ownerOf(row.owner_id, "shared"),
    scope: scopeOf(data.scope),
    botLane: data.botLane === "approved" ? "approved" : data.assignee === "bot" ? "pending" : "none",
    priority: priorityOf(data.priority),
    dueDate: dateOf2(data.dueDate),
    snoozedUntil: dateOf2(data.snoozedUntil),
    maintenanceId: typeof data.maintenanceId === "string" ? data.maintenanceId : null,
    maintenanceBadge: tags.includes("maintenance") || typeof data.maintenanceId === "string",
    notes: typeof data.notes === "string" ? data.notes : "",
    timeframe: typeof data.timeframe === "string" ? data.timeframe : "other",
    module: typeof data.module === "string" ? data.module : null,
    moduleId: typeof data.moduleId === "string" ? data.moduleId : null,
    durationMinutes: durationOf(data.durationMinutes),
    helperBot: helperBotOf(data.helperBot),
    dailyTop: data.dailyTop === true,
    link: httpUrlOf(data.link),
    imageUrl: httpUrlOf(data.imageUrl),
    sortOrder: typeof data.sortOrder === "number" ? data.sortOrder : 1e5,
    scheduledDate: dateOf2(data.scheduledDate),
    completedAt: typeof data.completedAt === "string" ? data.completedAt : String(row.status) === "done" ? String(row.updated_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}
function maintenanceFromRow(row) {
  return {
    id: String(row.id),
    assetName: String(row.asset_name),
    task: String(row.task),
    category: categoryOf(row.category),
    intervalDays: Number(row.interval_days),
    lastCompletedDate: row.last_completed_date == null ? null : String(row.last_completed_date),
    nextDueDate: String(row.next_due_date),
    leadWindowDays: Number(row.lead_window_days),
    assignedTo: ownerOf(row.assigned_to),
    notes: String(row.notes ?? ""),
    status: String(row.status),
    template: String(row.status) === "template",
    calendarSyncStatus: String(row.calendar_sync_status ?? "not_started"),
    snoozedUntil: row.snoozed_until == null ? null : String(row.snoozed_until),
    todoId: row.todo_id == null ? null : String(row.todo_id),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}
async function audit3(db, actor, action, entityType, entityId, summary, after) {
  await writeAudit(db, {
    actor: actor.kind === "person" ? personActor(actor.personId) : actor,
    action,
    entityType,
    entityId,
    moduleSlot: "todos",
    via: actor.kind === "bot" ? "bot" : "web",
    after,
    summary
  });
}
async function ensureMaintenance(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS maintenance_items (
      id TEXT PRIMARY KEY,
      asset_name TEXT NOT NULL,
      task TEXT NOT NULL,
      category TEXT NOT NULL,
      interval_days INTEGER NOT NULL,
      last_completed_date TEXT,
      next_due_date TEXT NOT NULL,
      lead_window_days INTEGER NOT NULL,
      assigned_to TEXT NOT NULL,
      notes TEXT,
      status TEXT NOT NULL,
      calendar_sync_status TEXT NOT NULL,
      snoozed_until TEXT,
      todo_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS maintenance_history (
      id TEXT PRIMARY KEY,
      maintenance_id TEXT NOT NULL,
      completed_on TEXT NOT NULL,
      completed_by TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL
    );
  `);
  const count = await db.queryOne("SELECT COUNT(*) as n FROM maintenance_items");
  if (!count || Number(count.n) === 0) {
    const today = todayInPt();
    const at = nowIso();
    for (const template of STARTER_TEMPLATES) {
      const lastCompleted = template.activate ? addDays3(today, template.lastCompletedOffset ?? -template.intervalDays) : null;
      const status = template.activate ? "active" : "template";
      await db.run(
        `INSERT INTO maintenance_items (id, asset_name, task, category, interval_days, last_completed_date, next_due_date, lead_window_days, assigned_to, notes, status, calendar_sync_status, snoozed_until, todo_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_started', NULL, NULL, ?, ?)`,
        [
          uuid(),
          template.assetName,
          template.task,
          template.category,
          template.intervalDays,
          lastCompleted,
          nextDueDate(lastCompleted, template.intervalDays, today),
          template.leadWindowDays,
          template.assignedTo,
          template.notes,
          status,
          at,
          at
        ]
      );
    }
  }
  await surfaceDueMaintenance(db);
}
async function upsertSurfacedTodo(db, item, today) {
  const title = `${item.assetName}: ${item.task}`;
  const data = {
    priority: item.nextDueDate <= today ? "high" : "normal",
    dueDate: item.nextDueDate,
    maintenanceId: item.id,
    notes: item.notes,
    source: "maintenance"
  };
  if (item.todoId) {
    const existing = await db.queryOne("SELECT * FROM module_items WHERE id = ? AND deleted_at IS NULL", [item.todoId]);
    if (existing) {
      const previous = parseJson(existing.data, {});
      await db.run(
        "UPDATE module_items SET title = ?, status = ?, tags = ?, data = ?, owner_id = ?, updated_at = ? WHERE id = ?",
        [
          String(existing.title || title),
          "open",
          tagsParam(db, Array.from(/* @__PURE__ */ new Set([...asArray(existing.tags), "maintenance", "home"]))),
          jsonParam(db, { ...previous, ...data, notes: previous.notes || data.notes }),
          existing.owner_id == null ? ownerDb(item.assignedTo) : String(existing.owner_id),
          nowIso(),
          item.todoId
        ]
      );
      return item.todoId;
    }
  }
  const id = uuid();
  const at = nowIso();
  await db.run(
    `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, updated_by_kind, updated_by_person, created_at, updated_at)
     VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, ?, 1, 'system', NULL, 'system', NULL, ?, ?)`,
    [id, title, tagsParam(db, ["maintenance", "home"]), jsonParam(db, data), ownerDb(item.assignedTo), at, at]
  );
  await db.run("UPDATE maintenance_items SET todo_id = ?, updated_at = ? WHERE id = ?", [id, at, item.id]);
  return id;
}
async function surfaceDueMaintenance(db) {
  const today = todayInPt();
  const rows = (await db.query("SELECT * FROM maintenance_items")).map(maintenanceFromRow);
  for (const item of rows) {
    const due = shouldSurfaceMaintenance({
      status: item.status,
      nextDueDate: item.nextDueDate,
      leadWindowDays: item.leadWindowDays,
      snoozedUntil: item.snoozedUntil,
      today
    });
    if (due) {
      await upsertSurfacedTodo(db, item, today);
    } else if (item.todoId) {
      const linked = await db.queryOne("SELECT data FROM module_items WHERE id = ?", [item.todoId]);
      const data = parseJson(linked?.data, {});
      if (data.seed) continue;
      const doneAt = nowIso();
      await db.run("UPDATE module_items SET status = 'done', data = ?, updated_at = ? WHERE id = ? AND status != 'done'", [
        jsonParam(db, { ...data, completedAt: typeof data.completedAt === "string" ? data.completedAt : doneAt }),
        doneAt,
        item.todoId
      ]);
    }
  }
}
async function readTodosMaintenance(db) {
  await ensureMaintenance(db);
  const today = todayInPt();
  const todos = (await db.query("SELECT * FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL")).map(todoFromRow);
  const visible = todos.sort((a, b) => {
    if (a.status !== b.status) return a.status === "done" ? 1 : -1;
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.createdAt.localeCompare(b.createdAt);
  });
  const maintenance = (await db.query("SELECT * FROM maintenance_items WHERE status != 'template' ORDER BY next_due_date ASC")).map(maintenanceFromRow);
  const templates = (await db.query("SELECT * FROM maintenance_items WHERE status = 'template' ORDER BY category ASC, task ASC")).map(maintenanceFromRow);
  const history = (await db.query("SELECT * FROM maintenance_history ORDER BY completed_on DESC, created_at DESC")).map((row) => ({
    id: String(row.id),
    maintenanceId: String(row.maintenance_id),
    completedOn: String(row.completed_on),
    completedBy: String(row.completed_by),
    notes: String(row.notes ?? "")
  }));
  return {
    today,
    todos: visible,
    maintenance,
    templates,
    history,
    calendar: maintenance.filter((item) => item.status === "active").map((item) => ({
      id: item.id,
      title: `${item.assetName}: ${item.task}`,
      date: item.nextDueDate,
      calendarSyncStatus: item.calendarSyncStatus
    }))
  };
}
async function createTodo(db, actor, input) {
  const title = cleanText3(input.title, 120);
  if (!title) return { error: "title_required" };
  const id = uuid();
  const at = nowIso();
  const tags = Array.isArray(input.tags) ? input.tags.map(String) : [];
  const dueDate = dateOf2(input.dueDate);
  const kid = kidOf(input.assignee);
  const assigneeBot = input.assignee === "bot" || input.ownerId === "bot";
  const data = {
    priority: input.priority != null ? priorityOf(input.priority) : "normal",
    dueDate,
    notes: cleanText3(input.notes, 500),
    assignee: assigneeBot ? "bot" : kid ?? void 0,
    botLane: assigneeBot ? "pending" : void 0,
    durationMinutes: input.durationMinutes != null ? durationOf(input.durationMinutes) : 15,
    helperBot: helperBotOf(input.helperBot),
    scope: scopeOf(input.scope),
    dailyTop: false,
    link: httpUrlOf(input.link),
    imageUrl: httpUrlOf(input.imageUrl),
    timeframe: typeof input.timeframe === "string" ? input.timeframe : "soon",
    module: typeof input.module === "string" ? input.module : null,
    sortOrder: typeof input.sortOrder === "number" ? input.sortOrder : 0,
    scheduledDate: dateOf2(input.scheduledDate),
    completedAt: null
  };
  await db.run(
    `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, created_by_bot, updated_by_kind, updated_by_person, updated_by_bot, created_at, updated_at)
     VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      title,
      tagsParam(db, tags),
      jsonParam(db, data),
      ownerDb(
        assigneeBot || kid ? "shared" : ownerOf(input.ownerId ?? (input.assignee === "bruce" || input.assignee === "summer" || input.assignee === "shared" ? input.assignee : "shared"), "shared")
      ),
      actor.kind === "bot" ? "bot" : "person",
      actor.kind === "person" ? actor.personId : null,
      actor.kind === "bot" ? actor.botId : null,
      actor.kind === "bot" ? "bot" : "person",
      actor.kind === "person" ? actor.personId : null,
      actor.kind === "bot" ? actor.botId : null,
      at,
      at
    ]
  );
  const todo = todoFromRow(await db.queryOne("SELECT * FROM module_items WHERE id = ?", [id]));
  await ingestEvent(db, {
    type: tags.length ? "todo.tagged" : "todo.created",
    payload: { todoId: id, title, itemName: title },
    moduleSlot: "todos",
    tags,
    source: actor.kind === "person" ? { kind: "app", personId: actor.personId, surface: "web" } : { kind: "bot", botId: actor.botId },
    actor: actor.kind === "person" ? personActor(actor.personId) : actor
  });
  await audit3(db, actor, "create", "family_todo", id, `${actorLabel(actor)} added ${title}`, todo);
  return todo;
}
async function patchTodo(db, actor, id, input) {
  const current = await db.queryOne("SELECT * FROM module_items WHERE id = ? AND deleted_at IS NULL", [id]);
  if (!current) return { error: "not_found", status: 404 };
  const todo = todoFromRow(current);
  const data = parseJson(current.data, {});
  if (input.dailyTop === true && !todo.dailyTop) {
    const pinned = (await db.query("SELECT data FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL AND status != 'done'")).filter((row) => parseJson(row.data, {}).dailyTop === true);
    if (pinned.length >= 3) return { error: "daily_top_full", status: 409 };
  }
  const next = {
    ...data,
    priority: input.priority != null ? priorityOf(input.priority) : todo.priority,
    dueDate: input.dueDate !== void 0 ? dateOf2(input.dueDate) : todo.dueDate,
    notes: input.notes != null ? cleanText3(input.notes, 500) : todo.notes,
    durationMinutes: input.durationMinutes != null ? durationOf(input.durationMinutes) : todo.durationMinutes,
    helperBot: input.helperBot !== void 0 ? helperBotOf(input.helperBot) : todo.helperBot,
    dailyTop: input.dailyTop === true ? true : input.dailyTop === false ? false : todo.dailyTop,
    link: input.link !== void 0 ? httpUrlOf(input.link) : todo.link,
    imageUrl: input.imageUrl !== void 0 ? httpUrlOf(input.imageUrl) : todo.imageUrl,
    timeframe: typeof input.timeframe === "string" ? input.timeframe : todo.timeframe,
    module: input.module !== void 0 ? typeof input.module === "string" ? input.module : null : todo.module,
    scope: input.scope != null ? scopeOf(input.scope) : todo.scope,
    sortOrder: typeof input.sortOrder === "number" ? input.sortOrder : todo.sortOrder,
    scheduledDate: input.scheduledDate === null ? null : input.scheduledDate !== void 0 ? dateOf2(input.scheduledDate) : todo.scheduledDate,
    completedAt: (typeof input.status === "string" ? input.status : todo.status) === "done" ? typeof data.completedAt === "string" ? data.completedAt : nowIso() : null,
    snoozedUntil: input.snoozedUntil === null ? null : input.snoozedUntil !== void 0 ? dateOf2(input.snoozedUntil) : todo.snoozedUntil,
    assignee: input.assignee === "bot" || input.ownerId === "bot" ? "bot" : kidOf(input.assignee) ? kidOf(input.assignee) : input.assignee === "bruce" || input.assignee === "summer" || input.assignee === "shared" || input.ownerId === "bruce" || input.ownerId === "summer" || input.ownerId === "shared" ? void 0 : data.assignee,
    botLane: input.botLane === "approved" || input.botLane === "pending" || input.botLane === "none" ? input.botLane : input.assignee === "bot" || input.ownerId === "bot" ? "pending" : input.assignee != null || input.ownerId != null ? "none" : data.botLane
  };
  const status = typeof input.status === "string" ? input.status : todo.status;
  await db.run(
    "UPDATE module_items SET title = ?, status = ?, tags = ?, data = ?, owner_id = ?, version = version + 1, updated_at = ? WHERE id = ?",
    [
      cleanText3(input.title, 120) || todo.title,
      status,
      tagsParam(db, Array.isArray(input.tags) ? input.tags.map(String) : todo.tags),
      jsonParam(db, next),
      ownerDb(input.ownerId === "bot" || input.assignee === "bot" || kidOf(input.assignee) ? "shared" : ownerOf(input.ownerId ?? input.assignee, todo.ownerId)),
      nowIso(),
      id
    ]
  );
  if (status === "done" && todo.status !== "done" && todo.maintenanceId) {
    await completeMaintenance(db, actor, todo.maintenanceId, { fromTodo: true });
  }
  if (todo.maintenanceId && input.snoozedUntil !== void 0) {
    await db.run("UPDATE maintenance_items SET snoozed_until = ?, updated_at = ? WHERE id = ?", [next.snoozedUntil, nowIso(), todo.maintenanceId]);
    await surfaceDueMaintenance(db);
  }
  const updated = todoFromRow(await db.queryOne("SELECT * FROM module_items WHERE id = ?", [id]));
  await audit3(db, actor, status === "done" ? "complete" : "update", "family_todo", id, `${actorLabel(actor)} updated ${updated.title}`, updated);
  return updated;
}
async function snoozeTodo(db, actor, id, until) {
  const snoozedUntil = dateOf2(until) ?? addDays3(todayInPt(), 1);
  const patched = await patchTodo(db, actor, id, { snoozedUntil });
  if ("error" in patched) return patched;
  if (patched.maintenanceId) {
    await db.run("UPDATE maintenance_items SET snoozed_until = ?, updated_at = ? WHERE id = ?", [snoozedUntil, nowIso(), patched.maintenanceId]);
  }
  return patched;
}
async function createMaintenance(db, actor, input) {
  await ensureMaintenance(db);
  const assetName = cleanText3(input.assetName, 80);
  const task = cleanText3(input.task, 80);
  if (!assetName || !task) return { error: "asset_and_task_required" };
  const today = todayInPt();
  const intervalDays = daysOf(input.intervalDays, 90);
  const lastCompletedDate = dateOf2(input.lastCompletedDate);
  const id = uuid();
  const at = nowIso();
  await db.run(
    `INSERT INTO maintenance_items (id, asset_name, task, category, interval_days, last_completed_date, next_due_date, lead_window_days, assigned_to, notes, status, calendar_sync_status, snoozed_until, todo_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'queued_for_calendar', NULL, NULL, ?, ?)`,
    [
      id,
      assetName,
      task,
      categoryOf(input.category),
      intervalDays,
      lastCompletedDate,
      dateOf2(input.nextDueDate) ?? nextDueDate(lastCompletedDate, intervalDays, today),
      daysOf(input.leadWindowDays, 14),
      ownerOf(input.assignedTo),
      cleanText3(input.notes, 240),
      at,
      at
    ]
  );
  await surfaceDueMaintenance(db);
  const item = maintenanceFromRow(await db.queryOne("SELECT * FROM maintenance_items WHERE id = ?", [id]));
  await ingestEvent(db, {
    type: "maintenance.calendar_sync",
    payload: { maintenanceId: id, title: `${item.assetName}: ${item.task}`, date: item.nextDueDate, calendar: "shared_family" },
    moduleSlot: "todos",
    tags: ["maintenance"],
    source: actor.kind === "person" ? { kind: "app", personId: actor.personId, surface: "web" } : { kind: "bot", botId: actor.botId },
    actor: actor.kind === "person" ? personActor(actor.personId) : actor
  });
  await audit3(db, actor, "create", "maintenance_item", id, `${actorLabel(actor)} added maintenance ${item.task}`, item);
  return item;
}
async function patchMaintenance(db, actor, id, input) {
  const current = await db.queryOne("SELECT * FROM maintenance_items WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  const item = maintenanceFromRow(current);
  const intervalDays = input.intervalDays != null ? daysOf(input.intervalDays, item.intervalDays) : item.intervalDays;
  const lastCompletedDate = input.lastCompletedDate !== void 0 ? dateOf2(input.lastCompletedDate) : item.lastCompletedDate;
  await db.run(
    `UPDATE maintenance_items SET asset_name = ?, task = ?, category = ?, interval_days = ?, last_completed_date = ?, next_due_date = ?, lead_window_days = ?, assigned_to = ?, notes = ?, status = ?, updated_at = ? WHERE id = ?`,
    [
      cleanText3(input.assetName, 80) || item.assetName,
      cleanText3(input.task, 80) || item.task,
      input.category != null ? categoryOf(input.category) : item.category,
      intervalDays,
      lastCompletedDate,
      dateOf2(input.nextDueDate) ?? nextDueDate(lastCompletedDate, intervalDays, todayInPt()),
      input.leadWindowDays != null ? daysOf(input.leadWindowDays, item.leadWindowDays) : item.leadWindowDays,
      ownerOf(input.assignedTo, item.assignedTo),
      input.notes != null ? cleanText3(input.notes, 240) : item.notes,
      input.status === "active" || input.status === "paused" || input.status === "template" ? input.status : item.status,
      nowIso(),
      id
    ]
  );
  await surfaceDueMaintenance(db);
  const updated = maintenanceFromRow(await db.queryOne("SELECT * FROM maintenance_items WHERE id = ?", [id]));
  await audit3(db, actor, "update", "maintenance_item", id, `${actorLabel(actor)} updated maintenance ${updated.task}`, updated);
  return updated;
}
async function activateTemplate(db, actor, id, input = {}) {
  const current = await db.queryOne("SELECT * FROM maintenance_items WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  return patchMaintenance(db, actor, id, { ...input, status: "active", lastCompletedDate: input.lastCompletedDate ?? todayInPt() });
}
async function completeMaintenance(db, actor, id, options = {}) {
  const current = await db.queryOne("SELECT * FROM maintenance_items WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  const item = maintenanceFromRow(current);
  const today = todayInPt();
  const nextDue = addDays3(today, item.intervalDays);
  await db.run(
    "UPDATE maintenance_items SET last_completed_date = ?, next_due_date = ?, snoozed_until = NULL, calendar_sync_status = ?, updated_at = ? WHERE id = ?",
    [today, nextDue, "queued_for_calendar", nowIso(), id]
  );
  await db.run("INSERT INTO maintenance_history (id, maintenance_id, completed_on, completed_by, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)", [
    uuid(),
    id,
    today,
    actorLabel(actor),
    item.notes,
    nowIso()
  ]);
  if (item.todoId && !options.fromTodo) {
    await db.run("UPDATE module_items SET status = 'done', updated_at = ? WHERE id = ?", [nowIso(), item.todoId]);
  }
  await surfaceDueMaintenance(db);
  const updated = maintenanceFromRow(await db.queryOne("SELECT * FROM maintenance_items WHERE id = ?", [id]));
  await ingestEvent(db, {
    type: "maintenance.completed",
    payload: { maintenanceId: id, nextDueDate: updated.nextDueDate, calendar: "shared_family" },
    moduleSlot: "todos",
    tags: ["maintenance"],
    source: actor.kind === "person" ? { kind: "app", personId: actor.personId, surface: "web" } : { kind: "bot", botId: actor.botId },
    actor: actor.kind === "person" ? personActor(actor.personId) : actor
  });
  await audit3(db, actor, "complete", "maintenance_item", id, `${actorLabel(actor)} completed ${updated.task}`, updated);
  return updated;
}
async function markCalendar(db, actor, id, status) {
  const current = await db.queryOne("SELECT * FROM maintenance_items WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  await db.run("UPDATE maintenance_items SET calendar_sync_status = ?, updated_at = ? WHERE id = ?", [status, nowIso(), id]);
  const item = maintenanceFromRow(await db.queryOne("SELECT * FROM maintenance_items WHERE id = ?", [id]));
  await ingestEvent(db, {
    type: "maintenance.calendar_sync",
    payload: { maintenanceId: id, title: `${item.assetName}: ${item.task}`, date: item.nextDueDate, status, calendar: "shared_family" },
    moduleSlot: "todos",
    tags: ["maintenance", "calendar"],
    source: actor.kind === "person" ? { kind: "app", personId: actor.personId, surface: "web" } : { kind: "bot", botId: actor.botId },
    actor: actor.kind === "person" ? personActor(actor.personId) : actor
  });
  await audit3(db, actor, "update", "maintenance_item", id, `${actorLabel(actor)} updated calendar sync for ${item.task}`, item);
  return item;
}
function pathOf3(req) {
  return ((req.url || "/").split("?")[0] || "/").replace(/\/+$/, "") || "/";
}
async function handleTodosMaintenance(req, res, db) {
  await ensureMaintenance(db);
  const url = pathOf3(req).replace(/^\/api\/v1/, "/api");
  const method = req.method || "GET";
  const raw = method === "GET" ? "" : await readModuleBody(req);
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS3);
  if (!actor) return;
  if ((url === "/api/todos" || url === "/api/maintenance") && method === "GET") {
    json(res, 200, await readTodosMaintenance(db));
    return;
  }
  if (url === "/api/todos" && method === "POST") {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const created = await createTodo(db, actor, body);
    if ("error" in created) return json(res, 400, created);
    json(res, 201, created);
    return;
  }
  const todoMatch = url.match(/^\/api\/todos\/([^/]+)$/);
  if (todoMatch && (method === "PATCH" || method === "PUT")) {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const updated = await patchTodo(db, actor, todoMatch[1], body);
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  if (url === "/api/todos/reorder" && method === "POST") {
    const body = parseJsonBody(raw) ?? {};
    const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
    for (const [index, id] of ids.entries()) {
      const updated = await patchTodo(db, actor, id, { sortOrder: index + 1 });
      if ("error" in updated) return json(res, updated.status, { error: updated.error });
    }
    json(res, 200, await readTodosMaintenance(db));
    return;
  }
  const deleteTodo = url.match(/^\/api\/todos\/([^/]+)$/);
  if (deleteTodo && method === "DELETE") {
    const current = await db.queryOne("SELECT id FROM module_items WHERE id = ? AND deleted_at IS NULL", [deleteTodo[1]]);
    if (!current) return json(res, 404, { error: "not_found" });
    await db.run("UPDATE module_items SET deleted_at = ?, updated_at = ? WHERE id = ?", [nowIso(), nowIso(), deleteTodo[1]]);
    json(res, 200, { ok: true });
    return;
  }
  const completeTodo = url.match(/^\/api\/todos\/([^/]+)\/complete$/);
  if (completeTodo && method === "POST") {
    const updated = await patchTodo(db, actor, completeTodo[1], { status: "done" });
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  const snoozeMatch = url.match(/^\/api\/todos\/([^/]+)\/snooze$/);
  if (snoozeMatch && method === "POST") {
    const body = parseJsonBody(raw) ?? {};
    const updated = await snoozeTodo(db, actor, snoozeMatch[1], typeof body.until === "string" ? body.until : void 0);
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  if (url === "/api/maintenance/items" && method === "POST") {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const created = await createMaintenance(db, actor, body);
    if ("error" in created) return json(res, 400, created);
    json(res, 201, created);
    return;
  }
  const maintenanceMatch = url.match(/^\/api\/maintenance\/items\/([^/]+)$/);
  if (maintenanceMatch && (method === "PATCH" || method === "PUT")) {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const updated = await patchMaintenance(db, actor, maintenanceMatch[1], body);
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  const completeMaint = url.match(/^\/api\/maintenance\/items\/([^/]+)\/complete$/);
  if (completeMaint && method === "POST") {
    const updated = await completeMaintenance(db, actor, completeMaint[1]);
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  const activateMatch = url.match(/^\/api\/maintenance\/templates\/([^/]+)\/activate$/);
  if (activateMatch && method === "POST") {
    const body = parseJsonBody(raw) ?? {};
    const updated = await activateTemplate(db, actor, activateMatch[1], body);
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  const calendarMatch = url.match(/^\/api\/maintenance\/items\/([^/]+)\/calendar$/);
  if (calendarMatch && method === "POST") {
    const body = parseJsonBody(raw) ?? {};
    const status = body.status === "synced" || body.status === "failed" || body.status === "queued_for_calendar" ? body.status : "queued_for_calendar";
    const updated = await markCalendar(db, actor, calendarMatch[1], status);
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  if ((url === "/api/maintenance/calendar" || url === "/api/maintenance/calendar.ics") && method === "GET") {
    const state = await readTodosMaintenance(db);
    if (url.endsWith(".ics")) {
      const ics = buildMaintenanceIcs(
        state.maintenance.filter((item) => item.status === "active").map((item) => ({
          id: item.id,
          assetName: item.assetName,
          task: item.task,
          nextDueDate: item.nextDueDate,
          notes: item.notes,
          assignedTo: item.assignedTo
        }))
      );
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/calendar; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="opsal-maintenance.ics"');
      res.end(ics);
      return;
    }
    json(res, 200, { items: state.calendar, feed: "/api/maintenance/calendar.ics" });
    return;
  }
  json(res, 404, { error: "not_found" });
}
var BOT_WRITERS3, STARTER_TEMPLATES;
var init_maintenance2 = __esm({
  "backend/src/maintenance.ts"() {
    init_maintenance();
    init_audit();
    init_auth();
    init_db();
    init_hub();
    init_todo_triage();
    init_module_auth();
    init_util();
    BOT_WRITERS3 = /* @__PURE__ */ new Set(["chief-bot", "summer-boss-bot", "cal", "mark", "maintenance"]);
    STARTER_TEMPLATES = [
      { assetName: "Family car", task: "Tire rotation", category: "vehicles", intervalDays: 180, leadWindowDays: 14, assignedTo: "bruce", notes: "Starter template. Confirm tire size before booking." },
      { assetName: "Family car", task: "Oil change / car servicing", category: "vehicles", intervalDays: 180, leadWindowDays: 14, assignedTo: "bruce", notes: "Starter template. Add the exact oil spec when you activate it." },
      { assetName: "Family car", task: "Wiper blades", category: "vehicles", intervalDays: 365, leadWindowDays: 21, assignedTo: "shared", notes: "Starter template." },
      { assetName: "Washer", task: "Washer tub clean", category: "appliances", intervalDays: 30, leadWindowDays: 7, assignedTo: "summer", notes: "Starter template.", activate: true, lastCompletedOffset: -28 },
      { assetName: "Dryer", task: "Dryer vent cleanout", category: "appliances", intervalDays: 180, leadWindowDays: 14, assignedTo: "bruce", notes: "Starter template." },
      { assetName: "Dishwasher", task: "Dishwasher filter / descale", category: "appliances", intervalDays: 90, leadWindowDays: 10, assignedTo: "summer", notes: "Starter template." },
      { assetName: "Fridge", task: "Fridge coil / water filter", category: "appliances", intervalDays: 180, leadWindowDays: 14, assignedTo: "shared", notes: "Starter template. Add the filter part number when you activate it." },
      { assetName: "HVAC", task: "HVAC filter change", category: "home_hvac", intervalDays: 90, leadWindowDays: 14, assignedTo: "bruce", notes: "Starter template. Add the exact filter size when you activate it.", activate: true, lastCompletedOffset: -80 },
      { assetName: "Home", task: "Gutters", category: "home_hvac", intervalDays: 180, leadWindowDays: 21, assignedTo: "bruce", notes: "Starter template." },
      { assetName: "Home", task: "Smoke / CO detector batteries", category: "home_hvac", intervalDays: 365, leadWindowDays: 21, assignedTo: "shared", notes: "Starter template." },
      { assetName: "Home", task: "Water heater flush", category: "home_hvac", intervalDays: 365, leadWindowDays: 21, assignedTo: "bruce", notes: "Starter template." },
      { assetName: "Yard", task: "Yard / seasonal", category: "home_hvac", intervalDays: 90, leadWindowDays: 14, assignedTo: "shared", notes: "Starter template." }
    ];
  }
});

// shared/meal-plan.ts
function isMealSlot(value) {
  return MEAL_SLOTS.includes(value);
}
function mealSlotLabel(slot) {
  return slot.slice(0, 1).toUpperCase() + slot.slice(1);
}
function emptyMacros() {
  return { kcal: 0, protein: 0, fat: 0, carbs: 0 };
}
function addMacros(left, right) {
  return {
    kcal: left.kcal + Number(right?.kcal ?? 0),
    protein: left.protein + Number(right?.protein ?? 0),
    fat: left.fat + Number(right?.fat ?? 0),
    carbs: left.carbs + Number(right?.carbs ?? 0)
  };
}
function formatMacroLine(macros) {
  return `${Math.round(macros.kcal)} kcal \xB7 ${Math.round(macros.protein)}g P / ${Math.round(macros.fat)}g F / ${Math.round(macros.carbs)}g C`;
}
function formatMacroFactorCopy(input) {
  const lines = [
    `MacroFactor ${input.date}`,
    `Targets: ${formatMacroLine(input.targets)}`,
    "",
    ...input.meals.map((meal) => `${mealSlotLabel(meal.slot)}: ${meal.title} \u2014 ${formatMacroLine(meal.macros)}`),
    "",
    `Day total: ${formatMacroLine(input.totals)}`
  ];
  return lines.join("\n");
}
var MEAL_SLOTS, DEFAULT_MACRO_TARGETS;
var init_meal_plan = __esm({
  "shared/meal-plan.ts"() {
    MEAL_SLOTS = ["breakfast", "lunch", "snack", "dinner"];
    DEFAULT_MACRO_TARGETS = {
      kcal: 2583,
      protein: 143,
      fat: 86,
      carbs: 308
    };
  }
});

// backend/src/meals.ts
function finite(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}
function cleanText4(value, max) {
  if (typeof value !== "string") return null;
  const trimmed2 = value.trim();
  if (!trimmed2) return null;
  return trimmed2.slice(0, max);
}
function macrosFrom(input, fallback) {
  const source = input ?? {};
  const nested = source.macros && typeof source.macros === "object" ? source.macros : source;
  return {
    kcal: finite(nested.kcal) ?? fallback?.kcal ?? 0,
    protein: finite(nested.protein ?? nested.p) ?? fallback?.protein ?? 0,
    fat: finite(nested.fat ?? nested.f) ?? fallback?.fat ?? 0,
    carbs: finite(nested.carbs ?? nested.c) ?? fallback?.carbs ?? 0
  };
}
function parseTargets(value) {
  if (!value || typeof value !== "object") return null;
  const row = value;
  const kcal = finite(row.kcal);
  const protein = finite(row.protein ?? row.p);
  const fat = finite(row.fat ?? row.f);
  const carbs = finite(row.carbs ?? row.c);
  if (kcal == null || protein == null || fat == null || carbs == null) return null;
  if (kcal < 800 || kcal > 6e3 || protein < 0 || fat < 0 || carbs < 0) return null;
  return { kcal, protein, fat, carbs };
}
function recipeFromRow(row) {
  return {
    id: String(row.id),
    title: String(row.title),
    prepMinutes: row.prep_minutes == null ? null : Number(row.prep_minutes),
    cookMinutes: row.cook_minutes == null ? null : Number(row.cook_minutes),
    servings: row.servings == null ? null : Number(row.servings),
    ingredients: parseJson(row.ingredients, []),
    steps: parseJson(row.steps, []),
    sourceUrl: row.source_url == null || row.source_url === "" ? null : String(row.source_url),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}
function parseIngredients(value) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 40) return null;
  const out = [];
  for (const item of value) {
    if (typeof item === "string") {
      const name2 = cleanText4(item, 80);
      if (!name2) return null;
      out.push({ name: name2 });
      continue;
    }
    if (!item || typeof item !== "object") return null;
    const row = item;
    const name = cleanText4(row.name, 80);
    if (!name) return null;
    out.push({ name, quantity: cleanText4(row.quantity, 40) });
  }
  return out;
}
function parseSteps(value) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 30) return null;
  const steps = value.map((step) => cleanText4(step, 400));
  if (steps.some((step) => !step)) return null;
  return steps;
}
function addDays4(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return next.toISOString().slice(0, 10);
}
async function seedStarterPlan(db) {
  const recipeCount = await db.queryOne("SELECT COUNT(*) as n FROM meal_recipes WHERE deleted_at IS NULL");
  const at = nowIso();
  if (!recipeCount || Number(recipeCount.n) === 0) {
    await db.run(
      `INSERT INTO meal_recipes (id, title, prep_minutes, cook_minutes, servings, ingredients, steps, source_url, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        HONEY_GARLIC_RECIPE_ID,
        "Honey garlic chicken thighs",
        10,
        25,
        4,
        jsonParam(db, [
          { name: "Chicken thighs", quantity: "1.5 lb" },
          { name: "Honey", quantity: "3 tbsp" },
          { name: "Soy sauce", quantity: "2 tbsp" },
          { name: "Garlic", quantity: "4 cloves" },
          { name: "Rice", quantity: "2 cups cooked" },
          { name: "Broccoli", quantity: "1 head" }
        ]),
        jsonParam(db, [
          "Pat the chicken dry and season with salt.",
          "Whisk honey, soy sauce, and minced garlic.",
          "Sear the thighs, then simmer in the sauce until cooked through.",
          "Steam the broccoli and serve with rice."
        ]),
        null,
        at,
        at
      ]
    );
  }
  const mealCount = await db.queryOne("SELECT COUNT(*) as n FROM meal_plan_entries WHERE deleted_at IS NULL");
  if (mealCount && Number(mealCount.n) > 0) return;
  const today = todayInPt();
  const tomorrow = addDays4(today, 1);
  const starter = [
    {
      date: today,
      slot: "breakfast",
      title: "Greek yogurt bowl",
      notes: "Yogurt, berries, and granola already in the fridge.",
      macros: { kcal: 520, protein: 32, fat: 16, carbs: 58 },
      recipeId: null
    },
    {
      date: today,
      slot: "lunch",
      title: "Chicken, rice, and broccoli",
      notes: "Use the cooked chicken and rice on hand.",
      macros: { kcal: 680, protein: 48, fat: 18, carbs: 78 },
      recipeId: null
    },
    {
      date: today,
      slot: "snack",
      title: "Apple and cheddar",
      notes: "Grab-and-go while the kids are busy.",
      macros: { kcal: 280, protein: 18, fat: 12, carbs: 28 },
      recipeId: null
    },
    {
      date: today,
      slot: "dinner",
      title: "Honey garlic chicken thighs",
      notes: "Uses chicken, rice, and broccoli already at home.",
      macros: { kcal: 1103, protein: 45, fat: 40, carbs: 144 },
      recipeId: HONEY_GARLIC_RECIPE_ID
    },
    {
      date: tomorrow,
      slot: "breakfast",
      title: "Eggs and toast",
      notes: "Simple breakfast from the fridge.",
      macros: { kcal: 480, protein: 28, fat: 22, carbs: 40 },
      recipeId: null
    },
    {
      date: tomorrow,
      slot: "lunch",
      title: "Turkey rice bowl",
      notes: "Leftover rice plus turkey.",
      macros: { kcal: 640, protein: 46, fat: 16, carbs: 74 },
      recipeId: null
    },
    {
      date: tomorrow,
      slot: "snack",
      title: "Cottage cheese and berries",
      notes: "",
      macros: { kcal: 260, protein: 24, fat: 8, carbs: 22 },
      recipeId: null
    },
    {
      date: tomorrow,
      slot: "dinner",
      title: "Chicken, rice, and broccoli",
      notes: "Keep dinner simple.",
      macros: { kcal: 1203, protein: 45, fat: 40, carbs: 172 },
      recipeId: null
    }
  ];
  for (const meal of starter) {
    await db.run(
      `INSERT INTO meal_plan_entries (id, plan_date, slot, title, notes, kcal, protein, fat, carbs, recipe_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uuid(),
        meal.date,
        meal.slot,
        meal.title,
        meal.notes || null,
        meal.macros.kcal,
        meal.macros.protein,
        meal.macros.fat,
        meal.macros.carbs,
        meal.recipeId,
        at,
        at
      ]
    );
  }
}
async function ensureMeals(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS meal_settings (
      id TEXT PRIMARY KEY,
      kcal REAL NOT NULL,
      protein REAL NOT NULL,
      fat REAL NOT NULL,
      carbs REAL NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );
    CREATE TABLE IF NOT EXISTS meal_recipes (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      prep_minutes INTEGER,
      cook_minutes INTEGER,
      servings INTEGER,
      ingredients TEXT NOT NULL,
      steps TEXT NOT NULL,
      source_url TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE TABLE IF NOT EXISTS meal_plan_entries (
      id TEXT PRIMARY KEY,
      plan_date TEXT NOT NULL,
      slot TEXT NOT NULL,
      title TEXT NOT NULL,
      notes TEXT,
      kcal REAL NOT NULL DEFAULT 0,
      protein REAL NOT NULL DEFAULT 0,
      fat REAL NOT NULL DEFAULT 0,
      carbs REAL NOT NULL DEFAULT 0,
      recipe_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
  `);
  const settings = await db.queryOne("SELECT id FROM meal_settings WHERE id = ?", ["current"]);
  if (!settings) {
    await db.run("INSERT INTO meal_settings (id, kcal, protein, fat, carbs, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)", [
      "current",
      DEFAULT_MACRO_TARGETS.kcal,
      DEFAULT_MACRO_TARGETS.protein,
      DEFAULT_MACRO_TARGETS.fat,
      DEFAULT_MACRO_TARGETS.carbs,
      nowIso(),
      "system"
    ]);
  }
  await seedStarterPlan(db);
  await seedHolidayMeals(db);
}
async function seedHolidayMeals(db) {
  const at = nowIso();
  const recipe = await db.queryOne("SELECT id FROM meal_recipes WHERE id = ?", ["recipe-ham-bone-soup"]);
  if (!recipe) {
    await db.run(
      `INSERT INTO meal_recipes (id, title, prep_minutes, cook_minutes, servings, ingredients, steps, source_url, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        "recipe-ham-bone-soup",
        "Ham Bone Soup (Melissa Clark / NYT Cooking)",
        20,
        85,
        8,
        jsonParam(db, [
          { name: "Meaty ham bone" },
          { name: "Bacon" },
          { name: "Carrots" },
          { name: "Celery" },
          { name: "Yellow onion" },
          { name: "Garlic" },
          { name: "Green cabbage" },
          { name: "Cooked white beans" },
          { name: "Kale" },
          { name: "Bay leaf and thyme" },
          { name: "Black pepper" },
          { name: "Olive oil" },
          { name: "Water or broth" },
          { name: "Crusty sourdough bread, to serve" }
        ]),
        jsonParam(db, [
          "Render the bacon until crisp.",
          "Saut\xE9 the onion, carrots, celery, and garlic.",
          "Add the ham bone, liquid, and herbs and simmer about 1 hour, until the meat is tender.",
          "Shred the meat off the bone.",
          "Stir in the cabbage, cooked beans, and kale and simmer until tender.",
          "Season to taste and serve with crusty sourdough."
        ]),
        null,
        at,
        at
      ]
    );
  }
  const meals = [
    { id: "meal-2026-12-29", date: "2026-12-29", title: "Ham Bone Soup (Melissa Clark / NYT Cooking)", recipeId: "recipe-ham-bone-soup" },
    { id: "meal-2026-12-30", date: "2026-12-30", title: "Pizza and Salad", recipeId: null },
    { id: "meal-2026-12-31", date: "2026-12-31", title: "White Chicken Chili", recipeId: null },
    { id: "meal-2027-01-01", date: "2027-01-01", title: "Spaghetti", recipeId: null }
  ];
  for (const meal of meals) {
    const dinner = await db.queryOne("SELECT id FROM meal_plan_entries WHERE plan_date = ? AND slot = ? AND deleted_at IS NULL", [meal.date, "dinner"]);
    if (dinner) continue;
    const existing = await db.queryOne("SELECT id FROM meal_plan_entries WHERE id = ?", [meal.id]);
    if (existing) continue;
    await db.run(
      `INSERT INTO meal_plan_entries (id, plan_date, slot, title, notes, kcal, protein, fat, carbs, recipe_id, created_at, updated_at)
       VALUES (?, ?, 'dinner', ?, ?, 0, 0, 0, 0, ?, ?, ?)`,
      [meal.id, meal.date, meal.title, "Meal Plan Automation", meal.recipeId, at, at]
    );
  }
}
async function readTargets(db) {
  await ensureMeals(db);
  const row = await db.queryOne("SELECT * FROM meal_settings WHERE id = ?", ["current"]);
  if (!row) return DEFAULT_MACRO_TARGETS;
  return {
    kcal: Number(row.kcal),
    protein: Number(row.protein),
    fat: Number(row.fat),
    carbs: Number(row.carbs)
  };
}
async function listRecipes(db) {
  await ensureMeals(db);
  const rows = await db.query("SELECT * FROM meal_recipes WHERE deleted_at IS NULL ORDER BY title ASC");
  return rows.map(recipeFromRow);
}
async function recipeById(db, id) {
  if (!id) return null;
  const row = await db.queryOne("SELECT * FROM meal_recipes WHERE id = ? AND deleted_at IS NULL", [id]);
  return row ? recipeFromRow(row) : null;
}
async function mealFromRow(db, row) {
  const recipeId = row.recipe_id == null || row.recipe_id === "" ? null : String(row.recipe_id);
  return {
    id: String(row.id),
    date: String(row.plan_date),
    slot: String(row.slot),
    title: String(row.title),
    notes: row.notes == null || row.notes === "" ? null : String(row.notes),
    macros: {
      kcal: Number(row.kcal),
      protein: Number(row.protein),
      fat: Number(row.fat),
      carbs: Number(row.carbs)
    },
    recipeId,
    recipe: await recipeById(db, recipeId),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}
async function readDayPlan(db, date) {
  await ensureMeals(db);
  const rows = await db.query("SELECT * FROM meal_plan_entries WHERE plan_date = ? AND deleted_at IS NULL", [date]);
  const meals = [];
  for (const slot of MEAL_SLOTS) {
    const row = rows.find((item) => String(item.slot) === slot);
    if (row) meals.push(await mealFromRow(db, row));
  }
  const extras = rows.filter((row) => !isMealSlot(String(row.slot)));
  for (const row of extras) meals.push(await mealFromRow(db, row));
  const totals = meals.reduce((sum, meal) => addMacros(sum, meal.macros), emptyMacros());
  const targets = await readTargets(db);
  return {
    date,
    meals,
    totals,
    targets,
    copyText: formatMacroFactorCopy({
      date,
      targets,
      meals: meals.map((meal) => ({ slot: meal.slot, title: meal.title, macros: meal.macros })),
      totals
    })
  };
}
async function readMealPlan(db, date = todayInPt(), upcomingDays = 2) {
  await ensureMeals(db);
  const days = [];
  for (let i = 0; i <= upcomingDays; i += 1) days.push(await readDayPlan(db, addDays4(date, i)));
  return {
    today: date,
    targets: await readTargets(db),
    days,
    recipes: await listRecipes(db)
  };
}
async function auditMeal(db, actor, action, entityType, entityId, summary, after) {
  await writeAudit(db, {
    actor: actor.kind === "person" ? personActor(actor.personId) : actor,
    action,
    entityType,
    entityId,
    moduleSlot: "meals",
    via: actor.kind === "bot" ? "bot" : "web",
    after,
    summary
  });
}
async function saveTargets(db, actor, input) {
  const targets = parseTargets(input);
  if (!targets) return { error: "invalid_targets" };
  await ensureMeals(db);
  await db.run("UPDATE meal_settings SET kcal = ?, protein = ?, fat = ?, carbs = ?, updated_at = ?, updated_by = ? WHERE id = ?", [
    targets.kcal,
    targets.protein,
    targets.fat,
    targets.carbs,
    nowIso(),
    actorLabel(actor),
    "current"
  ]);
  await auditMeal(db, actor, "configure", "meal_targets", "current", `${actorLabel(actor)} updated MacroFactor targets`, targets);
  return targets;
}
async function upsertRecipe(db, actor, input, id) {
  await ensureMeals(db);
  const title = cleanText4(input.title, 80);
  const ingredients = parseIngredients(input.ingredients);
  const steps = parseSteps(input.steps);
  if (!title) return { error: "title_required", status: 400 };
  if (!ingredients) return { error: "invalid_ingredients", status: 400 };
  if (!steps) return { error: "invalid_steps", status: 400 };
  const recipeId = id ?? (typeof input.id === "string" && input.id.trim() ? input.id.trim() : uuid());
  const existing = await db.queryOne("SELECT * FROM meal_recipes WHERE id = ? AND deleted_at IS NULL", [recipeId]);
  const at = nowIso();
  const prep = finite(input.prepMinutes ?? input.prep_minutes);
  const cook = finite(input.cookMinutes ?? input.cook_minutes);
  const servings = finite(input.servings);
  const sourceUrl = cleanText4(input.sourceUrl ?? input.source_url, 240);
  if (existing) {
    await db.run(
      "UPDATE meal_recipes SET title = ?, prep_minutes = ?, cook_minutes = ?, servings = ?, ingredients = ?, steps = ?, source_url = ?, updated_at = ? WHERE id = ?",
      [title, prep, cook, servings, jsonParam(db, ingredients), jsonParam(db, steps), sourceUrl, at, recipeId]
    );
    await auditMeal(db, actor, "update", "meal_recipe", recipeId, `${actorLabel(actor)} updated recipe ${title}`);
  } else {
    await db.run(
      `INSERT INTO meal_recipes (id, title, prep_minutes, cook_minutes, servings, ingredients, steps, source_url, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [recipeId, title, prep, cook, servings, jsonParam(db, ingredients), jsonParam(db, steps), sourceUrl, at, at]
    );
    await auditMeal(db, actor, "create", "meal_recipe", recipeId, `${actorLabel(actor)} saved recipe ${title}`);
  }
  return recipeFromRow(await db.queryOne("SELECT * FROM meal_recipes WHERE id = ?", [recipeId]));
}
async function upsertMeal(db, actor, input, id) {
  await ensureMeals(db);
  const date = typeof input.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : todayInPt();
  const slotValue = String(input.slot ?? "");
  if (!isMealSlot(slotValue)) return { error: "invalid_slot", status: 400 };
  const title = cleanText4(input.title, 80);
  if (!title) return { error: "title_required", status: 400 };
  let recipeId = typeof input.recipeId === "string" && input.recipeId.trim() ? input.recipeId.trim() : null;
  if (input.recipe && typeof input.recipe === "object") {
    const saved = await upsertRecipe(db, actor, input.recipe, recipeId ?? void 0);
    if ("error" in saved) return saved;
    recipeId = saved.id;
  }
  if (recipeId) {
    const recipe = await recipeById(db, recipeId);
    if (!recipe) return { error: "unknown_recipe", status: 400 };
  }
  const macros = macrosFrom(input);
  const notes = cleanText4(input.notes, 200);
  const at = nowIso();
  const existingById = id ? await db.queryOne("SELECT * FROM meal_plan_entries WHERE id = ? AND deleted_at IS NULL", [id]) : void 0;
  const existingBySlot = await db.queryOne("SELECT * FROM meal_plan_entries WHERE plan_date = ? AND slot = ? AND deleted_at IS NULL", [date, slotValue]);
  const current = existingById ?? existingBySlot;
  if (current) {
    await db.run(
      "UPDATE meal_plan_entries SET plan_date = ?, slot = ?, title = ?, notes = ?, kcal = ?, protein = ?, fat = ?, carbs = ?, recipe_id = ?, updated_at = ? WHERE id = ?",
      [date, slotValue, title, notes, macros.kcal, macros.protein, macros.fat, macros.carbs, recipeId, at, String(current.id)]
    );
    await auditMeal(db, actor, "update", "meal_entry", String(current.id), `${actorLabel(actor)} updated ${slotValue} on ${date}`);
    return mealFromRow(db, await db.queryOne("SELECT * FROM meal_plan_entries WHERE id = ?", [String(current.id)]));
  }
  const mealId = uuid();
  await db.run(
    `INSERT INTO meal_plan_entries (id, plan_date, slot, title, notes, kcal, protein, fat, carbs, recipe_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [mealId, date, slotValue, title, notes, macros.kcal, macros.protein, macros.fat, macros.carbs, recipeId, at, at]
  );
  await auditMeal(db, actor, "create", "meal_entry", mealId, `${actorLabel(actor)} added ${slotValue} on ${date}`);
  return mealFromRow(db, await db.queryOne("SELECT * FROM meal_plan_entries WHERE id = ?", [mealId]));
}
async function replaceDayMeals(db, actor, input) {
  const date = typeof input.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : todayInPt();
  if (!Array.isArray(input.meals)) return { error: "meals_required", status: 400 };
  for (const meal of input.meals) {
    if (!meal || typeof meal !== "object") return { error: "invalid_meal", status: 400 };
    const saved = await upsertMeal(db, actor, { ...meal, date });
    if ("error" in saved) return saved;
  }
  return readDayPlan(db, date);
}
function pathOf4(req) {
  return ((req.url || "/").split("?")[0] || "/").replace(/\/+$/, "") || "/";
}
function queryOf(req) {
  return new URL(req.url || "/", "http://local").searchParams;
}
async function handleMeals(req, res, db) {
  await ensureMeals(db);
  const url = pathOf4(req).replace(/^\/api\/v1/, "/api");
  const method = req.method || "GET";
  const raw = method === "GET" || method === "DELETE" ? "" : await readModuleBody(req);
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS4);
  if (!actor) return;
  if (url === "/api/meals" && method === "GET") {
    const date = queryOf(req).get("date") || todayInPt();
    json(res, 200, await readMealPlan(db, date, 6));
    return;
  }
  if (url === "/api/meals" && method === "POST") {
    const body = parseJsonBody(raw);
    if (!body) {
      json(res, 400, { error: "invalid_json" });
      return;
    }
    if (Array.isArray(body.meals)) {
      const day = await replaceDayMeals(db, actor, body);
      if ("error" in day) {
        json(res, day.status, { error: day.error });
        return;
      }
      json(res, 200, day);
      return;
    }
    const meal = await upsertMeal(db, actor, body);
    if ("error" in meal) {
      json(res, meal.status, { error: meal.error });
      return;
    }
    json(res, 201, meal);
    return;
  }
  if (url === "/api/meals/targets" && method === "GET") {
    json(res, 200, await readTargets(db));
    return;
  }
  if (url === "/api/meals/targets" && (method === "PUT" || method === "PATCH" || method === "POST")) {
    const body = parseJsonBody(raw);
    if (!body) {
      json(res, 400, { error: "invalid_json" });
      return;
    }
    const saved = await saveTargets(db, actor, body.targets ?? body);
    if ("error" in saved) {
      json(res, 400, saved);
      return;
    }
    json(res, 200, saved);
    return;
  }
  if (url === "/api/meals/recipes" && method === "GET") {
    json(res, 200, await listRecipes(db));
    return;
  }
  if (url === "/api/meals/recipes" && method === "POST") {
    const body = parseJsonBody(raw);
    if (!body) {
      json(res, 400, { error: "invalid_json" });
      return;
    }
    const saved = await upsertRecipe(db, actor, body);
    if ("error" in saved) {
      json(res, saved.status, { error: saved.error });
      return;
    }
    json(res, 201, saved);
    return;
  }
  const recipeMatch = url.match(/^\/api\/meals\/recipes\/([^/]+)$/);
  if (recipeMatch && method === "GET") {
    const recipe = await recipeById(db, recipeMatch[1]);
    if (!recipe) json(res, 404, { error: "not_found" });
    else json(res, 200, recipe);
    return;
  }
  if (recipeMatch && (method === "PATCH" || method === "PUT")) {
    const body = parseJsonBody(raw);
    if (!body) {
      json(res, 400, { error: "invalid_json" });
      return;
    }
    const saved = await upsertRecipe(db, actor, body, recipeMatch[1]);
    if ("error" in saved) {
      json(res, saved.status, { error: saved.error });
      return;
    }
    json(res, 200, saved);
    return;
  }
  const mealMatch = url.match(/^\/api\/meals\/([^/]+)$/);
  if (mealMatch && (method === "PATCH" || method === "PUT")) {
    const body = parseJsonBody(raw);
    if (!body) {
      json(res, 400, { error: "invalid_json" });
      return;
    }
    const saved = await upsertMeal(db, actor, body, mealMatch[1]);
    if ("error" in saved) {
      json(res, saved.status, { error: saved.error });
      return;
    }
    json(res, 200, saved);
    return;
  }
  json(res, 404, { error: "not_found" });
}
var BOT_WRITERS4, HONEY_GARLIC_RECIPE_ID;
var init_meals = __esm({
  "backend/src/meals.ts"() {
    init_meal_plan();
    init_audit();
    init_auth();
    init_db();
    init_module_auth();
    init_util();
    BOT_WRITERS4 = /* @__PURE__ */ new Set(["meal-bot", "summer-boss-bot", "chief-bot", "cal"]);
    HONEY_GARLIC_RECIPE_ID = "recipe-honey-garlic-chicken";
  }
});

// backend/src/trips.ts
function cleanText5(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function money2(value) {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}
function addDays5(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
function weekday(isoDate) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}
function ambitionFromRow(row) {
  return {
    id: String(row.id),
    title: String(row.title),
    kind: String(row.kind),
    notes: String(row.notes ?? ""),
    targetCostUsd: row.target_cost_usd == null ? null : Number(row.target_cost_usd)
  };
}
function itemFromRow2(row) {
  return {
    id: String(row.id),
    title: String(row.title),
    status: String(row.status),
    startDate: row.start_date == null ? null : String(row.start_date),
    endDate: row.end_date == null ? null : String(row.end_date),
    costUsd: Number(row.cost_usd ?? 0),
    ambitionId: row.ambition_id == null ? null : String(row.ambition_id),
    calendarSyncStatus: String(row.calendar_sync_status ?? "not_started"),
    notes: String(row.notes ?? ""),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}
function suggestionFromRow(row, ambitions) {
  const ambitionId = row.ambition_id == null ? null : String(row.ambition_id);
  return {
    id: String(row.id),
    title: String(row.title),
    estimatedCostUsd: Number(row.estimated_cost_usd ?? 0),
    startDate: String(row.start_date),
    endDate: String(row.end_date),
    windowLabel: String(row.window_label ?? ""),
    ambitionId,
    ambitionTitle: ambitions.find((item) => item.id === ambitionId)?.title ?? null,
    availability: String(row.availability ?? "open"),
    status: String(row.status ?? "queued"),
    notes: String(row.notes ?? "")
  };
}
async function audit4(db, actor, action, entityType, entityId, summary, after) {
  await writeAudit(db, {
    actor: actor.kind === "person" ? personActor(actor.personId) : actor,
    action,
    entityType,
    entityId,
    moduleSlot: "vacation",
    via: actor.kind === "bot" ? "bot" : "web",
    after,
    summary
  });
}
function overlaps(start, end, otherStart, otherEnd) {
  if (!otherStart || !otherEnd) return false;
  return start <= otherEnd && end >= otherStart;
}
function openWindows(today, horizonEnd, booked) {
  const windows = [];
  for (let cursor = today; cursor <= horizonEnd; cursor = addDays5(cursor, 1)) {
    if (weekday(cursor) !== 6) continue;
    const end = addDays5(cursor, 1);
    if (end > horizonEnd) continue;
    const conflict = booked.some((item) => (item.status === "booked" || item.status === "in_works") && overlaps(cursor, end, item.startDate, item.endDate));
    if (conflict) continue;
    const shiftAware = !isShiftDay(cursor) && !isShiftDay(end);
    if (!shiftAware) continue;
    windows.push({
      startDate: cursor,
      endDate: end,
      label: `${cursor} to ${end} \xB7 open weekend`,
      shiftAware: true
    });
  }
  return windows;
}
async function financeTravel(db) {
  const snapshot = await readFinance(db);
  const travel = snapshot.groups.flatMap((group) => group.categories).find((category2) => category2.name === "Travel & Vacation");
  return {
    financeTravelPlanUsd: travel?.plan ?? 0,
    financeTravelSpentUsd: travel?.actual ?? 0,
    financeTravelRemainingUsd: travel?.remaining ?? 0,
    financeMonth: snapshot.month
  };
}
async function ensureTrips(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS trip_settings (
      id TEXT PRIMARY KEY,
      ambitions_year INTEGER NOT NULL,
      annual_budget_usd REAL NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );
    CREATE TABLE IF NOT EXISTS trip_ambitions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      kind TEXT NOT NULL,
      notes TEXT,
      target_cost_usd REAL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS trip_items (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      start_date TEXT,
      end_date TEXT,
      cost_usd REAL NOT NULL,
      ambition_id TEXT,
      calendar_sync_status TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS trip_suggestions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      estimated_cost_usd REAL NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      window_label TEXT,
      ambition_id TEXT,
      availability TEXT NOT NULL,
      status TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  const settings = await db.queryOne("SELECT id FROM trip_settings WHERE id = ?", ["current"]);
  const at = nowIso();
  if (!settings) {
    await db.run("INSERT INTO trip_settings (id, ambitions_year, annual_budget_usd, updated_at, updated_by) VALUES (?, ?, ?, ?, ?)", [
      "current",
      2026,
      8640,
      at,
      "system"
    ]);
  }
  const ambitionCount = await db.queryOne("SELECT COUNT(*) as n FROM trip_ambitions");
  if (!ambitionCount || Number(ambitionCount.n) === 0) {
    const ambitions = [
      { title: "Spring family trip", kind: "family_trip", notes: "A few days away together.", cost: 1800 },
      { title: "Monthly date night", kind: "date_night", notes: "Keep one easy night on the calendar.", cost: 120 },
      { title: "Bucket-list day trip", kind: "bucket_list", notes: "One bigger experience this year.", cost: 400 }
    ];
    for (const ambition of ambitions) {
      await db.run("INSERT INTO trip_ambitions (id, title, kind, notes, target_cost_usd, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)", [
        uuid(),
        ambition.title,
        ambition.kind,
        ambition.notes,
        ambition.cost,
        at,
        at
      ]);
    }
  }
  const itemCount = await db.queryOne("SELECT COUNT(*) as n FROM trip_items");
  if (!itemCount || Number(itemCount.n) === 0) {
    const today = todayInPt();
    await db.run(
      `INSERT INTO trip_items (id, title, status, start_date, end_date, cost_usd, ambition_id, calendar_sync_status, notes, created_at, updated_at)
       VALUES (?, ?, 'booked', ?, ?, ?, NULL, 'synced', ?, ?, ?)`,
      [uuid(), "Neighborhood lights walk", addDays5(today, 4), addDays5(today, 4), 0, "Already on the family calendar.", at, at]
    );
    await db.run(
      `INSERT INTO trip_items (id, title, status, start_date, end_date, cost_usd, ambition_id, calendar_sync_status, notes, created_at, updated_at)
       VALUES (?, ?, 'in_works', ?, ?, ?, NULL, 'queued_for_calendar', ?, ?, ?)`,
      [uuid(), "January date night", "2027-01-16", "2027-01-16", 90, "Holding the evening while Bruce is off shift.", at, at]
    );
  }
  const suggestionCount = await db.queryOne("SELECT COUNT(*) as n FROM trip_suggestions");
  if (!suggestionCount || Number(suggestionCount.n) === 0) {
    const ambitions = (await db.query("SELECT * FROM trip_ambitions")).map(ambitionFromRow);
    const family = ambitions.find((item) => item.kind === "family_trip");
    const dateNight = ambitions.find((item) => item.kind === "date_night");
    await db.run(
      `INSERT INTO trip_suggestions (id, title, estimated_cost_usd, start_date, end_date, window_label, ambition_id, availability, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open', 'queued', ?, ?, ?)`,
      [uuid(), "Coast weekend", 640, "2027-03-13", "2027-03-14", "Open March weekend", family?.id ?? null, "Fits the spring family trip ambition and remaining budget.", at, at]
    );
    await db.run(
      `INSERT INTO trip_suggestions (id, title, estimated_cost_usd, start_date, end_date, window_label, ambition_id, availability, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open', 'queued', ?, ?, ?)`,
      [uuid(), "Sunday brunch date", 80, "2027-02-07", "2027-02-07", "Open Sunday after shift recovery", dateNight?.id ?? null, "Low-cost date night that stays inside the travel budget.", at, at]
    );
  }
}
async function readTrips(db) {
  await ensureTrips(db);
  const today = todayInPt();
  const horizonEnd = addMonths(today, 6);
  const settings = await db.queryOne("SELECT * FROM trip_settings WHERE id = ?", ["current"]);
  const ambitions = (await db.query("SELECT * FROM trip_ambitions ORDER BY title ASC")).map(ambitionFromRow);
  const items = (await db.query("SELECT * FROM trip_items ORDER BY start_date ASC")).map(itemFromRow2);
  const suggestions = (await db.query("SELECT * FROM trip_suggestions WHERE status = 'queued' ORDER BY start_date ASC")).map((row) => suggestionFromRow(row, ambitions));
  const active = items.filter((item) => item.status === "booked" || item.status === "in_works");
  const windows = openWindows(today, horizonEnd, items);
  const timeline = [];
  for (let i = 0; i < 6; i += 1) {
    const monthDate = addMonths(`${today.slice(0, 7)}-01`, i);
    const month = monthDate.slice(0, 7);
    timeline.push({
      month,
      label: monthLabel(monthDate),
      items: active.filter((item) => (item.startDate ?? "").startsWith(month)),
      openWindows: windows.filter((window) => window.startDate.startsWith(month)).slice(0, 3)
    });
  }
  const finance = await financeTravel(db);
  const committedUsd = active.reduce((sum, item) => sum + item.costUsd, 0);
  const budget = {
    ...budgetMath({
      annualBudgetUsd: Number(settings?.annual_budget_usd ?? 8640),
      committedUsd,
      spentUsd: finance.financeTravelSpentUsd
    }),
    ...finance
  };
  const horizonStatus = items.some((item) => item.status === "booked") ? "booked" : items.some((item) => item.status === "in_works") ? "in_works" : "open";
  return {
    today,
    horizonEnd,
    horizonStatus,
    timeline,
    ambitions,
    ambitionsYear: Number(settings?.ambitions_year ?? 2026),
    budget,
    booked: active,
    suggestions
  };
}
async function saveAmbitions(db, actor, input) {
  await ensureTrips(db);
  if (typeof input.annualBudgetUsd === "number" || typeof input.ambitionsYear === "number") {
    const current = await db.queryOne("SELECT * FROM trip_settings WHERE id = ?", ["current"]);
    await db.run("UPDATE trip_settings SET ambitions_year = ?, annual_budget_usd = ?, updated_at = ?, updated_by = ? WHERE id = ?", [
      typeof input.ambitionsYear === "number" ? input.ambitionsYear : Number(current?.ambitions_year ?? 2026),
      typeof input.annualBudgetUsd === "number" ? input.annualBudgetUsd : Number(current?.annual_budget_usd ?? 8640),
      nowIso(),
      actorLabel(actor),
      "current"
    ]);
  }
  if (Array.isArray(input.ambitions)) {
    await db.run("DELETE FROM trip_ambitions");
    const at = nowIso();
    for (const raw of input.ambitions) {
      if (!raw || typeof raw !== "object") continue;
      const row = raw;
      const title = cleanText5(row.title, 80);
      if (!title) continue;
      await db.run("INSERT INTO trip_ambitions (id, title, kind, notes, target_cost_usd, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)", [
        cleanText5(row.id, 40) || uuid(),
        title,
        cleanText5(row.kind, 40) || "experience",
        cleanText5(row.notes, 240),
        money2(row.targetCostUsd),
        at,
        at
      ]);
    }
  }
  await audit4(db, actor, "configure", "trip_settings", "current", `${actorLabel(actor)} updated yearly trip ambitions and budget`);
  return readTrips(db);
}
async function createSuggestion(db, actor, input) {
  await ensureTrips(db);
  const title = cleanText5(input.title, 80);
  const startDate = cleanText5(input.startDate, 10);
  const endDate = cleanText5(input.endDate, 10) || startDate;
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return { error: "title_and_date_required" };
  const id = uuid();
  const at = nowIso();
  await db.run(
    `INSERT INTO trip_suggestions (id, title, estimated_cost_usd, start_date, end_date, window_label, ambition_id, availability, status, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?)`,
    [
      id,
      title,
      money2(input.estimatedCostUsd ?? input.costUsd) ?? 0,
      startDate,
      endDate,
      cleanText5(input.windowLabel, 80) || `${startDate} window`,
      cleanText5(input.ambitionId, 40) || null,
      cleanText5(input.availability, 20) || "open",
      cleanText5(input.notes, 240),
      at,
      at
    ]
  );
  const state = await readTrips(db);
  const suggestion = state.suggestions.find((item) => item.id === id) ?? suggestionFromRow(await db.queryOne("SELECT * FROM trip_suggestions WHERE id = ?", [id]), state.ambitions);
  await audit4(db, actor, "create", "trip_suggestion", id, `${actorLabel(actor)} queued trip suggestion ${title}`, suggestion);
  return suggestion;
}
async function bookSuggestion(db, actor, id) {
  await ensureTrips(db);
  const row = await db.queryOne("SELECT * FROM trip_suggestions WHERE id = ?", [id]);
  if (!row) return { error: "not_found", status: 404 };
  if (String(row.status) !== "queued") return { error: "not_queued", status: 409 };
  const itemId = uuid();
  const at = nowIso();
  await db.run(
    `INSERT INTO trip_items (id, title, status, start_date, end_date, cost_usd, ambition_id, calendar_sync_status, notes, created_at, updated_at)
     VALUES (?, ?, 'booked', ?, ?, ?, ?, 'queued_for_calendar', ?, ?, ?)`,
    [itemId, String(row.title), String(row.start_date), String(row.end_date), Number(row.estimated_cost_usd ?? 0), row.ambition_id == null ? null : String(row.ambition_id), String(row.notes ?? ""), at, at]
  );
  await db.run("UPDATE trip_suggestions SET status = 'approved', updated_at = ? WHERE id = ?", [at, id]);
  await ingestEvent(db, {
    type: "trip.booked",
    payload: {
      tripId: itemId,
      title: String(row.title),
      startDate: String(row.start_date),
      endDate: String(row.end_date),
      costUsd: Number(row.estimated_cost_usd ?? 0),
      calendar: "shared_family"
    },
    moduleSlot: "vacation",
    tags: ["trip"],
    source: actor.kind === "person" ? { kind: "app", personId: actor.personId, surface: "web" } : { kind: "bot", botId: actor.botId },
    actor: actor.kind === "person" ? personActor(actor.personId) : actor
  });
  const item = itemFromRow2(await db.queryOne("SELECT * FROM trip_items WHERE id = ?", [itemId]));
  await audit4(db, actor, "approve", "trip_item", itemId, `${actorLabel(actor)} approved and booked ${item.title}`, item);
  return item;
}
async function confirmCalendar(db, actor, id, status) {
  const current = await db.queryOne("SELECT * FROM trip_items WHERE id = ?", [id]);
  if (!current) return { error: "not_found", status: 404 };
  await db.run("UPDATE trip_items SET calendar_sync_status = ?, updated_at = ? WHERE id = ?", [status, nowIso(), id]);
  const item = itemFromRow2(await db.queryOne("SELECT * FROM trip_items WHERE id = ?", [id]));
  await audit4(db, actor, "update", "trip_item", id, `${actorLabel(actor)} updated calendar sync for ${item.title}`, item);
  return item;
}
function pathOf5(req) {
  return ((req.url || "/").split("?")[0] || "/").replace(/\/+$/, "") || "/";
}
async function handleTrips(req, res, db) {
  await ensureTrips(db);
  const url = pathOf5(req).replace(/^\/api\/v1/, "/api");
  const method = req.method || "GET";
  const raw = method === "GET" ? "" : await readModuleBody(req);
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS5);
  if (!actor) return;
  if ((url === "/api/trips" || url === "/api/vacation") && method === "GET") {
    json(res, 200, await readTrips(db));
    return;
  }
  if ((url === "/api/trips/ambitions" || url === "/api/trips/budget") && method === "GET") {
    const state = await readTrips(db);
    json(res, 200, { ambitionsYear: state.ambitionsYear, ambitions: state.ambitions, budget: state.budget });
    return;
  }
  if ((url === "/api/trips/ambitions" || url === "/api/trips/budget") && (method === "PUT" || method === "PATCH" || method === "POST")) {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    json(res, 200, await saveAmbitions(db, actor, body));
    return;
  }
  if (url === "/api/trips/availability" && method === "GET") {
    const state = await readTrips(db);
    json(res, 200, { today: state.today, horizonEnd: state.horizonEnd, timeline: state.timeline, horizonStatus: state.horizonStatus });
    return;
  }
  if (url === "/api/trips/suggestions" && method === "GET") {
    json(res, 200, (await readTrips(db)).suggestions);
    return;
  }
  if (url === "/api/trips/suggestions" && method === "POST") {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const created = await createSuggestion(db, actor, body);
    if ("error" in created) return json(res, 400, created);
    json(res, 201, created);
    return;
  }
  const bookMatch = url.match(/^\/api\/trips\/suggestions\/([^/]+)\/book$/);
  if (bookMatch && method === "POST") {
    const booked = await bookSuggestion(db, actor, bookMatch[1]);
    if ("error" in booked) return json(res, booked.status, { error: booked.error });
    json(res, 200, booked);
    return;
  }
  const calendarMatch = url.match(/^\/api\/trips\/items\/([^/]+)\/calendar$/);
  if (calendarMatch && method === "POST") {
    const body = parseJsonBody(raw) ?? {};
    const status = body.status === "synced" || body.status === "failed" || body.status === "queued_for_calendar" ? body.status : "synced";
    const updated = await confirmCalendar(db, actor, calendarMatch[1], status);
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  json(res, 404, { error: "not_found" });
}
var BOT_WRITERS5;
var init_trips2 = __esm({
  "backend/src/trips.ts"() {
    init_trips();
    init_audit();
    init_auth();
    init_finance();
    init_hub();
    init_module_auth();
    init_util();
    BOT_WRITERS5 = /* @__PURE__ */ new Set(["vacation-planner", "chief-bot", "summer-boss-bot", "cal"]);
  }
});

// backend/src/family-calendar.ts
function cleanText6(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function dateOf3(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}
function rangeOf(value) {
  return value === "tomorrow" || value === "next3" || value === "week" || value === "horizon" ? value : "today";
}
async function ensureFamilyCalendar(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS calendar_events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT,
      start_time TEXT,
      end_time TEXT,
      notes TEXT,
      source TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS calendar_shifts (
      id TEXT PRIMARY KEY,
      shift_date TEXT NOT NULL,
      label TEXT NOT NULL,
      start_time TEXT,
      end_time TEXT,
      updated_at TEXT NOT NULL
    );
  `);
}
function timeLabel(start, end) {
  if (!start && !end) return null;
  if (start && end) return `${start}\u2013${end}`;
  return start || end;
}
async function readFamilyCalendar(db, range = "today") {
  await ensureFamilyCalendar(db);
  const today = todayInPt();
  const dates = rangeDates(today, range);
  const items = [];
  const events = await db.query("SELECT * FROM calendar_events ORDER BY start_date ASC, start_time ASC");
  for (const row of events) {
    const start = String(row.start_date);
    const end = row.end_date == null ? start : String(row.end_date);
    if (!overlapsRange(start, end, dates)) continue;
    items.push({
      id: `event:${row.id}`,
      date: dates.find((date) => date >= start && date <= end) ?? start,
      endDate: end,
      timeLabel: timeLabel(row.start_time == null ? null : String(row.start_time), row.end_time == null ? null : String(row.end_time)),
      title: String(row.title),
      category: "calendar",
      detail: String(row.notes ?? "Google Calendar")
    });
  }
  const syncedShifts = await db.query("SELECT * FROM calendar_shifts ORDER BY shift_date ASC");
  const shiftDates = new Set(syncedShifts.map((row) => String(row.shift_date)));
  for (const row of syncedShifts) {
    const date = String(row.shift_date);
    if (!dates.includes(date)) continue;
    items.push({
      id: `shift:${row.id}`,
      date,
      endDate: date,
      timeLabel: timeLabel(row.start_time == null ? null : String(row.start_time), row.end_time == null ? null : String(row.end_time)),
      title: String(row.label),
      category: "shift",
      detail: "Bruce shift"
    });
  }
  if (syncedShifts.length === 0) {
    for (const date of dates) {
      if (!isShiftDay(date)) continue;
      items.push({
        id: `shift-pattern:${date}`,
        date,
        endDate: date,
        timeLabel: "24-hour shift",
        title: "Bruce 24-hour shift",
        category: "shift",
        detail: "Shift pattern until bots sync live blocks"
      });
    }
  } else {
    void shiftDates;
  }
  const meals = await readMealPlan(db, today, 6);
  for (const day of meals.days) {
    if (!dates.includes(day.date)) continue;
    for (const meal of day.meals) {
      items.push({
        id: `meal:${meal.id}`,
        date: day.date,
        endDate: day.date,
        timeLabel: meal.slot,
        title: meal.title,
        category: "meal",
        detail: "Meal plan"
      });
    }
  }
  const maintenance = await readTodosMaintenance(db);
  for (const todo of maintenance.todos) {
    if (todo.status === "done" || todo.maintenanceBadge || !todo.dueDate) continue;
    if (todo.snoozedUntil && todo.snoozedUntil > today) continue;
    const overdue = todo.dueDate < today;
    if (!dates.includes(todo.dueDate) && !(dates.includes(today) && overdue)) continue;
    items.push({
      id: `todo:${todo.id}`,
      date: overdue ? today : todo.dueDate,
      endDate: overdue ? today : todo.dueDate,
      timeLabel: null,
      title: todo.title,
      category: "todo",
      detail: overdue ? `Overdue to-do \xB7 was due ${todo.dueDate}` : `To-do \xB7 ${todo.ownerId}`
    });
  }
  for (const item of maintenance.maintenance) {
    if (item.status !== "active" || !dates.includes(item.nextDueDate)) continue;
    items.push({
      id: `maintenance:${item.id}`,
      date: item.nextDueDate,
      endDate: item.nextDueDate,
      timeLabel: null,
      title: `${item.assetName}: ${item.task}`,
      category: "maintenance",
      detail: `Due maintenance \xB7 ${item.assignedTo}`
    });
  }
  const health = await readHealthcare(db);
  const showOverdue = dates.includes(today);
  for (const visit of health.visits) {
    if (!visit.nextDueDate) continue;
    const overdue = visit.nextDueDate < today;
    if (!dates.includes(visit.nextDueDate) && !(showOverdue && overdue)) continue;
    items.push({
      id: `healthcare:${visit.id}`,
      date: overdue ? today : visit.nextDueDate,
      endDate: overdue ? today : visit.nextDueDate,
      timeLabel: null,
      title: `${visit.personName}: ${visit.title}`,
      category: "healthcare",
      detail: overdue ? `Overdue healthcare \xB7 was due ${visit.nextDueDate}` : "Healthcare appointment"
    });
  }
  for (const vaccine of health.vaccines) {
    if (vaccine.status === "completed" || !vaccine.plannedTargetDate) continue;
    const overdue = vaccine.plannedTargetDate < today;
    if (!dates.includes(vaccine.plannedTargetDate) && !(showOverdue && overdue)) continue;
    items.push({
      id: `vaccine:${vaccine.id}`,
      date: overdue ? today : vaccine.plannedTargetDate,
      endDate: overdue ? today : vaccine.plannedTargetDate,
      timeLabel: null,
      title: `${vaccine.personName}: ${vaccine.vaccine}`,
      category: "healthcare",
      detail: overdue ? `Overdue vaccine \xB7 was due ${vaccine.plannedTargetDate}` : "Planned vaccine dose"
    });
  }
  const trips = await readTrips(db);
  for (const trip of trips.booked) {
    if (!overlapsRange(trip.startDate, trip.endDate, dates)) continue;
    items.push({
      id: `trip:${trip.id}`,
      date: dates.find((date) => trip.startDate && trip.endDate && date >= trip.startDate && date <= trip.endDate) ?? trip.startDate ?? dates[0],
      endDate: trip.endDate,
      timeLabel: null,
      title: trip.title,
      category: "trip",
      detail: trip.status === "booked" ? "Booked trip" : "Trip in the works"
    });
  }
  const rank = { shift: 0, calendar: 1, meal: 2, todo: 3, maintenance: 4, trip: 5, healthcare: 6 };
  const seen = /* @__PURE__ */ new Set();
  const unique = items.filter((item) => {
    const key = `${item.date}|${item.timeLabel ?? ""}|${item.title}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  unique.sort((a, b) => a.date.localeCompare(b.date) || rank[a.category] - rank[b.category] || (a.timeLabel ?? "").localeCompare(b.timeLabel ?? "") || a.title.localeCompare(b.title));
  const focusDate = dates[0] ?? today;
  return {
    today,
    range,
    dates,
    googleUrl: range === "week" ? googleCalendarWeekUrl(focusDate) : googleCalendarDayUrl(focusDate),
    syncLabel: events.length === 0 ? "Google Calendar cache awaiting Boss Bot or Chief Bot sync" : null,
    items: unique
  };
}
async function syncCalendarEvents(db, actor, input) {
  await ensureFamilyCalendar(db);
  const events = Array.isArray(input.events) ? input.events : [];
  if (input.replace === true) await db.run("DELETE FROM calendar_events");
  const at = nowIso();
  for (const raw of events) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw;
    const title = cleanText6(row.title, 120);
    const startDate = dateOf3(row.startDate ?? row.date);
    if (!title || !startDate) continue;
    const id = cleanText6(row.id, 80) || uuid();
    const existing = await db.queryOne("SELECT id FROM calendar_events WHERE id = ?", [id]);
    const values = [
      title,
      startDate,
      dateOf3(row.endDate) ?? startDate,
      cleanText6(row.startTime, 16) || null,
      cleanText6(row.endTime, 16) || null,
      cleanText6(row.notes, 240),
      "google",
      at,
      id
    ];
    if (existing) {
      await db.run(
        "UPDATE calendar_events SET title = ?, start_date = ?, end_date = ?, start_time = ?, end_time = ?, notes = ?, source = ?, updated_at = ? WHERE id = ?",
        values
      );
    } else {
      await db.run(
        "INSERT INTO calendar_events (title, start_date, end_date, start_time, end_time, notes, source, updated_at, id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        values
      );
    }
  }
  await writeAudit(db, {
    actor: actor.kind === "person" ? personActor(actor.personId) : actor,
    action: "update",
    entityType: "calendar_cache",
    entityId: "events",
    via: actor.kind === "bot" ? "bot" : "web",
    summary: `${actorLabel(actor)} synced Google Calendar events`
  });
  return readFamilyCalendar(db, rangeOf(typeof input.range === "string" ? input.range : null));
}
async function syncCalendarShifts(db, actor, input) {
  await ensureFamilyCalendar(db);
  const shifts = Array.isArray(input.shifts) ? input.shifts : [];
  if (input.replace === true) await db.run("DELETE FROM calendar_shifts");
  const at = nowIso();
  for (const raw of shifts) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw;
    const date = dateOf3(row.date ?? row.shiftDate);
    if (!date) continue;
    const id = cleanText6(row.id, 80) || `shift-${date}`;
    const existing = await db.queryOne("SELECT id FROM calendar_shifts WHERE id = ?", [id]);
    const values = [date, cleanText6(row.label, 80) || "Bruce 24-hour shift", cleanText6(row.startTime, 16) || null, cleanText6(row.endTime, 16) || null, at, id];
    if (existing) {
      await db.run("UPDATE calendar_shifts SET shift_date = ?, label = ?, start_time = ?, end_time = ?, updated_at = ? WHERE id = ?", values);
    } else {
      await db.run("INSERT INTO calendar_shifts (shift_date, label, start_time, end_time, updated_at, id) VALUES (?, ?, ?, ?, ?, ?)", values);
    }
  }
  await writeAudit(db, {
    actor: actor.kind === "person" ? personActor(actor.personId) : actor,
    action: "update",
    entityType: "calendar_cache",
    entityId: "shifts",
    via: actor.kind === "bot" ? "bot" : "web",
    summary: `${actorLabel(actor)} synced Bruce shift blocks`
  });
  return readFamilyCalendar(db, rangeOf(typeof input.range === "string" ? input.range : null));
}
function pathOf6(req) {
  return ((req.url || "/").split("?")[0] || "/").replace(/\/+$/, "") || "/";
}
async function handleFamilyCalendar(req, res, db) {
  await ensureFamilyCalendar(db);
  const url = pathOf6(req).replace(/^\/api\/v1/, "/api");
  const method = req.method || "GET";
  const raw = method === "GET" ? "" : await readModuleBody(req);
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS6);
  if (!actor) return;
  const query = new URL(req.url || "/", "http://local").searchParams;
  if (url === "/api/calendar" && method === "GET") {
    json(res, 200, await readFamilyCalendar(db, rangeOf(query.get("range"))));
    return;
  }
  if ((url === "/api/calendar/events" || url === "/api/calendar/sync" || url === "/api/sync/calendar") && (method === "PUT" || method === "POST")) {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const synced = await syncCalendarEvents(db, actor, body);
    const { bumpLiveUpdated: bumpLiveUpdated2 } = await Promise.resolve().then(() => (init_live_snapshot2(), live_snapshot_exports));
    await bumpLiveUpdated2(db);
    json(res, 200, synced);
    return;
  }
  if (url === "/api/calendar/shifts" && (method === "PUT" || method === "POST")) {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    const synced = await syncCalendarShifts(db, actor, body);
    const { bumpLiveUpdated: bumpLiveUpdated2 } = await Promise.resolve().then(() => (init_live_snapshot2(), live_snapshot_exports));
    await bumpLiveUpdated2(db);
    json(res, 200, synced);
    return;
  }
  json(res, 404, { error: "not_found" });
}
var BOT_WRITERS6;
var init_family_calendar2 = __esm({
  "backend/src/family-calendar.ts"() {
    init_family_calendar();
    init_trips();
    init_audit();
    init_auth();
    init_healthcare2();
    init_maintenance2();
    init_meals();
    init_module_auth();
    init_trips2();
    init_util();
    BOT_WRITERS6 = /* @__PURE__ */ new Set(["chief-bot", "summer-boss-bot", "cal"]);
  }
});

// backend/src/live-snapshot.ts
var live_snapshot_exports = {};
__export(live_snapshot_exports, {
  applyLiveSnapshot: () => applyLiveSnapshot,
  bumpLiveUpdated: () => bumpLiveUpdated,
  ensureLiveSnapshot: () => ensureLiveSnapshot,
  handleLiveStatus: () => handleLiveStatus,
  readLiveSnapshotFile: () => readLiveSnapshotFile,
  readLiveStatus: () => readLiveStatus
});
function readLiveSnapshotFile() {
  return SNAPSHOT;
}
async function ensureLiveSnapshot(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS live_snapshot_state (
      id TEXT PRIMARY KEY,
      file_updated_at TEXT NOT NULL,
      display_updated_at TEXT NOT NULL,
      goals TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);
}
async function writeState(db, fileUpdatedAt, displayUpdatedAt, goals) {
  const existing = await db.queryOne("SELECT id FROM live_snapshot_state WHERE id = ?", ["current"]);
  const at = nowIso();
  if (existing) {
    await db.run(
      "UPDATE live_snapshot_state SET file_updated_at = ?, display_updated_at = ?, goals = ?, applied_at = ? WHERE id = ?",
      [fileUpdatedAt, displayUpdatedAt, jsonParam(db, goals), at, "current"]
    );
    return;
  }
  await db.run(
    "INSERT INTO live_snapshot_state (id, file_updated_at, display_updated_at, goals, applied_at) VALUES (?, ?, ?, ?, ?)",
    ["current", fileUpdatedAt, displayUpdatedAt, jsonParam(db, goals), at]
  );
}
async function applyCalendar(db, snapshot) {
  await ensureFamilyCalendar(db);
  const at = nowIso();
  const windowStart = snapshot.updatedAt.slice(0, 10);
  const windowDates = snapshot.calendar.events.filter((event) => event.date >= windowStart).map((event) => event.date);
  if (windowDates.length) {
    const start = windowDates.reduce((min, date) => date < min ? date : min);
    const end = snapshot.calendar.events.filter((event) => event.date >= windowStart).map((event) => event.endDate ?? event.date).reduce((max, date) => date > max ? date : max);
    await db.run(
      "DELETE FROM calendar_events WHERE source IN ('seed', 'snapshot') AND start_date >= ? AND start_date <= ?",
      [start, end]
    );
  }
  for (const event of snapshot.calendar.events) {
    const existing = await db.queryOne("SELECT id FROM calendar_events WHERE id = ?", [event.id]);
    const values = [event.title, event.date, event.endDate ?? event.date, event.startTime, event.endTime, event.notes ?? "", "snapshot", at, event.id];
    if (existing) {
      await db.run(
        "UPDATE calendar_events SET title = ?, start_date = ?, end_date = ?, start_time = ?, end_time = ?, notes = ?, source = ?, updated_at = ? WHERE id = ?",
        values
      );
    } else {
      await db.run(
        "INSERT INTO calendar_events (title, start_date, end_date, start_time, end_time, notes, source, updated_at, id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        values
      );
    }
  }
  for (const shift of snapshot.calendar.shifts) {
    const existing = await db.queryOne("SELECT id FROM calendar_shifts WHERE id = ?", [shift.id]);
    const values = [shift.date, shift.label, shift.startTime, shift.endTime, at, shift.id];
    if (existing) {
      await db.run("UPDATE calendar_shifts SET shift_date = ?, label = ?, start_time = ?, end_time = ?, updated_at = ? WHERE id = ?", values);
    } else {
      await db.run("INSERT INTO calendar_shifts (shift_date, label, start_time, end_time, updated_at, id) VALUES (?, ?, ?, ?, ?, ?)", values);
    }
  }
}
async function applyMeals(db, snapshot) {
  await ensureMeals(db);
  const at = nowIso();
  for (const recipe of snapshot.meals.recipes) {
    const existing = await db.queryOne("SELECT id FROM meal_recipes WHERE id = ?", [recipe.id]);
    const values = [
      recipe.title,
      recipe.prepMinutes,
      recipe.cookMinutes,
      recipe.servings,
      jsonParam(db, recipe.ingredients),
      jsonParam(db, recipe.steps),
      recipe.sourceUrl,
      at,
      recipe.id
    ];
    if (existing) {
      await db.run(
        "UPDATE meal_recipes SET title = ?, prep_minutes = ?, cook_minutes = ?, servings = ?, ingredients = ?, steps = ?, source_url = ?, updated_at = ? WHERE id = ?",
        values
      );
    } else {
      await db.run(
        `INSERT INTO meal_recipes (title, prep_minutes, cook_minutes, servings, ingredients, steps, source_url, created_at, updated_at, id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [recipe.title, recipe.prepMinutes, recipe.cookMinutes, recipe.servings, jsonParam(db, recipe.ingredients), jsonParam(db, recipe.steps), recipe.sourceUrl, at, at, recipe.id]
      );
    }
  }
  for (const meal of snapshot.meals.entries) {
    const existing = await db.queryOne("SELECT id FROM meal_plan_entries WHERE id = ?", [meal.id]);
    if (existing) {
      await db.run(
        "UPDATE meal_plan_entries SET plan_date = ?, slot = ?, title = ?, notes = ?, recipe_id = ?, updated_at = ?, deleted_at = NULL WHERE id = ?",
        [meal.date, meal.slot, meal.title, meal.notes, meal.recipeId, at, meal.id]
      );
      continue;
    }
    const dinner = await db.queryOne(
      "SELECT id FROM meal_plan_entries WHERE plan_date = ? AND slot = ? AND deleted_at IS NULL",
      [meal.date, meal.slot]
    );
    if (dinner) {
      await db.run("UPDATE meal_plan_entries SET title = ?, notes = ?, recipe_id = ?, updated_at = ? WHERE id = ?", [
        meal.title,
        meal.notes,
        meal.recipeId,
        at,
        dinner.id
      ]);
      continue;
    }
    await db.run(
      `INSERT INTO meal_plan_entries (id, plan_date, slot, title, notes, kcal, protein, fat, carbs, recipe_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?, ?)`,
      [meal.id, meal.date, meal.slot, meal.title, meal.notes, meal.recipeId, at, at]
    );
  }
}
async function applyMoney(db, snapshot) {
  await ensureFinance(db);
  const parsed = parseFinanceSnapshot(snapshot.money);
  if (!parsed) return;
  const next = {
    ...parsed,
    accounts: snapshot.money.accounts,
    updatedAt: snapshot.updatedAt,
    updatedBy: "snapshot"
  };
  await db.run("UPDATE finance_snapshots SET month = ?, payload = ?, updated_at = ?, updated_by = ? WHERE id = ?", [
    next.month,
    jsonParam(db, next),
    next.updatedAt,
    next.updatedBy,
    "current"
  ]);
}
async function applyLiveSnapshot(db, snapshot = SNAPSHOT) {
  await ensureLiveSnapshot(db);
  const current = await db.queryOne("SELECT file_updated_at FROM live_snapshot_state WHERE id = ?", ["current"]);
  if (current && current.file_updated_at >= snapshot.updatedAt) return false;
  await applyCalendar(db, snapshot);
  await applyMeals(db, snapshot);
  await applyMoney(db, snapshot);
  await writeState(db, snapshot.updatedAt, snapshot.updatedAt, snapshot.money.goals ?? []);
  return true;
}
async function bumpLiveUpdated(db) {
  await ensureLiveSnapshot(db);
  const current = await db.queryOne("SELECT file_updated_at, goals FROM live_snapshot_state WHERE id = ?", ["current"]);
  const at = nowIso();
  if (!current) {
    await writeState(db, SNAPSHOT.updatedAt, at, SNAPSHOT.money.goals ?? []);
    return;
  }
  await db.run("UPDATE live_snapshot_state SET display_updated_at = ?, applied_at = ? WHERE id = ?", [at, at, "current"]);
}
async function readLiveStatus(db) {
  await applyLiveSnapshot(db);
  const row = await db.queryOne("SELECT display_updated_at, goals FROM live_snapshot_state WHERE id = ?", ["current"]);
  return {
    updatedAt: row?.display_updated_at ?? SNAPSHOT.updatedAt,
    goals: parseJson(row?.goals, SNAPSHOT.money.goals ?? [])
  };
}
async function handleLiveStatus(req, res, db) {
  const person = await requireMember(req, res);
  if (!person) return;
  json(res, 200, await readLiveStatus(db));
}
var SNAPSHOT;
var init_live_snapshot2 = __esm({
  "backend/src/live-snapshot.ts"() {
    init_live_snapshot();
    init_auth();
    init_db();
    init_family_calendar2();
    init_finance();
    init_meals();
    init_util();
    SNAPSHOT = live_snapshot_default;
  }
});

// backend/src/finance.ts
function finite2(value) {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) < 1e9 ? value : null;
}
function category(value) {
  if (!value || typeof value !== "object") return null;
  const row = value;
  const name = typeof row.name === "string" ? row.name.trim() : "";
  const actual = finite2(row.actual);
  const plan = finite2(row.plan);
  const remaining = finite2(row.remaining);
  if (!name || name.length > 80 || actual == null || plan == null || remaining == null) return null;
  const next = { name, actual, plan, remaining, watch: row.watch === true };
  const rollover = row.rollover == null ? void 0 : finite2(row.rollover);
  const available = row.available == null ? void 0 : finite2(row.available);
  if (row.rollover != null && rollover == null) return null;
  if (row.available != null && available == null) return null;
  if (rollover != null) next.rollover = rollover;
  if (available != null) next.available = available;
  return next;
}
function parseFinanceSnapshot(value) {
  if (!value || typeof value !== "object") return null;
  const body = value;
  if (!/^\d{4}-\d{2}$/.test(String(body.month ?? ""))) return null;
  if (typeof body.monthLabel !== "string" || body.monthLabel.length > 40) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.asOf ?? ""))) return null;
  const day = finite2(body.day);
  const daysInMonth = finite2(body.daysInMonth);
  if (day == null || daysInMonth == null || day < 1 || day > 31 || daysInMonth < 28 || daysInMonth > 31 || day > daysInMonth) return null;
  if (!Array.isArray(body.groups) || body.groups.length !== 2) return null;
  const groups = [];
  for (const groupValue of body.groups) {
    if (!groupValue || typeof groupValue !== "object") return null;
    const group = groupValue;
    if (group.id !== "fixed" && group.id !== "guilt-free") return null;
    if (typeof group.title !== "string" || group.title.length > 40) return null;
    const actual = finite2(group.actual);
    const plan = finite2(group.plan);
    const remaining = finite2(group.remaining);
    if (actual == null || plan == null || remaining == null) return null;
    if (group.status !== "under" && group.status !== "over") return null;
    if (!Array.isArray(group.categories) || group.categories.length > 40) return null;
    const categories = group.categories.map(category);
    if (categories.some((item) => item == null)) return null;
    const next = {
      id: group.id,
      title: group.title,
      actual,
      plan,
      remaining,
      status: group.status,
      categories
    };
    const rollover = group.rollover == null ? void 0 : finite2(group.rollover);
    const available = group.available == null ? void 0 : finite2(group.available);
    if (group.rollover != null && rollover == null) return null;
    if (group.available != null && available == null) return null;
    if (rollover != null) next.rollover = rollover;
    if (available != null) next.available = available;
    groups.push(next);
  }
  if (groups[0]?.id !== "fixed" || groups[1]?.id !== "guilt-free") return null;
  const card = body.creditCard;
  if (!card || typeof card !== "object") return null;
  const credit = card;
  const balance = finite2(credit.balance);
  if (balance == null || typeof credit.account !== "string" || credit.account.length > 80 || typeof credit.mask !== "string" || !/^\d{4}$/.test(credit.mask) || typeof credit.institution !== "string" || credit.institution.length > 80 || typeof credit.ownership !== "string" || credit.ownership.length > 40 || typeof credit.lastSyncedAt !== "string" || Number.isNaN(Date.parse(credit.lastSyncedAt))) {
    return null;
  }
  return {
    month: String(body.month),
    monthLabel: body.monthLabel,
    asOf: String(body.asOf),
    day,
    daysInMonth,
    source: "monarch",
    groups,
    creditCard: {
      account: credit.account,
      mask: credit.mask,
      institution: credit.institution,
      ownership: credit.ownership,
      balance,
      lastSyncedAt: credit.lastSyncedAt
    },
    updatedAt: nowIso(),
    updatedBy: "pending"
  };
}
async function ensureFinance(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS finance_snapshots (
      id TEXT PRIMARY KEY,
      month TEXT NOT NULL,
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );
  `);
  const existing = await db.queryOne("SELECT payload FROM finance_snapshots WHERE id = ?", ["current"]);
  if (existing) {
    const current = parseJson(existing.payload, {});
    if (!current.asOf || current.asOf < "2026-12-29") {
      await db.run("UPDATE finance_snapshots SET month = ?, payload = ?, updated_at = ?, updated_by = ? WHERE id = ?", [
        DECEMBER_2026_SNAPSHOT.month,
        jsonParam(db, DECEMBER_2026_SNAPSHOT),
        DECEMBER_2026_SNAPSHOT.updatedAt,
        DECEMBER_2026_SNAPSHOT.updatedBy,
        "current"
      ]);
    }
    return;
  }
  await db.run("INSERT INTO finance_snapshots (id, month, payload, updated_at, updated_by) VALUES (?, ?, ?, ?, ?)", [
    "current",
    DECEMBER_2026_SNAPSHOT.month,
    jsonParam(db, DECEMBER_2026_SNAPSHOT),
    DECEMBER_2026_SNAPSHOT.updatedAt,
    DECEMBER_2026_SNAPSHOT.updatedBy
  ]);
}
async function readFinance(db) {
  await ensureFinance(db);
  const row = await db.queryOne("SELECT payload FROM finance_snapshots WHERE id = ?", ["current"]);
  return parseJson(row?.payload, DECEMBER_2026_SNAPSHOT);
}
async function saveFinance(db, snapshot, updatedBy) {
  const next = { ...snapshot, updatedAt: nowIso(), updatedBy };
  await db.run(
    "UPDATE finance_snapshots SET month = ?, payload = ?, updated_at = ?, updated_by = ? WHERE id = ?",
    [next.month, jsonParam(db, next), next.updatedAt, updatedBy, "current"]
  );
  return next;
}
function headerMap2(req) {
  const out = {};
  for (const [key, value] of Object.entries(req.headers)) {
    out[key.toLowerCase()] = Array.isArray(value) ? value[0] : value;
  }
  return out;
}
async function handleFinance(req, res, db) {
  await ensureFinance(db);
  if (req.method === "GET") {
    const person = await requireMember(req, res);
    if (!person) return;
    json(res, 200, await readFinance(db));
    return;
  }
  if (req.method !== "POST") {
    json(res, 405, { error: "method_not_allowed" });
    return;
  }
  const raw = (await readRaw(req)).toString("utf8");
  const headers = headerMap2(req);
  let updatedBy = "";
  let actor = null;
  if (headers["x-opsal-bot-id"]) {
    const verified = await verifyBotRequest(db, headers, raw);
    if ("error" in verified) {
      json(res, verified.status, { error: verified.error });
      return;
    }
    if (!BOT_WRITERS7.has(verified.botId)) {
      json(res, 403, { error: "forbidden" });
      return;
    }
    updatedBy = verified.botId;
    actor = { kind: "bot", botId: verified.botId };
  } else {
    const person = await verifiedMember(req) ?? await requireMember(req, res);
    if (!person) return;
    updatedBy = person;
    actor = { kind: "person", personId: person };
  }
  let parsed;
  try {
    parsed = raw ? JSON.parse(raw) : {};
  } catch {
    json(res, 400, { error: "invalid_snapshot" });
    return;
  }
  const snapshot = parseFinanceSnapshot(parsed);
  if (!snapshot) {
    json(res, 400, { error: "invalid_snapshot" });
    return;
  }
  const saved = await saveFinance(db, snapshot, updatedBy);
  const { bumpLiveUpdated: bumpLiveUpdated2 } = await Promise.resolve().then(() => (init_live_snapshot2(), live_snapshot_exports));
  await bumpLiveUpdated2(db);
  await writeAudit(db, {
    actor: actor.kind === "person" ? personActor(actor.personId) : actor,
    action: "update",
    entityType: "finance_snapshot",
    entityId: saved.month,
    moduleSlot: "finance",
    via: actor.kind === "bot" ? "bot" : "web",
    after: { month: saved.month, updatedBy },
    summary: `Updated the ${saved.monthLabel} money snapshot`
  });
  json(res, 200, saved);
}
var BOT_WRITERS7, DECEMBER_2026_SNAPSHOT;
var init_finance = __esm({
  "backend/src/finance.ts"() {
    init_audit();
    init_auth();
    init_db();
    init_hub();
    init_util();
    BOT_WRITERS7 = /* @__PURE__ */ new Set(["ramit-bot", "chief-bot"]);
    DECEMBER_2026_SNAPSHOT = {
      month: "2026-12",
      monthLabel: "December 2026",
      asOf: "2026-12-29",
      day: 29,
      daysInMonth: 31,
      source: "monarch",
      groups: [
        {
          id: "fixed",
          title: "Fixed Costs",
          actual: 5908.41,
          plan: 6743,
          rollover: -440.13,
          available: 6301.87,
          remaining: 834.59,
          status: "under",
          categories: [
            { name: "Housing", actual: 2478.71, plan: 2478, remaining: -0.71 },
            { name: "Groceries", actual: 1655.94, plan: 1200, remaining: -455.94, watch: true },
            { name: "Down To Earth", actual: 935, plan: 720, remaining: -215, watch: true },
            { name: "Utilities", actual: 297.49, plan: 720, rollover: -272.16, available: 447.84, remaining: 150.35 },
            { name: "Transportation", actual: 191.92, plan: 400, remaining: 208.08 },
            { name: "Rental expense (garbage)", actual: 50.7, plan: 0, remaining: -50.7 },
            { name: "Rental Maintenance", actual: 38.97, plan: 0, remaining: -38.97 },
            { name: "Miscellaneous", actual: 11.98, plan: 140, remaining: 128.02 },
            { name: "Clothing", actual: 0, plan: 80, remaining: 80 },
            { name: "Phone", actual: 0, plan: 94, remaining: 94 },
            { name: "Subscriptions", actual: -31.21, plan: 200, rollover: -167.97, available: 32.03, remaining: 63.24 },
            { name: "Insurance", actual: -677.91, plan: 710, remaining: 1387.91 }
          ]
        },
        {
          id: "guilt-free",
          title: "Guilt-Free Spending",
          actual: 877.99,
          plan: 2210,
          remaining: 1332.01,
          status: "under",
          categories: [
            { name: "Shopping", actual: 524.34, plan: 920, remaining: 395.66 },
            { name: "Dining Out", actual: 202.66, plan: 350, remaining: 147.34 },
            { name: "Personal AI subscriptions", actual: 90, plan: 0, remaining: -90 },
            { name: "Extracurricular", actual: 60.99, plan: 0, remaining: -60.99 },
            { name: "Travel & Vacation", actual: 0, plan: 720, remaining: 720 },
            { name: "Other", actual: 0, plan: 220, remaining: 220 }
          ]
        }
      ],
      creditCard: {
        account: "Costco Anywhere Visa\xAE Card by Citi",
        mask: "2713",
        institution: "Citibank Online",
        ownership: "Joint",
        balance: 6312.46,
        lastSyncedAt: "2026-12-29T00:00:00Z"
      },
      accounts: [
        { id: "checking", name: "Main Checking", mask: "7780", institution: "First Tech", balance: 5336.07 },
        { id: "savings", name: "Main Savings", mask: "7723", institution: "First Tech", balance: 5 },
        { id: "rental", name: "Rental Account", mask: "1782", institution: "First Tech", balance: 6360.48 },
        { id: "visa", name: "Credit Card", mask: "2713", institution: "Citi", balance: 6312.46 }
      ],
      updatedAt: "2026-12-29T00:00:00Z",
      updatedBy: "monarch"
    };
  }
});

// server/hosted-api.ts
import { Readable } from "node:stream";

// backend/src/api.ts
init_auth_roles();

// shared/module-registry.ts
var MODULE_SLOT_IDS = [
  "goals",
  "finance",
  "homeschool",
  "todos",
  "groceries",
  "meals",
  "purchases",
  "vacation",
  "retirement",
  "healthcare"
];
var BOTH = ["bruce", "summer"];
function perms(botWriters) {
  return { view: BOTH, update: BOTH, configure: BOTH, botWriters };
}
var MODULE_REGISTRY = {
  goals: {
    id: "goals",
    title: "Goals & Horizon",
    description: "Family goals, countdowns, and registration/planning deadlines.",
    status: "empty",
    boardOrder: 1,
    suggestedFillPhase: 5,
    visual: { icon: "\u{1F3AF}", theme: "sunset", railLabel: "Goals", emptyStateCopy: "Big goals will live here. Slot reserved." },
    permissions: perms(["chief-bot", "summer-boss-bot", "cal"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/goals",
    migratesFromDecks: ["horizon"],
    currentSourceOfTruth: ["Opsal Family Mission Control (Horizon Countdowns deck)"],
    emitsEvents: ["goal.deadline_approaching"],
    acceptsEvents: ["goal.updated"],
    manifestVersion: 1
  },
  finance: {
    id: "finance",
    title: "Finance & Money Ladder",
    description: "Conscious Spending Plan, Monarch check-ins, budget lines, sinking funds.",
    status: "live",
    boardOrder: 2,
    suggestedFillPhase: 4,
    visual: { icon: "\u{1FA9C}", theme: "emerald", railLabel: "Money", emptyStateCopy: "The money ladder climbs here. Slot reserved." },
    permissions: perms(["ramit-bot", "cal", "chief-bot"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/finance",
    migratesFromDecks: ["money"],
    currentSourceOfTruth: ["Monarch Money", "Opsal Family Mission Control (Money Ladder deck)"],
    emitsEvents: ["finance.budget_line_changed"],
    acceptsEvents: ["finance.checkin_ready"],
    manifestVersion: 1
  },
  homeschool: {
    id: "homeschool",
    title: "Homeschool Studio",
    description: "Kids' lessons, printable sheets, and weekly homeschool rhythm.",
    status: "live",
    boardOrder: 3,
    suggestedFillPhase: 6,
    visual: { icon: "\u{1F3A8}", theme: "sky", railLabel: "Studio", emptyStateCopy: "Learning adventures land here. Slot reserved." },
    permissions: perms(["homeschool-bot", "summer-boss-bot", "chief-bot"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/homeschool",
    migratesFromDecks: ["school"],
    currentSourceOfTruth: ["Summer's Homeschool 2026 Google Drive folder"],
    emitsEvents: ["homeschool.week_planned"],
    acceptsEvents: ["homeschool.sheets_ready"],
    manifestVersion: 1
  },
  todos: {
    id: "todos",
    title: "Family To-Do List",
    description: "Shared family to-dos plus home and asset maintenance that surfaces when due.",
    status: "live",
    boardOrder: 4,
    suggestedFillPhase: 1,
    visual: { icon: "\u2705", theme: "coral", railLabel: "Wins", emptyStateCopy: "Today's doable wins show up here." },
    permissions: perms(["chief-bot", "summer-boss-bot", "cal", "mark", "maintenance"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/todos",
    migratesFromDecks: ["wins"],
    currentSourceOfTruth: ["Shared Google Sheet (Family To-Do List)", "Opsal Family Mission Control (Doable Wins deck)"],
    emitsEvents: ["todo.created", "todo.updated", "todo.completed", "todo.tagged"],
    acceptsEvents: ["todo.status_updated", "todo.suggested"],
    manifestVersion: 1
  },
  groceries: {
    id: "groceries",
    title: "Grocery List",
    description: "Standalone grocery list grouped by store tag, with delivery or pickup per store.",
    status: "live",
    boardOrder: 5,
    suggestedFillPhase: 2,
    visual: { icon: "\u{1F6D2}", theme: "amber", railLabel: "Grocery", emptyStateCopy: "Add the next grocery run here." },
    permissions: perms(["summer-boss-bot", "chief-bot", "meal-bot", "cal"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/groceries",
    migratesFromDecks: [],
    currentSourceOfTruth: ["Opsal Family App grocery list"],
    emitsEvents: ["grocery.list_ready"],
    acceptsEvents: ["grocery.order_status"],
    manifestVersion: 1
  },
  meals: {
    id: "meals",
    title: "Meal Planning",
    description: "Today's meals, MacroFactor targets, saved recipes, and a cooking view.",
    status: "live",
    boardOrder: 6,
    suggestedFillPhase: 2,
    visual: { icon: "\u{1F37D}\uFE0F", theme: "sunset", railLabel: "Meals", emptyStateCopy: "Today's meals land here." },
    permissions: perms(["meal-bot", "summer-boss-bot", "chief-bot", "cal"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/meals",
    migratesFromDecks: ["meals"],
    currentSourceOfTruth: ["Opsal Family App meal plan", "MacroFactor"],
    emitsEvents: ["meal.plan_day_due"],
    acceptsEvents: ["meal.plan_updated"],
    manifestVersion: 1
  },
  purchases: {
    id: "purchases",
    title: "Buy & Sell",
    description: "MarkBot searches, found deals, sale listings, and price/pickup approvals.",
    status: "live",
    boardOrder: 7,
    suggestedFillPhase: 3,
    visual: { icon: "\u{1F3F7}\uFE0F", theme: "violet", railLabel: "Buy/Sell", emptyStateCopy: "Buy and sell quests appear here. Slot reserved." },
    permissions: perms(["mark", "chief-bot", "summer-boss-bot"]),
    notifications: { defaultChannel: "bot_updates", respectQuietHours: true },
    deepLink: "opsalfamily://module/purchases",
    migratesFromDecks: ["horizon"],
    currentSourceOfTruth: ["Shared Google Sheet (Family To-Do List, Purchase Goals)"],
    emitsEvents: ["purchase.sell_requested", "purchase.buy_requested", "purchase.research_requested"],
    acceptsEvents: ["listing.drafted", "listing.posted", "listing.sold", "purchase.status_updated"],
    manifestVersion: 1
  },
  vacation: {
    id: "vacation",
    title: "Trips & Experiences",
    description: "Six-month lookahead, yearly ambitions, travel budget, and weekly trip suggestions.",
    status: "live",
    boardOrder: 8,
    suggestedFillPhase: 7,
    visual: { icon: "\u{1F690}", theme: "teal", railLabel: "Trips", emptyStateCopy: "Trip maps unfold here. Slot reserved." },
    permissions: perms(["vacation-planner", "cal", "chief-bot"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/vacation",
    migratesFromDecks: ["horizon"],
    currentSourceOfTruth: ["Shared Google Calendar"],
    emitsEvents: ["trip.planning_started"],
    acceptsEvents: ["trip.itinerary_ready"],
    manifestVersion: 1
  },
  retirement: {
    id: "retirement",
    title: "Freedom",
    description: "Calm retirement and financial independence check-in, separate from Goals.",
    status: "live",
    boardOrder: 9,
    suggestedFillPhase: 8,
    visual: { icon: "\u{1F305}", theme: "indigo", railLabel: "Freedom", emptyStateCopy: "The long road to freedom is charted here. Slot reserved." },
    permissions: perms(["ramit-bot", "chief-bot", "summer-boss-bot"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/retirement",
    migratesFromDecks: ["money"],
    currentSourceOfTruth: ["Monarch Money", "Retirement planning reports"],
    emitsEvents: ["retirement.milestone_reached"],
    acceptsEvents: ["retirement.projection_updated"],
    manifestVersion: 1
  },
  healthcare: {
    id: "healthcare",
    title: "Family Healthcare Hub",
    description: "Health profiles, preventative care, custom vaccine plans, and insurance transition notes.",
    status: "live",
    boardOrder: 10,
    suggestedFillPhase: 9,
    visual: { icon: "\u{1FA7A}", theme: "violet", railLabel: "Health", emptyStateCopy: "Family health notes land here." },
    permissions: perms(["healthcare", "chief-bot", "summer-boss-bot"]),
    notifications: { defaultChannel: "gentle_nudge", respectQuietHours: true },
    deepLink: "opsalfamily://module/healthcare",
    migratesFromDecks: [],
    currentSourceOfTruth: ["Shared Google Drive Family Healthcare folder"],
    emitsEvents: ["health.visit_logged", "health.vaccine_updated"],
    acceptsEvents: ["health.appointment_needed"],
    manifestVersion: 1
  }
};
var MODULE_STUBS = Object.fromEntries(
  MODULE_SLOT_IDS.map((id) => [id, { manifest: MODULE_REGISTRY[id], stub: true }])
);
function isModuleSlotId(value) {
  return MODULE_SLOT_IDS.includes(value);
}

// backend/src/api.ts
init_auth();
init_audit();

// shared/bot-bridge.ts
var BOT_SOURCES = [
  { id: "chief-bot", displayName: "Chief Bot", owner: "bruce", status: "active", transport: "webhook_push", writableSlots: ["todos", "goals", "purchases", "vacation", "finance", "retirement", "groceries", "meals", "homeschool", "healthcare"], allowedEventTypes: ["brief.", "todo.", "goal.", "purchase.", "bot.", "grocery.", "meal.", "homeschool.", "retirement.", "health.", "calendar."], defaultAutonomy: "prep_and_show" },
  { id: "summer-boss-bot", displayName: "Summer's Boss Bot", owner: "summer", status: "active", transport: "webhook_push", writableSlots: ["todos", "goals", "homeschool", "purchases", "groceries", "meals", "vacation", "retirement", "healthcare"], allowedEventTypes: ["brief.", "todo.", "goal.", "homeschool.", "purchase.", "grocery.", "meal.", "trip.", "retirement.", "health.", "calendar."], defaultAutonomy: "prep_and_show", notes: "Summer has full admin authority; changes she relays can be applied without separate approval from Bruce." },
  { id: "cal", displayName: "Cal", owner: "family", status: "active", transport: "webhook_push", writableSlots: ["todos", "groceries", "meals", "goals", "finance", "vacation"], allowedEventTypes: ["brief.", "todo.", "grocery.", "meal.", "calendar."], defaultAutonomy: "prep_and_show", notes: "Shared calendar, household lists, and money coaching." },
  { id: "meal-bot", displayName: "Meal Bot", owner: "family", status: "active", transport: "webhook_push", writableSlots: ["groceries", "meals"], allowedEventTypes: ["brief.", "meal.", "grocery."], defaultAutonomy: "prep_and_show" },
  { id: "ramit-bot", displayName: "Ramit Bot", owner: "family", status: "active", transport: "webhook_push", writableSlots: ["finance", "retirement"], allowedEventTypes: ["brief.", "finance.", "retirement."], defaultAutonomy: "prep_and_show" },
  { id: "homeschool-bot", displayName: "Homeschool Bot", owner: "summer", status: "active", transport: "webhook_push", writableSlots: ["homeschool"], allowedEventTypes: ["brief.", "homeschool."], defaultAutonomy: "prep_and_show" },
  { id: "mark", displayName: "Mark", owner: "family", status: "active", transport: "webhook_push", writableSlots: ["todos", "purchases"], allowedEventTypes: ["brief.", "todo.", "purchase.", "listing."], defaultAutonomy: "prep_and_show", notes: "Buying and selling. Cannot read Summer's Boss Bot chats, so route its to-dos through the shared Family To-Do List." },
  { id: "scratch-pad", displayName: "Scratch Pad", owner: "bruce", status: "private", transport: "manual_relay", writableSlots: [], allowedEventTypes: ["idea.promoted"], defaultAutonomy: "always_ask", notes: 'Private riff space. Only emits idea.promoted after Bruce explicitly says "promote this"; then Bruce and Chief Bot decide together.' },
  { id: "vacation-planner", displayName: "Vacation Planner", owner: "family", status: "planned", transport: "webhook_push", writableSlots: ["vacation"], allowedEventTypes: ["brief.", "trip."], defaultAutonomy: "prep_and_show" },
  { id: "maintenance", displayName: "Maintenance", owner: "family", status: "active", transport: "webhook_push", writableSlots: ["todos"], allowedEventTypes: ["brief.", "maintenance.", "todo.", "calendar."], defaultAutonomy: "prep_and_show" },
  { id: "healthcare", displayName: "Healthcare", owner: "family", status: "planned", transport: "webhook_push", writableSlots: ["todos", "goals", "healthcare"], allowedEventTypes: ["brief.", "health.", "appointment."], defaultAutonomy: "always_ask" },
  { id: "call-bot", displayName: "Call Bot", owner: "family", status: "planned", transport: "webhook_push", writableSlots: ["todos"], allowedEventTypes: ["call.", "appointment."], defaultAutonomy: "always_ask", notes: "Places phone calls on the family's behalf; always human-approved before dialing." }
];
var DEFAULT_BRIEF_SCHEDULE = {
  timezone: "America/Los_Angeles",
  standupDeadline: "05:30",
  assembleAt: "05:45",
  publishBy: "06:00",
  expectedSpecialists: ["cal", "meal-bot", "ramit-bot", "homeschool-bot", "mark", "summer-boss-bot", "chief-bot"]
};

// backend/src/brief.ts
init_db();
init_push();
init_util();
var SECTION_TITLES = {
  today_top_wins: "Today's top wins",
  decisions_waiting: "Decisions waiting",
  approvals_pending: "Approvals pending",
  horizon_deadlines: "Horizon deadlines",
  meals_today: "Meals today",
  groceries: "Groceries",
  meals: "Meals",
  homeschool: "Homeschool",
  money: "Money",
  bot_status: "Bot status",
  calendar: "Calendar"
};
async function recordStandup(db, submission) {
  const existing = await db.queryOne("SELECT id FROM morning_brief_standups WHERE brief_date = ? AND bot_id = ?", [
    submission.briefDate,
    submission.botId
  ]);
  if (existing) {
    await db.run("UPDATE morning_brief_standups SET submission = ?, submitted_at = ? WHERE id = ?", [
      jsonParam(db, submission),
      submission.submittedAt || nowIso(),
      String(existing.id)
    ]);
  } else {
    await db.run("INSERT INTO morning_brief_standups (id, brief_date, bot_id, submission, submitted_at) VALUES (?, ?, ?, ?, ?)", [
      uuid(),
      submission.briefDate,
      submission.botId,
      jsonParam(db, submission),
      submission.submittedAt || nowIso()
    ]);
  }
  await assembleBrief(db, submission.briefDate);
}
async function assembleBrief(db, briefDate) {
  const standups = await db.query("SELECT * FROM morning_brief_standups WHERE brief_date = ?", [briefDate]);
  const received = standups.map((row) => String(row.bot_id));
  const missing = DEFAULT_BRIEF_SCHEDULE.expectedSpecialists.filter((id2) => !received.includes(id2));
  const buckets = /* @__PURE__ */ new Map();
  const shorts = [];
  for (const row of standups) {
    const submission = parseJson(row.submission, {
      botId: String(row.bot_id),
      briefDate,
      submittedAt: String(row.submitted_at),
      sections: {}
    });
    if (submission.shortSummary?.length) shorts.push(...submission.shortSummary.slice(0, 2));
    for (const [kind, items] of Object.entries(submission.sections ?? {})) {
      const bucket = buckets.get(kind) ?? { items: [], bots: /* @__PURE__ */ new Set() };
      bucket.items.push(...items ?? []);
      bucket.bots.add(submission.botId);
      buckets.set(kind, bucket);
    }
  }
  const pending = await db.query("SELECT id FROM bot_dispatches WHERE status = 'awaiting_approval'");
  if (pending.length) {
    const bucket = buckets.get("approvals_pending") ?? { items: [], bots: /* @__PURE__ */ new Set() };
    bucket.items.push({ title: `${pending.length} approval${pending.length === 1 ? "" : "s"} waiting`, deepLink: "opsalfamily://board" });
    buckets.set("approvals_pending", bucket);
  }
  const sections = [...buckets.entries()].map(([kind, bucket]) => ({
    kind,
    title: SECTION_TITLES[kind] ?? kind,
    items: bucket.items,
    contributedBy: [...bucket.bots]
  }));
  const shortText = (shorts.length ? shorts : ["Morning brief is collecting standups."]).slice(0, 5).join("\n");
  const voiceScript = `Good morning. ${shortText.replace(/\n/g, " ")} That's the 60-second family brief.`;
  const existing = await db.queryOne("SELECT * FROM morning_briefs WHERE brief_date = ?", [briefDate]);
  const id = existing ? String(existing.id) : uuid();
  const status = existing?.status === "published" ? "published" : "assembled";
  if (existing) {
    await db.run(
      `UPDATE morning_briefs SET status = ?, sections = ?, received_from = ?, missing_from = ?, short_text = ?, voice_script = ?, voice_status = ?, assembled_at = ? WHERE id = ?`,
      [
        status,
        jsonParam(db, sections),
        db.dialect === "sqlite" ? jsonParam(db, received) : `{${received.join(",")}}`,
        db.dialect === "sqlite" ? jsonParam(db, missing) : `{${missing.join(",")}}`,
        shortText,
        voiceScript,
        "ready",
        nowIso(),
        id
      ]
    );
  } else {
    await db.run(
      `INSERT INTO morning_briefs (id, brief_date, status, sections, received_from, missing_from, short_text, voice_script, voice_status, assembled_at, acknowledged_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?, ?)`,
      [
        id,
        briefDate,
        status,
        jsonParam(db, sections),
        db.dialect === "sqlite" ? jsonParam(db, received) : `{${received.join(",")}}`,
        db.dialect === "sqlite" ? jsonParam(db, missing) : `{${missing.join(",")}}`,
        shortText,
        voiceScript,
        nowIso(),
        db.dialect === "sqlite" ? "[]" : "{}"
      ]
    );
  }
  return await getBrief(db, briefDate);
}
async function getBrief(db, briefDate) {
  const row = await db.queryOne("SELECT * FROM morning_briefs WHERE brief_date = ?", [briefDate]);
  if (!row) return null;
  return {
    id: String(row.id),
    briefDate: String(row.brief_date),
    status: String(row.status),
    targetPublishLocalTime: "06:00",
    timezone: "America/Los_Angeles",
    sections: parseJson(row.sections, []),
    receivedFrom: asArray(row.received_from),
    missingFrom: asArray(row.missing_from),
    shortText: String(row.short_text ?? ""),
    voice: {
      script: String(row.voice_script ?? ""),
      audioUrl: row.voice_audio_url ? String(row.voice_audio_url) : void 0,
      durationSeconds: 60,
      status: row.voice_status ?? "pending"
    },
    assembledBy: { kind: "system", component: "scheduler" },
    publishedAt: row.published_at ? String(row.published_at) : void 0,
    acknowledgedBy: asArray(row.acknowledged_by)
  };
}
async function latestBrief(db) {
  const today = todayInPt();
  const assembled = await assembleBrief(db, today);
  if (assembled) return assembled;
  const row = await db.queryOne("SELECT brief_date FROM morning_briefs ORDER BY brief_date DESC LIMIT 1");
  return row ? getBrief(db, String(row.brief_date)) : null;
}
async function publishBrief(db, briefDate) {
  const brief = await getBrief(db, briefDate) ?? await assembleBrief(db, briefDate);
  await db.run("UPDATE morning_briefs SET status = 'published', published_at = ? WHERE brief_date = ?", [nowIso(), briefDate]);
  await dispatchPush(db, ["bruce", "summer"], {
    channel: "morning_brief",
    priority: "normal",
    title: "Morning Meeting Brief",
    body: brief.shortText.split("\n")[0] || "Your family brief is ready.",
    deepLink: `opsalfamily://brief/${briefDate}`
  });
  return await getBrief(db, briefDate);
}

// backend/src/api.ts
init_db();
init_buysell2();
init_finance();

// shared/freedom.ts
var EXAMPLE_FREEDOM_SNAPSHOT = {
  source: "example",
  asOf: "2026-12-22",
  investmentsAndAssetsUsd: 1e6,
  pensionCapitalEquivalentUsd: 5e5,
  coastFiTargetUsd: 12e5,
  fullFiTargetUsd: 25e5,
  tenYearTargetUsd: 25e5,
  retirementAge: 53,
  yearsRemaining: 10,
  spouseAlreadyRetired: true,
  currentYear: 2026,
  yearlyTargetUsd: 14e5,
  drawdownShare: 1,
  notes: "Example / Awaiting Ramit Bot Sync. These figures are placeholders, not live family finances.",
  updatedAt: "2026-12-22T00:00:00.000Z",
  updatedBy: "system"
};
function clamp01(value) {
  if (!Number.isFinite(value) || value < 0) return 0;
  return value;
}
function freedomPicture(snapshot) {
  const freedomCapitalUsd = snapshot.investmentsAndAssetsUsd + snapshot.pensionCapitalEquivalentUsd;
  const surplusUsd = Math.max(0, freedomCapitalUsd - snapshot.yearlyTargetUsd);
  const share = Math.min(1, Math.max(0, snapshot.drawdownShare));
  return {
    ...snapshot,
    freedomCapitalUsd,
    coastFiHit: freedomCapitalUsd >= snapshot.coastFiTargetUsd,
    fullFiHit: freedomCapitalUsd >= snapshot.fullFiTargetUsd,
    yearlyProgress: snapshot.yearlyTargetUsd > 0 ? clamp01(freedomCapitalUsd / snapshot.yearlyTargetUsd) : 0,
    tenYearProgress: snapshot.tenYearTargetUsd > 0 ? clamp01(freedomCapitalUsd / snapshot.tenYearTargetUsd) : 0,
    aheadOfYearlyTarget: surplusUsd > 0,
    surplusUsd,
    drawdownAvailableUsd: surplusUsd * share,
    exampleLabel: snapshot.source === "example" ? "Example / Awaiting Ramit Bot Sync" : null
  };
}

// backend/src/freedom.ts
init_audit();
init_auth();
init_db();
init_module_auth();
init_util();
var BOT_WRITERS8 = /* @__PURE__ */ new Set(["ramit-bot", "chief-bot", "summer-boss-bot"]);
function finite3(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}
function money3(value, fallback) {
  const next = finite3(value);
  return next == null || next < 0 ? fallback : next;
}
function sourceOf(value, fallback) {
  return value === "ramit_sync" || value === "example" ? value : fallback;
}
function parseFreedomSnapshot(input, current = EXAMPLE_FREEDOM_SNAPSHOT) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const row = input;
  const retirementAge = finite3(row.retirementAge) ?? current.retirementAge;
  const yearsRemaining = finite3(row.yearsRemaining) ?? current.yearsRemaining;
  const currentYear = finite3(row.currentYear) ?? current.currentYear;
  const drawdownShare = finite3(row.drawdownShare) ?? current.drawdownShare;
  if (retirementAge <= 0 || yearsRemaining < 0 || currentYear < 2e3 || drawdownShare < 0) return null;
  return {
    source: sourceOf(row.source, current.source),
    asOf: typeof row.asOf === "string" && row.asOf.trim() ? row.asOf.trim().slice(0, 32) : current.asOf,
    investmentsAndAssetsUsd: money3(row.investmentsAndAssetsUsd, current.investmentsAndAssetsUsd),
    pensionCapitalEquivalentUsd: money3(row.pensionCapitalEquivalentUsd, current.pensionCapitalEquivalentUsd),
    coastFiTargetUsd: money3(row.coastFiTargetUsd, current.coastFiTargetUsd),
    fullFiTargetUsd: money3(row.fullFiTargetUsd, current.fullFiTargetUsd),
    tenYearTargetUsd: money3(row.tenYearTargetUsd, current.tenYearTargetUsd),
    retirementAge,
    yearsRemaining,
    spouseAlreadyRetired: typeof row.spouseAlreadyRetired === "boolean" ? row.spouseAlreadyRetired : current.spouseAlreadyRetired,
    currentYear,
    yearlyTargetUsd: money3(row.yearlyTargetUsd, current.yearlyTargetUsd),
    drawdownShare: Math.min(1, drawdownShare),
    notes: typeof row.notes === "string" ? row.notes.trim().slice(0, 280) : current.notes,
    updatedAt: current.updatedAt,
    updatedBy: current.updatedBy
  };
}
async function ensureFreedom(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS freedom_snapshots (
      id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );
  `);
  const existing = await db.queryOne("SELECT id FROM freedom_snapshots WHERE id = ?", ["current"]);
  if (!existing) {
    await db.run("INSERT INTO freedom_snapshots (id, payload, updated_at, updated_by) VALUES (?, ?, ?, ?)", [
      "current",
      jsonParam(db, EXAMPLE_FREEDOM_SNAPSHOT),
      EXAMPLE_FREEDOM_SNAPSHOT.updatedAt,
      EXAMPLE_FREEDOM_SNAPSHOT.updatedBy
    ]);
  }
}
async function readFreedom(db) {
  await ensureFreedom(db);
  const row = await db.queryOne("SELECT payload FROM freedom_snapshots WHERE id = ?", ["current"]);
  const snapshot = parseFreedomSnapshot(parseJson(row?.payload, EXAMPLE_FREEDOM_SNAPSHOT), EXAMPLE_FREEDOM_SNAPSHOT) ?? EXAMPLE_FREEDOM_SNAPSHOT;
  return freedomPicture(snapshot);
}
async function saveFreedom(db, actor, input) {
  const current = await readFreedom(db);
  const merged = parseFreedomSnapshot({ ...current, ...input }, current);
  if (!merged) throw new Error("invalid_snapshot");
  const nextSource = actor.kind === "bot" && actor.botId === "ramit-bot" ? "ramit_sync" : input.source === "ramit_sync" || input.markLive === true ? "ramit_sync" : merged.source;
  const saved = {
    ...merged,
    source: nextSource,
    notes: nextSource === "example" ? merged.notes || EXAMPLE_FREEDOM_SNAPSHOT.notes : merged.notes === EXAMPLE_FREEDOM_SNAPSHOT.notes ? "Live Ramit Bot sync." : merged.notes,
    updatedAt: nowIso(),
    updatedBy: actorLabel(actor)
  };
  await db.run("UPDATE freedom_snapshots SET payload = ?, updated_at = ?, updated_by = ? WHERE id = ?", [
    jsonParam(db, saved),
    saved.updatedAt,
    saved.updatedBy,
    "current"
  ]);
  await writeAudit(db, {
    actor: actor.kind === "person" ? personActor(actor.personId) : actor,
    action: "update",
    entityType: "freedom_snapshot",
    entityId: "current",
    moduleSlot: "retirement",
    via: actor.kind === "bot" ? "bot" : "web",
    after: { source: saved.source, updatedBy: saved.updatedBy },
    summary: `${actorLabel(actor)} updated the Freedom tile`
  });
  return freedomPicture(saved);
}
function pathOf7(req) {
  return ((req.url || "/").split("?")[0] || "/").replace(/\/+$/, "") || "/";
}
async function handleFreedom(req, res, db) {
  await ensureFreedom(db);
  const url = pathOf7(req).replace(/^\/api\/v1/, "/api");
  const method = req.method || "GET";
  const raw = method === "GET" ? "" : await readModuleBody(req);
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS8);
  if (!actor) return;
  if ((url === "/api/freedom" || url === "/api/retirement") && method === "GET") {
    json(res, 200, await readFreedom(db));
    return;
  }
  if ((url === "/api/freedom/drawdown" || url === "/api/retirement/drawdown") && method === "GET") {
    const state = await readFreedom(db);
    json(res, 200, {
      aheadOfYearlyTarget: state.aheadOfYearlyTarget,
      surplusUsd: state.surplusUsd,
      drawdownAvailableUsd: state.drawdownAvailableUsd,
      exampleLabel: state.exampleLabel,
      tripsSlot: "vacation"
    });
    return;
  }
  if ((url === "/api/freedom" || url === "/api/retirement") && (method === "PUT" || method === "PATCH" || method === "POST")) {
    const body = parseJsonBody(raw);
    if (!body) return json(res, 400, { error: "invalid_json" });
    try {
      json(res, 200, await saveFreedom(db, actor, body));
    } catch {
      json(res, 400, { error: "invalid_snapshot" });
    }
    return;
  }
  json(res, 404, { error: "not_found" });
}

// shared/grocery-stores.ts
var GROCERY_STORES = [
  { id: "costco", name: "Costco", badge: "bulk", description: "Bulk staples and household packs.", defaultFulfillment: "pickup", sortOrder: 1 },
  { id: "fred-meyer", name: "Fred Meyer", badge: "delivery subscription", description: "Weekly grocery delivery subscription.", defaultFulfillment: "delivery", sortOrder: 2 },
  { id: "grocery-outlet", name: "Grocery Outlet", badge: "produce / budget", description: "Produce and budget grocery runs.", defaultFulfillment: "pickup", sortOrder: 3 },
  { id: "parsons-farm", name: "Parsons Farm", badge: "farm stand near Reed College", description: "Farm stand near Reed College.", defaultFulfillment: "pickup", sortOrder: 4 },
  { id: "cash-and-carry", name: "Cash and Carry / US Chef Foods", badge: "select bulk", description: "Select bulk restaurant-supply items.", defaultFulfillment: "pickup", sortOrder: 5 },
  { id: "emmert", name: "Emmert", badge: "Asian market, 82nd & Foster", description: "Asian market at 82nd & Foster.", defaultFulfillment: "pickup", sortOrder: 6 },
  { id: "ottos", name: "Otto's", badge: "deli sausage", description: "Deli sausage pickup.", defaultFulfillment: "pickup", sortOrder: 7 },
  { id: "half-cow", name: "Half-Cow Annual Purchase", badge: "annual beef order", description: "Annual half-cow beef order.", defaultFulfillment: "pickup", sortOrder: 8 },
  { id: "natural-grocers", name: "Natural Grocers", badge: "vitamins / health foods", description: "Vitamins and health foods.", defaultFulfillment: "pickup", sortOrder: 9 },
  { id: "azure-foods", name: "Azure Foods", badge: "orders", description: "Azure Standard grocery orders.", defaultFulfillment: "delivery", sortOrder: 10 }
];
var GROCERY_STORE_IDS = GROCERY_STORES.map((store) => store.id);
function isGroceryStoreId(value) {
  return GROCERY_STORE_IDS.includes(value);
}
function groceryStore(id) {
  return GROCERY_STORES.find((store) => store.id === id);
}
function resolveStoreId(value) {
  if (typeof value !== "string") return null;
  const raw = value.trim().toLowerCase();
  if (isGroceryStoreId(raw)) return raw;
  const aliases = {
    costco: "costco",
    "fred meyer": "fred-meyer",
    fredmeyer: "fred-meyer",
    "grocery outlet": "grocery-outlet",
    "parsons farm": "parsons-farm",
    parsons: "parsons-farm",
    "cash and carry": "cash-and-carry",
    "cash and carry / us chef foods": "cash-and-carry",
    "us chef foods": "cash-and-carry",
    "us foods chef": "cash-and-carry",
    emmert: "emmert",
    "otto's": "ottos",
    ottos: "ottos",
    otto: "ottos",
    "half-cow annual purchase": "half-cow",
    "half cow": "half-cow",
    "half-cow": "half-cow",
    "natural grocers": "natural-grocers",
    "azure foods": "azure-foods",
    azure: "azure-foods"
  };
  return aliases[raw] ?? null;
}

// backend/src/groceries.ts
init_audit();
init_auth();
init_module_auth();
init_util();
var BOT_WRITERS9 = /* @__PURE__ */ new Set(["summer-boss-bot", "chief-bot", "meal-bot", "cal"]);
function asBool2(value) {
  return value === true || value === 1 || value === "1" || value === "t" || value === "true";
}
function itemFromRow3(row) {
  return {
    id: String(row.id),
    name: String(row.name),
    quantity: row.quantity == null || row.quantity === "" ? null : String(row.quantity),
    note: row.note == null || row.note === "" ? null : String(row.note),
    storeId: groceryStore(String(row.store_id)) ? String(row.store_id) : "",
    checked: asBool2(row.checked),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    createdBy: row.created_by == null ? null : String(row.created_by)
  };
}
function cleanText7(value, max) {
  if (value == null) return null;
  if (typeof value !== "string") return null;
  const trimmed2 = value.trim();
  if (!trimmed2) return null;
  return trimmed2.slice(0, max);
}
async function ensureGroceries(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS grocery_store_prefs (
      store_id TEXT PRIMARY KEY,
      fulfillment TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );
    CREATE TABLE IF NOT EXISTS grocery_items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      quantity TEXT,
      note TEXT,
      store_id TEXT NOT NULL,
      checked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      created_by TEXT,
      deleted_at TEXT
    );
  `);
  const at = nowIso();
  for (const store of GROCERY_STORES) {
    const existing = await db.queryOne("SELECT store_id FROM grocery_store_prefs WHERE store_id = ?", [store.id]);
    if (!existing) {
      await db.run("INSERT INTO grocery_store_prefs (store_id, fulfillment, updated_at, updated_by) VALUES (?, ?, ?, ?)", [
        store.id,
        store.defaultFulfillment,
        at,
        "system"
      ]);
    }
  }
}
async function readGroceryList(db) {
  await ensureGroceries(db);
  const prefRows = await db.query("SELECT * FROM grocery_store_prefs");
  const prefs = new Map(prefRows.map((row) => [String(row.store_id), row]));
  const itemRows = await db.query("SELECT * FROM grocery_items WHERE deleted_at IS NULL ORDER BY checked ASC, created_at ASC");
  const items = itemRows.map(itemFromRow3).filter((item) => item.storeId === "" || groceryStore(item.storeId));
  const groups = GROCERY_STORES.map((store) => {
    const pref = prefs.get(store.id);
    const storeItems = items.filter((item) => item.storeId === store.id);
    const fulfillment = pref && (pref.fulfillment === "delivery" || pref.fulfillment === "pickup") ? pref.fulfillment : store.defaultFulfillment;
    return {
      id: store.id,
      name: store.name,
      badge: store.badge,
      description: store.description,
      fulfillment,
      defaultFulfillment: store.defaultFulfillment,
      itemCount: storeItems.length,
      openCount: storeItems.filter((item) => !item.checked).length,
      updatedAt: pref?.updated_at == null ? null : String(pref.updated_at),
      updatedBy: pref?.updated_by == null ? null : String(pref.updated_by),
      items: storeItems
    };
  });
  return {
    stores: groups.map(({ items: _items, ...store }) => store),
    groups,
    items,
    openCount: items.filter((item) => !item.checked).length,
    checkedCount: items.filter((item) => item.checked).length
  };
}
async function audit5(db, actor, action, entityId, summary, after, before) {
  await writeAudit(db, {
    actor: actor.kind === "person" ? personActor(actor.personId) : actor,
    action,
    entityType: "grocery_item",
    entityId,
    moduleSlot: "groceries",
    via: actor.kind === "bot" ? "bot" : "web",
    before,
    after,
    summary
  });
}
async function addGroceryItem(db, actor, input) {
  await ensureGroceries(db);
  const name = cleanText7(input.name, 80);
  const requestedStore = input.storeId ?? input.store;
  const storeId = requestedStore == null || requestedStore === "" ? "" : resolveStoreId(requestedStore);
  if (!name) return { error: "name_required" };
  if (storeId == null) return { error: "unknown_store" };
  const id = uuid();
  const at = nowIso();
  await db.run(
    `INSERT INTO grocery_items (id, name, quantity, note, store_id, checked, created_at, updated_at, created_by)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
    [id, name, cleanText7(input.quantity, 40), cleanText7(input.note, 160), storeId, at, at, actorLabel(actor)]
  );
  const item = itemFromRow3(await db.queryOne("SELECT * FROM grocery_items WHERE id = ?", [id]));
  await audit5(db, actor, "create", id, `${actorLabel(actor)} added ${item.name}${storeId ? ` to ${groceryStore(storeId)?.name}` : ""}`, item);
  return item;
}
async function updateGroceryItem(db, actor, id, input) {
  await ensureGroceries(db);
  const current = await db.queryOne("SELECT * FROM grocery_items WHERE id = ? AND deleted_at IS NULL", [id]);
  if (!current) return { error: "not_found", status: 404 };
  const before = itemFromRow3(current);
  const name = input.name == null ? before.name : cleanText7(input.name, 80);
  if (!name) return { error: "name_required", status: 400 };
  const requestedStore = input.storeId ?? input.store;
  const storeId = input.storeId == null && input.store == null ? before.storeId : requestedStore === "" || requestedStore == null ? "" : resolveStoreId(requestedStore);
  if (storeId == null) return { error: "unknown_store", status: 400 };
  const quantity = input.quantity === void 0 ? before.quantity : cleanText7(input.quantity, 40);
  const note = input.note === void 0 ? before.note : cleanText7(input.note, 160);
  const checked = input.checked === void 0 ? before.checked : Boolean(input.checked);
  const at = nowIso();
  await db.run("UPDATE grocery_items SET name = ?, quantity = ?, note = ?, store_id = ?, checked = ?, updated_at = ? WHERE id = ?", [
    name,
    quantity,
    note,
    storeId,
    checked ? 1 : 0,
    at,
    id
  ]);
  const item = itemFromRow3(await db.queryOne("SELECT * FROM grocery_items WHERE id = ?", [id]));
  const action = checked && !before.checked ? "complete" : "update";
  await audit5(db, actor, action, id, `${actorLabel(actor)} updated ${item.name}`, item, before);
  return item;
}
async function deleteGroceryItem(db, actor, id) {
  await ensureGroceries(db);
  const current = await db.queryOne("SELECT * FROM grocery_items WHERE id = ? AND deleted_at IS NULL", [id]);
  if (!current) return { error: "not_found", status: 404 };
  await db.run("UPDATE grocery_items SET deleted_at = ?, updated_at = ? WHERE id = ?", [nowIso(), nowIso(), id]);
  await audit5(db, actor, "delete", id, `${actorLabel(actor)} deleted ${String(current.name)}`, null, itemFromRow3(current));
  return { ok: true };
}
async function clearCheckedGroceries(db, actor) {
  await ensureGroceries(db);
  const rows = await db.query("SELECT * FROM grocery_items WHERE deleted_at IS NULL AND checked = 1");
  const at = nowIso();
  for (const row of rows) {
    await db.run("UPDATE grocery_items SET deleted_at = ?, updated_at = ? WHERE id = ?", [at, at, String(row.id)]);
  }
  if (rows.length) {
    await audit5(db, actor, "delete", "checked", `${actorLabel(actor)} cleared ${rows.length} checked grocery item${rows.length === 1 ? "" : "s"}`, {
      cleared: rows.length
    });
  }
  return { cleared: rows.length };
}
async function setStoreFulfillment(db, actor, storeValue, fulfillmentValue) {
  await ensureGroceries(db);
  const storeId = resolveStoreId(storeValue);
  if (!storeId) return { error: "unknown_store", status: 404 };
  if (fulfillmentValue !== "delivery" && fulfillmentValue !== "pickup") return { error: "invalid_fulfillment", status: 400 };
  const before = await db.queryOne("SELECT * FROM grocery_store_prefs WHERE store_id = ?", [storeId]);
  await db.run("UPDATE grocery_store_prefs SET fulfillment = ?, updated_at = ?, updated_by = ? WHERE store_id = ?", [
    fulfillmentValue,
    nowIso(),
    actorLabel(actor),
    storeId
  ]);
  await writeAudit(db, {
    actor: actor.kind === "person" ? personActor(actor.personId) : actor,
    action: "configure",
    entityType: "grocery_store",
    entityId: storeId,
    moduleSlot: "groceries",
    via: actor.kind === "bot" ? "bot" : "web",
    before,
    after: { storeId, fulfillment: fulfillmentValue },
    summary: `${actorLabel(actor)} set ${groceryStore(storeId)?.name} to ${fulfillmentValue}`
  });
  const list = await readGroceryList(db);
  return list.stores.find((store) => store.id === storeId);
}
function pathOf8(req) {
  return ((req.url || "/").split("?")[0] || "/").replace(/\/+$/, "") || "/";
}
async function handleGroceries(req, res, db) {
  await ensureGroceries(db);
  const url = pathOf8(req).replace(/^\/api\/v1/, "/api");
  const method = req.method || "GET";
  const raw = method === "GET" || method === "DELETE" ? "" : await readModuleBody(req);
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS9);
  if (!actor) return;
  if ((url === "/api/groceries" || url === "/api/groceries/items") && method === "GET") {
    json(res, 200, await readGroceryList(db));
    return;
  }
  if ((url === "/api/groceries" || url === "/api/groceries/items") && method === "POST") {
    const body = parseJsonBody(raw);
    if (!body) {
      json(res, 400, { error: "invalid_json" });
      return;
    }
    const created = await addGroceryItem(db, actor, body);
    if ("error" in created) {
      json(res, 400, created);
      return;
    }
    json(res, 201, created);
    return;
  }
  if (url === "/api/groceries/clear-checked" && method === "POST") {
    json(res, 200, await clearCheckedGroceries(db, actor));
    return;
  }
  if (url === "/api/groceries/stores" && method === "GET") {
    json(res, 200, (await readGroceryList(db)).stores);
    return;
  }
  const storeMatch = url.match(/^\/api\/groceries\/stores\/([^/]+)$/);
  if (storeMatch && (method === "PATCH" || method === "PUT")) {
    const body = parseJsonBody(raw);
    if (!body) {
      json(res, 400, { error: "invalid_json" });
      return;
    }
    const updated = await setStoreFulfillment(db, actor, decodeURIComponent(storeMatch[1]), body.fulfillment);
    if ("error" in updated) {
      json(res, updated.status, { error: updated.error });
      return;
    }
    json(res, 200, updated);
    return;
  }
  const itemMatch = url.match(/^\/api\/groceries\/items\/([^/]+)$/);
  if (itemMatch && method === "PATCH") {
    const body = parseJsonBody(raw);
    if (!body) {
      json(res, 400, { error: "invalid_json" });
      return;
    }
    const updated = await updateGroceryItem(db, actor, itemMatch[1], body);
    if ("error" in updated) {
      json(res, updated.status, { error: updated.error });
      return;
    }
    json(res, 200, updated);
    return;
  }
  if (itemMatch && method === "DELETE") {
    const deleted = await deleteGroceryItem(db, actor, itemMatch[1]);
    if ("error" in deleted) {
      json(res, deleted.status, { error: deleted.error });
      return;
    }
    json(res, 200, deleted);
    return;
  }
  json(res, 404, { error: "not_found" });
}

// backend/src/api.ts
init_healthcare2();

// shared/homeschool.ts
var HOMESCHOOL_KIDS = ["son", "cameron"];
var HOMESCHOOL_KID_PROFILES = [
  { id: "son", name: "Son", age: 8, blurb: "Structured 20-minute daily lesson with a checklist and workspace." },
  { id: "cameron", name: "Cameron", age: 4, blurb: "Letter practice plus bonus exercises because she finishes quickly." }
];
var DEFAULT_INTEREST_THEME = "Goat Simulator 3";
var DEFAULT_REWARD_PROJECTS = [
  { id: "goat-barn", title: "Goat barn blueprint", starsNeeded: 3 },
  { id: "goat-comic", title: "Silly goat comic strip", starsNeeded: 6 },
  { id: "goat-course", title: "Goat Simulator 3 obstacle course", starsNeeded: 10 },
  { id: "goat-parade", title: "Family goat parade poster", starsNeeded: 15 }
];
function isHomeschoolKidId(value) {
  return HOMESCHOOL_KIDS.includes(value);
}
function kidProfile(id) {
  return HOMESCHOOL_KID_PROFILES.find((kid) => kid.id === id);
}
var LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
function letterForDate(date) {
  const day = Number(date.replaceAll("-", "")) || 0;
  return LETTERS[day % LETTERS.length] ?? "A";
}
function defaultSheet(kidId, date) {
  if (kidId === "son") {
    return {
      kidId,
      date,
      title: "Son's 20-minute morning lesson",
      durationMinutes: 20,
      checklist: [
        { id: "read", label: "Read for 5 minutes", minutes: 5 },
        { id: "math", label: "Math warm-up: 8 problems", minutes: 5 },
        { id: "write", label: "Handwriting: copy today\u2019s sentence", minutes: 5 },
        { id: "science", label: "Science question of the day", minutes: 3 },
        { id: "tidy", label: "Tidy the workspace", minutes: 2 }
      ],
      workspacePrompt: "Use this space for math work, the copied sentence, and the science answer.",
      bonusExercises: [],
      sourceNote: "Starter sheet until Homeschool Bot syncs the Drive curriculum."
    };
  }
  const letter = letterForDate(date);
  return {
    kidId,
    date,
    title: `Cameron's letter ${letter} morning sheet`,
    durationMinutes: 15,
    letterOfTheDay: letter,
    checklist: [
      { id: "trace", label: `Trace uppercase and lowercase ${letter}` },
      { id: "sound", label: `Say the sound for ${letter}` },
      { id: "find", label: `Find 3 things that start with ${letter}` }
    ],
    workspacePrompt: `Practice writing ${letter} on the lines.`,
    bonusExercises: [
      { id: "bonus-color", label: `Color a big ${letter}` },
      { id: "bonus-hunt", label: `Letter hunt: find ${letter} around the room` },
      { id: "bonus-air", label: `Write ${letter} in the air, then on paper again` }
    ],
    sourceNote: "Bonus exercises included because Cameron finishes quickly."
  };
}
function projectsForStars(stars) {
  return DEFAULT_REWARD_PROJECTS.map((project) => ({ ...project, unlocked: stars >= project.starsNeeded }));
}

// backend/src/homeschool.ts
init_audit();
init_auth();
init_db();
init_module_auth();

// backend/src/pdf.ts
function escapePdf(text) {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)").replace(/[^\x20-\x7E]/g, "?");
}
function wrap(text, width) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > width) {
      if (current) lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}
function pageStream(title, lines) {
  const content = ["BT", "/F1 18 Tf", "50 750 Td", `(${escapePdf(title)}) Tj`, "/F1 12 Tf", "0 -28 Td"];
  for (const line of lines) {
    for (const wrapped of wrap(line, 86)) {
      content.push(`(${escapePdf(wrapped)}) Tj`, "0 -16 Td");
    }
  }
  content.push("ET");
  return content.join("\n");
}
function buildCombinedPdf(pages) {
  const objects = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  const pageIds = [];
  let nextId = 3;
  const rendered = [];
  for (const page of pages) {
    const pageId = nextId++;
    const contentId = nextId++;
    const fontId = nextId++;
    pageIds.push(pageId);
    rendered.push({ pageId, contentId, fontId, stream: pageStream(page.title, page.lines) });
  }
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  for (const page of rendered) {
    objects[page.pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${page.contentId} 0 R /Resources << /Font << /F1 ${page.fontId} 0 R >> >> >>`;
    objects[page.contentId] = `<< /Length ${Buffer.byteLength(page.stream)} >> stream
${page.stream}
endstream`;
    objects[page.fontId] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  }
  let body = "%PDF-1.4\n";
  const offsets = [0];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = Buffer.byteLength(body);
    body += `${id} 0 obj ${objects[id]} endobj
`;
  }
  const xrefStart = Buffer.byteLength(body);
  let xref = `xref
0 ${objects.length}
0000000000 65535 f 
`;
  for (let id = 1; id < objects.length; id += 1) {
    xref += `${String(offsets[id]).padStart(10, "0")} 00000 n 
`;
  }
  body += xref;
  body += `trailer << /Size ${objects.length} /Root 1 0 R >>
startxref
${xrefStart}
%%EOF
`;
  return Buffer.from(body, "utf8");
}

// backend/src/homeschool.ts
init_util();
var BOT_WRITERS10 = /* @__PURE__ */ new Set(["homeschool-bot", "summer-boss-bot", "chief-bot"]);
function cleanText8(value, max) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}
function parseTasks(value, fallback) {
  if (!Array.isArray(value)) return fallback;
  const tasks = [];
  for (const item of value.slice(0, 20)) {
    if (typeof item === "string" && item.trim()) {
      tasks.push({ id: uuid(), label: item.trim().slice(0, 120) });
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const row = item;
    const label = cleanText8(row.label ?? row.title, 120);
    if (!label) continue;
    const minutes = typeof row.minutes === "number" && Number.isFinite(row.minutes) ? row.minutes : void 0;
    tasks.push({ id: cleanText8(row.id, 40) || uuid(), label, minutes });
  }
  return tasks.length ? tasks : fallback;
}
function sheetFromRow(row) {
  const payload = parseJson(row.payload, defaultSheet(String(row.kid_id), String(row.sheet_date)));
  return {
    ...payload,
    id: String(row.id),
    kidId: String(row.kid_id),
    date: String(row.sheet_date),
    title: String(row.title),
    source: String(row.source ?? "generated"),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}
function sheetPdfLines(sheet) {
  const kid = kidProfile(sheet.kidId);
  const lines = [
    `${kid.name} \xB7 age ${kid.age} \xB7 ${sheet.date}`,
    `${sheet.durationMinutes}-minute morning work`,
    "",
    "Checklist",
    ...sheet.checklist.map((task, index) => `[ ] ${index + 1}. ${task.label}${task.minutes ? ` (${task.minutes} min)` : ""}`),
    "",
    "Workspace",
    sheet.workspacePrompt,
    "________________________________",
    "________________________________",
    "________________________________",
    "________________________________"
  ];
  if (sheet.letterOfTheDay) lines.splice(3, 0, `Letter of the day: ${sheet.letterOfTheDay}`);
  if (sheet.bonusExercises.length) {
    lines.push("", "Bonus exercises", ...sheet.bonusExercises.map((task, index) => `[ ] Bonus ${index + 1}. ${task.label}`));
  }
  if (sheet.sourceNote) lines.push("", sheet.sourceNote);
  return lines;
}
function sheetPrintHtml(sheets, autoPrint) {
  const pages = sheets.map((sheet) => {
    const kid = kidProfile(sheet.kidId);
    const bonus = sheet.bonusExercises.length ? `<h2>Bonus exercises</h2><ul>${sheet.bonusExercises.map((task) => `<li>\u2610 ${escapeHtml(task.label)}</li>`).join("")}</ul>` : "";
    return `<article class="sheet-page">
        <p class="kicker">Opsal Homeschool \xB7 ${escapeHtml(sheet.date)}</p>
        <h1>${escapeHtml(sheet.title)}</h1>
        <p>${escapeHtml(kid.name)} \xB7 age ${kid.age} \xB7 ${sheet.durationMinutes} minutes</p>
        ${sheet.letterOfTheDay ? `<p class="letter">Letter of the day: <strong>${escapeHtml(sheet.letterOfTheDay)}</strong></p>` : ""}
        <h2>Checklist</h2>
        <ul>${sheet.checklist.map((task) => `<li>\u2610 ${escapeHtml(task.label)}${task.minutes ? ` (${task.minutes} min)` : ""}</li>`).join("")}</ul>
        <h2>Workspace</h2>
        <p>${escapeHtml(sheet.workspacePrompt)}</p>
        <div class="lines"><span></span><span></span><span></span><span></span><span></span></div>
        ${bonus}
      </article>`;
  }).join("");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Morning sheets</title>
  <style>
    body { font-family: Georgia, serif; color: #111; margin: 0; background: #fff; }
    .sheet-page { page-break-after: always; padding: 36px 42px; }
    .sheet-page:last-child { page-break-after: auto; }
    h1 { font-size: 28px; margin: 0 0 8px; }
    h2 { font-size: 18px; margin: 22px 0 8px; }
    .kicker { text-transform: uppercase; letter-spacing: 0.08em; font-size: 12px; }
    .letter { font-size: 22px; }
    li { font-size: 18px; margin: 8px 0; }
    .lines span { display: block; border-bottom: 1px solid #333; height: 28px; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  ${pages}
  ${autoPrint ? '<script>window.addEventListener("load", () => window.print())</script>' : ""}
</body>
</html>`;
}
function escapeHtml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
async function seedTodaySheets(db) {
  const today = todayInPt();
  const at = nowIso();
  for (const kid of HOMESCHOOL_KID_PROFILES) {
    const existing = await db.queryOne("SELECT id FROM homeschool_sheets WHERE sheet_date = ? AND kid_id = ?", [today, kid.id]);
    if (existing) continue;
    const sheet = defaultSheet(kid.id, today);
    await db.run(
      `INSERT INTO homeschool_sheets (id, sheet_date, kid_id, title, payload, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [uuid(), today, kid.id, sheet.title, jsonParam(db, sheet), "generated", at, at]
    );
  }
}
async function ensureHomeschool(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS homeschool_settings (
      id TEXT PRIMARY KEY,
      curriculum_folder_url TEXT,
      rewards_sheet_url TEXT,
      printer_name TEXT,
      printer_notes TEXT,
      print_bridge_url TEXT,
      interest_theme TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );
    CREATE TABLE IF NOT EXISTS homeschool_sheets (
      id TEXT PRIMARY KEY,
      sheet_date TEXT NOT NULL,
      kid_id TEXT NOT NULL,
      title TEXT NOT NULL,
      payload TEXT NOT NULL,
      source TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (sheet_date, kid_id)
    );
    CREATE TABLE IF NOT EXISTS homeschool_rewards (
      kid_id TEXT PRIMARY KEY,
      stars INTEGER NOT NULL DEFAULT 0,
      points INTEGER NOT NULL DEFAULT 0,
      lessons_completed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
  `);
  const settings = await db.queryOne("SELECT id FROM homeschool_settings WHERE id = ?", ["current"]);
  if (!settings) {
    await db.run(
      `INSERT INTO homeschool_settings (id, curriculum_folder_url, rewards_sheet_url, printer_name, printer_notes, print_bridge_url, interest_theme, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ["current", "", "", "Home printer", "", "", DEFAULT_INTEREST_THEME, nowIso(), "system"]
    );
  }
  const rewards = await db.queryOne("SELECT kid_id FROM homeschool_rewards WHERE kid_id = ?", ["son"]);
  if (!rewards) {
    await db.run("INSERT INTO homeschool_rewards (kid_id, stars, points, lessons_completed, updated_at) VALUES (?, ?, ?, ?, ?)", [
      "son",
      0,
      0,
      0,
      nowIso()
    ]);
  }
  await seedTodaySheets(db);
}
async function readSettings(db) {
  await ensureHomeschool(db);
  const row = await db.queryOne("SELECT * FROM homeschool_settings WHERE id = ?", ["current"]);
  return {
    curriculumFolderUrl: String(row?.curriculum_folder_url ?? ""),
    rewardsSheetUrl: String(row?.rewards_sheet_url ?? ""),
    printerName: String(row?.printer_name ?? "Home printer"),
    printerNotes: String(row?.printer_notes ?? ""),
    printBridgeUrl: String(row?.print_bridge_url ?? ""),
    interestTheme: String(row?.interest_theme ?? DEFAULT_INTEREST_THEME)
  };
}
async function readRewards(db) {
  await ensureHomeschool(db);
  const settings = await readSettings(db);
  const row = await db.queryOne("SELECT * FROM homeschool_rewards WHERE kid_id = ?", ["son"]);
  const stars = Number(row?.stars ?? 0);
  return {
    kidId: "son",
    stars,
    points: Number(row?.points ?? 0),
    lessonsCompleted: Number(row?.lessons_completed ?? 0),
    interestTheme: settings.interestTheme,
    projects: projectsForStars(stars)
  };
}
async function listSheets(db, date = todayInPt()) {
  await ensureHomeschool(db);
  if (date === todayInPt()) await seedTodaySheets(db);
  const rows = await db.query("SELECT * FROM homeschool_sheets WHERE sheet_date = ? ORDER BY kid_id ASC", [date]);
  return rows.map(sheetFromRow);
}
async function readTopics(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS homeschool_topics (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      notes TEXT,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  return (await db.query("SELECT * FROM homeschool_topics ORDER BY title ASC")).map((row) => ({
    id: String(row.id),
    title: String(row.title),
    notes: String(row.notes ?? ""),
    status: String(row.status)
  }));
}
async function readStudio(db, date = todayInPt()) {
  const settings = await readSettings(db);
  return {
    today: date,
    kids: HOMESCHOOL_KID_PROFILES,
    sheets: await listSheets(db, date),
    rewards: await readRewards(db),
    topics: await readTopics(db),
    settings: {
      curriculumFolderUrl: settings.curriculumFolderUrl,
      rewardsSheetUrl: settings.rewardsSheetUrl,
      printerName: settings.printerName,
      printerNotes: settings.printerNotes,
      printBridgeUrl: settings.printBridgeUrl
    }
  };
}
async function audit6(db, actor, action, entityType, entityId, summary, after) {
  await writeAudit(db, {
    actor: actor.kind === "person" ? personActor(actor.personId) : actor,
    action,
    entityType,
    entityId,
    moduleSlot: "homeschool",
    via: actor.kind === "bot" ? "bot" : "web",
    after,
    summary
  });
}
async function upsertSheet(db, actor, input) {
  await ensureHomeschool(db);
  const kidRaw = String(input.kidId ?? input.kid ?? "");
  if (!isHomeschoolKidId(kidRaw)) return { error: "invalid_kid", status: 400 };
  const date = typeof input.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : todayInPt();
  const fallback = defaultSheet(kidRaw, date);
  const content = {
    kidId: kidRaw,
    date,
    title: cleanText8(input.title, 80) || fallback.title,
    durationMinutes: typeof input.durationMinutes === "number" ? input.durationMinutes : fallback.durationMinutes,
    letterOfTheDay: cleanText8(input.letterOfTheDay, 2) || fallback.letterOfTheDay,
    checklist: parseTasks(input.checklist, fallback.checklist),
    workspacePrompt: cleanText8(input.workspacePrompt, 240) || fallback.workspacePrompt,
    bonusExercises: kidRaw === "cameron" ? parseTasks(input.bonusExercises, fallback.bonusExercises) : parseTasks(input.bonusExercises, []),
    sourceNote: cleanText8(input.sourceNote ?? input.sourceUrl, 240) || fallback.sourceNote
  };
  if (kidRaw === "cameron" && content.bonusExercises.length === 0) content.bonusExercises = fallback.bonusExercises;
  const existing = await db.queryOne("SELECT * FROM homeschool_sheets WHERE sheet_date = ? AND kid_id = ?", [date, kidRaw]);
  const at = nowIso();
  const source = actor.kind === "bot" ? actor.botId : "family";
  if (existing) {
    await db.run("UPDATE homeschool_sheets SET title = ?, payload = ?, source = ?, updated_at = ? WHERE id = ?", [
      content.title,
      jsonParam(db, content),
      source,
      at,
      String(existing.id)
    ]);
    await audit6(db, actor, "update", "homeschool_sheet", String(existing.id), `${actorLabel(actor)} updated ${kidProfile(kidRaw).name}'s sheet for ${date}`);
    return sheetFromRow(await db.queryOne("SELECT * FROM homeschool_sheets WHERE id = ?", [String(existing.id)]));
  }
  const id = uuid();
  await db.run(
    `INSERT INTO homeschool_sheets (id, sheet_date, kid_id, title, payload, source, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, date, kidRaw, content.title, jsonParam(db, content), source, at, at]
  );
  await audit6(db, actor, "create", "homeschool_sheet", id, `${actorLabel(actor)} stored ${kidProfile(kidRaw).name}'s sheet for ${date}`);
  return sheetFromRow(await db.queryOne("SELECT * FROM homeschool_sheets WHERE id = ?", [id]));
}
async function saveSettings(db, actor, input) {
  await ensureHomeschool(db);
  const current = await readSettings(db);
  const next = {
    curriculumFolderUrl: input.curriculumFolderUrl === void 0 ? current.curriculumFolderUrl : cleanText8(input.curriculumFolderUrl, 400),
    rewardsSheetUrl: input.rewardsSheetUrl === void 0 ? current.rewardsSheetUrl : cleanText8(input.rewardsSheetUrl, 400),
    printerName: input.printerName === void 0 ? current.printerName : cleanText8(input.printerName, 80) || "Home printer",
    printerNotes: input.printerNotes === void 0 ? current.printerNotes : cleanText8(input.printerNotes, 240),
    printBridgeUrl: input.printBridgeUrl === void 0 ? current.printBridgeUrl : cleanText8(input.printBridgeUrl, 400),
    interestTheme: input.interestTheme === void 0 ? current.interestTheme : cleanText8(input.interestTheme, 80) || DEFAULT_INTEREST_THEME
  };
  await db.run(
    `UPDATE homeschool_settings SET curriculum_folder_url = ?, rewards_sheet_url = ?, printer_name = ?, printer_notes = ?, print_bridge_url = ?, interest_theme = ?, updated_at = ?, updated_by = ? WHERE id = ?`,
    [next.curriculumFolderUrl, next.rewardsSheetUrl, next.printerName, next.printerNotes, next.printBridgeUrl, next.interestTheme, nowIso(), actorLabel(actor), "current"]
  );
  await audit6(db, actor, "configure", "homeschool_settings", "current", `${actorLabel(actor)} updated Homeschool Studio settings`, next);
  return next;
}
async function completeLesson(db, actor, input) {
  await ensureHomeschool(db);
  const kidRaw = String(input.kidId ?? "son");
  if (kidRaw !== "son") return { error: "rewards_are_for_son", status: 400 };
  const stars = typeof input.stars === "number" && input.stars > 0 ? Math.min(5, Math.round(input.stars)) : 1;
  const current = await readRewards(db);
  const nextStars = current.stars + stars;
  const nextPoints = current.points + stars * 10;
  const nextLessons = current.lessonsCompleted + 1;
  await db.run("UPDATE homeschool_rewards SET stars = ?, points = ?, lessons_completed = ?, updated_at = ? WHERE kid_id = ?", [
    nextStars,
    nextPoints,
    nextLessons,
    nowIso(),
    "son"
  ]);
  await audit6(db, actor, "complete", "homeschool_rewards", "son", `${actorLabel(actor)} marked a 20-minute lesson complete`, {
    stars: nextStars,
    points: nextPoints
  });
  return readRewards(db);
}
async function sheetsPdf(db, date, kid) {
  const sheets = await listSheets(db, date);
  const selected = kid && kid !== "both" ? sheets.filter((sheet) => sheet.kidId === kid) : sheets;
  if (!selected.length) return { error: "not_found", status: 404 };
  return {
    filename: `morning-sheets-${date}${kid && kid !== "both" ? `-${kid}` : ""}.pdf`,
    bytes: buildCombinedPdf(selected.map((sheet) => ({ title: sheet.title, lines: sheetPdfLines(sheet) })))
  };
}
function sendBytes(res, status, contentType, body, filename) {
  res.statusCode = status;
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Type", contentType);
  if (filename) res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
  res.end(body);
}
function pathOf9(req) {
  return ((req.url || "/").split("?")[0] || "/").replace(/\/+$/, "") || "/";
}
function queryOf2(req) {
  return new URL(req.url || "/", "http://local").searchParams;
}
async function handleHomeschool(req, res, db) {
  await ensureHomeschool(db);
  const url = pathOf9(req).replace(/^\/api\/v1/, "/api");
  const method = req.method || "GET";
  const raw = method === "GET" ? "" : await readModuleBody(req);
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS10);
  if (!actor) return;
  const date = queryOf2(req).get("date") || todayInPt();
  const kid = queryOf2(req).get("kid") || void 0;
  if (url === "/api/homeschool" && method === "GET") {
    json(res, 200, await readStudio(db, date));
    return;
  }
  if (url === "/api/homeschool/sheets" && method === "GET") {
    json(res, 200, await listSheets(db, date));
    return;
  }
  if (url === "/api/homeschool/sheets" && method === "POST") {
    const body = parseJsonBody(raw);
    if (!body) {
      json(res, 400, { error: "invalid_json" });
      return;
    }
    const saved = await upsertSheet(db, actor, body);
    if ("error" in saved) {
      json(res, saved.status, { error: saved.error });
      return;
    }
    json(res, 201, saved);
    return;
  }
  if ((url === "/api/homeschool/pdf" || url === "/api/homeschool/sheets/pdf") && method === "GET") {
    const pdf = await sheetsPdf(db, date, kid);
    if ("error" in pdf) {
      json(res, pdf.status, { error: pdf.error });
      return;
    }
    sendBytes(res, 200, "application/pdf", pdf.bytes, pdf.filename);
    return;
  }
  if (url === "/api/homeschool/print" && method === "GET") {
    const sheets = await listSheets(db, date);
    const selected = kid && kid !== "both" ? sheets.filter((sheet) => sheet.kidId === kid) : sheets;
    if (!selected.length) {
      json(res, 404, { error: "not_found" });
      return;
    }
    sendBytes(res, 200, "text/html; charset=utf-8", sheetPrintHtml(selected, queryOf2(req).get("autoprint") !== "0"));
    return;
  }
  const sheetMatch = url.match(/^\/api\/homeschool\/sheets\/([^/]+)(\/pdf)?$/);
  if (sheetMatch && method === "GET") {
    const row = await db.queryOne("SELECT * FROM homeschool_sheets WHERE id = ?", [sheetMatch[1]]);
    if (!row) {
      json(res, 404, { error: "not_found" });
      return;
    }
    const sheet = sheetFromRow(row);
    if (sheetMatch[2]) {
      sendBytes(res, 200, "application/pdf", buildCombinedPdf([{ title: sheet.title, lines: sheetPdfLines(sheet) }]), `${sheet.kidId}-${sheet.date}.pdf`);
      return;
    }
    json(res, 200, sheet);
    return;
  }
  if ((url === "/api/homeschool/rewards" || url === "/api/homeschool/rewards/complete") && method === "GET") {
    json(res, 200, await readRewards(db));
    return;
  }
  if (url === "/api/homeschool/rewards/complete" && method === "POST") {
    const body = parseJsonBody(raw) ?? {};
    const saved = await completeLesson(db, actor, body);
    if ("error" in saved) {
      json(res, saved.status, { error: saved.error });
      return;
    }
    json(res, 200, saved);
    return;
  }
  if (url === "/api/homeschool/rewards" && (method === "PUT" || method === "PATCH" || method === "POST")) {
    const body = parseJsonBody(raw);
    if (!body) {
      json(res, 400, { error: "invalid_json" });
      return;
    }
    if (typeof body.stars === "number" || typeof body.points === "number" || typeof body.lessonsCompleted === "number") {
      const current = await readRewards(db);
      await db.run("UPDATE homeschool_rewards SET stars = ?, points = ?, lessons_completed = ?, updated_at = ? WHERE kid_id = ?", [
        typeof body.stars === "number" ? body.stars : current.stars,
        typeof body.points === "number" ? body.points : current.points,
        typeof body.lessonsCompleted === "number" ? body.lessonsCompleted : current.lessonsCompleted,
        nowIso(),
        "son"
      ]);
    }
    if (typeof body.interestTheme === "string") await saveSettings(db, actor, { interestTheme: body.interestTheme });
    json(res, 200, await readRewards(db));
    return;
  }
  if ((url === "/api/homeschool/settings" || url === "/api/homeschool/printer" || url === "/api/homeschool/drive") && method === "GET") {
    json(res, 200, await readSettings(db));
    return;
  }
  if ((url === "/api/homeschool/settings" || url === "/api/homeschool/printer" || url === "/api/homeschool/drive") && (method === "PUT" || method === "PATCH" || method === "POST")) {
    const body = parseJsonBody(raw);
    if (!body) {
      json(res, 400, { error: "invalid_json" });
      return;
    }
    json(res, 200, await saveSettings(db, actor, body));
    return;
  }
  json(res, 404, { error: "not_found" });
}

// backend/src/api.ts
init_meals();
init_trips2();
init_maintenance2();

// backend/src/battle.ts
init_auth();
init_db();
init_module_auth();
init_util();
var PERSISTENT = "persistent";
async function ensureBattleLists(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS battle_lists (
      battle_date TEXT PRIMARY KEY,
      item_ids TEXT NOT NULL,
      created_at TEXT NOT NULL,
      created_by TEXT
    );
  `);
}
function parseStored(raw) {
  const parsed = parseJson(raw, []);
  if (Array.isArray(parsed)) return { itemIds: parsed.map(String), excludedIds: [] };
  if (parsed && typeof parsed === "object") {
    const row = parsed;
    return {
      itemIds: Array.isArray(row.itemIds) ? row.itemIds.map(String) : [],
      excludedIds: Array.isArray(row.excludedIds) ? row.excludedIds.map(String) : []
    };
  }
  return { itemIds: [], excludedIds: [] };
}
async function loadStored(db) {
  await ensureBattleLists(db);
  const persistent = await db.queryOne("SELECT item_ids FROM battle_lists WHERE battle_date = ?", [PERSISTENT]);
  if (persistent) return parseStored(persistent.item_ids);
  const rows = await db.query("SELECT item_ids FROM battle_lists");
  const itemIds = [...new Set(rows.flatMap((row) => parseStored(row.item_ids).itemIds))];
  return { itemIds, excludedIds: [] };
}
async function writeStored(db, stored, createdBy) {
  const existing = await db.queryOne("SELECT battle_date FROM battle_lists WHERE battle_date = ?", [PERSISTENT]);
  const payload = jsonParam(db, stored);
  if (existing) {
    await db.run("UPDATE battle_lists SET item_ids = ?, created_at = ?, created_by = ? WHERE battle_date = ?", [payload, nowIso(), createdBy, PERSISTENT]);
  } else {
    await db.run("INSERT INTO battle_lists (battle_date, item_ids, created_at, created_by) VALUES (?, ?, ?, ?)", [PERSISTENT, payload, nowIso(), createdBy]);
  }
}
async function dueScheduledIds(db, today) {
  const rows = await db.query(
    "SELECT id, status, data FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL"
  );
  return rows.filter((row) => row.status !== "done").filter((row) => {
    const data = parseJson(row.data, {});
    return typeof data.scheduledDate === "string" && data.scheduledDate <= today;
  }).map((row) => String(row.id));
}
async function readBattleList(db, date = todayInPt()) {
  const stored = await loadStored(db);
  const due = await dueScheduledIds(db, date);
  const excluded = new Set(stored.excludedIds);
  const itemIds = [.../* @__PURE__ */ new Set([...stored.itemIds, ...due.filter((id) => !excluded.has(id))])];
  if (itemIds.length !== stored.itemIds.length || itemIds.some((id) => !stored.itemIds.includes(id))) {
    await writeStored(db, { itemIds, excludedIds: stored.excludedIds }, "system");
  }
  return { date, itemIds };
}
async function saveBattleList(db, _date, itemIds, createdBy) {
  const stored = await loadStored(db);
  const unique = [...new Set(itemIds.filter(Boolean))];
  const removed = stored.itemIds.filter((id) => !unique.includes(id));
  const excludedIds = [.../* @__PURE__ */ new Set([...stored.excludedIds.filter((id) => !unique.includes(id)), ...removed])];
  await writeStored(db, { itemIds: unique, excludedIds }, createdBy);
  return { date: todayInPt(), itemIds: unique };
}
async function handleBattleList(req, res, db) {
  const url = ((req.url || "/").split("?")[0] || "/").replace(/\/+$/, "") || "/";
  const method = (req.method || "GET").toUpperCase();
  const raw = method === "GET" ? "" : await readModuleBody(req);
  const actor = await authorizeModuleActor(req, res, db, raw, /* @__PURE__ */ new Set(["chief-bot", "ramit"]));
  if (!actor) return json(res, 401, { error: "unauthorized" });
  if (url === "/api/battle-list" && method === "GET") {
    return json(res, 200, await readBattleList(db));
  }
  if (url === "/api/battle-list" && method === "PUT") {
    const body = parseJsonBody(raw) ?? {};
    const ids = Array.isArray(body.itemIds) ? body.itemIds.map(String) : [];
    const who = actor.kind === "person" ? actor.personId : actor.botId;
    return json(res, 200, await saveBattleList(db, todayInPt(), ids, who));
  }
  json(res, 404, { error: "not_found" });
}

// backend/src/wishlist.ts
init_auth();
init_module_auth();
init_util();
var WISH_SEED = [
  { id: "wish-couch", title: "Nicer (not too nice) couch", estimatedCostUsd: 1e3, notes: "Once Luke finishes potty training" },
  { id: "wish-rug", title: "Kilim wool rug", estimatedCostUsd: 600, notes: "" },
  { id: "wish-pitchers", title: "Glass or ceramic pitchers to replace plastic pitchers", estimatedCostUsd: null, notes: "" },
  { id: "wish-teapot", title: "Larger teapot with small teacups for tea time", estimatedCostUsd: null, notes: "" },
  { id: "wish-garland", title: "Live garland for the bare walls", estimatedCostUsd: null, notes: "" },
  { id: "wish-airpods", title: "New AirPods", estimatedCostUsd: null, notes: "" }
];
async function ensureWishlist(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS wish_list_items (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      estimated_cost_usd REAL,
      notes TEXT,
      checked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE TABLE IF NOT EXISTS money_checkins (
      month TEXT PRIMARY KEY,
      last_month_review TEXT,
      next_month_plan TEXT,
      overtime_notes TEXT,
      hangups TEXT,
      updated_at TEXT NOT NULL
    );
  `);
  const at = nowIso();
  for (const item of WISH_SEED) {
    const existing = await db.queryOne("SELECT id FROM wish_list_items WHERE id = ?", [item.id]);
    if (existing) continue;
    await db.run(
      `INSERT INTO wish_list_items (id, title, owner_id, estimated_cost_usd, notes, checked, created_at, updated_at, deleted_at)
       VALUES (?, ?, 'summer', ?, ?, 0, ?, ?, NULL)`,
      [item.id, item.title, item.estimatedCostUsd, item.notes, at, at]
    );
  }
}
function itemFromRow4(row) {
  return {
    id: String(row.id),
    title: String(row.title),
    ownerId: String(row.owner_id),
    estimatedCostUsd: row.estimated_cost_usd == null ? null : Number(row.estimated_cost_usd),
    notes: String(row.notes ?? ""),
    checked: Number(row.checked) === 1
  };
}
async function readWishlist(db) {
  await ensureWishlist(db);
  const month = todayInPt().slice(0, 7);
  const items = (await db.query("SELECT * FROM wish_list_items WHERE deleted_at IS NULL ORDER BY checked ASC, title ASC")).map(itemFromRow4);
  const row = await db.queryOne("SELECT * FROM money_checkins WHERE month = ?", [month]);
  return {
    items,
    checkin: {
      month,
      lastMonthReview: String(row?.last_month_review ?? ""),
      nextMonthPlan: String(row?.next_month_plan ?? ""),
      overtimeNotes: String(row?.overtime_notes ?? ""),
      hangups: String(row?.hangups ?? "")
    }
  };
}
async function handleWishlist(req, res, db) {
  const url = ((req.url || "/").split("?")[0] || "/").replace(/\/+$/, "") || "/";
  const method = (req.method || "GET").toUpperCase();
  const raw = method === "GET" ? "" : await readModuleBody(req);
  const actor = await authorizeModuleActor(req, res, db, raw, /* @__PURE__ */ new Set(["chief-bot", "ramit"]));
  if (!actor) return json(res, 401, { error: "unauthorized" });
  if (url === "/api/wishlist" && method === "GET") return json(res, 200, await readWishlist(db));
  if (url === "/api/wishlist/items" && method === "POST") {
    await ensureWishlist(db);
    const body = parseJsonBody(raw) ?? {};
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
    if (!title) return json(res, 400, { error: "title_required" });
    const id = uuid();
    const at = nowIso();
    const cost = typeof body.estimatedCostUsd === "number" ? body.estimatedCostUsd : null;
    await db.run(
      `INSERT INTO wish_list_items (id, title, owner_id, estimated_cost_usd, notes, checked, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?, NULL)`,
      [id, title, actor.kind === "person" ? actor.personId : "summer", cost, typeof body.notes === "string" ? body.notes.slice(0, 240) : "", at, at]
    );
    return json(res, 201, itemFromRow4(await db.queryOne("SELECT * FROM wish_list_items WHERE id = ?", [id])));
  }
  const itemMatch = url.match(/^\/api\/wishlist\/items\/([^/]+)$/);
  if (itemMatch && method === "PATCH") {
    await ensureWishlist(db);
    const current = await db.queryOne("SELECT * FROM wish_list_items WHERE id = ? AND deleted_at IS NULL", [itemMatch[1]]);
    if (!current) return json(res, 404, { error: "not_found" });
    const before = itemFromRow4(current);
    const body = parseJsonBody(raw) ?? {};
    const title = typeof body.title === "string" && body.title.trim() ? body.title.trim().slice(0, 120) : before.title;
    const notes = typeof body.notes === "string" ? body.notes.slice(0, 240) : before.notes;
    const cost = body.estimatedCostUsd === null ? null : typeof body.estimatedCostUsd === "number" ? body.estimatedCostUsd : before.estimatedCostUsd;
    const checked = typeof body.checked === "boolean" ? body.checked : before.checked;
    await db.run("UPDATE wish_list_items SET title = ?, notes = ?, estimated_cost_usd = ?, checked = ?, updated_at = ? WHERE id = ?", [
      title,
      notes,
      cost,
      checked ? 1 : 0,
      nowIso(),
      before.id
    ]);
    return json(res, 200, itemFromRow4(await db.queryOne("SELECT * FROM wish_list_items WHERE id = ?", [before.id])));
  }
  if (url === "/api/wishlist/checkin" && method === "PUT") {
    await ensureWishlist(db);
    const body = parseJsonBody(raw) ?? {};
    const month = todayInPt().slice(0, 7);
    const text = (value) => typeof value === "string" ? value.slice(0, 500) : "";
    const existing = await db.queryOne("SELECT month FROM money_checkins WHERE month = ?", [month]);
    const values = [text(body.lastMonthReview), text(body.nextMonthPlan), text(body.overtimeNotes), text(body.hangups), nowIso(), month];
    if (existing) {
      await db.run(
        "UPDATE money_checkins SET last_month_review = ?, next_month_plan = ?, overtime_notes = ?, hangups = ?, updated_at = ? WHERE month = ?",
        values
      );
    } else {
      await db.run(
        "INSERT INTO money_checkins (last_month_review, next_month_plan, overtime_notes, hangups, updated_at, month) VALUES (?, ?, ?, ?, ?, ?)",
        values
      );
    }
    return json(res, 200, (await readWishlist(db)).checkin);
  }
  json(res, 404, { error: "not_found" });
}

// shared/spotlight.ts
function addDays6(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
function urgencyForDate(dueDate, today, windowDays = 7) {
  if (!dueDate) return null;
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "today";
  if (dueDate <= addDays6(today, windowDays)) return "soon";
  return null;
}
function urgencyRank(urgency) {
  return urgency === "overdue" ? 0 : urgency === "today" ? 1 : 2;
}

// backend/src/spotlight.ts
init_maintenance();
init_audit();
init_auth();
init_buysell2();
init_healthcare2();
init_maintenance2();
init_module_auth();
init_trips2();
init_util();
var BOT_WRITERS11 = /* @__PURE__ */ new Set(["chief-bot", "summer-boss-bot", "cal", "mark", "maintenance", "healthcare", "vacation-planner"]);
var PREVIEW_COUNT = 6;
function ownerOf2(value) {
  return value === "bruce" || value === "summer" ? value : "shared";
}
async function ensureSpotlight(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS spotlight_dismissals (
      id TEXT PRIMARY KEY,
      dismissed_at TEXT NOT NULL,
      dismissed_by TEXT
    );
  `);
}
function sortItems(items) {
  return [...items].sort((a, b) => {
    const urgency = urgencyRank(a.urgency) - urgencyRank(b.urgency);
    if (urgency !== 0) return urgency;
    return (a.dueDate ?? "9999-12-31").localeCompare(b.dueDate ?? "9999-12-31");
  });
}
async function readSpotlight(db) {
  await ensureSpotlight(db);
  const today = todayInPt();
  const dismissed = new Set((await db.query("SELECT id FROM spotlight_dismissals")).map((row) => String(row.id)));
  const items = [];
  const todos = await readTodosMaintenance(db);
  const linkedMaintenance = new Set(todos.maintenance.filter((item) => item.todoId).map((item) => item.todoId));
  for (const todo of todos.todos) {
    if (todo.status === "done") continue;
    if (todo.snoozedUntil && todo.snoozedUntil > today) continue;
    if (todo.maintenanceId && linkedMaintenance.has(todo.id)) continue;
    const urgency = urgencyForDate(todo.dueDate, today);
    if (!urgency) continue;
    items.push({
      id: `todo:${todo.id}`,
      title: todo.title,
      urgency,
      dueDate: todo.dueDate,
      moduleId: "todos",
      moduleLabel: "To-Dos",
      owner: ownerOf2(todo.ownerId),
      action: "done",
      sourceKind: "todo",
      sourceId: todo.id
    });
  }
  for (const item of todos.maintenance) {
    const inWindow = shouldSurfaceMaintenance({
      status: item.status,
      nextDueDate: item.nextDueDate,
      leadWindowDays: item.leadWindowDays,
      snoozedUntil: item.snoozedUntil,
      today
    });
    if (!inWindow) continue;
    const urgency = urgencyForDate(item.nextDueDate, today) ?? (item.nextDueDate < today ? "overdue" : "soon");
    items.push({
      id: `maintenance:${item.id}`,
      title: `${item.assetName}: ${item.task}`,
      urgency: item.nextDueDate < today ? "overdue" : item.nextDueDate === today ? "today" : urgency,
      dueDate: item.nextDueDate,
      moduleId: "todos",
      moduleLabel: "Maintenance",
      owner: ownerOf2(item.assignedTo),
      action: "done",
      sourceKind: "maintenance",
      sourceId: item.id
    });
  }
  const buysell = await readBuySell(db);
  for (const approval of buysell.pendingApprovals) {
    items.push({
      id: `buysell:${approval.dispatchId}`,
      title: approval.title,
      urgency: "today",
      dueDate: today,
      moduleId: "purchases",
      moduleLabel: "Buy & Sell",
      owner: "shared",
      action: "review",
      sourceKind: "buysell",
      sourceId: approval.dispatchId
    });
  }
  const health = await readHealthcare(db);
  for (const visit of health.visits) {
    const urgency = urgencyForDate(visit.nextDueDate, today);
    if (!urgency) continue;
    items.push({
      id: `healthcare_visit:${visit.id}`,
      title: `${visit.personName}: ${visit.title}`,
      urgency,
      dueDate: visit.nextDueDate,
      moduleId: "healthcare",
      moduleLabel: "Healthcare",
      owner: visit.personId === "bruce" || visit.personId === "summer" ? visit.personId : "shared",
      action: "done",
      sourceKind: "healthcare_visit",
      sourceId: visit.id
    });
  }
  for (const vaccine of health.vaccines) {
    if (vaccine.status === "completed") continue;
    const urgency = urgencyForDate(vaccine.plannedTargetDate, today);
    if (!urgency) continue;
    items.push({
      id: `healthcare_vaccine:${vaccine.id}`,
      title: `${vaccine.personName}: ${vaccine.vaccine}`,
      urgency,
      dueDate: vaccine.plannedTargetDate,
      moduleId: "healthcare",
      moduleLabel: "Healthcare",
      owner: "shared",
      action: "done",
      sourceKind: "healthcare_vaccine",
      sourceId: vaccine.id
    });
  }
  const trips = await readTrips(db);
  for (const trip of trips.booked) {
    const urgency = urgencyForDate(trip.startDate, today);
    if (!urgency) continue;
    items.push({
      id: `trip:${trip.id}`,
      title: trip.title,
      urgency,
      dueDate: trip.startDate,
      moduleId: "vacation",
      moduleLabel: "Trips",
      owner: "shared",
      action: "review",
      sourceKind: "trip",
      sourceId: trip.id
    });
  }
  for (const suggestion of trips.suggestions) {
    items.push({
      id: `trip_suggestion:${suggestion.id}`,
      title: suggestion.title,
      urgency: "soon",
      dueDate: suggestion.startDate,
      moduleId: "vacation",
      moduleLabel: "Trips",
      owner: "shared",
      action: "review",
      sourceKind: "trip_suggestion",
      sourceId: suggestion.id
    });
  }
  return {
    today,
    items: sortItems(items.filter((item) => !dismissed.has(item.id))),
    previewCount: PREVIEW_COUNT
  };
}
async function dismissSpotlight(db, actor, id) {
  await ensureSpotlight(db);
  const existing = await db.queryOne("SELECT id FROM spotlight_dismissals WHERE id = ?", [id]);
  if (!existing) {
    await db.run("INSERT INTO spotlight_dismissals (id, dismissed_at, dismissed_by) VALUES (?, ?, ?)", [id, nowIso(), actorLabel(actor)]);
  }
  await writeAudit(db, {
    actor: actor.kind === "person" ? personActor(actor.personId) : actor,
    action: "update",
    entityType: "spotlight_item",
    entityId: id,
    via: actor.kind === "bot" ? "bot" : "web",
    summary: `${actorLabel(actor)} dismissed a Needs Attention item`
  });
  return readSpotlight(db);
}
async function completeSpotlight(db, actor, id) {
  const [kind, sourceId] = id.split(":");
  if (!kind || !sourceId) return { error: "invalid_id", status: 400 };
  if (kind === "todo") {
    const updated = await patchTodo(db, actor, sourceId, { status: "done" });
    if ("error" in updated) return updated;
  } else if (kind === "maintenance") {
    const updated = await completeMaintenance(db, actor, sourceId);
    if ("error" in updated) return updated;
  } else if (kind === "healthcare_visit") {
    const updated = await logVisit(db, actor, sourceId, { lastVisit: todayInPt(), nextDueDate: addDays6(todayInPt(), 365) });
    if ("error" in updated) return updated;
  } else if (kind === "healthcare_vaccine") {
    const updated = await patchVaccine(db, actor, sourceId, { status: "completed", completedDate: todayInPt() });
    if ("error" in updated) return updated;
  } else {
    return { error: "review_required", status: 409 };
  }
  return readSpotlight(db);
}
function pathOf10(req) {
  return ((req.url || "/").split("?")[0] || "/").replace(/\/+$/, "") || "/";
}
async function handleSpotlight(req, res, db) {
  const url = pathOf10(req).replace(/^\/api\/v1/, "/api");
  const method = req.method || "GET";
  const raw = method === "GET" ? "" : await readModuleBody(req);
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_WRITERS11);
  if (!actor) return;
  if (url === "/api/spotlight" && method === "GET") {
    json(res, 200, await readSpotlight(db));
    return;
  }
  const dismissMatch = url.match(/^\/api\/spotlight\/([^/]+)\/dismiss$/);
  if (dismissMatch && method === "POST") {
    json(res, 200, await dismissSpotlight(db, actor, decodeURIComponent(dismissMatch[1])));
    return;
  }
  const doneMatch = url.match(/^\/api\/spotlight\/([^/]+)\/done$/);
  if (doneMatch && method === "POST") {
    const updated = await completeSpotlight(db, actor, decodeURIComponent(doneMatch[1]));
    if ("error" in updated) return json(res, updated.status, { error: updated.error });
    json(res, 200, updated);
    return;
  }
  if (method !== "GET" && method !== "POST") {
    json(res, 405, { error: "method_not_allowed" });
    return;
  }
  parseJsonBody(raw);
  json(res, 404, { error: "not_found" });
}

// backend/src/api.ts
init_family_calendar2();

// shared/weather.ts
function weatherIcon(code) {
  if (code === 0) return "\u2600\uFE0F";
  if (code <= 3) return "\u26C5";
  if (code === 45 || code === 48) return "\u{1F32B}\uFE0F";
  if (code >= 71 && code <= 77) return "\u{1F328}\uFE0F";
  if (code >= 95) return "\u26C8\uFE0F";
  if (code >= 51) return "\u{1F327}\uFE0F";
  return "\u2601\uFE0F";
}
function clothingCallout(input) {
  const rainy = input.rainChance > 30;
  const cold = input.lowF < 45 || input.highF < 45;
  const warmDry = !rainy && input.highF >= 65;
  const windy = input.windMph >= 20;
  if (rainy && cold) return "Rain pants, shell, boots, thermal layer, fleece, and gloves.";
  if (rainy) return "Rain pants, rain shell, and boots.";
  if (cold) return "Thermal base layer, fleece, and gloves.";
  if (warmDry) return windy ? "Light layers and a sun hat, plus a wind shell." : "Light layers and a sun hat.";
  if (windy) return "A wind shell over everyday layers.";
  return "Everyday layers, with a light jacket for the morning.";
}

// backend/src/weather.ts
init_auth();
init_module_auth();
init_util();
var PLACE = "West Linn, OR";
var FORECAST_URL = "https://api.open-meteo.com/v1/forecast?latitude=45.3657&longitude=-122.6123&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code,precipitation_sum,wind_speed_10m_max&hourly=temperature_2m&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=America%2FLos_Angeles&forecast_days=7";
var BOT_READERS = /* @__PURE__ */ new Set(["chief-bot", "summer-boss-bot", "cal"]);
async function ensureWeather(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS weather_cache (
      id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      fetched_at TEXT NOT NULL
    );
  `);
}
function hourTemp(hourly, date, hour) {
  const stamp = `${date}T${hour}`;
  const index = hourly?.time?.indexOf(stamp) ?? -1;
  const value = index >= 0 ? hourly?.temperature_2m?.[index] : void 0;
  return typeof value === "number" ? Math.round(value) : null;
}
function forecastDays(payload) {
  const dates = payload.daily?.time ?? [];
  return dates.map((date, index) => {
    const highF = Math.round(payload.daily?.temperature_2m_max?.[index] ?? 0);
    const lowF = Math.round(payload.daily?.temperature_2m_min?.[index] ?? 0);
    const rainChance = Math.round(payload.daily?.precipitation_probability_max?.[index] ?? 0);
    const windMph = Math.round(payload.daily?.wind_speed_10m_max?.[index] ?? 0);
    return {
      date,
      icon: weatherIcon(payload.daily?.weather_code?.[index] ?? 3),
      highF,
      lowF,
      morningF: hourTemp(payload.hourly, date, "08:00"),
      afternoonF: hourTemp(payload.hourly, date, "15:00"),
      rainChance,
      precipIn: Number((payload.daily?.precipitation_sum?.[index] ?? 0).toFixed(2)),
      windMph,
      gearCallout: clothingCallout({ lowF, highF, rainChance, windMph })
    };
  });
}
async function readCache(db) {
  const row = await db.queryOne("SELECT payload, fetched_at FROM weather_cache WHERE id = ?", ["forecast"]);
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.payload);
    if (Array.isArray(parsed)) return { days: parsed, fetchedAt: row.fetched_at, currentTempF: null, currentLabel: null };
    if (Array.isArray(parsed.days)) {
      return { days: parsed.days, fetchedAt: row.fetched_at, currentTempF: parsed.currentTempF ?? null, currentLabel: parsed.currentLabel ?? null };
    }
    return null;
  } catch {
    return null;
  }
}
function stateFrom(days, source, fetchedAt, note, currentTempF = null, currentLabel = null) {
  const today = todayInPt();
  return {
    place: PLACE,
    today,
    source,
    fetchedAt,
    note,
    todayWeather: days.find((day) => day.date === today) ?? days[0] ?? null,
    currentTempF,
    currentLabel,
    days
  };
}
async function readWeather(db, fetcher = fetch) {
  await ensureWeather(db);
  try {
    const response = await fetcher(FORECAST_URL, { signal: AbortSignal.timeout(8e3) });
    if (!response.ok) throw new Error(`weather_${response.status}`);
    const payload = await response.json();
    const days = forecastDays(payload);
    if (days.length === 0) throw new Error("weather_empty");
    const fetchedAt = nowIso();
    const currentTempF = typeof payload.current?.temperature_2m === "number" ? Math.round(payload.current.temperature_2m) : null;
    const currentLabel = weatherIcon(payload.current?.weather_code ?? payload.daily?.weather_code?.[0] ?? 3);
    const cachedPayload = JSON.stringify({ days, currentTempF, currentLabel });
    const existing = await db.queryOne("SELECT id FROM weather_cache WHERE id = ?", ["forecast"]);
    if (existing) await db.run("UPDATE weather_cache SET payload = ?, fetched_at = ? WHERE id = ?", [cachedPayload, fetchedAt, "forecast"]);
    else await db.run("INSERT INTO weather_cache (id, payload, fetched_at) VALUES (?, ?, ?)", ["forecast", cachedPayload, fetchedAt]);
    return stateFrom(days, "live", fetchedAt, null, currentTempF, currentLabel);
  } catch {
    const cached = await readCache(db);
    if (cached) return stateFrom(cached.days, "cache", cached.fetchedAt, "Showing the last saved forecast because live weather is unavailable.", cached.currentTempF, cached.currentLabel);
    return stateFrom([], "offline", null, "Weather is offline right now. Check the forecast again when the connection is back.");
  }
}
function pathOf11(req) {
  return ((req.url || "/").split("?")[0] || "/").replace(/\/+$/, "") || "/";
}
async function handleWeather(req, res, db) {
  await ensureWeather(db);
  const url = pathOf11(req).replace(/^\/api\/v1/, "/api");
  const method = req.method || "GET";
  const raw = method === "GET" ? "" : await readModuleBody(req);
  const actor = await authorizeModuleActor(req, res, db, raw, BOT_READERS);
  if (!actor) return;
  if (url === "/api/weather" && method === "GET") {
    json(res, 200, await readWeather(db));
    return;
  }
  json(res, 404, { error: "not_found" });
}

// backend/src/api.ts
init_live_snapshot2();
init_hub();
init_push();
init_rows();
init_util();
function pathOf12(req) {
  return ((req.url || "/").split("?")[0] || "/").replace(/\/+$/, "") || "/";
}
function queryOf3(req) {
  return new URL(req.url || "/", "http://local").searchParams;
}
function headerMap3(req) {
  const out = {};
  for (const [key, value] of Object.entries(req.headers)) {
    out[key.toLowerCase()] = Array.isArray(value) ? value[0] : value;
  }
  return out;
}
async function slotManifest(db, id) {
  const row = await db.queryOne("SELECT * FROM module_slots WHERE id = ?", [id]);
  if (!row) return null;
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description ?? ""),
    status: String(row.status),
    boardOrder: Number(row.board_order),
    suggestedFillPhase: Number(row.suggested_fill_phase ?? 0),
    visual: parseJson(row.visual, {}),
    permissions: parseJson(row.permissions, {}),
    notifications: parseJson(row.notifications, {}),
    config: parseJson(row.config, {}),
    version: Number(row.version),
    deepLink: `opsalfamily://module/${row.id}`
  };
}
async function boardState(db) {
  const layoutRow = await db.queryOne("SELECT * FROM board_layout WHERE id = 1");
  const slots = [];
  for (const id of MODULE_SLOT_IDS) {
    const manifest = await slotManifest(db, id);
    if (manifest) slots.push(manifest);
  }
  await ensureMaintenance(db);
  const items = await db.query("SELECT * FROM module_items WHERE deleted_at IS NULL");
  const todos = items.filter((item) => item.slot_id === "todos");
  const todoState = await readTodosMaintenance(db);
  const openTodos = todos.filter((item) => item.status !== "done");
  const pending = await db.query("SELECT id FROM bot_dispatches WHERE status = 'awaiting_approval'");
  const brief = await latestBrief(db);
  const grocery = await readGroceryList(db);
  const meals = await readMealPlan(db);
  const studio = await readStudio(db);
  const buysell = await readBuySell(db);
  const trips = await readTrips(db);
  const freedom = await readFreedom(db);
  const healthcare = await readHealthcare(db);
  const todayDinner = meals.days[0]?.meals.find((meal) => meal.slot === "dinner");
  const layoutOrder = layoutRow ? asArray(layoutRow.slot_order) : [...MODULE_SLOT_IDS];
  return {
    layout: {
      slotOrder: layoutOrder.length ? layoutOrder : [...MODULE_SLOT_IDS],
      hiddenSlots: layoutRow ? asArray(layoutRow.hidden_slots) : [],
      theme: layoutRow ? parseJson(layoutRow.theme, {}) : {},
      version: layoutRow ? Number(layoutRow.version) : 1,
      updatedBy: layoutRow?.updated_by ?? null,
      updatedAt: layoutRow ? String(layoutRow.updated_at) : nowIso()
    },
    slots: slots.sort((a, b) => layoutOrder.indexOf(a.id) - layoutOrder.indexOf(b.id) || a.boardOrder - b.boardOrder),
    summaries: slots.map((slot) => {
      if (slot.id === "finance") {
        return {
          slotId: "finance",
          headline: "December money check-in",
          chips: [{ label: "Source", value: "Monarch", tone: "good" }],
          updatedAt: nowIso()
        };
      }
      if (slot.id === "groceries") {
        return {
          slotId: "groceries",
          headline: `${grocery.openCount} item${grocery.openCount === 1 ? "" : "s"} to grab`,
          chips: [
            { label: "Open", value: grocery.openCount, tone: "warn" },
            { label: "Stores", value: grocery.stores.filter((store) => store.openCount > 0).length, tone: "good" }
          ],
          updatedAt: nowIso()
        };
      }
      if (slot.id === "meals") {
        return {
          slotId: "meals",
          headline: todayDinner ? todayDinner.title : "Today's meals",
          chips: [{ label: "MacroFactor", value: `${Math.round(meals.targets.kcal)} kcal`, tone: "good" }],
          updatedAt: nowIso()
        };
      }
      if (slot.id === "homeschool") {
        return {
          slotId: "homeschool",
          headline: `${studio.sheets.length} morning sheet${studio.sheets.length === 1 ? "" : "s"} ready`,
          chips: [
            { label: "Stars", value: studio.rewards.stars, tone: "good" },
            { label: "Theme", value: studio.rewards.interestTheme, tone: "neutral" }
          ],
          updatedAt: nowIso()
        };
      }
      if (slot.id === "purchases") {
        return {
          slotId: "purchases",
          headline: `${buysell.searches.filter((search) => search.status === "hunting").length} active searches`,
          chips: [
            { label: "Approvals", value: buysell.pendingApprovals.length, tone: buysell.pendingApprovals.length ? "warn" : "good" },
            { label: "Listings", value: buysell.listings.length, tone: "neutral" }
          ],
          updatedAt: nowIso()
        };
      }
      if (slot.id === "vacation") {
        return {
          slotId: "vacation",
          headline: trips.horizonStatus === "booked" ? "Something is booked" : trips.horizonStatus === "in_works" ? "Something is in the works" : "Open windows ahead",
          chips: [
            { label: "Remaining", value: Math.round(trips.budget.remainingUsd), tone: "good" },
            { label: "Ideas", value: trips.suggestions.length, tone: "neutral" }
          ],
          updatedAt: nowIso()
        };
      }
      if (slot.id === "retirement") {
        return {
          slotId: "retirement",
          headline: freedom.exampleLabel ?? (freedom.fullFiHit ? "Full FI number hit" : freedom.coastFiHit ? "Coast FI number hit" : "Freedom check-in"),
          chips: [
            { label: "Coast FI", value: freedom.coastFiHit ? "Hit" : "Open", tone: freedom.coastFiHit ? "good" : "warn" },
            { label: "Year", value: freedom.aheadOfYearlyTarget ? "Ahead" : "On path", tone: freedom.aheadOfYearlyTarget ? "good" : "neutral" }
          ],
          progress: Math.min(1, freedom.tenYearProgress),
          updatedAt: nowIso()
        };
      }
      if (slot.id === "healthcare") {
        const overdue = healthcare.visits.filter((visit) => visit.status === "overdue").length;
        return {
          slotId: "healthcare",
          headline: overdue ? `${overdue} preventative visit${overdue === 1 ? "" : "s"} overdue` : "Family health check-in",
          chips: [
            { label: "Profiles", value: healthcare.profiles.length, tone: "good" },
            { label: "Due", value: healthcare.visits.filter((visit) => visit.status !== "up_to_date").length, tone: overdue ? "warn" : "neutral" }
          ],
          updatedAt: nowIso()
        };
      }
      if (slot.id === "todos") {
        return {
          slotId: "todos",
          headline: `${openTodos.length} open win${openTodos.length === 1 ? "" : "s"}`,
          chips: [
            { label: "Open", value: openTodos.length, tone: "warn" },
            { label: "Maintenance", value: todoState.todos.filter((todo) => todo.maintenanceBadge && todo.status !== "done").length, tone: "warn" }
          ],
          progress: todos.length ? (todos.length - openTodos.length) / todos.length : 0,
          updatedAt: nowIso()
        };
      }
      return {
        slotId: slot.id,
        headline: "Slot reserved",
        chips: [{ label: "Status", value: slot.status, tone: "neutral" }],
        updatedAt: nowIso()
      };
    }),
    pendingApprovals: pending.length,
    latestBriefDate: brief?.briefDate ?? null,
    items: items.map(itemFromRow)
  };
}
async function listDispatches(db, params) {
  let sql = "SELECT * FROM bot_dispatches WHERE 1=1";
  const values = [];
  if (params.get("status")) {
    sql += " AND status = ?";
    values.push(params.get("status"));
  }
  if (params.get("botId")) {
    sql += " AND target_bot = ?";
    values.push(params.get("botId"));
  }
  if (params.get("correlationId")) {
    sql += " AND correlation_id = ?";
    values.push(params.get("correlationId"));
  }
  sql += " ORDER BY updated_at DESC";
  const rows = await db.query(sql, values);
  const out = [];
  for (const row of rows) {
    const history = await db.query("SELECT * FROM dispatch_status_history WHERE dispatch_id = ? ORDER BY id ASC", [String(row.id)]);
    const approvals = await db.query("SELECT * FROM dispatch_approvals WHERE dispatch_id = ?", [String(row.id)]);
    out.push(dispatchFromRow(row, history, approvals));
  }
  return out;
}
async function handleApi(req, res, db) {
  const url = pathOf12(req);
  const method = req.method || "GET";
  if (!url.startsWith("/api/")) return false;
  try {
    if (url === "/api/session" && method === "GET") {
      await handleSession(req, res);
      return true;
    }
    if (url === "/api/health" && method === "GET") {
      const { passwordConfigured: passwordConfigured2 } = await Promise.resolve().then(() => (init_auth(), auth_exports));
      json(res, 200, { ok: true, passwordConfigured: passwordConfigured2(), dialect: db.dialect });
      return true;
    }
    if (url === "/api/unlock" && method === "POST") {
      await handleUnlock(req, res, db);
      return true;
    }
    if (url === "/api/lock" && method === "POST") {
      handleLock(req, res);
      return true;
    }
    if (url === "/api/identity" && method === "POST") {
      await handleIdentity(req, res, db);
      return true;
    }
    if ((url === "/api/finance" || url === "/api/v1/finance" || url === "/api/sync/money") && (method === "GET" || method === "POST")) {
      await handleFinance(req, res, db);
      return true;
    }
    if (url === "/api/groceries" || url.startsWith("/api/groceries/") || url === "/api/v1/groceries" || url.startsWith("/api/v1/groceries/")) {
      await handleGroceries(req, res, db);
      return true;
    }
    if (url === "/api/meals" || url.startsWith("/api/meals/") || url === "/api/v1/meals" || url.startsWith("/api/v1/meals/")) {
      await handleMeals(req, res, db);
      return true;
    }
    if (url === "/api/homeschool" || url.startsWith("/api/homeschool/") || url === "/api/v1/homeschool" || url.startsWith("/api/v1/homeschool/")) {
      await handleHomeschool(req, res, db);
      return true;
    }
    if (url === "/api/buysell" || url.startsWith("/api/buysell/") || url === "/api/purchases" || url === "/api/v1/buysell" || url.startsWith("/api/v1/buysell/") || url === "/api/v1/purchases") {
      await handleBuySell(req, res, db);
      return true;
    }
    if (url === "/api/trips" || url.startsWith("/api/trips/") || url === "/api/vacation" || url === "/api/v1/trips" || url.startsWith("/api/v1/trips/") || url === "/api/v1/vacation") {
      await handleTrips(req, res, db);
      return true;
    }
    if (url === "/api/freedom" || url.startsWith("/api/freedom/") || url === "/api/retirement" || url.startsWith("/api/retirement/") || url === "/api/v1/freedom" || url.startsWith("/api/v1/freedom/") || url === "/api/v1/retirement" || url.startsWith("/api/v1/retirement/")) {
      await handleFreedom(req, res, db);
      return true;
    }
    if (url === "/api/todos" || url.startsWith("/api/todos/") || url === "/api/maintenance" || url.startsWith("/api/maintenance/") || url === "/api/v1/todos" || url.startsWith("/api/v1/todos/") || url === "/api/v1/maintenance" || url.startsWith("/api/v1/maintenance/")) {
      await handleTodosMaintenance(req, res, db);
      return true;
    }
    if (url === "/api/battle-list" || url === "/api/v1/battle-list") {
      await handleBattleList(req, res, db);
      return true;
    }
    if (url === "/api/wishlist" || url.startsWith("/api/wishlist/") || url === "/api/v1/wishlist" || url.startsWith("/api/v1/wishlist/")) {
      await handleWishlist(req, res, db);
      return true;
    }
    if (url === "/api/healthcare" || url.startsWith("/api/healthcare/") || url === "/api/v1/healthcare" || url.startsWith("/api/v1/healthcare/")) {
      await handleHealthcare(req, res, db);
      return true;
    }
    if (url === "/api/spotlight" || url.startsWith("/api/spotlight/") || url === "/api/v1/spotlight" || url.startsWith("/api/v1/spotlight/")) {
      await handleSpotlight(req, res, db);
      return true;
    }
    if (url === "/api/sync/calendar" || url === "/api/calendar" || url.startsWith("/api/calendar/") || url === "/api/v1/calendar" || url.startsWith("/api/v1/calendar/")) {
      await handleFamilyCalendar(req, res, db);
      return true;
    }
    if (url === "/api/weather" || url === "/api/v1/weather") {
      await handleWeather(req, res, db);
      return true;
    }
    if (url === "/api/live-status" || url === "/api/v1/live-status") {
      await handleLiveStatus(req, res, db);
      return true;
    }
    if ((url === "/api/bots/webhook" || url === "/api/v1/bots/webhook") && method === "POST") {
      const raw = (await readRaw(req)).toString("utf8");
      const verified = await verifyBotRequest(db, headerMap3(req), raw);
      if ("error" in verified) {
        json(res, verified.status, { error: verified.error });
        return true;
      }
      const body = JSON.parse(raw || "{}");
      if (body.dispatchId && body.status && body.summary) {
        await reportBotResult(db, verified.botId, {
          dispatchId: String(body.dispatchId),
          botId: verified.botId,
          correlationId: String(body.correlationId ?? ""),
          status: body.status,
          awaitingHumanReview: Boolean(body.awaitingHumanReview),
          summary: String(body.summary),
          result: body.result ?? void 0,
          boardUpdates: body.boardUpdates,
          followUpEvent: body.followUpEvent,
          reportedAt: nowIso()
        });
        json(res, 202, { status: "processed" });
        return true;
      }
      if (body.botId && body.briefDate && body.sections) {
        await recordStandup(db, {
          botId: verified.botId,
          briefDate: String(body.briefDate),
          submittedAt: String(body.submittedAt ?? nowIso()),
          sections: body.sections,
          shortSummary: body.shortSummary,
          nothingToReport: Boolean(body.nothingToReport)
        });
        json(res, 202, { status: "processed" });
        return true;
      }
      const event = await ingestEvent(db, {
        type: String(body.type ?? "bot.event"),
        payload: body.payload ?? body,
        moduleSlot: isModuleSlotId(String(body.moduleSlot ?? "")) ? body.moduleSlot : void 0,
        tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
        source: { kind: "bot", botId: verified.botId },
        actor: { kind: "bot", botId: verified.botId },
        idempotencyKey: headerMap3(req)["x-opsal-idempotency-key"]
      });
      json(res, 202, { eventId: event.id, correlationId: event.correlationId, status: event.status });
      return true;
    }
    const person = await requireMember(req, res);
    if (!person) return true;
    if ((url === "/api/me" || url === "/api/v1/me") && method === "GET") {
      json(res, 200, {
        person,
        displayName: FAMILY_MEMBERS[person].displayName,
        role: "admin",
        fullAdmin: true,
        capabilities: ADMIN_CAPABILITIES
      });
      return true;
    }
    if ((url === "/api/board" || url === "/api/v1/board") && method === "GET") {
      json(res, 200, await boardState(db));
      return true;
    }
    if ((url === "/api/board/layout" || url === "/api/v1/board/layout") && method === "PUT") {
      const body = await readJson(req);
      const current = await db.queryOne("SELECT * FROM board_layout WHERE id = 1");
      const version = Number(req.headers["if-match"] ?? body.version ?? current?.version ?? 1);
      if (current && Number(current.version) !== version && req.headers["if-match"]) {
        json(res, 409, { code: "version_conflict", message: "Reload and retry" });
        return true;
      }
      const slotOrder = Array.isArray(body.slotOrder) ? body.slotOrder.map(String) : asArray(current?.slot_order);
      const hidden = Array.isArray(body.hiddenSlots) ? body.hiddenSlots.map(String) : asArray(current?.hidden_slots);
      await db.run("UPDATE board_layout SET slot_order = ?, hidden_slots = ?, theme = ?, version = version + 1, updated_by = ?, updated_at = ? WHERE id = 1", [
        db.dialect === "sqlite" ? jsonParam(db, slotOrder) : `{${slotOrder.join(",")}}`,
        db.dialect === "sqlite" ? jsonParam(db, hidden) : `{${hidden.join(",")}}`,
        jsonParam(db, body.theme ?? parseJson(current?.theme, {})),
        person,
        nowIso()
      ]);
      await writeAudit(db, {
        actor: personActor(person),
        action: "reorder",
        entityType: "board_layout",
        entityId: "1",
        via: "web",
        before: current,
        after: { slotOrder, hidden },
        summary: `${person} updated the board layout`
      });
      json(res, 200, (await boardState(db)).layout);
      return true;
    }
    if ((url === "/api/modules" || url === "/api/v1/modules") && method === "GET") {
      const slots = [];
      for (const id of MODULE_SLOT_IDS) slots.push(await slotManifest(db, id));
      json(res, 200, slots);
      return true;
    }
    const moduleMatch = url.match(/^\/api(?:\/v1)?\/modules\/([^/]+)$/);
    if (moduleMatch && method === "GET") {
      const slot = await slotManifest(db, moduleMatch[1]);
      if (!slot) json(res, 404, { code: "not_found", message: "Unknown slot" });
      else json(res, 200, slot);
      return true;
    }
    if (moduleMatch && method === "PATCH") {
      const body = await readJson(req);
      const current = await db.queryOne("SELECT * FROM module_slots WHERE id = ?", [moduleMatch[1]]);
      if (!current) {
        json(res, 404, { code: "not_found", message: "Unknown slot" });
        return true;
      }
      await db.run(
        "UPDATE module_slots SET status = COALESCE(?, status), config = ?, visual = ?, version = version + 1, updated_by_kind = ?, updated_by_person = ?, updated_at = ? WHERE id = ?",
        [
          typeof body.status === "string" ? body.status : null,
          jsonParam(db, body.config ?? parseJson(current.config, {})),
          jsonParam(db, body.visual ?? parseJson(current.visual, {})),
          "person",
          person,
          nowIso(),
          moduleMatch[1]
        ]
      );
      await writeAudit(db, {
        actor: personActor(person),
        action: "configure",
        entityType: "module_slot",
        entityId: moduleMatch[1],
        moduleSlot: isModuleSlotId(moduleMatch[1]) ? moduleMatch[1] : void 0,
        via: "web",
        before: current,
        after: body,
        summary: `${person} configured ${moduleMatch[1]}`
      });
      json(res, 200, await slotManifest(db, moduleMatch[1]));
      return true;
    }
    const itemsMatch = url.match(/^\/api(?:\/v1)?\/modules\/([^/]+)\/items$/);
    if (itemsMatch && method === "GET") {
      const rows = await db.query("SELECT * FROM module_items WHERE slot_id = ? AND deleted_at IS NULL ORDER BY created_at DESC", [itemsMatch[1]]);
      json(res, 200, rows.map(itemFromRow));
      return true;
    }
    if (itemsMatch && method === "POST") {
      const body = await readJson(req);
      const id = uuid();
      const tags = Array.isArray(body.tags) ? body.tags.map(String) : [];
      const at = nowIso();
      await db.run(
        `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, updated_by_kind, updated_by_person, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'person', ?, 'person', ?, ?, ?)`,
        [
          id,
          itemsMatch[1],
          String(body.kind ?? "todo"),
          String(body.title ?? "Untitled"),
          String(body.status ?? "open"),
          db.dialect === "sqlite" ? jsonParam(db, tags) : `{${tags.join(",")}}`,
          jsonParam(db, body.data ?? {}),
          typeof body.ownerId === "string" ? body.ownerId : person,
          person,
          person,
          at,
          at
        ]
      );
      const item = itemFromRow(await db.queryOne("SELECT * FROM module_items WHERE id = ?", [id]));
      await writeAudit(db, {
        actor: personActor(person),
        action: "create",
        entityType: "module_item",
        entityId: id,
        moduleSlot: isModuleSlotId(itemsMatch[1]) ? itemsMatch[1] : void 0,
        via: "web",
        after: item,
        summary: `${person} created ${item.title}`
      });
      if (itemsMatch[1] === "todos") {
        await ingestEvent(db, {
          type: tags.length ? "todo.tagged" : "todo.created",
          payload: { todoId: id, title: item.title, itemName: item.title, ...item.data },
          moduleSlot: "todos",
          tags,
          source: { kind: "app", personId: person, surface: "web" },
          actor: personActor(person)
        });
      }
      json(res, 201, itemFromRow(await db.queryOne("SELECT * FROM module_items WHERE id = ?", [id])));
      return true;
    }
    const itemMatch = url.match(/^\/api(?:\/v1)?\/modules\/([^/]+)\/items\/([^/]+)$/);
    if (itemMatch && method === "PATCH") {
      const body = await readJson(req);
      const current = await db.queryOne("SELECT * FROM module_items WHERE id = ? AND deleted_at IS NULL", [itemMatch[2]]);
      if (!current) {
        json(res, 404, { code: "not_found", message: "Unknown item" });
        return true;
      }
      const tags = Array.isArray(body.tags) ? body.tags.map(String) : asArray(current.tags);
      const status = typeof body.status === "string" ? body.status : String(current.status);
      await db.run(
        "UPDATE module_items SET title = ?, status = ?, tags = ?, data = ?, owner_id = ?, version = version + 1, updated_by_kind = ?, updated_by_person = ?, updated_at = ? WHERE id = ?",
        [
          typeof body.title === "string" ? body.title : String(current.title),
          status,
          db.dialect === "sqlite" ? jsonParam(db, tags) : `{${tags.join(",")}}`,
          jsonParam(db, body.data ?? parseJson(current.data, {})),
          typeof body.ownerId === "string" ? body.ownerId : current.owner_id == null ? null : String(current.owner_id),
          "person",
          person,
          nowIso(),
          itemMatch[2]
        ]
      );
      const item = itemFromRow(await db.queryOne("SELECT * FROM module_items WHERE id = ?", [itemMatch[2]]));
      await writeAudit(db, {
        actor: personActor(person),
        action: status === "done" ? "complete" : "update",
        entityType: "module_item",
        entityId: item.id,
        moduleSlot: isModuleSlotId(itemMatch[1]) ? itemMatch[1] : void 0,
        via: "web",
        before: current,
        after: item,
        summary: `${person} updated ${item.title}`
      });
      const prevTags = asArray(current.tags);
      if (itemMatch[1] === "todos" && tags.some((tag) => !prevTags.includes(tag))) {
        await ingestEvent(db, {
          type: "todo.tagged",
          payload: { todoId: item.id, title: item.title, itemName: item.title },
          moduleSlot: "todos",
          tags,
          source: { kind: "app", personId: person, surface: "web" },
          actor: personActor(person)
        });
      }
      if (itemMatch[1] === "todos" && status === "done" && current.status !== "done") {
        await ingestEvent(db, {
          type: "todo.completed",
          payload: { todoId: item.id, title: item.title },
          moduleSlot: "todos",
          tags,
          source: { kind: "app", personId: person, surface: "web" },
          actor: personActor(person)
        });
      }
      json(res, 200, item);
      return true;
    }
    if (itemMatch && method === "DELETE") {
      await db.run("UPDATE module_items SET deleted_at = ?, updated_by_kind = ?, updated_by_person = ? WHERE id = ?", [nowIso(), "person", person, itemMatch[2]]);
      await writeAudit(db, {
        actor: personActor(person),
        action: "delete",
        entityType: "module_item",
        entityId: itemMatch[2],
        via: "web",
        summary: `${person} deleted an item`
      });
      res.statusCode = 204;
      res.end();
      return true;
    }
    if ((url === "/api/devices" || url === "/api/v1/devices") && method === "POST") {
      const body = await readJson(req);
      const id = typeof body.deviceId === "string" ? body.deviceId : uuid();
      const channels = Array.isArray(body.enabledChannels) ? body.enabledChannels.map(String) : ["urgent", "approvals", "morning_brief", "bot_updates", "gentle_nudge"];
      const existing = await db.queryOne("SELECT id, owner_id FROM devices WHERE id = ?", [id]);
      if (existing && existing.owner_id !== person) {
        json(res, 403, { error: "forbidden" });
        return true;
      }
      if (existing) {
        await db.run("UPDATE devices SET push_token = ?, enabled_channels = ?, last_seen_at = ? WHERE id = ? AND owner_id = ?", [
          String(body.pushToken ?? ""),
          db.dialect === "sqlite" ? jsonParam(db, channels) : `{${channels.join(",")}}`,
          nowIso(),
          id,
          person
        ]);
      } else {
        await db.run(
          `INSERT INTO devices (id, owner_id, platform, push_token, app_version, os_version, device_model, enabled_channels, registered_at, last_seen_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            person,
            body.platform === "android" ? "android" : "web",
            String(body.pushToken ?? `web-${id}`),
            String(body.appVersion ?? "0.1.0"),
            body.osVersion ? String(body.osVersion) : null,
            body.deviceModel ? String(body.deviceModel) : null,
            db.dialect === "sqlite" ? jsonParam(db, channels) : `{${channels.join(",")}}`,
            nowIso(),
            nowIso()
          ]
        );
      }
      json(res, 200, { deviceId: id, owner: person, platform: body.platform ?? "web", pushToken: body.pushToken, enabledChannels: channels });
      return true;
    }
    if ((url === "/api/notifications/preferences/quiet-hours" || url === "/api/v1/notifications/preferences/quiet-hours") && method === "GET") {
      const row = await db.queryOne("SELECT * FROM quiet_hours_policies WHERE user_id = ?", [person]);
      json(res, 200, row ? policyFromRow(row) : null);
      return true;
    }
    if ((url === "/api/notifications/preferences/quiet-hours" || url === "/api/v1/notifications/preferences/quiet-hours") && method === "PUT") {
      const body = await readJson(req);
      await db.run(
        "UPDATE quiet_hours_policies SET enabled = ?, windows = ?, behavior = ?, allow_channels = ?, shift_aware = ?, updated_by = ?, updated_at = ? WHERE user_id = ?",
        [
          db.dialect === "sqlite" ? body.enabled === false ? 0 : 1 : body.enabled !== false,
          jsonParam(db, body.windows ?? []),
          String(body.behavior ?? "hold_until_end"),
          db.dialect === "sqlite" ? jsonParam(db, body.allowChannels ?? ["urgent"]) : `{${(body.allowChannels ?? ["urgent"]).join(",")}}`,
          db.dialect === "sqlite" ? body.shiftAware ? 1 : 0 : Boolean(body.shiftAware),
          person,
          nowIso(),
          person
        ]
      );
      await writeAudit(db, {
        actor: personActor(person),
        action: "configure",
        entityType: "notification_rule",
        entityId: `quiet-hours:${person}`,
        via: "web",
        after: body,
        summary: `${person} updated quiet hours`
      });
      const row = await db.queryOne("SELECT * FROM quiet_hours_policies WHERE user_id = ?", [person]);
      json(res, 200, row ? policyFromRow(row) : body);
      return true;
    }
    if ((url === "/api/notifications/rules" || url === "/api/v1/notifications/rules") && method === "GET") {
      json(res, 200, await db.query("SELECT * FROM notification_rules"));
      return true;
    }
    if ((url === "/api/notifications/rules" || url === "/api/v1/notifications/rules") && method === "POST") {
      const body = await readJson(req);
      const id = String(body.id ?? uuid());
      await db.run(
        `INSERT INTO notification_rules (id, name, enabled, trigger_event, module_slot, channel, recipients, title_template, body_template, deep_link, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          String(body.name ?? "Rule"),
          db.dialect === "sqlite" ? 1 : true,
          String(body.triggerEventType ?? body.trigger_event ?? "custom"),
          body.moduleSlot ? String(body.moduleSlot) : null,
          String(body.channel ?? "gentle_nudge"),
          String(body.recipients ?? "both"),
          String(body.titleTemplate ?? body.title_template ?? "Notice"),
          String(body.bodyTemplate ?? body.body_template ?? ""),
          body.deepLink ? String(body.deepLink) : null,
          person,
          nowIso()
        ]
      );
      await writeAudit(db, {
        actor: personActor(person),
        action: "create",
        entityType: "notification_rule",
        entityId: id,
        via: "web",
        after: body,
        summary: `${person} created a notification rule`
      });
      json(res, 201, { id });
      return true;
    }
    if ((url === "/api/notifications/test" || url === "/api/v1/notifications/test") && method === "POST") {
      const body = await readJson(req).catch(() => ({}));
      await dispatchPush(db, [person], {
        channel: typeof body.channel === "string" ? body.channel : "gentle_nudge",
        priority: "normal",
        title: "Opsal Family test push",
        body: "If you can read this, push dispatch is wired.",
        deepLink: "opsalfamily://board"
      });
      json(res, 202, { queued: true, stubbed: !process.env.FCM_PROJECT_ID });
      return true;
    }
    if ((url === "/api/bots" || url === "/api/v1/bots") && method === "GET") {
      const rows = await db.query("SELECT id, display_name, owner, status, transport, writable_slots, allowed_event_types, default_autonomy, notes FROM bot_sources");
      json(
        res,
        200,
        rows.map((row) => ({
          id: row.id,
          displayName: row.display_name,
          owner: row.owner,
          status: row.status,
          transport: row.transport,
          writableSlots: asArray(row.writable_slots),
          allowedEventTypes: asArray(row.allowed_event_types),
          defaultAutonomy: row.default_autonomy,
          notes: row.notes
        }))
      );
      return true;
    }
    if ((url === "/api/hub/events" || url === "/api/v1/hub/events" || url === "/api/bus/events") && method === "GET") {
      const params = queryOf3(req);
      let sql = "SELECT * FROM bus_events WHERE 1=1";
      const values = [];
      if (params.get("correlationId")) {
        sql += " AND correlation_id = ?";
        values.push(params.get("correlationId"));
      }
      if (params.get("type")) {
        sql += " AND type = ?";
        values.push(params.get("type"));
      }
      sql += " ORDER BY received_at DESC LIMIT 100";
      json(res, 200, (await db.query(sql, values)).map(eventFromRow));
      return true;
    }
    if ((url === "/api/hub/events" || url === "/api/v1/hub/events" || url === "/api/bus/events") && method === "POST") {
      const body = await readJson(req);
      const event = await ingestEvent(db, {
        type: String(body.type ?? ""),
        payload: body.payload ?? {},
        moduleSlot: isModuleSlotId(String(body.moduleSlot ?? "")) ? body.moduleSlot : void 0,
        tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
        autonomyTier: body.autonomyTier,
        correlationId: typeof body.correlationId === "string" ? body.correlationId : void 0,
        source: { kind: "app", personId: person, surface: "web" },
        actor: personActor(person)
      });
      json(res, 202, event);
      return true;
    }
    const eventMatch = url.match(/^\/api(?:\/v1)?\/hub\/events\/([^/]+)$/);
    if (eventMatch && method === "GET") {
      const row = await db.queryOne("SELECT * FROM bus_events WHERE id = ?", [eventMatch[1]]);
      if (!row) {
        json(res, 404, { code: "not_found", message: "Unknown event" });
        return true;
      }
      const related = await db.query("SELECT * FROM bus_events WHERE correlation_id = ? ORDER BY received_at ASC", [String(row.correlation_id)]);
      json(res, 200, {
        event: eventFromRow(row),
        relatedEvents: related.map(eventFromRow),
        dispatches: await listDispatches(db, new URLSearchParams({ correlationId: String(row.correlation_id) }))
      });
      return true;
    }
    if ((url === "/api/hub/routing-rules" || url === "/api/v1/hub/routing-rules") && method === "GET") {
      json(res, 200, (await db.query("SELECT * FROM routing_rules ORDER BY priority ASC")).map(ruleFromRow));
      return true;
    }
    if ((url === "/api/hub/dispatches" || url === "/api/v1/hub/dispatches" || url === "/api/approvals") && method === "GET") {
      json(res, 200, await listDispatches(db, queryOf3(req)));
      return true;
    }
    const dispatchMatch = url.match(/^\/api(?:\/v1)?\/hub\/dispatches\/([^/]+)$/);
    if (dispatchMatch && method === "GET") {
      const dispatch = await getDispatch(db, dispatchMatch[1]);
      if (!dispatch) json(res, 404, { code: "not_found", message: "Unknown dispatch" });
      else json(res, 200, dispatch);
      return true;
    }
    const decisionMatch = url.match(/^\/api(?:\/v1)?\/hub\/dispatches\/([^/]+)\/decision$/);
    if (decisionMatch && method === "POST") {
      const body = await readJson(req);
      try {
        const dispatch = await decideDispatch(db, decisionMatch[1], person, body.decision, {
          note: typeof body.note === "string" ? body.note : void 0,
          decidedVia: typeof body.decidedVia === "string" ? body.decidedVia : "web",
          chosenOption: body.chosenOption ?? void 0
        });
        json(res, 200, dispatch);
      } catch (error) {
        const status = error.status ?? 400;
        json(res, status, { code: "decision_failed", message: error instanceof Error ? error.message : "failed" });
      }
      return true;
    }
    const cancelMatch = url.match(/^\/api(?:\/v1)?\/hub\/dispatches\/([^/]+)\/cancel$/);
    if (cancelMatch && method === "POST") {
      await db.run("UPDATE bot_dispatches SET status = 'cancelled', updated_at = ? WHERE id = ?", [nowIso(), cancelMatch[1]]);
      json(res, 200, await getDispatch(db, cancelMatch[1]));
      return true;
    }
    const retryMatch = url.match(/^\/api(?:\/v1)?\/hub\/dispatches\/([^/]+)\/retry$/);
    if (retryMatch && method === "POST") {
      await db.run("UPDATE bot_dispatches SET status = 'queued', updated_at = ? WHERE id = ? AND status = 'failed'", [nowIso(), retryMatch[1]]);
      json(res, 200, await getDispatch(db, retryMatch[1]));
      return true;
    }
    if ((url === "/api/hub/demo/appointment" || url === "/api/v1/hub/demo/appointment") && method === "POST") {
      const body = await readJson(req).catch(() => ({}));
      const event = await ingestEvent(db, {
        type: "health.appointment_needed",
        payload: {
          patient: String(body.patient ?? "Kid"),
          provider: String(body.provider ?? "pediatrician"),
          reason: String(body.reason ?? "checkup"),
          preferredDates: Array.isArray(body.preferredDates) ? body.preferredDates : ["2026-12-23", "2026-12-24", "2026-12-26"],
          flaggedBy: "healthcare"
        },
        moduleSlot: "todos",
        tags: ["appointment"],
        source: { kind: "bot", botId: "healthcare" },
        actor: { kind: "bot", botId: "healthcare", onBehalfOf: person }
      });
      json(res, 202, event);
      return true;
    }
    if ((url === "/api/briefs/standups" || url === "/api/v1/briefs/standups" || url === "/api/brief/standups") && method === "POST") {
      json(res, 401, { error: "hmac_required" });
      return true;
    }
    if ((url === "/api/brief/latest" || url === "/api/briefs/latest") && method === "GET") {
      json(res, 200, await latestBrief(db));
      return true;
    }
    const briefMatch = url.match(/^\/api(?:\/v1)?\/briefs\/([^/]+)$/);
    if (briefMatch && method === "GET") {
      const brief = await getBrief(db, briefMatch[1]) ?? await assembleBrief(db, briefMatch[1]);
      json(res, 200, brief);
      return true;
    }
    const publishMatch = url.match(/^\/api(?:\/v1)?\/briefs\/([^/]+)\/publish$/);
    if (publishMatch && method === "POST") {
      json(res, 200, await publishBrief(db, publishMatch[1]));
      return true;
    }
    if ((url === "/api/audit" || url === "/api/v1/audit") && method === "GET") {
      const params = queryOf3(req);
      let sql = "SELECT * FROM audit_log WHERE 1=1";
      const values = [];
      if (params.get("entityType")) {
        sql += " AND entity_type = ?";
        values.push(params.get("entityType"));
      }
      if (params.get("person")) {
        sql += " AND actor_person = ?";
        values.push(params.get("person"));
      }
      sql += " ORDER BY id DESC LIMIT 100";
      json(res, 200, await db.query(sql, values));
      return true;
    }
    json(res, 404, { error: "not_found" });
    return true;
  } catch (error) {
    console.error(error);
    if (!res.headersSent) json(res, 500, { error: "server_error", message: error instanceof Error ? error.message : "failed" });
    return true;
  }
}

// server/hosted-api.ts
init_auth();
init_db();

// backend/src/seed.ts
import { randomBytes } from "node:crypto";
import fs2 from "node:fs";
import path2 from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
init_event_bus();
init_notifications();
init_buysell2();
init_finance();
init_maintenance2();
init_healthcare2();
init_meals();
init_trips2();

// backend/src/summer-tracker.ts
init_db();
init_buysell2();
init_healthcare2();
init_maintenance2();
init_trips2();
init_util();
var SEED_ID = "summer-todo-tracker-v1";
var TODOS = [
  { id: "st-peloton", title: "Post Peloton ($275) on FB Marketplace", owner: "shared", dueDate: "2026-12-21", timeframe: "today", tags: ["sell", "buysell"], priority: "high", module: "buysell", moduleId: "st-listing-peloton" },
  { id: "st-thule", title: "Post Thule Chariot Cheetah Double ($200) on FB Marketplace", owner: "shared", dueDate: "2026-12-21", timeframe: "today", tags: ["sell", "buysell"], priority: "high", module: "buysell", moduleId: "st-listing-thule" },
  { id: "st-fossil", title: "Finish the Fossil math test (~50% done)", owner: "summer", dueDate: "2026-12-21", timeframe: "today", tags: ["homeschool"], priority: "high", module: "homeschool", moduleId: "st-homeschool-fossil" },
  { id: "st-xmas-traditions", title: "Plan intentional Christmas Eve & Christmas Day traditions (wet-felted ornaments, Christmas lights night walk with hot cocoa)", owner: "summer", dueDate: "2026-12-25", timeframe: "this_week", tags: ["home"], module: "trips", moduleId: "st-trip-xmas-walk" },
  { id: "st-wrap", title: "Wrap presents & buy Christmas candy", owner: "summer", dueDate: "2026-12-25", timeframe: "before_dec_31", tags: ["errand"], priority: "high" },
  { id: "st-parents", title: "Stop by Bruce's parents' house for kids' gifts", owner: "shared", dueDate: "2026-12-31", timeframe: "before_dec_31", tags: ["errand"] },
  { id: "st-potato", title: "Make potato salad for Sun Dec 27 Tazdale family dinner in Detroit, OR", owner: "summer", dueDate: "2026-12-27", timeframe: "before_dec_31", tags: ["home"] },
  { id: "st-powells", title: "Pick up Powell's Books order #100015563375 on Hawthorne (held until Jan 2)", owner: "summer", dueDate: "2027-01-02", timeframe: "before_dec_31", tags: ["errand"] },
  { id: "st-library", title: "Return Sandy library book & check fees", owner: "summer", dueDate: "2026-12-31", timeframe: "before_dec_31", tags: ["errand"] },
  { id: "st-quilt", title: "Finish the quilt", owner: "summer", dueDate: "2026-12-31", timeframe: "before_dec_31", tags: ["home"] },
  { id: "st-molly", title: "Get together with neighbor Molly over Christmas break", owner: "summer", dueDate: "2026-12-31", timeframe: "before_dec_31", tags: ["home"] },
  { id: "st-rosemary", title: "Rosemary's Circle Round consignment appt Wed Dec 30 12:30\u20131 PM (3808 N Williams Ave #120, ~20 items size 2\u20133y)", owner: "summer", dueDate: "2026-12-30", timeframe: "before_dec_31", tags: ["sell", "buysell", "appointment"], module: "buysell", moduleId: "st-consign-rosemary" },
  { id: "st-allie", title: "Text Allie to schedule bike drop-off", owner: "summer", dueDate: "2026-12-31", timeframe: "before_dec_31", tags: ["errand"] },
  { id: "st-katie", title: "Supplies for frozen cinnamon rolls with Katie", owner: "summer", dueDate: "2026-12-31", timeframe: "before_dec_31", tags: ["errand"] },
  { id: "st-annon-compound", title: "Compounded $ for Annon", owner: "summer", dueDate: "2026-12-31", timeframe: "before_dec_31", tags: ["home"] },
  { id: "st-reunion", title: "Reunion step-away coaching / hand off class reunion duties", owner: "summer", dueDate: "2027-01-04", timeframe: "january", tags: ["home"] },
  { id: "st-timberline-plan", title: "Confirm Timberline plan (Jan 24\u201327) & roof rack rental", owner: "shared", dueDate: "2027-01-24", timeframe: "january", tags: ["trips"], priority: "high", module: "trips", moduleId: "st-trip-timberline" },
  { id: "st-lantern", title: "Timberline lantern stroll", owner: "shared", dueDate: "2027-01-25", timeframe: "january", tags: ["trips"], module: "trips", moduleId: "st-trip-lantern" },
  { id: "st-chains", title: "Snow chains / snow socks for 2026 Toyota Sienna (needed before Dec 24 Detroit OR drive & Jan 24 Timberline)", owner: "bruce", dueDate: "2026-12-24", timeframe: "before_dec_31", tags: ["buysell", "maintenance"], priority: "high", module: "maintenance", moduleId: "st-maint-chains" },
  { id: "st-boots", title: "Boots & skins for Annon", owner: "summer", dueDate: "2027-01-24", timeframe: "january", tags: ["buysell"], module: "buysell", moduleId: "st-search-boots" },
  { id: "st-ato", title: "Ato shoes/socks/lifejacket", owner: "summer", dueDate: "2027-01-24", timeframe: "january", tags: ["errand"] },
  { id: "st-bruce-shoes", title: "Two pairs of shoes for Bruce", owner: "bruce", dueDate: "2027-01-24", timeframe: "january", tags: ["errand"] },
  { id: "st-toyota", title: "Toyota maintenance before snow trip", owner: "bruce", dueDate: "2027-01-20", timeframe: "january", tags: ["maintenance"], priority: "high", module: "maintenance", moduleId: "st-maint-toyota" },
  { id: "st-potty", title: "Potty train Luke during Bruce's time off (leaning before Timberline)", owner: "shared", dueDate: "2027-01-24", timeframe: "january", tags: ["home"] },
  { id: "st-blanket", title: "Plan blanket with Grandma using linen sheet", owner: "summer", dueDate: "2027-01-31", timeframe: "january", tags: ["home"] },
  { id: "st-insurance", title: "Talk with Bruce about future insurance changes (Regence vs. Kaiser) + PCP/dentist/medical catch-up", owner: "shared", dueDate: "2027-01-31", timeframe: "january", tags: ["healthcare"], priority: "high", module: "healthcare", moduleId: "st-health-insurance" },
  { id: "st-hsa", title: "Move HSA from Ameriflex to a more usable system", owner: "summer", dueDate: "2027-01-31", timeframe: "january", tags: ["healthcare"] },
  { id: "st-trust", title: "Finish funding the trust", owner: "shared", dueDate: "2027-01-31", timeframe: "january", tags: ["home"] },
  { id: "st-yubi", title: "Finish setting up YubiKeys for password security", owner: "shared", dueDate: "2027-01-31", timeframe: "january", tags: ["home"] },
  { id: "st-soap", title: "Make laundry soap", owner: "summer", dueDate: "2027-01-15", timeframe: "january", tags: ["home"] },
  { id: "st-sinking", title: "Create home maintenance sinking fund (1% of home value)", owner: "shared", dueDate: "2027-01-31", timeframe: "january", tags: ["home", "maintenance"] },
  { id: "st-friend-40", title: "Best friend's 40th (Feb 9 \u2014 Corvallis riverfront lantern walk vs. two-family walk)", owner: "summer", dueDate: "2027-02-09", timeframe: "feb_march", tags: ["trips"], module: "trips", moduleId: "st-trip-friend-40" },
  { id: "st-anne", title: "Anne Marie's 40th idea (Timberline XC outing w/ drinks & croissants)", owner: "summer", dueDate: "2027-02-28", timeframe: "feb_march", tags: ["trips"], module: "trips", moduleId: "st-trip-anne" },
  { id: "st-bruce-bday", title: "Bruce's birthday (Mar 24 \u2014 water rescue expert training drill for Annon, Summer, Bruce)", owner: "shared", dueDate: "2027-03-24", timeframe: "feb_march", tags: ["trips"], module: "trips", moduleId: "st-trip-bruce-bday" },
  { id: "st-priscilla", title: "Call Priscilla to plan March birthday (Bend trip or silent disco)", owner: "summer", dueDate: "2027-03-15", timeframe: "feb_march", tags: ["trips"], module: "trips", moduleId: "st-trip-priscilla" },
  { id: "st-bend", title: "Plan Bend trip in more detail & validate Bend trip in Feb", owner: "summer", dueDate: "2027-02-15", timeframe: "feb_march", tags: ["trips"], module: "trips", moduleId: "st-trip-bend" },
  { id: "st-newport", title: "Plan Newport trip in more detail", owner: "summer", dueDate: "2027-03-31", timeframe: "feb_march", tags: ["trips"], module: "trips", moduleId: "st-trip-newport" },
  { id: "st-gmail", title: "Gmail inbox zero + gather paid/followed program PDFs (Swim Babies, Mary Sherry art week, Minimalist Mom)", owner: "summer", dueDate: null, timeframe: "someday", tags: ["home"] },
  { id: "st-photos", title: "Photos backup -> organize -> wall prints -> photo books", owner: "summer", dueDate: null, timeframe: "someday", tags: ["home"] },
  { id: "st-homeschool-topics", title: "Homeschool topics (Kathleen Hema sex ed, budgeting specifics, traditions like national anthem, music & dance curriculum)", owner: "summer", dueDate: null, timeframe: "someday", tags: ["homeschool"], module: "homeschool", moduleId: "st-homeschool-topics" },
  { id: "st-wishlist", title: "Prioritized buy wish list", owner: "summer", dueDate: null, timeframe: "someday", tags: ["buysell"] },
  { id: "st-ipad", title: "Lock down iPad apps & bad channels (Screen Time / Content & Privacy Restrictions)", owner: "summer", dueDate: null, timeframe: "someday", tags: ["home"] },
  { id: "st-journal", title: "Summer journal writing", owner: "summer", dueDate: null, timeframe: "someday", tags: ["home"] },
  { id: "st-garage", title: "Garage cleanup day (give away 100 items)", owner: "shared", dueDate: null, timeframe: "someday", tags: ["sell", "home"] }
];
function tagsParam2(db, tags) {
  return db.dialect === "sqlite" ? jsonParam(db, tags) : `{${tags.join(",")}}`;
}
function ownerDb2(owner) {
  return owner === "shared" ? null : owner;
}
async function insertTodo(db, todo, at) {
  const existing = await db.queryOne("SELECT id FROM module_items WHERE id = ?", [todo.id]);
  if (existing) return;
  await db.run(
    `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, updated_by_kind, updated_by_person, created_at, updated_at)
     VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, ?, 1, 'system', NULL, 'system', NULL, ?, ?)`,
    [
      todo.id,
      todo.title,
      tagsParam2(db, todo.tags),
      jsonParam(db, {
        priority: todo.priority ?? "normal",
        dueDate: todo.dueDate,
        timeframe: todo.timeframe,
        notes: todo.notes ?? "",
        module: todo.module ?? null,
        moduleId: todo.moduleId ?? null,
        seed: SEED_ID
      }),
      ownerDb2(todo.owner),
      at,
      at
    ]
  );
}
async function seedBuySell(db, at) {
  await ensureBuySell(db);
  const listings = [
    { id: "st-listing-peloton", title: "Peloton", price: 275, description: "Active listing from Summer tracker. Post on FB Marketplace." },
    { id: "st-listing-thule", title: "Thule Chariot Cheetah Double", price: 200, description: "Active listing from Summer tracker. Post on FB Marketplace." }
  ];
  for (const listing of listings) {
    const existing = await db.queryOne("SELECT id FROM sale_listings WHERE id = ?", [listing.id]);
    if (existing) continue;
    await db.run(
      `INSERT INTO sale_listings (id, title, description, sale_price_usd, pickup_location, status, dispatch_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'drafted', NULL, ?, ?)`,
      [listing.id, listing.title, listing.description, listing.price, "Address-protected pickup", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"]
    );
  }
  const searches = [
    { id: "st-search-chains", title: "Snow chains / snow socks for 2026 Toyota Sienna", budget: 180 },
    { id: "st-search-boots", title: "Boots & skins for Annon", budget: 250 }
  ];
  for (const search of searches) {
    const existing = await db.queryOne("SELECT id FROM buy_searches WHERE id = ?", [search.id]);
    if (existing) continue;
    await db.run(
      `INSERT INTO buy_searches (id, title, sources, budget_usd, urgency, timing, outreach_status, outreach_notes, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'hunting', ?, ?)`,
      [search.id, search.title, jsonParam(db, ["facebook", "craigslist", "local"]), search.budget, "soon", "Needed before snow travel", "none", "Seeded from Summer tracker.", at, at]
    );
  }
}
async function seedTrips(db, at) {
  await ensureTrips(db);
  const trips = [
    { id: "st-trip-timberline", title: "Timberline trip", start: "2027-01-24", end: "2027-01-27", notes: "Confirm plan and roof rack rental." },
    { id: "st-trip-lantern", title: "Timberline lantern stroll", start: "2027-01-25", end: "2027-01-25", notes: "During the Timberline stay." },
    { id: "st-trip-xmas-walk", title: "Christmas lights night walk with hot cocoa", start: "2026-12-24", end: "2026-12-25", notes: "Part of Christmas Eve and Christmas Day traditions." },
    { id: "st-trip-friend-40", title: "Best friend's 40th lantern walk", start: "2027-02-09", end: "2027-02-09", notes: "Corvallis riverfront lantern walk vs. two-family walk." },
    { id: "st-trip-anne", title: "Anne Marie's 40th Timberline XC outing", start: "2027-02-20", end: "2027-02-20", notes: "Timberline XC outing with drinks and croissants." },
    { id: "st-trip-bend", title: "Bend trip", start: "2027-02-16", end: "2027-02-18", notes: "Validate and plan the February Bend trip in more detail." },
    { id: "st-trip-priscilla", title: "Priscilla's March birthday", start: "2027-03-15", end: "2027-03-15", notes: "Bend trip or silent disco." },
    { id: "st-trip-bruce-bday", title: "Bruce's birthday water rescue drill", start: "2027-03-24", end: "2027-03-24", notes: "Water rescue expert training drill." },
    { id: "st-trip-newport", title: "Newport trip", start: "2027-03-20", end: "2027-03-22", notes: "Plan the Newport trip in more detail." }
  ];
  for (const trip of trips) {
    const existing = await db.queryOne("SELECT id FROM trip_items WHERE id = ?", [trip.id]);
    if (existing) continue;
    await db.run(
      `INSERT INTO trip_items (id, title, status, start_date, end_date, cost_usd, ambition_id, calendar_sync_status, notes, created_at, updated_at)
       VALUES (?, ?, 'in_works', ?, ?, 0, NULL, 'queued_for_calendar', ?, ?, ?)`,
      [trip.id, trip.title, trip.start, trip.end, trip.notes, at, at]
    );
  }
}
async function seedHomeschool(db) {
  await ensureHomeschool(db);
  await db.exec(`
    CREATE TABLE IF NOT EXISTS homeschool_topics (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      notes TEXT,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  const topics = [
    { id: "st-homeschool-fossil", title: "Finish the Fossil math test", notes: "About 50% done." },
    { id: "st-topic-hema", title: "Kathleen Hema sex ed", notes: "Upcoming curriculum topic." },
    { id: "st-topic-budget", title: "Budgeting specifics", notes: "Upcoming curriculum topic." },
    { id: "st-topic-anthem", title: "Traditions like national anthem", notes: "Upcoming curriculum topic." },
    { id: "st-topic-music", title: "Music & dance curriculum", notes: "Upcoming curriculum topic." }
  ];
  const at = nowIso();
  for (const topic of topics) {
    const existing = await db.queryOne("SELECT id FROM homeschool_topics WHERE id = ?", [topic.id]);
    if (!existing) {
      await db.run("INSERT INTO homeschool_topics (id, title, notes, status, updated_at) VALUES (?, ?, ?, ?, ?)", [topic.id, topic.title, topic.notes, "open", at]);
    }
  }
  const sheets = await listSheets(db, todayInPt());
  const son = sheets.find((sheet) => sheet.kidId === "son");
  if (son && !son.checklist.some((task) => task.label.includes("Fossil math test"))) {
    const next = {
      ...son,
      checklist: [...son.checklist, { id: "st-homeschool-fossil", label: "Finish the Fossil math test (~50% done)" }]
    };
    await db.run("UPDATE homeschool_sheets SET payload = ?, updated_at = ? WHERE id = ?", [jsonParam(db, next), at, son.id]);
  }
}
async function seedHealthcare(db, at) {
  await ensureHealthcare(db);
  await db.run(
    `UPDATE health_insurance_rows SET notes = ?, template = 0 WHERE category = 'Open questions'`,
    ["Talk with Bruce about future insurance changes (Regence vs. Kaiser) and PCP/dentist/medical catch-up for the whole family."]
  );
  const existing = await db.queryOne("SELECT id FROM health_visits WHERE id = ?", ["st-health-insurance"]);
  if (!existing) {
    await db.run(
      `INSERT INTO health_visits (id, person_id, kind, title, last_visit, next_due_date, notes, template, updated_at)
       VALUES (?, 'summer', 'follow_up', ?, NULL, '2027-01-31', ?, 0, ?)`,
      ["st-health-insurance", "Family PCP / dentist / medical catch-up", "Tied to the Regence vs Kaiser discussion.", at]
    );
  }
}
async function seedMaintenance(db, at) {
  await ensureMaintenance(db);
  const items = [
    { id: "st-maint-toyota", asset: "2026 Toyota Sienna", task: "Pre-snow-trip maintenance", due: "2027-01-20", todo: "st-toyota" },
    { id: "st-maint-chains", asset: "2026 Toyota Sienna", task: "Snow chains / snow socks check", due: "2026-12-24", todo: "st-chains" }
  ];
  for (const item of items) {
    const existing = await db.queryOne("SELECT id FROM maintenance_items WHERE id = ?", [item.id]);
    if (existing) continue;
    await db.run(
      `INSERT INTO maintenance_items (id, asset_name, task, category, interval_days, last_completed_date, next_due_date, lead_window_days, assigned_to, notes, status, calendar_sync_status, snoozed_until, todo_id, created_at, updated_at)
       VALUES (?, ?, ?, 'vehicles', 365, NULL, ?, 21, 'bruce', ?, 'active', 'queued_for_calendar', NULL, ?, ?, ?)`,
      [item.id, item.asset, item.task, item.due, "Seeded from Summer tracker.", item.todo, at, at]
    );
  }
  await surfaceDueMaintenance(db);
}
async function ensureSummerTracker(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS hub_seeds (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
  const applied = await db.queryOne("SELECT id FROM hub_seeds WHERE id = ?", [SEED_ID]);
  const at = nowIso();
  if (!applied) {
    for (const todo of TODOS) await insertTodo(db, todo, at);
    await seedBuySell(db, at);
    await seedTrips(db, at);
    await seedHomeschool(db);
    await seedHealthcare(db, at);
    await seedMaintenance(db, at);
    await db.run("INSERT INTO hub_seeds (id, applied_at) VALUES (?, ?)", [SEED_ID, at]);
  } else {
    await seedBuySell(db, at);
    await seedTrips(db, at);
    await seedHomeschool(db);
    await seedHealthcare(db, at);
    await seedMaintenance(db, at);
  }
  for (const todo of TODOS.filter((item) => item.id === "st-toyota" || item.id === "st-chains")) {
    const maintenance = todo.moduleId ? await db.queryOne("SELECT last_completed_date FROM maintenance_items WHERE id = ?", [todo.moduleId]) : null;
    if (maintenance?.last_completed_date) continue;
    await db.run("UPDATE module_items SET status = ?, data = ?, updated_at = ? WHERE id = ?", [
      "open",
      jsonParam(db, {
        priority: todo.priority ?? "normal",
        dueDate: todo.dueDate,
        timeframe: todo.timeframe,
        notes: todo.notes ?? "",
        module: todo.module ?? null,
        moduleId: todo.moduleId ?? null,
        seed: SEED_ID
      }),
      at,
      todo.id
    ]);
  }
}

// backend/src/dec28-seed.ts
init_db();
init_util();
var TODOS2 = [
  {
    id: "dec28-govee",
    title: "Troubleshoot or replace the Govee lights on the left-hand side",
    timeframe: "soon"
  },
  {
    id: "dec28-lawn",
    title: "Reseed the lawn in spring, including thatching and leveling",
    timeframe: "spring"
  },
  {
    id: "dec28-cubbies",
    title: "Find and reorder 3 broken plastic refrigerator cubbies",
    timeframe: "someday"
  },
  {
    id: "dec28-fence",
    title: "Stain the fence and possibly stain the concrete in the spring",
    timeframe: "spring"
  }
];
async function ensureDec28Seed(db) {
  const at = nowIso();
  for (const todo of TODOS2) {
    const existing = await db.queryOne("SELECT id FROM module_items WHERE id = ?", [todo.id]);
    if (existing) continue;
    await db.run(
      `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, created_by_bot, updated_by_kind, updated_by_person, updated_by_bot, created_at, updated_at)
       VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, 'summer', 1, 'person', 'summer', NULL, 'person', 'summer', NULL, ?, ?)`,
      [
        todo.id,
        todo.title,
        db.dialect === "sqlite" ? jsonParam(db, ["maintenance", "home"]) : "{maintenance,home}",
        jsonParam(db, {
          priority: "normal",
          timeframe: todo.timeframe,
          notes: "House maintenance",
          module: "maintenance",
          durationMinutes: 30,
          scope: "one-shot",
          seed: "dec28"
        }),
        at,
        at
      ]
    );
  }
}

// backend/src/dec29-seed.ts
init_db();
init_util();
var EVENTS = [
  { id: "cal-2026-12-29-debit", title: "Debit Day \xB7 Bruce off", date: "2026-12-29", start: null, end: null },
  { id: "cal-2026-12-29-lessons", title: "Annon: Morning Lessons \u2013 Print Day 8 (j)", date: "2026-12-29", start: "08:00", end: "08:20" },
  { id: "cal-2026-12-29-tire", title: "Discount Tire Rotation", date: "2026-12-29", start: "09:30", end: "10:30" },
  { id: "cal-2026-12-29-bike", title: "Clean and pack up the bike", date: "2026-12-29", start: "10:30", end: "11:30" },
  { id: "cal-2026-12-29-fireplace", title: "Milwaukie Heating & Cooling \u2013 Fireplace Inspection", date: "2026-12-29", start: "13:00", end: "15:00" },
  { id: "cal-2026-12-29-library", title: "Library Board Games and Chess (La Center Library)", date: "2026-12-29", start: "13:00", end: "16:00" },
  { id: "cal-2026-12-29-ember", title: "Green Ember read-aloud: ch. 22\u201323", date: "2026-12-29", start: "19:30", end: "19:50" },
  { id: "cal-2026-12-30-circle", title: "Circle Round Day with Rosemary @ 12:30?", date: "2026-12-30", start: null, end: null },
  { id: "cal-2026-12-30-lessons", title: "Annon: Morning Lessons \u2013 Print Day 9 (f)", date: "2026-12-30", start: "08:00", end: "08:20" },
  { id: "cal-2026-12-30-hike", title: "Salmon Morgan Creek Hike (Brush Prairie, WA)", date: "2026-12-30", start: "10:30", end: "12:00" },
  { id: "cal-2026-12-30-rosemary", title: "Summer Opsal and Circle Round (3808 N Williams Ave #120)", date: "2026-12-30", start: "12:30", end: "13:00" },
  { id: "cal-2026-12-30-ember", title: "Green Ember read-aloud: ch. 24", date: "2026-12-30", start: "19:30", end: "19:50" },
  { id: "cal-2026-12-31-lessons", title: "Annon: Morning Lessons \u2013 Print Day 10 (k)", date: "2026-12-31", start: "08:00", end: "08:20" },
  { id: "cal-2026-12-31-ember", title: "Green Ember read-aloud: ch. 25", date: "2026-12-31", start: "19:30", end: "19:50" },
  { id: "cal-2027-01-01-shift", title: "Bruce Work Station 20", date: "2027-01-01", start: null, end: null, notes: "7:00 AM 24-hour shift \xB7 TVF&R Station 20, Newberg" },
  { id: "cal-2027-01-01-ember", title: "Green Ember read-aloud: day off (optional catch-up)", date: "2027-01-01", start: "19:30", end: "19:50" }
];
var TODOS3 = [
  { id: "dec29-fireplace", title: "Fireplace fixing" },
  { id: "dec29-drywall", title: "Drywall patching & cleaning" },
  { id: "dec29-irish-dance", title: "Irish dance" },
  { id: "dec29-chair-covers", title: "Chair covers" },
  { id: "dec29-snow-socks", title: "Buy snow socks" },
  { id: "dec29-toyota", title: "Schedule Toyota maintenance" }
];
async function ensureDec29Seed(db) {
  const at = nowIso();
  for (const event of EVENTS) {
    const existing = await db.queryOne("SELECT id FROM calendar_events WHERE id = ?", [event.id]);
    if (existing) continue;
    await db.run(
      "INSERT INTO calendar_events (id, title, start_date, end_date, start_time, end_time, notes, source, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [event.id, event.title, event.date, event.date, event.start, event.end, "notes" in event ? event.notes : "", "seed", at]
    );
  }
  const shift = await db.queryOne("SELECT id FROM calendar_shifts WHERE id = ?", ["shift-2027-01-01"]);
  if (!shift) {
    await db.run("INSERT INTO calendar_shifts (id, shift_date, label, start_time, end_time, updated_at) VALUES (?, ?, ?, ?, ?, ?)", [
      "shift-2027-01-01",
      "2027-01-01",
      "Bruce Work Station 20",
      "07:00",
      null,
      at
    ]);
  }
  for (const [index, todo] of TODOS3.entries()) {
    const existing = await db.queryOne("SELECT id FROM module_items WHERE id = ?", [todo.id]);
    if (existing) continue;
    await db.run(
      `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, created_by_bot, updated_by_kind, updated_by_person, updated_by_bot, created_at, updated_at)
       VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, 'summer', 1, 'person', 'summer', NULL, 'person', 'summer', NULL, ?, ?)`,
      [todo.id, todo.title, db.dialect === "sqlite" ? jsonParam(db, []) : "{}", jsonParam(db, { priority: "normal", timeframe: "soon", sortOrder: index + 1, seed: "dec29" }), at, at]
    );
  }
}

// backend/src/seed.ts
init_live_snapshot2();

// backend/src/dec30-reconcile.ts
init_db();
init_util();
var SEED_ID2 = "dec30-528-sync";
var COMPLETIONS = [
  { match: (title) => /^schedule toyota maintenance\b/i.test(title), completedAt: "2026-12-30T13:28:00.000Z" },
  { match: (title) => /fireplace fixing/i.test(title), completedAt: "2026-12-29T20:00:00.000Z" },
  { match: (title) => /^text allie\b/i.test(title), completedAt: "2026-12-30T13:28:00.000Z" },
  { match: (title) => /get together with (neighbor )?molly\b/i.test(title), completedAt: "2026-12-30T13:28:00.000Z" },
  { match: (title) => /rosemary/i.test(title) && /circle round/i.test(title), completedAt: "2026-12-30T13:28:00.000Z" },
  { match: (title) => /^call priscilla\b/i.test(title), completedAt: "2026-12-30T13:28:00.000Z" },
  { match: (title) => /garage cleanup day/i.test(title), completedAt: "2026-12-30T13:28:00.000Z" },
  { match: (title) => /plan blanket with grandma/i.test(title), completedAt: "2026-12-30T13:28:00.000Z" }
];
function isBendTrip(title) {
  return /bend trip/i.test(title) && !/priscilla/i.test(title);
}
function isValleyLantern(title) {
  return /valley lantern walk/i.test(title);
}
async function markComplete(db, row, completedAt) {
  const data = parseJson(row.data, {});
  const next = { ...data, completedAt: typeof data.completedAt === "string" ? data.completedAt : completedAt };
  await db.run("UPDATE module_items SET status = ?, data = ?, updated_at = ? WHERE id = ?", ["done", jsonParam(db, next), completedAt, String(row.id)]);
}
async function dropDuplicates(db, rows, keepId) {
  if (rows.length < 2) return;
  const ranked = [...rows].sort((a, b) => {
    if (keepId) {
      if (String(a.id) === keepId) return -1;
      if (String(b.id) === keepId) return 1;
    }
    return String(a.created_at).localeCompare(String(b.created_at));
  });
  const at = ranked[0] ? String(ranked[0].updated_at) : (/* @__PURE__ */ new Date()).toISOString();
  for (const extra of ranked.slice(1)) {
    await db.run("UPDATE module_items SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL", [at, at, String(extra.id)]);
  }
}
async function ensureDec30Reconcile(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS hub_seeds (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
  const applied = await db.queryOne("SELECT id FROM hub_seeds WHERE id = ?", [SEED_ID2]);
  if (applied) return;
  const todos = await db.query("SELECT * FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL");
  for (const row of todos) {
    const title = String(row.title);
    const rule = COMPLETIONS.find((item) => item.match(title));
    if (!rule) continue;
    await markComplete(db, row, rule.completedAt);
  }
  const remaining = await db.query("SELECT * FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL");
  await dropDuplicates(
    db,
    remaining.filter((row) => isBendTrip(String(row.title))),
    "st-bend"
  );
  await dropDuplicates(
    db,
    remaining.filter((row) => isValleyLantern(String(row.title)))
  );
  await db.run("INSERT INTO hub_seeds (id, applied_at) VALUES (?, ?)", [SEED_ID2, "2026-12-30T13:28:00.000Z"]);
}

// backend/src/jan1-todos.ts
init_db();
init_util();
var TODOS4 = [
  {
    id: "jan1-fence",
    title: "Repair temporary fence",
    notes: "Temporary fence repair after the tree came down.",
    sortOrder: 900
  },
  {
    id: "jan1-brad-deductible",
    title: "Prepare to pay neighbor Brad $1,000 for insurance deductible",
    notes: "Good-neighbor payment toward Brad's ~$1,000 insurance deductible from our tree falling on his house \u2014 ready when they approach us.",
    sortOrder: 901
  }
];
async function ensureJan1Todos(db) {
  const at = nowIso();
  for (const todo of TODOS4) {
    const existingId = await db.queryOne("SELECT id FROM module_items WHERE id = ?", [todo.id]);
    if (existingId) continue;
    const existingTitle = await db.queryOne(
      "SELECT id FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL AND title = ?",
      [todo.title]
    );
    if (existingTitle) continue;
    await db.run(
      `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, created_by_bot, updated_by_kind, updated_by_person, updated_by_bot, created_at, updated_at)
       VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, NULL, 1, 'system', NULL, NULL, 'system', NULL, NULL, ?, ?)`,
      [
        todo.id,
        todo.title,
        db.dialect === "sqlite" ? jsonParam(db, []) : "{}",
        jsonParam(db, { priority: "normal", timeframe: "soon", notes: todo.notes, sortOrder: todo.sortOrder, seed: "jan1" }),
        at,
        at
      ]
    );
  }
}

// backend/src/jan1-batch1.ts
init_db();
init_util();
var SEED_ID3 = "jan1-batch1-reconcile";
var ITEMS = [
  { id: "b1-govee-phone", title: "Add Govee lights to Summer's phone", note: "Carried over from Dec 31", match: (title) => /govee/i.test(title) && /phone/i.test(title) },
  { id: "b1-library", title: "Return the Sandy library book and check for library fees", note: "Carried over from Dec 30", match: (title) => /sandy library/i.test(title) },
  { id: "b1-thank-you", title: "Thank-you card for Teresa and Judy Opsal", note: "Carried over from Dec 30", match: (title) => /thank-you card/i.test(title) && /teresa/i.test(title) },
  { id: "b1-quilt", title: "Finish the quilt", note: "Carried over from Dec 31", match: (title) => /^finish the quilt$/i.test(title) },
  { id: "b1-peloton", title: "Post Peloton ($275) on FB Marketplace", note: "Today", match: (title) => /peloton/i.test(title) && /marketplace|facebook|fb/i.test(title) },
  { id: "b1-thule", title: "Post Thule Chariot Cheetah Double ($200) on FB Marketplace", note: "Today", match: (title) => /thule/i.test(title) && /marketplace|facebook|fb/i.test(title) },
  { id: "b1-snow-socks", title: "Buy snow socks", note: "Soon", match: (title) => /^buy snow socks$/i.test(title) },
  {
    id: "b1-anne",
    title: "Plan Anne Marie's 40th birthday",
    note: "Soon \xB7 Tue Feb 9 \u2014 Jess from Bend coming; Corvallis/Albany restaurant + Misogi sauna gift card",
    match: (title) => /anne marie/i.test(title)
  },
  { id: "b1-compound", title: "Compounded $ for Annon", note: "Soon \xB7 pending since Dec 5", match: (title) => /compounded \$ for annon/i.test(title) },
  {
    id: "b1-fence",
    title: "Repair temporary fence",
    note: "Sat Jan 2",
    scheduledDate: "2027-01-02",
    match: (title) => /repair temporary fence/i.test(title) || /^fix broken fence$/i.test(title)
  },
  { id: "b1-1password", title: "Troubleshoot 1Password", note: "Sat Jan 2", scheduledDate: "2027-01-02", match: (title) => /1password/i.test(title) },
  {
    id: "b1-reunion",
    title: "Reunion step-away coaching \u2014 hand off class reunion duties",
    note: "Mon Jan 4",
    scheduledDate: "2027-01-04",
    match: (title) => /reunion step-away/i.test(title) || /class reunion/i.test(title)
  },
  { id: "b1-timberline", title: "Confirm Timberline plan (Jan 24\u201327) and roof rack rental", note: "January", match: (title) => /timberline plan/i.test(title) },
  { id: "b1-boots", title: "Boots and skins for Annon", note: "January", match: (title) => /boots/i.test(title) && /annon/i.test(title) },
  { id: "b1-ato", title: "Ato \u2014 shoes, socks, lifejacket", note: "January", match: (title) => /^ato\b/i.test(title) },
  { id: "b1-bruce-shoes", title: "Two pairs of shoes for Bruce", note: "January", match: (title) => /shoes for bruce/i.test(title) },
  {
    id: "b1-insurance",
    title: "Talk with Bruce about future insurance changes, primary care doctors, dentist & medical catch-up",
    note: "January",
    match: (title) => /future insurance changes/i.test(title)
  },
  { id: "b1-hsa", title: "Move HSA from Ameriflex to a more usable system", note: "January", match: (title) => /hsa from ameriflex/i.test(title) },
  { id: "b1-trust", title: "Finish funding the trust", note: "January", match: (title) => /funding the trust/i.test(title) },
  { id: "b1-yubi", title: "Finish setting up YubiKeys for password security", note: "January", match: (title) => /yubikey/i.test(title) },
  { id: "b1-soap", title: "Make laundry soap", note: "Mid-January", match: (title) => /^make laundry soap$/i.test(title) },
  { id: "b1-sinking", title: "Create home maintenance sinking fund (1% of home value)", note: "January", match: (title) => /sinking fund/i.test(title) },
  {
    id: "b1-govee-left",
    title: "Troubleshoot or replace Govee lights on left-hand side",
    note: "January",
    match: (title) => /govee/i.test(title) && /left-hand/i.test(title)
  },
  { id: "b1-dump", title: "Dump run", note: "January", match: (title) => /^dump run$/i.test(title) }
];
function enrichNote(current, addition) {
  const note = current.trim();
  if (!note) return addition;
  if (note.includes(addition)) return note;
  return `${note} \xB7 ${addition}`.slice(0, 500);
}
async function ensureJan1Batch1(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS hub_seeds (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
  const applied = await db.queryOne("SELECT id FROM hub_seeds WHERE id = ?", [SEED_ID3]);
  if (applied) return;
  const rows = await db.query("SELECT * FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL");
  const at = nowIso();
  for (const item of ITEMS) {
    const matches2 = rows.filter((row) => item.match(String(row.title)));
    const done = matches2.find((row) => String(row.status) === "done");
    if (done) continue;
    const open = matches2.find((row) => String(row.status) !== "done");
    if (open) {
      const data = parseJson(open.data, {});
      const next = {
        ...data,
        notes: enrichNote(typeof data.notes === "string" ? data.notes : "", item.note),
        scheduledDate: item.scheduledDate ?? (typeof data.scheduledDate === "string" ? data.scheduledDate : null)
      };
      await db.run("UPDATE module_items SET data = ?, updated_at = ? WHERE id = ?", [jsonParam(db, next), at, String(open.id)]);
      continue;
    }
    await db.run(
      `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, created_by_bot, updated_by_kind, updated_by_person, updated_by_bot, created_at, updated_at)
       VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, NULL, 1, 'system', NULL, NULL, 'system', NULL, NULL, ?, ?)`,
      [
        item.id,
        item.title,
        db.dialect === "sqlite" ? jsonParam(db, []) : "{}",
        jsonParam(db, {
          priority: "normal",
          timeframe: "soon",
          notes: item.note,
          scheduledDate: item.scheduledDate ?? null,
          sortOrder: 800,
          seed: SEED_ID3
        }),
        at,
        at
      ]
    );
  }
  await db.run("INSERT INTO hub_seeds (id, applied_at) VALUES (?, ?)", [SEED_ID3, at]);
}

// backend/src/jan1-batch23.ts
init_db();
init_util();
var SEED_ID4 = "jan1-batch23-reconcile";
var OPEN_ITEMS = [
  {
    id: "b2-water-rescue",
    title: "Find a water rescue expert to run a training drill (Annon, Summer, Bruce)",
    note: "Mar 24 (Bruce's birthday)",
    scheduledDate: "2027-03-24",
    match: (title) => /water rescue/i.test(title) || /bruce's birthday/i.test(title)
  },
  { id: "b2-bend", title: "Validate Bend trip in Feb", note: "Feb\u2013Mar \xB7 pending since Dec 1", match: (title) => /bend trip/i.test(title) && !/priscilla/i.test(title) },
  { id: "b2-newport", title: "Plan the Newport trip in more detail", note: "Feb\u2013Mar", match: (title) => /newport trip/i.test(title) },
  { id: "b2-akle", title: "Make mushroom linen Nordfjord-style akle couch quilt", note: "Someday", match: (title) => /nordfjord|akle couch quilt/i.test(title) },
  { id: "b2-gmail", title: "Gmail \u2014 get every inbox to zero (save photos/videos & paid program PDFs)", note: "Someday", match: (title) => /gmail/i.test(title) },
  { id: "b2-photos", title: "Photos \u2014 back up, organize, print new wall photos, and make photo books", note: "Someday", match: (title) => /^photos\b/i.test(title) },
  { id: "b2-homeschool", title: "Homeschool topics (Kathleen Hema free preview first, budgeting, traditions, music/dance)", note: "Someday", match: (title) => /homeschool topics/i.test(title) },
  { id: "b2-ipad", title: "Text the iPad from bad channels", note: "Someday \xB7 pending since Sep 19", match: (title) => /ipad/i.test(title) && /channel/i.test(title) },
  { id: "b2-journal", title: "Journal writing summer", note: "Someday \xB7 pending since Jul 2", match: (title) => /journal writing/i.test(title) },
  { id: "b2-lawn", title: "Reseed the lawn in spring (including thatching and leveling)", note: "Spring", match: (title) => /reseed the lawn/i.test(title) },
  { id: "b2-stain", title: "Stain the fence and possibly stain the concrete in the spring", note: "Spring", match: (title) => /stain the fence/i.test(title) },
  { id: "b2-cubbies", title: "Find and reorder 3 broken plastic refrigerator cubbies", note: "Someday", match: (title) => /refrigerator cubbies/i.test(title) },
  { id: "b2-drywall", title: "Drywall patching & cleaning", note: "Someday", match: (title) => /drywall patching/i.test(title) },
  { id: "b2-irish", title: "Look into Irish dance", note: "Someday", match: (title) => /irish dance/i.test(title) },
  { id: "b2-chairs", title: "Decide on chair covers", note: "Someday", match: (title) => /chair covers/i.test(title) },
  { id: "b2-makeup", title: "Permanent makeup", note: "Someday", match: (title) => /permanent makeup/i.test(title) },
  { id: "b2-hubcap", title: "Tesla hubcap", note: "Someday", match: (title) => /tesla hubcap/i.test(title) },
  { id: "b2-legos", title: "Sell Legos per pound", note: "Someday", match: (title) => /legos per pound/i.test(title) },
  { id: "b2-george", title: "Get leather couch to George", note: "Someday", match: (title) => /leather couch to george/i.test(title) },
  { id: "b2-tax", title: "Set appointment with tax advisor (look into 4547 & estimate tax hit for selling our place in 2027 or 2028)", note: "Someday", match: (title) => /tax advisor/i.test(title) }
];
var DONE_ITEMS = [
  { id: "b3-molly", title: "Get together with neighbor Molly over Christmas break", completedAt: "2026-12-30T20:00:00.000Z", match: (title) => /molly/i.test(title) && /together/i.test(title) },
  { id: "b3-toyota", title: "Schedule Toyota maintenance", completedAt: "2026-12-30T20:00:00.000Z", match: (title) => /^schedule toyota maintenance\b/i.test(title) },
  { id: "b3-allie", title: "Text Allie to confirm they're going tomorrow", completedAt: "2026-12-30T20:00:00.000Z", match: (title) => /^text allie\b/i.test(title) },
  { id: "b3-fireplace", title: "Fireplace fixing", completedAt: "2026-12-30T20:00:00.000Z", match: (title) => /fireplace fixing/i.test(title) },
  { id: "b3-priscilla", title: "Call Priscilla to plan her March birthday", completedAt: "2026-12-30T20:00:00.000Z", match: (title) => /^call priscilla\b/i.test(title) },
  { id: "b3-garage", title: "Garage cleanup day \u2014 give away 100 items", completedAt: "2026-12-30T20:00:00.000Z", match: (title) => /garage cleanup/i.test(title) },
  { id: "b3-rosemary", title: "Rosemary's Circle Round consignment appointment", completedAt: "2026-12-30T20:00:00.000Z", match: (title) => /rosemary/i.test(title) && /circle round/i.test(title) },
  { id: "b3-blanket", title: "Plan the blanket with Grandma using the linen sheet", completedAt: "2026-12-30T20:00:00.000Z", match: (title) => /blanket with grandma/i.test(title) },
  { id: "b3-potty", title: "Potty train Luke during a block of Bruce's time off", completedAt: "2027-01-01T20:00:00.000Z", match: (title) => /potty train luke/i.test(title) },
  { id: "b3-lantern", title: "Timberline lantern stroll plan", completedAt: "2027-01-01T20:00:00.000Z", match: (title) => /timberline lantern stroll/i.test(title) },
  { id: "b3-powells", title: "Pick up Powell's Books order", completedAt: "2027-01-01T20:00:00.000Z", match: (title) => /powell'?s books/i.test(title) },
  { id: "b3-katie", title: "Get supplies for frozen cinnamon rolls with Katie", completedAt: "2027-01-01T20:00:00.000Z", match: (title) => /cinnamon rolls with katie/i.test(title) }
];
async function insertTodo2(db, id, title, notes, scheduledDate, status, completedAt) {
  const at = completedAt ?? nowIso();
  await db.run(
    `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, created_by_bot, updated_by_kind, updated_by_person, updated_by_bot, created_at, updated_at)
     VALUES (?, 'todos', 'todo', ?, ?, ?, ?, NULL, 1, 'system', NULL, NULL, 'system', NULL, NULL, ?, ?)`,
    [
      id,
      title,
      status,
      db.dialect === "sqlite" ? jsonParam(db, []) : "{}",
      jsonParam(db, { priority: "normal", timeframe: "soon", notes, scheduledDate, completedAt, sortOrder: 850, seed: SEED_ID4 }),
      at,
      at
    ]
  );
}
async function ensureJan1Batch23(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS hub_seeds (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
  const applied = await db.queryOne("SELECT id FROM hub_seeds WHERE id = ?", [SEED_ID4]);
  if (applied) return;
  const rows = await db.query("SELECT * FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL");
  for (const item of OPEN_ITEMS) {
    const matches2 = rows.filter((row) => item.match(String(row.title)));
    if (matches2.some((row) => String(row.status) === "done")) continue;
    const open = matches2.find((row) => String(row.status) !== "done");
    if (open) {
      if (!item.scheduledDate) continue;
      const data = parseJson(open.data, {});
      if (typeof data.scheduledDate === "string" && data.scheduledDate) continue;
      await db.run("UPDATE module_items SET data = ? WHERE id = ?", [
        jsonParam(db, { ...data, scheduledDate: item.scheduledDate }),
        String(open.id)
      ]);
      continue;
    }
    await insertTodo2(db, item.id, item.title, item.note, item.scheduledDate ?? null, "open", null);
  }
  const latest = await db.query("SELECT * FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL");
  for (const item of DONE_ITEMS) {
    const matches2 = latest.filter((row) => item.match(String(row.title)));
    if (matches2.some((row) => String(row.status) === "done")) continue;
    const open = matches2.find((row) => String(row.status) !== "done");
    if (open) {
      const data = parseJson(open.data, {});
      const completedAt = typeof data.completedAt === "string" ? data.completedAt : item.completedAt;
      await db.run("UPDATE module_items SET status = ?, data = ?, updated_at = ? WHERE id = ?", [
        "done",
        jsonParam(db, { ...data, completedAt }),
        completedAt,
        String(open.id)
      ]);
      continue;
    }
    await insertTodo2(db, item.id, item.title, "", null, "done", item.completedAt);
  }
  await ensureWishlist(db);
  const knife = await db.queryOne("SELECT id FROM wish_list_items WHERE deleted_at IS NULL AND title LIKE '%serrated knife%'");
  if (!knife) {
    const at = nowIso();
    await db.run(
      `INSERT INTO wish_list_items (id, title, owner_id, estimated_cost_usd, notes, checked, created_at, updated_at, deleted_at)
       VALUES (?, ?, 'summer', NULL, '', 0, ?, ?, NULL)`,
      ["wish-serrated-knife", "Flat serrated knife", at, at]
    );
  }
  await db.run("INSERT INTO hub_seeds (id, applied_at) VALUES (?, ?)", [SEED_ID4, nowIso()]);
}

// backend/src/jan1-annon.ts
init_db();
init_util();
var SEED_ID5 = "jan1-annon-todos";
var TODOS5 = [
  {
    id: "jan1-annon-shoes",
    title: "Teach Annon to tie his shoes",
    notes: "Before winter break ends (January)",
    sortOrder: 910,
    match: (title) => /tie (his |annon'?s )?shoes/i.test(title) || /teach annon to tie/i.test(title)
  },
  {
    id: "jan1-annon-life-vest",
    title: "Buy life vest for Annon",
    notes: "January / Soon \xB7 long-standing item \u2014 don't want to be caught without one when needed",
    sortOrder: 911,
    match: (title) => {
      if (/^ato\b/i.test(title) && /shoes/i.test(title) && /socks/i.test(title)) return false;
      return /life ?vest/i.test(title) || /lifejacket/i.test(title) && /annon|ato/i.test(title);
    }
  }
];
async function ensureJan1AnnonTodos(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS hub_seeds (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
  const applied = await db.queryOne("SELECT id FROM hub_seeds WHERE id = ?", [SEED_ID5]);
  if (applied) return;
  const rows = await db.query("SELECT id, title, status FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL");
  const at = nowIso();
  for (const todo of TODOS5) {
    const existingId = await db.queryOne("SELECT id FROM module_items WHERE id = ?", [todo.id]);
    if (existingId) continue;
    const match = rows.find((row) => todo.match(String(row.title)));
    if (match) continue;
    await db.run(
      `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, created_by_bot, updated_by_kind, updated_by_person, updated_by_bot, created_at, updated_at)
       VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, NULL, 1, 'system', NULL, NULL, 'system', NULL, NULL, ?, ?)`,
      [
        todo.id,
        todo.title,
        db.dialect === "sqlite" ? jsonParam(db, []) : "{}",
        jsonParam(db, { priority: "normal", timeframe: "soon", notes: todo.notes, sortOrder: todo.sortOrder, seed: SEED_ID5 }),
        at,
        at
      ]
    );
  }
  await db.run("INSERT INTO hub_seeds (id, applied_at) VALUES (?, ?)", [SEED_ID5, at]);
}

// backend/src/jan1-nebulizer.ts
init_db();
init_util();
var SEED_ID6 = "jan1-nebulizer-todo";
var TODO = {
  id: "jan1-frida-nebulizer",
  title: "Buy Frida nebulizer and racemic epinephrine",
  notes: "Preventative care for kids in case of croup",
  sortOrder: 920
};
function matches(title) {
  return /nebulizer/i.test(title) || /racemic epinephrine/i.test(title) || /frida/i.test(title) && /croup|epinephrine/i.test(title);
}
async function ensureJan1NebulizerTodo(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS hub_seeds (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
  const applied = await db.queryOne("SELECT id FROM hub_seeds WHERE id = ?", [SEED_ID6]);
  if (applied) return;
  const existingId = await db.queryOne("SELECT id FROM module_items WHERE id = ?", [TODO.id]);
  const rows = await db.query("SELECT id, title, status FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL");
  const match = rows.find((row) => matches(String(row.title)));
  const at = nowIso();
  if (!existingId && !match) {
    await db.run(
      `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, created_by_bot, updated_by_kind, updated_by_person, updated_by_bot, created_at, updated_at)
       VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, NULL, 1, 'system', NULL, NULL, 'system', NULL, NULL, ?, ?)`,
      [
        TODO.id,
        TODO.title,
        db.dialect === "sqlite" ? jsonParam(db, []) : "{}",
        jsonParam(db, { priority: "normal", timeframe: "soon", notes: TODO.notes, sortOrder: TODO.sortOrder, seed: SEED_ID6 }),
        at,
        at
      ]
    );
  }
  await db.run("INSERT INTO hub_seeds (id, applied_at) VALUES (?, ?)", [SEED_ID6, at]);
}

// backend/src/seed.ts
init_family_calendar2();
init_db();
init_util();
var ROOT2 = path2.resolve(path2.dirname(fileURLToPath2(import.meta.url)), "../..");
var DEFAULT_NOTIFICATION_RULES = [
  {
    id: "notify-approval-needed",
    name: "Approval needed",
    trigger: "dispatch.awaiting_approval",
    channel: "approvals",
    title: "A bot needs a yes or no",
    body: "{summary}",
    deepLink: "opsalfamily://approval/{dispatchId}"
  },
  {
    id: "notify-bot-update",
    name: "Bot status update",
    trigger: "dispatch.status_updated",
    channel: "bot_updates",
    title: "{bot} update",
    body: "{summary}",
    deepLink: "opsalfamily://dispatch/{dispatchId}"
  },
  {
    id: "notify-morning-brief",
    name: "Morning brief ready",
    trigger: "brief.published",
    channel: "morning_brief",
    title: "Morning Meeting Brief",
    body: "{shortText}",
    deepLink: "opsalfamily://brief/{briefDate}"
  }
];
async function seedDatabase(db) {
  const at = nowIso();
  const userCount = await db.queryOne("SELECT COUNT(*) as n FROM users");
  if (!userCount || Number(userCount.n) === 0) {
    await db.run("INSERT INTO users (id, display_name, role, full_admin, timezone, created_at) VALUES (?, ?, ?, ?, ?, ?)", [
      "bruce",
      "Bruce",
      "admin",
      db.dialect === "sqlite" ? 1 : true,
      "America/Los_Angeles",
      at
    ]);
    await db.run("INSERT INTO users (id, display_name, role, full_admin, timezone, created_at) VALUES (?, ?, ?, ?, ?, ?)", [
      "summer",
      "Summer",
      "admin",
      db.dialect === "sqlite" ? 1 : true,
      "America/Los_Angeles",
      at
    ]);
  }
  for (const person of ["bruce", "summer"]) {
    const existing = await db.queryOne("SELECT user_id FROM quiet_hours_policies WHERE user_id = ?", [person]);
    if (!existing) {
      const policy = DEFAULT_QUIET_HOURS[person];
      await db.run(
        `INSERT INTO quiet_hours_policies (user_id, enabled, timezone, windows, behavior, allow_channels, shift_aware, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          person,
          db.dialect === "sqlite" ? 1 : true,
          policy.timezone,
          jsonParam(db, policy.windows),
          policy.behavior,
          db.dialect === "sqlite" ? jsonParam(db, policy.allowChannels) : `{${policy.allowChannels.join(",")}}`,
          db.dialect === "sqlite" ? 0 : false,
          at
        ]
      );
    }
  }
  const occupiedOrders = await db.query("SELECT id, board_order FROM module_slots");
  if (occupiedOrders.length) {
    await db.run("UPDATE module_slots SET board_order = board_order + 100");
  }
  for (const id of MODULE_SLOT_IDS) {
    const manifest = MODULE_REGISTRY[id];
    const existing = await db.queryOne("SELECT id FROM module_slots WHERE id = ?", [id]);
    if (!existing) {
      await db.run(
        `INSERT INTO module_slots (id, title, description, status, board_order, suggested_fill_phase, visual, permissions, notifications, config, manifest_version, version, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          manifest.id,
          manifest.title,
          manifest.description,
          manifest.status,
          manifest.boardOrder,
          manifest.suggestedFillPhase,
          jsonParam(db, manifest.visual),
          jsonParam(db, manifest.permissions),
          jsonParam(db, manifest.notifications),
          jsonParam(db, {}),
          1,
          1,
          at
        ]
      );
    } else {
      await db.run(
        "UPDATE module_slots SET status = ?, title = ?, description = ?, board_order = ?, visual = ?, permissions = ?, notifications = ? WHERE id = ?",
        [
          id === "todos" || id === "finance" || id === "groceries" || id === "meals" || id === "homeschool" || id === "purchases" || id === "vacation" || id === "retirement" || id === "healthcare" ? "live" : manifest.status,
          manifest.title,
          manifest.description,
          manifest.boardOrder,
          jsonParam(db, manifest.visual),
          jsonParam(db, manifest.permissions),
          jsonParam(db, manifest.notifications),
          id
        ]
      );
    }
  }
  await ensureFinance(db);
  await ensureGroceries(db);
  await ensureMeals(db);
  await ensureHomeschool(db);
  const layout = await db.queryOne("SELECT * FROM board_layout WHERE id = 1");
  if (!layout) {
    await db.run(
      "INSERT INTO board_layout (id, slot_order, hidden_slots, theme, version, updated_at) VALUES (1, ?, ?, ?, 1, ?)",
      [
        db.dialect === "sqlite" ? jsonParam(db, [...MODULE_SLOT_IDS]) : `{${MODULE_SLOT_IDS.join(",")}}`,
        db.dialect === "sqlite" ? "[]" : "{}",
        jsonParam(db, {}),
        at
      ]
    );
  } else {
    const order = asArray(layout.slot_order);
    if (!order.includes("meals") || !order.includes("healthcare")) {
      const next = [...order];
      if (!next.includes("meals")) {
        const groceryAt = next.indexOf("groceries");
        if (groceryAt >= 0) next.splice(groceryAt + 1, 0, "meals");
        else next.push("meals");
      }
      if (!next.includes("healthcare")) next.push("healthcare");
      await db.run("UPDATE board_layout SET slot_order = ? WHERE id = 1", [
        db.dialect === "sqlite" ? jsonParam(db, next) : `{${next.join(",")}}`
      ]);
    }
  }
  for (const bot of BOT_SOURCES) {
    const existing = await db.queryOne("SELECT id FROM bot_sources WHERE id = ?", [bot.id]);
    if (existing) {
      await db.run("UPDATE bot_sources SET writable_slots = ?, allowed_event_types = ?, updated_at = ? WHERE id = ?", [
        db.dialect === "sqlite" ? jsonParam(db, bot.writableSlots) : `{${bot.writableSlots.join(",")}}`,
        db.dialect === "sqlite" ? jsonParam(db, bot.allowedEventTypes) : `{${bot.allowedEventTypes.join(",")}}`,
        at,
        bot.id
      ]);
    }
    if (!existing) {
      await db.run(
        `INSERT INTO bot_sources (id, display_name, owner, status, transport, writable_slots, allowed_event_types, default_autonomy, credential_ref, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          bot.id,
          bot.displayName,
          bot.owner,
          bot.status,
          bot.transport,
          db.dialect === "sqlite" ? jsonParam(db, bot.writableSlots) : `{${bot.writableSlots.join(",")}}`,
          db.dialect === "sqlite" ? jsonParam(db, bot.allowedEventTypes) : `{${bot.allowedEventTypes.join(",")}}`,
          bot.defaultAutonomy,
          `BOT_SECRET_${bot.id.replace(/-/g, "_").toUpperCase()}`,
          bot.notes ?? null,
          at,
          at
        ]
      );
    }
    const cred = await db.queryOne("SELECT bot_id FROM bot_credentials WHERE bot_id = ?", [bot.id]);
    if (!cred) {
      const envName = `BOT_SECRET_${bot.id.replace(/-/g, "_").toUpperCase()}`;
      const secret = process.env[envName] || randomBytes(24).toString("hex");
      await db.run("INSERT INTO bot_credentials (bot_id, secret) VALUES (?, ?)", [bot.id, secret]);
    }
  }
  await ensureBuySell(db);
  await ensureTrips(db);
  await ensureFreedom(db);
  await ensureMaintenance(db);
  await ensureHealthcare(db);
  await ensureSummerTracker(db);
  await ensureDec28Seed(db);
  await ensureBattleLists(db);
  await ensureWishlist(db);
  await ensureFamilyCalendar(db);
  await ensureDec29Seed(db);
  await ensureWeather(db);
  await applyLiveSnapshot(db);
  await ensureDec30Reconcile(db);
  await ensureJan1Todos(db);
  await ensureJan1Batch1(db);
  await ensureJan1Batch23(db);
  await ensureJan1AnnonTodos(db);
  await ensureJan1NebulizerTodo(db);
  for (const rule of DEFAULT_ROUTING_RULES) {
    const existing = await db.queryOne("SELECT id FROM routing_rules WHERE id = ?", [rule.id]);
    if (!existing) {
      const notify = rule.target.kind === "board" ? rule.target.notify === "both" ? ["bruce", "summer"] : rule.target.notify : [];
      await db.run(
        `INSERT INTO routing_rules (id, name, enabled, priority, match, target_kind, target_bot, target_notify, autonomy_tier, approval_policy, continue_matching, max_chain_depth, notes, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          rule.id,
          rule.name,
          db.dialect === "sqlite" ? rule.enabled ? 1 : 0 : rule.enabled,
          rule.priority,
          jsonParam(db, rule.match),
          rule.target.kind,
          rule.target.kind === "bot" ? rule.target.botId : null,
          db.dialect === "sqlite" ? jsonParam(db, notify) : `{${notify.join(",")}}`,
          rule.autonomyTier,
          rule.approvalPolicy ?? null,
          db.dialect === "sqlite" ? rule.continueMatching ? 1 : 0 : Boolean(rule.continueMatching),
          rule.maxChainDepth ?? 3,
          rule.notes ?? null,
          at
        ]
      );
    }
  }
  for (const rule of DEFAULT_NOTIFICATION_RULES) {
    const existing = await db.queryOne("SELECT id FROM notification_rules WHERE id = ?", [rule.id]);
    if (!existing) {
      await db.run(
        `INSERT INTO notification_rules (id, name, enabled, trigger_event, channel, recipients, title_template, body_template, deep_link, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          rule.id,
          rule.name,
          db.dialect === "sqlite" ? 1 : true,
          rule.trigger,
          rule.channel,
          "both",
          rule.title,
          rule.body,
          rule.deepLink,
          at
        ]
      );
    }
  }
  const todoCount = await db.queryOne("SELECT COUNT(*) as n FROM module_items WHERE slot_id = 'todos' AND deleted_at IS NULL");
  if (!todoCount || Number(todoCount.n) === 0) {
    const samples = [
      { title: "Pack library books", tags: ["errand"], owner: "summer" },
      { title: "Fix the garage light", tags: ["home"], owner: "bruce" }
    ];
    for (const sample of samples) {
      const id = crypto.randomUUID();
      await db.run(
        `INSERT INTO module_items (id, slot_id, kind, title, status, tags, data, owner_id, version, created_by_kind, created_by_person, updated_by_kind, updated_by_person, created_at, updated_at)
         VALUES (?, 'todos', 'todo', ?, 'open', ?, ?, ?, 1, 'system', NULL, 'system', NULL, ?, ?)`,
        [id, sample.title, db.dialect === "sqlite" ? jsonParam(db, sample.tags) : `{${sample.tags.join(",")}}`, jsonParam(db, {}), sample.owner, at, at]
      );
    }
  }
  void ROOT2;
  void fs2;
  void path2;
}

// server/hosted-api.ts
var cache = globalThis;
async function database() {
  cache.opsalFamilyDb ??= openDatabase().then(async (db) => {
    await seedDatabase(db);
    return db;
  }).catch((error) => {
    cache.opsalFamilyDb = void 0;
    throw error;
  });
  return cache.opsalFamilyDb;
}
async function nodeHandler(req, res) {
  const db = await database();
  const handled = await handleApi(req, res, db);
  if (!handled && !res.headersSent) json(res, 404, { error: "not_found" });
}
function mockResponse() {
  let status = 200;
  const headers = new Headers();
  const chunks = [];
  let settle = () => void 0;
  const result = new Promise((resolve) => {
    settle = resolve;
  });
  const res = {
    headersSent: false,
    statusCode: 200,
    setHeader(name, value) {
      headers.set(name, Array.isArray(value) ? value.join(", ") : String(value));
    },
    writeHead(code, next) {
      status = code;
      res.statusCode = code;
      if (next) {
        for (const [key, value] of Object.entries(next)) {
          headers.set(key, Array.isArray(value) ? value.join(", ") : value);
        }
      }
      res.headersSent = true;
      return res;
    },
    end(chunk) {
      status = res.statusCode || status;
      if (chunk) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
      res.headersSent = true;
      settle(new Response(Buffer.concat(chunks), { status, headers }));
    }
  };
  return { res, result };
}
async function webHandler(request) {
  const body = Buffer.from(await request.arrayBuffer());
  const headers = {};
  request.headers.forEach((value, key) => {
    headers[key] = value;
  });
  const url = new URL(request.url);
  const stream = Readable.from(body.length ? [body] : []);
  stream.method = request.method;
  stream.url = `${url.pathname}${url.search}`;
  stream.headers = headers;
  const { res, result } = mockResponse();
  await nodeHandler(stream, res);
  return result;
}
async function handler(req, res) {
  try {
    if (req instanceof Request || !res) return await webHandler(req);
    await nodeHandler(req, res);
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed";
    if (res && !res.headersSent) json(res, 500, { error: "server_error", message });
    else if (!res) return Response.json({ error: "server_error", message }, { status: 500 });
  }
}
export {
  handler as default
};
