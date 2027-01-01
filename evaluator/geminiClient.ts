import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  buildDeterministicEditorialFallback,
  type EditorialSummary,
  type MetricsPayload,
} from "./aggregator.ts";
import type { DecisionQuestionSpec } from "./taxonomy.ts";

export interface ChoiceDecisionAnswer {
  readonly type: "choice";
  readonly choice: string;
  readonly confidence: number;
  readonly probabilities: Readonly<Record<string, number>>;
}

export interface NoulDecisionAnswer {
  readonly type: "noul";
  readonly noul: number;
  readonly confidence: number;
}

export type DecisionAnswerMap = Readonly<
  Record<string, ChoiceDecisionAnswer | NoulDecisionAnswer | undefined>
>;

export interface DecisionsClient {
  readonly model: string;
  evaluate(
    wishText: string,
    questions: Readonly<Record<string, DecisionQuestionSpec>>,
  ): Promise<DecisionAnswerMap>;
}

export interface EditorialClient {
  readonly model: string;
  summarize(metrics: MetricsPayload): Promise<EditorialSummary>;
}

const EditorialOutputSchema = z.object({
  headline: z.string().trim().min(10).max(160),
  summary: z.string().trim().min(20).max(520),
  highlights: z.array(z.string().trim().min(8).max(220)).min(2).max(4),
});

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const err = error as Record<string, unknown>;
  if (typeof err.status === "number") return err.status;
  if (typeof err.statusCode === "number") return err.statusCode;
  if (err.response && typeof err.response === "object") {
    const status = (err.response as Record<string, unknown>).status;
    if (typeof status === "number") return status;
  }
  return undefined;
}

function isRetryable(error: unknown): boolean {
  const status = extractStatusCode(error);
  if (status === 429 || (status !== undefined && status >= 500 && status <= 599)) {
    return true;
  }
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    return (
      msg.includes("timeout") ||
      msg.includes("aborted") ||
      msg.includes("econnreset") ||
      msg.includes("etimedout") ||
      msg.includes("fetch failed")
    );
  }
  return false;
}

function sanitizeApiError(label: string, error: unknown): Error {
  const status = extractStatusCode(error);
  const code = status ? `HTTP ${status}` : "network/sdk";
  return new Error(`${label} falló (${code})`);
}

async function withRetries<T>(
  fn: () => Promise<T>,
  { maxRetries = 3, baseDelayMs = 400, label = "Google AI API" } = {},
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (error) {
      if (attempt >= maxRetries || !isRetryable(error)) {
        throw sanitizeApiError(label, error);
      }
      const jitter = Math.floor(Math.random() * 150);
      await sleep(baseDelayMs * Math.pow(2, attempt) + jitter);
      attempt++;
    }
  }
}

function normalizeAnswers(raw: Record<string, unknown> | undefined): DecisionAnswerMap {
  const out: Record<string, ChoiceDecisionAnswer | NoulDecisionAnswer> = {};
  if (!raw || typeof raw !== "object") return out;

  for (const [key, value] of Object.entries(raw)) {
    if (!value || typeof value !== "object") continue;
    const v = value as Record<string, unknown>;
    if (
      v.type === "noul" &&
      typeof v.noul === "number" &&
      typeof v.confidence === "number"
    ) {
      out[key] = {
        type: "noul",
        noul: Math.min(1, Math.max(0, v.noul)),
        confidence: Math.min(1, Math.max(0, v.confidence)),
      };
    } else if (
      v.type === "choice" &&
      typeof v.choice === "string" &&
      typeof v.confidence === "number" &&
      v.probabilities &&
      typeof v.probabilities === "object"
    ) {
      const probs: Record<string, number> = {};
      for (const [opt, p] of Object.entries(v.probabilities as Record<string, unknown>)) {
        if (typeof p === "number" && Number.isFinite(p)) {
          probs[opt] = Math.min(1, Math.max(0, p));
        }
      }
      out[key] = {
        type: "choice",
        choice: v.choice,
        confidence: Math.min(1, Math.max(0, v.confidence)),
        probabilities: probs,
      };
    }
  }
  return out;
}

/**
 * Crea los clientes oficiales de Google AI Studio:
 * - `decisionsClient`: usa `gemini-decision-2` sobre `POST /v1beta/decisions` (0 tokens de salida).
 * - `editorialClient`: usa `gemini-helium` exclusivamente sobre métricas numéricas agregadas.
 */
