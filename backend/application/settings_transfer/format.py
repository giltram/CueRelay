"""Versioned, bounded portable file contract. No database identities in sections."""
import hashlib
import json
from django.core.exceptions import ValidationError
from message_contracts import localized
from accounts.services import validate_settings
from organizations.qc_rules import validate_rules as validate_qc, default_rules
from organizations.speaker_rules import validate_rules as validate_speakers
from organizations.permissions import validate_permissions
from organizations.style_templates import validate_template_values
from ass_format import validate_name, validate_fields, validate_script

MAX_FILE_BYTES = 2 * 1024 * 1024
PERSONAL_FIELDS = {
    'language': {'language_preference'},
    'display': {'slow_audition_rate', 'audio_display_mode', 'show_keyframes', 'show_video_keyframes'},
    'shortcuts': {'shortcut_overrides', 'mouse_sets_cue_boundary'},
}
SCOPE_SECTIONS = {
    'personal': set(PERSONAL_FIELDS),
    'organization': {'qc', 'speakers', 'templates', 'glossary', 'permissions'},
    'project': {'qc', 'speakers', 'styles', 'script', 'glossary'},
}


def invalid():
    raise ValidationError(localized('settingsTransfer.invalidFile', '设置文件格式无效或版本不受支持。'))


def exact_keys(value, keys):
    if not isinstance(value, dict) or set(value) != set(keys):
        invalid()


def canonical(value):
    try:
        return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8')
    except (ValueError, TypeError, UnicodeError, RecursionError):
        invalid()


def fingerprint(value):
    return hashlib.sha256(canonical(value)).hexdigest()


def check_size(value):
    if len(canonical(value)) > MAX_FILE_BYTES:
        raise ValidationError(localized('settingsTransfer.tooLarge', '设置文件不能超过 2 MiB。'))


def unique_named(values, keys):
    if not isinstance(values, list) or len(values) > 1000:
        invalid()
    names = set()
    for item in values:
        exact_keys(item, keys)
        validate_name(item['name'])
        if item['name'] in names:
            raise ValidationError(localized('settingsTransfer.duplicateName', '设置文件中有重复名称，请先修正。'))
        names.add(item['name'])


def validate_bundle(bundle, scope):
    check_size(bundle)
    exact_keys(bundle, {'format', 'version', 'scope', 'exported_at', 'sections'})
    if (bundle['format'] != 'cuerelay-settings' or type(bundle['version']) is not int or bundle['version'] != 1
            or not isinstance(bundle['exported_at'], str) or len(bundle['exported_at']) > 100):
        invalid()
    if bundle['scope'] != scope:
        raise ValidationError(localized('settingsTransfer.wrongScope', '请选择与当前设置页类型相同的设置文件。'))
    values = bundle['sections']
    if not isinstance(values, dict) or not values or not set(values) <= SCOPE_SECTIONS[scope]:
        invalid()
    result = {}
    for key, value in values.items():
        if key in PERSONAL_FIELDS:
            # v1 display files predating slow audition retain the destination rate.
            fields = PERSONAL_FIELDS[key]
            if key == 'display' and isinstance(value, dict) and 'slow_audition_rate' not in value:
                fields = fields - {'slow_audition_rate'}
            exact_keys(value, fields)
            result[key] = validate_settings(value)
        elif key == 'qc':
            rules = validate_qc(value)
            # Portable v1 files must describe a complete configuration, rather
            # than accidentally inheriting fields from the destination.
            complete = default_rules()
            if set(rules) != set(complete) or set(rules['thresholds']) != set(complete['thresholds']):
                invalid()
            rules['enabled'].setdefault('redundant-break', False)
            result[key] = rules
        elif key == 'speakers':
            result[key] = validate_speakers(value)
        elif key == 'permissions':
            result[key] = validate_permissions(value)
        elif key == 'templates':
            unique_named(value, {'name', 'fields', 'reference', 'source_label'})
            for item in value:
                validate_template_values(**item)
            result[key] = value
        elif key == 'styles':
            unique_named(value, {'name', 'fields'})
            for item in value:
                validate_fields(item['fields'])
            result[key] = value
        elif key == 'script':
            # Existing ASS projects can have unspecified script dimensions.
            validate_script(value, allow_partial=True)
            result[key] = value
        elif key == 'glossary':
            from glossary.settings_transfer import validate_entries
            result[key] = validate_entries(value)
    return result
