"""Machine-readable Django results for the disposable regression orchestrator."""
import json
import os
from pathlib import Path

from django.test.runner import DiscoverRunner


class RecordingDiscoverRunner(DiscoverRunner):
    def suite_result(self, suite, result, **kwargs):
        directory = os.environ.get('CUERELAY_E2E_RUN')
        if directory:
            Path(directory, 'django-results.json').write_text(json.dumps({
                'run': result.testsRun,
                'failures': [str(test) for test, _ in result.failures],
                'errors': [str(test) for test, _ in result.errors],
                'skipped': [{'test': str(test), 'reason': reason} for test, reason in result.skipped],
                'unexpected_successes': [str(test) for test in result.unexpectedSuccesses],
            }, indent=2))
        return super().suite_result(suite, result, **kwargs)
