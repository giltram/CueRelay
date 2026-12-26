# Settings transfer

Owns portable file orchestration across account, organization and project settings.
Public entry points: `export_settings`, `preview_settings`, `import_settings` in
`services.py`; adapters are in `http_api/settings_transfer_views.py`.

Dependencies point down to accounts, organizations, projects, glossary and the
pure ass_format API. Template/entry ORM remains private to its owning module.
`format.py` owns the file schema and limits; `snapshots.py` maps public resource
snapshots to portable groups and current import abilities.

## File and HTTP contracts

Version 1 is a JSON object with exactly `format: "cuerelay-settings"`, `version: 1`,
`scope`, `exported_at`, and `sections`. Scope is personal/organization/project;
only the same scope can be imported, including into a different account,
organization or project. Files are limited to 2 MiB of compact UTF-8 JSON.

| Scope | Groups |
| --- | --- |
| personal | language, display, shortcuts (includes mouse boundary preference) |
| organization | qc, speakers, templates, glossary, permissions |
| project | qc, speakers, styles, script, glossary |

Exports include saved values only, without database identities, revisions,
credentials, members, media, subtitles, reference subtitles or metadata names.
Organization permission defaults are exported only for organizer/dev.

Under `/api/me`, `/api/organizations/:org`, or
`/api/organizations/:org/projects/:project`:

- `GET /settings-transfer/export` → `{bundle}`.
- `POST /settings-transfer/preview` with `{bundle}` → `{token, sections}`.
  Groups describe permission, change counts and project glossary copying.
  Ambiguous glossary originals disable that group and name up to ten conflicts;
  other groups remain selectable. Permissions are opt-in in the UI.
- `POST /settings-transfer/apply` with `{bundle, sections, token}` →
  `{sections, personal}`. `personal` contains only imported preference fields.

All endpoints retain Session, CSRF and account consistency protection. Invalid
files/values use existing 400/422 validation boundaries; stale/expired previews
return 409 `settings_transfer_conflict`. Preview credentials expire after 15 minutes.

## Invariants

Snapshots and writes hold User → Organization → Project locks. The signed preview
binds actor, destination, original file hash and per-group resource fingerprints.
Apply rechecks authority/archive status and only selected group fingerprints,
then uses one database transaction. Unselected concurrent changes do not block
import; failure rolls back every selected group. No automatic retry after an
unknown network outcome; reload saved settings to establish the result.

Configuration groups replace their values. Templates/styles match exact names,
update matching definitions and keep unmentioned entries. New identities are
server-generated. Project style merge preserves cue IDs, style IDs/source anchors,
provenance and subtitle text; only style/script changes touch project revision.
QC, speaker rules and glossary imports retain their independent revisions.

Glossary import matches exact trimmed original text, replacing translation, note
and non-recommended variants while keeping the entry ID. Multiple matching
originals in either file or destination are ambiguous and never arbitrarily chosen.
Unmentioned originals, including multiple translations, are retained. Project
imports fork organization defaults and legacy shared tables before writing, with
existing fork/edit permissions, leaving other projects unchanged.

## Verification

`tests.py` covers complete files in all three scopes, selective application,
identity preservation, no-op behavior, authority changes, archive/CSRF/account
checks, preview binding/expiry, rollback, glossary copying and competing imports
on separate PostgreSQL connections. Use disposable PostgreSQL with
`--settings=application.test_settings`; see [execution record](../../../docs/plans/settings-transfer.md).

v1 personal.display 新增可选 slow_audition_rate；新导出包含它，旧 v1 display 精确三字段文件继续接受，缺省不写入目标倍率。新字段仍经 accounts.validate_settings 校验；指纹继续绑定完整当前分组，未改变 token 或事务边界。新文件无法由尚未升级、仅接受旧精确字段的旧版本导入。


QC v1 compatibility: `enabled.redundant-break` is exported explicitly. An older v1 file omitting only this added switch is interpreted as false, while all other switches and complete threshold fields remain required. This portable snapshot does not inherit the destination switch. Legacy HTTP PUT omission instead retains the destination value inside its resource lock. Both paths preserve unrelated rules and subtitle revision.
