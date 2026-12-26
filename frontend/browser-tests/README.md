# 浏览器验证

设置迟到快照回归（2026-12-06）：`settings-transfer.mjs` 的 `delayProjectRead({ snapshotAtStart: true })` 在 GET 开始时冻结响应，区别于默认释放时读取当前夹具状态的模式。名称/说明分别覆盖 PATCH 成功后旧 GET 才返回、保存后继续编辑和后续保存 CAS；断言保留新值、当前 revision 且无虚假核对阻塞。原远端冲突、无冲突 revision 更新、读取失败及个人导入测试保持。修复前失败和修复后验证见[补修记录](../../docs/plans/settings-import-save-race.md)。

设置导入状态回归（2026-12-06）：`npm run test:settings-transfer` 覆盖导入后保存并切换分区返回、延迟项目读取期间的名称/说明草稿冲突、显式刷新确认、刷新失败与无冲突 revision 更新。`npm run test:project-settings` 的旧文件控件断言已明确区分参考 SRT 与隐藏设置 JSON，并补齐 QC 夹具，可继续验证原元数据/样式/归档/权限流程。运行隔离 Vite 后分别用 `SETTINGS_TRANSFER_URL` / `PROJECT_SETTINGS_URL` 指定地址；均为 HTTP 夹具，非落库证明。实际结果见[修复记录](../../docs/plans/settings-import-state-fixes.md)。

项目工作位置恢复沿用 `npm run test:video-restore`（Vite 默认 5204，`VIDEO_RESTORE_URL` 可覆盖）。`project-position-checks.mjs` 复用其真实 Chrome/IndexedDB/合成媒体及隔离 HTTP，覆盖 300 行窗口化选行定位、视频延迟授权、独立时钟、播放中刷新后暂停、服务器 revision/排序变化、项目隔离、删除行、时长边界、空选择及损坏记录，不写业务数据库。

TXT 审查回归：运行隔离 Vite 后，`TXT_FILLING_URL=http://127.0.0.1:5297 BROWSER_TEST_CHANNEL=bundled npm run test:txt-filling-reference` 验证手动换目标、重复参考定位、真实 Web Audio 试听完成、G 推进及退出恢复普通选行/时间草稿。同环境 `npm run test:saved-txt-recovery` 包含服务器对象键重排后刷新、静默恢复、替换和撤回。均复用 `txt-filling-fixture.mjs` 的实际 App/codec/合成视频/IndexedDB 与隔离 HTTP，不写业务数据库。


首轮接入真实 Django/PostgreSQL 的自动回归位于相邻 `regression/`，由 Django LiveServerTestCase 启动，不依赖本目录的 HTTP fixture 或外部服务。新克隆运行命令和 CI 范围见 [测试运行手册](../../docs/testing.md)。本目录旧脚本继续作为专项检查保留，未全部纳入 CI。

现有功能套件入口见 `package.json` 的 `test:*`，要求已安装 Chrome、FFmpeg、Node 和仓库 `.venv`。`ass-codec.mjs` 调用后端纯 codec 创建合法夹具，不访问数据库。脚本分别使用各自的 URL 环境变量，默认地址请查看对应文件。

## 新功能统一调度

从仓库根目录执行 `.venv/bin/python scripts/run_isolated_regression.py --suite features --pg-bin /absolute/postgres/bin`，组合7个新增真实服务端场景与12个独立专项。只跑专项用 `--suite feature-specialists`，单条加 `--feature-specialist <script>`。清单唯一维护于 `scripts/browser-regression/feature-specialists.json`，由 `platform-tests/features.spec.mjs`逐脚本记录日志、退出码和耗时；使用锁定Chromium、独立Vite/后端，不借用已有业务服务。

专项覆盖设置文件、筛选、ASS源报告、TXT填轴/映射/参考/恢复、关键帧、工作位置、分栏记忆和批量诊断/脱敏。HTTP fixture专项不证明数据库持久化；对应7个统一场景走真实Session/CSRF/API/PostgreSQL。完整前端/后端及浏览器入口为 `--suite all`，实际结果见 `docs/plans/new-feature-regression.md`。

## 工作区离开确认

启动 `npm run dev -- --port 5241 --strictPort` 后运行 `npm run test:workspace-navigation`（`WORKSPACE_NAVIGATION_URL` 可覆盖）。使用 Chromium、真实 Python ASS codec、合成视频和 IndexedDB，项目 HTTP 使用可控保存夹具，不写业务数据库。覆盖已保存/改回原值不提示、回首页后直接新建、离开前取消保留输入与节点、保存延迟/失败/重试、未应用时间及导出备份、明确放弃与历史重返、浏览器前进/后退、新标签页隔离、空白本地工作区/非法时间输入及英文交互。

## 字幕查找

