"""Physical KeyboardEvent.code bindings; shared defaults are the sole authority."""
from message_contracts import localized
import json
import re
from pathlib import Path
from django.core.exceptions import ValidationError

DEFAULTS = json.loads((Path(__file__).resolve().parents[2] / 'shared/timing-shortcuts.json').read_text())
# Ctrl/Meta deletion aliases are supported only for the delete-row action.
BINDING = re.compile(r'^(Key[A-Z]|Digit[0-9]|Enter|NumpadEnter|Space|Shift\+(Key[A-Z]|Digit[0-9]|Space))$')
DELETION_BINDING = re.compile(r'^(Ctrl|Meta)\+(Delete|Backspace)$')


LINE_ACTIONS = {'insert-before', 'insert-after', 'insert-video-before', 'insert-video-after',
                'duplicate-lines', 'split-frame-before', 'split-frame-after',
                'cut-lines', 'copy-lines', 'paste-lines', 'paste-lines-over'}

EDITING_ACTIONS = {'set-start-playhead', 'set-end-playhead', 'split-playhead', 'split-text', 'smart-split', 'undo', 'redo'} | LINE_ACTIONS
EDITING_BINDING = re.compile(r'^(Ctrl\+)?(Meta\+)?(Alt\+)?(Shift\+)?(Key[A-Z]|Digit[0-9]|Enter|NumpadEnter|Space)$')


def validate_overrides(value):
    if not isinstance(value, dict) or set(value) - DEFAULTS.keys():
        raise ValidationError(localized('server.unknownShortcutAction', '未知快捷键动作。', {}))
    normalized = {}
    for action, bindings in value.items():
        if not isinstance(bindings, list) or len(bindings) > 4:
            raise ValidationError(localized('server.eachActionAccepts04BindingsAnEmptyList', '每个动作接受 0–4 个绑定；空列表表示禁用。', {}))
        if action == 'toggle-text-focus':
            if len(bindings) != 1 or bindings[0] not in DEFAULTS[action]['allowed_bindings']:
                raise ValidationError(localized('server.subtitleInputFocusCanOnlyUseTabOrCtrl', '字幕输入焦点切换只能选择 Tab 或 Ctrl+Space。', {}))
        for binding in bindings:
            if not isinstance(binding, str) or not (action == 'toggle-text-focus' or BINDING.fullmatch(binding) or action == 'delete-row' and DELETION_BINDING.fullmatch(binding) or action in EDITING_ACTIONS and EDITING_BINDING.fullmatch(binding)):
                raise ValidationError(localized('server.invalidShortcutFormatUseEnglishCommasToSeparateBindings', '快捷键格式不正确。请使用英文逗号（,）分隔多个绑定，不能使用中文逗号（，）；检查键码（key）及大小写，例如 KeyG、Digit1、Shift+KeyT。也可使用“录制”按钮；仍无法录入请联系 dev。', {}))
        if bindings != DEFAULTS[action]['bindings']:
            normalized[action] = bindings
    explicit = {binding for bindings in value.values() for binding in bindings}
    used = set()
    for action, default in DEFAULTS.items():
        for binding in effective_bindings(action, value, explicit):
            if binding in used:
                raise ValidationError(localized('server.shortcutConflictValue', '快捷键冲突：{{v0}}', {'v0': binding}))
            used.add(binding)
    return normalized


def effective_bindings(action, overrides, explicit=None):
    """Old explicit bindings take precedence over new command defaults."""
    bindings = overrides.get(action, DEFAULTS[action]['bindings'])
    if action in {'smart-split', 'slow-selection', 'loop-selection', 'undo', 'redo'} | LINE_ACTIONS and action not in overrides:
        explicit = explicit if explicit is not None else {binding for values in overrides.values() for binding in values}
        return [binding for binding in bindings if binding not in explicit]
    return bindings
