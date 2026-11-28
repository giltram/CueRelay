# CueRelay 性能检测与初步优化方案

执行日期：2026-11-23，Asia/Shanghai。开始 21:29；报告生成 21:54。范围为当前工作区的只读检测和方案草拟，**没有实施优化**。

2026-11-25 收尾核查：额度中断后确认 HEAD、全部原跟踪文件指纹和既有测量证据不变，临时服务已停止；补齐复现说明及最终校验，未重复采样。报告文件日期保留实际检测日期。

## 结论

1. **优先处理批量操作同步诊断开销。** 5000 行、正式 ASS 预览及 5000 条参考共同运行时，4× CPU 下全部替换中位数 477.2ms，时间平移 213.7ms，撤销也反复产生约 190ms 长任务。独立计时探针确认每次调用约 5000 次 `DiagnosticRecorder.record`，其同步累计耗时约 159–175ms。这是本轮最明确的交互瓶颈；无需据此重写表格、历史或媒体架构。
2. **普通输入和参考窗口化总体有效。** 基础 5000 行原速输入 p95 的三轮中位数 9.3ms，组合负载为 14.1ms；参考最多挂载 18 段。短时播放没有 ≥50ms 主线程长任务，但保留了少量较长帧间隔，不能写成所有场景均无卡顿。
3. **整份快照有可量化的重复处理。** 保留工作区的状态观察每 30 秒重新 GET 项目详情；本次 5000+5000 夹具每次响应约 1.51MB，隐藏到列表后仍发生。慢速输入 12 字会启动 12 次完整 ASS 转换，5000 行累计请求体约 9.84MB。前者值得设计轻量观察接口；后者应先补网络与最终画面延迟，再决定调度改动。
4. **有限资源检查未发现持续增长证据。** 已授权本地真实视频 8 轮操作后，离页释放 RSS 约 656–683MiB；关闭 context 后约 492MiB、无 renderer。三次项目切换后始终只留两个当前工作区 Worker 和一个 Object URL。暂不建议调整媒体缓存预算或改造资源管理。

## 环境、基线与隔离

- 实际 HEAD：`1e4be3165fbf25560ca6e0dafe16c58a0131ffd7`。开始及额度中断恢复时 `git status --porcelain` 均为空；恢复检查全部原跟踪文件 SHA-256 一致，没有重启或重复尚在运行的基础矩阵。完整起始指纹见 [source-manifest.json](/Users/wezy/Documents/code/CueRelay/docs/reviews/performance-audit-2026-11-23/source-manifest.json)。
- Apple M3 Pro、18GiB；macOS 14.8.5 / Darwin 23.6.0；Node 26.4.0、Python 3.11.8、FFmpeg 9.0.2；系统 Chrome 147.0.7727.101、仓库 Playwright 1.62.1。1440×900、DPR 1、zh-CN、headless。未安装/升级依赖；未测实际弱设备，未控制其他非测试后台负载、温度和电源状态。
- 将当时工作区跟踪文件复制到 `/private/tmp/cuerelay-perf-audit-stmtom0i/workspace`，复用现有 node_modules/.venv，许可缓存复制到临时目录；构建、中间数据及探针均在系统临时目录。性能浏览器任务串行运行。
- 原生产构建 `npm run build` 成功（包含 i18n 与 TypeScript 检查）。主包 `/assets/index-BSZcPm0r.js`，SHA-256 `7e589fe6495bb9f8dcc1ec6dde4363406d54f9a5a5a31a4cac2076701a11ae3e`，1,065,917 bytes；已有 >500kB chunk 提示，未据此扩展拆包任务。后续一次误在原临时副本执行的重复构建也成功，主 JS 哈希相同；该次发生于原生产测量全部结束后。
- 诊断构建只在**另一临时副本**给 `record` 加调用次数和 `performance.now()` 计时；没有禁用诊断、取消校验或改变业务分支。主包 `/assets/index-Dy_6EGqF.js`，SHA-256 `1cccdb257248964f30c896cb97a85a4ee77735d6bd36b10817eccd91cd1dd552`。补丁见 [diagnostic-instrumentation.patch](/Users/wezy/Documents/code/CueRelay/docs/reviews/performance-audit-2026-11-23/diagnostic-instrumentation.patch)；该构建只用于归因，不混入无插桩性能表。
- 58174 为生产 preview，58176 为诊断 preview，58173 为原 Django 无状态 ASS 接口的线程式 WSGI 测试服务。数据库 socket 指向不存在的临时路径；身份、组织、项目为隔离 HTTP 夹具，未访问业务数据库。未读取 `.env`，没有迁移、业务写入、提交、推送或部署。
- 普通场景复用仓库 30 秒 320×180/25fps、48kHz 双声道合成 MP4；真实视频仅来自既有且历史明确获准的 `local-samples`，只读、不上传，原媒体/字幕及其名称未放入报告证据。ASS 文档仅经本机无状态转换服务。元数据见 [metadata.json](/Users/wezy/Documents/code/CueRelay/docs/reviews/performance-audit-2026-11-23/metadata.json)。