同一 Vite 服务运行 `SUBTITLE_SEARCH_URL=http://127.0.0.1:5241 npm run test:subtitle-search`。使用 Chrome、纯 Python ASS codec、合成视频和隔离 HTTP 夹具，不写业务数据库。除查找、IME、媒体定位、编辑与撤销外，验证未保存本地工作区离开前提示、取消保留原查找节点及字幕/时间/媒体；在未验证片源和归档项目的干净快照上验证无提示隐藏、其他页面不拦截浏览器查找，以及历史返回恢复原查找节点、输入、当前命中和选中行。明确放弃会销毁实例，不用于验证保留状态。

## 会话上下文刷新

启动 `npm run dev -- --port 5173 --strictPort` 后运行 `npm run test:context-refresh`（`CONTEXT_REFRESH_URL` 可覆盖地址）。使用 Chromium、纯 Python codec、可控延迟 HTTP 和真实 IndexedDB，不写应用数据库。九组覆盖显式组织页的早开本地草稿范围与恢复（`local`）、持续重叠组织读取与旧权限隔离（`overlapping`）、退出后慢设置不阻塞列表（`leave`）、按资源清理错误（`retry`）、首页默认组织未知/首次失败/成功后相同入口恢复及无组织入口（`home`）、较新 503 不遮蔽成功撤权（`revocation`）、首次项目列表持续刷新与权限拒绝（`projects`）、账号切换后慢设置不阻塞明确放弃的草稿清理（`account`）、成功会话确认后迟到 401 静默且当前 401 正常登录保护（`authentication`）。可用括号内参数单独运行。

## 项目资源响应竞态

启动默认 5173 Vite 后运行 `npm run test:resource-response-races`（`RESOURCE_RACES_URL` 可覆盖）。真实 Chromium、8 秒 FFmpeg 合成视频、Python ASS codec、IndexedDB 与可控 HTTP，不写应用数据库。十六组可单独传 `workspace` / `authentication` / `completion` / `pagination` / `reload` / `reentry` / `archive` / `settled` / `recovery` / `isolation` / `denial` / `attempt` / `reselect` / `feedback` / `cancellation` / `search`：验证轮询/重返/底层重载的旧成功不能解除较新 403/404 只读、较新成功可恢复且编辑器/内存及持久草稿保留；迟到 401 静默且首次工作区/项目列表取消后自动重读；已恢复路由迟到取消不增加请求、不隐藏原编辑器/内存及持久草稿，并保留后续撤权状态；组织持续 503 时当前列表独立恢复/直接重试；旧总数不提前回退有效第二页，所有读取结束后采用有效总数校正，覆盖较新 503 先/后返回且保留其反馈；相同新 revision 的焦点成功不取消显式重载，底层成功替换不自行清理草稿；旧路由拒绝不隐藏新成功确认的编辑器，当前路由错误可由新检查恢复；双 503 保留路由错误及直接重试，隐藏期间旧轮询成功不能恢复新路由，原编辑节点/内存及 IndexedDB 草稿保留；用户切换状态/搜索/页码隔离旧错误与在途重试，同查询重试仍保留反馈；已恢复路由在后续撤权时保持只读编辑器，旧路由 404 不重现；路由重试建立新恢复门槛；重选任一当前状态标签回首页清除旧页错误；搜索在防抖期间改回已生效的空/非空查询时，保留第 2 页、错误、重试入口和请求数，真正改变查询仍回首页并隔离旧反馈；成功项目检查只清除项目反馈，保留组织错误和用户导出失败；手动保存（包括拆分稿）确认归档后旧 active 不解除只读，真正较新恢复仍生效。脚本结束关闭浏览器并删除合成媒体临时目录。

## ASS 独立引擎兼容性

`npm run test:ass-compatibility` 在 Node 中直接加载已安装 JASSUB WASM 与仓库 Noto Sans SC 字体，不需要 Chrome、FFmpeg、HTTP 服务或数据库。仅将引擎的文件传输适配为本地 WASM 字节，不替换解析/渲染。检查 F1–F4 及复核 R1–R3 的真实解释差异、受支持 ASCII 数字/语法空白、完整语料的事件/样式/顺序及字形几何与位图哈希往返；每条有效 Cue 还将模型 style_id 解析出的名称/字号/字体与实际引擎引用直接比较。受影响的 Default/Emphasis 分别在 2s/3.6s 渲染，避免只在未受影响时刻比较。明确区分 libass 的文件行尾空白处理与 DTO 原文保留。它不是完整浏览器预览验收，浏览器生命周期/播放/Canvas 路径仍由 `test:ass-preview` 覆盖。

## 窗口化回归

```sh
CUE_WINDOW_URL=http://127.0.0.1:5280 npm run test:cue-window
```

