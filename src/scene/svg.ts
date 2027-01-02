/**
 * Utilidades DOM. Todo se crea con createElementNS y CSSOM: la CSP del servidor
 * prohíbe innerHTML (Trusted Types) y los atributos style.
 */
export const SVG_NS = "http://www.w3.org/2000/svg";
export const TAU = Math.PI * 2;

export type Attrs = Record<string, string | number>;

export function svg(
  tag: string,
  attrs: Attrs = {},
  ...children: SVGElement[]
): SVGElement {
  const node = document.createElementNS(SVG_NS, tag) as SVGElement;
  for (const key in attrs) node.setAttribute(key, String(attrs[key]));
  node.append(...children);
  return node;
}

export function vars<E extends HTMLElement | SVGElement>(el: E, values: Attrs): E {
  for (const key in values) el.style.setProperty("--" + key, String(values[key]));
  return el;
}

export function box(cls: string, values: Attrs = {}, ...children: Element[]) {
  const el = document.createElement("div");
  el.className = cls;
  el.append(...children);
  return vars(el, values);
}

/** PRNG determinista: misma composición en cada visita y en la tarjeta. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Reinicia una animación de un solo uso y la retira al terminar. */
const running = new WeakMap<Element, Map<string, number>>();
export function replay(el: Element, cls: string, ms: number) {
  const timers = running.get(el) ?? new Map<string, number>();
  running.set(el, timers);
  clearTimeout(timers.get(cls));
  el.classList.remove(cls);
  void el.getBoundingClientRect();
  el.classList.add(cls);
  timers.set(cls, window.setTimeout(() => el.classList.remove(cls), ms));
}

export const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
