A subtitle has text, a start time, an end time and a style. Timing aligns that interval with speech. If you already use Aegisub, jump to the Aegisub quick reference.

For your first subtitle, follow the steps below. CueRelay uses familiar audio timing interactions while keeping video on your device.

## Make your first subtitle {#first-cue}

1. **Prepare the video.** Open a project by clicking its name in Projects, then select its reference video. Video is never uploaded. A compatible browser can try to reopen the remembered local file after a refresh; permission or another manual selection may be required. If verification fails, ask the project organizer for the same source. For practice, open Local workspace and select a video to begin with empty subtitles.
2. **Find a line of speech.** Use the video play button and position slider to get close, then inspect the spectrum on the right. Time runs left to right; brighter areas usually indicate stronger sound.
3. **Set start and end.** Left-click the spectrum at the start of speech and right-click at the end. Press `S` or `Space` to play the selection. Check for missing speech or the next line spilling into the selection. Press `G` or `Enter` to apply the times and move to the next line, or enter text first. Unapplied time inputs are replaced when you select another line.
4. **Enter text.** Press `Tab` to focus the subtitle text input. Enter the dialogue, then press `Tab` to return to timing. Press `G` or `Enter` to commit and move to the next line. Committing the last line creates a new empty line.
5. **Review and save.** Click the line in the subtitle grid to pause and seek to its applied start. Play the video to review picture and subtitles. In a project, click Save project to store applied subtitles on the server. In a local workspace, choose .ass from the Export dropdown to download the document.

## Timing in detail {#timing}

**Adjust boundaries:** Drag start with the left mouse button and end with the right mouse button. With a boundary focused, arrow keys adjust by 10ms; hold Shift for 100ms. You can also edit Start and End directly. Start must not be after end. Click Apply and advance, or return to the timeline and press `G` / `Enter`. Enter inside a time field leaves the draft unapplied. The grid scrolls to the next active line after you apply. A zero-duration line is allowed and is reported by QC as short.

**Link adjacent boundaries:** Select both adjoining subtitle lines in the grid, then hold `Ctrl` on Windows or `Command` on macOS and left-drag the active line's shared boundary. Right-dragging its end also works. Only selected endpoints at exactly the same time move together. Both timing drafts preview together; `G` / `Enter` applies them together. If either interval is invalid, the entire group stays unapplied. A drag takes one undo step. Changing the active line discards the group's unapplied drafts, like ordinary time inputs.

Mouse timing and boundary dragging snap to another subtitle boundary, the opposite boundary, the playhead or a visible keyframe within 8px. Hold Shift to bypass snapping while keeping 10ms precision. The time represented by 8px depends on zoom. Encoded keyframes are read automatically after selecting a video and marked on the waveform/spectrum and video progress bar. They do not necessarily indicate scene cuts. Personal settings provide two independent switches, both enabled by default: “Show audio keyframes and enable snapping” controls waveform/spectrum markers and keyframe snapping; “Show keyframes on the video progress bar” controls only the video progress markers.

**Adjust the audio view:** Scroll to pan, or Shift+scroll to zoom around the pointer. You can also drag the canvas or the horizontal scrollbar. The vertical slider adjusts spectrum intensity or waveform amplitude; double-click it to reset.

**Audio playback and video playback:** `S` / `Space` plays selection audio. `Shift + Space` starts looping the selection; press it again to stop. `Shift+S` auditions once from the current draft in point to its out point at slow speed; press it again to restart. Pitch is preserved. The default is 0.75×; personal settings offers 0.5×, 0.6×, 0.7×, 0.75×, 0.8× and 0.9×. The rate appears briefly at the top right of the audio timeline during slow output. `S` / `Space` still uses normal speed; video speed is independent. `Q` / `W` checks just outside the boundaries; `E` / `D` checks the beginning or end of the selection. Video and subtitle preview stay still during audio playback. Use the video play button to review the picture. In fullscreen, Space plays or pauses the video.

**While entering text:** Letters and `Enter` enter text instead of running ordinary timing shortcuts. A line break is stored as ASS `\N`. `Tab` toggles timing and text input focus; the alternate Ctrl+Space binding is available in personal settings. Shift+Tab keeps the normal tab order.

**Commit before selecting another line:** Selecting a grid row loads its applied times and replaces unapplied time inputs. Jump to selected line also uses the applied start. A valid time draft can appear in the preview without being committed or saved.

