export type AppRoute =
  | { kind: "landing"; anchor?: string }
  | { kind: "creator" }
  | { kind: "idea"; raw: string }
  | { kind: "wish"; hash: string };

const LANDING_ANCHORS = new Set([
  "como-funciona",
  "pulso-colectivo",
  "origen",
  "experimento",
  "autor",
]);

export const CREATOR_HASH = "#crear";

/**
 * Resuelve la vista inicial a partir del fragmento de URL.
 * Entrar en la raíz sin hash lleva siempre a la landing page (home),
 * mientras que #crear, #idea=... y #u=... abren el creador o una uva recibida.
 */
export function resolveRoute(hash: string): AppRoute {
  if (!hash || hash === "#") {
    return { kind: "landing" };
  }
  if (hash === CREATOR_HASH) {
    return { kind: "creator" };
  }
  if (hash.startsWith("#idea=")) {
    return { kind: "idea", raw: hash.slice(6) };
  }
  if (hash.startsWith("#u=")) {
    return { kind: "wish", hash };
  }
  const anchor = hash.slice(1);
  if (LANDING_ANCHORS.has(anchor)) {
    return { kind: "landing", anchor };
  }
  return { kind: "wish", hash };
}

export function enableLightDismissFallback(
  root: ParentNode = document,
): void {
  if (
    typeof HTMLDialogElement === "undefined" ||
    "closedBy" in HTMLDialogElement.prototype
  ) {
    return;
  }

  const outside = (e: PointerEvent, dialog: HTMLDialogElement) => {
    const r = dialog.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  };

  for (const dialog of root.querySelectorAll<HTMLDialogElement>(
    'dialog[closedby="any"]',
  )) {
    let pressedOutside = false;
    dialog.addEventListener("pointerdown", (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener("pointerup", (e) => {
      if (pressedOutside && outside(e, dialog)) dialog.close();
      pressedOutside = false;
    });
  }
}
