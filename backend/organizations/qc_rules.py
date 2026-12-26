"""QC defaults/validation and organization settings; no project dependency."""
from copy import deepcopy
from decimal import Decimal
import unicodedata
from django.core.exceptions import ValidationError
from django.db import transaction
from accounts.models import User
from message_contracts import localized
from .models import Organization
from .services import require_access

from .qc_defaults import SCHEMA, default_rules


class QcRulesConflict(Exception):
    pass


LENGTH_WEIGHT_KEYS = {'fullWidthCharacterWeight', 'halfWidthCharacterWeight'}


def invalid():
    raise ValidationError(localized('qcRules.invalid', 'QC 规则无效，请检查开关、数值范围和关键词。', {}))


def validate_rules(value):
    required = {'enabled', 'thresholds', 'leftoverKeywords'}
    if not isinstance(value, dict) or not required <= set(value) or set(value) - required - {'punctuationPairs'}:
        invalid()
    enabled, thresholds, keywords = (value[k] for k in ('enabled', 'thresholds', 'leftoverKeywords'))
    if (not isinstance(enabled, dict)
            or not set(SCHEMA['enabled']) - {'redundant-break'} <= set(enabled)
            or set(enabled) - set(SCHEMA['enabled'])
            or any(type(v) is not bool for v in enabled.values())):
        invalid()
    if (not isinstance(thresholds, dict)
            or not set(SCHEMA['thresholds']) - LENGTH_WEIGHT_KEYS <= set(thresholds)
            or set(thresholds) - set(SCHEMA['thresholds'])):
        invalid()
    for key, number in thresholds.items():
        lo, hi, step = SCHEMA['bounds'][key]
        if type(number) not in (int, float) or not lo <= number <= hi or Decimal(str(number)) % Decimal(str(step)):
            invalid()
    if thresholds['minimumDurationMs'] > thresholds['maximumDurationMs']:
        invalid()
    if not isinstance(keywords, list) or len(keywords) > 100:
        invalid()
    result = []
    for word in keywords:
        if not isinstance(word, str) or len(word) > 100 or any(ord(c) < 32 or ord(c) == 127 for c in word):
            invalid()
        try:
            word.encode('utf-8')
        except UnicodeError:
            invalid()
        word = word.strip()
        if word and word not in result:
            result.append(word)
    validated = deepcopy({'enabled': enabled, 'thresholds': thresholds, 'leftoverKeywords': result})
    if 'punctuationPairs' in value:
        validated['punctuationPairs'] = validate_punctuation_pairs(value['punctuationPairs'])
    return validated


def validate_punctuation_pairs(value):
    def invalid_pairs():
        raise ValidationError(localized('qcRules.invalidPairs', '配对符号须为至多32对的标点或符号，每对两个字符；不同配对不能共用符号，不能包含花括号、反斜杠或逗号。', {}))

    if not isinstance(value, list) or len(value) > 32:
        invalid_pairs()
    result, used = [], set()
    for pair in value:
        if not isinstance(pair, str):
            invalid_pairs()
        pair = pair.strip()
        if not pair:
            continue
        if len(pair) != 2 or any(c in '{}\\,，' or unicodedata.category(c)[0] not in 'PS' for c in pair):
            invalid_pairs()
        if pair in result:
            continue
        if used.intersection(pair):
            invalid_pairs()
        result.append(pair)
        used.update(pair)
    return result


def retain_optional_fields(rules, current):
    """Old callers omit added fields; preserve each inside the resource lock."""
    if 'redundant-break' not in rules['enabled']:
        rules['enabled']['redundant-break'] = current['enabled'].get('redundant-break', False)
    if 'punctuationPairs' not in rules:
        rules['punctuationPairs'] = deepcopy(current['punctuationPairs'])
    for key in LENGTH_WEIGHT_KEYS:
        if key not in rules['thresholds']:
            rules['thresholds'][key] = current['thresholds'].get(key, SCHEMA['thresholds'][key])


def rules_data(resource):
    return {'version': resource.qc_rules_version, 'rules': {**deepcopy(resource.qc_rules), 'enabled': {'redundant-break': False, **resource.qc_rules['enabled']}}}


def check_version(resource, version):
    if type(version) is not int or version < 1:
        invalid()
    if version != resource.qc_rules_version:
        raise QcRulesConflict(localized('qcRules.conflict', 'QC 规则已变化，请重新加载后重试；当前输入已保留。', {}))


def read_rules(actor, organization_id):
    org = Organization.objects.get(pk=organization_id)
    require_access(actor, org)
    return rules_data(org)


@transaction.atomic
def replace_rules(actor, organization_id, *, version, rules):
    rules = validate_rules(rules)
    User.objects.select_for_update().get(pk=actor.pk)
    org = Organization.objects.select_for_update().get(pk=organization_id)
    require_access(actor, org, manage=True)
    check_version(org, version)
    retain_optional_fields(rules, org.qc_rules)
    if org.qc_rules != rules:
        org.qc_rules = rules
        org.qc_rules_version += 1
        org.save(update_fields=['qc_rules', 'qc_rules_version'])
    return rules_data(org)
