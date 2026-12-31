export const MESSAGE_LIMIT = 400;
export type Wish = Readonly<{
  material: number;
  background?: number;
  from: string;
  to: string;
  message: string;
}>;
export function clean(s: string) {
  return s
    .normalize("NFC")
    .replace(
      /[\u0000-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu,
      " ",
    )
    .replace(/\s+/gu, " ")
    .trim();
}
export function validateWish(input: Wish): Wish {
  const { material, background } = input;
  if (
    !Number.isInteger(material) ||
    material < 0 ||
    material > 5 ||
    (background !== undefined &&
      (!Number.isInteger(background) || background < 0 || background > 7))
  )
    throw Error("Formato");
  const [from, to, message] = [input.from, input.to, input.message].map(
    (s, i) => {
      if (
        typeof s !== "string" ||
        (i === 2 ? Array.from(s).length > MESSAGE_LIMIT : s.length > 30) ||
        /[\ud800-\udfff]/u.test(s)
      )
        throw Error("Texto");
      return clean(s);
    },
  );
  if (!message.replace(/[\u200c\u200d\ufe0f]/gu, "")) throw Error("Vacío");
  return Object.freeze({
    material,
    from,
    to,
    message,
    ...(background === undefined ? {} : { background }),
  });
}
