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

export function storage(env = process.env, request = fetch) {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY, WISH_KEY } = env;
  if (!/^https:\/\/[a-z0-9.-]+\/?$/.test(SUPABASE_URL) ||
      !SUPABASE_SECRET_KEY?.startsWith("sb_secret_") ||
      !/^[a-f0-9]{64}$/i.test(WISH_KEY))
    throw Error("Revisa SUPABASE_URL, SUPABASE_SECRET_KEY y WISH_KEY (32 bytes hex)");
  const endpoint = new URL("/rest/v1/deseos", SUPABASE_URL);
  const key = Buffer.from(WISH_KEY, "hex");

  async function query(method, filters, row) {
    if (method === "DELETE" && (!filters || Object.keys(filters).length === 0))
      throw Error("DELETE sin filtro bloqueado");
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
          if (row?.consent !== consent) throw Error("Consentimiento inválido");
          if (typeof row?.ciphertext !== "string" || !BASE64_RE.test(row.ciphertext))
            throw Error("Cifrado inválido");
          const data = Buffer.from(row.ciphertext, "base64");
          if (data.length <= MIN_CIPHERTEXT_BYTES) throw Error("Cifrado truncado");
          const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
          decipher.setAAD(Buffer.from(row.consent + "/" + hash));
          decipher.setAuthTag(data.subarray(-16));
          yield Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]).toString();
          after = hash;
        }
      }
    },
  };
}