**Shift subtitle times.** Click Time adjustment above the subtitle grid; it opens Shift times by default. Selected lines is the default scope. To shift the whole document, choose All subtitles. Enter an offset in milliseconds. For example, `+500` delays the lines by half a second and `-500` moves them half a second earlier. Use a multiple of 10 milliseconds. The start and end times move together and each line keeps its duration. If any target time falls outside 0:00:00.00 to 9:59:59.99, the shift is rejected. Apply any time draft or restore the original start and end times first. You can undo or redo the entire shift in one step. In a project, click Save project to persist the change.

Use Personal settings → Audio display to choose Spectrum or Waveform. Save and return to the workspace to apply it. Clicking the waveform or ruler seeks the video; spectrum clicks set boundaries. If Set subtitle boundaries with mouse clicks is disabled, left-clicking the spectrum also seeks; dragging boundaries still adjusts timing.

## Aegisub quick reference {#aegisub}

Open a project by its name and select its fixed reference video. The video remains local; reopening a remembered file depends on browser support and permission. If verification fails, obtain the matching source from the organizer.

**Timing:** Left-click to set start, right-click to set end, and `G` / `Enter` to commit and move to the next line. The table below lists supported shortcuts. Commit on the last line creates a new empty line.

**Styles Manager:** For organization projects, open Project settings → Project styles → Manage project styles. The workspace Style selector assigns a style to every selected line. Cmd-click on macOS or Ctrl-click on Windows/Linux changes individual selections; Shift-click selects a range. A local workspace provides Manage styles.

CueRelay does not reproduce all Aegisub menus, automation scripts or typesetting tools. Project styles and organization templates are independent snapshots; changing a template does not update existing project styles.

## Shortcuts {#shortcuts}

The table lists default bindings. `Ctrl` is for Windows/Linux, `Cmd` for macOS; `/` means alternatives. Commit, audio playback, focus, line commands, Undo/Redo and the four unbound editing actions can be changed in Personal settings → Shortcuts. Other controls depend on focus and context as described below.

| Action | Default binding |
| --- | --- |
| Commit and move to next line <!-- shortcut:commit --> | `G` / `Enter` / `Numpad Enter` |
| Play audio selection <!-- shortcut:selection --> | `S` / `Space` |
| Audition once at slow speed <!-- shortcut:slow-selection --> | `Shift+S` |
| Start / stop looping audio selection <!-- shortcut:loop-selection --> | `Shift+Space` |
| Play 500 ms before selection <!-- shortcut:before-start --> | `Q` |
| Play 500 ms after selection <!-- shortcut:after-end --> | `W` |
| Play first 500 ms of selection <!-- shortcut:first-500 --> | `E` |
| Play last 500 ms of selection <!-- shortcut:last-500 --> | `D` |
| Toggle timing and subtitle input focus <!-- shortcut:toggle-text-focus --> | `Tab` |
| Delete Lines <!-- shortcut:delete-row --> | `Ctrl+Delete` / `Cmd+Delete` / `Ctrl+Backspace` / `Cmd+Backspace` |
| Undo <!-- shortcut:undo --> | `Ctrl+Z` / `Cmd+Z` |
| Redo <!-- shortcut:redo --> | `Ctrl+Shift+Z` / `Cmd+Shift+Z` |
| Set start to video position: use the current video position as start <!-- shortcut:set-start-playhead --> | Unbound by default |
| Set end to video position: use the current video position as end <!-- shortcut:set-end-playhead --> | Unbound by default |
| Split empty line at video position <!-- shortcut:split-playhead --> | Unbound by default |
| Split at cursor (estimate times): divide time in proportion to text length; requires text on both sides and no ASS tags or escapes <!-- shortcut:split-text --> | Unbound by default |
| Smart split subtitle: split text at the caret and time at the visible playhead; empty lines need only the playhead <!-- shortcut:smart-split --> | `Ctrl+Enter` / `Cmd+Enter` |
| Insert (before) <!-- shortcut:insert-before --> | `Ctrl+Alt+I` / `Cmd+Alt+I` |
| Insert (after) <!-- shortcut:insert-after --> | `Ctrl+Alt+Shift+I` / `Cmd+Alt+Shift+I` |
| Insert at video time (before) <!-- shortcut:insert-video-before --> | `Ctrl+Alt+V` / `Cmd+Alt+V` |
| Insert at video time (after) <!-- shortcut:insert-video-after --> | `Ctrl+Alt+Shift+V` / `Cmd+Alt+Shift+V` |
| Duplicate Lines <!-- shortcut:duplicate-lines --> | `Ctrl+Shift+U` / `Cmd+Shift+U` |
| Split lines before current frame <!-- shortcut:split-frame-before --> | `Ctrl+D` / `Cmd+D` |
| Split lines after current frame <!-- shortcut:split-frame-after --> | `Ctrl+Shift+D` / `Cmd+Shift+D` |
| Cut Lines <!-- shortcut:cut-lines --> | `Ctrl+X` / `Cmd+X` |
| Copy Lines <!-- shortcut:copy-lines --> | `Ctrl+C` / `Cmd+C` |
| Paste Lines <!-- shortcut:paste-lines --> | `Ctrl+V` / `Cmd+V` |
| Paste Lines Over <!-- shortcut:paste-lines-over --> | `Ctrl+Shift+V` / `Cmd+Shift+V` |
| Open Find or focus and select its query | `Ctrl+F` / `Cmd+F` |
| Find next match (Find input focused) | `Enter` |
| Find previous match (Find input focused) | `Shift+Enter` |
| Close Find and return to timing | `Esc` |
| Insert a line break stored as ASS `\\N` (subtitle text focused) | `Enter` |
| Play / pause video in fullscreen | `Space` |
| Exit fullscreen | `Esc` |
| Adjust a focused boundary by 10ms | `←` / `→` |
| Adjust a focused boundary by 100ms | `Shift+←` / `Shift+→` |
| Pan audio by 20% of the view (canvas focused) | `←` / `→` |
| Pan audio by 10% of the view (horizontal scrollbar focused) | `←` / `→` |
| Pan audio by one view (horizontal scrollbar focused) | `PageUp` / `PageDown` |
| Move audio view to start / end (horizontal scrollbar focused) | `Home` / `End` |
| Pan audio under the pointer | `Wheel` |
| Zoom audio around the pointer | `Shift+Wheel` |
| Resize video by 16px, or 48px with Shift (divider focused) | `←` / `→`;`Shift+←` / `Shift+→` |
| Set minimum / maximum video width (divider focused) | `Home` / `End` |
| Resize a column by 8px, or 24px with Shift (column divider focused) | `←` / `→`;`Shift+←` / `Shift+→` |
| Set minimum / maximum column width (column divider focused) | `Home` / `End` |