## 方法、实际覆盖与指标边界

| 驱动 | 实际完成 | 条件与边界 |
|---|---|---|
| 原 `browser-performance.mjs` | 7 行数 × 1×/4× × 各 3 轮，退出 0 | 100/199/200/201/500/2000/5000 行；输入 24 字/50ms、搜索 4 字/80ms、播放 5 秒、20 次滚动；正式预览/音频 ready；无项目参考 |
| 原 `reference-performance.mjs` | 500/5000 条 × 3 轮，退出 0 | 100 条主字幕；参考展开、远距定位、90 次滚动、播放/收起播放各 3 秒；此原驱动明确禁用正式 ASS 预览 |
| 校正阅读坐标的阈值探针 | 201 行 × 1×/4× × 3 轮，退出 0 | 只将旧辅助表头坐标改为当前正文容器顶部；删除到 200、原生滚动、撤销回 201，6 轮共无阅读断言失败 |
| 临时组合探针 | 2000/5000 主字幕 × 1×/4× × 3 轮，退出 0 | 始终配 5000 参考；视频、真实 JASSUB/WASM、音频分析均 ready；快/慢输入、搜索、全文替换及撤销、全文 +10ms 平移及撤销、展开/收起播放、双列表滚动 |
| 原 `media-memory.mjs` | 8 轮 + 最后 30 秒，退出 0 | 真实视频重新进入/选片、远距 seek、2 秒播放、Web Audio 试听、隐藏/返回、关闭预览、离页 5 秒及 GC；约 114 秒采样 |
| 校正列表夹具的生命周期探针 | 3 次隐藏/返回和跨项目替换，退出 0 | 首轮可见/隐藏各约 31 秒，后两轮各约 2 秒；同一媒体重新校验和选择；没有让真实数据库参与 |
| 同步诊断计时探针 | 5000 行/4×，3 轮完整数据 | 全部动作和断言完成，错误列表空；Chrome 已退出但 Node 停在关闭等待，随后定向终止，退出 143，**不算整脚本正常通过** |

输入为 DOM `input` 到两次 RAF 的延迟代理，**不是 INP**；表中是各轮 p95/最大值的三轮中位数，不是混合样本 p95。每轮输入 24 样本，查询只有 4 样本，因此查询报告最大值。替换/平移使用页面时钟从程序化 click 到成功反馈/弹窗消失再两次 RAF；包括校验往返，不能等同真实像素呈现时刻。撤销验证了正文/入点恢复，未给出独立精确 click-to-paint 分布。

Long Task 来自页面 PerformanceObserver（≥50ms）；CDP Script/Layout/Task 是阶段累计量，包含阶段尾部固定等待（原驱动 100ms、组合 300ms），不是单次 render/commit；不可与嵌套计时相加。RAF 约 8.33ms，短样本 p95 易量化；脚本、布局、帧间隔、Worker 内计算与 GPU 成本不是同一口径。组合探针本身持续采样帧，应用 RAF 计数排除了该探针循环。

