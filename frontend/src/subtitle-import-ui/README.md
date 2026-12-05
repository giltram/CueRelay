# Subtitle import reports

`AssCompatibilityReport` is a read-only presentation component shared by
`project-ui/ProjectForm` and `workspace-ui/EditorWorkbench`. It takes an explicit
`contracts/ass-compatibility` report and filename; it owns no file, request,
document, persistence or repair state.

The server owns physical source lines and event context. Events include Dialogue
and Comment in source order, independently of editor time sorting. Reasons retain
wire descriptors and format in the current locale. Reports show at most 200
issues with an explicit truncation notice and a reminder to recheck after fixes.
The existing handbook's `styles` section explains supported tags and parameters.

Dependencies: callers → this module → {contracts, i18n, navigation, React}.
No imports from consumers or backend parsing in the browser. Shared appearance
lives in `styles.css`. Browser regression: `npm run test:ass-report` (real Python
validators and Chrome with isolated account/project HTTP fixtures).
