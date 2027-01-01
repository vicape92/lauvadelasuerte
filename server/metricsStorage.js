const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const VALID_STATUS = new Set(["published", "collecting"]);
const MAX_PAYLOAD_BYTES = 60000;

function assertIsoDate(value) {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value)) {
    throw Error("Fecha de snapshot inválida (se esperaba YYYY-MM-DD)");
  }
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() + 1 !== m ||
    dt.getUTCDate() !== d
  ) {
    throw Error("Fecha de calendario inválida");
  }
  return value;
}

function assertNonNegativeInt(value, name) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw Error(`${name} inválido`);
  }
  return value;
}

function assertRecord(record) {
  if (!record || typeof record !== "object") throw Error("Registro de métricas inválido");
  assertIsoDate(record.snapshot_date);
  if (typeof record.generated_at !== "string" || !ISO_TS_RE.test(record.generated_at)) {
    throw Error("generated_at inválido");
  }
  if (!VALID_STATUS.has(record.status)) throw Error("status inválido");
  assertNonNegativeInt(record.total_processed, "total_processed");
  assertNonNegativeInt(record.valid_wishes, "valid_wishes");
  if (typeof record.sampled !== "boolean") throw Error("sampled inválido");
  if (
    typeof record.decision_model !== "string" ||
    record.decision_model.length < 1 ||
    record.decision_model.length > 80
  ) {
    throw Error("decision_model inválido");
  }
  if (
    typeof record.editorial_model !== "string" ||
    record.editorial_model.length < 1 ||
    record.editorial_model.length > 80
  ) {
    throw Error("editorial_model inválido");
  }
  if (!record.payload || typeof record.payload !== "object" || Array.isArray(record.payload)) {
    throw Error("payload inválido");
  }
  const serialized = JSON.stringify(record.payload);
  if (Buffer.byteLength(serialized, "utf8") > MAX_PAYLOAD_BYTES) {
    throw Error("payload excede el tamaño máximo permitido");
  }
  return record;
}

/**
 * Almacén en Supabase para `public.deseos_metricas`.
 * Solo guarda y lee instantáneas agregadas anónimas; nunca textos individuales.
 */
export function metricsStorage(env = process.env, request = fetch) {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = env;
  if (
    !/^https:\/\/[a-z0-9.-]+\/?$/.test(SUPABASE_URL ?? "") ||
    !SUPABASE_SECRET_KEY?.startsWith("sb_secret_")
  ) {
    throw Error("Revisa SUPABASE_URL y SUPABASE_SECRET_KEY");
  }

  const endpoint = new URL("/rest/v1/deseos_metricas", SUPABASE_URL);

  async function query(method, filters, body, extraHeaders = {}) {
    const url = new URL(endpoint);
    url.search = new URLSearchParams(filters);
    const headers = {
      apikey: SUPABASE_SECRET_KEY,
      Accept: "application/json",
      ...extraHeaders,
    };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    const response = await request(url, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      throw Error("Supabase metrics HTTP " + response.status);
    }
    return method === "GET" ? response.json() : undefined;
  }

  return {
    async upsert(record) {
      const valid = assertRecord(record);
      await query(
        "POST",
        { on_conflict: "snapshot_date" },
        valid,
        { Prefer: "resolution=merge-duplicates,return=minimal" },
      );
    },

    async getByDate(dateStr) {
      const safeDate = assertIsoDate(dateStr);
      const rows = await query("GET", {
        snapshot_date: "eq." + safeDate,
        limit: "1",
      });
      return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    },

    async getLatest() {
      const rows = await query("GET", {
        order: "snapshot_date.desc",
        limit: "1",
      });
      return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    },

    async listHistory(limit = 31) {
      const safeLimit =
        Number.isInteger(limit) && limit >= 1 && limit <= 100 ? limit : 31;
      const rows = await query("GET", {
        order: "snapshot_date.asc",
        limit: String(safeLimit),
      });
      return Array.isArray(rows) ? rows : [];
    },
  };
}
