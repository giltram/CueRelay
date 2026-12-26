# 工作区编辑状态与历史

## 循环试听

共享快捷键 `loop-selection` 默认 Shift+Space：按当前时间草稿开始独立音频循环试听，再按一次同步停止，准备阶段也可取消。循环状态只归媒体控制器，EditorWorkbench 不持有重播定时器或播放状态副本；Space / S 仍单次试听并替换循环。输入焦点、IME、长按和工作区门禁沿用 timingShortcut；个人设置可改绑或禁用，旧显式绑定优先于新默认。普通播放、定位、换行及媒体生命周期沿原 cancelAudition 路径停止。回归见 timing-shortcuts / audition-controller 单元测试及 browser-tests/audio-audition.mjs。

2026-12-19 验证：相关 5 个前端测试文件共 97 项、后端 accounts.test_shortcuts 7 项及 npm run build 通过。真实 Chrome 的 npm run test:audio-audition 全部断言通过并打印 PASS（含循环多轮、再次停止、长按过滤、输入框保护、单次替换、视频位置与字幕不变）；浏览器关闭后 Node 进程仍未退出，已手动终止残留进程。未引入模块导入关系，依赖方向保持不变。

## 相邻边界联动

`EditorWorkbench → linked-boundaries → {line-selection, media/playback, subtitle-model/timing, contracts}` 冻结拖动开始时的已选重合端点，保留原 ASS 事件顺序。当前行继续用原始 startText/endText；其他行的可选 `EditState.linkedTiming` 保存完整未应用时间，没有永久绑定。后续普通编辑只改当前端点；再次联动按最新草稿匹配，切换活动行通过 withSelection 清除整组草稿。

`previewDocument` 为音频及 ASS 预览提供完整有效投影，不写回文档；任一区间非法则使用原文档并沿用原错误提示。`commitTiming` 先确定原时间排序下的下一行，再校验/应用全部草稿，返回下一行的新时间，避免联动后的旧对象覆盖时间输入。G / Enter 的文档、下一行和草稿清理共用一步历史；拆分沿用原“先应用所见时间”的契约，包含联动草稿。普通保存/导出仍只使用已应用文档。

联动草稿随原 IndexedDB 记录 timing 的可选字段保存；`workspaceChanges` 也保护仅剩其他行草稿的情况。恢复不需要恢复多选，G / Enter 直接应用。旧记录缺少字段时行为不变，无服务器 API、字幕 DTO 或 revision 改动。时间轴只报告意图和生命周期，不拥有历史。纯回归：`linked-boundaries.test.ts`；真实浏览器：`npm run test:linked-boundaries`。

## 表头筛选与条件选择（2026-12-05）

`EditorWorkbench → use-cue-filters → {cue-filters, line-selection}` 仅拥有当前实例的临时筛选状态；`CueTable → {CueColumnFilter, use-cue-search, use-cue-window}` 消费投影。纯 `cue-filters` 复用 `cue-search.projectCueText/foldEnglish` 和 `subtitle-model/cue-order`，不读取媒体、持久化或历史。样式按稳定 ID 同列 OR，正文的字面包含与空/非空 AND，跨列 AND。样式 `null` 为不限，`[]` 明确零结果；显式全选只选当前所有 ID，清除此列才恢复不限。样式名搜索只改变选项展示。

投影分开返回完整时间序号、真实匹配集合和展示集合。原 ASS 事件顺序不变，行号取完整时间列表（时间编辑后的排序仍沿用原契约）。当前活动行即使不匹配也暂留，行内与提示区明确标记，不计入匹配数量或查找范围；离开活动行后移除。筛选自身不 seek、不写文档、不创建历史步骤，也不触碰当前时间草稿、活动行或焦点。其他隐藏行从批量选择移除，锚点失效回到活动行；因此保留的活动行仍遵守既有活动行属于选择的契约，不会留下隐藏的批量目标。

“选择这 N 行”使用完整匹配 ID，包含虚拟窗口未挂载行，排除暂留行；不由条件更改自动触发。保留仍匹配的活动行及其原始时间输入，否则沿用显式换行的时间输入初始化规则，播放位置保持。Shift 按展示行连选，已有样式、平移、复制/删除等命令仍消费工作区完整选择。清除筛选保留选择和草稿。修改造成非活动选中行不再匹配时，同样去掉隐藏选择。

查找只接收真实匹配 cues；计数、定位、单次和全部替换均限定于此。`ReplaceCueRequest.scopeCueIds` 在点击替换时冻结 ID；`cue-replacement` 在完整文档上只转换这些目标，保留全部未命中事件和原顺序，异步完整 ASS 校验与快照/权限门禁不变。替换后结果可缩小，不会继续扩大批次。没有筛选时保留原全文查找/替换行为。保存、普通 ASS/SRT 导出、QC、预览、撤销和草稿始终接收完整文档，不接收展示投影。

QC 等外部定位、G/Enter、插入/删除、撤销/恢复沿用完整文档目标；新活动目标被隐藏时自动清除筛选并显示说明，通过既有 reveal 使其可见，不悄悄跳过行。当前活动 ID 没变而正文不匹配时仍暂留。进入 TXT 填轴（包括选文件阶段）清除筛选，模式内禁用筛选，以免把个人填轴目标范围误当作匹配列表。初始工作位置恢复发生在未筛选的新实例。工作区隐藏/恢复可保留条件；项目实例替换/刷新初始不限。条件不进入服务器快照、revision、撤销、IndexedDB 或个人草稿。

`CueColumnFilter` 用原生 top-layer popover 处理 Escape/外部关闭，位置随窗口/内部滚动调整并限制在视口内；条件即时生效、关闭不清除。表头按钮紧随列名，列宽手柄仍占列右边缘；已有表头/表体水平滚动同步与 QC/术语组合不变。活动图标另有勾号和可访问名称，不单靠颜色。正文按原英文折叠规则匹配，无正则。

测试：`cue-filters.test.ts`、`npm run test:cue-filters`。执行命令、浏览器截图、与 HEAD 对照的既有失败及限制见 [实施记录](../../../docs/plans/cue-column-filters.md)。

