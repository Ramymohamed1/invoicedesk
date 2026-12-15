import fs from 'node:fs';
import path from 'node:path';
import { containsArabic } from '../../lib/arabic';
import { toVisualText, visualText, type VisualRun } from '../../lib/bidi';

/**
 * Text drawing for the invoice PDF.
 *
 * Latin text goes through PDFKit's own layout, exactly as before. Text with
 * Arabic in it cannot: PDFKit would draw the raw code points left to right in
 * WinAnsi order. For those strings this module shapes the letters, reorders
 * them visually (see `../../lib/bidi`), wraps them against the column width,
 * and draws each run with the font that has its glyphs: the bundled Noto Naskh
 * Arabic subset for Arabic, Helvetica for Latin words and numbers.
 */

export type FontWeight = 'regular' | 'bold';
export type TextAlign = 'left' | 'right' | 'center';

export interface TextBox {
  x: number;
  y: number;
  width: number;
  size: number;
  weight?: FontWeight;
  color?: string;
  align?: TextAlign;
  lineGap?: number;
  characterSpacing?: number;
  /** Keep the text on one line, as PDFKit's `lineBreak: false` does. */
  singleLine?: boolean;
}

const LATIN_FONT: Record<FontWeight, string> = {
  regular: 'Helvetica',
  bold: 'Helvetica-Bold',
};

const ARABIC_FONT: Record<FontWeight, string> = {
  regular: 'InvoiceArabic',
  bold: 'InvoiceArabic-Bold',
};

const FONT_FILES: Record<FontWeight, string> = {
  regular: 'NotoNaskhArabic-Regular.ttf',
  bold: 'NotoNaskhArabic-Bold.ttf',
};

let fontDirectory: string | null = null;

/**
 * The fonts live in `assets/fonts` at the repository root, so they are found
 * both from `src` (tests, tsx) and from `dist` (production build).
 */
function resolveFontDirectory(): string {
  if (fontDirectory) return fontDirectory;

  const candidates: string[] = [];
  if (typeof __dirname === 'string') candidates.push(path.resolve(__dirname, '../../../assets/fonts'));
  candidates.push(path.resolve(process.cwd(), 'assets/fonts'));

  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, FONT_FILES.regular))) {
      fontDirectory = candidate;
      return candidate;
    }
  }

  throw new Error(`Arabic font not found. Looked in: ${candidates.join(', ')}`);
}

let fontBuffers: Record<FontWeight, Buffer> | null = null;

function fontBuffer(weight: FontWeight): Buffer {
  if (!fontBuffers) {
    const directory = resolveFontDirectory();
    fontBuffers = {
      regular: fs.readFileSync(path.join(directory, FONT_FILES.regular)),
      bold: fs.readFileSync(path.join(directory, FONT_FILES.bold)),
    };
  }
  return fontBuffers[weight];
}

/** Makes the Arabic fonts available on the document. */
export function registerInvoiceFonts(doc: PDFKit.PDFDocument): void {
  doc.registerFont(ARABIC_FONT.regular, fontBuffer('regular'));
  doc.registerFont(ARABIC_FONT.bold, fontBuffer('bold'));
}

function fontFor(run: VisualRun, weight: FontWeight): string {
  return run.arabic ? ARABIC_FONT[weight] : LATIN_FONT[weight];
}

/**
 * PDFKit lays text out through fontkit, word by word: it splits the string on
 * spaces, lays out each piece, and fontkit reverses the glyphs of a piece whose
 * script is right to left.
 *
 * That reversal is exactly right for an Arabic word (it turns logical order
 * into visual order) and wrong for Arabic text that is already left to right on
 * the page, such as a run of Arabic-Indic digits inside a right-to-left
 * paragraph. Passing those through reversed cancels it out.
 *
 * The pieces are drawn one at a time at measured positions, so the renderer
 * decides the order the words appear in rather than fontkit's per-word
 * reversal, which would otherwise shuffle the spaces between them.
 */
interface RunPiece {
  text: string;
  /** True for the spaces between words. */
  space: boolean;
}

function runPieces(run: VisualRun): RunPiece[] {
  const pieces: RunPiece[] = run.text
    .split(/(\s+)/)
    .filter((piece) => piece.length > 0)
    .map((piece) => ({ text: piece, space: /^\s+$/.test(piece) }));

  // A right-to-left run is stored in logical order; it is drawn reversed.
  if (run.rtl) pieces.reverse();

  return pieces.map((piece) => {
    if (piece.space) return piece;
    const reversed = [...piece.text].reverse().join('');
    // fontkit reverses a piece exactly when it is Arabic script, so a piece is
    // handed over reversed when that would double up or is missing.
    const handedReversed = run.arabic !== run.rtl;
    return { text: handedReversed ? reversed : piece.text, space: false };
  });
}