参考 5000 条集中于 25 秒，约 200 条/秒，是高频匹配压力输入，不代表正常字幕节奏；主字幕沿用每 500ms 一行、混合多行文本，部分超出合成片长，未修改正式时间规则。DOM 数为抽样时或驱动特定阶段的挂载数量，不是所有瞬间的严格上界。

API 请求记录数量和序列化 body bytes；响应大小为 fixture/浏览器拿到的未压缩 body，**不是实际远程线上传输量**。慢输入有未记录到成功响应的请求，未将其当成全部完成或精确取消数；未测最终字幕像素延迟。RSS 为 CDP 识别本次 Chrome 进程后由 ps 汇总，一秒采样可能漏峰值且共享页可能重复计数，不是独占内存/GPU/WASM 分配。terminate/close/revoke 计数只证明调用和有限生命周期，不证明原生释放完成。

没有重测旧提交；11 月 7/10 日和参考滚动历史数字仅用于选题，不计算跨驱动、跨版本“提升百分比”。已查阅 AGENTS、架构入口、性能/参考实验、浏览器测试说明、测试手册及 workspace-ui、app-workspace、reference-subtitles、media/audio、ass-preview、subtitle-model、project-data、workspace-drafts 等相关模块契约。

## 量化结果

### 基础交互

单位 ms；数据见 [browser-original.json](/Users/wezy/Documents/code/CueRelay/docs/reviews/performance-audit-2026-11-23/browser-original.json)。

| 主字幕行数 | 1× 输入 p95 | 1× 搜索最大值 | 4× 输入 p95 | 4× 搜索最大值 |
|---:|---:|---:|---:|---:|
| 100 | 10.6 | 24.1 | 13.6 | 28.5 |
| 199 | 10.1 | 30.3 | 21.5 | 47.5 |
| 200 | 13.2 | 32.9 | 21.0 | 47.2 |
| 201 | 10.6 | 13.2 | 10.3 | 10.5 |
| 500 | 10.7 | 14.2 | 11.2 | 12.5 |
| 2000 | 11.0 | 16.0 | 14.9 | 15.1 |
| 5000 | 9.3 | 21.1 | 22.1 | 22.4 |

除 199 行/4× 搜索某轮一个 51ms 长任务外，基础输入、搜索、5 秒播放及滚动均未观察到长任务。201→200 删除原驱动 4× 三轮为 58/58/53ms 长任务；校正坐标的独立重测为 62/57/54ms，撤销均无长任务。校正后同一阅读行偏移 20→20.5px；原速删除布局中位数 7.2ms，4× 为 17.9ms，脚本分别约 15.9/35.3ms。

200 行每轮 24 字输入读取行几何约 10,400 次，201 行约 1,529 次。源码在 200 行及以下全量挂载，布局 effect 每次扫描已挂载行，解释了阈值两侧负担差异；这尚不足以支持直接改阈值或大改锚点算法。位置与原始数据见 [threshold.json](/Users/wezy/Documents/code/CueRelay/docs/reviews/performance-audit-2026-11-23/threshold.json)。

### 大字幕表 + 参考 + 正式预览 + 音频

单位 ms；数据见 [combined.json](/Users/wezy/Documents/code/CueRelay/docs/reviews/performance-audit-2026-11-23/combined.json) 的 `runs`，不使用其中第一版生命周期片段做背景 CPU/列表传输结论。

| 主字幕 / CPU | 输入 p95 | 搜索最大值 | 全部替换可见反馈 | 全部时间平移 | 替换 / 平移 / 两种撤销的最大长任务 |
|---|---:|---:|---:|---:|---|
| 2000 / 1× | 15.2 | 15.3 | 106.5 | 30.4 | 0/0/0/0 |
| 2000 / 4× | 14.2 | 15.4 | 209.9 | 101.6 | 73/88/83/81 |
| 5000 / 1× | 14.1 | 17.7 | 220.5 | 61.7 | 0/54/50/0 |
| 5000 / 4× | 18.1 | 22.0 | 477.2 | 213.7 | 172/197/192/197 |

