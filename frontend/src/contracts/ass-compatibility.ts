import type { WireMessage } from './messages';

/** Source positions use physical 1-based lines; events include Dialogue and Comment. */
export interface AssCompatibilityIssue extends WireMessage {
  code: string;
  event?: number;
  event_type?: 'Dialogue' | 'Comment';
  start?: string;
  end?: string;
  style?: string;
  tag?: string;
}

export interface AssCompatibilityReport {
  issues: AssCompatibilityIssue[];
  truncated: boolean;
}
