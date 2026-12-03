import { speakerPrefix, type SpeakerRule } from '../contracts/speaker-rules';
import type { AssDocument } from '../contracts/subtitles';
import { txtSourceToCueText, type TxtPrefixRange } from '../contracts/txt-filling';

export class SpeakerSelectionError extends Error {
  constructor(public readonly reason: 'unknownPrefix' | 'mixedSpeakers' | 'missingStyle' | 'partialPrefix', public readonly params: Record<string, string> = {}) { super(reason); }
}

/** Full source offsets remain authoritative after a line is split into fragments. */
export function resolveTxtSpeaker(source: string, start: number, end: number, rules: readonly SpeakerRule[], document: AssDocument) {
  const aliases = new Map(rules.flatMap((rule, index) => rule.aliases.map(alias => [alias.toLowerCase(), index] as const)));
  const removedPrefixes: TxtPrefixRange[] = [];
  let speaker: number | undefined;
  let offset = 0;
  for (const line of source.split(/\r\n|\r|\n/)) {
    const lineEnd = offset + line.length;
    if (offset >= end) break;
    if (lineEnd > start && line.slice(Math.max(0, start - offset), end - offset).trim()) {
      const match = speakerPrefix.exec(line);
      const role = match ? aliases.get(match[1].toLowerCase()) : -1;
      if (role === undefined) throw new SpeakerSelectionError('unknownPrefix', { prefix: match![1] });
      if (speaker !== undefined && speaker !== role) throw new SpeakerSelectionError('mixedSpeakers');
      speaker = role;
      if (match && start < offset + match[0].length && end > offset) {
        if (source.slice(offset, start).trim() || end < offset + match[0].length) throw new SpeakerSelectionError('partialPrefix');
        removedPrefixes.push({ start: Math.max(0, offset - start), end: offset + match[0].length - start });
      }
    }
    // Source may contain CRLF, CR or LF, all retained verbatim in the draft.
    offset = lineEnd + (source.startsWith('\r\n', lineEnd) ? 2 : 1);
  }
  const styleName = speaker === undefined || speaker === -1 ? 'Default' : rules[speaker].style_name;
  const style = document.styles.find(style => style.name === styleName);
  if (!style) throw new SpeakerSelectionError('missingStyle', { style: styleName });
  return { text: txtSourceToCueText(source.slice(start, end), removedPrefixes), styleId: style.id, removedPrefixes };
}

/** Mask syntax without moving any UTF-16 source offsets or hiding source text. */
export function txtSpeakerBodySource(source: string): string {
  return source.replace(/[^\r\n]+/g, line => line.replace(speakerPrefix, prefix => ' '.repeat(prefix.length)));
}
