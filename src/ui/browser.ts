import { applyTable, darkTheme } from "./table";
import { setupSocial } from "./social";
import "./style.css";
import { finishes } from "../materials/finishes";
import { gesture } from "./gesture";
import * as sound from "../audio";
import type { CapsuleActions, CardDeliveryMode } from "../application/ports";
import type { BackdropController } from "../scene/backdropTypes";
import { clean, MESSAGE_LIMIT, validateWish, type Wish } from "../domain/wish";
import { normalizeRevolutUrl } from "../domain/revolut";
import {
  formatGrapeCount,
  grapeCountLabel,
  parseCounterBase,
} from "../domain/counter";
import { requestAndSolveChallenge, type SolvedPow } from "../adapters/pow";
import {
  CREATOR_HASH,
  enableLightDismissFallback,
  resolveRoute,
} from "./welcome";
import {
  canUseNativeShare,
  invokeNativeShare,
  isCreatorFormDirty,
} from "./creatorForm";
interface Preview {
  set(material: number, message: string): void;
  drag(x: number, y: number): void;
  charge(power: number): void;
  reset(): void;
}
export interface CardPreviewBridge {
  readonly supportsGalleryShare: boolean;
  prepare(wish: Wish): Promise<string>;
  prepareDataUrl(wish: Wish): Promise<string>;
  clear(): void;
}
export interface MountController {
  attach3D(loadedModel?: Preview, loadedBackdrop?: BackdropController): void;
  activate2DFallback(): void;
}
export function mount(
  app: CapsuleActions,
  cardPreview?: CardPreviewBridge,
): MountController {
  let model: Preview | undefined;
  let backdrop: BackdropController | undefined;
  let threeSettled = false;
  let activeMaterial = 0;
  let activeText = "";
  let starsBuilt = false;
  const homeTitle = document.title;

  const el = <T extends HTMLElement = HTMLElement>(id: string) =>
    document.getElementById(id) as T;
  const message = el<HTMLTextAreaElement>("message"),
    from = el<HTMLInputElement>("from"),
    to = el<HTMLInputElement>("to");
  const link = el<HTMLInputElement>("link"),
    share = el<HTMLDialogElement>("share"),
    open = el<HTMLButtonElement>("open");
  const landingHero = el("landing-hero"),
    landingDetails = el("landing-details"),
    siteFooter = el("site-footer"),
    landingTitle = el("landing-title"),
    creatorTitle = el("creator-title"),
    brandHome = el<HTMLAnchorElement>("brand-home");
  enableLightDismissFallback();
  const defaultMaterial = 0;
  let material = defaultMaterial;
  let currentTheme = 0;
  let use3DBackdrop = false;
  const theme = el<HTMLSelectElement>("theme");
  const defaultTheme = Number(theme.value);
  const hintText = document.getElementById("hint-text");
  let fallbackTable: ((id: number) => void) | undefined;
  const motionBtn = el<HTMLButtonElement>("motion");

  function ensureStars() {
    if (starsBuilt) return;
    starsBuilt = true;
    for (let i = 0; i < 80; i++) {
      const star = document.createElement(i < 12 ? "b" : "i");
      const size = Math.random() * 3 + 1;
      star.style.left = Math.random() * 98 + "%";
      star.style.top = Math.random() * 98 + "%";
      star.style.opacity = String(Math.random() * 0.6 + 0.32);
      star.style.width = size + "px";
      star.style.height = size + "px";
      star.style.fontSize = size * 7 + "px";
      if (i < 12) star.textContent = "✦";
      el("sky").append(star);
    }
  }

  function activate2DFallback() {
    use3DBackdrop = false;
    delete document.body.dataset.backdrop3d;
    motionBtn.hidden = true;
    if (hintText) hintText.textContent = "Arrastra para girar";
    ensureStars();
    fallbackTable ??= applyTable(el<HTMLCanvasElement>("table"), el("fruit"));
    fallbackTable(currentTheme);
  }
  function setTable(id: number) {
    currentTheme = id;
    document.body.dataset.dark = String(darkTheme(id));
    document.body.dataset.theme = String(id);
    if (use3DBackdrop && backdrop) {
      backdrop.setTheme(id);
      if (hintText) hintText.textContent = backdrop.getHint(id);
    } else if (threeSettled) {
      fallbackTable ??= applyTable(el<HTMLCanvasElement>("table"), el("fruit"));
      fallbackTable(id);
    }
  }
  let onThemeSync: (() => void) | undefined;
  theme.onchange = () => {
    setTable(Number(theme.value));
    onThemeSync?.();
  };
  let timer = 0;
  function notify(s: string) {
    clearTimeout(timer);
    el("toast").textContent = s;
    timer = window.setTimeout(() => (el("toast").textContent = ""), 3500);
  }
  for (const event of ["pointerdown", "click"])
    document.addEventListener(event, sound.unlock, { capture: true });
  el("mute").onclick = () => {
    const muted = sound.toggle();
    el("mute")
      .querySelector("use")!
      .setAttribute("href", muted ? "#off" : "#sound");
    el("mute").setAttribute(
      "aria-label",
      muted ? "Activar sonido" : "Silenciar sonido",
    );
  };
  el("info").onclick = () => el<HTMLDialogElement>("about").showModal();
  document
    .querySelectorAll<HTMLButtonElement>(".close")
    .forEach((b) => (b.onclick = () => b.closest("dialog")!.close()));
  const config = document.documentElement.dataset;
  let rawRevolut: string | undefined;
  if (config.revolut === undefined) {
    rawRevolut = import.meta.env.VITE_REVOLUT_URL;
  } else {
    try {
      rawRevolut = decodeURIComponent(config.revolut);
    } catch {
      rawRevolut = "";
    }
  }
  const revolutUrl = normalizeRevolutUrl(rawRevolut);
  if (revolutUrl) {
    document
      .querySelectorAll<HTMLAnchorElement>(".donate, .donate-icon")
      .forEach((a) => {
        a.href = revolutUrl;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.hidden = false;
      });
  }
  const counterEl = el("grape-counter");
  const countNumEl = el("grape-count");
  const countLabelEl = el("grape-count-label");
  const landingCounterEl = el("landing-counter");
  const landingCountNumEl = el("landing-grape-count");
  const landingCountLabelEl = el("landing-grape-count-label");
  let displayedGrapes = parseCounterBase(
    config.counterBase ?? import.meta.env.VITE_GRAPE_COUNTER_BASE,
  );
  function renderGrapeCounter(total: number) {
    const formatted = formatGrapeCount(total);
    const label = grapeCountLabel(total);
    countNumEl.textContent = formatted;
    countLabelEl.textContent = label;
    counterEl.hidden = false;
    landingCountNumEl.textContent = formatted;
    landingCountLabelEl.textContent = label;
    landingCounterEl.hidden = false;
  }
  renderGrapeCounter(displayedGrapes);
  void (async () => {
    try {
      const response = await fetch("/api/uvas", {
        method: "GET",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
      });
      if (!response.ok) return;
      const data = (await response.json()) as { count?: unknown };
      if (
        typeof data.count === "number" &&
        Number.isSafeInteger(data.count) &&
        data.count >= 0
      ) {
        displayedGrapes = Math.max(displayedGrapes, data.count);
        renderGrapeCounter(displayedGrapes);
      }
    } catch {
      /* En desarrollo local sin servidor se mantiene el valor base. */
    }
  })();
  const buttons = finishes.map(([short, name, gradient], i) => {
    const b = document.createElement("button"),
      orb = document.createElement("i");
    b.type = "button";
    b.title = name;
    b.setAttribute("aria-label", name);
    orb.style.setProperty("--orb", gradient);
    b.append(orb, short);
    b.onclick = () => {
      material = i;
      update();
    };
    el("choices").append(b);
    return b;
  });
  const creator = el<HTMLFormElement>("creator");
  const clearFormBtn = el<HTMLButtonElement>("clear-form");
  const nativeShareBtn = el<HTMLButtonElement>("native-share");
  const createAnotherBtn = el<HTMLButtonElement>("create-another");
  const participate = el<HTMLInputElement>("participate");
  const honeypot = el<HTMLInputElement>("website");
  const enabled = (config.ranking ?? import.meta.env.VITE_RANKING_ENABLED) === "true";
  el("ranking").hidden = !enabled;
  let powController: AbortController | undefined;
  let pendingPow: Promise<SolvedPow> | undefined;
  function resetPow() {
    powController?.abort();
    powController = undefined;
    pendingPow = undefined;
  }
  function prefetchPow() {
    resetPow();
    if (!enabled) return;
    powController = new AbortController();
    pendingPow = requestAndSolveChallenge(powController.signal);
  }
  function syncClearButton() {
    clearFormBtn.disabled = !isCreatorFormDirty(
      {
        message: message.value,
        to: to.value,
        from: from.value,
        material,
        theme: Number(theme.value),
        participate: participate.checked,
      },
      { material: defaultMaterial, theme: defaultTheme },
    );
  }
  onThemeSync = syncClearButton;
  function update() {
    const count = Array.from(message.value).length;
    message.setCustomValidity(count > MESSAGE_LIMIT ? "Máximo 400 caracteres." : "");
    el("count").textContent = count + "/" + MESSAGE_LIMIT;
    buttons.forEach((b, i) =>
      b.setAttribute("aria-pressed", String(i === material)),
    );
    activeMaterial = material;
    activeText = clean(message.value);
    model?.set(activeMaterial, activeText);
    syncClearButton();
  }
  function resetCreator(options: { focusMessage?: boolean; announce?: boolean } = {}) {
    message.value = "";
    to.value = "";
    from.value = "";
    participate.checked = false;
    if (honeypot) honeypot.value = "";
    resetPow();
    material = defaultMaterial;
    theme.value = String(defaultTheme);
    setTable(defaultTheme);
    model?.reset();
    update();
    if (options.focusMessage) message.focus();
    if (options.announce) notify("Formulario vaciado.");
  }
  creator.addEventListener("reset", (e) => {
    e.preventDefault();
    resetCreator({ focusMessage: true, announce: true });
  });
  participate.onchange = () => {
    if (participate.checked) prefetchPow();
    else resetPow();
    syncClearButton();
  };
  message.oninput = () => {
    participate.checked = false;
    resetPow();
    update();
  };
  to.oninput = syncClearButton;
  from.oninput = syncClearButton;
  const ideas = [
    "Que en 2027 nos sobren las sobremesas y nos falten las despedidas.",
    "Que por fin hagamos ese viaje del que tanto hablamos.",
    "Que nunca te falte alguien a quien llamar con buenas noticias.",
    "Que este año te atrevas a empezar eso que tanto te ilusiona.",
    "Que tengamos salud, tiempo y mil excusas para vernos.",
    "Que la vida te devuelva todo lo bonito que das.",
    "Que en 2027 puedas soltar ese peso que llevas tiempo cargando y volver a respirar tranquilo.",
    "Aunque brindemos a kilómetros de distancia, hoy mi primera uva va dedicada a ti. ¡Feliz 2027!",
    "Que 2027 te regale la tranquilidad que te mereces y más tardes sin mirar el reloj.",
    "Mi deseo para ti en 2027 es sencillo: que te cuides tanto como cuidas a quienes quieres.",
    "Que el año nuevo nos traiga abrazos largos, pocas prisas y muchas celebraciones juntos.",
    "Te deseo un 2027 más amable, con menos batallas y más momentos de paz verdadera.",
  ];
  let idea = Math.floor(Math.random() * ideas.length);
  el("idea").onclick = () => {
    participate.checked = false;
    resetPow();
    message.value = ideas[idea++ % ideas.length];
    update();
  };
  let navigation = 0;
  let creating = false;
  creator.onsubmit = async (e) => {
    e.preventDefault();
    if (creating) return;
    const current = navigation;
    const consent = enabled && participate.checked;
    const w = {
      message: clean(message.value),
      from: clean(from.value),
      to: clean(to.value),
      material,
      background: Number(theme.value),
    };
    try {
      validateWish(w);
    } catch {
      message.setCustomValidity("Escribe un mensaje válido.");
      message.reportValidity();
      return;
    }
    creating = true;
    try {
      const url = await app.create(w);
      if (current !== navigation) return;
      link.value = url;
    } catch {
      notify("No se pudo cifrar la uva. Usa HTTPS y un navegador actualizado.");
      return;
    } finally {
      creating = false;
    }
    const hpValue = honeypot?.value.trim() ?? "";
    displayedGrapes += 1;
    renderGrapeCounter(displayedGrapes);
    void (async () => {
      try {
        const headers: Record<string, string> = { "X-Grape-Created": "1" };
        if (hpValue) headers["X-Hp"] = hpValue;
        const response = await fetch("/api/uvas", {
          method: "POST",
          headers,
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
          keepalive: true,
        });
        if (!response.ok) return;
        const data = (await response.json()) as { count?: unknown };
        if (
          typeof data.count === "number" &&
          Number.isSafeInteger(data.count) &&
          data.count >= 0
        ) {
          displayedGrapes = Math.max(displayedGrapes, data.count);
          renderGrapeCounter(displayedGrapes);
        }
      } catch {
        /* El enlace sigue funcionando aunque el contador no responda. */
      }
    })();
    el("copy").textContent = "Copiar enlace";
    const receipt = el("receipt");
    receipt.hidden = true;
    if (consent && participate.checked) {
      participate.checked = false;
      syncClearButton();
      const powTask = pendingPow;
      pendingPow = undefined;
      powController = undefined;
      const code = crypto.randomUUID();
      const field = el<HTMLInputElement>("withdraw-code");
      field.value = code;
      el<HTMLAnchorElement>("withdraw-link").href = "/privacidad.html#" + code;
      const status = el("receipt-status");
      status.textContent = "Enviando tu aportación…";
      receipt.hidden = false;
      // No bloquear la apertura del diálogo mientras se resuelve la prueba de trabajo o la red.
      void (async () => {
        try {
          let pow = powTask ? await powTask : await requestAndSolveChallenge();
          if (pow.ok && pow.expiresAt <= Date.now() + 5000) {
            pow = await requestAndSolveChallenge();
          }
          if (!pow.ok) return pow.status;
          const headers: Record<string, string> = {
            "Content-Type": "text/plain;charset=UTF-8",
            "X-Consent": "ranking-es-v1",
            "X-Withdrawal-Code": code,
            "X-Pow-Challenge": pow.challenge,
            "X-Pow-Nonce": pow.nonce,
          };
          if (hpValue) headers["X-Hp"] = hpValue;
          const response = await fetch("/api/deseos", {
            method: "POST",
            headers,
            body: w.message,
            credentials: "omit",
            referrerPolicy: "no-referrer",
            redirect: "error",
            keepalive: true,
          });
          return response.status;
        } catch {
          return 0;
        }
      })().then((codeStatus) => {
        if (field.value !== code) return;
        if (codeStatus === 204) {
          status.textContent = "Aportación registrada.";
        } else if (codeStatus === 429) {
          status.textContent =
            "Has alcanzado el límite temporal de envíos. Puedes compartir la uva igualmente.";
        } else if (codeStatus === 409) {
          status.textContent =
            "Este mensaje ya estaba registrado. Puedes compartir la uva igualmente.";
        } else {
          status.textContent =
            "No pudimos confirmar el registro. Puedes compartir la uva igualmente.";
        }
      });
    }
    setupSocial(el("sendSocial"), link.value);
    nativeShareBtn.hidden = !canUseNativeShare(navigator);
    share.showModal();
  };
  el("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(link.value);
      el("copy").textContent = "¡Enlace copiado!";
    } catch {
      link.select();
      el("copy").textContent = "Seleccionado · Copia el texto";
    }
  };
  el<HTMLInputElement>("withdraw-code").onclick = (e) =>
    (e.currentTarget as HTMLInputElement).select();
  nativeShareBtn.onclick = async () => {
    const outcome = await invokeNativeShare(link.value, navigator);
    if (outcome === "error") {
      notify("No se pudo abrir el menú de compartir. Puedes copiar el enlace.");
    }
  };
  el("preview").onclick = () => {
    share.close();
    history.pushState(null, "", link.value);
    void route({ force: true });
  };
  createAnotherBtn.onclick = () => {
    share.close();
    resetCreator({ focusMessage: true });
    notify("Formulario listo para una nueva uva.");
  };
  const cardBtn = el<HTMLButtonElement>("card");
  const cardGalleryBtn = el<HTMLButtonElement>("card-gallery");
  const cardStatus = document.getElementById("card-status");
  const cardPreviewEl = document.getElementById("card-preview");
  const cardPreviewLoader = document.getElementById("card-preview-loader");
  const cardPreviewImg = document.getElementById(
    "card-preview-img",
  ) as HTMLImageElement | null;
  let revealedWish: Wish | undefined;
  let previewTimer = 0;
  let previewReady = false;

  function showPreviewLoading() {
    previewReady = false;
    if (!cardPreview || !cardPreviewEl || !cardPreviewImg) return;
    cardPreviewEl.hidden = false;
    if (cardPreviewLoader) cardPreviewLoader.hidden = false;
    cardPreviewImg.hidden = true;
    cardPreviewImg.removeAttribute("src");
  }

  function clearPreview() {
    clearTimeout(previewTimer);
    revealedWish = undefined;
    previewReady = false;
    cardPreview?.clear();
    if (cardStatus) cardStatus.textContent = "";
    if (cardPreviewEl) cardPreviewEl.hidden = true;
    if (cardPreviewLoader) cardPreviewLoader.hidden = false;
    if (cardPreviewImg) {
      cardPreviewImg.hidden = true;
      cardPreviewImg.onload = null;
      cardPreviewImg.onerror = null;
      cardPreviewImg.removeAttribute("src");
    }
  }

  function loadImage(img: HTMLImageElement, src: string): Promise<void> {
    return new Promise((resolve, reject) => {
      img.onload = () => {
        const done = () => resolve();
        if (typeof img.decode === "function") img.decode().then(done, done);
        else done();
      };
      img.onerror = () => reject(Error("IMG_LOAD"));
      img.src = src;
    });
  }

  async function renderCardPreview(wish: Wish, navId: number) {
    if (!cardPreview || !cardPreviewEl || !cardPreviewImg) return;
    if (previewReady) return;
    showPreviewLoading();
    try {
      const blobUrl = await cardPreview.prepare(wish);
      if (navId !== navigation || !blobUrl) return;
      try {
        await loadImage(cardPreviewImg, blobUrl);
      } catch {
        // Fallback a data: URL si un proxy o navegador bloquea blob: en <img>
        if (navId !== navigation) return;
        const dataUrl = await cardPreview.prepareDataUrl(wish);
        if (navId !== navigation || !dataUrl) return;
        await loadImage(cardPreviewImg, dataUrl);
      }
      if (navId !== navigation) return;
      previewReady = true;
      if (cardPreviewLoader) cardPreviewLoader.hidden = true;
      cardPreviewImg.hidden = false;
    } catch {
      if (navId !== navigation) return;
      cardPreviewEl.hidden = true;
    }
  }

  const resetGesture = gesture(
    el("fruit"),
    open,
    (x, y) => {
      model?.drag(x, y);
      backdrop?.setGrapeDrag(x, y);
    },
    (p) => {
      model?.charge(p);
      backdrop?.setCharge(p);
    },
    () => {
      const received = app.reveal();
      if (!received) return;
      revealedWish = received;
      document.body.classList.add("revealed");
      for (const id of ["intro", "open", "hold", "fallback"])
        el(id).hidden = true;
      el("recipient").textContent = received.to
        ? "Para " + received.to
        : "Feliz 2027";
      el("wish").textContent = received.message;
      el("author").textContent = received.from ? "De " + received.from : "";
      const current = navigation;
      el("resend").replaceChildren();
      // También al reenviar una uva antigua se genera un enlace cifrado.
      void app.create(received).then((url) => {
        if (current === navigation) setupSocial(el("resend"), url);
      }).catch(() => {
        if (current === navigation) notify("No se pudo cifrar el enlace para reenviarlo.");
      });
      el("result").hidden = false;
      setTable(received.background ?? 0);
      cardGalleryBtn.focus({ preventScroll: true });
      // Muestra el spinner de carga al instante y pre-genera la tarjeta 3D tras la explosión.
      showPreviewLoading();
      clearTimeout(previewTimer);
      previewTimer = window.setTimeout(() => {
        if (current === navigation) void renderCardPreview(received, current);
      }, 240);
    },
  );
  let lastHandledUrl = "";

  function setViewVisibility(view: "landing" | "creator" | "receiving") {
    const isLanding = view === "landing";
    const isCreator = view === "creator";
    const isReceiving = view === "receiving";
    document.body.className = isLanding ? "landing" : isReceiving ? "receiving" : "";
    landingHero.hidden = !isLanding;
    landingDetails.hidden = !isLanding;
    siteFooter.hidden = !isLanding;
    el("creator").hidden = !isCreator;
    el("options").hidden = isReceiving;
    el("result").hidden = true;
    el("fallback").hidden = !threeSettled || !!model;
    for (const id of ["intro", "open", "hold"]) el(id).hidden = !isReceiving;
  }

  async function route(
    options: { force?: boolean; focusTarget?: HTMLElement } = {},
  ) {
    const currentUrl = location.pathname + location.hash;
    if (!options.force && currentUrl === lastHandledUrl) return;
    lastHandledUrl = currentUrl;

    const current = ++navigation;
    const parsed = resolveRoute(location.hash);

    // Si el usuario navega a una sección interna de la home ya abierta, solo desplazar.
    if (
      parsed.kind === "landing" &&
      parsed.anchor &&
      document.body.classList.contains("landing")
    ) {
      document.getElementById(parsed.anchor)?.scrollIntoView();
      return;
    }

    share.close();
    participate.checked = false;
    resetPow();
    resetGesture();
    clearPreview();
    model?.reset();
    backdrop?.setCharge(0);

    if (parsed.kind === "landing") {
      await app.receive("");
      if (current !== navigation) return;
      setViewVisibility("landing");
      setTable(Number(theme.value));
      update();
      document.title = homeTitle;
      if (parsed.anchor) {
        document.getElementById(parsed.anchor)?.scrollIntoView();
      } else {
        window.scrollTo(0, 0);
        options.focusTarget?.focus({ preventScroll: true });
      }
      return;
    }

    if (parsed.kind === "creator" || parsed.kind === "idea") {
      let prefilledIdea = false;
      if (parsed.kind === "idea") {
        try {
          const decoded = clean(decodeURIComponent(parsed.raw));
          if (decoded) {
            message.value = Array.from(decoded).slice(0, MESSAGE_LIMIT).join("");
            prefilledIdea = true;
          }
        } catch {
          /* Ignorar fragmento #idea= mal formado. */
        }
        history.replaceState(null, "", "/" + CREATOR_HASH);
        lastHandledUrl = location.pathname + location.hash;
      }
      await app.receive("");
      if (current !== navigation) return;
      setViewVisibility("creator");
      setTable(Number(theme.value));
      update();
      document.title = "Crea tu uva · La Uva de la Suerte 2027";
      if (prefilledIdea) notify("Frase lista en tu uva. Personalízala y compártela.");
      window.scrollTo(0, 0);
      options.focusTarget?.focus({ preventScroll: true });
      return;
    }

    const result = await app.receive(parsed.hash);
    if (current !== navigation) return;
    const received = result.mode === "closed" ? result.wish : undefined;
    const invalidLink = result.mode === "creator" && result.invalid;
    if (invalidLink) {
      history.replaceState(null, "", "/" + CREATOR_HASH);
      lastHandledUrl = location.pathname + location.hash;
      notify("El enlace está incompleto o dañado. Puedes crear otra uva.");
    }
    if (received) {
      setViewVisibility("receiving");
      setTable(received.background ?? 0);
      el("intro").textContent =
        (received.from ? received.from + " te envía" : "Te han enviado") +
        " una uva de la suerte para 2027";
      activeMaterial = received.material;
      activeText = received.message;
      model?.set(activeMaterial, activeText);
      document.title = "Te han enviado una Uva de la Suerte · 2027";
    } else {
      setViewVisibility("creator");
      setTable(Number(theme.value));
      update();
      document.title = "Crea tu uva · La Uva de la Suerte 2027";
    }
    window.scrollTo(0, 0);
  }

  function openCreator() {
    if (location.pathname !== "/" || location.hash !== CREATOR_HASH) {
      history.pushState(null, "", "/" + CREATOR_HASH);
    }
    void route({ force: true, focusTarget: creatorTitle });
  }

  function goHome() {
    if (location.pathname !== "/" || location.hash !== "") {
      history.pushState(null, "", "/");
    }
    void route({ force: true, focusTarget: landingTitle });
  }

  document
    .querySelectorAll<HTMLElement>("[data-open-creator]")
    .forEach((btn) => btn.addEventListener("click", openCreator));
  document
    .querySelectorAll<HTMLElement>("[data-go-home]")
    .forEach((btn) => btn.addEventListener("click", goHome));
  brandHome.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (document.body.classList.contains("landing") && !location.hash) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      landingTitle.focus({ preventScroll: true });
      return;
    }
    goHome();
  });
  el("new").onclick = openCreator;
  let savingCard = false;
  async function handleCardAction(
    mode: CardDeliveryMode,
    trigger: HTMLButtonElement,
  ) {
    if (savingCard) return;
    savingCard = true;
    trigger.setAttribute("aria-busy", "true");
    if (cardStatus) {
      cardStatus.textContent =
        mode === "gallery"
          ? "Preparando tu tarjeta 3D para compartir en Instagram…"
          : "Guardando tu tarjeta 3D en Descargas…";
    }
    try {
      if (mode === "gallery" && cardPreview && !cardPreview.supportsGalleryShare) {
        if (revealedWish && !previewReady) {
          await renderCardPreview(revealedWish, navigation);
        }
        cardPreviewEl?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        if (cardStatus) {
          cardStatus.textContent =
            "Pulsa «Guardar en Descargas» o mantén pulsada la imagen de abajo para guardarla en tu Galería y subirla a tu Story de Instagram.";
        }
        return;
      }
      await app.saveCard(mode);
      if (revealedWish && !previewReady) {
        void renderCardPreview(revealedWish, navigation);
      }
      if (cardStatus) {
        cardStatus.textContent =
          mode === "gallery"
            ? "Elige Instagram Stories para compartirla o «Guardar imagen» para guardarla en tu Galería."
            : "Imagen guardada en Descargas (uva-2027-story.png). Ya puedes subirla a tu historia de Instagram.";
      }
    } catch {
      const msg = "No se pudo guardar la tarjeta. Vuelve a intentarlo.";
      if (cardStatus) cardStatus.textContent = msg;
      notify(msg);
    } finally {
      savingCard = false;
      trigger.removeAttribute("aria-busy");
    }
  }
  cardBtn.onclick = () => void handleCardAction("download", cardBtn);
  cardGalleryBtn.onclick = () =>
    void handleCardAction("gallery", cardGalleryBtn);
  window.addEventListener("popstate", () => void route());
  window.addEventListener("hashchange", () => void route());
  void route({ force: true });

  function attach3D(loadedModel?: Preview, loadedBackdrop?: BackdropController) {
    threeSettled = true;
    model = loadedModel;
    backdrop = loadedBackdrop;
    if (model) {
      model.set(activeMaterial, activeText);
      el("fallback").hidden = true;
    } else {
      el("fallback").hidden = Boolean(revealedWish);
      notify("3D no disponible. Puedes seguir usando la versión sencilla.");
    }
    if (backdrop) {
      use3DBackdrop = true;
      document.body.dataset.backdrop3d = "true";
      motionBtn.hidden = false;
      motionBtn.onclick = () => {
        if (!backdrop) return;
        const nextPaused = !backdrop.isPaused();
        backdrop.setPaused(nextPaused);
        motionBtn
          .querySelector("use")!
          .setAttribute("href", nextPaused ? "#play" : "#pause");
        const label = nextPaused ? "Reanudar animación 3D" : "Pausar animación 3D";
        motionBtn.setAttribute("aria-label", label);
        motionBtn.title = label;
      };
      setTable(currentTheme);
    } else {
      activate2DFallback();
    }
  }

  return { attach3D, activate2DFallback };
}
