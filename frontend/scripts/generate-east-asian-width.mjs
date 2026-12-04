// Regenerate with: node scripts/generate-east-asian-width.mjs /path/to/EastAsianWidth-17.0.0.txt
import { readFileSync, writeFileSync } from 'node:fs';

const source = readFileSync(process.argv[2], 'utf8');
if (!source.startsWith('# EastAsianWidth-17.0.0.txt')) throw new Error('Expected Unicode 17.0.0 EastAsianWidth.txt');
const ranges = [];
for (const line of source.split('\n')) {
  const match = /^([0-9A-F]+)(?:\.\.([0-9A-F]+))?\s*;\s*[WF]\b/.exec(line);
  if (!match) continue;
  const start = parseInt(match[1], 16), end = parseInt(match[2] ?? match[1], 16);
  const previous = ranges.at(-1);
  if (previous && previous[1] + 1 === start) previous[1] = end;
  else ranges.push([start, end]);
}
const output = `/** Generated Unicode 17.0.0 East_Asian_Width W/F ranges; do not edit.
 * Source: https://www.unicode.org/Public/17.0.0/ucd/EastAsianWidth.txt
 * © 2025 Unicode, Inc. Data license: https://www.unicode.org/license.txt
 * Regenerate with frontend/scripts/generate-east-asian-width.mjs.
 */
const wideRanges: readonly (readonly [number, number])[] = [
${ranges.map(([start, end]) => `  [0x${start.toString(16)}, 0x${end.toString(16)}],`).join('\n')}
];

export function isEastAsianWide(codePoint: number): boolean {
  let low = 0, high = wideRanges.length - 1;
  while (low <= high) {
    const middle = (low + high) >>> 1;
    const [start, end] = wideRanges[middle];
    if (codePoint < start) high = middle - 1;
    else if (codePoint > end) low = middle + 1;
    else return true;
  }
  return false;
}
`;
writeFileSync(new URL('../src/subtitle-model/east-asian-width.ts', import.meta.url), output);
