import Sanscript from "@indic-transliteration/sanscript";

/**
 * Turns any name (Tamil script OR English letters) into a simple
 * "sound skeleton", so different spellings become the same text.
 *   முருகன்  -> murukan
 *   Murugan  -> murukan
 *   muruhan  -> murukan
 */
function skeleton(roman: string): string {
  return roman
    .toLowerCase()
    .replace(/zh/g, "l")
    .replace(/(th|dh)/g, "t")
    .replace(/bh/g, "p")
    .replace(/(kh|gh)/g, "k")
    .replace(/sh/g, "s")
    .replace(/ch/g, "c")
    .replace(/(aa)/g, "a")
    .replace(/(ee|ii)/g, "i")
    .replace(/(oo|uu)/g, "u")
    .replace(/g/g, "k")
    .replace(/d/g, "t")
    .replace(/b/g, "p")
    .replace(/j/g, "c")
    .replace(/w/g, "v")
    .replace(/h/g, "")
    .replace(/[^a-z]/g, "") // remove spaces, ~, ^, digits, symbols
    .replace(/(.)\1+/g, "$1"); // double letters -> single
}

const TAMIL = /[\u0B80-\u0BFF]/;

/** Skeleton of a stored name. Tamil script is converted to roman letters first. */
export function nameKey(name: string): string {
  const roman = TAMIL.test(name) ? Sanscript.t(name, "tamil", "itrans") : name;
  return skeleton(roman);
}

/** Skeleton of what the user typed (English letters). */
export function queryKey(text: string): string {
  return skeleton(text);
}

/**
 * True if the typed text matches the name.
 * Works when the name is stored in Tamil or English, and when the user
 * types English (mur / murugan / murukan) or Tamil (முர).
 */
export function matchesName(name: string, typed: string): boolean {
  const text = typed.trim();
  if (!text) return true;
  // Tamil typed directly -> simple contains
  if (TAMIL.test(text)) return name.includes(text);
  const q = queryKey(text);
  return q.length > 0 && nameKey(name).includes(q);
}