**Find and replace.** Select Find or press Ctrl/Cmd+F. The count shows both matches and matching lines. Previous and Next visit each match, including multiple matches on the same line. When editing is available, open Replace and choose Replace current match to change the highlighted occurrence. Replace all works left to right on non-overlapping matches across the document. Leave the replacement text empty to delete matches. Each action is one undo step and keeps unapplied time inputs. Use Save project to submit project edits.

Find treats `\N`, `\n` and `\h` as spaces. When a match crosses formatting tags, the replacement uses the formatting at the start of the match and keeps the existing tags. Press Enter in the replacement field to insert a line break stored as `\N`. Braces and backslashes are rejected. If ASS validation fails, CueRelay shows the reason and keeps the original draft.

**Line menu:** Right-click a subtitle row to open commands. Ctrl/Cmd-click selects multiple lines; Shift-click selects a range in visible time order. Right-clicking a selected row keeps the selection and does not seek video. Delete, Cut, Copy, Duplicate and frame splits act on selected lines. For multiple selections, Delete and the style label show the number of affected lines, including those outside the viewport. Use `Shift+F10` on a row button to open the menu from the keyboard, arrows to move and Esc to close. The grid stays sorted by time; insertion position is retained in document and exported ASS order.

**Merge subtitle lines.** Select at least two lines, right-click one of them and choose Merge subtitle lines. CueRelay joins their text with spaces in ASS event order. The result keeps the first event's start time, style and other line properties, and uses the latest end time among the selected lines. For example, `Hello` at 1–2 seconds and `world` at 3–4 seconds become `Hello world` at 1–4 seconds. Existing line breaks and formatting tags are kept, so open italic, bold, color or alpha overrides can also format the text that follows. Bare `\r` restores the first merged cue’s assigned style. A merge that produces duplicate `\an` or `\pos` is rejected and leaves all cues unchanged. Apply any time draft or restore the original times before merging. One Undo restores the original subtitles and selection. Use Save project to submit project edits.

Ordinary insertion creates empty text with the current style and a default duration of 3 seconds, shortened to nearby boundaries. Touching boundaries can produce a zero-duration line; QC reports it as short. Video-time insertion starts at the current frame. Split lines before current frame starts the second half at the current frame; split after starts it at the next frame. Both halves keep the full text. If the frame lies outside the interval, a copy covering that frame is added. Times remain non-negative and aligned to 10ms; frame splits require positive duration.

