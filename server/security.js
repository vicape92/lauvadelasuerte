import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { BlockList, isIP } from "node:net";

const DEFAULT_TRUSTED_PROXIES = ["127.0.0.1", "::1"];
const CHALLENGE_VERSION = "v1";

function expandIpv6(address) {
  const lower = address.toLowerCase();
  const halves = lower.split("::");
  if (halves.length > 2) return null;
  const parsePart = (part) => {
    if (!part) return [];
    const tokens = part.split(":");
    const groups = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token.includes(".")) {
        if (i !== tokens.length - 1 || isIP(token) !== 4) return null;
        const octets = token.split(".").map(Number);
        groups.push(((octets[0] << 8) | octets[1]).toString(16).padStart(4, "0"));
        groups.push(((octets[2] << 8) | octets[3]).toString(16).padStart(4, "0"));
      } else if (/^[0-9a-f]{1,4}$/.test(token)) {
        groups.push(token.padStart(4, "0"));
      } else {
        return null;
      }
    }
    return groups;
  };
  const left = parsePart(halves[0]);
  const right = halves.length === 2 ? parsePart(halves[1]) : [];
  if (!left || !right) return null;
  if (halves.length === 1) return left.length === 8 ? left : null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...Array(missing).fill("0000"), ...right];
}

export function normalizeIp(raw, { collapseIpv6 = false } = {}) {
  if (typeof raw !== "string") return null;
  let value = raw.trim();
  if (!value || value.length > 64) return null;
  if (value.startsWith("[") && value.endsWith("]")) value = value.slice(1, -1);
  const zoneIndex = value.indexOf("%");
  if (zoneIndex !== -1) value = value.slice(0, zoneIndex);

  const family = isIP(value);
  if (family === 4) return value;
  if (family !== 6) return null;

  const groups = expandIpv6(value);
  if (!groups) return null;
  // Unwrap IPv4-mapped IPv6 addresses (::ffff:a.b.c.d) to canonical IPv4.
  if (
    groups[0] === "0000" && groups[1] === "0000" && groups[2] === "0000" &&
    groups[3] === "0000" && groups[4] === "0000" && groups[5] === "ffff"
  ) {
    const hi = parseInt(groups[6], 16);
    const lo = parseInt(groups[7], 16);
    return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  }
  if (collapseIpv6) {
    return `${groups[0]}:${groups[1]}:${groups[2]}:${groups[3]}::/64`;
  }
  return groups.join(":");
}

export function parseTrustedProxies(raw) {
  const items = raw
    ? String(raw).split(",").map((s) => s.trim()).filter(Boolean)
    : DEFAULT_TRUSTED_PROXIES;
  const exact = new Set();
  const blockList = new BlockList();
  let cidrCount = 0;

  for (const item of items) {
    const slash = item.indexOf("/");
    if (slash !== -1) {
      const addrPart = item.slice(0, slash).trim();
      const prefixRaw = item.slice(slash + 1).trim();
      if (!/^\d{1,3}$/.test(prefixRaw)) continue;
      const prefix = Number(prefixRaw);
      const normalized = normalizeIp(addrPart);
      if (!normalized) continue;
      const family = isIP(normalized);
      // Rechaza máscaras demasiado amplias (como /0) que permitirían suplantar X-Forwarded-For desde Internet.
      if (family === 4 && prefix >= 8 && prefix <= 32) {
        blockList.addSubnet(normalized, prefix, "ipv4");
        cidrCount++;
      } else if (family === 6 && prefix >= 16 && prefix <= 128) {
        blockList.addSubnet(normalized, prefix, "ipv6");
        cidrCount++;
      }
      continue;
    }
    const normalized = normalizeIp(item);
    if (normalized) exact.add(normalized);
  }

  return {
    has(ip) {
      if (typeof ip !== "string") return false;
      if (exact.has(ip)) return true;
      if (cidrCount === 0) return false;
      const family = isIP(ip);
      if (family === 4) return blockList.check(ip, "ipv4");
      if (family === 6) return blockList.check(ip, "ipv6");
      return false;
    },
    get size() {
      return exact.size + cidrCount;
    },
  };
}

