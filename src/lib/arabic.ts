import { ARABIC_FORMS, JOINING_TYPES, type JoiningType } from './arabic-data';

/**
 * Arabic text preparation for PDFKit.
 *
 * PDFKit draws the code points it is given: it has no OpenType shaping and no
 * bidirectional reordering. Arabic needs both before it can be drawn:
 *
 *  - joining: a letter takes its isolated, initial, medial or final shape
 *    depending on its neighbours, so each letter is replaced with the matching
 *    Arabic Presentation Form;
 *  - ordering: the visual order of an Arabic paragraph runs right to left,
 *    which `./bidi.ts` handles.
 *
 * This module does the joining half. It follows the Unicode Arabic shaping
 * model (joining types from ArabicShaping.txt, presentation forms from
 * UnicodeData.txt, both compiled into `./arabic-data.ts`).
 */

const ZWJ = 0x200d;
const ZWNJ = 0x200c;
const LAM = 0x0644;

/** Lam + alef collapse into a single glyph: [isolated, final]. */
const LAM_ALEF_LIGATURES: Readonly<Record<number, readonly [number, number]>> = {
  0x0622: [0xfef5, 0xfef6], // lam + alef with madda above
  0x0623: [0xfef7, 0xfef8], // lam + alef with hamza above
  0x0625: [0xfef9, 0xfefa], // lam + alef with hamza below
  0x0627: [0xfefb, 0xfefc], // lam + alef
};

/** True for code points in the Arabic blocks the bundled font covers. */
export function isArabicCodePoint(codePoint: number): boolean {
  return (
    (codePoint >= 0x0600 && codePoint <= 0x06ff) ||
    (codePoint >= 0x0750 && codePoint <= 0x077f) ||
    (codePoint >= 0x0870 && codePoint <= 0x08ff) ||
    (codePoint >= 0xfb50 && codePoint <= 0xfdff) ||
    (codePoint >= 0xfe70 && codePoint <= 0xfeff)
  );
}

/** True when the string holds at least one Arabic character. */
export function containsArabic(text: string): boolean {
  for (const char of text) {
    if (isArabicCodePoint(char.codePointAt(0) ?? 0)) return true;
  }
  return false;
}

function joiningTypeOf(codePoint: number): JoiningType {
  return JOINING_TYPES[codePoint] ?? 'U';
}

function fromCodePoints(codePoints: number[]): string {
  let out = '';
  // Chunked so a very long note cannot overflow the call stack.
  for (let index = 0; index < codePoints.length; index += 2048) {
    out += String.fromCodePoint(...codePoints.slice(index, index + 2048));
  }
  return out;
}

/**
 * Rewrites Arabic letters into their contextual presentation forms, in the
 * same logical order. Latin text, digits and punctuation pass through
 * untouched, so mixed strings keep working.
 *
 * `بب` -> initial beh + final beh, `لا` -> the lam-alef ligature.
 */
export function shapeArabic(text: string): string {
  if (!containsArabic(text)) return text;

  const codePoints = Array.from(text, (char) => char.codePointAt(0) ?? 0);
  const types = codePoints.map(joiningTypeOf);

  const previousLetter = (from: number): number => {
    for (let index = from - 1; index >= 0; index -= 1) {
      if (types[index] !== 'T') return index;
    }
    return -1;
  };

  const nextLetter = (from: number): number => {
    for (let index = from + 1; index < codePoints.length; index += 1) {
      if (types[index] !== 'T') return index;
    }
    return -1;
  };

  const output: number[] = [];

  for (let index = 0; index < codePoints.length; index += 1) {
    const codePoint = codePoints[index]!;

    // Joining controls have done their job by the time we pick a form, and the
    // font has no glyph for them.
    if (codePoint === ZWJ || codePoint === ZWNJ) continue;

    const forms = ARABIC_FORMS[codePoint];
    if (!forms) {
      output.push(codePoint);
      continue;
    }

    const type = types[index]!;
    const previous = previousLetter(index);
    const next = nextLetter(index);

    // A letter connects to the letter before it when that letter joins forward
    // (dual-joining or join-causing), and to the letter after it when that
    // letter joins backward (dual- or right-joining).
    const joinsPrevious = previous !== -1 && (types[previous] === 'D' || types[previous] === 'C');
    const joinsNext = next !== -1 && (types[next] === 'D' || types[next] === 'R' || types[next] === 'C');

    if (codePoint === LAM && next !== -1) {
      const ligature = LAM_ALEF_LIGATURES[codePoints[next]!];
      if (ligature) {
        output.push(joinsPrevious ? ligature[1] : ligature[0]);
        // Vowel marks sitting between lam and alef belong after the ligature.
        for (let mark = index + 1; mark < next; mark += 1) output.push(codePoints[mark]!);
        index = next;
        continue;
      }
    }

    const [isolated, initial, medial, final] = forms;
    let form: number | null;
    if (type === 'D') {
      form = joinsPrevious && joinsNext ? medial : joinsPrevious ? final : joinsNext ? initial : isolated;
    } else if (type === 'R') {
      form = joinsPrevious ? final : isolated;
    } else {
      form = isolated;
    }

    output.push(form ?? isolated);
  }

  return fromCodePoints(output);
}
