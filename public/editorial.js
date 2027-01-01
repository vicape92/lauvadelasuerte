(() => {
  const statusEl = document.getElementById("copy-status");
  let statusTimer = 0;

  function announce(msg) {
    if (!statusEl) return;
    clearTimeout(statusTimer);
    statusEl.textContent = msg;
    statusTimer = window.setTimeout(() => {
      statusEl.textContent = "";
    }, 2800);
  }

  document.addEventListener("click", async (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const copyBtn = target.closest("[data-copy-phrase]");
    if (copyBtn instanceof HTMLButtonElement) {
      const text = copyBtn.dataset.copyPhrase || "";
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        const original = copyBtn.textContent;
        copyBtn.textContent = "Copiada ✓";
        announce("Frase copiada al portapapeles.");
        window.setTimeout(() => {
          copyBtn.textContent = original || "Copiar";
        }, 1800);
      } catch {
        announce("No se pudo copiar automáticamente. Puedes abrirla en la uva 3D.");
      }
      return;
    }

    const filterBtn = target.closest("[data-filter-cat]");
    if (filterBtn instanceof HTMLButtonElement) {
      const selected = filterBtn.dataset.filterCat || "todas";
      document.querySelectorAll("[data-filter-cat]").forEach((btn) => {
        btn.setAttribute("aria-pressed", String(btn === filterBtn));
      });
      document.querySelectorAll("[data-category-section]").forEach((sec) => {
        if (!(sec instanceof HTMLElement)) return;
        sec.hidden = selected !== "todas" && sec.dataset.categorySection !== selected;
      });
    }
  });

  const liveCountEl = document.querySelector("[data-live-grape-count]");
  if (liveCountEl) {
    void (async () => {
      try {
        const res = await fetch("/api/uvas", {
          method: "GET",
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (typeof data.count === "number" && Number.isSafeInteger(data.count) && data.count >= 0) {
          liveCountEl.textContent = new Intl.NumberFormat("es-ES").format(data.count);
        }
      } catch {
        /* Mantener valor inicial si el contador no responde en entorno estático. */
      }
    })();
  }

  const metricsRoot = document.querySelector("[data-live-metrics-root]");
  if (metricsRoot instanceof HTMLElement) {
    const el = (tag, attrs = {}, children = []) => {
      const node = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) node.setAttribute(k, String(v));
      }
      for (const child of children) {
        if (typeof child === "string") {
          node.appendChild(document.createTextNode(child));
        } else if (child instanceof Node) {
          node.appendChild(child);
        }
      }
      return node;
    };

    const fmtInt = (n) => new Intl.NumberFormat("es-ES").format(Number.isFinite(n) ? n : 0);
    const fmtPct = (n) => {
      const num = Number.isFinite(n) ? n : 0;
      return new Intl.NumberFormat("es-ES", {
        minimumFractionDigits: num % 1 === 0 ? 0 : 1,
        maximumFractionDigits: 1,
      }).format(num);
    };
    const clampPct = (n) => (Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n * 10) / 10)) : 0);
    const fmtShortDate = (iso) => {
      if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || "";
      const [y, m, d] = iso.split("-").map(Number);
      return new Intl.DateTimeFormat("es-ES", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }).format(new Date(Date.UTC(y, m - 1, d)));
    };
    const fmtTsMadrid = (iso) => {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return "";
      return new Intl.DateTimeFormat("es-ES", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Madrid",
      }).format(dt);
    };

    const renderDistCard = (title, items) => {
      if (!Array.isArray(items) || items.length === 0) return null;
      const list = el(
        "ul",
        { class: "dist-list" },
        items.map((item) => {
          const val = clampPct(item.pct);
          return el("li", { class: "dist-item" }, [
            el("div", { class: "metric-row-head" }, [
              el("span", {}, [item.label || ""]),
              el("strong", {}, [`${fmtPct(val)} %`]),
            ]),
            el("progress", {
              class: "metric-bar",
              max: "100",
              value: val,
              "aria-label": `${item.label || ""}: ${fmtPct(val)} por ciento`,
            }),
          ]);
        }),
      );
      return el("div", { class: "radiografia-card" }, [el("h3", {}, [title]), list]);
    };

    const renderMetrics = (bundle) => {
      const latest = bundle?.latest ?? null;
      const history = Array.isArray(bundle?.history) ? bundle.history : [];
      const nodes = [];

      if (!latest || latest.status !== "published") {
        const validWishes = latest?.validWishes ?? 0;
        const minNeeded = latest?.minWishesPublic ?? 20;
        const pctDone = clampPct((validWishes / Math.max(1, minNeeded)) * 100);
        const note = latest?.generatedAt
          ? el("p", { class: "metrics-meta-note" }, [
              "Última comprobación automática: ",
              el("time", { datetime: latest.generatedAt }, [`${fmtTsMadrid(latest.generatedAt)} (hora de Madrid)`]),
              ".",
            ])
          : el("p", { class: "metrics-meta-note" }, [
              "El evaluador automático se ejecuta cada día a las 04:00 (hora de Madrid) hasta el 5 de enero de 2027 inclusive.",
            ]);

        nodes.push(
          el("article", { class: "metrics-collecting", "aria-live": "polite" }, [
            el("div", { class: "metrics-collecting-head" }, [
              el("span", { class: "eyebrow" }, ["✦ Recopilación en marcha"]),
              el("h2", {}, ["Esperando el umbral mínimo de anonimato"]),
            ]),
            el("p", {}, [
              "Para garantizar que ningún deseo pueda asociarse a una persona concreta, el análisis diario se publica automáticamente a partir de ",
              el("strong", {}, [`${fmtInt(minNeeded)} deseos válidos`]),
              " y solo muestra categorías o conceptos con al menos ",
              el("strong", {}, [`k ≥ ${fmtInt(latest?.minBucketCount ?? 5)}`]),
              " apariciones.",
            ]),
            el("div", { class: "collecting-progress" }, [
              el("div", { class: "metric-row-head" }, [
                el("span", {}, ["Progreso hacia la primera publicación diaria"]),
                el("strong", {}, [`${fmtInt(validWishes)} / ${fmtInt(minNeeded)} deseos válidos`]),
              ]),
              el("progress", {
                class: "metric-bar",
                max: "100",
                value: pctDone,
                "aria-label": "Progreso hacia el mínimo de anonimato",
              }),
            ]),
            note,
          ]),
        );
        metricsRoot.replaceChildren(...nodes);
        return;
      }

      if (latest.editorial) {
        const editorialChildren = [
          el("span", { class: "eyebrow" }, [`✦ Informe diario · ${fmtShortDate(latest.snapshotDate)}`]),
          el("h2", { id: "resumen-diario" }, [latest.editorial.headline || ""]),
          el("p", { class: "metrics-editorial-lead" }, [latest.editorial.summary || ""]),
        ];
        if (Array.isArray(latest.editorial.highlights) && latest.editorial.highlights.length > 0) {
          editorialChildren.push(
            el(
              "ul",
              { class: "editorial-highlights" },
              latest.editorial.highlights.map((h) => el("li", {}, [String(h)])),
            ),
          );
        }
        nodes.push(
          el("article", { class: "panel metrics-editorial", "aria-labelledby": "resumen-diario" }, editorialChildren),
        );
      }

      if (Array.isArray(latest.top10) && latest.top10.length > 0) {
        nodes.push(
          el("section", { class: "panel", "aria-labelledby": "top10-titulo" }, [
            el("h2", { id: "top10-titulo" }, ["Top 10 de los deseos de España para 2027"]),
            el("p", { class: "metrics-sub" }, [
              "Cada deseo se clasifica de forma determinista con una categoría principal (barra morada) y hasta dos temáticas secundarias (barra suave de presencia total).",
            ]),
            el(
              "ol",
              { class: "ranking-list" },
              latest.top10.map((cat, idx) => {
                const p1 = clampPct(cat.primaryPct);
                const p2 = clampPct(cat.totalPresencePct);
                return el("li", { class: "ranking-item" }, [
                  el("div", { class: "ranking-item-head" }, [
                    el("span", { class: "ranking-rank", "aria-hidden": "true" }, [`#${idx + 1}`]),
                    el("span", { class: "ranking-label" }, [cat.label || ""]),
                    el("span", { class: "ranking-pcts" }, [
                      el("strong", {}, [`${fmtPct(p1)} %`]),
                      ` principal · ${fmtPct(p2)} % presencia total`,
                    ]),
                  ]),
                  el("div", { class: "ranking-bars" }, [
                    el("progress", {
                      class: "metric-bar metric-bar-primary",
                      max: "100",
                      value: p1,
                      "aria-label": `${cat.label || ""}: ${fmtPct(p1)} por ciento como deseo principal`,
                    }),
                    el("progress", {
                      class: "metric-bar metric-bar-secondary",
                      max: "100",
                      value: p2,
                      "aria-label": `${cat.label || ""}: ${fmtPct(p2)} por ciento de presencia total`,
                    }),
                  ]),
                ]);
              }),
            ),
          ]),
        );
      }

      if (Array.isArray(latest.concepts) && latest.concepts.length > 0) {
        nodes.push(
          el("section", { class: "panel", "aria-labelledby": "conceptos-titulo" }, [
            el("h2", { id: "conceptos-titulo" }, ["Palabras y conceptos más repetidos"]),
            el("p", { class: "metrics-sub" }, [
              `Catálogo cerrado de conceptos normalizados sin nombres propios ni citas literales (solo se muestran conceptos con k ≥ ${fmtInt(latest.minBucketCount ?? 5)}).`,
            ]),
            el(
              "ul",
              { class: "concept-cloud" },
              latest.concepts.map((c) => {
                const tier = [1, 2, 3, 4].includes(c.tier) ? c.tier : 4;
                return el("li", { class: `concept-pill concept-tier-${tier}` }, [
                  el("span", {}, [c.label || ""]),
                  " ",
                  el("small", {}, [`${fmtPct(c.pct)} %`]),
                ]);
              }),
            ),
          ]),
        );
      }

      const cards = [
        renderDistCard("Emoción predominante", latest.emotions),
        renderDistCard("Destinatario implícito", latest.recipients),
        renderDistCard("Enfoque del deseo", latest.natures),
      ].filter(Boolean);
      const intent = latest.intentRates ?? {};
      nodes.push(
        el("section", { class: "panel", "aria-labelledby": "radiografia-titulo" }, [
          el("h2", { id: "radiografia-titulo" }, ["Radiografía emocional y de intención"]),
          el("div", { class: "radiografia-grid" }, cards),
          el("div", { class: "stat-row intent-kpis", "aria-label": "Indicadores de intención" }, [
            el("div", { class: "stat-box" }, [
              el("span", { class: "stat-value" }, [`${fmtPct(intent.concretePct)} %`]),
              el("span", { class: "stat-label" }, [
                `Deseos concretos (vs. ${fmtPct(intent.genericPct)} % clásicos)`,
              ]),
            ]),
            el("div", { class: "stat-box" }, [
              el("span", { class: "stat-value" }, [`${fmtPct(intent.gratitudePct)} %`]),
              el("span", { class: "stat-label" }, ["Expresan gratitud explícita"]),
            ]),
            el("div", { class: "stat-box" }, [
              el("span", { class: "stat-value" }, [`${fmtPct(intent.resiliencePct)} %`]),
              el("span", { class: "stat-label" }, ["Hablan de superación y resiliencia"]),
            ]),
            el("div", { class: "stat-box" }, [
              el("span", { class: "stat-value" }, [`${fmtPct(intent.humorPct)} %`]),
              el("span", { class: "stat-label" }, ["Incluyen humor o tono festivo"]),
            ]),
          ]),
        ]),
      );

      const publishedHistory = history.filter((h) => h.status === "published");
      if (publishedHistory.length > 0) {
        nodes.push(
          el("section", { class: "panel", "aria-labelledby": "evolucion-titulo" }, [
            el("h2", { id: "evolucion-titulo" }, ["Evolución día a día hasta el 5 de enero"]),
            el(
              "div",
              { tabindex: "0", role: "region", "aria-labelledby": "evolucion-caption", class: "table-wrapper" },
              [
                el("table", { class: "evolution-table" }, [
                  el("caption", { id: "evolucion-caption" }, [
                    "Instantáneas diarias del experimento colectivo 2027",
                  ]),
                  el("thead", {}, [
                    el("tr", {}, [
                      el("th", { scope: "col" }, ["Día"]),
                      el("th", { scope: "col" }, ["Deseos válidos"]),
                      el("th", { scope: "col" }, ["Temática líder"]),
                      el("th", { scope: "col" }, ["Emoción dominante"]),
                      el("th", { scope: "col" }, ["Deseos concretos"]),
                    ]),
                  ]),
                  el(
                    "tbody",
                    {},
                    publishedHistory.map((h) =>
                      el("tr", {}, [
                        el("th", { scope: "row" }, [fmtShortDate(h.date)]),
                        el("td", {}, [fmtInt(h.validWishes)]),
                        el("td", {}, [
                          h.topCategory
                            ? `${h.topCategory.label} (${fmtPct(h.topCategory.primaryPct)} %)`
                            : "—",
                        ]),
                        el("td", {}, [
                          h.topEmotion ? `${h.topEmotion.label} (${fmtPct(h.topEmotion.pct)} %)` : "—",
                        ]),
                        el("td", {}, [typeof h.concretePct === "number" ? `${fmtPct(h.concretePct)} %` : "—"]),
                      ]),
                    ),
                  ),
                ]),
              ],
            ),
          ]),
        );
      }

      const confPct = Math.round((latest.avgCategoryConfidence ?? 0) * 100);
      nodes.push(
        el("aside", { class: "panel transparency-seal", "aria-labelledby": "transparencia-titulo" }, [
          el("h3", { id: "transparencia-titulo" }, ["Sello de transparencia del análisis"]),
          el("dl", { class: "seal-grid" }, [
            el("div", {}, [
              el("dt", {}, ["Última actualización"]),
              el("dd", {}, [
                el("time", { datetime: latest.generatedAt || "" }, [
                  `${fmtTsMadrid(latest.generatedAt)} (Madrid)`,
                ]),
              ]),
            ]),
            el("div", {}, [
              el("dt", {}, ["Deseos válidos analizados"]),
              el("dd", {}, [
                `${fmtInt(latest.validWishes)} `,
                el("small", {}, [`(${fmtInt(latest.totalProcessed)} procesados en RAM)`]),
              ]),
            ]),
            el("div", {}, [
              el("dt", {}, ["Confianza media del modelo"]),
              el("dd", {}, [
                `${confPct} % `,
                el("small", {}, [`(${latest.decisionModel || "gemini-decision-2"})`]),
              ]),
            ]),
            el("div", {}, [
              el("dt", {}, ["Cobertura"]),
              el("dd", {}, [
                latest.sampled ? "Muestra aleatoria uniforme acotada" : "100 % de los deseos vigentes",
              ]),
            ]),
          ]),
        ]),
      );

      metricsRoot.replaceChildren(...nodes);
    };

    void (async () => {
      try {
        const res = await fetch("/api/deseos-metricas", {
          method: "GET",
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
        });
        if (!res.ok) return;
        const bundle = await res.json();
        if (bundle && typeof bundle === "object") {
          renderMetrics(bundle);
        }
      } catch {
        if (!metricsRoot.children.length) {
          renderMetrics({ latest: null, history: [] });
        }
      }
    })();
  }
})();