`cue-window.mjs` 组合连续多行/软换行、阈值交接、删除锚点及原完整列表行为。`cue-window-deletion-checks.mjs` 覆盖删除后仍超过 200 行、短后继偏移截断、无后继时前驱回退及滚动钳制。测试使用隔离身份和字幕 HTTP 夹具，不需业务数据库或媒体文件。

## 生产性能测量

先按根目录 README 启动本机 Django（默认 8000）。测量只调用无状态 ASS 接口；身份/个人设置为隔离夹具，无需登录或写入业务数据库。在 `frontend/` 构建并开启预览：

```sh
npm run build
npm exec vite preview -- --host 127.0.0.1 --port 5280 --strictPort
```

另一个终端运行：

```sh
PERF_URL=http://127.0.0.1:5280 PERF_OUTPUT=/tmp/cuerelay-performance.json npm run test:browser-performance
```

默认覆盖 100/199/200/201/500/2000 行、1×/4× CPU、每项三轮。每轮输入 24 字（50ms 间隔）、搜索四字（80ms 间隔）、播放五秒、20 次往返滚动。201 行另测三次删除→200→原生滚动→撤销及阅读位置。可用 `PERF_COUNTS=201,2000 PERF_RATES=1,4 PERF_ROUNDS=3` 缩小范围。

`performance-fixtures.mjs` 是字幕与素材生成入口：固定混合行高文本、30 秒黑色视频、双声道 48kHz AAC，FFmpeg 命令随代码保存。媒体和结果写入新的系统临时目录，不依赖历史机器上的夹具；JSON 路径会打印出来。输出目录需已存在。要求真实本机序列化/JASSUB/WASM ready，服务失败不能算有效样本。

输出包含原始逐轮输入统计、Long Tasks、CDP `LayoutDuration`/`LayoutCount`/`ScriptDuration` 差值、字幕行几何读取次数与耗时。两次 RAF 是输入延迟代理，**不是 INP**；CDP 布局耗时为阶段总量，几何读取耗时是带插桩的同步调用总量，两者不能相加。100ms 末尾等待用于交付 RAF/Observer，各场景一致。限速不代表真实低端设备；本驱动不测远程网络预览。fixture 与旧外部性能脚本不同，历史数值不应直接作严格 A/B 对比。比较实现应固定此驱动、构建模式、硬件和浏览器，多轮交替测量。

## 真实媒体与进程内存

```sh
MEDIA_FILE='/absolute/path/video.mp4' MEDIA_ASS='/absolute/path/subtitles.ass' \
  MEDIA_OUTPUT=/tmp/cuerelay-media.json npm run test:media-memory
```

使用相同的生产预览/Django。字幕通过唯一后端 codec 读取，原始媒体和字幕只读。默认八轮，每轮重新选片、远距离定位、播放、字幕选区试听、隐藏恢复、关闭预览并离开页面；每轮卸载后等待五秒，最终关闭 context 后再观察 30 秒。`MEDIA_CYCLES` 和 `MEDIA_RELEASE_SECONDS` 可延长观察。

另启动 Vite 开发服务后，可指定 `MEDIA_DEV_URL=http://127.0.0.1:5173`，增加既有 `experiments/audio-lifecycle.html` 的同文件重新选择、区间变化和 React 卸载。生产固定选片流程不因测试而放宽；开发探针结果单独记录。

每秒通过 CDP 获取本次 Chrome 的进程 ID，再由 `ps` 获取 RSS，按 browser/renderer/GPU 等进程类型汇总。结果只含规格/计数，不含媒体、完整字幕或文件名。当前 RSS 采样依赖 macOS/Linux 的 `ps`，不能在 Windows 原样使用。RSS 总和可能重复计算共享页面，不是独占物理内存、GPU 显存或精确 WASM 分配；一秒采样也可能错过峰值。Worker terminate / AudioContext close 计数表示调用次数（JSON 的 terminated / closed），不是原生内存释放证明；预算检查和有限观察中的平台内存趋势也不能证明无泄漏。真实素材规格、轮次和总时长必须一起报告；普通双声道素材不能代表高规格多声道验收。

## 术语表

`npm run test:glossary` 使用 GLOSSARY_URL（默认 `http://127.0.0.1:5227`），先启动相应 Vite；真实 Chrome、合成视频和纯 ASS codec，术语 HTTP 是有版本冲突/迟到响应的内存 fixture。覆盖组织设置维护/默认只读/项目fork快照/双向隔离/搜索/失败保留/冲突重载、管理员切回默认/归档、同侧栏断点、光标插入/选区/切行/历史、IME/快捷键及无字幕保存、播放器不重建、真实 App 项目/账号替换和撤权隔离。截图和结果写新临时目录。真实 PostgreSQL 并发/权限/迁移另由 projects.test_glossary / test_glossary_migration 验证。

