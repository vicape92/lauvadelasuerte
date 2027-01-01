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
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Madrid",
      }).format(dt);
    };

    const medalClasses = ["podium-gold", "podium-silver", "podium-bronze"];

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

        nodes.push(
          el("article", { class: "metrics-collecting", "aria-live": "polite" }, [
            el("span", { class: "eyebrow" }, ["✦ Recopilación en marcha"]),
            el("h2", {}, ["Primeros deseos llegando de toda España"]),
            el("p", {}, [
              "Para proteger el anonimato de cada participante, el retrato colectivo se desbloquea automáticamente al superar los ",
              el("strong", {}, [`${fmtInt(minNeeded)} deseos compartidos`]),
              ": las métricas evolucionan en directo y la lectura editorial se renueva cada 3 horas hasta el 5 de enero.",
            ]),
            el("div", { class: "collecting-progress" }, [
              el("div", { class: "metric-row-head" }, [
                el("span", {}, ["Camino a la primera publicación"]),
                el("strong", {}, [`${fmtInt(validWishes)} / ${fmtInt(minNeeded)} deseos`]),
              ]),
              el("progress", {
                class: "metric-bar",
                max: "100",
                value: pctDone,
                "aria-label": "Progreso hacia la primera publicación",
              }),
            ]),
            el("div", { class: "cta-row" }, [
              el("a", { class: "btn-primary", href: "/#crear" }, ["Aportar mi deseo ahora"]),
            ]),
          ]),
        );
        metricsRoot.replaceChildren(...nodes);
        return;
      }

      const updatedLabel = fmtTsMadrid(latest.generatedAt);
      const editorialUpdatedLabel = fmtTsMadrid(latest.editorial?.generatedAt || latest.generatedAt);

      if (latest.editorial) {
        const editorialChildren = [
          el("div", { class: "editorial-hero-top" }, [
            el("span", { class: "editorial-sample-chip" }, [
              `✦ Crónica editorial · Cada 3 h${editorialUpdatedLabel ? ` (${editorialUpdatedLabel})` : ""}`,
            ]),
            el("span", { class: "live-badge" }, [
              el("span", { class: "live-dot", "aria-hidden": "true" }),
              ` En tiempo real · ${fmtInt(latest.validWishes)} deseos analizados`,
            ]),
          ]),
          el("h2", { id: "resumen-diario" }, [latest.editorial.headline || ""]),
          el("p", { class: "editorial-hero-lead" }, [latest.editorial.summary || ""]),
        ];
        if (Array.isArray(latest.editorial.highlights) && latest.editorial.highlights.length > 0) {
          editorialChildren.push(
            el(
              "ul",
              { class: "editorial-highlight-grid" },
              latest.editorial.highlights.map((h) => el("li", {}, [String(h)])),
            ),
          );
        }
        editorialChildren.push(
          el("div", { class: "editorial-hero-actions" }, [
            el("a", { class: "hero-share-jump", href: "#compartir-estadisticas" }, [
              "Crear tarjeta para redes ↓",
            ]),
          ]),
        );
        nodes.push(
          el("article", { class: "metrics-editorial-hero", "aria-labelledby": "resumen-diario" }, editorialChildren),
        );
      }

      const top10 = Array.isArray(latest.top10) ? latest.top10 : [];
      if (top10.length > 0) {
        const podium = top10.slice(0, 3);
        const rest = top10.slice(3);
        const topChildren = [
          el("div", { class: "section-head" }, [
            el("span", { class: "eyebrow" }, ["✦ Ranking en tiempo real · España 2027"]),
            el("h2", { id: "top10-titulo" }, ["Lo que más nos deseamos este año"]),
            el("p", { class: "metrics-sub" }, [
              "Cada mensaje refleja un deseo principal y a menudo combina varias ilusiones a la vez.",
            ]),
          ]),
          el(
            "div",
            { class: "podium-grid", "aria-label": "Los 3 deseos más repetidos" },
            podium.map((cat, idx) => {
              const p1 = clampPct(cat.primaryPct);
              const p2 = clampPct(cat.totalPresencePct);
              return el("article", { class: `podium-card ${medalClasses[idx] || ""}`.trim() }, [
                el("div", { class: "podium-head" }, [
                  el("span", { class: "podium-rank" }, [`0${idx + 1}`]),
                  el("span", { class: "podium-pct" }, [`${fmtPct(p1)} %`]),
                ]),
                el("h3", { class: "podium-title" }, [cat.label || ""]),
                el("progress", {
                  class: "metric-bar metric-bar-primary",
                  max: "100",
                  value: p1,
                  "aria-label": `${cat.label || ""}: ${fmtPct(p1)} por ciento como deseo principal`,
                }),
                el("p", { class: "podium-sub" }, [
                  "Presente en el ",
                  el("strong", {}, [`${fmtPct(p2)} %`]),
                  " de los deseos",
                ]),
              ]);
            }),
          ),
        ];

        if (rest.length > 0) {
          topChildren.push(
            el(
              "ol",
              { class: "ranking-list", start: "4" },
              rest.map((cat, idx) => {
                const p1 = clampPct(cat.primaryPct);
                const p2 = clampPct(cat.totalPresencePct);
                return el("li", { class: "ranking-item" }, [
                  el("div", { class: "ranking-item-head" }, [
                    el("span", { class: "ranking-rank", "aria-hidden": "true" }, [`#${idx + 4}`]),
                    el("span", { class: "ranking-label" }, [cat.label || ""]),
                    el("span", { class: "ranking-pcts" }, [
                      el("strong", {}, [`${fmtPct(p1)} %`]),
                      ` principal · presente en ${fmtPct(p2)} %`,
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
                      "aria-label": `${cat.label || ""}: presente en el ${fmtPct(p2)} por ciento de los deseos`,
                    }),
                  ]),
                ]);
              }),
            ),
          );
        }

        nodes.push(
          el("section", { class: "panel panel-showcase", "aria-labelledby": "top10-titulo" }, topChildren),
        );
      }

      if (Array.isArray(latest.concepts) && latest.concepts.length > 0) {
        nodes.push(
          el("section", { class: "panel panel-cloud", "aria-labelledby": "conceptos-titulo" }, [
            el("div", { class: "section-head" }, [
              el("span", { class: "eyebrow" }, ["✦ Mapa de ideas · En tiempo real"]),
              el("h2", { id: "conceptos-titulo" }, ["Las palabras que definen 2027"]),
              el("p", { class: "metrics-sub" }, [
                "Los temas y deseos concretos que más se repiten en los mensajes enviados por toda España.",
              ]),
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
        renderDistCard("Qué sentimos", latest.emotions),
        renderDistCard("A quién le escribimos", latest.recipients),
        renderDistCard("Corazón vs. metas", latest.natures),
      ].filter(Boolean);
      const intent = latest.intentRates ?? {};
      nodes.push(
        el("section", { class: "panel", "aria-labelledby": "radiografia-titulo" }, [
          el("div", { class: "section-head" }, [
            el("span", { class: "eyebrow" }, ["✦ Radiografía emocional · En tiempo real"]),
            el("h2", { id: "radiografia-titulo" }, ["Cómo nos expresamos al empezar el año"]),
          ]),
          el("div", { class: "spotlight-grid", "aria-label": "Claves del año" }, [
            el("div", { class: "spotlight-card" }, [
              el("span", { class: "spotlight-num" }, [`${fmtPct(intent.concretePct)} %`]),
              el("span", { class: "spotlight-title" }, ["Con propósito concreto"]),
              el("span", { class: "spotlight-desc" }, [
                `Frente al ${fmtPct(intent.genericPct)} % que elige una felicitación clásica`,
              ]),
            ]),
            el("div", { class: "spotlight-card" }, [
              el("span", { class: "spotlight-num" }, [`${fmtPct(intent.gratitudePct)} %`]),
              el("span", { class: "spotlight-title" }, ["Dan las gracias"]),
              el("span", { class: "spotlight-desc" }, ["Mensajes de agradecimiento a quien recibe la uva"]),
            ]),
            el("div", { class: "spotlight-card" }, [
              el("span", { class: "spotlight-num" }, [`${fmtPct(intent.resiliencePct)} %`]),
              el("span", { class: "spotlight-title" }, ["Miran adelante"]),
              el("span", { class: "spotlight-desc" }, ["Deseos de superación, fuerza y nuevos comienzos"]),
            ]),
            el("div", { class: "spotlight-card" }, [
              el("span", { class: "spotlight-num" }, [`${fmtPct(intent.humorPct)} %`]),
              el("span", { class: "spotlight-title" }, ["Con humor y chispa"]),
              el("span", { class: "spotlight-desc" }, ["Brindis, bromas cariñosas y tono festivo"]),
            ]),
          ]),
          el("div", { class: "radiografia-grid" }, cards),
        ]),
      );

      nodes.push(
        el(
          "section",
          {
            id: "compartir-estadisticas",
            class: "panel panel-share-studio",
            "data-stats-card-studio": "",
            "aria-labelledby": "compartir-stats-titulo",
          },
          [
            el("div", { class: "section-head" }, [
              el("span", { class: "eyebrow" }, ["✦ Tarjeta para redes sociales · PNG en alta resolución"]),
              el("h2", { id: "compartir-stats-titulo" }, ["Comparte las estadísticas de España 2027"]),
              el("p", { class: "metrics-sub" }, [
                "Genera al instante una imagen lista para Instagram Stories, WhatsApp o X con los datos reales del estudio, sin nombres ni citas individuales.",
              ]),
            ]),
            el("p", { class: "stats-card-loader" }, ["Preparando el generador interactivo de tarjetas…"]),
          ],
        ),
      );

      const publishedHistory = history.filter((h) => h.status === "published");
      if (publishedHistory.length > 0) {
        nodes.push(
          el("section", { class: "panel", "aria-labelledby": "evolucion-titulo" }, [
            el("div", { class: "section-head" }, [
              el("span", { class: "eyebrow" }, ["✦ Día a día"]),
              el("h2", { id: "evolucion-titulo" }, ["Cómo evoluciona el pulso hasta el 5 de enero"]),
            ]),
            el(
              "div",
              { tabindex: "0", role: "region", "aria-labelledby": "evolucion-caption", class: "table-wrapper" },
              [
                el("table", { class: "evolution-table" }, [
                  el("caption", { id: "evolucion-caption" }, [
                    "Evolución diaria de los deseos compartidos en España para 2027",
                  ]),
                  el("thead", {}, [
                    el("tr", {}, [
                      el("th", { scope: "col" }, ["Día"]),
                      el("th", { scope: "col" }, ["Deseos"]),
                      el("th", { scope: "col" }, ["Deseo líder"]),
                      el("th", { scope: "col" }, ["Emoción dominante"]),
                      el("th", { scope: "col" }, ["Propósitos concretos"]),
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

      nodes.push(
        el("p", { class: "live-footnote" }, [
          "Estudio vivo y 100 % anónimo con ",
          el("strong", {}, [`${fmtInt(latest.validWishes)} deseos`]),
          " · Métricas en tiempo real (último dato: ",
          el("time", { datetime: latest.generatedAt || "" }, [`${updatedLabel} hora de Madrid`]),
          ") · Crónica editorial renovada cada 3 horas hasta el 5 de enero.",
        ]),
      );

      metricsRoot.replaceChildren(...nodes);
      window.__UVA_METRICS_BUNDLE__ = bundle;
      window.dispatchEvent(new CustomEvent("uva:metrics-updated", { detail: bundle }));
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