The clipboard uses ASS Dialogue text and can interoperate with Aegisub within CueRelay's ASS subset. Each non-empty plain-text line becomes a 0–3 second subtitle using the current style; unknown clipboard styles also use the current style. Paste inserts before the active line. Paste Lines Over defaults to text, with Start, End and Style available as fields. Multiple selections are matched in document order; a single selection overwrites from the active line down. Extra clipboard lines are ignored. Inputs keep native text Cut/Copy/Paste. Edits can be undone; Copy does not add a history step.

## Auto time blank cues {#auto-timing}

This experimental feature is hidden by default. Enable “Show automatic empty timing button (experimental, results may be unreliable; use with caution)” under Personal settings → Display settings, save, then return to the workspace.

Load a local video and click **Auto time blank cues**. Detection runs locally in your browser; media is never uploaded. The model loads from this site on first use. You can keep editing or cancel while detection runs.

Review the count and click **Apply blank cues** to append empty subtitle cues. Existing cues, including the initial blank cue, are preserved. Any candidate overlapping an existing cue is skipped as a whole; repeated detection does not duplicate those intervals. No results means no change. The total limit is 5000 cues. Apply or restore timing drafts and leave TXT filling mode before starting or applying detection.

Undo/redo the whole batch in one step. Use existing audition, boundary dragging and G / Enter to refine timings, then select a blank cue and enter TXT filling mode. Save the project or export your local subtitles as usual. Unapplied candidates are temporary and cleared on media/workspace changes, tab hiding, permission loss or undo/redo.

This version uses the decodable primary audio track in MP4. Speech segments are approximate, not sentences: music, noise, short utterances, overlapping speech and opposite-phase channels can cause errors. Long speech is split at about 12 seconds. Listen and review manually. No transcription or translation is produced.

## Text filling mode {#txt-filling}

Text filling mode places a prepared TXT translation into existing timed subtitle rows, one selection at a time. Set the timing in the normal workspace first. Filling preserves cue times and does not create new rows. Exit filling mode before adjusting times or adding and deleting subtitle rows.

### Start filling

1. Select the first empty subtitle row you want to fill, then click Text filling mode above the workspace.
2. On first entry, click Choose filling TXT and select a local UTF-8 `.txt` file (optional BOM, up to 1MiB). An existing working draft resumes without selecting the file again.
3. Check the current row number and times, then press `Space` to audition it. Select a continuous range in the TXT working draft and press `G` to fill the current subtitle. A selection can span TXT line breaks; they become subtitle line breaks.
4. Filled text is highlighted. The target advances to a later empty subtitle, skipping rows that already have text or source associations. It stops at the end. Click any subtitle row below to change the target while keeping the working draft and filled records.

### Edit the translation and revise a selection

In selection mode, press `Tab` to edit the last clicked unfilled text. Before any click, editing starts at the first unfilled section; after filling, it follows the next unfilled text. While editing, `G`, Space and `Enter` enter text. Press `Tab` or `Esc` to return to selection mode; clicking outside the input also finishes editing. Filled fragments cannot be edited directly in the working draft.

Return to a subtitle filled by the current working draft and unchanged since filling to see Replace row X. Select its source text again and press `G` to replace that subtitle; any old source text not selected again becomes unfilled. Other existing text or subtitles modified after filling are protected from direct replacement. Exit filling mode to edit them in the normal workspace. A selection cannot include text already assigned to another subtitle.

Select a linked subtitle and choose Withdraw fill to clear its text and release its source. If it was modified, cleared or cannot safely be withdrawn, Unlink releases only the source and keeps the subtitle text. For a deleted cue, use Choose source text for a deleted cue in the notice, then unlink it. Filling, replacement and withdrawal support undo and redo.

### Speakers and styles

Maintain TXT speaker style mapping in project settings. For TXT such as `Alice: Hello`, map the speaker alias `Alice` to a target style. Filling removes the recognized prefix and applies that style, while keeping the working draft text intact. Project text without a speaker prefix uses the Default style. Unknown speakers, missing styles or a selection spanning different speakers produce a message; adjust the configuration or select the speakers separately. Local workspaces keep the selected text and the target subtitle's original style.

### Save and continue

Exit filling mode returns to the normal workspace while keeping filled subtitles and the TXT working draft. To choose another TXT, exit, select an empty subtitle and click New TXT draft. Confirming replacement changes the working draft without deleting filled subtitles.

Filled project subtitles still require Save project; local workspaces export a subtitle file. The TXT working draft, edits and filling progress stay in this browser's local storage. The original TXT is not uploaded or overwritten. Saving a project keeps your personal filling progress. After a refresh, eligible saved projects recover the working draft automatically; other cases use the draft recovery notice. If local saving fails, retry or keep the page open. Saving subtitles to the server does not mean the TXT working draft was saved locally.

