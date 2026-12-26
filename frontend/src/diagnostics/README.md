# 浏览器诊断 v1

默认启用，入口仅在个人设置正文中的「导出诊断信息」，直接下载单个缩进 JSON，不请求后端、不上传、不提交字幕、不移动媒体、不调用 undo/redo。登录页、初始会话检查页、其他页面及公共顶栏不提供导出按钮。诊断文件包含实际编辑的字幕正文，发送前可自行查看。按钮通过 onError 回调把下载错误交给 SettingsPage 在顶栏显示，诊断模块保持叶子依赖。

## 所有权与接入

`diagnostics` 是叶子模块，只向下依赖 contracts 与浏览器 API。`schema.ts` 定义格式/预算，`safety.ts` 负责安全投影，`recorder.ts` 负责有限内存/顺序/账号代次，`storage.ts` 负责 IndexedDB，`http.ts` 是无业务知识的 HTTP 包装，`export.ts` 生成摘要与下载。`index.ts` 组合全局异常监听、显式状态提供者与可选跨标签页身份失效通知。

业务模块显式调用 `diagnostics.record(module, action, outcome, EventData, scope?, context?)`。异步任务开始时捕获 `scope()` 和 `contextSnapshot()`，完成时交回，防止旧任务误归新账号或新页面。`reportFailure(module, action, reason, origin, operationId?)` 必须接收操作开始时由 `captureDiagnosticOrigin()` 捕获的 scope/context，不提供报告时的默认归属；同账号切页保留原组织/项目，账号代次变化则丢弃旧错误。它区分 error/conflict/cancelled/stale/unknown，原始异常留在业务显示路径。`noteIgnored` 只聚合配置过的快捷键被 IME、焦点、只读、隐藏或弹窗阻止的次数/原因，不采集原生键值。

`workspace-ui/edit-diagnostics.ts` 观察现有不可变 EditState 引用和明确命令描述；连续输入/手势合并后生成逐行增量，包含前后正文、时间、样式引用、删除/增加，以及白名单样式和脚本字段。`use-edit-history` 在现有分组边界通知观察器，诊断自己的停输定时器和导出 flush 不结束历史分组。IME、粘贴及未失焦输入通过已生效的业务状态采集。没有第二份可写字幕状态，不保存原始 ASS source 或完整快照，记录不能恢复文档。

### 批量采集边界

全文/选区时间平移、时间轴后处理、全部替换、QC 文本修复及其实际历史步骤的 undo/redo 使用 `EventData.batch`（向后兼容的 v1 可选字段）。命令的纯转换在已有遍历中累计实际行数/替换处数，按保留的不可变引用在事件顺序中选首、中、尾最多八行；不先构造逐行事件。全部替换先等待 `exportAss` 完整候选 ASS 预检，返回后再次检查快照、权限及取消状态才接纳；时间平移通过本地 `validateInterval` 后同步提交，不等待 ASS 导出或预览。因此平移成功后，后续预览仍可能因完整 ASS 序列化失败而报错；诊断成功仅表示历史步骤已接纳。单次替换、普通编辑、输入/IME/手势、导入、样式等仍使用原精细路径；HTTP、错误和预览事件独立保留。失败、零修改和过期结果没有批量成功事件。

`contracts/batch-edit` 是无 recorder 依赖的共享投影；diagnostics 不导入工作区状态。工作区适配器先安全投影并限制字符串，再将稳定 `operationId` 和小描述附在实际 EditStep；历史分支/限额/baseline 负责其生命周期。观察器先 flush 未完成的普通编辑，再记录一条 `editor/batch_edit`，跳过整步文档和时间草稿 diff。对应 undo/redo 各一条，复用原 ID，附方向、类型、行数和原操作参数/样本；样本 before/after 始终表示原操作方向，用 direction 解释撤销。原事件被淘汰后仍可独立理解。

`safeData` 对批量事件的外层仅允许 `operationId/batch`，不混入普通 before/after 等字段；记录和 IndexedDB 写入/读回均强制最终 8192 字节上限。`safeBatch` 仅投影 ID、类型、方向、范围/偏移或查找/替换、准确计数及样本时间/正文。查找/替换最多 256 个 UTF-16 单元，ID 最多 100，沿用 contracts/sensitive-text 的有界前缀规则。全部替换样本用完整原文与 ASS 可见文本识别并遮挡凭证，再按 512 个 UTF-16 单元限长。全部替换检查命中行的原始 ASS 和可见文本，包含敏感范围左边界、实际改动后的范围，以及命中但正文相同的行。命中触及敏感范围、参数复用完整值，或任一选中样本的前后原文或可见文本脱敏后仍含完整凭证副本时，EditStep 隐藏 query/replacement 和全部样本的 beforeText/afterText，保留计数及样本 ID。凭证来源行可以在样本之外。检查包括跨到脱敏保留的赋值标签的副本。带标签的值可被完整遮挡且无残留副本时保留可用正文，计入安全截断。`batch.ts` 按**最终安全 JSON 的 UTF-8 字节数（包括事件外壳）**限 8 KiB，先缩短样本文本，仍超预算才均匀减少样本，优先保留参数/计数。历史保存的是有界安全描述。

