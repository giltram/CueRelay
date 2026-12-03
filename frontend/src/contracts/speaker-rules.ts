/** Each alias group identifies one speaker, even when two speakers share a style. */
export interface SpeakerRule { aliases: string[]; style_name: string }
export interface SpeakerRules { version: number; rules: SpeakerRule[] }
export function newestSpeakerRules(current: SpeakerRules | undefined, incoming: SpeakerRules | undefined) {
  return incoming && (!current || incoming.version > current.version) ? incoming : current;
}
/** Prefix grammar is shared with local recovery projection; no configurable regex. */
export const speakerPrefix = /^[^\S\r\n]*([\p{L}\p{M}\p{N}_-]+)[^\S\r\n]*[:：][^\S\r\n]*/u;