## Reference subtitle comparison {#reference-subtitles}

If you have a downloaded SRT, such as YouTube automatic captions, use “Reference subtitles (optional, SRT)” when creating a project. You can leave it empty, then choose a file and click “Upload reference subtitles” in “Project settings → Reference subtitles”. People with “Edit project name, description and reference subtitles” permission can upload, replace or directly clear it. The organization’s dev / organizer configures that capability; everyone with project access can read references. Archived projects are read-only.

Only UTF-8 SRT (with or without BOM) is accepted, up to 1MiB, 5000 segments and 16384 characters per segment. YouTube links are not supported. Invalid files preserve the old reference and your inputs. Valid b/i/u/s tags become plain text; unknown or broken tags are rejected and HTML is never executed. Reference timestamps retain their original milliseconds.

A collapsible read-only area appears above the subtitle input when a reference exists. While paused, it shows every reference overlapping the selected subtitle’s applied interval, with one neighboring segment on each side in muted text. Unapplied time inputs do not change that interval. It follows video time during playback and the real audio clock during independent audition, then returns to the selected interval when stopped. Without a selected subtitle, it uses the video position. “No reference matches the current interval” means nearby text is context, not an exact match. Empty text is marked “(Empty segment)”. Segments are sorted by time, with source order breaking identical-time ties.

Long text scrolls inside the panel and can be selected and copied normally. The reference panel never edits formal subtitles; reference text does not enter ASS / SRT exports, QC, undo history or subtitle saves. No reference means no empty panel. After project settings save, open workspaces update on return, focus or their next status check (about 30 seconds), preserving subtitle drafts, video and history. Local workspaces do not have this feature.

### Generate empty subtitles from reference timing

When creating a project with a reference SRT and no initial ASS / SRT, optionally check “Use reference timing to create empty subtitles” (off by default). Only start/end times are copied, with the first style after template imports and empty text. The reference stays available for comparison. No extra default 0–2 second row is added. Initial subtitles take precedence; no valid intervals means an error with the form retained.

For existing projects, open “Time adjustment → Reference to empty subtitles”. Review total, available, covered and invalid counts, then choose “Generate empty subtitles”. The entire reference is considered regardless of selection or filters. Every existing applied row stays unchanged, including unsaved edits, hidden rows, empty rows and other styles. Any positive overlap with an existing row skips the entire reference interval; touching endpoints are allowed. Overlapping references in the same batch keep their independent segments. Running again adds no duplicates. Existing default rows are also preserved.

Both entries round endpoints to the nearest 10ms, with 5ms ties upward. Original or rounded zero-duration intervals are skipped; empty reference text is valid. More than 5000 resulting rows blocks the entire batch. Original reference milliseconds, order, text and version remain unchanged. Generated subtitles and references remain independent afterward.

The workspace requires a verified video and subtitle editing permission. Archived/read-only projects, busy operations and TXT filling block generation. Apply or restore time drafts, including linked boundaries, first. Reopen the dialog after document, reference or permission changes. Generation selects the earliest new row, clears filters if needed, pauses/seeks video and reveals its audio interval. Translate immediately or enter TXT filling. The batch is one undo/redo step and stays local until “Save project”. Uploading, replacing or clearing references in project settings never edits formal subtitles. Reference management and subtitle editing use separate permissions.

## QC rules and check scope {#qc-rules}

QC inspects applied subtitle text and times and reports issues; explicit repair actions let you choose changes. New projects copy the organization rules; existing projects maintain an independent configuration in project settings. Save rule edits to apply them. Restoring system defaults also requires saving. Reload QC rules appears only after a load failure or save conflict; reloading discards unsaved rule changes. Format and export safety checks always apply.

### Fixing QC matches

Repairable matches show a before/after comparison and **Fix here**. Clicking the issue text still locates its subtitle; fixing does not seek or explicitly select rows. **Fix text in bulk** appears only for actionable cleanup matches. The dialog lists only types hit by enabled rules, with occurrence counts and the number of distinct lines that will change. Cancel has no side effects; an unchanged preview cannot be applied.

The scope is the complete checked document, including filtered lines and issues beyond the first 100 displayed. Ordinary edge spaces, repeated ordinary spaces and Tab are selected by default when present. Special spaces, invisible characters, redundant breaks and mixed punctuation start unchecked. These choices do not change organization/project rules or enable disabled checks.

