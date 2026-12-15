import bidiFactory from 'bidi-js';
import { containsArabic, isArabicCodePoint, shapeArabic } from './arabic';

/**
 * Puts prepared Arabic text into visual order and splits it into runs.
 *
 * After `shapeArabic` every Arabic letter is a presentation form, but the
 * characters are still in logical (reading) order. A PDF has no idea about
 * direction: it draws left to right, so the string handed to it has to be in
 * the order the eye reads it, with numbers and Latin words kept left to right
 * inside the line. That is the Unicode Bidirectional Algorithm, implemented by
 * `bidi-js`.
 *
 * The result is a list of runs in drawing order (left to right). Each run
 * carries its text in *logical* order plus the two facts the PDF layer needs:
 * which font has its glyphs (`arabic`), and whether the run reads right to left
 * (`rtl`), which decides whether the drawing layer has to reverse it first.
 */

const bidi = bidiFactory();

export interface VisualRun {
  /** Run text in logical order. */
  text: string;
  /** True when this run must be drawn with the Arabic font. */
  arabic: boolean;
  /** True when the run reads right to left (visual order is the reverse). */
  rtl: boolean;
}

export interface VisualText {
  runs: VisualRun[];
  /** True when the paragraph reads right to left. */
  rtl: boolean;
}

const SPACE = 0x20;
const TAB = 0x09;
const NO_BREAK_SPACE = 0x00a0;

function isSpace(codePoint: number): boolean {
  return codePoint === SPACE || codePoint === TAB || codePoint === NO_BREAK_SPACE;
}

interface Unit {
  char: string;
  /** Position in the logical (shaped) string. */
  index: number;
  /** True when the character's embedding level is odd. */
  rtl: boolean;
  arabic: boolean;
}

/**
 * Converts a logical string into runs in drawing order.
 *
 * Latin-only text comes back as a single left-to-right run, which lets callers
 * keep PDFKit's own layout path untouched.
 */
export function toVisualText(logical: string): VisualText {
  if (!containsArabic(logical)) {
    return { runs: [{ text: logical, arabic: false, rtl: false }], rtl: false };
  }

  const shaped = shapeArabic(logical);
  const embedding = bidi.getEmbeddingLevels(shaped, 'auto');
  const order = bidi.getReorderedIndices(shaped, embedding, 0, shaped.length);
  const paragraphRtl = (embedding.paragraphs[0]?.level ?? 0) % 2 === 1;

  // Walk the string in visual order (left to right).
  const units: Unit[] = [];
  for (const index of order) {
    const char = shaped.charAt(index);
    const level = embedding.levels[index] ?? 0;
    const codePoint = shaped.codePointAt(index) ?? 0;
    const rtl = level % 2 === 1;
    // Brackets and other mirrored pairs flip inside right-to-left text.
    const mirrored = rtl ? bidi.getMirroredCharacter(char) : null;
    units.push({
      char: mirrored ?? char,
      index,
      rtl,
      arabic: isArabicCodePoint(codePoint),
    });
  }

  // Spaces belong to the run they sit in, so an Arabic phrase separated by
  // spaces stays one run and keeps the Arabic font's spacing.
  const arabicAt = units.map((unit) => unit.arabic);
  for (let position = 0; position < units.length; position += 1) {
    if (!isSpace(units[position]!.char.codePointAt(0) ?? 0)) continue;
    let neighbour = -1;
    for (let back = position - 1; back >= 0; back -= 1) {
      if (!isSpace(units[back]!.char.codePointAt(0) ?? 0)) {
        neighbour = back;
        break;
      }
    }
    if (neighbour === -1) {
      for (let ahead = position + 1; ahead < units.length; ahead += 1) {
        if (!isSpace(units[ahead]!.char.codePointAt(0) ?? 0)) {
          neighbour = ahead;
          break;
        }
      }
    }
    if (neighbour !== -1) units[position]!.arabic = arabicAt[neighbour]!;
  }

  // Group neighbouring characters of the same kind and direction into runs.
  // Direction is part of the key: a run is reversed as a whole by the drawing
  // layer, so a left-to-right island inside right-to-left text (numbers, Latin
  // words) has to stay a separate run or its order would be flipped too.
  const groups: Unit[][] = [];
  for (const unit of units) {
    const last = groups[groups.length - 1];
    const previous = last?.[last.length - 1];
    if (last && previous && previous.arabic === unit.arabic && previous.rtl === unit.rtl) last.push(unit);
    else groups.push([unit]);
  }

  const runs = groups.map((group) => {
    const rtl = group[0]!.rtl;
    // Hand the text back in logical order: that is what PDFKit's own layout
    // expects, and it keeps the run readable for anyone debugging.
    const ordered = rtl ? [...group].sort((a, b) => a.index - b.index) : group;
    return {
      text: dropUnpairedSurrogates(ordered.map((unit) => unit.char).join('')),
      arabic: group[0]!.arabic,
      rtl,
    };
  });

  return { runs, rtl: paragraphRtl };
}

/**
 * Reordering works on UTF-16 units, so a surrogate pair could in principle be
 * split across runs. Dropping a stray half is better than drawing a replacement
 * box; Arabic itself is entirely inside the basic plane.
 */
function dropUnpairedSurrogates(text: string): string {
  if (!/[\uD800-\uDFFF]/.test(text)) return text;

  let out = '';
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += text[index]! + text[index + 1]!;
        index += 1;
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) continue;
    out += text[index]!;
  }
  return out;
}

/** The characters of a run in the order they appear on the page. */
export function visualText(run: VisualRun): string {
  return run.rtl ? [...run.text].reverse().join('') : run.text;
}
