const text = "Te envío una uva de la suerte 🍇 Abre tu mensaje para 2027";
export function setupSocial(container: HTMLElement, url: string) {
  const template = document.querySelector<HTMLTemplateElement>("#networks")!;
  container.replaceChildren(template.content.cloneNode(true));
  const encoded = encodeURIComponent(url);
  const destinations = [
    "https://wa.me/?text=" + encodeURIComponent(text + " " + url),
    "https://www.facebook.com/sharer/sharer.php?u=" + encoded,
    "https://twitter.com/intent/tweet?text=" +
      encodeURIComponent(text) +
      "&url=" +
      encoded,
  ];
  container.querySelectorAll("a").forEach((a, i) => {
    a.href = destinations[i];
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  });
  const instagram = container.querySelector("button")!;
  const status = container.querySelector("p")!;
  instagram.onclick = async () => {
    status.hidden = false;
    try {
      await navigator.clipboard.writeText(url);
      const link = document.createElement("a");
      link.href = "https://www.instagram.com/";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Abrir Instagram";
      status.replaceChildren(
        "Enlace copiado. Sube tu tarjeta 3D descargada a tu historia de Instagram o pega el enlace en un sticker. ",
        link,
      );
    } catch {
      const field = document.createElement("input");
      field.readOnly = true;
      field.value = url;
      status.replaceChildren("Copia este enlace y pégalo en Instagram.", field);
      field.select();
    }
  };
}
