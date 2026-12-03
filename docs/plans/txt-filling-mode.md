# TXT 填轴模式执行记录

单次撤回及已修改、已删除字幕的来源解绑见[撤回分配实施记录](txt-filling-release.md)。

后续 G 规则已增量更新：本工作稿可信且未修改的已填字幕允许安全重新分配；旧节中的「一律不覆盖」是当时验证结果。当前契约与新证据见 [安全覆盖记录](txt-filling-safe-replacement.md)。

首轮的固定多选范围已由末节「当前选行与手动切换目标」替代。当前行为：进入时采用当前选中行，成功后进入后续空行，模式内可点字幕表换目标，保留同一 TXT 和已填记录。

## 已确认边界

仅向用户选定、按表格时间顺序排列的已有空字幕填正文；不创建行、不应用时间草稿。TXT 原文和工作稿仅进入既有账号/组织/项目/标签页隔离的 IndexedDB 草稿，不上传源文件。服务器仍采用显式整文档 revision 保存，不实现租约或自动合并。

## 实施顺序

1. contracts 定义本机工作稿，subtitle-model 提供目标校验、片段编辑、准备一次填入、关联变化与遗漏正文投影。
2. 把工作稿纳入 EditState 与 DraftContent，确保填入和 undo/redo 原子一致；保存项目后继续保留 TXT 恢复材料。
3. 独立填轴控制器和面板接管音频图形区域；试听资源留在原模块。选择状态 Space/G 固定模式命令，普通个人绑定只在模式外执行；编辑状态使用原生 textarea/IME。
4. 单元、真实浏览器、宽窄布局、构建和依赖边界检查；同步模块说明和验证证据。

## 安全规则与取舍

- 任意连续选区可填；按后续用户要求已允许跨 CRLF/CR/LF，填入时保留为 ASS `\N` 字幕换行，不能跨其他字幕的已填片段。首版不做角色自动映射；2026-12-03 项目模式已扩展，现行行为见 [角色映射](txt-speaker-rules.md)，本地工作区继续保留原行为。
- 点击或选中未填片段后 Tab 编辑该片段，保护已填片段身份；Tab/Esc/离焦结束，保留改写。双击仅进行原生文本选择。源编辑与填入是不同历史步骤。
- 阅读定位只从本次选区末尾向后找正文，标点/空白不计遗漏；前面漏选正文仍单独显示。
- 刷新后的恢复沿用现有草稿候选、revision 检查与认领流程，不绕过冲突保护。

## 验证

2026-12-02 已完成实现、验证与文档同步。无提交、发布或后端变更；保留任务开始时四个文件中已有的 placeholder 移除改动。

- `npm test --prefix frontend -- --run src`：72 个文件、640 项测试通过。新增纯模型/历史用例覆盖三次拆选、标点保留、ID/顺序/字段不变、Unicode 与前后改写、非法/已填/跨段落选区、非空/删除/变时目标、关联变化、填入撤销重做、原生文本撤销回到原值，以及恢复材料校验。autosave 专项覆盖源稿独立修改和保存后 revision 更新仍保留 TXT。
- `npm run build --prefix frontend`：i18n（1020 项）、TypeScript 与 Vite 构建通过；保留现有大 JS chunk 提醒。最终构建日志 `/tmp/cuerelay-txt-filling-build-final.log`。
- `TXT_FILLING_URL=http://127.0.0.1:5297 npm run test:txt-filling --prefix frontend`：实际 Chrome + Python ASS codec + 带音轨合成媒体 + IndexedDB/Web Locks，通过全部专项。三次真实鼠标拖选、完整正文及标点、单步历史/原生 textarea undo、已填区保护、emoji、反向及跨高亮节点选区、中文 IME 合成事件、编辑状态 Space/G/Enter/Esc、长按、源稿替换与撤销均已执行。
- 同一专项还验证：波形移除后真实 Web Audio 仍试听已应用区间（无效时间草稿仍保留）、前进不自动播放；显式项目保存不包含 TXT 字段且本机原文/进度保留；正常编辑后来源提示变化；刷新恢复与关闭标签页后认领；账号切换、活动标签页独立记录；注入本机写入失败后的可见反馈/重试；取消、撤权、隐藏的迟到验证不能接纳；ASS 校验失败原子保留；长文定位、遗漏正文及手动阅读位置恢复。
- 1440×760 / 800×760 布局边界及退出控件可达性检查通过，已人工查看两张最终截图。最终证据目录 `/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-txt-filling-K6Bqwo`。窄屏图为完整页面，页面会按既有窄屏工作区布局延伸；TXT 自身内部滚动，关键操作不被遮挡。
- `TXT_TRANSLATIONS_URL=http://127.0.0.1:5297 node frontend/browser-tests/txt-translations.mjs`：既有 TXT 精确映射、取消/撤权、保存与中英/伪本地化弹窗回归通过，证据目录 `/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-txt-translations-V4FvCo`。
- `git diff --check` 通过。遍历 192 个生产 TS/TSX 文件的相对导入未发现循环；新模型只依赖 contracts/cue-order，草稿结构校验只依赖 contracts，未引入 media 到填轴业务的反向依赖。