真实组织维护→项目fork→修改旧词条/新增词条双向隔离→刷新持久化另有 regression/workspace.spec.mjs 的 organization glossary fork stays isolated；由 Django browser_tests.regression 自动播种隔离库和启动后端/Vite，不使用HTTP fixture。

## 中英文 / 伪本地化

`npm run dev -- --port 5240 --strictPort` 后运行 `node browser-tests/workspace-review-regressions.mjs`（可用 `WORKSPACE_REVIEW_URL` 指向其他 dev/production preview）。使用 Chromium、真实 Python ASS codec 和隔离 HTTP fixture，覆盖会话失效后普通下载包含未保存字幕、QC 警告继续/格式错误阻止，以及旧设置 GET 在语言 PATCH 成功前/后返回、GET 在写入期间启动和后续远端刷新。可传 `F1` / `F2` 单独运行；不需要数据库或真实媒体。

同服务运行 `node browser-tests/settings-response-races.mjs`（`SETTINGS_RACES_URL` 可覆盖）。七个场景覆盖登录后首次 GET 与语言保存交错、迟到音频/快捷键 PATCH 不覆盖新语言、迟到语言 PATCH 不覆盖新音频，以及成功语言选择与首次/远端 GET 的两种返回顺序、pending/failed 选择在加载完成后保留与成功重试后正常远端刷新。断言首次 ready、未修改的服务端字段、表单重挂载后的 App 设置和成功选择在两次后续刷新中不遮蔽服务器值；可传 `initial` / `personal` / `language` / `remote` / `lifecycle` 分组运行。HTTP 为可控提交后延迟响应的完整快照，不需要数据库；支持生产 preview。

`npm run dev -- --port 5238 --strictPort` 后运行 `I18N_URL=http://127.0.0.1:5238 npm run test:i18n`。复用 Chromium、真实 codec/JASSUB/音频 Worker 与隔离 HTTP fixture，语言矩阵从 shared/languages.json 派生。覆盖主要设置/项目/手册/编辑页面及弹窗、受限 QC 面板、行菜单、粘贴覆盖和草稿/选择/历史/本机句柄/媒体保留；OS picker 权限与剪贴板正文是本次 fixture 的受控输入。

layout-checks.mjs 只检查页面边界、指定 surface 和关键按钮的裁剪/实际命中可达性；允许表格/列表/顶栏拥有的内部滚动，不做所有 DOM 的全局溢出判死。截图固定字体、时间戳、动画和合成片源，输出临时 PNG/results.json；第一次输出不自动成为批准基线，人工只需检查新增/改动区域。既有脚本均明确 zh-CN，真实后端回归另有英文场景。命令及新增语言验收见 [国际化维护](../../docs/internationalization.md)。

构建并启动 5239 端口的生产预览后，运行 `I18N_PRODUCTION_URL=http://127.0.0.1:5239 npm run test:i18n-production` 和 `HANDBOOK_URL=http://127.0.0.1:5239 HANDBOOK_PRODUCTION=1 npm run test:handbook`，分别检查英文预编译手册/双语许可页和既有中文手册交互。

## 隔离专项入口（2026-11-22）

从仓库根目录运行 `.venv/bin/python scripts/run_isolated_regression.py --suite specialists --pg-bin /absolute/postgres/bin`，自动建立一次性PostgreSQL、真实后端和envFile:false Vite，串行复用video-restore、audio-timeline、audio-audition三脚本；显式提供一次性登录和`BROWSER_TEST_CHANNEL=bundled`。原npm命令默认仍使用系统Chrome。`--specialist audio-timeline`只选择该命名脚本，结果按实际1项计；不使用skip/自动重试。证据、超时与服务清理均由runner拥有，独立结果不计入统一Chromium52条。

旧专项已同步现有契约：稳定style_id对应选项名称、role=alert、导入保留视窗后的显式Home、精确状态等待、显式选行可定位视频、时间戳下载及下载正文、同页导航与明确放弃未保存稿后清理；没有放宽预期时间/像素/PCM/清理断言或添加固定sleep。真实听感和OS权限仍需人工。

`--suite media --production-app`提供180秒/48kHz/5.1、16MiB文件预算的合成媒体闭环；`--suite platform --browser firefox|webkit`为兼容评估，mac14冻结WebKit的显式兼容驱动/生产选项与原失败记录见 [测试手册](../../docs/testing.md)。全部实际执行统计、失败历史、版本及待人工边界归该手册和 [覆盖矩阵](../../docs/testing-coverage.md)，不在本目录重复维护另一套结论。

参考字幕位于视频下方的布局实验：`npm run test:reference-layout`（默认已运行的 `http://127.0.0.1:5173`，可设 `REFERENCE_LAYOUT_URL`）。真实 Chrome/合成媒体，隔离 HTTP 夹具；覆盖四种窗口、参考有无/收起/长文本/多匹配/无匹配、分栏拖动、编辑和播放可用性。实际验证与既有测试限制见 [实验记录](../../docs/plans/reference-below-video.md)。

