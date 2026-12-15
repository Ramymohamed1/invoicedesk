/**
 * Debug helper: prints the runs for each line of a text file as JSON, with the
 * characters in the order they appear on the page.
 *
 *   npx tsx scripts/debug-visual.ts /tmp/strings.txt
 *
 * Used to compare the renderer's output with a reference shaper (HarfBuzz).
 */
import fs from 'node:fs';
import { toVisualText, visualText } from '../src/lib/bidi';
import { shapeArabic } from '../src/lib/arabic';

const file = process.argv[2];
if (!file) throw new Error('Usage: tsx scripts/debug-visual.ts <file>');

const inputs = fs
  .readFileSync(file, 'utf8')
  .split('\n')
  .filter((line) => line.length > 0);

const result = inputs.map((input) => {
  const visual = toVisualText(input);
  return {
    input,
    rtl: visual.rtl,
    shaped: [...shapeArabic(input)].map((char) => char.codePointAt(0)),
    runs: visual.runs.map((run) => ({
      arabic: run.arabic,
      rtl: run.rtl,
      codepoints: [...visualText(run)].map((char) => char.codePointAt(0)),
    })),
  };
});

process.stdout.write(JSON.stringify(result, null, 2));