## 恢复与交互决策

填轴目标进度独立于普通选行：表格高亮当前目标，退出恢复原多选和原选行的时间输入，避免把未应用草稿错误地附到下一条。模式内隐藏普通字幕输入区，防止时间/正文误触；试听 hook 不随音频图形卸载。一次填入只在准备/完整 ASS 校验期间暂停修改，不长期冻结目标范围。

源稿和字幕共享 EditState，但源片段编辑保持原生 textarea 行为，不采用普通字幕 textarea 遇到 native history 就重置整份工作区历史的策略；本模式原生 undo 只改变未填片段，并通过值相等检查让回到原值的输入组自然消除，既有填入历史保留。手动滚动是 navigate 状态，不增加一个撤销步骤；分配操作的前后状态仍完整包含来源和进度。

TXT 写入失败时显示重试并纳入既有离页保护；正常退出模式不会触发完成确认。首次读取、换稿和填入的异步结果都检查同一工作区/可用性代次，旧响应不写入新的状态。恢复仍经已有候选和 revision 检查；项目保存只是字幕服务器保存，不表示 TXT 上传或共享。

## 实际限制

- 验收使用真实浏览器与媒体/存储，身份/项目 HTTP 为隔离夹具；没有宣称真实多人保存自动合并。整文档 revision 冲突契约不变，行级租约/WS 未实现。
- 没有自动化操作 OS 文件选择器或真实中文输入法候选窗口；IME 使用真实浏览器的合成 composition/keyboard 事件检查门禁，原生输入法仍需人工补验。
- 浏览器清站点数据和异常退出前未完成的 IndexedDB 事务仍可能丢失本机材料。刷新后的恢复栈重新建立；撤销历史不跨刷新保存。
- 截图与运行日志在本机临时目录，清理后可使用上述命令重建。架构复核未发现需要扩大本轮范围的额外模块调整。

## 当前选行与手动切换目标（2026-12-02，用户追加要求）

执行计划：解除首次多选范围限制。进入时从普通工作区当前选中行开始，成功后按表格时间顺序找后续空行；模式内单击字幕表直接切换目标，不重新加载 TXT，不清除已填记录。已有文字/已关联但清空的行不能覆盖。将完成数量与当前目标分开，旧工作稿仍可读取；同步模型、历史、恢复校验和 UI，补充旧单行稿重进、跳前/跳后、非空保护及撤销/恢复测试。原始时间草稿继续保持配对。


追加要求已完成：`contracts/txt-filling` 用可选 currentTarget 区分旧固定范围与新目标导航；原 targetIndex 保持为已分配数量，存储版本兼容。纯模型 retargetTxtFilling 在重进/手动选择时保留原文、片段、已填关系及已删除行快照。UI 不再显示固定分母，显示已填条数与当前表格行号。普通时间输入仍与原选行配对，模式目标切换不产生一次额外撤销，也不覆盖任何已有正文。

本轮验证：

- `npm test --prefix frontend -- --run src`：72 文件、644 测试通过；新增覆盖当前行起填/后续空行、旧单行工作稿保留源稿重绑、前后跳转与原子历史、非空/清空已关联/删除字幕保护及恢复校验。
- `npm run build --prefix frontend`：i18n、TypeScript、生产构建通过，日志 `/tmp/cuerelay-txt-target-build.log`，仍有原有大 chunk 提醒。
- 真实 Chrome 专项全部断言通过，包含在 IndexedDB 构造旧版「只含末行」工作稿后刷新恢复，再选前面空行继续、前面已有完成字幕、跳到末尾再返回开头、已有正文拒绝覆盖、当前目标/来源同步撤销重做和刷新恢复。Chrome 退出后残留两个传输管道，检查已无浏览器子进程后关闭管道完成清理；没有改动产品代码来规避测试。
- `BROWSER_TEST_CHANNEL=bundled TXT_FILLING_URL=http://127.0.0.1:5297 npm run test:txt-filling --prefix frontend`：所有同样的专项通过，浏览器正常关闭且退出码 0；包括真实音频、持久化/权限竞态等首轮回归。证据目录 `/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-txt-filling-0yabyS`（以命令最终打印路径为准）。Chrome 截图目录 `/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-txt-filling-Xbga8o`，已查看 navigation-1440.png / navigation-800.png，当前行提示、表格高亮及切换操作可达。
- 测试夹具的延迟校验请求新增明确超时，避免请求未发出时无限等待。无额外产品控件、后端协议、服务器字段或锁。实际系统输入法的人工补验边界与前轮相同。