export function extractClientIp(
  { remoteAddress, forwardedFor } = {},
  { trustedProxies = parseTrustedProxies(), trustedProxyHops = 1 } = {},
) {
  const direct = normalizeIp(remoteAddress ?? "");
  const directBucket = normalizeIp(remoteAddress ?? "", { collapseIpv6: true });

  if (trustedProxyHops > 0 && direct && trustedProxies.has(direct) && forwardedFor) {
    const chain = (Array.isArray(forwardedFor) ? forwardedFor.join(",") : String(forwardedFor))
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (chain.length > 0) {
      const idx = Math.max(0, chain.length - trustedProxyHops);
      const candidate = normalizeIp(chain[idx], { collapseIpv6: true });
      if (candidate) return candidate;
    }
  }
  return directBucket || "unknown";
}

export function hashKey(secret, scope, value) {
  return createHmac("sha256", secret)
    .update(scope + "\0" + value)
    .digest("hex")
    .slice(0, 32);
}

export function hasLeadingZeroBits(buffer, bits) {
  if (!Number.isInteger(bits) || bits < 0 || bits > buffer.length * 8) return false;
  const fullBytes = Math.floor(bits / 8);
  const remBits = bits % 8;
  for (let i = 0; i < fullBytes; i++) {
    if (buffer[i] !== 0) return false;
  }
  if (remBits > 0) {
    const mask = (0xff << (8 - remBits)) & 0xff;
    if ((buffer[fullBytes] & mask) !== 0) return false;
  }
  return true;
}

export function createRateLimiter({
  windowMs,
  max,
  maxBuckets = 50000,
  now = () => Date.now(),
}) {
  const buckets = new Map();

  function evaluate(key, currentNow) {
    const win = Math.floor(currentNow / windowMs);
    const entry = buckets.get(key);
    let prev = 0;
    let curr = 0;
    if (entry) {
      if (entry.win === win) {
        prev = entry.prev;
        curr = entry.curr;
      } else if (entry.win === win - 1) {
        prev = entry.curr;
        curr = 0;
      }
    }
    const elapsed = (currentNow - win * windowMs) / windowMs;
    const effective = prev * (1 - elapsed) + curr;
    return { win, prev, curr, effective };
  }

  function prune(currentNow = now()) {
    const cutoffWin = Math.floor(currentNow / windowMs) - 1;
    for (const [key, entry] of buckets) {
      if (entry.win < cutoffWin) buckets.delete(key);
    }
  }

  function peek(key) {
    return evaluate(key, now()).effective;
  }

  function check(key) {
    const currentNow = now();
    const { win, prev, curr, effective } = evaluate(key, currentNow);
    if (effective + 1 > max) {
      let retryMs;
      if (prev === 0 || curr >= max) {
        retryMs = (win + 1) * windowMs - currentNow;
      } else {
        const neededElapsed = 1 - Math.max(0, max - 1 - curr) / prev;
        retryMs = Math.max(1000, Math.ceil(win * windowMs + neededElapsed * windowMs - currentNow));
      }
      return {
        allowed: false,
        retryAfter: Math.max(1, Math.ceil(retryMs / 1000)),
        remaining: 0,
      };
    }
    return {
      allowed: true,
      retryAfter: 0,
      remaining: Math.max(0, Math.floor(max - (effective + 1))),
    };
  }

  function consume(key) {
    const currentNow = now();
    const { win, prev, curr, effective } = evaluate(key, currentNow);
    if (effective + 1 > max) {
      let retryMs;
      if (prev === 0 || curr >= max) {
        retryMs = (win + 1) * windowMs - currentNow;
      } else {
        const neededElapsed = 1 - Math.max(0, max - 1 - curr) / prev;
        retryMs = Math.max(1000, Math.ceil(win * windowMs + neededElapsed * windowMs - currentNow));
      }
      return {
        allowed: false,
        retryAfter: Math.max(1, Math.ceil(retryMs / 1000)),
        remaining: 0,
      };
    }

    if (buckets.has(key)) {
      buckets.delete(key);
    } else if (buckets.size >= maxBuckets) {
      prune(currentNow);
      if (buckets.size >= maxBuckets) {
        const oldest = buckets.keys().next().value;
        if (oldest !== undefined) buckets.delete(oldest);
      }
    }
    buckets.set(key, { win, prev, curr: curr + 1 });
    return {
      allowed: true,
      retryAfter: 0,
      remaining: Math.max(0, Math.floor(max - (effective + 1))),
    };
  }

  return {
    check,
    consume,
    peek,
    prune,
    get size() {
      return buckets.size;
    },
  };
}