- Ordinary cleanup handles U+0020 only. Special spaces separate ordinary runs and remain untouched unless explicitly selected. **Special spaces** removes matched edge U+3000/U+00A0 or reduces a matched special/mixed repeated run to one ordinary space. ASS hard spaces `\h` always remain.
- Tab becomes one ordinary space first, then combines with ordinary edge/repeated cleanup only when selected and enabled. Terms and punctuation are never rematched on the output, preventing cascading replacements.
- **Redundant line breaks** is a new rule, off by default. Enable and save it in organization/project settings. It checks leading, trailing and extra consecutive explicit `\N`, `\n`, CRLF/CR/LF breaks. Repair preserves normal internal breaks, retaining the first break in a run and the exact formatting tags.
- Invisible cleanup removes only matched U+200B/U+2060/U+FEFF. Punctuation uses only the QC recommendation for that match; it preserves the existing URL, English and numeric time/ratio exceptions.

Term issues show **variant → preferred translation**, with **Replace here** and **Replace all same variant (count)**. All means only current valid QC matches with the same exact variant and unique preferred translation, excluding other aliases. Terms never enter bulk cleanup. Ambiguous translations, conflicting overlaps and unsafe tag/escape/newline replacements remain for manual review, with skipped matches explained.

Each action is one workspace edit and can be undone/redone in one step. Times, styles, raw/linked time drafts and video position remain. Selection follows the current filter: matching rows stay selected; non-active rows that stop matching leave the selection, while the active row remains temporarily visible. This prevents later bulk actions from including hidden targets. Browser drafts use the existing protection; projects still require manual Save. Success keeps the panel open and checks again in the same phase. Pre-export fixes preserve the ASS/SRT target and require **Continue exporting** before downloading. Repairs are disabled for read-only/unverified projects, TXT filling, busy/incomplete checks or stale results. Changes to text, rules, glossary or permissions require a fresh check. A full-format validation failure keeps the original document and drafts.

### Spaces, tabs and invisible characters

Leading, trailing and repeated space checks cover U+0020, U+00A0 and U+3000. Leading and trailing spaces are checked on each explicit line. Tab checks cover U+0009; invisible character checks cover only U+200B, U+2060 and U+FEFF. These checks ignore ASS tags. Explicit hard spaces (`\h`) are protected from accidental-space checks; combining characters and ZWJ/ZWNJ are not flagged as invisible characters.

### Punctuation pairs and mixed punctuation

Only configured pairs are checked, within a single cue including line breaks. Different opening and closing symbols use nesting; identical symbols must occur in pairs. A bare ASCII double quote after a digit is treated as inches, while a pending opening quote still pairs normally. Separate configured pairs with English or Chinese commas. Use two punctuation characters or symbols per pair, up to 32 pairs; different pairs cannot share symbols. Braces, backslashes and commas are excluded. Removed pairs are ignored; an empty list checks no pairs.

Mixed punctuation flags `,;:!?` next to Han text only when its fullwidth counterpart also occurs in the same cue. Cues containing `http://`, `https://` or `www.` skip both pair and mixed-punctuation checks.

### Approximate length per line

Measure each explicit line separately (ASS `\N` / `\n`, CRLF / CR / LF), including punctuation and spaces. Ignore ASS tags; `\h` counts as a halfwidth space. The default limit is 16, with fullwidth weight 1 and halfwidth weight 0.5; only values above the limit are flagged. This corresponds approximately to 16 Han characters or 32 English characters at the default weights.

Emoji count as one fullwidth grapheme. Other scripts and ambiguous-width characters use halfwidth weight; combining marks do not count separately. Length weights do not affect CPS. This is an approximation, without simulating player word wrapping; actual display width depends on font and layout.

### Gaps, overlaps and repeated text

All three checks sort cues by time and compare globally adjacent cues with the same style and valid times. They do not skip other styles to find a later cue.

- **Short adjacent same-style gap:** Finds brief blank intervals between cues that can make subtitles flash off. Checks `0 < gap < minimum gap`, with a default threshold of 100 ms; this rule is off by default. Touching, overlapping and exactly-at-threshold cues are excluded. Times use 10 ms steps.
- **Adjacent same-style overlap:** Checks simultaneous display. Both the overlap duration and its ratio to the shorter cue must exceed their thresholds, which default to 100 ms and 0.25.
- **Repeated adjacent text:** Checks whether visible subtitle text is identical. “Maximum repeat gap” only limits how close repeated text must be to be flagged; its default is 1000 ms. It is not another short-gap check. Touching cues can be flagged; overlapping cues are excluded.

### Leftover keywords and non-recommended term variants

Both use case-sensitive literal matching, without regular expressions. ASCII words use letter/digit/underscore boundaries; other text matches substrings. ASS tags are ignored.