5000 行/4×，替换三轮共 6 个长任务；平移、撤销替换、撤销平移各 3 个。对应最大 RAF 间隔分别 158.8/207.8/191.7/201.0ms。原速 5000 行也在一次平移/一次撤销替换观察到 54/50ms 临界长任务。快输入、慢输入和查询无长任务，但 5000/4× 快输入曾有 67.4ms RAF 间隔，不能以 Long Task 为零证明完全流畅。

批量阶段布局累计仅约 0.6–3.7ms；主表阶段末挂载 17–20 行、参考 11–12 段，代表性全页 450–481 个元素。5000/4× 平移和两种撤销 Script 中位数为 221.6/218.2/284.4ms。因此瓶颈主要是同步脚本链路，不能把它归为全表 DOM 渲染。

独立插桩的每轮 `record` 调用：替换 5004、平移 5003、撤销约 5001–5003；各动作累计内部墙钟中位数为 164.3/168.9/164.9/168.8ms。两点计时有开销，也不是 CDP ScriptDuration 的同义量；不计算它占 CDP 的比例。`EditDiagnostics` 对无输入分组操作立即 flush，再逐行 emit；Recorder 同步安全投影、多次 JSON 编码、计算字节及逐条淘汰。该链路与实测长任务一致。依据：[edit-diagnostics.ts](/Users/wezy/Documents/code/CueRelay/frontend/src/workspace-ui/edit-diagnostics.ts:20)、[edit-diagnostics.ts](/Users/wezy/Documents/code/CueRelay/frontend/src/workspace-ui/edit-diagnostics.ts:31)、[recorder.ts](/Users/wezy/Documents/code/CueRelay/frontend/src/diagnostics/recorder.ts:62)、[schema.ts](/Users/wezy/Documents/code/CueRelay/frontend/src/diagnostics/schema.ts:33)；计数原始结果见 [diagnostic.json](/Users/wezy/Documents/code/CueRelay/docs/reviews/performance-audit-2026-11-23/diagnostic.json)。

正式组合播放 3 秒：2000 行原速 Script/Layout 中位数 246.9/112.5ms，5000 行为 269.2/115.3ms；5000/4× 为 461.6/209.7ms。对应收起参考的 Script 为 63.5/76.9/96.5ms。未见播放长任务；展开 4× 最大帧间隔约 33ms，收起控制组有一次 83.3ms 间隔，原因未确认，不能归因于参考模块。

### 独立参考字幕

单位 ms；滚动为约 1.5 秒、播放为 3 秒阶段累计。数据见 [reference.json](/Users/wezy/Documents/code/CueRelay/docs/reviews/performance-audit-2026-11-23/reference.json)。

| 参考条数 | 展开延迟 | 远距定位延迟 | 滚动 Script / Layout | 播放 Script / Layout | 收起后播放 Script / Layout |
|---:|---:|---:|---:|---:|---:|
| 500 | 21.4 | 21.2 | 53.7 / 22.8 | 118.3 / 51.7 | 51.5 / 25.2 |
| 5000 | 21.4 | 21.8 | 48.7 / 20.8 | 193.3 / 93.6 | 53.3 / 24.5 |

各阶段 0 长任务；参考最多挂载 18 段，收起为 0。所有阶段最大 RAF 间隔 <17ms，逐轮 p95 最高约 11.52ms。本轮没有证明需要更换匹配算法或窗口实现；`ReferencePanel` 的逐帧匹配为已有成本，后续只有真实目标设备超预算才优化。

### 请求与资源

