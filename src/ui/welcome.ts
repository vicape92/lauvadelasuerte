export const WELCOME_STORAGE_KEY = "lauvadelasuerte:welcome:v1";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function createWelcomeTracker(storage?: StorageLike | null) {
  let memorySeen = false;

  function hasSeen(): boolean {
    if (memorySeen) return true;
    try {
      return storage?.getItem(WELCOME_STORAGE_KEY) === "1";
    } catch {
      return memorySeen;
    }
  }

  function markSeen(): void {
    memorySeen = true;
    try {
      storage?.setItem(WELCOME_STORAGE_KEY, "1");
    } catch {
      /* Almacenamiento restringido (modo privado o políticas del navegador). */
    }
  }

  function shouldShow(hasReceivedWish: boolean): boolean {
    return !hasReceivedWish && !hasSeen();
  }

  return { hasSeen, markSeen, shouldShow };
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