## 参考字幕完整滚动及生产性能对照

`npm run test:reference-scroll`（`REFERENCE_SCROLL_URL`，默认生产 preview 5282）覆盖 5000 条真实 parser 验证的数据、首尾滚动、主表重复定位、真实视频/音频时钟、手动浏览/原生复制、宽高变化、隐藏/收起和替换。`npm run test:reference-layout` 可用同一生产服务，变量为 `REFERENCE_LAYOUT_URL`。

`npm run test:reference-performance` 在同一个 Chrome 进程中交替比较 `REFERENCE_PERF_URLS=baseline=http://127.0.0.1:5281,updated=http://127.0.0.1:5282`，默认 `REFERENCE_PERF_COUNTS=500,5000`、`REFERENCE_PERF_ROUNDS=3`；`REFERENCE_PERF_OUTPUT` 指定原始 JSON。每轮为独立 context 和相同 30s 合成 MP4、100 条主字幕、含软/硬换行、重叠/间隙/零时长/空段的有效 SRT。输出展开/远距定位到绘制延迟、CDP Task/Script/Layout 总时间、长任务、RAF 帧间隔与挂载节点数；另测收起参考的播放成本作为工作区背景成本参照。原版不能进行完整滚动，因此连续滚动比较重放相同输入，实际浏览距离不同；不应把这项差值解释为等量业务工作的回退。内存不作不可靠归因。

Chrome 使用 `--disable-audio-output` 保持本机无音频设备时的原生渲染时钟工作；未替换 AudioContext、PCM 解码或 position getter，听感仍需人工验收。完整复现步骤和结果见 [实测记录](../../docs/experiments/reference-scroll.md)。

## 参考字幕响应竞态

`REFERENCE_RACES_URL=http://127.0.0.1:5291 npm run test:reference-response-races`，需先启动对应 Vite 开发/生产预览。真实 Chromium 与可控 HTTP 夹具，不使用业务数据库；ASS 夹具来自 Python codec，预览明确禁用。六组（七个场景）可单独传 `reload` / `reload-clear` / `settings` / `settings-clear` / `lifetime` / `revision`：相同正文 revision/status 的旧底层重载不得覆盖较新观察参考或复活已清除内容，观察不接纳远端正文，较新权限不会被旧重载恢复，较新正文 revision 阻止旧重载且仅新显式重载接纳正文；已提交 PUT v2 迟于刷新 GET v3 时，完成提示/候选清理但保留 v3（包括清除），下一次清除/上传须用 v3 并成功；会话禁用或同页切换到独立版本的另一项目后，迟到写不能改变快照、候选或反馈。原保存、撤权、草稿和真实媒体保留另由资源响应竞态套件覆盖。每组关闭独立 context，结束关闭浏览器。

批量安全专项（独立 Chrome，需本地 Vite，工作区专项使用真实 ASS API）：

- `DIAGNOSTICS_URL=<dev-origin> AUDIT_OUTPUT=<new-json> node browser-tests/batch-diagnostics-sensitive.mjs` 用真实工作区、合成视频和虚构字幕执行全部替换、撤销、重做。检查原始 ASS 和可见凭证、标签边界、未采样及命中但未改动的行、同行和跨行凭证副本（包括跨到赋值标签的副本）、无凭证对照、局部脱敏，以及跨 512 UTF-16 单元边界的原始和 ASS 可见 JWT。冻结旧页以同账号重开后，检查两页运行各自的 `startDiagnostics` 时三次编辑及即时下载。输出每步正文、完整下载 JSON 和 IndexedDB 行。
- `DIAGNOSTICS_URL=<dev-origin> AUDIT_OUTPUT=<new-json> node browser-tests/batch-diagnostics-storage.mjs` 使用冻结的无标记及 v2/v4 写入器检查四个物理升级起点、无标记和 v2–v6 迁移、50 条合法 v7 批次、新旧页面交替空收集零写回、重开和超时释放，以及 8 KiB/1500 条/2 MiB/24 小时预算。冻结差异在 `fixtures/batch-diagnostics-v2/` 和 `fixtures/batch-diagnostics-v4/`，共同依赖复用原冻结文件。v5 使用审查样本建立物理版本 3 的旧库，v6 使用含虚构 JWT 前缀的物理版本 4 旧库。
- `DIAGNOSTICS_URL=<dev-origin> AUDIT_OUTPUT=<new-json> node browser-tests/batch-diagnostics-identity.mjs` 需真实本机 Django 和隔离账号，通过 `DIAGNOSTICS_TEST_ACCOUNT_A`、`DIAGNOSTICS_TEST_ACCOUNT_B`、`DIAGNOSTICS_TEST_PASSWORD` 传入两个虚构账号及同一测试密码。冻结旧页和新版分别发起 A→B→A 及退出，无广播场景同时关闭 Cookie Store 事件。检查旧页无会话重查时的真实下载、持久代次、组织过滤、迟到操作及旧 fence 写入拒绝。隔离页以真实 Django 响应覆盖查询先于及晚于 B 登录到达两种顺序，分别忽略响应正文和经过账号客户端。
- `DENSE_BEFORE=<directory-containing-src> AUDIT_OUTPUT=<new-json> node browser-tests/batch-diagnostics-dense.mjs`：无降速 Node 密集匹配，需将冻结 before-fix-src 复制为该目录的 src；按 256/512/1024 重复、10 行、热身后交替十五轮。

