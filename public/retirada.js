const field = document.querySelector("#code");
const output = document.querySelector("#status");
const format = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const fragment = location.hash.slice(1);
if (format.test(fragment)) {
  field.value = fragment;
  history.replaceState(null, "", location.pathname);
  field.focus();
}

document.querySelector("#withdraw").onsubmit = async (event) => {
  event.preventDefault();
  const code = field.value.trim();
  if (!format.test(code)) {
    output.textContent = "Revisa el código de retirada.";
    return;
  }
  output.textContent = "Procesando…";
  try {
    const response = await fetch("/api/deseos", {
      method: "DELETE",
      headers: { "X-Withdrawal-Code": code },
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
    });
    if (response.status === 429) {
      output.textContent = "Demasiados intentos. Espera unos minutos antes de volver a intentarlo.";
      return;
    }
    if (response.status !== 204) throw Error();
    field.value = "";
    output.textContent = "Si existía una aportación con ese código, se ha eliminado.";
  } catch {
    output.textContent = "No se pudo confirmar la retirada. Reinténtalo o escribe a privacy@victorcastro.es.";
  }
};