顶栏不再提供常驻「重新加载项目」，EditorWorkbench 不接收 onReload；底层 `useWorkspace.reload` 保留在 app-workspace，入口与未保存保护约定见 [项目重载入口约定](../app-workspace/README.md#项目重载入口约定2026-12-03)。

## 项目工作位置恢复（2026-12-04）

`EditorWorkbench → {project-position-storage, use-project-position}` 记住当前浏览器的个人工作位置，key 按账号、组织、项目、视频 SHA-256 和大小隔离。localStorage 仅保存活动行稳定 ID（或明确无选择）与视频毫秒位置，不依赖字幕 revision，不进入字幕 DTO、草稿、撤销栈或服务器保存。普通本地工作区不持久化；不同标签页不主动同步，最后写入的位置供下次打开使用。存储不可用时不阻断本次工作，清理站点数据会清除记忆。

新实例同步读取位置，以现存 cue 初始化既有编辑状态、单选/锚点及已应用时间输入，并通过 CueTable 原有 reveal 接口显示目标。原行已删除则清空选择，不按行号猜测；没有记录时保留新项目 initialSelectedCueId 约定。TXT 模式记住当前可见目标，但重新打开仍是普通模式，不自动进入填轴。选行初始化不执行表格点击操作，因此不会把播放位置改成行入点。初始化本身不产生未保存修改或撤销步骤。

`use-project-position → {project-position-storage, media/playback, React}` 只编排持久化和一次定位；选行仍归 use-edit-history，播放器仍归 media。视频通过完整校验且元数据就绪后，以实际时长限制保存的位置、定位并保持暂停；授权/选片等待期间保留原位置，不用未加载的零时钟覆盖。选行即时写入，播放更新每秒最多一次，暂停/定位完成、隐藏页面、离页和实例销毁时尽力立即写入；媒体清理后的零时钟不回写。异常退出可能丢失最后一秒尚未写入的进度。身份或访问失效后停止记录，不把旧状态写到其他范围。

验证：`project-position-storage.test.ts` 覆盖范围隔离、损坏/越界数据及存储拒绝；`npm run test:video-restore` 组合 `browser-tests/project-position-checks.mjs`，使用真实 Chrome、300 行窗口化表格、合成视频与隔离 HTTP，覆盖授权前恢复选行、独立播放时钟、播放中刷新后暂停、版本/排序变化、项目隔离、返回、行删除、实际时长限制、无选择及损坏记录。

2026-12-04 实测：`npm test -- --run --exclude 'platform-tests/**'` 的 82 文件 / 761 测试、`npm run build`（含类型及双语资源检查）、完整 `npm run test:video-restore` 均通过；浏览器还检查恢复不产生未保存确认、QC 开关不重新执行初始滚动。对变更入口可达的 154 个前端模块检查静态相对导入，无循环，新增模块依赖符合上述方向。默认 `npm test -- --run` 仍会误收集 3 个需要 Django 夹具的 platform-tests 文件，实际单元命令沿用 [测试运行手册](../../../docs/testing.md) 的排除方式，未修改无关配置。

## 已保存项目的 TXT 恢复（2026-12-03）

项目保存继续保留个人 TXT。`workspace-changes.isSavedTxtDraft` 要求存在 TXT、无时间草稿、baseRevision 和完整字幕均与已加载服务器基准一致。`use-workspace-draft` 初始化时仅对唯一可恢复候选重新查询 revision，并通过既有来源标签页锁和 IndexedDB 精确认领；EditorWorkbench 只向未修改、可访问且可见的项目提供接纳接口。等待期间保持 autosave 工作，新编辑/选行/隐藏/权限变化阻止迟到接纳。成功只为当前 EditState 添加 TXT 并建立恢复基线，不修改字幕、选行或时间，不打开模式，也不重复新建记录。用户再进入填轴时，普通选行优先；没有选行则沿用仍存在的 TXT 当前目标，不要求刷新后再手动定位一次。

未保存修改、版本冲突、多个候选、查询失败与本地工作区仍使用显式恢复入口；提示区区分未保存修改、本机填轴进度及冲突草稿。没有新增控件、存储字段或服务器接口。浏览器回归 `npm run test:saved-txt-recovery` 与原填轴专项共享 `browser-tests/txt-filling-fixture.mjs` 的实际 App/codec/媒体/IndexedDB 夹具。边界和验证见 [实施记录](../../../docs/plans/saved-txt-recovery.md)。

## 新项目默认行（2026-11-30）

未附初始字幕的新项目由 projects.create_project 原子保存一条 0–2 秒空字幕，样式为项目第一项。app-workspace.adoptCreated → App → EditorWorkbench 仅通过 initialSelectedCueId 请求初始选中第一行，并同步单选/锚点/时间输入；默认行属于服务器保存基准，不增加编辑历史、不产生未保存标记或本机草稿。初始化参数仅用于新实例，后续选择与草稿恢复仍归 use-edit-history。

G/Enter 的 commitTiming 连续提交逻辑保持：写回当前行，末尾新增并选中下一条；新项目首次按 G 从一条变两条。导入文档、已有项目、删空和格式层空文档不补行。验证：backend/projects/tests.py、npm run test:workspace-navigation；真库创建流程断言同时维护于 browser-tests/project-form.mjs。

2026-11-30 实测通过：typecheck、43 项相关单元测试、69 项 projects 后端测试、完整 workspace-navigation 浏览器夹具，以及真库 test_project_create_empty / test_project_create_ass / test_reference_creation 三项端到端场景。测试使用独立临时 PostgreSQL，不访问开发数据库。

## 项目视频分栏记忆（2026-11-29）

`EditorWorkbench → workbench-layout-storage → contracts/projects` 构造账号、组织、项目、视频 SHA-256 和大小隔离的 `cuerelay:workbench-layout:v1:…` key，显式交给 `ResizableWorkbench.persistenceKey`。存储模块独占本功能的 localStorage 读写，只保存有限的 0–1 宽度比例，不依赖媒体句柄存储、路由或账号服务。

ResizableWorkbench 在初始布局/标识变化时恢复比例；标识变化取消旧拖动但不重挂媒体或编辑器。只有发生位移的拖动结束（含 pointercancel/lostpointercapture）及键盘调整写入；双击复位删除当前记录。窗口尺寸、参考区或断点导致的自动约束不回写，桌面恢复后继续使用原请求比例；上方高度仍由现有尺寸公式推导。跨标签页不主动同步，后一次明确调整供下次打开使用。无账号/项目标识的普通本地工作区只保留内存布局。

缺失、格式损坏、非数值/越界比例或浏览器存储访问失败均回退默认布局；写入/删除失败不阻止本次操作。清理网站数据会清除偏好。布局不进入服务器项目、字幕草稿、保存 revision 或撤销历史。回归：`workbench-layout-storage.test.ts`、`workbench-sizing.test.ts`、`npm run test:workbench-resize`（真实 Chrome、合成媒体及隔离 HTTP）。

## member权限（2026-11-22）

字幕readOnly可由项目effective_permissions.edit_subtitles关闭，不清理编辑历史、选择、草稿或媒体。glossaryEditable单独表示项目可访问且活动，再结合项目fork/edit权限，不依赖字幕readOnly；插入术语仍须字幕可编辑。能力恢复不重建document。参见 [成员权限](../../../docs/member-permissions.md)。


EditorWorkbench 编排媒体、字幕 UI、预览及显式持久接口；`use-edit-history.ts` 唯一拥有本实例的可编辑状态，`edit-history.ts` 是无 React / DOM 依赖的不可变历史转换。依赖方向：EditorWorkbench → use-edit-history → edit-history → contracts；音频组件只报告操作与生命周期，不读取历史。

## 参考字幕定位意图

EditorWorkbench 向 ReferencePanel 传完整参考 cues、已应用选中区间、真实媒体时钟和可见性；每次 selectCueFromTable 接纳选行时递增瞬时 referenceLocateRequest，包括同一行重选及复用该入口的搜索/QC 定位。该序号仅表达重新定位意图，不拥有参考的浏览位置，不进入编辑历史/草稿/项目数据。参考模块自行处理窗口、手动浏览暂停跟随及播放启动恢复，media 不依赖参考业务。契约与实测见 [参考模块](../reference-subtitles/README.md)。

## 全屏视频交互

仅当前视频所在 stage 全屏时，无修饰 Space 切换普通视频播放/暂停，左右方向键按 video 的实时 currentTime 后退/前进 5 秒，长按可连续跳转，位置截断至片头/片尾并保持播放或暂停。沿用工作区可见性、忙碌、弹窗和 IME/输入焦点保护；Space 长按只切换一次。单击全屏 video 由 LocalVideoPlayer 的 onTogglePlayback 显式回调复用 togglePlayback，采用相同的可用性门禁。全屏按钮点击仅切换全屏。

播放与定位复用 togglePlayback / seekPlayback 取消独立音频试听；不读取或应用字幕时间草稿、不进入编辑历史、不依赖个人试听快捷键。普通画面点击和退出全屏后的快捷键维持既有规则。回归入口：`browser-tests/fullscreen-playback.mjs`，纯键盘过滤见 `media/playback.test.ts`。

全屏视频下方的进度条由 LocalVideoPlayer 复用普通进度条的 JSX 和样式，继续调用 seekPlayback，保留播放/暂停状态。全屏鼠标点击/拖动结束后焦点回到播放器，Space 及左右键恢复普通全屏播放/5 秒跳转；通过 Tab 聚焦滑条时保留原生键盘操作，不触发全屏播放快捷键；退出全屏恢复原位置和原有快捷键过滤，video 实例保持不变。

全屏控制行复用工作区注入的播放按钮和时间显示，右侧倍速由 media 直接操作同一 video.playbackRate；退出全屏保留速度。倍速选择不修改字幕、历史或独立音频试听，鼠标选定倍速后焦点回到播放器，键盘选择仍保留 select 焦点并过滤工作区快捷键。

## SRT 文件

本地原导入控件接受 `.ass,.srt`，经 project-data/subtitle-api 使用同一文档、初始化、替换确认与历史基线；失败保留正文、原始时间、选择、撤销栈与本机草稿。SRT 默认样式/10ms 舍入和不能无损表示的文字边界见 [格式契约](../../../backend/srt_format/README.md)。项目工作区继续不提供文件替换。

顶栏统一使用「导出」原生下拉菜单，选择 `.ass` 或 `.srt` 即执行对应格式的现有导出流程；选择后恢复「导出」，允许连续重复选择。支持 `base-select` 时与全屏倍速菜单共用弹出层间距、圆角、选项高度和箭头样式，使用顶栏浅色配色并向下展开；不支持时保留系统菜单。菜单的键盘操作不触发打轴快捷键，忙碌、文档未就绪或 QC 检查中禁用。SRT 与 ASS 共用 QC，导出流程仅额外记录本次 QC 的输出格式；SRT 在同一面板一次说明格式损失并继续下载。两种普通导出均只使用已应用的内存 document，不提交时间草稿/保存/改变样式。文件名函数接受可选格式，默认仍 ASS。`WorkbenchHandle.exportDraft`、恢复副本的 exportSnapshot 永远走 ASS，不受本次 SRT 选择影响。会话失效时同样可检查/导出保留稿。真实隔离回归见 `frontend/regression/srt.spec.mjs`。

## TXT 填轴模式（2026-12-02）

已填文字按字幕条独立高亮，两端留窄缝并加轻微圆角，相邻字幕之间露出 4px 背景。高亮保留行内流动与跨行延续，不插入空格或换行。

普通工作区先选中开始填入的字幕行，点「填轴模式」，首次在替代音频图形的区域选择本机 UTF-8 TXT。已有工作稿保留 TXT、改写和已填记录，但每次进入均以普通工作区当前选中行为目标，不再被首次多选范围限制；刷新/关闭后的恢复沿用本机草稿候选及项目 revision 检查，不自动覆盖服务器冲突。退出只切换界面。需要换文件时退出、选中空行，点「新 TXT 工作稿」；成功读入前保留旧稿，替换要明确确认，且替换操作本身可在本次工作区撤销。

- 选择状态固定 Space 试听当前目标最新已应用的时间区间（不要求正文为空，也不受来源已填状态限制）；只读试听仅校验行仍存在，G 的目标时间及安全分配校验单独执行。G 填入后按表格时间顺序进入后续空行，跳过已有文字和已关联的行，到末尾停住。模式内单击下方任意字幕行直接换目标，不重选 TXT、不清除分配记录；回到本工作稿可信且未修改的已填行时显示「替换第 X 条」，重新选择后 G 可直接替换；既有译文、缺失本稿证明、后来修改或已关联但清空的行明确提示并拒绝。进度只显示「已填 N 条」，当前目标单独显示行号和已应用时间；不自动播放、不创建行、不写入时间。普通时间/行操作及个人时间快捷键在模式内暂停；全局 undo/redo 沿用 effectiveBindings 和焦点/IME 门禁，Space/G 作为模式命令优先。普通模式个人设置不变。
- 选中本稿已关联的字幕，目标旁出现上下文按钮。可信结果可「撤回填入」，只清空该条正文；字幕已改、已清空或缺少有效证明时只能「解除关联」，保留字幕内容。悬停或聚焦按钮用轮廓标出来源。成功后焦点和原生选区落回刚释放的文字，可直接按 Tab 改写。现存目标留在原行，G 继续执行普通的非空保护。
- 已删除的字幕可在异常提示的「选择已删除字幕的来源」中按原时间和文字定位，再用同一个「解除关联」按钮释放。即使字幕表为空也可重进已有工作稿。解除后目标为空，用户点表格选择下一条。两种操作各占一步历史，清空正文先经整份 ASS 预检，单纯解除直接记录本机来源变化。
- 工作稿完整展示，已填文字保留底色，最近一次略明显。原生 Selection 的 Range 用 UTF-16 定位，支持跨普通文本/高亮节点、反向选取与 emoji；选区可包含当前目标自身的旧片段（相同、重叠、缩短、扩展），也可改选未填片段；允许跨 TXT 换行，CRLF/CR/LF 转为字幕换行 `\N`，TXT 原文和高亮范围保持原样；包含其他字幕已填片段或无效选区整次拒绝。替换释放旧分配并合并相邻未填片段，建立唯一新分配；已填数量不增加。未做角色解析，未知前缀保留，目标原样式保留（用户确认本轮无自动映射）。
- 填轴工作区内无修饰 Tab 统一切换 TXT 编辑，不要求焦点或原生选区位于 TXT。最近点击的未填片段为编辑目标，G 后跟随工作稿 reading，首次没有点击时从第一段未填文字开始；点击已填文字不改变编辑目标，跨片段选区不阻止编辑已有目标，也不会编辑受保护文字。按钮和字幕表焦点均可直接切换；输入框、textarea（本 TXT 编辑框除外）、select、contenteditable、弹窗、全屏视频、IME、Shift+Tab 保留原行为。点击字幕表换目标后焦点回 TXT。
- `EditorWorkbench` 先在本工作区可见/可编辑/无忙碌与弹窗时调用 `TxtFillingPanelHandle.keydown`，再分派既有模式命令。`TxtFillingPanel → use-txt-filling-editor → txt-filling-selection → contracts` 集中拥有瞬时目标、光标/选区和滚动交接；`use-txt-filling` 仍拥有编辑状态和最终可用性门禁。目标记忆以工作稿 ID 与 reading 对象隔离，填入、撤销/重做或换稿后重新解析，只选未填片段；不写草稿或历史。没有未填片段时明确提示。
- 双击保留原生选词。Tab/Esc 返回选择状态，两向保留 UTF-16 光标/正反选区及文本区滚动，textarea 的 LF 偏移与原文 CRLF 显式转换，单纯切换不归一化源稿。离焦结束编辑，保留最后编辑位置且不抢回焦点；长按 Tab 不重复切换。G/Space/Enter/原生 undo 在 TXT 编辑框内只编辑文字。已填片段不可源编辑，前后未填片段改写不会移动来源身份；源改写独立记录历史，切换本身不产生历史。
- `use-txt-filling` 仅编排模式、DOM 选区及异步验证，纯规则在 subtitle-model。一次 fill 先准备候选，再经现有 exportAss 校验，只有原 EditState 引用、工作区/模式生命周期、权限可用性和请求仍有效，且目标判定仍允许时才一次接纳。字幕、旧/新来源、进度与阅读位置使用一个 EditState/草稿事务，失败保留选区。重复同一来源分配只导航并清选区，不制造历史步骤或清除 redo 分支。忙碌、表单/弹窗、失焦输入、IME、长按、隐藏、撤权、退出与卸载隔离。无持续会话的全轴冻结或锁定。
- `EditState.txtFilling` 是唯一可写工作稿。填入的正文和分配进度在同一历史步骤；普通字幕/样式修改保留来源，且在同一历史状态中使受影响分配的覆盖证明失效；改过又改回仍失效，合法 undo/redo 则恢复相应状态。外部样式接纳同时失效历史中的相关证明，撤销不能复活旧定义的资格。目标按稳定 ID 和选为当前目标时的已应用时间检查，不因排序、删除或正文变为非空而错位。模式的目标高亮独立于普通编辑选行，原选行及未应用时间输入保持配对，退出完全恢复；模式内预览使用已应用 document。
- `currentTarget` 将当前目标与 `targetIndex`（保留字段名的完成数量）分开。`targets` 保存 cue ID/时间快照供关联校验，分配不再要求是其连续前缀。旧记录缺少 currentTarget 时仍可读取，进入时从当前选行迁移；已关联的 cue 即使删除，也保留原快照。切换目标是 navigate，不增加撤销步骤，填入仍原子记录字幕/来源/下一目标。
- 下一处正文定位从本次选区末尾向后走，跳过标点/空白，只有出视口时滚动并留上下文；不清洗所选正文。未填正文按片段单独统计，不把已读当完成；没有角色规则时角色前缀也属于未填正文。手动滚动位置单独保存为个人 viewportTop，不进入服务器。
- `DraftContent.txtFilling` 随原有 workspace-drafts 身份/标签页/实例保存；包括不可变导入原文、可修改片段、分配时正文/样式/时间、工作稿 ID + cue/样式定义结果快照及失效标记、目标、进度和阅读位置。旧记录可恢复来源标记，但缺失证明则保守禁止覆盖；换 TXT 不继承旧稿资格。项目保存更新 baseRevision，但不会清除这些个人材料。源文件不覆盖，不上传。写入失败提示并提供重试，本机 TXT 保存失败时纳入既有离页保护，不把服务器保存当作本机保存。

证明只覆盖本客户端观察到的完整状态与编辑边界；不声称检测从未接纳到本机、在外部已改回的中间版本。项目恢复仍依赖服务器 revision 门禁，无新增服务器版本系统。

参考字幕在普通模式匹配普通选行的已应用区间，填轴时由 `EditorWorkbench` 将 `fillingTargetId` 投影为当前 document 的 cue（没有现存目标则交给既有媒体位置回退）。手动换目标与重复点击均推进参考定位请求，G 自动推进更新匹配区间；试听结束回到填轴目标，退出恢复普通选择对应的参考。普通选行与未应用时间草稿不变；reference-subtitles 不依赖填轴状态。浏览器回归：`npm run test:txt-filling-reference`。

真实 Chrome 回归入口 `npm run test:txt-filling`；纯规则/历史/恢复结构见 `subtitle-model/txt-filling.test.ts` 与 `workspace-drafts/autosave.test.ts`。当前项目仍整文档快照 + revision 显式保存，未实现行级租约或不同段落自动合并，未来局部协作应替换一次 fill 的验证/接纳边界，不能复用旧整文档快照覆盖他人操作。

## 字幕 QC

字幕列表「查找」旁的 QC 按钮按需开关，不新增永久侧栏。下方区域可用宽度至少 1061px 时，原字幕表在左、QC 在右，QC 为 30% 且限制 320–480px，左侧至少约 740px；以容器查询判断，与上方视频的 900px 断点独立。更窄时仅在同一区域临时切换，关闭恢复原表。QC 只使用原字幕区高度；短窗口将继续导出和重新检查放在同一标题行，消息/问题内部滚动。窄容器保留查找和 QC。

`use-subtitle-qc` 只拥有开关、显式检查请求及报告快照。检查使用当前不可变 document，包含未保存正文、样式和已提交时间；不查询项目服务器旧稿。EditorWorkbench 将同一份未应用时间判断用于本机草稿、QC 提示和诊断，覆盖未选行时的输入。本机草稿和诊断同时对比当前文档与项目保存基准或本地空白基准。文档或已知视频时长改变时报告立即失效、隐藏旧问题并显示待重查；在途请求取消，迟到结果按引用/时长/可用性隔离。仅手动打开、重查或导出时计算，不跟随播放头全量检查。隐藏、账号弹窗或替换实例仍沿原生命周期处理。

`SubtitleQcPanel` 只展示严重度、中文原因和测量值；错误优先，其余保留规则结果顺序。全部问题计数，首次仅渲染 100 条，可按 100 条显示更多，重新检查后恢复首批。该限制来自实际 5000 问题的 DOM 长任务测量，不截断检查结果。`CueRow` 对未变化行作 memo，QC 进度变化不重绘其文本；行事件通过显式 ref 调用最新工作区回调。

## 字幕表渲染与滚动

`CueTableHeading` 在桌面同一 32px 行显示列名及时间调整/查找/QC/术语表。列名与表体按同一横向滚动距离对齐，操作区独立于列滚动。容器宽度 ≤760px 时操作移至第二行，筛选工具可横滚，QC 和术语表始终留在右侧。它只拥有表头 DOM 测量及双向横向滚动同步，列宽仍由 CueTable 唯一持有；原生表格保留零高度的辅助技术列标题。列名与正文共用 cue-column-widths，按钮沿用原回调及禁用条件，不修改业务状态。

工作区顶栏下方、上下区域之间的间距均为 4px。合并表头相较上一版再节省 30px；桌面累计向上方工作区和音频区最小高度分配 58px，由 `styles.css` 的 `--audio-height-gain` 声明。其他页面间距及窄屏音频高度不变。字幕区 144px 最小高度及拖动分栏边界保持不变。

`CueTable → {CueRow, use-cue-window → cue-window}` 仍只消费完整只读 cues，不接管文档、选择或历史。CueRow 的不可变 cue 引用、行号、样式名称、逐行选择/播放/搜索标志决定是否重绘；CPS 只随该行正文和已应用时间计算，回调读取最新工作区处理函数。

超过 200 行时仅挂载可见行、前后各 8 行缓冲、当前 DOM 焦点行及布局校正需要的锚点/定位目标；小列表保留完整原生表格。`use-cue-window` 唯一拥有行 DOM / ResizeObserver、滚动与高度测量，纯 `cue-window` 计算累计偏移、窗口和滚动目标。未测行暂估 33px，已挂载行使用真实换行高度；正文或列宽/有效容器宽度变化使对应测量失效。测量最多随当前文档行数增长，删除时清理，不保存文档快照。占位行仅补足滚动高度、对辅助技术隐藏；表格/数据行提供完整 aria-rowcount / aria-rowindex。

搜索、Shift 范围选择、剪贴板和导出始终使用完整数据。搜索/QC reveal 先按累计高度挂载目标，再按实际 DOM 修正；高于视口的长行从顶部展示。焦点行离开视窗仍保留，Tab / Shift+Tab 遇到未挂载相邻行时先挂载再聚焦，列宽及右键菜单沿用原接口。窗口尺寸、QC 分栏和同页隐藏/恢复继续观察原滚动容器。未增加虚拟列表依赖、全局缓存或可写字幕副本。

滚动锚点是首个可见行 ID 与行内像素偏移，不是另一份选择状态；高度测量、累计偏移更新和锚点恢复在同一布局提交中编排。定位目标在测量与占位布局稳定之前保持挂载、继续校正，避免连续多行文本的新窗口测量再次挤走目标。ResizeObserver 仅请求重新测量，不独立清空缓存或移动滚动条。隐藏导致的零宽/零高不更新有效布局与锚点；真正的宽度/列宽变化才失效高度，并恢复同一阅读行。行变短时偏移最多保留到该行最后一个可见像素。仅窗口化容器关闭浏览器原生 overflow-anchor，由 hook 唯一负责校正，避免双重移动。

用户滚动接管锚点并取消待定位；浏览器 focus/scrollIntoView 可能早于 scroll 事件移动容器，布局提交同样识别该移动，不能用旧锚点把点击目标移走。删除锚点时先按上次提交的行顺序寻找仍存在的后继，无后继再找最近前驱，沿用行内偏移并由行高限制；没有存活相邻行时清空。hook 仅保留上次行数组引用用于交接，在读取新 DOM 前完成，避免跨阈值时用旧像素位置猜测阅读行。焦点移交仍等待目标布局完成，滚动状态不进入编辑历史。

阅读位置跟踪覆盖原生小列表和窗口化两种模式，不随 200 行阈值停止。两种模式均从实际 DOM 读取已挂载阅读行的行内偏移；恢复时也优先使用该行相对正文滚动容器顶部的真实位置（表头已独立，不再扣除 sticky header 高度），避免累计高度模型与混合行高/占位布局的误差进入阈值交接。目标未挂载才使用模型，随后在测量提交中继续校正。小列表更新已挂载行的测量，跨阈值时显式交接锚点，进入小列表清理窗口化的待定位/焦点校正状态。普通小列表布局仍由原生滚动处理，仅切换模式时恢复阅读锚点；不因小列表测量变化额外发起测量提交。删除/撤销/重做即使多次跨越阈值，也以当前阅读位置交接，不能复用上次窗口化期间的旧锚点。

回归：`cue-window.test.ts`、`npm run test:cue-window`（2000 行、长文本、完整搜索、跨窗口批量选择/撤销、焦点、菜单、QC、列宽、窄屏/恢复）及原 cue-table / subtitle-search / subtitle-line-menu / workspace-history / subtitle-qc。测量与兼容性边界见 [性能验证](../../../docs/experiments/browser-performance.md)。

后续生产性能与真实媒体内存驱动已纳入仓库，命令、素材生成和指标边界见 [浏览器测试入口](../../browser-tests/README.md)；本轮发现与实际测量见 [后续验证](../../../docs/experiments/browser-performance-follow-up.md)。

`browser-tests/cue-window-layout-checks.mjs` 额外覆盖 2000 条连续四次换行的搜索/QC 定位、手动滚到中段后的隐藏恢复，以及真实软换行高度变化下的窗口、列宽、QC 分栏锚点；稳定后断言行 ID 和行内偏移。检查报告 R1/R2 的修复与复测见 [窗口化修复记录](../../../docs/experiments/browser-performance-window-fixes.md)。

`browser-tests/cue-window-threshold-checks.mjs` 由同一 `test:cue-window` 调用，覆盖 R3 的 201→200→滚动→撤销、双向交接、重复重做/撤销和顶端阅读位置，以及 R4 的单行/批量删除包含阅读锚点后的后继交接与撤销/重做；断言阅读行 ID / 行内偏移及窗口化挂载上限。纯函数测试补充原顺序优先、无后继、空列表与无存活邻行。

问题点击复用 selectCueFromTable：选中现有 ID、取消试听、暂停视频并定位已应用入点，同时只滚动字幕表自身。无视频也可选行，超片长继续沿用原定位错误；同一行重选保留时间草稿，换行沿用原草稿处理。QC 不另建字幕编辑器、播放器或历史状态。面板按钮保留原生键盘行为并隔离打轴按键；面板内 Esc 或再次点击 QC 关闭。Ctrl/Cmd+F 在窄屏先显示原表格，再在渲染后聚焦原查找框；列宽、查找、选择及表格实例均保留。

普通导出选择 `.ass` 后先执行 export 阶段检查，无问题且没有时间草稿时直接下载。有时间草稿时也先显示 QC 面板，检查结束时重新读取编辑历史的当前值，避免漏掉检查期间新产生的时间输入。仅 error 禁用继续按钮，均对应原格式无效条件；warning/info 可继续。检查服务失败显示未完成，仍允许原导出器作最终校验。QC/导出只依赖保留文档及工作区可见性、导入/样式/粘贴面板状态，不受账号会话或编辑快捷键暂停限制；术语查询/插入仍保持原账号门禁。`WorkbenchHandle.exportDraft` 保持直接备份下载，离开/重载保护弹窗不被二次 QC 流程劫持。每种格式仅由对应后端序列化器输出，文件名规则共用。会话失效后的普通导出/警告继续/格式错误阻止见 `browser-tests/workspace-review-regressions.mjs`。

依赖：`EditorWorkbench → {use-subtitle-qc, SubtitleQcPanel, CueTable}`，`use-subtitle-qc → {subtitle-qc, project-data/ass-api}`，`subtitle-qc → {contracts, subtitle-model}`。纯规则和阈值见 [subtitle-qc](../subtitle-qc/README.md)；没有新保存模型、偏好、实时协作或运行时依赖。

验证：`npm run test:subtitle-qc` 使用真实 Chrome、合成 MP4、真实纯 ASS codec 与隔离 HTTP，覆盖开关/导航/seek、未保存项目、草稿、过期结果、错误恢复、只读、备份与普通下载、响应式和 5000 行测量。见 [验证记录](../../../docs/experiments/subtitle-qc.md)。

## 历史契约

每个状态包含 `document`、`selectedId`、可选多选 ID / 连选锚点、原始 `startText` / `endText`，以及未选行时用于识别草稿变化的默认出点。文档和未修改子对象共享引用，每步保存 before/after 引用，最多 100 步；不逐步深拷贝。明确批量命令还可附带 contracts/batch-edit.BatchOperation（随机稳定 ID、有界安全参数和最多八行投影），随实际步骤进入 past/future，不使用“上次批次”全局变量。样式快照适配保留这份元数据；baseline/原生历史重置及新分支自然清除失效关联。File、PCM、媒体位置、视窗/缩放、服务端 revision、savedDocument 均不在历史内。

所有修改入口经 `edit`：边界单击、时间输入、文本、查找替换、行样式、播放头裁剪、提交、删除、拆分、本地样式/脚本操作。纯选行经 `navigate`，不生成步骤，但下一编辑准确捕获当时的选行及草稿。纯媒体动作不改编辑状态。成功加载/导入经 `baseline`；失败、相同值和校验拒绝不增加步骤，也不清除重做分支。新编辑清除重做。

- 左击入点 / 右击出点每次有效修改一步。
- 边界 pointerdown 发起一次工作区手势，pointerup / pointercancel / lostpointercapture / blur 结束，最终结果为一步（cancel 保留已发生的修改）。回到原始草稿不留步骤。撤销、其他编辑、隐藏/忙碌/弹窗等边界让旧令牌失效；迟到的 pointermove 不能再次写入。音频层只持有手势句柄和 pointer capture。
- 方向键单按一步；同一按键 repeat 到 keyup、blur、切换按键或其他操作合并一步。撤销后忽略尚未释放的重复按键。窗口失焦也结束分组。
- 文本和时间输入按字段、选中行分组，连续输入间隔不超过 1 秒；blur、其他操作、compositionstart/end 结束分组，IME 合成期间不按停顿拆组。原始时间字符串直接保存，非法/未完成输入也可恢复。
- 输入框内 Cmd/Ctrl+Z、Shift+Z 留给原生输入。收到真实 `inputType=historyUndo/historyRedo` 且值实际变化时，应用字段级修改并建立**新的工作区历史基线**，清除工作区过去/未来，保留浏览器自己的重做。浏览器栈不可枚举，这个显式安全边界避免重复重做或重放过期快照。工作区撤销/重做及换行选择通过元素 key 重建相关输入，阻断旧行或旧快照的原生栈。无需猜测浏览器原生分组与工作区分组一致。
- G/Enter 的提交、选下一条和末尾新增行作为一条原子步骤。重做直接复用生成后的文档和 UUID。删除含删空同样恢复原选择和草稿。
- 文本、时间、字幕样式和本地样式管理按顺序撤销。完整文档快照包含样式定义与引用，因此不会把旧时间快照盖到较新文字上或产生悬空 style_id。样式管理弹窗本身暂停工作区快捷键；其表单草稿不入字幕历史，应用成功才入历史。项目设置页修改独立服务器快照；工作台可在显式保存时安全合并仅样式的变化，或通过显式重载替换文档。

撤销/重做取消旧试听，不 seek 视频，也不触发选择导致的音频 revealInterval；保留视窗和缩放。全局快捷键复用可见性、忙碌、权限、媒体验证、待确认导入、弹窗与 IME 过滤，不抢原生输入撤销。默认键唯一来源为 shared/timing-shortcuts.json。已有个人显式绑定优先于新增 undo/redo 默认别名；显式配置之间冲突仍由前后端拒绝。

## 保存与生命周期

手动保存不清空历史；savedRevision / savedDocument 独立更新，撤销后仍按最新 revision 手动保存。时间草稿仍需提交才进入保存快照。

`workspace-changes.ts` 唯一投影文档变化和未应用时间输入，导航保护、本机草稿、QC 和诊断共用结果。文档按快照内容比较，手动改回原值或撤销到保存版本均为已保存；本地工作区对比初始化的空白基准。加载项目、视频或历史步骤存在本身不表示未保存。

`WorkbenchHandle.leaveState` 及 `onLeaveStateChange` 只提供 unsaved/pendingTiming/canSave/busy 读模型给 App，不交出字幕所有权。离开工作区的当前标签页导航在 commit 前检查此状态：取消保留页面/输入/媒体；「保存并离开」复用原保存接口，保存失败或仍有未保存内容时不跳转；「明确放弃并继续」销毁原实例并清理活跃 IndexedDB 草稿。已保存实例可以隐藏保留，后续新建项目不再提示旧稿。进行中的工作区操作禁止保存/放弃；未应用时间禁止「保存并离开」，提示取消后应用或明确放弃。普通「保存项目」仍只保存已应用文档。刷新/关闭的 beforeunload 也只保护实际未保存内容及进行中操作。新标签页链接不影响来源实例。

纯规则回归见 `workspace-changes.test.ts`、`app-workspace/navigation-transition.test.ts`；真实 App/历史/保存/媒体回归见 `npm run test:workspace-navigation`。

工作台通过 contracts/projects.ProjectSaveRequest 显式传递当前 document、已保存 baseDocument/revision 和历史所需样式 ID 给 onSave；app-workspace/project-data 返回实际保存的 document 与摘要。明确 project_conflict 后，只有服务器 cues 与 baseDocument 完全相同、source 不变、本地样式/脚本仍等于基准、当前与全部 past/future 引用的 style_id 仍存在，才把最新定义与本地 cues 组合重试一次。远端字幕编辑（包括仅分配样式）、样式删除影响历史、未知网络结果或第二次竞争保留原文档、草稿、历史和 revision；不自动选择替代样式。拆分只调用无状态 ASS 转换，不校验或接纳项目 revision；冲突在手动保存时处理。

只有保存成功后，use-edit-history.adoptStyles 调用 history-styles.adoptHistoryStyles 将权威 source/styles/script 映射到当前及撤销/重做的每个文档。按原文档引用缓存转换，保留共享引用与保存按钮基准，不增加历史步骤、不清空重做分支，不改变 cues、选择或时间字符串。epoch 更新使旧原生输入栈失效；媒体/视窗/实例不重建。historyStyleIds 包括已删除/已撤销的行，防止将来撤销恢复悬空样式引用。本地工作区样式编辑保持原有可撤销语义，不走此流程。

所有拆分（文本/播放头/智能/帧）都只提交一步内存历史，不调用项目写接口、不推进 revision 或修改保存基准。项目点击「保存项目」后才持久化。失败/过期响应不修改内容、草稿或历史。智能拆分契约见文末对应章节。

普通 ASS 导出和离开前的备份导出统一调用 `exportDraft`，文件名由 `export-filename.ts` 生成：`项目名称_YYYY-MM-DD_HH-mm-ss.ass`，使用下载时的浏览器本地时间（精确到秒）。名称替换文件系统非法字符并限制为 80 个字符；本地工作区使用 `cuerelay` 前缀。只导出当前已应用的文档，不提交时间草稿或保存项目。

成功导入建立新基线、清除旧历史；失败保留。实例隐藏/恢复保留历史；显式重载、切项目/组织/账号和销毁由 app-workspace/App 的原有 clear/挂载 generation 生命周期创建新历史。确认恢复本机草稿也建立新历史基线。

`use-workspace-draft` 从当前编辑状态和保存基准投影出最小草稿，调用 [workspace-drafts](../workspace-drafts/README.md)。WorkspaceDraftNotice 展示状态、恢复、放弃及冲突导出入口。恢复时复用 `baseline`，项目检查 revision 与权限后即可恢复，后续编辑仍沿用原片源验证。只有显式保存成功更新保存基准并触发草稿清理；拆分按普通未保存编辑写入本机草稿。

## 验证入口

`edit-history.test.ts` 验证状态恢复、分组、分支、100 步上限、失败/无变化、提交 UUID、删空和文字/样式交错；`timing-shortcuts.test.ts`、`backend/accounts/test_shortcuts.py` 验证双端默认/兼容/冲突。

`cd frontend && npm run test:workspace-history`：真实 Chrome、FFmpeg、本地 Vite（默认 5189，可用 HISTORY_URL 覆盖），HTTP 使用隔离 fixture，ASS 拆分/样式用真实 Python 纯转换，不写开发数据库。覆盖手势/中途撤销、重复方向键、原生输入事件、CDP IME、提交/删除、样式、导入、拆分不保存、手动保存 revision 和实例保留/替换。

本次实际验证结果及浏览器/旧音频套件限制见 [历史验证记录](../../../docs/experiments/workspace-history.md)。

## 字幕输入焦点

默认 Tab，可在个人快捷键设置选择 Ctrl+Space。共享 JSON 唯一声明默认和允许列表，EditorWorkbench 通过 effectiveBindings 计算当前绑定并显式传给 subtitle-focus.ts。后者仅在 main、audio-stage（含边界滑块）和当前字幕 textarea 之间切换 DOM 焦点，保留光标、选区及现有可用性 / IME / 长按保护。timingShortcut 不返回该导航动作，避免进入提交或试听分派。改绑释放旧 Tab，其他控件和 Shift+Tab 保持原生导航；切换不进入编辑历史。验证见 [焦点切换记录](../../../docs/experiments/subtitle-focus.md)。

字幕正文、入点、出点及样式均使用独立 label（仅文字宽度）通过实例级 useId 关联各自的 textarea / input / select，外层 div 只负责布局；标题旁空白和标题/控件间隙不再激活输入。EditorWorkbench 的鼠标点击处理将普通空白与按钮点击交回 main（preventScroll），输入、标签文字、链接、视频、可聚焦控件、弹窗及查找条保留自身焦点规则。点击控件四周空白会结束输入分组，不修改正文、样式或提交时间草稿（包括空值和未完成输入）；邻接分隔线保留自身焦点。

## 诊断

use-edit-history 向只读 edit-diagnostics 观察器报告已有 before/after 引用；普通编辑按连续输入/手势合并逐行差异，明确批量命令使用实际历史步骤上的安全描述并跳过全量 diff，详见下方批量诊断。诊断自身 flush 不结束历史分组。导出通过账号/组织受限 getter 读取未保存状态、当前 revision、video 技术状态、试听和预览，不提交时间草稿或操纵业务状态。范围/敏感边界/预算见 [diagnostics](../diagnostics/README.md)。

## 字幕文本查找

字幕列表「查找」和 Ctrl/Cmd+F 打开同一查找条。重复按 Ctrl/Cmd+F 聚焦并选中查找词。查找保持完整时间排序列表，输入只更新命中及高亮。结果分别显示当前序号、命中次数和命中行数。查找框 Enter、Shift+Enter 及前后按钮逐处定位并循环。首次定位包含当前选行，未选行从首处或末处开始。显式定位复用选行、列表滚动和媒体定位，重选同一 cue ID 保留原始时间草稿。

- `cue-search.ts` 将正文投影成可见文本，保留 UTF-16 原文坐标。匹配普通字面文本，英文 A–Z 不区分大小写，包含重叠命中。隐藏完整且词法可识别的 `b/i/u/s`、颜色/alpha、an/pos 和裸 r 组合标签（词法投影在 subtitle-model/ass-text，不做范围或整行重复校验），`\N`、`\n`、`\h` 各视为一个空格。未知或未完成的语法按字面查找；词法可识别但超范围/重复的草稿仍须经后端正式校验。列表展示原文，跨标签命中分段标记，当前命中单独高亮。
- `use-cue-search` 派生结果并持有工作区内临时输入与游标。游标用 cue ID、命中原文起点、当时的正文和编辑历史 epoch 核对。改词、命中正文变化或删除、导入和历史回退使旧游标失效。时间重排可以保留同一命中。Esc 或「查找」收起并归还工作区焦点，保留本实例的输入。隐藏和恢复沿用本实例状态，销毁或重载时创建新实例。
- `CueSearchBar` 隔离打轴按键并保留原生输入撤销和 IME。查找可用于只读和未验证片源的项目。隐藏、忙碌、导入确认、账号或工作区弹窗期间沿用现有快捷键门禁。

### 替换

可编辑时在查找条展开「替换」。用前后导航设置当前命中，然后单次替换，也可直接替换全文。全部替换按同一内存快照逐行从左到右选取非重叠命中，不会在新插入的文字中继续替换。留空替换文本可删除命中。成功后报告实际改动次数并清除当前命中，下一次定位仍由用户触发。

- `cue-replacement.ts` 复用可见投影，按原文范围移除匹配可见字符与命中的完整空白转义。新文字插在第一个被匹配的字符处，沿用这一点的格式，标签原字节与顺序保留。比如将 `你{\b1}好{\b0}` 中的「你好」替换为「早安」，得到 `早安{\b1}{\b0}`。匹配区间内被替换的可见文字与转义原样相同则跳过该处。输入中的实际换行编码为 `\N`，花括号与反斜线会被拒绝。非法草稿中的文字不会因编辑意外变成 ASS 语法。
- `EditorWorkbench` 先准备候选稿并使用既有的无持久化 `project-data/ass-api.exportAss` 验证完整文档。失败保留整份草稿，迟到结果必须匹配计算时的文档引用，关闭查找或失去编辑上下文会取消在途校验。验证通过后只写入一次历史，原行 ID、时间与样式、隐藏元数据、事件顺序、选择和原始时间草稿随文档保留。没有实际变化时保留原文档和历史分支。
- 替换本身不执行选行、试听或视频定位。正文变化复用本机草稿、保存状态、QC 待重查及 ASS Track 热更新。项目修订号继续由「保存项目」更新。完整 ASS 校验依赖现有服务，包括输出大小和未替换的其他行。

依赖沿用 `EditorWorkbench → CueTable → {use-cue-search, CueSearchBar, CueSearchText}` 与 `EditorWorkbench → {cue-replacement, project-data/ass-api, use-edit-history}`。`cue-replacement → cue-search → {subtitle-model/cue-order, contracts}`。查找和替换结果均从当前文档派生。

验证入口包括 `cue-search.test.ts`、`cue-replacement.test.ts`、`npm run test:subtitle-search` 和 `browser_tests.regression` 下的 `test_subtitle_replace_local`、`test_subtitle_replace_project`。后者使用独立数据库与真实 ASS 转换服务。

## 紧凑布局与提示

EditorWorkbench 使用 page-ui 的 PageLayout / HeaderNotice：44px 顶栏容纳保存状态、错误、字幕预览及 App 注入的会话提示，长消息在栏内滚动。移除未校验片源时的选片提示，编辑权限仍要求原有完整校验。入点/出点/样式共用一行，窄栏可横向滚动；编辑区不再显示「定位选中行」「删除选中行」按钮，定位沿用字幕表选行，删除沿用行菜单与快捷键；入点、出点、样式标签位于各自控件左侧并垂直居中，字幕文本标签位于文本框左侧并与首行对齐，均不单独占行。上方区域从原 54dvh（400–560px）减少 52px，省出的空间交给字幕表，不能只让音频画布增长。字幕导入替换确认和样式 dialog 保持原有交互及焦点边界。LocalVideoPlayer 不再持有预览 status 插槽；预览消息由工作区直接交给顶栏，媒体校验反馈也在顶栏中显示。

中文「字幕文本」标签固定为两字宽，显示为「字幕 / 文本」两行，使文本框左边缘与上方入点输入框对齐；英文沿用自然标签宽度。

回归：`npm run test:compact-layout` 覆盖桌面/短窗口/窄屏、验证与保存前后高度、设置下载及隐藏实例隔离。

## 分隔栏联动预览高度

上方内边距为8px，视频进度条外边距为0，仍保留20px操作区域。相较原12px顶部/4px进度条间距，省出的8px用于高度受限的视频画面；控制预留预算同步减少4px，避免省出的进度条间距被交给字幕表。

`ResizableWorkbench` 组合 media / 可选 mediaFooter / editor / subtitles 展示插槽，拥有上下区域和左右分栏的唯一尺寸状态；不访问字幕或视频内部状态。默认视频列比例为44%（901–1100px窗口为38%），默认以400px为期望宽度，但列宽不超过当前高度可容纳的16:9画面宽度；高度受限时回收画面两侧留白，全部交给右侧频谱和字幕编辑区。下方进度条、控制区和参考字幕随列缩窄，控制按钮空间不足时自然换行。默认与拖动均按列宽预留完整16:9画面高度，并优先保留右侧480px及字幕表144px；手动拖窄通常最低300px，高度预算不足时允许低于300px，避免重新产生留白。参考区紧凑间距将上方及展开参考的预算同时减少32px，保留略宽的16:9画面并把高度交给字幕表，仍受字幕区最低高度限制。显式向右拖动分隔栏超过当前视频高度限制时，以 16:9 反推上方所需高度，把字幕列表空间转给预览；左拖缩回，双击恢复默认宽高，键盘沿用方向键 / Shift / Home / End。右侧编辑区最低 480px，字幕区最低 144px（CSS --subtitle-min-height 唯一声明），达到任一边界停止增大。

ResizeObserver 观察布局容器、上方区域、字幕容器及公开布局节点 video-stage / transport，读取实际可用高度、边框、控件预算及 CSS 最低高度；可选 mediaFooter 也由 ResizeObserver 观察，参考区展开/收起的最低高度与间隔同时计入视频及拖动预算；视频控制区按 transport 底边与 video-stage 底边的距离实测，隐藏/全屏时保留现有预算。CSS 将未使用的86px初始控制预算及12px底部内边距交还字幕表，视频宽度不随这部分收紧而改变；不能把当前上方高度再当成整个布局的高度预算，否则会锁住继续放大。默认列宽以当前上方区域可容纳的画面宽度为上限，拖动上限仍取整个布局的高度预算；默认和用户请求的列宽共用同一16:9公式，不再保存列宽与画面宽度的差额。控制换行增加的实测高度沿用现有预算补偿，极短窗口仍优先保留字幕表最低高度。初始画面直接填满列宽，首次轻微或竖直拖动无需切换尺寸规则。只保存用户请求的宽度比例，双击清除比例并恢复较大的默认画面；反向拖动无需第二份高度状态。窗口缩小重新约束，窄屏隐藏分隔栏并释放进行中的 Pointer Capture，恢复桌面保留比例。实例保留/替换语义不变，无账号或 Storage 偏好。

`workbench-sizing.ts` 是纯尺寸公式入口；`workbench-sizing.test.ts` 验证高度预算及宽度边界。`npm run test:workbench-resize` 用实际工作区、真实 Chrome/MP4 与隔离 HTTP 检查拖动增高、最低高度、窗口缩小、双击/键盘、断点释放和媒体/字幕草稿不变。

实际结果与限制见 [分隔栏验证](../../../docs/experiments/workbench-resize.md)。

## 字幕行样式

工作区「样式」下拉框作用于完整多选：macOS Cmd / Windows、Linux Ctrl 单击增减选行，Shift 按可见时间顺序连选，沿用 line-selection.ts 的锚点规则。样式不一致时显示不可选的「多种样式」，用户可选择任一真实样式统一分配（包括当前活动行已有样式）。

line-styles.ts 只拥有共同样式投影和按 ID 不可变分配，依赖 contracts；EditorWorkbench 从 edits.current 读取完整选择，一次 edits.edit 写入，不重置活动行、选择锚点或原始时间草稿。待提交的样式分配会写入本机恢复副本。无变化不产生历史步骤，整批作为一步撤销/重做；文字与时间仍只编辑当前活动行。权限、片源校验和忙碌禁用沿用原编辑区。

## 批量时间平移

字幕表只有「时间调整」入口，`TimeAdjustmentDialog` 复用共享 Modal，顶部「整体平移 / 按规则整理」页签分别挂载 `TimeShiftForm` / `TimePostProcessingForm`。每次打开默认整体平移并聚焦偏移输入，关闭后回到统一入口。页签支持左右方向键及Home/End；切换不修改文档，并重置离开表单的未应用参数。EditorWorkbench 用一个可空 mode 状态互斥管理两种操作，选区/草稿/历史仍由工作台拥有。默认范围为选中行，空选择时须显式改选全部字幕。弹窗显示目标行数，使用带符号的整毫秒和 10ms 网格。Modal 打开期间暂停工作区快捷键及时间轴编辑，输入法确认不会提交表单。入口沿用工作区可见性、可编辑权限、项目片源校验、忙碌与其他弹窗门禁。

EditorWorkbench 复用本机草稿和 QC 的 `unappliedTiming` 判断，有未应用的时间输入时停在弹窗并保留原始输入。通过 `subtitle-model/time-shift` 校验整批后调用一次 `edits.edit`，以原 cue ID 保留活动行、多选和连选锚点。只有活动行实际移动时才更新两个时间输入。撤销与重做同步恢复文档、选择及时间输入，零偏移保留已有历史分支。平移复用文档变更触发的本机草稿、QC 失效与 ASS Track 更新。已知视频时长沿用现有 QC 提示，播放位置保持原值。项目仍通过「保存项目」提交。

浏览器回归见 `frontend/regression/time-shift.spec.mjs`（独立 PostgreSQL、真实媒体、中文项目保存与英文窄屏本地工作区）。

验证：line-styles.test.ts、npm run test:subtitle-line-menu（含多选、混合样式、整批历史、只读与项目保存/重载）。

## 字幕行右键菜单

CueTable 显式接收完整选择、右键选行、命令与可用性；右键不 seek，已选中行保留整组选区，列表仍按时间排序。line-selection.ts / line-edits.ts 分别拥有纯选择和结构转换，use-line-commands.ts 编排系统剪贴板、media/video-frame 的实际帧时间、快照有效性及粘贴覆盖弹窗；EditorWorkbench 通过 applyLineEdit 一次写入既有历史，项目仍显式保存。已移除旧单行 delete-cue 实现，所有删除复用批量转换。

CueContextMenu 鼠标打开时聚焦容器、不预选操作，键盘打开时聚焦首个可用项；展示平台适用的首个有效键位，完整别名在设置维护；键盘导航隔离工作区快捷键。PasteOverDialog 只提供四项覆盖，使用共享 page-ui/Modal。账号设置向下读取 timing-shortcuts / line-actions 叶子，工作区不导入 account-ui。规则、接口、媒体/剪贴板边界及回归见 [字幕行操作](../../../docs/subtitle-line-operations.md)。

「合并字幕行」在右键目标属于两条以上的选区且允许编辑时可用。`EditorWorkbench` 为保护未应用的时间输入，暂缓右键选择并沿用时间平移提示。`useLineCommands` 对 `subtitle-model/cue-merge` 的候选快照调用既有 `exportAss` 完整校验，工作区隐藏、禁编辑或卸载即取消验证；通过且快照仍有效才调用一次 `applyLineEdit`。结果沿用首条 cue 的 ID，历史恢复执行前的选区和时间输入。回归见 `frontend/regression/cue-merge.spec.mjs`，行为与 Aegisub 对照见 [合并字幕行](../../../docs/subtitle-line-operations.md#合并字幕行)。

## 术语侧栏与插入

项目工作区在「查找 / QC」旁组合 glossary-ui/GlossaryPanel，本地工作区无入口。与 QC 共用 CueTable 的同一区域和1061px断点，同时只显示一个面板；打开/查询不受本地片源校验限制。项目默认只读组织表，显式「创建项目副本」fork当前组织词条后才可维护，新旧词条同样可编辑且不再同步/回写。模块只传项目身份、JsonRequest、可见/可维护性和同步 onInsert，不向术语模块传 document 或保存接口。查询/维护/切表不改变字幕保存基准、媒体节点或编辑历史。设置页通过公开同层组件复用，没有相互内部导入。

`use-term-insertion.ts → term-insertion.ts` 拥有字幕输入当前行的 UTF-16 光标/选区：onSelect/onBlur 记录，切行立即清除，没有当前选区追加末尾。同步插入检查既有 canEdit、忙碌/可见性与 composition，调用 updateCue 的单次历史编辑并在布局提交后恢复焦点/光标；不提交时间、不保存。无行/未验证片源/归档时只禁插入，仍可查询。data-glossary 控件隔离工作区快捷键，use-cue-search 的捕获监听也跳过此区域。词条输入使用普通原生输入行为，不调用字幕撤销。

术语数据刷新/草稿/冲突由 glossary-data / glossary-ui 拥有。关闭面板结束未保存词条表单；隐藏保留实例时暂停请求，重新可见时重取，迟到响应隔离；不影响字幕草稿。测试：term-insertion.test.ts、`npm run test:glossary`，契约见 [术语表](../../../docs/glossary.md)。

## 中英文展示边界（2026-11-15）

国际化展示订阅 i18n，时间/编辑状态和 use-edit-history 不读取语言。QC 问题的 message 为稳定 descriptor/params，SubtitleQcPanel 在渲染时解析；已有报告和通知随语言更新，不重新检查或保存。CueTable 保留用户内容行高缓存，现有 DOM/ResizeObserver 锚点处理表头尺寸变化，不按语言清空测量。行菜单可自适应长文字，内部滚动保持打开；只在菜单外滚动时关闭。完整维护/语言验收流程见 [国际化文档](../../../docs/internationalization.md)。

## 静态 ASS 标签编辑

首批颜色/透明度、an、pos、裸 r 通过原正文输入编辑。替换跨标签保留原参数与顺序；CPS/QC 按正文计数，透明文字仍计数。合并原样拼接，格式延续；r 恢复幸存行样式，出现重复 an/pos 时由现有全快照校验拒绝，原文档和历史保持。文本光标拆分仍拒绝任何标签/转义。没有正文具名样式引用，样式改名/删除、复制粘贴、撤销和 IndexedDB 恢复沿用同一文档契约。SRT 明确丢失透明度，透明文字变为可见。浏览器回归：`ass-static.spec.mjs`，后端入口 `test_ass_static_local/project`；规则与实际结果见 [实施记录](../../../docs/plans/ass-static-compatibility.md)。

## 只读项目参考

EditorWorkbench通过ResizableWorkbench的可选mediaFooter在左列视频及播放控制下方组合reference-subtitles/ReferencePanel，仅传项目参考、当前已应用选中cue区间、原video/currentTime、试听playing与getPosition及visible。无参考或无当前读取权限时不渲染；与canEdit无关，可在未选片/只读状态查看。面板自身处理匹配/时钟订阅和滚动，不反向读取工作区内部、不进入历史/QC/导出/草稿/预览。收起状态由EditorWorkbench拥有，ReferenceToggle经LocalVideoPlayer.additionalActions与显示/隐藏预览字幕同一行，视频导入在画面中央并于验证成功后消失，以aria-controls关联受控ReferencePanel，移除参考时重置收起；参考正文不再有独立标题行，省出的22px用于显示参考。键盘/点击捕获显式跳过data-reference-subtitles和data-reference-toggle，原生选文复制和面板收起不会执行打轴命令或夺走输入焦点。参考区利用本列剩余高度，正文内部滚动；下边距为4px，与右侧字幕文本框下边距一致；播放控制行始终保留4px底部内边距，参考区不再叠加顶部外边距；展开/收起另预留82px/0px，不改变默认上方区高度，空间不足时缩小16:9画面。窄屏顺序为视频/控制→内容高度参考区（最大120px，收起时自然高度）→音频/编辑→字幕表。media不依赖参考业务。规则/测试在相邻reference-subtitles/README.md，实验与实际验证见docs/plans/reference-below-video.md。


## 批量诊断（2026-11-25）

`EditorWorkbench → {time-shift, cue-replacement} → {contracts/batch-edit, subtitle-model/batch-samples}` 返回明确命令类型、实际计数和样本；平移范围来自命令参数，全部替换计数按真正被接纳的非重叠替换，不凭文档行数猜命令。转换完成后用已知修改行数和未变对象引用做一次轻量选样，只有八行进入投影，没有逐行诊断事件或两份文档副本。小批次全保留，大批次按 ASS 事件顺序均匀覆盖首中尾。

`useEditHistory.batch(next, change)` 只用于这两类命令。适配器 prepareBatchOperation 调用诊断叶子的安全投影，先限制历史描述，再一次 record，观察器跳过该步全量 diff；普通输入先 flush，导出继续同步刷新观察器。travel 在 undo/redo 前读取实际 past/future 尾步骤的 batch，记录方向和原 ID，支持普通编辑交错、分支淘汰、历史上限与 baseline。描述不改变历史分组、文档/选择/草稿或保存原子性。失败/零修改/校验未接纳不调用 batch；单次替换及其它命令沿用 edit。

诊断白名单、8 KiB 完整事件预算及抽样/安全截断/淘汰的区别见 [diagnostics](../diagnostics/README.md#批量采集边界)。回归：batch-diagnostics.test.ts、edit-history/edit-diagnostics/history-styles 及 `npm run test:batch-diagnostics`；性能驱动 `browser-tests/batch-diagnostics-performance.mjs` 沿用原生产组合场景，证据与命令见 docs/experiments/batch-diagnostics.md。

全部替换在转换中用 contracts/sensitive-text 检查命中行的原文和可见文本，并从未抽样行收集完整凭证值。样本先按完整原文与可见文本脱敏，检查仍保留的文本中有无完整凭证副本（包括跨到赋值标签的副本），再限 512 个 UTF-16 单元。改动触及敏感范围、参数复用凭证值或样本出现完整残留时，在返回命令描述前遮挡参数和样本正文。字幕内容、真实计数与样本 ID 继续进入原有路径。全部替换等待 exportAss 并再次检查快照、权限和取消状态后接纳。时间平移通过本地 validateInterval 后同步接纳，ASS 预览仍有独立的校验结果。

`cue-replacement` 在选样前检查命中行的原始 ASS 和 `projectCueText` 可见凭证，包括可能使标签成立或失效的左侧字符及命中但无需改字的行。可见偏移映回源范围，排序合并后用二分查询，并复用语法一致性检查的结果投影。检查认出的完整值暂存于本次转换，最多 256 种，按查找的英文大小写规则比对两侧样本的原文和可见文本。遇到命中触及敏感范围、参数复用完整值、样本裸副本或达到集合上限后仍有新值时，整批遮挡文本，保留采样 ID 和计数。普通操作保留参数及样本文本，样本中的 ASS 凭证局部遮挡时标记 `safetyTruncated`。真实工作区、ASS HTTP、撤销重做、逐步下载和持久记录回归见 `browser-tests/batch-diagnostics-sensitive.mjs`。


## TXT 角色样式映射（2026-12-03）

TXT 填轴项目模式接收 project.speaker_rules，将完整来源行与选区交给 subtitle-model/txt-speakers；本地工作区无项目配置时保持既有原文填入。正文和 style_id 同一 EditState 原子接纳、撤销与恢复。前缀删除范围保留于个人分配快照，原始 TXT 不发送服务器；规则由独立设置接口持久化。未知角色/缺失样式提示项目设置，跨角色要求分开选择。

2026-12-04 关键帧：EditorWorkbench 显式接收 showKeyframes / showVideoKeyframes（均默认 true），任一显示开关开启时用当前 mediaFile 调用 media/useVideoKeyframes，分别按对应开关把只读索引或空索引传给音频时间轴和播放器；隐藏时取消未完成读取，完成的当前 File 索引复用。字幕、草稿、历史的所有权保持；无自动字幕改写。详见 [媒体关键帧](../media/README.md#编码关键帧2026-12-04)。

## QC 配置与术语输入（2026-12-04）

EditorWorkbench 显式传入项目 qc_rules.rules（本地使用系统默认）及账号可访问的请求上下文；useSubtitleQc 继续拥有编辑/导出同一检查会话。document、片长、规则对象或完整术语 stamp 改变使报告待重查。配置沿用 app-workspace 观察按独立 version 接纳，不替换字幕/样式/revision。glossary-data/use-qc-glossary 在每次检查前读取完整有效快照，另在进入/focus/visibility/30秒观察。工作区 GlossaryPanel 的成功词条写入/fork通过显式 onChanged 回调立即作废并刷新快照，无全局事件或业务共享状态。

快照序号和请求上下文分别隔离过期读取；规则变化、隐藏、账号/项目/可访问性变化阻止迟到检查接纳。撤权时 mediaOwnerId 消失，作废旧资源；保留字幕可继续检查格式，但启用术语检查时无法读取有效表会显示 qc-input-unavailable error，重查成功前不能继续导出。术语读取失败从不解释成空表；新增规范 warning 允许继续导出，原 codec 格式错误始终阻断。无规则编辑入口或批量修复。

## ASS 导入兼容性报告（2026-12-05）

本地 `EditorWorkbench.doImport` 接收 `project-data/AssImportError.report`，通过公共 `subtitle-import-ui/AssCompatibilityReport` 在工作区中显示文件名、源行、事件位置与原因。失败不接纳文档、不改字幕、时间草稿、选择或历史；下次实际导入开始时清除旧报告。成功与原有初始化/历史基线流程一致；旧服务器、编码及 SRT 错误继续显示原反馈。报告只是本实例的失败反馈，不进入项目、草稿、QC 或诊断数据模型，也不保留失败 File。源事件序号与工作区按时间显示的行号分开；协议/限制见 [报告模块](../subtitle-import-ui/README.md)，验证 `npm run test:ass-report`。

## 自动打空轴

实验入口默认隐藏。个人设置保存 show_auto_timing 后，App 显式传入 showAutoTiming（省略默认false）；只有开启才渲染启动按钮与候选提示。关闭加入 useVad 的 active 门禁，终止在途 Worker 并清理未应用候选，已应用字幕不受影响。不新增工作区设置存储或依赖账号实现。

`useVad` 拥有暂存候选/进度/Worker；工作区可编辑、片源已加载且项目已验证时启用。普通编辑不阻塞检测，应用时重新针对当前完整 document 排除重叠；整条候选与已有字幕（包括空行、默认行）重叠就跳过，不切割或覆盖。时间草稿/填轴模式下禁用启动和应用，候选保留到取消/应用/生命周期清理；保留选择、TXT关联和原时间输入，不隐式应用草稿。应用一次 edits.edit，整批撤销/重做，无自动保存；空结果不创建历史，5000行超限整批禁用。切换文档基线或撤销/重做的epoch会清理候选。候选仅当前会话，不写IndexedDB。公开纯转换 auto-timing.ts 和浏览器 browser-tests/auto-timing.mjs 覆盖主流程；模型约束见 media/vad/README.md。

粘贴覆盖与联动草稿：codec 响应 `overwritten_ids` 明确实际覆盖的行，包含值未改变的目标；`overwriteTimingDrafts` 仅以选中字段替换这些行的活动/联动端点，保留未覆盖端点，并删除与文档一致的联动草稿。少于选中行数的剪贴板不会重置未覆盖活动行的时间输入；整个操作继续使用一步编辑历史。回归见 linked-boundaries 单测和浏览器专项。

旧剪贴板覆盖响应缺少有效实际目标时，由 project-data 在接纳前明确报错，工作区不改变文档、活动输入、联动草稿或弹窗；升级服务端后可以原样重试。linked-boundaries 浏览器专项覆盖无草稿及联动草稿场景。

## 时间轴后处理

「时间调整 → 按规则整理」中的 `TimePostProcessingForm` 复用原权限、片源、忙碌、TXT填轴、草稿（包括 linkedTiming）保护。打开默认选区，空选区不回退全文；显式全文包含隐藏行。四项默认仅开短间隙；仅生效规则校验非负整数10ms参数，错误就近关联字段；关闭后保留原输入，重新开启重新校验。弹窗内容独立滚动，底部修改行数和操作区常驻；统计仅显示生效规则，明细按原行号显示变化端点。原快照与选区冻结，实时预览不写文档；文档/选区变化禁止接纳，权限变化关闭弹窗。应用直接接纳当前纯转换预览，经现有一次 `edits.batch` 保留当前行、多选、锚点、同步时间输入；不 seek、不自动保存。撤销/重做、草稿、QC、ASS更新沿现有路径。

打开期间按需启用同一 `useVideoKeyframes` 本地索引，未就绪/不可用禁用吸附但不阻断其他规则。`EditorWorkbench → TimePostProcessingForm → subtitle-model/timeline-post-processing → {contracts, subtitle-model/timing,cue-order}`，底层不依赖UI或播放器。诊断 `timing_post_processing` 只投影实际修改数及最多八条时间样本。浏览器回归 `regression/time-post-processing.spec.mjs` 通过 `test_workspace_post_processing_project/local` 两个隔离入口执行，覆盖中文项目显式保存与英文窄屏本地预览、取消、草稿、选择和历史。

## 工作区编辑反馈

- `EditorWorkbench` 用 `workspaceChanges` 区分文档修改和时间草稿。草稿出现时显示应用按钮，与打轴区提交键共用 `commitAndAdvance`。保存和导出保持原快照语义。
- 成功推进和 QC 跳转均向 `CueTable` 发送一次定位请求。表格隐藏时等面板关闭再消费，已消费的请求不会在开关面板时重放。`useCueWindow` 先按高度估算定位，再用挂载行的实际边界校正。
- 样式显示实际选区数量。菜单目标在选区外时，按命令执行前的单行重选规则显示删除范围。首次打开或新建 TXT 要求空行，进入失败提示随目标或空白状态改变清除，模式内防覆盖逻辑独立。
- 浏览器验证入口见[审查修复记录](../../../docs/plans/workspace-ui-review-1-5.md)。

## 智能拆分与手动保存（2026-12-26）

`EditorWorkbench → use-cue-split → {cue-splitting, project-data/ass-api}`；`cue-splitting → {linked-boundaries, media/playback, contracts}`。hook 只持有临时折叠光标、恢复焦点和请求生命周期，不拥有可编辑文档或保存基准；纯 prepareCueSplit 冻结当前有效时间及联动草稿。服务端 `ass_format.splitting` 唯一拥有文字、Unicode 字素、格式、时间、5000 行及元数据规则。

共享 smart-split 默认 Ctrl+Enter / Meta+Enter，旧显式绑定优先；只特许本 textarea 的智能/文本命令，保留其他输入、Enter、IME/229/repeat/defaultPrevented 门禁。光标绑定行 ID、正文值和历史 epoch，换行/正文变化/撤销/导入后失效；按键时读取真实 DOM，音频抢焦点时读取同版本记忆。成功智能拆分选择第二条，非空恢复光标至开头，空轴保留音频焦点；旧拆分仍选第一条，帧分割仍选副本。

smart 请求必须含 split_at，正文非空还需 raw ASS UTF-16 position（空字符串为 null）。支持普通文本和显式换行，两边有非空白正文；去掉一个相邻分隔换行，拒绝字素内部和其他 ASS 语法。播放头在任何异步操作和 stop 之前读取：独立试听 getter 为毫秒，视频 currentTime 为秒。随后暂停并定位至 10ms 切点；AudioTimeline 的 preserveSelectionView 仅抑制智能拆分自动选第二条时的区间重定位。普通选行和历史仍沿用原行为。

请求期间 transforming 同步防重入；快照对象、可见性、权限及 AbortSignal 共同拒绝迟到响应。失败恢复原折叠/选区位置、原时间输入，不写历史；成功使用同一 edits.edit，撤销/重做恢复文档、选择、草稿及固定 ID。当前前端无 onSplit/projectApi.split 持久链，旧后端项目接口只供旧客户端兼容。完整交互、兼容边界和验证见 [编辑操作](../../../docs/editing-operations.md)、[实施记录](../../../docs/plans/smart-subtitle-split.md)。

## 临时慢速试听

slow-selection 默认 Shift+S，复用 playTiming 的有效草稿、时长裁剪和 controlsEnabled 门禁，传入受控 slowAuditionRate（默认0.75）进行一次试听。再触发从选区起点替换；普通 S/Space、Q/W/E/D、Shift+Space 循环及 TXT 自有分派保持原速度，video 倍速独立。共享键位新默认让位于旧显式绑定；个人覆盖、输入/IME/重复/弹窗保护共用原分派。不新增工作区操作入口，临时文字由 AudioTimeline 按 AuditionState.rate 显示。细节与实际验证见 docs/plans/slow-audition.md。

## 参考字幕转空轴

TimeAdjustmentDialog 在可访问的项目 reference.cues 非 null 时增加第三页签（包括空参考数组），本地/无参考不显示，不依赖 VAD 开关。ReferenceTimingForm 冻结文档、完整 EditState token 与参考对象，仅展示 subtitle-model/reference-timing 纯预览及取消/生成；无策略、样式选择或二次确认。完整文档是覆盖基准，不使用选区/过滤结果；无法可靠辨认的旧初始行一律保留。

EditorWorkbench 复用 canAdjustTime、片源/权限/归档/忙碌/TXT 和 unappliedTiming（含联动）保护。允许零正式行但有参考的项目打开时间调整。提交重算候选，exportAss 检查整份格式/大小；form 卸载、换页签/项目/清除参考时 abort，文档/EditState/参考身份及 live 权限在等待后再次核对。替换参考作废当前预览，撤权关窗；无效/零候选无历史。成功只调用一次 edits.edit，保留本机草稿、QC失效及手动保存/CAS原协议；首个按时间排序新增行成为选区，useCueFilters 解除隐藏目标的限制，CueTable reveal、video pause/seek、AudioTimeline selection reveal 与 ReferencePanel locate 沿用现有通道，收起状态不变。

单测：subtitle-model/reference-timing.test.ts；真实创建/保存重载：regression/reference-timing.spec.mjs / Django test_reference_timing_creation、test_reference_timing_workspace；竞态专项：browser-tests/reference-timing.mjs。执行结果见 [实施记录](../../../docs/plans/reference-empty-timing.md)。


## QC 显式修复（2026-12-26）

`SubtitleQcPanel → QcFixActions → subtitle-qc/plan-fixes` 只展示有效报告的动作及纯计划。问题正文仍定位字幕；旁边的修复/术语动作独立按钮，不选行或 seek。批量入口只在有可操作清理时出现；对完整报告计算，不受筛选或100项渐进展示限制。弹窗仅列命中类型、处数及预计去重行数，取消无副作用，无改动禁用。术语全部替换严格限定同一可见写法/唯一推荐译名，不进入批量清理；不安全和歧义命中保留人工提示。

`useSubtitleQc` 持有报告 document/rules/术语 stamp/账号项目权限上下文及检查阶段，`isCurrent(report)` 在写入前检查报告身份、完整格式检查、术语成功、无进行中检查及当前资源；文档/规则/术语/上下文变化立即拒绝旧报告及迟到请求。`EditorWorkbench.applyQcFix` 是唯一编辑编排，复用片源/可见性/编辑权限/TXT/忙碌/IME 门禁。候选先经 `exportAss` 权威完整校验，等待后再次检查所有快照和 live 权限。失败不修改历史或草稿。

成功用一次 `edits.edit({...current, document: candidate})`，保留活动行、多选、锚点、原时间输入与联动草稿，不动视频位置。预览、IndexedDB 草稿和离页保护沿用原文档通道，项目仍手动保存，不修改服务器 document/revision。`recheckAfterChange(phase)` 在新文档渲染后自动运行原 editing/export 阶段，面板保持打开并恢复可用的滚动位置与展示上限；不自动导出，原 ASS/SRT 目标保留。只读检查/导出、错误阻断、警告继续及离页备份行为不变。

浏览器专项 `browser-tests/qc-fixes.mjs` 使用隔离 HTTP fixture 与真实 codec/媒体/IndexedDB；fixture 保存只证明显式请求，不是落库证据。`regression/qc-fixes.spec.mjs / test_qc_fixes_workspace` 通过真实 API、手动保存、刷新及最终 ORM 核对字幕持久化；规则迁移/保存/设置文件兼容由后端真库测试拥有。

QC 审查补修：所有显式 QC 修复通过 `edits.batch` 将 `qc_fix` 的实际修改行数和空样本附在同一历史步骤。诊断执行/撤销/重做不记录正文或替换参数，避免术语改掉凭证标签后丢失识别上下文；真实字幕/草稿不脱敏。面板和 `qc.isCurrent` 共用 subtitle-qc 的 `qcReportComplete`，缺失术语快照时不提供修复，重新读取成功后恢复。重查提示仅由实际 `checking` 状态拥有；上次校验错误随文档、报告、规则、有效性或权限变化清除，不保留跨报告的成功提示。

多选浏览器断言使用 `tr[aria-selected=true]`（`.row-number[aria-pressed=true]` 只表示活动行）。修复后仍匹配筛选的行保留选中；不再匹配的非活动行按既有筛选契约移出选区，活动行暂留，禁止隐式隐藏批量目标的门禁不变。撤销/重做分别验证实际行集。详见 [本轮修复](../../../docs/plans/incremental-review-five-fixes.md)。