`sampledCueCount/omittedCueCount` 表示有意采样，正常 5000 行保留 8、未采集 4992，不标记 truncated；`safetyTruncated/event.truncated` 表示脱敏或字段缩短；`sampleBudgetReduced` 表示字节预算额外减少样本；coverage.evicted 表示事件窗口淘汰。导出 `summary.recentBatchChanges` 给出中文计数说明。总量、过期、owner/scope/context、组织过滤、IndexedDB fence 和存储失败处理保持原契约。

App 提供页面类型与组织/项目 ID、经实际会话响应确认账号；EditorWorkbench 通过 `provideWorkspaceStatus` 提供只读 getter，包含该工作区自己的 projectId/visible，避免隐藏保留实例的 revision 被误认成当前页面项目版本。字幕、File、PCM、revision、保存基准、撤销历史仍归原模块。媒体/Worker 只向诊断叶子报告，不依赖账号或工作区。诊断不反向导入或操纵业务模块。

App 通过 `provideAccountStatus(owner, getter)` 显式提供已确认用户及当前组织的只读信息；`accountStatus` 在导出刷新后校验账号 ID、账号代次和组织上下文，`safeAccount` 只投影 `id`、`username`、`is_dev` 及当前组织的 `id/name/role/can_manage`。不展开完整用户/组织对象，不额外请求账号接口，不持久化这份元数据。未登录、会话尚未确认、账号隔离失效或旧账号提供者返回 `null`；组织未加载或上下文不一致时只省略组织权限。

## 安全与账号生命周期

只接受 EventData 中明确字段。请求记录只有随机 UUID、方法、路由模板、状态及耗时；不观察 headers/body/response body/console/Storage。查询串、任意路径、密码、Cookie、Session、CSRF、Authorization、API key、租约 token、媒体字节/PCM/帧/截图、文件名和媒体摘要均不收集。正文/样式字符串限制长度，并处理可识别的凭证赋值、Bearer、JWT、API key 及本地路径。此处理不是任意字幕文本的秘密检测器；业务正文以外没有表单输入采集。

错误不复制原始 message（可能回显无标签密码）；仅保留类型、固定中文说明及最多 12 个安全源码位置。Worker 在其边界生成同样的安全错误结构，主线程处理 Worker error/messageerror 和已展示的业务错误。不会监听原始 console。

IndexedDB 的 `control.active` 绑定已确认的 owner、库内 fence 和可选浏览器代次。登录和退出由 Django 写随机 `cuerelay_diagnostic_generation`，带代次头的响应必须与当前新版 Cookie 一致。无头响应通过新的会话查询核对身份，并用该查询捕获的 fence 确认。会话查询保留 CSRF 初始化，且响应不更新或删除 `sessionid` 和诊断代次。账号与授权以 Django 为准。旧标记兼容规则见 [账号安全](../../../docs/account-security.md)。

