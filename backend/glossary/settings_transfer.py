"""Portable entry validation/snapshots. The glossary module owns entry identity."""
from collections import Counter
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone
from message_contracts import localized
from .models import Glossary, Entry
from .services import organization_for, entry_values, non_recommended_values
from organizations.services import require_permission

ENTRY_FIELDS = {'original', 'translation', 'note', 'non_recommended'}


def portable_entry(row):
    return {key: row[key] for key in ENTRY_FIELDS}


def entry_key(row):
    """Settings files update a term's translation by its exact original text."""
    return row['original']


def conflicting_originals(incoming, current):
    """Never choose arbitrarily among multiple translations of one original."""
    sources = Counter(entry_key(row) for row in incoming)
    targets = Counter(entry_key(row) for row in current)
    return sorted(key for key, count in sources.items() if count > 1 or targets[key] > 1)


def validate_entries(values):
    if not isinstance(values, list):
        raise ValidationError(localized('settingsTransfer.invalidFile', '设置文件格式无效或版本不受支持。'))
    result, seen = [], set()
    for item in values:
        if not isinstance(item, dict) or set(item) != ENTRY_FIELDS:
            raise ValidationError(localized('settingsTransfer.invalidFile', '设置文件格式无效或版本不受支持。'))
        value = entry_values(item['original'], item['translation'], item['note'])
        value['non_recommended'] = non_recommended_values(item['non_recommended'], value['translation'])
        identity = (value['original'], value['translation'])
        if identity in seen:
            raise ValidationError(localized('settingsTransfer.duplicateName', '设置文件中有重复名称，请先修正。'))
        seen.add(identity)
        result.append(value)
    return result


def snapshot(actor, organization_id, table_id):
    """Caller holds the organization lock, just as for the complete QC snapshot."""
    org = organization_for(actor, organization_id)
    table = Glossary.objects.get(pk=table_id, organization=org)
    rows = list(table.entries.order_by('original', 'translation', 'id').values('id', 'revision', *sorted(ENTRY_FIELDS)))
    for row in rows:
        row['id'] = str(row['id'])
    return rows


@transaction.atomic
def merge_entries(actor, organization_id, table_id, values):
    """Upsert by original, preserving matched identity and all unmentioned terms.

    The organization lock serializes every supported entry writer. Validation
    finishes before any writes; batches avoid a query per imported term.
    """
    values = validate_entries(values)
    org = organization_for(actor, organization_id, lock=True)
    table = Glossary.objects.select_for_update().get(pk=table_id, organization=org)
    require_permission(actor, org, 'edit_organization_glossary' if table.is_organization_default else 'edit_project_glossary')
    rows = list(table.entries.select_for_update().order_by('pk'))
    conflicts = conflicting_originals(values, [{'original': row.original} for row in rows])
    if conflicts:
        raise ValidationError(localized('settingsTransfer.glossaryConflict',
            '以下原词存在多个译名，无法确定覆盖哪条。请先整理术语表或设置文件：{{originals}}',
            {'originals': '、'.join(conflicts[:10])}))
    by_original = {row.original: row for row in rows}
    added, updated = [], []
    now = timezone.now()
    for value in values:
        row = by_original.get(value['original'])
        if row is None:
            added.append(Entry(glossary=table, updated_by=actor, **value))
        elif any(getattr(row, key) != item for key, item in value.items()):
            for key, item in value.items():
                setattr(row, key, item)
            row.revision += 1
            row.updated_by = actor
            row.updated_at = now
            updated.append(row)
    Entry.objects.bulk_create(added, batch_size=500)
    Entry.objects.bulk_update(updated, ['translation', 'note', 'non_recommended', 'revision', 'updated_by', 'updated_at'], batch_size=500)
    return {'added': len(added), 'updated': len(updated), 'unchanged': len(values) - len(added) - len(updated)}
