/*
 * The standard PDF fonts only draw WinAnsi: anything else makes pdf-lib throw.
 */

/** Common symbols with a plain equivalent. */
const swaps: Record<string, string> = {
  '→': '->', '←': '<-', '⇒': '=>', '↔': '<->', '≥': '>=', '≤': '<=', '≠': '!=', '≈': '~', '−': '-', '‐': '-', '‑': '-', '‒': '-', '―': '—',
  '✓': '-', '✔': '-', '✅': '-', '☑': '-', '▪': '•', '◦': '•', '●': '•', '■': '•', '▶': '•', '➡': '->', '★': '*', '☆': '*', '×': '×', '′': "'", '″': '"'
};

/** Swaps or drops what `supported` lacks, keeping line breaks. */
export function printablePdfText(value: string, supported: ReadonlySet<number>) {
  const draws = (text: string) => [...text].every((char) => supported.has(char.codePointAt(0)!));
  return value.normalize('NFC')
    .split(/\r\n?|\n|\u2028|\u2029/)
    .map((line) => [...line].map((char) => {
      if (/\s/.test(char)) return ' ';
      if (draws(char)) return char;
      if (swaps[char]) return swaps[char];
      // "ǎ" becomes "a"; an emoji or another alphabet has nothing left and goes.
      const plain = char.normalize('NFKD').replace(/\p{M}/gu, '');
      return draws(plain) ? plain : '';
    }).join('').replace(/ {2,}/g, ' ').trim())
    .join('\n');
}