本轮实测与边界见 [第三轮修复记录](../../docs/experiments/batch-diagnostics-review3-2026-11-26.md)。上一轮冻结基线见 [第二轮修复记录](../../docs/experiments/batch-diagnostics-review2-2026-11-25.md)。

会话顺序回归使用系统 Chrome、新浏览器上下文和真实本机 Django。准备仅包含虚构账号的一次性 SQLite 测试库，配置独立的 Django settings，沿用 `application.test_settings`，仅将数据库指向临时文件并加入 Vite Origin 到 `CSRF_TRUSTED_ORIGINS`。运行迁移并建立两个测试账号，然后以 Vite 代理 Django。进入前端目录运行：

```sh
DIAGNOSTICS_URL=http://127.0.0.1:58344 \
  DIAGNOSTICS_TEST_SQLITE='/private/tmp/<disposable-run>/review.sqlite3' \
  DIAGNOSTICS_TEST_ACCOUNT_A='<fixture-a>' DIAGNOSTICS_TEST_ACCOUNT_B='<fixture-b>' \
  DIAGNOSTICS_TEST_PASSWORD='<fixture-password>' npm run test:diagnostic-identity-order
```

测试按场景分别检查 Django 用户、浏览器 Cookie、客户端接纳结果、物理 owner/fence/事件和实际下载。测试只更新由当前 Chrome 上下文刚创建的测试会话到期时间，临时数据库和 Vite Origin 必须属于同一次运行。响应顺序由正文或真实 Django 最终响应的交付门控制。无头登录和退出使用真实 Django Cookie，仅在夹具中移除诊断头与标记，同时检查迟到正文和排队确认的共享 fence。另有原生 IndexedDB 写请求回滚与旧冻结通知对照。


TXT 持续填轴：`TXT_FILLING_URL=http://127.0.0.1:5297 npm run test:txt-filling`（先在该端口启动 Vite）。默认Playwright配套Chromium，可用 `BROWSER_TEST_CHANNEL=chrome` 显式选择系统Chrome；使用 ffmpeg 合成音视频、真实 Python ASS codec、IndexedDB/Web Locks/Web Audio，HTTP 身份与项目为隔离夹具，无业务数据库写入。覆盖三次鼠标拖选、源稿保护/Unicode/历史、刷新恢复、长文滚动、账号/标签页隔离、存储失败重试、显式项目保存、撤权/隐藏/取消迟到结果与宽窄截图。OS 原生文件选择器及真实中文输入法需另外手动检查；IME 回归在真实浏览器分发合成事件验证门禁。

已保存 TXT 恢复：相同环境运行 `npm run test:saved-txt-recovery`。与填轴专项共享 `txt-filling-fixture.mjs`，检查退出/保存/重复刷新后静默继续且无重复记录、普通保存、未保存正文/时间、版本及快照差异、多候选、只读、活动/已关闭标签页、失败和迟到 revision 查询。使用隔离项目接口，不写开发数据库。

Tab 切换回归还覆盖：工作区背景/按钮焦点下直接编辑、无原生选区时的默认目标、G 后直接编辑下一段、真实点击未填文字后跨字幕表焦点记忆、已填/跨片段选区只编辑未填目标、undo/redo 后目标有效性、全部填完明确提示，以及原生 select、测试注入的输入框/contenteditable/dialog 和 IME/Shift+Tab 门禁。继续覆盖双击原生选词、Tab/Esc 光标及反向选区交接、CRLF/emoji 偏移、长按、离焦不抢焦点、实际音频存在时编辑 Space/G 不触发业务命令、手动滚动保持。


G 安全替换专项仍归同一 `test:txt-filling`：本稿重选、缩短/扩展/不重叠来源释放，重复分配只导航，恢复资格，普通改后改回及 undo/redo，其他稿/既有译文拒绝，跨其他分配拒绝，替换候选 ASS 失败及撤权/隐藏/取消迟到结果，宽窄替换状态截图。执行结果见 [安全覆盖记录](../../docs/plans/txt-filling-safe-replacement.md)。

## 保留的项目重载能力（2026-12-03）