- 慢输入（180ms 间隔、12 字）每轮启动 12 次 ASS export。2000 行请求体合计约 3.90MB，5000 行约 9.84MB；50ms 快输入每轮只启动 1 次 export。120ms 防抖配合完整 `JSON.stringify(document)` 的行为符合源码：[preview-session.ts](/Users/wezy/Documents/code/CueRelay/frontend/src/ass-preview/preview-session.ts:38)、[ass-api.ts](/Users/wezy/Documents/code/CueRelay/frontend/src/project-data/ass-api.ts:42)。这些数字是请求启动及载荷规模，不代表全部服务成功或远程带宽实耗。
- 校正后的生命周期：可见/隐藏 31 秒均有 1 次项目 GET，fixture 返回 1,508,344 bytes；隐藏时项目列表本身仅 238 bytes。源码观察固定 30 秒且不按工作区 visible 停止，详情端点返回完整 document/reference：[use-workspace.ts](/Users/wezy/Documents/code/CueRelay/frontend/src/app-workspace/use-workspace.ts:192)、[use-workspace.ts](/Users/wezy/Documents/code/CueRelay/frontend/src/app-workspace/use-workspace.ts:218)、[project_views.py](/Users/wezy/Documents/code/CueRelay/backend/http_api/project_views.py:48)、[project_views.py](/Users/wezy/Documents/code/CueRelay/backend/http_api/project_views.py:82)。按此规模推算单工作区约 3.02MB/分钟未压缩详情载荷；这不是实测公网吞吐量。
- 可见暂停/隐藏观察的应用 RAF 和 Worker postMessage 增量均为 0（含完整跨 30 秒区间）。保留实例仍持有预览/分析资源是现有契约。三次跨项目替换后的 Worker 创建/terminate 累计为 6/4、9/7、12/10，Object URL 创建/revoke 为 2/1、3/2、4/3；活动数量稳定为 2 和 1。参考数据保持同版本对象，不存在本轮可见的反复重建。详见 [lifecycle.json](/Users/wezy/Documents/code/CueRelay/docs/reviews/performance-audit-2026-11-23/lifecycle.json)。
- 真实素材：1147.692698 秒、439,369,683 bytes、1280×720 H.264、44.1kHz AAC 双声道、168 条 ASS。8 轮总采样 114.331 秒，RSS 初始 626.7MiB、采样峰值 1196.3MiB、各轮离页后 655.7–683.3MiB、最终 491.8MiB，无 renderer。分析缓存最大 18,570,176 bytes <32MiB。每轮关预览后 Worker 3/2、AudioContext 1/1；唯一剩余 Worker 是保留分析会话，随后离页。详见 [media-original.json](/Users/wezy/Documents/code/CueRelay/docs/reviews/performance-audit-2026-11-23/media-original.json)。

## 初步优化方案（未实施，按用户影响与收益/成本排序）

### 1. 批量诊断离开交互关键路径——建议优先，收益高/成本中

**证据与根因：** 上述 5000 行平移约 214ms、诊断写入约 169ms；无分组编辑和撤销同步逐行 flush。全量替换还经过真实后端完整校验，不能保证仅改诊断就消除全部等待。影响 `workspace-ui/EditDiagnostics/use-edit-history` 与 `diagnostics/recorder`，不涉及字幕格式或媒体。

**最小可维护方向：** 保留当前不可变 before/after、操作顺序、owner/scope/context 和安全投影，在编辑观察器内部把批量诊断构造/提交拆成有界后续任务；业务编辑及一次历史提交保持同步。记录器单条事件的字节计算可以复用，避免正常路径重复编码。诊断导出需显式 drain/await 已排队观察；身份切换和卸载须按原 fence 取消或完成，队列有界并准确报告舍弃。仅换成 Promise 微任务不能保证先绘制，不能当作解决方案。

**利弊与边界：** 可明显缩短批量动作的主线程阻塞，保留现有诊断内容；成本是明确排队/导出完成契约。`diagnostics` 继续是叶子，不能导入 EditState 或持有第二份可写字幕状态，不新建全局业务 store。若只保留摘要/减少逐行事件，将改变诊断覆盖，须另作产品决策，不作为默认方案。

