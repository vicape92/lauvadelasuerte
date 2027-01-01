import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const ageLimit = (30 * 24 - 1) * 3600000;
export const consent = "ranking-es-v1";

const HASH_RE = /^[a-f0-9]{64}$/;
const ISO_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const BASE64_RE = /^[A-Za-z0-9+/]+=*$/;
const MAX_TEXT_BYTES = 1600;
const MIN_CIPHERTEXT_BYTES = 12 + 16;

function assertHash(value) {
  if (typeof value !== "string" || !HASH_RE.test(value))
    throw Error("Huella inválida");
  return value;
}

function assertIsoUtc(value) {
  if (typeof value !== "string" || !ISO_UTC_RE.test(value) || Number.isNaN(Date.parse(value)))
    throw Error("Fecha inválida");
  return value;
}

function assertText(value) {
  if (typeof value !== "string" || !value.length || Buffer.byteLength(value, "utf8") > MAX_TEXT_BYTES)
    throw Error("Texto inválido");
  return value;
}

function parseMaxConcurrent(value, fallback = 32) {
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 200 ? n : fallback;
}

export function storage(env = process.env, request = fetch) {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY, WISH_KEY } = env;
  if (!/^https:\/\/[a-z0-9.-]+\/?$/.test(SUPABASE_URL) ||
      !SUPABASE_SECRET_KEY?.startsWith("sb_secret_") ||
      !/^[a-f0-9]{64}$/i.test(WISH_KEY))
    throw Error("Revisa SUPABASE_URL, SUPABASE_SECRET_KEY y WISH_KEY (32 bytes hex)");
  const endpoint = new URL("/rest/v1/deseos", SUPABASE_URL);
  const key = Buffer.from(WISH_KEY, "hex");
  const maxConcurrent = parseMaxConcurrent(env.SUPABASE_MAX_CONCURRENT, 32);
  let inflight = 0;

  async function query(method, filters, row) {
    if (method === "DELETE" && (!filters || Object.keys(filters).length === 0))
      throw Error("DELETE sin filtro bloqueado");
    if (inflight >= maxConcurrent) {
      throw Error("Almacén temporalmente saturado");
    }
    inflight++;
    try {
      const url = new URL(endpoint);
      url.search = new URLSearchParams(filters);
      const headers = {
        apikey: SUPABASE_SECRET_KEY,
        "Content-Type": "application/json",
      };
      if (method === "POST" || method === "DELETE") {
        headers.Prefer = "return=minimal";
      }
      const response = await request(url, {
        method, redirect: "error", signal: AbortSignal.timeout(10000),
        headers,
        body: row && JSON.stringify(row),
      });
      if (method === "POST" && response.status === 409 &&
          (await response.json()).code === "23505") return false;
      if (!response.ok) throw Error("Supabase HTTP " + response.status);
      return method === "GET" ? response.json() : true;
    } finally {
      inflight--;
    }
  }

  function decryptRow(row) {
    const hash = assertHash(row?.withdrawal_hash);
    if (row?.consent !== consent) throw Error("Consentimiento inválido");
    if (typeof row?.ciphertext !== "string" || !BASE64_RE.test(row.ciphertext))
      throw Error("Cifrado inválido");
    const data = Buffer.from(row.ciphertext, "base64");
    if (data.length <= MIN_CIPHERTEXT_BYTES) throw Error("Cifrado truncado");
    const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
    decipher.setAAD(Buffer.from(row.consent + "/" + hash));
    decipher.setAuthTag(data.subarray(-16));
    return Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]).toString();
  }

  return {
    put(withdrawal_hash, text, created_at = new Date().toISOString()) {
      assertHash(withdrawal_hash);
      assertText(text);
      assertIsoUtc(created_at);
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(Buffer.from(consent + "/" + withdrawal_hash));
      const ciphertext = Buffer.concat([
        iv, cipher.update(text, "utf8"), cipher.final(), cipher.getAuthTag(),
      ]).toString("base64");
      return query("POST", {}, { withdrawal_hash, consent, created_at, ciphertext });
    },
    delete(hash) {
      return query("DELETE", { withdrawal_hash: "eq." + assertHash(hash) });
    },
    purge(now = Date.now()) {
      if (!Number.isFinite(now)) throw Error("Fecha inválida");
      const cutoff = assertIsoUtc(new Date(now - ageLimit).toISOString());
      return query("DELETE", { created_at: "lte." + cutoff });
    },
    decryptRow,
    async *messages() {
      let after;
      while (true) {
        const cutoff = assertIsoUtc(new Date(Date.now() - ageLimit).toISOString());
        const rows = await query("GET", {
          order: "withdrawal_hash.asc", limit: "100",
          created_at: "gt." + cutoff,
          ...(after && { withdrawal_hash: "gt." + assertHash(after) }),
        });
        if (!Array.isArray(rows) || !rows.length) return;
        for (const row of rows) {
          const hash = assertHash(row?.withdrawal_hash);
          yield decryptRow(row);
          after = hash;
        }
      }
    },
  };
}

