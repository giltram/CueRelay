# 填轴工作区 Tab 切换（2026-12-03）

用户确认：Tab 在填轴工作区切换 TXT 选择/编辑，不再依赖 TXT 焦点和浏览器选区；其他输入控件、弹窗及 IME 保留原行为。

## 实现与边界

- EditorWorkbench 沿用唯一 window 键盘监听器，只在当前 main 或页面背景聚焦、可见/可编辑/无忙碌或模态阻塞且非全屏时，先调用 TxtFillingPanel 的显式 keydown handle。普通模式字幕焦点快捷键不变。
- use-txt-filling-editor 拥有瞬时目标与 DOM 交接。最近点击/编辑的未填片段优先；G 后 reading 变化使旧目标失效，继而选 reading 或首个未填片段。稿件 ID 隔离换稿，undo/redo 重新验证片段身份。选区只用于保留光标/方向，不再是进入编辑的必要条件。
- 已填文字永不可编辑；跨片段选区回到明确的未填目标。没有未填片段时提示。Shift+Tab、其他输入框/下拉框/contenteditable、弹窗、组词和按键长按保留门禁。
- use-txt-filling 保留模式/编辑状态及最终可用性检查；不改变 fill 候选验证、保存协议或历史语义。切换不写历史/草稿，源改写仍走既有 edit/update。
- 依赖单向：EditorWorkbench → TxtFillingPanel → use-txt-filling-editor → txt-filling-selection → contracts。无新全局监听器、持久字段或底层反向依赖。

## 验证

- 类型检查通过。
- 5 个相关 Vitest 文件、101 项测试通过：txt-filling-selection、txt-filling、autosave、edit-history、timing-shortcuts。
- 完整 `BROWSER_TEST_CHANNEL=bundled TXT_FILLING_URL=http://127.0.0.1:5297 npm run test:txt-filling --prefix frontend` 通过，退出码 0。覆盖新增默认/跟随/点击记忆、body/main/按钮/字幕表焦点、已填与跨片段选区、原生输入/select/contenteditable/dialog/IME/Shift+Tab、无未填文字提示；原有填入/历史/草稿/保存/权限竞态也通过。输入框/contenteditable/dialog 为测试注入，真实 OS 中文输入法仍需人工验证。
- 浏览器证据：`/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-txt-filling-7RwOd4`，含宽窄布局截图。
- 首轮回归定位到字幕表点击后的 TXT 焦点被 main 点击处理覆盖；修正为填轴模式普通鼠标操作回 TXT 后，完整重跑通过。
- 最终生产构建通过（i18n:check、tsc、Vite）；保留已有单包大于 500 kB 的构建提示。已查看 800px 布局截图，新增提示正常换行。无新增库依赖或循环，模块边界通过直接 imports 与类型检查核对。
