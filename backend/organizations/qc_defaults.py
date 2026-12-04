"""System QC configuration shared by model defaults and validation."""
from copy import deepcopy
import json
from pathlib import Path

SCHEMA = json.loads((Path(__file__).resolve().parents[2] / 'shared/qc-rules.json').read_text())


def default_rules():
    return deepcopy({key: SCHEMA[key] for key in ('enabled', 'thresholds', 'leftoverKeywords', 'punctuationPairs')})
