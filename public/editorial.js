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
})();