function pieceWidth(doc: PDFKit.PDFDocument, piece: RunPiece, run: VisualRun, box: TextBox): number {
  if (!piece.text) return 0;
  return doc.font(fontFor(run, weightOf(box))).fontSize(box.size).widthOfString(piece.text);
}

function weightOf(box: TextBox): FontWeight {
  return box.weight ?? 'regular';
}

function lineHeightFor(doc: PDFKit.PDFDocument, box: TextBox): number {
  // The Arabic face has taller ascenders and descenders than Helvetica, so its
  // metrics set the line height for any line that contains Arabic.
  const height = doc.font(ARABIC_FONT[weightOf(box)]).fontSize(box.size).currentLineHeight();
  return height + (box.lineGap ?? 0);
}

function measureRun(doc: PDFKit.PDFDocument, run: VisualRun, box: TextBox): number {
  return runPieces(run).reduce((total, piece) => total + pieceWidth(doc, piece, run, box), 0);
}

function measureLine(doc: PDFKit.PDFDocument, logical: string, box: TextBox): number {
  return toVisualText(logical).runs.reduce((total, run) => total + measureRun(doc, run, box), 0);
}

function breakLongWord(doc: PDFKit.PDFDocument, word: string, box: TextBox): string[] {
  const pieces: string[] = [];
  let current = '';

  for (const char of word) {
    const candidate = current + char;
    if (current && measureLine(doc, candidate, box) > box.width) {
      pieces.push(current);
      current = char;
    } else {
      current = candidate;
    }
  }

  if (current) pieces.push(current);
  return pieces;
}

/**
 * Greedy word wrap measured on the rendered (visual) form of each line, which
 * is what actually has to fit the column.
 */
export function wrapLines(doc: PDFKit.PDFDocument, text: string, box: TextBox): string[] {
  const lines: string[] = [];

  for (const paragraph of text.split(/\r?\n/)) {
    const words = paragraph.split(/[ \t\u00a0]+/).filter((word) => word.length > 0);
    if (words.length === 0) {
      lines.push('');
      continue;
    }

    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measureLine(doc, candidate, box) <= box.width) {
        current = candidate;
        continue;
      }
      if (current) {
        lines.push(current);
        current = '';
      }
      if (measureLine(doc, word, box) <= box.width) {
        current = word;
        continue;
      }
      // A single word wider than the column: split it so it cannot overflow.
      const pieces = breakLongWord(doc, word, box);
      lines.push(...pieces.slice(0, -1));
      current = pieces[pieces.length - 1] ?? '';
    }

    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : [''];
}

/** Height the text will take once drawn, for row sizing. */
export function measureTextHeight(doc: PDFKit.PDFDocument, text: string, box: TextBox): number {
  if (!containsArabic(text)) {
    return doc
      .font(LATIN_FONT[weightOf(box)])
      .fontSize(box.size)
      .heightOfString(text, { width: box.width, lineGap: box.lineGap ?? 0 });
  }

  const lines = wrapLines(doc, text, box);
  const height = lineHeightFor(doc, box);
  return lines.length * height;
}

/**
 * Draws a string inside a box and returns the y coordinate just below it.
 *
 * Latin-only text keeps PDFKit's default layout so existing invoices are
 * unchanged. Arabic text is shaped, reordered and wrapped here, and aligned
 * right (or left, for a left-to-right paragraph) inside the same box.
 */
export function drawText(doc: PDFKit.PDFDocument, text: string, box: TextBox): number {
  const weight = weightOf(box);

  if (!containsArabic(text)) {
    doc.font(LATIN_FONT[weight]).fontSize(box.size);
    if (box.color) doc.fillColor(box.color);
    doc.text(text, box.x, box.y, {
      width: box.width,
      align: box.align ?? 'left',
      lineGap: box.lineGap ?? 0,
      characterSpacing: box.characterSpacing ?? 0,
      lineBreak: box.singleLine ? false : true,
    });
    return doc.y;
  }

  const lines = wrapLines(doc, text, box);
  const height = lineHeightFor(doc, box);
  let y = box.y;

  for (const line of lines) {
    const visual = toVisualText(line);
    const widths = visual.runs.map((run) => measureRun(doc, run, box));
    const total = widths.reduce((sum, width) => sum + width, 0);
    const align = box.align ?? (visual.rtl ? 'right' : 'left');

    let x = box.x;
    if (align === 'right') x = box.x + box.width - total;
    else if (align === 'center') x = box.x + (box.width - total) / 2;

    visual.runs.forEach((run) => {
      doc.font(fontFor(run, weight)).fontSize(box.size);
      if (box.color) doc.fillColor(box.color);
      for (const piece of runPieces(run)) {
        if (!piece.text) continue;
        doc.text(piece.text, x, y, { lineBreak: false });
        x += pieceWidth(doc, piece, run, box);
      }
    });

    y += height;
  }

  doc.x = box.x;
  doc.y = y;
  return y;
}
