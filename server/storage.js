import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const ageLimit = (30 * 24 - 1) * 3600000;
export const consent = "ranking-es-v1";

export function storage(env = process.env, request = fetch) {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY, WISH_KEY } = env;
  if (!/^https:\/\/[a-z0-9.-]+\/?$/.test(SUPABASE_URL) ||
      !SUPABASE_SECRET_KEY?.startsWith("sb_secret_") ||
      !/^[a-f0-9]{64}$/i.test(WISH_KEY))
    throw Error("Revisa SUPABASE_URL, SUPABASE_SECRET_KEY y WISH_KEY (32 bytes hex)");
  const endpoint = new URL("/rest/v1/deseos", SUPABASE_URL);
  const key = Buffer.from(WISH_KEY, "hex");

  async function query(method, filters, row) {
    const url = new URL(endpoint);
    url.search = new URLSearchParams(filters);
    const response = await request(url, {
      method, redirect: "error", signal: AbortSignal.timeout(10000),
      headers: { apikey: SUPABASE_SECRET_KEY, "Content-Type": "application/json" },
      body: row && JSON.stringify(row),
    });
    if (method === "POST" && response.status === 409 &&
        (await response.json()).code === "23505") return false;
    if (!response.ok) throw Error("Supabase HTTP " + response.status);
    return method === "GET" ? response.json() : true;
  }

  return {
    put(withdrawal_hash, text, created_at = new Date().toISOString()) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(Buffer.from(consent + "/" + withdrawal_hash));
      const ciphertext = Buffer.concat([
        iv, cipher.update(text, "utf8"), cipher.final(), cipher.getAuthTag(),
      ]).toString("base64");
      return query("POST", {}, { withdrawal_hash, consent, created_at, ciphertext });
    },
    delete: hash => query("DELETE", { withdrawal_hash: "eq." + hash }),
    purge: (now = Date.now()) => query("DELETE", {
      created_at: "lte." + new Date(now - ageLimit).toISOString(),
    }),
    async *messages() {
      let after;
      while (true) {
        const rows = await query("GET", {
          order: "withdrawal_hash.asc", limit: "100",
          created_at: "gt." + new Date(Date.now() - ageLimit).toISOString(),
          ...(after && { withdrawal_hash: "gt." + after }),
        });
        if (!rows.length) return;
        for (const row of rows) {
          const data = Buffer.from(row.ciphertext, "base64");
          const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
          decipher.setAAD(Buffer.from(row.consent + "/" + row.withdrawal_hash));
          decipher.setAuthTag(data.subarray(-16));
          yield Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]).toString();
          after = row.withdrawal_hash;
        }
      }
    },
  };
}