Enter one keyword per line. Saving ignores blank lines, trims edges and removes duplicates, up to 100 items of 100 characters each. Non-recommended term variants allow up to 100 items of 200 characters each, excluding the preferred translation. Only explicitly configured variants are checked and the preferred translation is suggested; text is not replaced automatically.

## Styles and subtitle files {#styles}

**Filling TXT translations:** Use [Text filling mode](#txt-filling) to select a TXT working draft and fill selected passages into existing timed subtitles.

The Style selector applies the chosen style to all selected lines. Mixed styles are shown when the selected lines differ. Batch assignment is one Undo/Redo step and preserves unapplied time inputs. Project changes still require Save project.

**Supported subset:** Initial subtitles in new projects and the local workspace's Import ASS / SRT accept basic ASS or SRT in UTF-8 with an optional BOM, up to 1MiB and 5000 events. Other encodings are not guessed. Existing projects still cannot replace their subtitle file. ASS supports standard styles, Unicode text, commas, line breaks, whitespace escapes and bold/italic/underline/strikeout tags. Inline colors/alpha (`\c`, `\1c`…`\4c`, `\alpha`, `\1a`…`\4a`), `\an1`…`\an9` alignment, fixed `\pos(x,y)` and bare `\r` reset are also supported. Colors use BGR hex, such as red `&H0000FF&`; alpha `&H00&` is opaque and `&HFF&` transparent. Empty color/alpha parameters restore the assigned style. Each cue allows one an and one pos; coordinate magnitudes are limited to 32768. Bare r restores text styling, retains line positioning, and may be followed by further overrides. Export preserves supported content and format semantics, without promising byte-for-byte identity.

**Importing SRT:** Each block has a number, a `HH:MM:SS,mmm --> HH:MM:SS,mmm` timing line, and single-line or multiline text. Separate blocks with empty lines. LF/CRLF and no final blank line are supported. Duplicate or nonconsecutive numbers, overlaps, out-of-order events, empty text and zero duration are allowed. Empty files follow the existing empty-document behavior. Broken blocks report a location and are never skipped. Imported subtitles use the same editor, history, drafts and saving, with new-document default styles and script settings. Project creation can still explicitly import organization templates.

SRT boundaries round to the nearest 10ms, ties upward: `00:00:01,234` becomes `00:00:01,230`, and `00:00:01,235` becomes `00:00:01,240`. Each boundary moves by at most 5ms. Very short cues may become zero duration and are not lengthened. Original times must already be ordered and no greater than `09:59:59,990`.

Properly paired, attribute-free `b/i/u/s` tags keep basic formatting. Explicit semicolon-terminated entities decode once: `&amp;` means `&`, and `&lt;b&gt;` means literal `<b>`. Unknown or broken tags, literal braces and literal backslashes cannot currently be represented losslessly. They reject the entire file instead of being removed or interpreted as ASS commands. Keep the original and a separate compatible copy.

**Exporting SRT:** Choose .srt from the Export dropdown, review the format limitations and any issues in the existing QC panel, then Continue exporting SRT. The download includes unsaved text and applied times. It does not apply time drafts, save the project or change its ASS document. Events stay in document order with continuous numbering, three-digit milliseconds, UTF-8 and LF. Empty text, zero duration and b/i/u/s are retained; fonts, colors, transparency, positioning, layers, comments and script metadata are omitted. Transparent text becomes visible; basic formatting after bare r returns to the assigned style. ASS soft breaks become line breaks and nonbreaking spaces are preserved. Leading, trailing or consecutive text breaks and standalone timing-like text lines are rejected explicitly; use ASS to keep them. Leave-page and local-draft backups always remain ASS.

**When import is rejected:** Drawings, animation, karaoke, local font/size or border/shadow overrides, named `\rStyle` resets, attachments and unsupported fields or tags reject the whole import. Keep the original; save a separate compatible copy in Aegisub. Do not overwrite your typeset original to make it importable. Text cursor splitting is stricter: lines with ASS tags or backslash escapes (including line breaks) cannot currently be split.

Rejected ASS files show a compatibility report below the file field or in the local workspace. It lists source line numbers, rejected tags or fields and their reasons, plus event numbers, Dialogue/Comment type, times and styles where available. Event numbers include comments in file order; they differ from the editor's time-sorted row numbers. Fix a copy in an external tool and choose it again; for example, change the invalid `\b2` parameter to a supported `\b0` or `\b1`. Reports show up to 200 issues and explicitly identify truncation. A broken record can hide other problems in that record, so check again after fixing it. Reports never rewrite the original.

After editing, wait for “Local draft saved.” Open the same workspace with the same browser and account after a refresh or tab closure, then select “Restore draft.” You can restore subtitles before verifying the video. If the server version has changed, “Export draft ASS” downloads the applied subtitles. Any unapplied times appear in the draft notice. “Use server version” or “Use original version” closes the notice, and “View local drafts” opens it again. “Discard draft” deletes that draft. Clearing site data also deletes local drafts.

**QC and saving:** QC checks applied subtitle times, not unapplied time inputs. Editing invalidates a previous report; run the check again. Errors block export; warnings remain reviewable. With unapplied times, ASS export opens the QC panel even if the check finds no issues. Export and Save project use only applied times. If another operation changed the project, your local input is kept. Export a backup before discarding or reloading. A safe merge of remote style definitions can happen on explicit Save when subtitles on the server have not changed; it does not replace your video or history.

**Splitting and saving:** Smart, text-cursor, empty-line playhead and frame splits are local edits. Click Save project to persist them. Splitting neither submits other unsaved edits nor advances the saved revision. Undo/redo changes the working copy. Export files from a local workspace; downloading keeps the local recovery copy.

**Smart split:** Place the text caret and locate the playhead in either order, then press Ctrl+Enter (Cmd+Enter on macOS). Rebind or clear it in personal settings. Strictly empty text needs only an interior playhead; nonempty text requires both a valid collapsed caret and an interior playhead, without estimated-time fallback. Audio audition uses its independent red-line position; video uses its live time. The command uses valid displayed time inputs on the 10ms grid and keeps invalid drafts intact. Success selects the second line, restores a nonempty text caret to its beginning and leaves the playhead at the cut for continued splitting. Plain text and explicit line breaks are supported; exactly one adjacent separator is removed, preserving other text and whitespace. Both sides must contain non-whitespace text. Selections, grapheme interiors, ASS override blocks and other escapes are rejected. The old cursor split still estimates time by text length; the old playhead split still accepts empty lines only. Both keep the first line selected.

## Acknowledgements {#acknowledgement}

CueRelay's own code is licensed under GPL-3.0-only. Its workflow references Aegisub; subtitle preview, audio processing and fonts use third-party open-source components under their respective licenses.

[Open-source licenses and corresponding source](/open-source/index.en.html) provides the full notices, font licenses and source downloads for this build.

Contact the developer with questions or suggestions.

### Timing post-processing

Open **Time adjustment** in the subtitle header and select **Apply timing rules**. Each tab applies independently. Switching tabs leaves subtitles unchanged and resets the form you leave. The default scope is selected subtitles; an empty selection never falls back to the whole document. Choose all explicitly to include filtered-out lines. Apply or restore pending time drafts, including linked boundaries, first. This tool is unavailable during TXT filling.

Rules run in this fixed order, independently enabled. Each opening enables only Close short gaps:

1. Fix slight overlaps: maximum 50ms inclusive; shorten the preceding end only for a simple crossing. Complex overlaps and shortening below the project QC minimum duration (500ms locally) are safely skipped.
2. Extend subtitle times: start 100ms earlier, end 200ms later. Insufficient free space is divided proportionally to both requests on the 10ms grid. Joined or overlapping boundaries are not pushed inward.
3. Close short gaps: default threshold 100ms, strictly 0 < gap < threshold. Only extend the preceding end; keep the following start fixed.
4. Snap to encoding keyframes: separate start earlier/later defaults of 80/80ms and end earlier/later defaults of 120/120ms. Each direction can be zero. Choose the nearest frame, earlier on ties, then align to 10ms. Unavailable or pending indexes disable this rule. Encoding keyframes are not necessarily scene cuts.

Each style_id is processed independently in full stable time order. Interleaved styles do not interrupt adjacency. Unselected lines remain fixed boundaries. Shared boundaries move together only when both lines are selected and both directional ranges allow it, preserving joins. Zero-duration lines, complex overlaps and unsafe adjustments are skipped. Enabled rules require nonnegative integer milliseconds on the 10ms grid, with errors beside each field. Disabled rules retain their inputs and validate again when enabled.

Preview always recomputes from the applied snapshot captured on opening, without accumulation or document changes. It shows distinct changed lines and rule counts; expandable details show original full time-list line numbers, original/new times for changed endpoints and reasons. Skip counts include protected lines in scope and blocked adjustments involving the scope, and may refer to the same line. Pairs entirely outside the scope are excluded. Content scrolls while the changed-line count and Apply/Cancel stay visible. Cancel has no effect. Invalid or unchanged previews cannot apply. Apply is one undoable batch, preserving selection and playback position. Projects still require **Save project**.
