"""Organization TXT speaker aliases. Project copies use this public validation contract."""
from unicodedata import category
from copy import deepcopy
from django.core.exceptions import ValidationError
from django.db import transaction
from accounts.models import User
from message_contracts import localized
from .models import Organization
from .services import require_access


class SpeakerRulesConflict(Exception):
    pass


def validate_rules(value):
    def invalid():
        raise ValidationError(localized('speakerRules.invalid', '规则须包含不重复的角色别名和有效样式名称。', {}))
    if not isinstance(value, list) or len(value) > 100:
        invalid()
    result, seen = [], set()
    for rule in value:
        if not isinstance(rule, dict) or set(rule) != {'aliases', 'style_name'}:
            invalid()
        name, aliases = rule['style_name'], rule['aliases']
        if (not isinstance(name, str) or not 1 <= len(name) <= 100 or name != name.strip()
                or ',' in name or any(ord(c) < 32 or ord(c) == 127 for c in name)):
            invalid()
        if not isinstance(aliases, list) or not 1 <= len(aliases) <= 100:
            invalid()
        normalized = []
        for alias in aliases:
            if not isinstance(alias, str) or not 1 <= len(alias) <= 100 or not all(category(c)[0] in 'LNM' or c in '_-' for c in alias):
                invalid()
            alias = alias.lower()
            if len(alias) > 100 or alias in seen:
                invalid()
            seen.add(alias)
            normalized.append(alias)
        try:
            name.encode('utf-8')
        except UnicodeError:
            invalid()
        result.append({'aliases': normalized, 'style_name': name})
    return result


def rules_data(resource):
    return {'version': resource.speaker_rules_version, 'rules': deepcopy(resource.speaker_rules)}


def check_version(resource, version):
    if type(version) is not int or version < 1:
        raise ValidationError(localized('speakerRules.invalidVersion', '规则版本必须为正整数。', {}))
    if version != resource.speaker_rules_version:
        raise SpeakerRulesConflict(localized('speakerRules.conflict', '映射规则已变化，请重新加载后重试；当前输入已保留。', {}))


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
    if org.speaker_rules != rules:
        org.speaker_rules = rules
        org.speaker_rules_version += 1
        org.save(update_fields=['speaker_rules', 'speaker_rules_version'])
    return rules_data(org)