## 已有文字字幕试听修复（2026-12-02）

原因：Space 错用 G 的 currentTxtTarget 写入门禁，非空/已有来源记录的行都无法试听。修复将只读 txtAuditionTarget 与写入校验分开：Space 读取稳定 ID 对应的最新已应用区间，G 继续检查快照时间、空白和来源关联。无需新增 UI 控件或存储字段，失败文案明确说明可按空格试听。验证：TypeScript、i18n 和 72 文件 / 646 项单元测试通过；真实 Chromium 音轨回归确认选中既有非空行、以及本 TXT 已填行时 Space 均能实际播放，同时 G 拒绝覆盖且进度仍为一次填入。专项整体通过、浏览器正常关闭，证据目录 `/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-txt-filling-uxzmuq`。`git diff --check` 通过。

## Tab 切换编辑（2026-12-02，用户追加要求）

已移除双击编辑入口，双击恢复原生选词。点击/选中同一未填片段后，在文本区内按 Tab 进入原生 textarea，再按 Tab/Esc 返回选择状态与 Space/G 命令；已填与跨片段选区不能进入编辑。焦点交接在面板完成，DOM 选区读写及 CRLF/LF 偏移转换归 txt-filling-selection，控制器仍拥有编辑状态与可用性门禁。切换保留光标、正反选区和滚动，不新增历史或保存字段；离焦不抢回焦点，Shift+Tab/其它控件保持原生导航。编辑期间的阅读标记更新只更新记录，不在返回选择时重新触发自动滚动。

验证：

- 相关五个测试文件共 70 项通过：txt-filling-selection、subtitle-model/txt-filling、workspace-drafts/autosave、edit-history、timing-shortcuts；新增混合 CRLF/CR/LF 与 emoji 的 UTF-16 偏移往返测试。
- `npm run build --prefix frontend` 通过 i18n（1023 项）、TypeScript 和生产构建；日志 `/tmp/cuerelay-txt-tab-build.log`。仍有已有的大 chunk 提示。
- `BROWSER_TEST_CHANNEL=bundled TXT_FILLING_URL=http://127.0.0.1:5297 npm run test:txt-filling --prefix frontend` 整体通过，浏览器退出码 0。新增实际键盘断言覆盖双击选词、Tab/Esc、反向/折叠选区、emoji、CRLF 文件保持原文且返回后直接 G、已填/跨片段保护、长按/IME 门禁、Shift+Tab/工具栏导航、离焦不抢焦点、真实音频存在时 Space/G 仅输入，以及编辑阅读标记所在片段后的手动滚动保持；保留全部填入/历史/恢复/试听/权限竞态回归。
- 最终浏览器证据目录 `/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-txt-filling-FUmKVz`。宽窄布局检查通过，同文案的窄屏截图已查看，提示和退出按钮正常可见；未新增控件。真实 OS 中文输入法候选窗仍需人工验证，自动化只用 composition/keyboard 合成事件检查门禁。
- `git diff --check` 通过；检查 192 个生产 TS/TSX 文件的相对导入，无循环。新依赖仅为面板到已有同层选区辅助文件，无模块边界变化，也未发现需要扩大范围的架构调整。


## 跨 TXT 换行填入（2026-12-02）

按用户要求移除一次填入的段落限制，并保留为字幕换行。CRLF/CR/LF 统一转为 ASS `\N`；原始来源、片段偏移与高亮保留原文。contracts/txt-filling 共享转换规则供纯模型和恢复验证使用，分配正文记录实际字幕正文；旧单行记录兼容，无新增字段。已填区保护、可信替换和一次历史接纳保持原规则，清理不再使用的段落错误及双语文案。

验证：
- 定向 Vitest：txt-filling、txt-filling-selection、autosave 共 3 个文件、35 项通过，覆盖三种换行、连续空行、emoji、原文/元数据保持、恢复结构、撤销重做、重复分配和跨行替换。
- `npm run typecheck --prefix frontend` 与 i18n 校验通过；`git diff --check` 通过。新增依赖仅向下指向无依赖的 contracts，无循环或模块边界变化。
- `BROWSER_TEST_CHANNEL=bundled TXT_FILLING_URL=http://127.0.0.1:5297 npm run test:txt-filling --prefix frontend` 退出 0：新增 LF 填入、CRLF 扩选替换、IndexedDB 刷新恢复后再替换，保留原有完整专项。使用真实 ASS codec；证据目录 `/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-txt-filling-kZdmXu`。