**回归风险、验证与验收：** 同一原生产驱动交替 A/B 各至少 5 轮，覆盖 2000/5000 行全文替换/平移/撤销、即时诊断导出、快速账号/项目切换、IME 分组和存储失败；校验历史原子性、最终字幕、导出次序、敏感数据隔离及内存上限。建议目标：5000/4× 平移 click→反馈中位数 <100ms；每个诊断后台任务 <20ms、无由诊断导致的 ≥50ms 长任务；全部替换反馈至少减少 100ms且不延后最终正确预览。目标尚未验证，后端等待保留单独预算。

### 2. 轻量状态/参考观察——建议设计，收益中高/成本中

**证据与根因：** 31 秒可见与隐藏区间均重新取 1.51MB 详情，而观察只接纳权限、归档和参考版本；正文并不被采用。`newestReference` 保留对象避免重排，但不省去完整响应的传输/解析。影响 `projects`/HTTP、`project-data`、`app-workspace`。

**最小可维护方向：** 独立的只读观察投影返回 revision/status/effective_permissions/reference.version，客户端带已知参考版本；仅参考变化时携带 cues。保留完整详情 GET 给进入/显式 reload。继续由既有 ReadOrder 和身份/项目代次接纳，权限与参考来自同一权威读取。新增公开 API 契约需要在实施任务中确认，不隐式改变现有详情响应。

**利弊与边界：** 对长文档、多标签页可显著减少载荷，需维护一个明确的只读投影和版本条件。不能为省请求停掉撤权观察，也不能让 304/无变化判断忽略权限、归档或清除参考；仍不接纳远端正文。UI 不访问数据库或自行比较另一套服务版本。

**验证与验收：** 在一次性 PostgreSQL 环境验证真实鉴权与序列化，补原参考/资源响应竞态（相同正文版本、清除、旧 403、迟到 reload、项目切换）；同版本 5000+5000 观察响应建议 <5KiB，频率不增加，权限生效时限不比当前差，参考变化仍完整可见。当前只有 fixture 流量及源码证据，没有数据库/公网收益测量。

### 3. 小列表测量开销与阈值交接——低优先级，小步验证

**证据与根因：** 200 行输入每轮约 10400 次行几何读取；199/200 行 4× 搜索约 47ms，201→200 删除重复 54–62ms 长任务。根因包括全量 DOM 展开及每次布局提交扫描已挂载行。位置见 [use-cue-window.ts](/Users/wezy/Documents/code/CueRelay/frontend/src/workspace-ui/use-cue-window.ts:7)、[use-cue-window.ts](/Users/wezy/Documents/code/CueRelay/frontend/src/workspace-ui/use-cue-window.ts:102)。

**最小可维护方向：** 先仅在几何确有失效时全量测量（行文本/宽度、ResizeObserver、模式切换及必要焦点/锚点变更）；复用既有锚点和缓存所有者。先不改 200 阈值，不引入第二套窗口算法或列表依赖。没有证据说明仅减少测量就能消除首次挂载成本，收益须重测。

**利弊与边界：** 可能减少低端设备搜索/输入负担，但缓存失效判断会增加维护成本；当前大部分交互已快，暂不值得抢在诊断问题前做。风险是软换行、删锚点、隐藏/恢复、跨阈值和焦点错位。

**验证与验收：** 使用校正后的 199/200/201、长行/调宽/QC/批量删除完整回归；阅读行不变、偏移误差 ≤1px；目标每轮输入几何读取减少至少 50%，搜索最大延迟/删除脚本成本有稳定改善，同时小/大列表不得出现同时 >10% 且 >5ms 的持续回退。若收益未达门槛则保持原实现。

### 4. ASS 转换请求合并——先补端到端证据，暂不改调度

