import {
  SHARE_TEXT,
  canShareCardWithLinkProbe,
  invokeCardWithLinkShare,
  isMobileShareContext,
} from "./creatorForm.ts";

export interface SocialCardAttachment {
  getFile?(): File | undefined;
  prepareFile?(): Promise<File>;
}

async function copyImageToClipboard(file: File): Promise<boolean> {
  if (
    typeof ClipboardItem === "undefined" ||
    typeof navigator === "undefined" ||
    typeof navigator.clipboard?.write !== "function"
  ) {
    return false;
  }
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ [file.type || "image/png"]: file }),
    ]);
    return true;
  } catch {
    return false;
  }
}

function makeDirectLink(href: string, label: string): HTMLAnchorElement {
  const link = document.createElement("a");
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = label;
  return link;
}

export function setupSocial(
  container: HTMLElement,
  url: string,
  card?: SocialCardAttachment,
) {
  const template = document.querySelector<HTMLTemplateElement>("#networks")!;
  container.replaceChildren(template.content.cloneNode(true));
  const encoded = encodeURIComponent(url);
  const destinations = [
    {
      label: "WhatsApp",
      href: "https://wa.me/?text=" + encodeURIComponent(SHARE_TEXT + " " + url),
      supportsCardWithLink: true,
    },
    {
      label: "Facebook",
      href: "https://www.facebook.com/sharer/sharer.php?u=" + encoded,
      supportsCardWithLink: false,
    },
    {
      label: "X",
      href:
        "https://twitter.com/intent/tweet?text=" +
        encodeURIComponent(SHARE_TEXT) +
        "&url=" +
        encoded,
      supportsCardWithLink: true,
    },
  ];

  const status = container.querySelector("p")!;
  const hasCardSource = Boolean(card?.getFile || card?.prepareFile);
  const canUseMobileImageShare =
    hasCardSource &&
    isMobileShareContext(
      navigator,
      typeof window !== "undefined" ? window.matchMedia?.bind(window) : undefined,
    ) &&
    canShareCardWithLinkProbe(url, navigator);

  async function resolveCardFile(): Promise<File | undefined> {
    const cached = card?.getFile?.();
    if (cached) return cached;
    if (!card?.prepareFile) return undefined;
    try {
      return await card.prepareFile();
    } catch {
      return undefined;
    }
  }

  function openFallback(href: string, label: string) {
    window.open(href, "_blank", "noopener,noreferrer");
    status.hidden = false;
    status.replaceChildren(
      `Abriendo ${label} con tu enlace. `,
      makeDirectLink(href, `Abrir ${label}`),
    );
  }

  container.querySelectorAll("a").forEach((a, i) => {
    const dest = destinations[i];
    if (!dest) return;
    a.href = dest.href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";

    if (!dest.supportsCardWithLink || !hasCardSource) return;

    a.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
        return;
      }

      if (canUseMobileImageShare) {
        e.preventDefault();
        const cached = card?.getFile?.();
        if (cached) {
          void invokeCardWithLinkShare(url, cached, navigator).then(
            (outcome) => {
              status.hidden = false;
              if (outcome === "shared") {
                status.textContent = `Tarjeta 3D y enlace listos para enviar en ${dest.label}.`;
              } else if (outcome === "cancelled") {
                status.replaceChildren(
                  `¿Prefieres enviar solo el enlace en ${dest.label}? `,
                  makeDirectLink(dest.href, `Abrir ${dest.label}`),
                );
              } else {
                openFallback(dest.href, dest.label);
              }
            },
          );
          return;
        }

        status.hidden = false;
        status.textContent = `Preparando tarjeta 3D y enlace para ${dest.label}…`;
        void (async () => {
          const file = await resolveCardFile();
          const outcome = await invokeCardWithLinkShare(url, file, navigator);
          if (outcome === "shared") {
            status.textContent = `Tarjeta 3D y enlace listos para enviar en ${dest.label}.`;
          } else if (outcome === "cancelled") {
            status.replaceChildren(
              `¿Prefieres enviar solo el enlace en ${dest.label}? `,
              makeDirectLink(dest.href, `Abrir ${dest.label}`),
            );
          } else {
            openFallback(dest.href, dest.label);
          }
        })();
        return;
      }

      // En escritorio, WhatsApp Web y X prerrellenan el enlace en el mensaje;
      // además copiamos la tarjeta 3D al portapapeles para pegarla al instante (Ctrl+V / ⌘V).
      void (async () => {
        const file = await resolveCardFile();
        if (!file) return;
        const copied = await copyImageToClipboard(file);
        if (!copied) return;
        status.hidden = false;
        status.textContent = `${dest.label} abierto con tu enlace. Tarjeta 3D copiada al portapapeles: pégala (Ctrl+V / ⌘V) para enviarla junto al enlace.`;
      })();
    });
  });

  const instagram = container.querySelector("button")!;
  instagram.onclick = () => {
    status.hidden = false;

    const runClipboardFallback = async () => {
      try {
        await navigator.clipboard.writeText(url);
        status.replaceChildren(
          "Enlace copiado. Sube tu tarjeta 3D descargada a tu historia de Instagram o pega el enlace en un sticker. ",
          makeDirectLink("https://www.instagram.com/", "Abrir Instagram"),
        );
      } catch {
        const field = document.createElement("input");
        field.readOnly = true;
        field.value = url;
        status.replaceChildren(
          "Copia este enlace y pégalo en Instagram.",
          field,
        );
        field.select();
      }
    };

    if (canUseMobileImageShare) {
      const cached = card?.getFile?.();
      if (cached) {
        void invokeCardWithLinkShare(url, cached, navigator).then((outcome) => {
          if (outcome === "shared") {
            void navigator.clipboard?.writeText(url).catch(() => {});
            status.textContent =
              "Elige Instagram para enviar tu tarjeta 3D. También hemos copiado el enlace por si quieres añadirlo como sticker.";
          } else if (outcome === "cancelled") {
            status.textContent =
              "Puedes volver a pulsar Instagram o usar «Compartir en Instagram» en tu tarjeta 3D.";
          } else {
            void runClipboardFallback();
          }
        });
        return;
      }

      status.textContent = "Preparando tarjeta 3D y enlace para Instagram…";
      void (async () => {
        const file = await resolveCardFile();
        const outcome = await invokeCardWithLinkShare(url, file, navigator);
        if (outcome === "shared") {
          void navigator.clipboard?.writeText(url).catch(() => {});
          status.textContent =
            "Elige Instagram para enviar tu tarjeta 3D. También hemos copiado el enlace por si quieres añadirlo como sticker.";
        } else if (outcome === "cancelled") {
          status.textContent =
            "Puedes volver a pulsar Instagram o usar «Compartir en Instagram» en tu tarjeta 3D.";
        } else {
          await runClipboardFallback();
        }
      })();
      return;
    }

    void runClipboardFallback();
  };
}
