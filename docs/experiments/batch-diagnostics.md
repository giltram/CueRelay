# 批量诊断验证（2026-11-25）

范围和决策见 [执行计划](../plans/batch-diagnostics.md)，公共采集契约见 [诊断 README](../../frontend/src/diagnostics/README.md#批量采集边界)。原性能审计及其同名证据目录保持原样。本次使用独立的新证据目录。

## 可复跑检查

```sh
npm --prefix frontend run typecheck
npm --prefix frontend test -- --run src build
npm --prefix frontend run build
# 本机开发服务已启动且 proxy 指向无状态 ASS 服务时：
DIAGNOSTICS_URL=http://127.0.0.1:5194 npm --prefix frontend run test:batch-diagnostics
DIAGNOSTICS_URL=http://127.0.0.1:5194 npm --prefix frontend run test:diagnostics
HISTORY_URL=http://127.0.0.1:5194/workspace/local npm --prefix frontend run test:workspace-history
SUBTITLE_SEARCH_URL=http://127.0.0.1:5194 npm --prefix frontend run test:subtitle-search
```

默认 `npm test -- --run` 会错误收集 platform-tests 的 Playwright 文件，缺少 CUERELAY_REGRESSION_FIXTURES 时在加载阶段失败；纯测试使用显式 `src build`。没有为绕过失败修改测试配置。

## 生产 A/B 口径

沿用原审计 reproduce.md 的隔离副本、现有依赖/许可缓存、Chrome、FFmpeg 合成视频/音频、无状态 Django WSGI 测试服务（不存在的 PG socket，不读 .env、不连接业务数据库）。基线是任务开始时干净跟踪文件 `1e4be3165fbf25560ca6e0dafe16c58a0131ffd7`；保留的原审计未跟踪文件不参与源码构建。

新驱动 `frontend/browser-tests/batch-diagnostics-performance.mjs` 从原 audit-combined.mjs 派生：保留相同快/慢输入、搜索、替换/撤销、平移/撤销、展开/收起播放、双列表滚动阶段及断言；固定 5000 条参考、2000/5000 主字幕、4× CPU、1440×900、每配置交替 before/after 各五轮。为缩短与本变更无关的等待，不运行原独立生命周期阶段；原脚本每配置连续三轮改成逐轮新 context 严格交替，两版始终一致。

```sh
# 准备 baseline/after 两个生产 preview（如 58174、58175）；服务命令沿用原 reproduce.md。
# 从 frontend 运行：
BATCH_PERF_URLS=before=http://127.0.0.1:58174,after=http://127.0.0.1:58175 \
BATCH_PERF_COUNTS=2000,5000 BATCH_PERF_ROUNDS=5 \
AUDIT_OUTPUT=/private/tmp/cuerelay-batch-ab/final-production-ab.json \
  node browser-tests/batch-diagnostics-performance.mjs
```

反馈为页面时钟从程序化 click 到成功消息/弹窗消失再两次 RAF，含必要 ASS 校验往返，**不是 INP 或最终字幕像素呈现时间**。每轮一个反馈样本，中位数按同配置五轮计算。阶段长任务由 PerformanceObserver 观测，包含业务转换、React、诊断及预览，不能仅据它把长任务归因于诊断。HTTP 记录只含 UUID、路由、状态、字节和浏览器耗时；服务器结构化日志的 duration_ms 单独统计 ASS 请求的服务端墙钟（含解析、验证和序列化，并非纯 CPU 时间），不能把网络时间直接当后端计算。独立插桩构建仅用于 record/观察器同步范围归因和最新 Track 重绘完成代理，不混入无插桩反馈表。

## 执行结果

最终无插桩构建 A/B 退出 0，20 个 round，错误列表为空，末尾正式预览状态全部 ready。测试期间未修改受测生产源码；source-manifest 和 metadata 记录源码/依赖/主 bundle 指纹。初轮候选构建（production-ab.*）另存，**不混入下表**。

| 主字幕 / CPU | 平移反馈中位数 before → after | 全部替换反馈中位数 before → after | 替换减少 |
| --- | --- | --- | --- |
| 2000 / 4× | 106.2 → 34.3 ms | 227.6 → 150.7 ms | 76.9 ms |
| 5000 / 4× | 233.8 → **38.3 ms** | 511.4 → **323.3 ms** | **188.1 ms** |

5000/4× 两项重点目标达成：平移 <100ms、替换减少 ≥100ms。2000 行替换只减少 76.9ms，不将其写成减少 ≥100ms。5000 行替换每个阶段两次正式 ASS 请求（预检和后续预览）仍保留，服务端单请求墙钟中位数 before 113.5 / after 117.0ms；改善来自前端路径，不能归因于省略校验或后端变快。平移反馈不等待 120ms 防抖后的正式预览，故另看下方 Track 完成指标。

无插桩阶段长任务（五轮总数 / 最大时长）：

| 主字幕 | 阶段 | before | after |
| --- | --- | --- | --- |
| 2000 | 替换 / 撤销替换 / 平移 / 撤销平移 | 各 5；最大 81 / 97 / 103 / 90ms | 各 0 |
| 5000 | 全部替换 | 10 / 211ms | **5 / 92ms** |
| 5000 | 撤销替换 | 5 / 215ms | 0 |
| 5000 | 平移 | 5 / 219ms | 0 |
| 5000 | 撤销平移 | 5 / 209ms | 0 |

**没有宣称整步替换已无长任务。** 独立插桩退出 0，2000/5000、4×、前后交替各三轮：原替换/撤销各 2000 或 5000 条 editor 记录；原平移/撤销各 2001 或 5001（含一条时间草稿）；优化后这四种步骤均为 **1 条**，独立 HTTP 等事件仍保留。5000 行 record 同步累计中位数由替换/平移的 189.7/185.0ms 降至 1.19/1.47ms（这些总量还含该阶段必要 HTTP 记录）。观察器、元数据准备、选样各同步范围的全配置最大值分别为 **0.98 / 2.895 / 1.775ms**，单次 record 最大 0.96ms，未观察到诊断自身 ≥50ms 的同步范围。插桩有计时开销；record 嵌套在 observe 内，不相加，也不计算其占 CDP ScriptDuration 的百分比。

最新 Track 已过版本检查并完成 setTrack/repaint 的代理（5000/4×、独立插桩三轮中位数，动作开始→完成）：

| 阶段 | before → after |
| --- | --- |
| 全部替换 | 867.8 → 681.7 ms |
| 撤销替换 | 572.2 → 367.7 ms |
| 平移 | 570.4 → 388.4 ms |
| 撤销平移 | 563.3 → 366.7 ms |

这组代理未观察到预览回退；2000 行四阶段中位数同样下降。它覆盖最新已接纳 Track 的重绘完成，**未可靠测量最终合成器像素出现时间**，不能扩展成真实像素或远程网络场景的保证。后端与预览调度/序列化、历史限额和编辑结果均未调整。

## 回归与限制

- `typecheck`、`test -- --run src build`（70 文件、574 测试，含相对依赖无环/诊断叶子边界）、生产 build：退出 0。构建保留已有 >500kB chunk 提示。
- 源码冻结后重启干净开发服务：`test:batch-diagnostics`、`test:diagnostics`（含组织/账号切换后的真实延迟失败）、`test:subtitle-search` 均退出 0。新回归验证普通编辑/保存错误保留、5000 行平移及立即撤销下载、实际 redo/交错/分支失效、同行多处命中计数、零修改/拒绝/取消、真实 IDB 写失败及账号 fence。单元补充小批量全保留、首中尾、长多字节/JSON 转义、凭证脱敏、最终事件 ≤8192 字节、预算缩样与保留上限正常淘汰、baseline 和外部样式适配。
- **已有 `test:workspace-history` 整套未通过**：当前和干净基线均在 workspace-history-projects.mjs:82 等待隐藏工作区超时，实际已有“未保存正文 + 未应用时间输入”的离页提示保持可见。该脚本之前的本地原生 undo/IME、样式、导入基线和项目保存/拆分/失败断言已执行，但不将部分断言写成整体通过，也没有修改无关离页规则或测试。两份失败日志均保留。
- 初次已有诊断回归在热更新后的开发服务上，直接 import index 取到了与 App 带版本引用不同的 recorder，出现 unknown context / memory_fallback / 末条持久化断言失败。按 README 重启干净服务后同一原脚本通过；单独干净基线调试也通过。HMR 失败和排查日志另存，不混入最终通过结果。
- 默认 Vitest 误收集 platform-tests 的已知夹具入口失败如上；未运行其独立数据库/跨平台整套、真实远程 RTT、真实弱设备、长片、任意字幕分布、真实磁盘耗尽、Firefox/WebKit 或最终像素计时。本次没有新的协作协议、后台队列或测试专用业务开关。
- 原审计报告及证据的 33 项 SHA-256 校验全部一致；没有安装依赖、访问业务数据库、上传、提交或部署。大媒体、浏览器 profile 和构建副本留在临时目录，不入仓库。

结果和证据：results.json（机器可读汇总）、final-production-ab.*、probe.*、server-requests.ndjson（仅安全请求元数据，按 requestId 关联服务端墙钟）、构建/回归日志、source-manifest.json、metadata.json、插桩补丁与脚本。复算时可直接将 summarize.py 输入改为本证据目录内的三份文件，不依赖仍运行的测试服务。

## 独立计时探针

无插桩测量完成后才运行探针，避免两个 Chrome 测量进程互相干扰。在新的 before-probe / after-probe 隔离副本中，复用原 reproduce.md 的 git archive/依赖/许可缓存准备方式；after 副本必须覆盖**当前工作树**的 frontend/src 和 package.json（包括新增文件），不能把 HEAD 当作尚未提交的实现。禁止把插桩应用到工作区。

```sh
python3 docs/experiments/batch-diagnostics/instrument.py "$AB_TMP/before-probe"
python3 docs/experiments/batch-diagnostics/instrument.py "$AB_TMP/after-probe"
# 分别在上述副本 frontend 执行 npm run build，preview 用 58176、58177，proxy 仍为 58173。
# 在原 frontend 串行执行：
BATCH_PERF_URLS=before=http://127.0.0.1:58176,after=http://127.0.0.1:58177 \
BATCH_PERF_COUNTS=2000,5000 BATCH_PERF_ROUNDS=3 \
AUDIT_OUTPUT=/private/tmp/cuerelay-batch-ab/probe.json \
  node browser-tests/batch-diagnostics-probe.mjs
```

探针保留真实媒体、5000 参考、正式 ASS 和 WASM，跳过与归因无关的输入/播放/滚动阶段。给 record/observe/prepareBatchOperation/batchSamples 增加入口与 finally/返回前时钟，仅记录次数、耗时，不记录字幕或媒体；before 没有后两个接口。完整补丁与生成脚本一同保留。record 同步计时与 CDP ScriptDuration/Long Task 不是同义指标，也不能把相互嵌套的 record 和 observe 时间相加。

预览另在 PreviewSession 现有“最新版本检查 + await renderer.setTrack（其内部 await repaint）”之后记录版本号及完成时刻；每批等待这一时刻确实晚于动作开始。它是**最新 Track 完成重绘的代理**，不等同合成器像素出现时间，不采集画面。任何错误/无新 Track 会使探针失败，而不是把旧 ready 状态当作更新已完成。

```sh
python3 docs/experiments/batch-diagnostics/summarize.py \
  /private/tmp/cuerelay-batch-ab/final-production-ab.json \
  --probe /private/tmp/cuerelay-batch-ab/probe.json \
  --server-log /private/tmp/cuerelay-batch-ab/api.log \
  --output docs/experiments/batch-diagnostics/results.json
```

清理：本次启动的七个本机测试服务均已结束，5194、58173–58178 无监听；PID/端口核对见 final-verification.json。历史 PID 不用于后续复跑。


## 2026-11-25 审查后的证据边界更正

以上数字保留为历史运行结果，不重写原 JSON、日志、清单、哈希或插桩 patch。旧预览探针在 `this.content = next.content` 后无条件更新时间；相同内容会跳过 `renderer.setTrack`，因此旧时间判定存在假阳性。以上“最新 Track 已完成重绘”“任何无新 Track 会使探针失败”等描述超出了原证据能力，旧预览表不能证明本动作预期 Track 真正调用或完成 setTrack，更不能证明绘制完成。原无插桩页面反馈与诊断调用计数不依赖该探针，仍按原口径保留。

修复后的工具只在确实执行 setTrack、await 返回且版本仍为最新时，匹配本动作 ID、session、预期版本和完整预期 ASS 内容才写成功。完整内容由真实纯 codec 根据预期正文/时间生成并精确比较，不导出内容。探针验证同内容更新（setTrack=0）、错误内容、过期版本均不成功；真实替换、平移及撤销正例另在隔离生产副本运行。

`createJassubRenderer.setTrack` 内部等待 engine setTrack 及 repaint/manualRender 的 Promise；工具测到的是应用 renderer 接口返回的时间。JASSUB 2.5.23 的 `_demandRender` 还可能在 busy 时排队后提前返回，manualRender/Worker 通信返回不能直接当作实际绘制或合成器像素可见的证明。本次不报告实际绘制完成或最终像素延迟。修复后新数据及正式五轮交替 A/B 见 [审查修复复测](batch-diagnostics-review-2026-11-25.md)，与历史数据分开。
