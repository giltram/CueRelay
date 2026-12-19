/** Match Aegisub's command modifier, without treating macOS Control as Command. */
export function linkedBoundaryModifier(event: { ctrlKey: boolean; metaKey: boolean }, platform: string): boolean {
  return /Mac|iPhone|iPad/.test(platform) ? event.metaKey : event.ctrlKey;
}