**证据与根因：** 180ms 输入跨越 120ms 防抖窗口，逐字重新编码整个文档并启动请求；串行 Track 更新只处理结果，不能保证减少已经发出的转换。完整替换还有预检和随后预览两次 export，均为现有契约。

**最小方向与取舍：** 先在相同驱动补 50/150/300ms RTT、不同输入节奏、requestfailed 与请求身份关联、最后输入→正确字幕像素延迟。若确认超预算，再在 `PreviewSession` 内评估“一个在途、一个最新候选”的转换调度；不能另写前端 ASS serializer，不能省掉批量替换的正式校验。延长防抖会直接牺牲预览响应，单纯串行化也不保证 180ms 节奏减少请求，当前不直接推荐实施。

**风险、验证与验收：** 保留非法输入隐藏旧字幕、过期响应、取消、关闭/重开、换片/卸载和最终 Track 正确性；候选方案只有在目标网络下转换请求/序列化载荷下降至少 50%，且最后输入→正确画面 p95 不退化超过 50ms 时再考虑接纳。现有本机数据尚不足以承诺收益。

**明确暂不改动：** 参考匹配/窗口算法、32MiB 分析缓存、Worker 数量、全局状态管理与主包拆分。本轮没有对应体验或持续资源瓶颈的充分证据；不扩展成无关重构。

## 失败、修正、未测范围与收尾

- 最初两个本机服务在沙箱绑定 loopback 时收到 EPERM；经执行权限机制原命令成功启动，不属于应用性能失败。原终端错误摘要已写入 metadata；后续日志为成功服务日志，未伪装首轮服务通过。
- 原性能脚本仍读取旧 `thead` 的坐标；当前表头已独立，原脚本退出 0 也不能单独证明正确阅读位置。仅在临时探针改成正文容器顶部后重新测量，原始和校正结果分别保留。
- 第一版组合探针的项目列表夹具错误带了详情字段，使列表响应虚增到约 3MB。保留初始证据但排除其生命周期背景耗时/列表流量结论；修正为真实摘要形状后独立重跑 3 次生命周期，结果采用 `lifecycle.json`。主要交互阶段未请求项目列表，保持有效；没有修改产品来“跑通”测试。
- 诊断探针 3 轮结果完整、浏览器已退出，Node 关闭等待定向终止（143），没有把它写成正常通过。初次组合及原生产/参考/媒体/阈值/最终生命周期脚本均正常退出 0。
- 未测：真实远程 RTT/压缩/代理/丢包和最终字幕像素时间、真实 PostgreSQL 性能/多用户并发、冷启动加载体验、任意长文本/样式/标签分布、100 步历史压力、合并/所有批量样式组合、同一已挂载开发音频探针的不同文件替换、数小时压力、长片多声道高规格、Firefox/WebKit/Windows、真实弱设备/音频听感、真正 OS 后台标签页的节流与系统级 GPU/WASM 内存。当前“隐藏”是同页导航隐藏工作区；不能扩展为浏览器后台全覆盖。
- 模块边界扫描覆盖 177 个生产 TS/TSX 文件，相对静态/动态 import 图无环，diagnostics 叶子边界无违例；扫描范围与既有 boundaries 测试一致，不等同完整语义依赖证明。见 [boundaries.json](/Users/wezy/Documents/code/CueRelay/docs/reviews/performance-audit-2026-11-23/boundaries.json)。没有执行全部单元或真库 E2E，不声称其本轮通过。
- 本次启动的 58173/58174/58176 服务已停止；没有结束其他服务、浏览器或清理原工作树。最终全量跟踪文件哈希、HEAD、git diff/status、证据校验和与服务关闭核对见同目录 `final-verification.json`。仓库仅新增本报告及同名证据目录；现有源码、测试、配置、依赖声明和既有文档不变。

复现命令、探针放置方式和结果索引见 [reproduce.md](/Users/wezy/Documents/code/CueRelay/docs/reviews/performance-audit-2026-11-23/reproduce.md)。报告中的验收阈值是后续方案目标，不是已经实现的优化结果。