- 会话查询发送前读取共享 fence，解析正文后校验本页请求顺序、Cookie 和已收到的跨页失效信号。IndexedDB 在同一读写事务中比较请求前和当前的 fence。对同一 owner 的再确认保持写入 fence，同时更新确认标记，防止更早的查询改绑账号。两个请求若基于同一个 fence 和确认标记并确认相同新 owner，可共享该 fence 的直接后继。旧 fence 经其他身份中转，即使 owner 又相同，也不能重用。确认标记与直接后继的来源字段只保存在 control 行，用于并发确认，旧行无需迁移。
- Cookie 不变时，确认会话被动过期会轮换库内 fence，并在同一事务清空旧事件。显式响应若到达时，同一新代次已有不同 owner 完成确认，也不能重新绑定。旧确认在 IDB 对控制行排队时会重新比较，身份写入和读写批次在最后一次 IDB 请求时还要检查失效条件，失败会回滚。客户端等待事务完成才接纳共享身份。写批和实际导出共用当前 fence，导出只含当前组织或无组织记录。
- 收到不同 owner 的有效 BroadcastChannel 通知即可撤销本页账号缓存、写入和导出资格。冻结页无法打开新库时发送 `epoch=memory`，旧版可能不带浏览器代次。收到这类不同 owner 的通知同样撤销本页资格，却不会依据通知绑定新 owner 或删除共享记录。同 owner 的内存通知保留接收页的有效 fence。Cookie Store 可唤醒空闲页，批写和导出仍会独立核对当前状态。当前新版标记缺失时，本页仅凭标记变化失去访问资格，覆盖共享记录仍需通过会话确认。
- 无法读取请求前 fence 的查询只能进入内存降级。缺少可用共享校验和广播的页面隐藏账号事件、账号与工作区状态，只保留安全的通用观测，并标记隔离不可验证。同时无法写共享存储和发送通知的页面，能阻止自己的旧账号记录导出，其他页则无法据此得知同代次过期。若其共享 fence 和 Cookie 未变，其他页在自行确认会话或收到有效信号前仍可能导出此前记录。多个降级页面之间的通知只有在接收后才生效。
- 刷新或新开页须先确认身份才能读取旧账号记录。外部 Admin 等途径经现有会话观察识别。兼容部署需同时更新 Django 和前端。

## 预算与持久化

- 全部标签页共用的持久事件：最多 1500 条、逻辑事件 JSON 共 2MiB、普通每条 16KiB、批量每条 8KiB、保留 24 小时；每页内存同样有界。数据库索引/包装行存在少量额外开销。
- 正文单字段最多 4096 UTF-16 code units；字段更短的 ID/原因/样式另有上限。超大事件替换为 `event_size_limit`，安全处理/截断会标记 `truncated`。
- 每 2 秒异步批写新事件，不逐操作序列化整份记录。身份确认/切换取消待写定时器时同步清空句柄，让新身份的下一条事件重新调度。游标读取有界缓存，按旧事件优先淘汰。刷新、导出、后续批写会清理过期记录；关闭浏览器时不后台运行过期清理。
- 内存保存待写事件和有限近期持久记录；导出前刷新观察器并读取持久缓冲。每次存储等待最多 2 秒（失败后的只读隔离检查另有最多 2 秒）；并发 flush 合并，导出在已有批次之后最多再刷新一次新入队事件。浏览器挂起/突然崩溃不保证最后一批落盘。
- 导出事件预算独立限制为上述 2MiB，缩进后的下载硬上限 8MiB；无服务端读取。失败保留原记录并显示简短重试提示。
- coverage 报告预算、当前页面观察到的淘汰计数、截断数与存储降级。计数不承诺跨关闭页面累计；记录窗口不是完整审计。

## 格式与请求关联

固定键顺序：`summary`（中文、由实际观测派生）、`environment`（构建/页面/能力/只读状态）、`events`、`metadata`（formatVersion=1、coverage、采集说明）。前端可用 `VITE_CUERELAY_BUILD=release-2026.10.30 npm run build` 显式注入公开构建标签；构建来自 `VITE_CUERELAY_BUILD` 和服务端 `X-CueRelay-Build`，未配置明确 `unknown`。浏览器只投影浏览器/系统家族及版本，不保存完整 UA。

`environment.account` 包含上述用户/权限白名单，权限是导出时页面最近已确认的状态。文件名为 `cuerelay-diagnostics-用户名-id-用户ID-dev或user-当前组织角色-时间.json`；无组织角色时省略该段，用户不可用时使用 `account-unavailable`。用户名保留 Unicode 字母/数字及 `_.@+-`，其他字符替换为下划线并限 40 UTF-16 code units；JSON 中用户名保留至 150 字符。文件名和 JSON 使用同一份账号投影及导出时间，不含密码、Cookie、Session、CSRF 或令牌。

事件含 `tabId`、`sessionId`、`sequence`、墙上时间与单调 `elapsedMs`。当前 tabId 标记本次页面标签页来源，刷新创建新来源和新页面会话；旧事件保留其原来源。按同 sessionId 的 sequence 分析先后，不仅靠跨来源时间。`id` 标识事件；`operationId` 可关联已处理错误的操作；`requestId` 只追踪一次 HTTP 请求，未来 command_id 另行定义，本次没有协作协议。

`account-ui/api` 和 ASS/样式客户端共用 diagnosticFetch，不重复维护传输逻辑。开始/完成使用同一 X-Request-ID。HTTP 409 是冲突；网络未收到响应是 `unknown/no_response_result_unknown`，不能断言服务端未提交。主动 AbortSignal 是 cancelled。浏览器 `onLine` 单独展示，服务器可达性为 unknown。错误对象携带 requestId，模块错误可关联请求。