function parseNonNegativeInt(value) {
  const n = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) {
    throw Error("Contador inválido");
  }
  return n;
}

export function counterStorage(env = process.env, request = fetch) {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = env;
  if (!/^https:\/\/[a-z0-9.-]+\/?$/.test(SUPABASE_URL) ||
      !SUPABASE_SECRET_KEY?.startsWith("sb_secret_")) {
    throw Error("Revisa SUPABASE_URL y SUPABASE_SECRET_KEY");
  }
  const tableEndpoint = new URL("/rest/v1/uvas_stats", SUPABASE_URL);
  const rpcEndpoint = new URL("/rest/v1/rpc/increment_uvas_count", SUPABASE_URL);
  const rpcBatchEndpoint = new URL("/rest/v1/rpc/increment_uvas_count_by", SUPABASE_URL);
  let batchRpcUnavailable = false;

  async function incrementSingle() {
    const response = await request(rpcEndpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        apikey: SUPABASE_SECRET_KEY,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: "{}",
    });
    if (!response.ok) throw Error("Supabase HTTP " + response.status);
    const payload = await response.json();
    return parseNonNegativeInt(payload);
  }

  return {
    async get() {
      const url = new URL(tableEndpoint);
      url.search = new URLSearchParams({ id: "eq.1", select: "total" });
      const response = await request(url, {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: { apikey: SUPABASE_SECRET_KEY, Accept: "application/json" },
      });
      if (!response.ok) throw Error("Supabase HTTP " + response.status);
      const rows = await response.json();
      if (!Array.isArray(rows)) throw Error("Respuesta de contador inválida");
      if (rows.length === 0) return 0;
      return parseNonNegativeInt(rows[0]?.total);
    },
    increment: incrementSingle,
    async incrementBy(delta) {
      if (!Number.isSafeInteger(delta) || delta < 1 || delta > 10000) {
        throw Error("Incremento inválido");
      }
      if (delta === 1) return incrementSingle();
      if (!batchRpcUnavailable) {
        const response = await request(rpcBatchEndpoint, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(10000),
          headers: {
            apikey: SUPABASE_SECRET_KEY,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ p_delta: delta }),
        });
        if (response.ok) {
          const payload = await response.json();
          return parseNonNegativeInt(payload);
        }
        if (response.status !== 404) {
          throw Error("Supabase HTTP " + response.status);
        }
        batchRpcUnavailable = true;
        console.warn(
          "[uvas] RPC increment_uvas_count_by no encontrada en Supabase; aplicando migración 20261230180000_uvas_stats_batch.sql se activa el modo por lotes.",
        );
      }
      // Respaldo progresivo si la migración por lotes aún no se ha aplicado en Supabase.
      let latest = 0;
      for (let i = 0; i < delta; i += 4) {
        const chunk = Math.min(4, delta - i);
        const results = await Promise.all(
          Array.from({ length: chunk }, () => incrementSingle()),
        );
        for (const n of results) {
          if (n > latest) latest = n;
        }
      }
      return latest;
    },
  };
}