export function createDedupeTracker({
  ttlMs = 10 * 60 * 1000,
  maxEntries = 20000,
  now = () => Date.now(),
} = {}) {
  const entries = new Map();

  function prune(currentNow = now()) {
    for (const [key, expiresAt] of entries) {
      if (expiresAt <= currentNow) entries.delete(key);
    }
  }

  function isDuplicate(key) {
    const currentNow = now();
    const existing = entries.get(key);
    if (existing !== undefined) {
      if (existing > currentNow) return true;
      entries.delete(key);
    }
    return false;
  }

  function record(key) {
    const currentNow = now();
    if (entries.has(key)) {
      entries.delete(key);
    } else if (entries.size >= maxEntries) {
      prune(currentNow);
      if (entries.size >= maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
    }
    entries.set(key, currentNow + ttlMs);
  }

  return { isDuplicate, record, prune };
}

export function createChallengeManager({
  secret = randomBytes(32),
  baseDifficulty = 16,
  maxDifficulty = 22,
  ttlSeconds = 120,
  maxUsed = 50000,
  now = () => Date.now(),
} = {}) {
  const used = new Map();
  const key = Buffer.isBuffer(secret) ? secret : Buffer.from(String(secret));

  function sign(payload) {
    return createHmac("sha256", key).update(payload).digest("base64url");
  }

  function ipTag(ipKey) {
    return createHmac("sha256", key).update("ip\0" + ipKey).digest("hex").slice(0, 16);
  }

  function prune(currentNow = now()) {
    for (const [id, expMs] of used) {
      if (expMs <= currentNow) used.delete(id);
    }
  }

  function issue(ipKey, extraDifficulty = 0) {
    const currentNow = now();
    const difficulty = Math.min(
      maxDifficulty,
      Math.max(8, Math.trunc(baseDifficulty + Math.max(0, extraDifficulty))),
    );
    const id = randomBytes(16).toString("hex");
    const exp = Math.floor(currentNow / 1000) + ttlSeconds;
    const payload = `${CHALLENGE_VERSION}.${id}.${exp}.${difficulty}.${ipTag(ipKey)}`;
    const challenge = `${payload}.${sign(payload)}`;
    return { challenge, difficulty, expiresAt: exp * 1000 };
  }

  function verify(challenge, nonce, ipKey) {
    if (
      typeof challenge !== "string" ||
      typeof nonce !== "string" ||
      challenge.length > 200 ||
      !/^[0-9a-z]{1,32}$/.test(nonce)
    ) {
      return { ok: false, reason: "format" };
    }
    const dot = challenge.lastIndexOf(".");
    if (dot <= 0) return { ok: false, reason: "format" };
    const payload = challenge.slice(0, dot);
    const signature = challenge.slice(dot + 1);
    const expectedSig = sign(payload);
    const sigBuf = Buffer.from(signature);
    const expSigBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expSigBuf.length || !timingSafeEqual(sigBuf, expSigBuf)) {
      return { ok: false, reason: "signature" };
    }

    const parts = payload.split(".");
    if (parts.length !== 5) return { ok: false, reason: "format" };
    const [version, id, expRaw, diffRaw, tag] = parts;
    if (
      version !== CHALLENGE_VERSION ||
      !/^[a-f0-9]{32}$/.test(id) ||
      !/^\d{10,12}$/.test(expRaw) ||
      !/^\d{1,2}$/.test(diffRaw) ||
      !/^[a-f0-9]{16}$/.test(tag)
    ) {
      return { ok: false, reason: "format" };
    }

    const expSec = Number(expRaw);
    const diff = Number(diffRaw);
    const currentNow = now();
    const nowSec = Math.floor(currentNow / 1000);
    if (expSec <= nowSec || expSec > nowSec + ttlSeconds + 10) {
      return { ok: false, reason: "expired" };
    }
    if (diff < 8 || diff > maxDifficulty) {
      return { ok: false, reason: "difficulty" };
    }

    const expectedTag = ipTag(ipKey);
    const tagBuf = Buffer.from(tag);
    const expTagBuf = Buffer.from(expectedTag);
    if (tagBuf.length !== expTagBuf.length || !timingSafeEqual(tagBuf, expTagBuf)) {
      return { ok: false, reason: "ip" };
    }

    if (used.has(id)) return { ok: false, reason: "replay" };

    const digest = createHash("sha256")
      .update(challenge + ":" + nonce)
      .digest();
    if (!hasLeadingZeroBits(digest, diff)) {
      return { ok: false, reason: "pow" };
    }

    if (used.size >= maxUsed) {
      prune(currentNow);
      if (used.size >= maxUsed) {
        const oldest = used.keys().next().value;
        if (oldest !== undefined) used.delete(oldest);
      }
    }
    used.set(id, expSec * 1000);
    return { ok: true };
  }

  return { issue, verify, prune };
}