服务端关联/轮换/查询见 [backend/diagnostics](../../../backend/diagnostics/README.md)。代理在进入 Django 前拒绝的请求不会有 Django 日志，只能从浏览器 requestId 和代理日志排查。

## 验证与限制

纯测试：`npm test -- --run`，含本目录 boundaries.test.ts 的模块循环/叶子依赖检查，关注本目录、`workspace-ui/edit-diagnostics.test.ts` 和既有历史测试。`npm run test:compact-layout` 验证个人设置入口、说明文案、顶栏错误和失败重试；diagnostics.mjs 直接调用下载接口验证工作区/离线/初始会话的底层导出契约，不代表这些页面有 UI 入口。重建 recorder 验证持久化时必须设置相同组织上下文，避免组织过滤隐藏目标记录。真实 Chrome：代码修改完成后启动干净进程 `npm run dev -- --port 5194`（测试期间不热更新源码），再 `npm run test:diagnostics`（包含 `diagnostics-errors.mjs`：真实项目设置页延迟保存失败前切组织/切账号）；可通过 DIAGNOSTICS_URL 指定服务。现有历史回归：`HISTORY_URL=http://127.0.0.1:5194/workspace/local npm run test:workspace-history`。

没有会话回放、自动修复/上传、恢复业务数据、日志搜索页、服务端日志下载或开发者控制台。只观测已接入模块和近期窗口；摘要不推断根因。Safari/Firefox、真实磁盘耗尽及崩溃最后一批丢失尚需实机验收。故障注入和实际执行结果见 [验证记录](../../../docs/experiments/diagnostics-v1.md)。

## 中英文展示边界（2026-11-15）

诊断导出按钮现由 page-ui/ExportDiagnostics 组合本模块公开 export 接口并翻译反馈；核心 diagnostics 只新增向下依赖 contracts/messages 的结构化 ResponseUnknownError，不依赖 i18n。已有 JSON 字段/固定诊断说明保持原语义与语言，不跟随界面改写。完整维护/语言验收流程见 [国际化文档](../../../docs/internationalization.md)。

## 存储安全投影与跨版本写入

导出仍为 `formatVersion=1`，IndexedDB 包装行使用 `batchProjectionVersion=7`。旧记录只保存采样后数据，无法恢复原操作的敏感上下文。无标记及 v2–v6 的旧 replace_all 在 apply/undo/redo 三个方向都统一遮挡 query/replacement 和样本两侧正文，设置 `safetyTruncated` 和 `event.truncated`，保留事件及操作 ID、方向、计数、上下文和样本 ID。时间样本和普通事件继续可读。

`cuerelay-diagnostics-v1` 的物理版本从 1–4 升至 5。已有 store 和 `control.active` 原地保留，旧行在升级事务提交前完成清理。旧连接响应 `versionchange` 关闭，旧客户端打开旧物理版本时收到 `VersionError` 并进入降级路径。若首次发现的认证标记与旧 control 代次不同，则按换代清理，即使账号 ID 相同。打开较慢时仍沿用 recorder 的两秒降级时限，已超时的会话确认失去更改 fence 的权限。正常读写继续检查 fence、白名单和字节预算，只在实际纠正行时写回。Chrome 回归 `batch-diagnostics-storage.mjs` 检查冻结写入器、交替空 `collect`、重开和预算；`batch-diagnostics-identity.mjs` 组合真实 Django 登录/退出与冻结旧页，检查轮换、迟到写、组织过滤和实际导出，并用真实匿名会话响应验证登录前、后的两种到达顺序。

已打开的旧标签页刷新后才会采用新投影。迁移范围限 IndexedDB 中的记录，已下载的文件保留下载时的内容。

时间轴后处理通过 `contracts/batch-edit.timing_post_processing` 复用批量路径，只保留去重修改行数及最多八个前后时间样本。安全投影、8KiB预算、undo/redo及中文导出摘要与既有时间平移一致，不收集文档或规则输入副本。

QC 文本修复使用 `BatchChange.kind = qc_fix`，仅保留实际变化行数，`samples` 永远为空。安全边界也会丢弃额外参数和正文；执行/撤销/重做沿用同一步骤 operationId，不走普通逐行 diff。术语可能将 token 等敏感标签改名，前后文本独立脱敏无法保持凭证值保护，因此此命令不采集正文。该投影不修改真实字幕、工作区草稿或保存内容，亦不尝试从旧普通编辑事件推断历史 QC 操作。