export function createGoogleAIClients({
  apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "",
  decisionModel = process.env.GEMINI_DECISION_MODEL || "gemini-decision-2",
  editorialModel = process.env.GEMINI_EDITORIAL_MODEL || "gemini-helium",
  timeoutMs = 20000,
  maxRetries = 3,
}: {
  apiKey?: string;
  decisionModel?: string;
  editorialModel?: string;
  timeoutMs?: number;
  maxRetries?: number;
} = {}): { decisionsClient: DecisionsClient; editorialClient: EditorialClient } {
  if (!apiKey || apiKey.trim().length < 10) {
    throw new Error("Falta GEMINI_API_KEY (o GOOGLE_API_KEY) para Google AI Studio");
  }

  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });

  const decisionsClient: DecisionsClient = {
    model: decisionModel,
    async evaluate(wishText, questions) {
      // Nota de privacidad: nunca incluir wishText en mensajes de error ni logs.
      const response = await withRetries(
        () =>
          ai.decisions.create(
            {
              api_version: "v1beta",
              model: decisionModel,
              input: wishText,
              questions: questions as Record<string, never>,
            },
            { timeout: timeoutMs },
          ),
        { maxRetries, label: "Gemini Decisions API" },
      );

      return normalizeAnswers(response.answers as Record<string, unknown> | undefined);
    },
  };

  const editorialClient: EditorialClient = {
    model: editorialModel,
    async summarize(metrics) {
      // Seguridad por diseño: a Gemini Helium SOLO se le envían cifras agregadas ya anonimizadas.
      const safeAggregateInput = {
        fecha: metrics.snapshotDate,
        deseosValidos: metrics.validWishes,
        muestreado: metrics.sampled,
        top10: metrics.top10.map((c) => ({
          categoria: c.label,
          principalPct: c.primaryPct,
          presenciaTotalPct: c.totalPresencePct,
        })),
        conceptosTop: metrics.concepts.slice(0, 12).map((c) => ({
          concepto: c.label,
          presenciaPct: c.pct,
        })),
        emociones: metrics.emotions.map((e) => ({ emocion: e.label, pct: e.pct })),
        destinatarios: metrics.recipients.map((r) => ({ destinatario: r.label, pct: r.pct })),
        naturaleza: metrics.natures.map((n) => ({ tipo: n.label, pct: n.pct })),
        intencion: metrics.intentRates,
      };

      const prompt = [
        "Eres el cronista cultural de «La Uva de la Suerte · Así deseamos en España en 2027».",
        "Observa las tendencias reales del JSON y escribe un retrato humano, cercano, emotivo y muy fácil de leer sobre cómo somos en España según lo que deseamos a nuestra gente.",
        "Reglas estrictas:",
        "- Habla en un tono cálido, natural y cotidiano, en español de España (puedes usar primera persona del plural: «en España…», «empezamos 2027…»).",
        "- NO llenes el texto de porcentajes, decimales ni jerga de encuesta («temática principal», «muestra», «métricas», «clasificación»): los gráficos y cifras ya van justo debajo; aquí cuentas la historia humana que hay detrás.",
        "- Sé fiel a las tendencias reales que ves en el JSON y nunca inventes citas ni menciones mensajes individuales.",
        "- Sin emojis excesivos ni tono publicitario.",
        "- Devuelve exclusivamente un objeto JSON válido con las claves exactas:",
        '  {"headline": string (1 frase memorable y cercana que retrate cómo somos hoy en España, máx 135 caracteres, sin porcentajes), "summary": string (2 frases cálidas que describan nuestro retrato colectivo al empezar el año, máx 380 caracteres, sin porcentajes), "highlights": [string, string, string] (3 puntos clave cortos en lenguaje humano y muy fáciles de entender, máx 150 caracteres cada uno)}',
        "",
        "Tendencias agregadas observadas:",
        JSON.stringify(safeAggregateInput),
      ].join("\n");

      try {
        const response = await withRetries(
          () =>
            ai.models.generateContent({
              model: editorialModel,
              contents: prompt,
              config: {
                temperature: 0.65,
                maxOutputTokens: 512,
                responseMimeType: "application/json",
              },
            }),
          { maxRetries: 2, label: "Gemini Helium Editorial API" },
        );

        const rawText = (response.text ?? "").trim();
        const parsed = EditorialOutputSchema.parse(JSON.parse(rawText));
        if (
          parsed.headline.includes("%") ||
          parsed.summary.includes("%") ||
          parsed.highlights.some((h) => h.includes("%"))
        ) {
          console.warn("[evaluador] Aviso de calidad Helium: el texto editorial incluyó símbolo '%'.");
        }
        return {
          headline: parsed.headline,
          summary: parsed.summary,
          highlights: parsed.highlights,
          source: "gemini-helium",
          generatedAt: new Date().toISOString(),
        };
      } catch (error) {
        console.warn(
          "[evaluador] Fallback editorial determinista activado:",
          error instanceof Error ? error.message : "error desconocido",
        );
        return buildDeterministicEditorialFallback(metrics);
      }
    },
  };

  return { decisionsClient, editorialClient };
}
