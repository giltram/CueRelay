import type { AssCompatibilityReport as Report } from '../contracts/ass-compatibility';
import { messageFromWire } from '../contracts/messages';
import { formatMessage, t } from '../i18n';
import { useLocale } from '../i18n/react';
import { routePath } from '../navigation/routes';

/** Read-only report shared by local import and project creation. */
export function AssCompatibilityReport({ report, filename }: { report: Report; filename: string }) {
  useLocale();
  return <section className="ass-compatibility-report error" role="alert" aria-label={t('assCompatibility.title')}>
    <p><strong>{t('assCompatibility.title')}</strong> · {filename}</p>
    <p>{t('assCompatibility.help')} <a href={`${routePath({ kind: 'handbook' })}#styles`} target="_blank" rel="noopener noreferrer">{t('assCompatibility.supportedFormat')}</a></p>
    {report.truncated && <p>{t('assCompatibility.truncated', { count: report.issues.length })}</p>}
    <ol>
      {report.issues.map((issue, index) => <li key={index}>
        <div>{formatMessage(messageFromWire(issue))}</div>
        {issue.event && <div>{t('assCompatibility.event', { event: issue.event, type: issue.event_type })}
          {issue.start !== undefined && <> · <bdi>{issue.start} → {issue.end}</bdi> · {t('assCompatibility.style', { style: issue.style })}</>}
        </div>}
      </li>)}
    </ol>
    <p>{t('assCompatibility.scope')}</p>
  </section>;
}