export function checkFetchMetadata(headers, { allowCrossSiteNavigate = false } = {}) {
  const site = headers.get("Sec-Fetch-Site");
  const mode = headers.get("Sec-Fetch-Mode");
  const dest = headers.get("Sec-Fetch-Dest");

  if (!site) return true;
  if (site === "same-origin") {
    if (!allowCrossSiteNavigate) {
      if (mode && !["cors", "same-origin"].includes(mode)) return false;
      if (dest && dest !== "empty") return false;
    }
    return true;
  }
  if (allowCrossSiteNavigate && site === "none") return true;
  if (
    allowCrossSiteNavigate &&
    site === "cross-site" &&
    mode === "navigate" &&
    !["object", "embed"].includes(dest ?? "")
  ) {
    return true;
  }
  return false;
}

export function buildSecurityHeaders({
  isHttps = true,
  isHtml = false,
  isApi = false,
  crossOriginAsset = false,
} = {}) {
  const headers = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
    "Cross-Origin-Resource-Policy": crossOriginAsset ? "cross-origin" : "same-origin",
  };
  if (isHttps) {
    headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
  }
  if (isHtml) {
    headers["Cross-Origin-Opener-Policy"] = "same-origin-allow-popups";
    const directives = [
      "default-src 'none'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "require-trusted-types-for 'script'",
    ];
    if (isHttps) directives.push("upgrade-insecure-requests");
    headers["Content-Security-Policy"] = directives.join("; ");
  } else if (isApi) {
    headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'";
    headers["Cache-Control"] = "no-store";
    headers["Vary"] = "Origin, Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site";
  }
  return headers;
}

