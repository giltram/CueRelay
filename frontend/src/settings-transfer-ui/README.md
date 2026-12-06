# Settings transfer UI

`SettingsTransfer` owns file selection, preview, group checkboxes and one
confirmation. It depends only on contracts, project-data, page-ui, i18n and React.
Account/project settings compose it; it never reads workspace state or implements
business merging. `project-data/settings-transfer-api.ts` owns scoped endpoints
and bounded strict UTF-8/JSON decoding; the backend owns schema validation.

Exports download saved settings immediately. Previews show change counts,
overwrite behavior, authority, ambiguous originals and project glossary copying.
Member permissions start unchecked. Cancellation makes no changes. Failed
application retains the file and selections; selecting the file again obtains a
new preview. No network retry is automatic.

Requests are fenced by lifetime, destination, enabled/editable state and the
injected request client. Identity/context changes invalidate pending results.
Personal saves and pending language writes disable import. Success returns only
imported personal fields; parents update those drafts, clear an imported
language's prior failed/transient choice, and refresh only selected organization
or project panels. Password/unselected drafts, project metadata drafts and
workspace instances remain owned by their existing modules.

PersonalPanel acknowledges imported fields once, then SettingsPage clears the
event so remounting cannot replay stale values over later saves. Project refreshes
compare metadata against the current drafts at response time; conflicts retain
the existing explicit version-review requirement. Before comparing drafts, the
project parent rejects snapshots with a revision below its accepted baseline,
so a late pre-save GET cannot replace a successful metadata save. These are parent-owned state
contracts and add no dependency to this shared component.

Validation: `project-data/settings-transfer-api.test.ts`,
`browser-tests/settings-transfer.mjs` (`npm run test:settings-transfer`,
`SETTINGS_TRANSFER_URL` optional). Browser tests use isolated HTTP fixtures for
all three pages, file operations, language failure recovery, conflicts, unselected
draft retention, import/save/section-remount behavior, delayed metadata refresh
conflicts/failures, captured pre-save snapshots arriving after metadata saves,
follow-up save revisions, conflict-free revision adoption and 390/1440 layouts. PostgreSQL tests verify actual merging and
atomicity; UI fixtures are not database integration tests.
