import { expect, it } from 'vitest';
import { linkedBoundaryModifier } from './boundary-modifier';

it.each(['MacIntel', 'MacPPC', 'iPad'])('uses Command on %s', platform => {
  expect(linkedBoundaryModifier({ ctrlKey: false, metaKey: true }, platform)).toBe(true);
  expect(linkedBoundaryModifier({ ctrlKey: true, metaKey: false }, platform)).toBe(false);
});
it.each(['Win32', 'Linux x86_64'])('uses Control on %s', platform => {
  expect(linkedBoundaryModifier({ ctrlKey: true, metaKey: false }, platform)).toBe(true);
  expect(linkedBoundaryModifier({ ctrlKey: false, metaKey: true }, platform)).toBe(false);
});