function parsePositiveInt(value, fallback, { min = 0, max = 1000000 } = {}) {
  if (value === undefined || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

export function createSecurityContext(env = process.env, { now = () => Date.now() } = {}) {
  const ephemeralSecret = randomBytes(32);
  const trustedProxies = parseTrustedProxies(env.TRUSTED_PROXIES);
  const trustedProxyHops = parsePositiveInt(env.TRUSTED_PROXY_HOPS, 1, { min: 0, max: 10 });
  const powDifficulty = parsePositiveInt(env.POW_DIFFICULTY, 16, { min: 8, max: 24 });
  const powTtlSeconds = parsePositiveInt(env.POW_TTL_SECONDS, 120, { min: 30, max: 600 });

  const postGlobalMax = parsePositiveInt(env.RATE_LIMIT_POST_GLOBAL_1M, 1500, {
    min: 1,
    max: 100000,
  });
  const postGlobalSurge = Math.max(20, Math.floor(postGlobalMax * 0.5));

  const limiters = {
    postShort: createRateLimiter({
      windowMs: 10 * 60 * 1000,
      max: parsePositiveInt(env.RATE_LIMIT_POST_10M, 5, { min: 1, max: 1000 }),
      now,
    }),
    postDaily: createRateLimiter({
      windowMs: 24 * 60 * 60 * 1000,
      max: parsePositiveInt(env.RATE_LIMIT_POST_24H, 15, { min: 1, max: 10000 }),
      now,
    }),
    postGlobal: createRateLimiter({
      windowMs: 60 * 1000,
      max: postGlobalMax,
      maxBuckets: 4,
      now,
    }),
    deleteIp: createRateLimiter({
      windowMs: 10 * 60 * 1000,
      max: parsePositiveInt(env.RATE_LIMIT_DELETE_10M, 10, { min: 1, max: 1000 }),
      now,
    }),
    deleteGlobal: createRateLimiter({
      windowMs: 60 * 1000,
      max: parsePositiveInt(env.RATE_LIMIT_DELETE_GLOBAL_1M, 600, { min: 1, max: 100000 }),
      maxBuckets: 4,
      now,
    }),
    challengeIp: createRateLimiter({
      windowMs: 10 * 60 * 1000,
      max: parsePositiveInt(env.RATE_LIMIT_CHALLENGE_10M, 15, { min: 1, max: 1000 }),
      now,
    }),
    challengeGlobal: createRateLimiter({
      windowMs: 60 * 1000,
      max: parsePositiveInt(env.RATE_LIMIT_CHALLENGE_GLOBAL_1M, 3000, { min: 1, max: 100000 }),
      maxBuckets: 4,
      now,
    }),
    staticIp: createRateLimiter({
      windowMs: 60 * 1000,
      max: parsePositiveInt(env.RATE_LIMIT_STATIC_1M, 600, { min: 10, max: 10000 }),
      now,
    }),
    counterReadIp: createRateLimiter({
      windowMs: 60 * 1000,
      max: parsePositiveInt(env.RATE_LIMIT_COUNTER_GET_1M, 120, { min: 5, max: 10000 }),
      now,
    }),
    metricsReadIp: createRateLimiter({
      windowMs: 60 * 1000,
      max: parsePositiveInt(env.RATE_LIMIT_METRICS_GET_1M, 120, { min: 5, max: 10000 }),
      now,
    }),
    counterWriteIp: createRateLimiter({
      windowMs: 10 * 60 * 1000,
      max: parsePositiveInt(env.RATE_LIMIT_COUNTER_POST_10M, 10, { min: 1, max: 1000 }),
      now,
    }),
    counterWriteDaily: createRateLimiter({
      windowMs: 24 * 60 * 60 * 1000,
      max: parsePositiveInt(env.RATE_LIMIT_COUNTER_POST_24H, 30, { min: 1, max: 10000 }),
      now,
    }),
    counterWriteGlobal: createRateLimiter({
      windowMs: 60 * 1000,
      max: parsePositiveInt(env.RATE_LIMIT_COUNTER_POST_GLOBAL_1M, 3000, { min: 1, max: 100000 }),
      maxBuckets: 4,
      now,
    }),
  };

  const dedupe = createDedupeTracker({
    ttlMs: 10 * 60 * 1000,
    now,
  });

  const challenges = createChallengeManager({
    secret: ephemeralSecret,
    baseDifficulty: powDifficulty,
    maxDifficulty: Math.max(powDifficulty, 22),
    ttlSeconds: powTtlSeconds,
    now,
  });

  function ipKeyFromRequest(reqInfo) {
    const ip = extractClientIp(reqInfo, { trustedProxies, trustedProxyHops });
    return hashKey(ephemeralSecret, "ip", ip);
  }

  function wishFingerprint(ipKey, message) {
    return hashKey(ephemeralSecret, "wish:" + ipKey, message.toLowerCase());
  }

  function adaptiveExtraDifficulty(ipKey) {
    const recentIp = Math.floor(limiters.postShort.peek(ipKey));
    const recentGlobal = limiters.postGlobal.peek("global");
    let extra = Math.min(4, recentIp * 2);
    if (recentGlobal >= postGlobalSurge) extra += 2;
    return extra;
  }

  function pruneAll() {
    for (const limiter of Object.values(limiters)) limiter.prune();
    dedupe.prune();
    challenges.prune();
  }

  return {
    trustedProxies,
    trustedProxyHops,
    limiters,
    dedupe,
    challenges,
    ipKeyFromRequest,
    wishFingerprint,
    adaptiveExtraDifficulty,
    pruneAll,
  };
}