生产顶栏不提供常驻重载按钮。资源响应竞态的 reload 分支和参考响应竞态的 reload/reload-clear/revision 分支改用开发夹具 `experiments/workspace-reload.html`，直接组合真实 useWorkspace 与 EditorWorkbench，验证保留的 reload API、乱序屏障、权限/参考接纳及原实例/草稿保护。该夹具不经过 App 未保存确认，不用于验证生产放弃流程，也不应作为用户入口。App 的备份、取消、明确放弃和重新进入由其余浏览器/真库回归通过 CueRelay 首页链接触发；干净项目的远端正文接纳可用浏览器刷新。

本轮实测通过：`npm run typecheck`、`npm run i18n:check`、`npm run build`；隔离 Vite 下的 `resource-response-races.mjs workspace` / `reload`、完整 `reference-response-races.mjs` 和 `workspace-navigation.mjs`。另以真实 App、隔离 HTTP、合成视频验证顶栏无重载按钮，保存/填轴/导出仍可见，取消保留原编辑节点和草稿，`workspace-exit.mjs` 的明确放弃后重进会创建新实例、采用服务器正文且不留下恢复候选。

未将旧专项失败记为通过：`workspace-history.mjs` 到达 `workspace-history-projects.mjs` 原有的隐藏实例场景时，未保存内容触发离开确认，脚本却直接等待工作区隐藏，未到达本次迁移的放弃/重进断言；`style-management.mjs` 的旧设置页夹具缺少 speaker-rules 响应，在到达本次迁移路径前失败。这些旧场景未在本轮扩展修复。真库 regression 场景已迁移入口，本轮未执行 PostgreSQL 端到端回归。


## 字幕表头筛选

`npm run dev -- --port 5308 --strictPort` 后运行 `npm run test:cue-filters`（`CUE_FILTERS_URL` 可覆盖）。真实 Chrome、Python ASS codec、合成 MP4 与独立 HTTP fixture，无业务数据库写入。480 行反向 ASS 顺序夹具覆盖样式 OR/跨列 AND、零结果、选项搜索、完整行号、240 行跨虚拟窗口全选、批量时间平移和完整项目保存、暂留编辑行/时间草稿/Shift、限定查找替换及完整下载 ASS。另检查 Escape/外部关闭/IME、列宽拖动、QC/术语、实例恢复/替换、可见文本空值/标签/转义、QC 隐藏定位、现有样式/剪贴板/删除与 TXT 完整范围、英文 390px 窄屏和表头内部横向滚动。临时目录打印截图与 results.json，截图需实际查看。已知其他专项失败及 HEAD 对照见 `docs/plans/cue-column-filters.md`。

## ASS 源文件兼容性报告

`npm run test:ass-report`（默认本地 Vite `http://127.0.0.1:5312`，`ASS_REPORT_URL` 可覆盖）使用真实 Python 格式校验与 Chrome，账号/组织/项目为隔离 HTTP 夹具，不写业务数据库。覆盖两个导入入口、多标签/Comment/原始行时间、BOM/CRLF、拒绝后保留本地内容、更换/移除文件、实时中英文切换、200 项截断及 390px 布局。输出截图到新建系统临时目录。


## 旧专项的当前入口（2026-12-05）

`test:cue-window`、`test:subtitle-line-menu`、`test:workspace-history`、`test:style-management` 及使用 `txt-filling-fixture.mjs` 的专项默认使用Playwright配套Chromium（先运行 `npx playwright install chromium`）；`BROWSER_TEST_CHANNEL=chrome` 可显式选择系统Chrome，`bundled` 也仍可显式选择配套浏览器。其他专项保持各自原有浏览器选择。系统Chrome更新器可能继承测试管道，使浏览器进程退出后 `browser.close()` 仍不结束；不能用强制成功退出代替清理验证。

启动独立Vite服务后，可将下列变量指向同一个origin，分别运行：

- `CUE_WINDOW_URL=<origin> npm run test:cue-window`
- `LINE_MENU_URL=<origin> npm run test:subtitle-line-menu`
- `HISTORY_URL=<origin>/workspace/local npm run test:workspace-history`（此旧变量接受完整页面URL，项目子场景取相同origin）
- `STYLE_MANAGEMENT_URL=<origin> npm run test:style-management`
- `SETTINGS_RACES_URL=<origin> npm run test:settings-response-races`
- `TXT_FILLING_URL=<origin> npm run test:txt-filling`；同变量支持 `test:saved-txt-recovery` 和 `test:txt-filling-reference`

离页专项按当前契约验证：干净工作区才隐藏保留；未保存内容需取消/保存/明确放弃；进行中的粘贴禁止放弃，离页弹窗下完成的旧响应不写入文档。窗口化QC夹具使用非Default样式和明确超限的单行文本，不依赖默认规则产生大量无关警告。样式设置允许字幕/设置文件输入，但不需要视频；设置夹具仅为已声明的GET提供权限/QC/映射快照，其他未知请求仍失败。TXT静默恢复保留项目已恢复的活动cue，不假定刷新后没有选择。

