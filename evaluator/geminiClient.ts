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
        "Eres el redactor de datos de «La Uva de la Suerte · Los 10 deseos de España para 2027».",
        "Redacta un informe breve, periodístico, cálido y riguroso en español de España usando ÚNICAMENTE las cifras agregadas del JSON.",
        "Reglas estrictas:",
        "- No inventes cifras ni menciones mensajes individuales o citas textuales.",
        "- No uses emojis excesivos ni lenguaje promocional.",
        "- Devuelve exclusivamente un objeto JSON válido con las claves exactas:",
        '  {"headline": string (máx 140 caracteres), "summary": string (2-3 frases claras, máx 460 caracteres), "highlights": [string, string, string] (3 hallazgos concretos con datos reales)}',
        "",
        "Métricas agregadas:",
        JSON.stringify(safeAggregateInput),
      ].join("\n");

      try {
        const response = await withRetries(
          () =>
            ai.models.generateContent({
              model: editorialModel,
              contents: prompt,
              config: {
                temperature: 0.3,
                maxOutputTokens: 512,
                responseMimeType: "application/json",
              },
            }),
          { maxRetries: 2, label: "Gemini Helium Editorial API" },
        );

        const rawText = (response.text ?? "").trim();
        const parsed = EditorialOutputSchema.parse(JSON.parse(rawText));
        return {
          headline: parsed.headline,
          summary: parsed.summary,
          highlights: parsed.highlights,
          source: "gemini-helium",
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