本轮实际结果和保留的历史失败见 [修复记录](../../docs/plans/legacy-test-repairs.md)。前文2026-12-03的失败及对应旧计划中的HEAD对照为历史记录，不替代本轮结果。

## 相邻边界联动

`npm run test:linked-boundaries` 连接隔离 Vite（默认 `http://127.0.0.1:5327/workspace/local`，`LINKED_BOUNDARIES_URL` 覆盖），使用真实 Chromium、FFmpeg 合成视频与 HTTP fixture，不写业务数据库。逐上下文模拟 Windows/macOS 的 navigator.platform，检查对应 Ctrl/Command、错误修饰键、双向草稿预览/原子提交、普通右键拖动、取消/迟到事件、一步撤销重做和 IndexedDB 恢复。`BROWSER_TEST_CHANNEL=chrome` 使用系统 Chrome；默认使用 Playwright Chromium。操作系统原生事件差异仍需实机验收。

自动打空轴实验偏好（2026-12-19）：仓库根目录执行 `node frontend/browser-tests/auto-timing-preference.mjs`，自行启动仅回环Vite，真实App/PersonalPanel配合隔离HTTP设置与合成MP4，验证默认隐藏、保存失败保留草稿、刷新、开关入口、关闭时取消Worker、迟到GET字段保护及账号隔离。Worker替身仅验证生命周期，不宣称本脚本验证真实推理；原 `auto-timing.mjs` 显式启用偏好，继续拥有真实模型/应用/TXT/撤销与项目门禁验证。后端持久化及迁移另由Django回归验证。


## 统一专项入口（2026-12-25）

`scripts/browser-regression/feature-specialists.json`维护23项已接入的脚本（原12项+近期11项）。清单声明脚本路径、工作目录和可选共享Vite地址，`platform-tests/features.spec.mjs`逐项保留退出码/耗时/日志；不把脚本内部检查点或fixture写入视为真库E2E。近期接入项目设置、设置竞态/等待/重挂载、联动边界、时间轴/循环试听/垂直缩放、自动打轴/实验偏好及离线报告。使用`--suite feature-specialists --feature-specialist <script>`可独立选择，`all`另含Benchmark单元/类型检查。官方人声通过`--vad-human-wav`传给auto-timing；自行启动的偏好专项仍从仓库根目录运行，其余路径按清单，不依赖调用者cwd。命令、覆盖边界和本轮结果见[测试手册](../../docs/testing.md)、[本轮记录](../../docs/plans/current-regression-integration.md)。

## 智能拆分与统一手动保存

`npm run test:editing-operations`（EDITING_URL，默认 http://127.0.0.1:5189/workspace/local）组合 `smart-split-checks.mjs` 和 `project-split-checks.mjs`，使用配套 Chromium、合成 MP4 和真实 Python codec。覆盖双向定位顺序、跨焦点/红线拖动、连续拆分、实时视频与单次/循环试听（含循环重启）、空轴、换行、Unicode、IME/229/长按/原生输入、时间草稿、防重入、失败恢复和撤权后迟到结果。所有项目写入均只在显式保存，fixture 不构成数据库落库证据。真实落库/草稿恢复/冲突由统一 `test_smart_split_manual_save` 验证，见 [编辑操作](../../docs/editing-operations.md)。

参考转空轴专项：`npm run test:reference-timing`（TXT_FILLING_URL 指向隔离Vite），已加入 feature-specialists 清单，可用 `--feature-specialist reference-timing` 独立运行。真实 App/codec/媒体/IndexedDB 配合可控 HTTP 验证候选等待期间参考替换/清除/撤权/取消、完整格式拒绝、空项目、TXT 门禁及本地/无参考页签。真实创建、隐藏行及未保存正文保护、单步历史、选行定位和手动保存重载见 Django test_reference_timing_creation/workspace，非 fixture 落库推断。


## QC 显式修复

`npm run test:qc-fixes`（QC_FIXES_URL，默认 http://127.0.0.1:5338）复用 TXT 夹具的真实 codec、合成媒体、IndexedDB；HTTP 资源隔离，不写业务数据库。24个检查点覆盖155行完整范围/隐藏及100项之后问题、七类单项、默认勾选/零改动/取消、联动草稿、单步历史、同写法术语/歧义、ASS/SRT手动继续、迟到响应/权限/账号/规则/术语/换页门禁、格式失败和英文390px键盘关闭。临时目录有 qc-fixes-results.json 与截图，须实际查看。真实保存/revision/刷新另由 regression/qc-fixes.spec.mjs / test_qc_fixes_workspace 和最终ORM核对。
