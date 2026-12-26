# 增量审查五项修复

基准 `73d13fbc6939bf788d02bc475b2b5ac579bb73a3`。原审查报告和证据保持原样，不处理报告排除的历史问题。

## 执行计划

1. 在 git archive 隔离副本复现 QC 诊断泄露、快照门禁、反馈、密集命中和慢放出点。
2. QC 修复以无正文的批量元数据附在实际历史步骤；执行/撤销/重做共用安全投影。字幕结果不变。
3. 修复目录按行建立双向偏移索引、局部检查单项拼接安全，最终组合仍整行复查。
4. 面板和提交端共用报告完整性判断；错误反馈随报告/权限失效清除，重查状态由现有 checking 提示拥有。
5. 慢放缩短时作废旧尾段和在途结果，按新源出点重算；保持原播放 origin。覆盖再延长、快速更新、准备期和真实浏览器截止前波形。
6. 多选以 tr[aria-selected=true] 验证仍匹配和脱离筛选，手册明确隐藏非活动目标的既有例外。
7. 运行单元、相关浏览器/真实后端回归、类型/构建、依赖边界检查并记录结果；清理独立服务。无提交/推送/部署/PR。

隔离根目录由本轮结果记录；只使用合成字幕/媒体、隔离 HOME/TMPDIR/缓存和必要的一次性数据库。

## 完成结果

五项新增发现及多选测试缺口已完成，未处理报告排除的历史发现。测试副本为 `/private/tmp/cuerelay-review-fixes-aacrj5fp/repo`，来自固定终点的 git archive；依赖和已安装 Chromium 只复用现有文件，HOME、TMPDIR、Vite 缓存、许可构建输出和媒体均隔离。无真实 `.env`、私人媒体、开发/生产库或已有服务访问。

1. **诊断**：QC 计划通过既有批量历史接口附加 `qc_fix`，只记录类别、实际变化行数和空样本。安全投影不会接纳正文或替换参数；撤销、重做沿用同一步骤 ID。真实字幕、浏览器草稿和保存数据仍为用户修复后的原文，不做诊断脱敏。浏览器同时断言下载的诊断 JSON、报告对象、IndexedDB 中三个方向都没有合成凭证值，并保留正确替换结果。
2. **慢放出点**：保留 session.origin，缩短时判断已排程/在途 PCM 的上下文是否受影响；仅重建受影响的未播尾段。销毁旧 reader/Worker，revision 拒绝旧 open/read 结果，按新源出点重新保调；在安全上下文内交叉淡化10ms，避免独立保调器相位不同带来跳变。重复更新不累积旧尾段，准备期缩短也重算。延长保留已安全 PCM 并立即预取续段。普通速度保持原节点直连路径。若已没有安全接缝或重算赶不上原时钟，明确停止并报告既有预取错误，不倒退时钟或输出可能越界的旧 PCM。
3. **密集命中**：每行预建原文/可见偏移索引，单项只重投影改动及边界邻域，包含原标签；最终组合仍做整行 ASS 投影一致性校验。单项及组合新转义拼接、标签、Unicode、硬空格和 ids/kinds 预估一致性均有回归。
4. **报告完整性**：面板与提交端共用 `qcReportComplete`。术语快照失败时保留重查、移除修复动作；重查成功后恢复可用。
5. **反馈**：不保留跨报告的成功/重查提示，由面板真实 checking 状态显示过程；错误反馈随文档、报告、规则、权限和有效性改变清除。覆盖自动重查完成、手动重查、校验失败后失效、撤销后的状态。

多选断言改为 `tr[aria-selected=true]`，明确核对完整 ID 集合。仍匹配筛选时，执行/撤销/重做均保持多选；术语替换后不再匹配时，非活动行按原契约移出选区，撤销恢复、重做再移除。中英文手册写明这一例外。筛选专项继续验证批量样式、剪贴板、删除、插入等不能隐含包含隐藏目标；未改变选择协调实现。

## 实际验证

| 检查 | 最终结果 |
| --- | --- |
| `npm test -- run --cache=false --silent=false` | 93文件、895项通过 |
| `npm run build` | 双语1262资源、tsc --noEmit、Vite397模块通过；保留原大包和构建插件耗时提示。手册最终措辞修正后再构建通过 |
| `qc-fixes.mjs` | 27组通过，含真实诊断下载/IndexedDB、两类多选、失败恢复和反馈失效 |
| `cue-filters.mjs` | 8组通过，含480行、240行虚拟多选及隐藏批量目标保护 |
| `audio-audition.mjs` | 完整专项通过，保留原 Worklet/Worker/MP4/生命周期/设置及波形断言，加入35组动态出点离线渲染 |
| 真实后端定向回归 | `test_qc_fixes_workspace`、`test_qc_rules`、`test_qc_rules_races`、`test_filtered_document_persistence`，4/4通过、无跳过；真实 Django、HTTP、codec、Chromium和一次性PostgreSQL，62.38秒，source/cache unchanged |
| 独立性能对照 | 同一Vitest进程，固定终点和当前实现每规模各3次，目录与组合计划逐项相等 |
| 依赖边界 | 两端均342文件/1195边，全部拓扑排序，无新增/删除边、环或反向 benchmark 导入；后端产品代码未变 |
| 静态与完整性 | 三个改动mjs通过node --check；git diff --check通过；测试副本与最终改动文件哈希一致；原报告及三份证据4文件哈希全部保持 |

慢放基线：0.5×、0.6×在新出点前峰值0.5，截止后为0；直接只排1秒则全静音。最终矩阵覆盖1×及全部六档慢速，直接1秒/预排缩短/再延长/播放中缩短/播放中再延长，共35组。缩短组截止前后峰值均0；再延长组后续测试音峰值0.5且新截止后为0，原时钟一致。真实MP4/Worker缩短组波形最大相邻采样差0.007224（重建初版硬接缝为0.162），440Hz测量、时长、截止及播放位置断言通过。

目录构建耗时（三次中位数，ms；仅本机测量，不作为跨硬件性能保证）：

| 命中数 | 固定终点 | 修复后 |
| ---: | ---: | ---: |
| 1024 | 29.17 | 1.77 |
| 2048 | 101.20 | 2.27 |
| 4096 | 399.74 | 5.17 |
| 8192 | 1682.61 | 10.36 |

## 证据与复跑

[结构化结果与源码哈希](incremental-review-five-fixes/results.json)、[完整浏览器日志](incremental-review-five-fixes/browser-complete.log)、[单测](incremental-review-five-fixes/unit-complete.log)、[构建](incremental-review-five-fixes/build-complete.log)、[性能三次原始数据](incremental-review-five-fixes/performance.json)、[清理](incremental-review-five-fixes/cleanup.json)。修复前的三个探针日志和较早失败的音频日志也保留在同目录，没有改写原审查证据。

浏览器使用隔离副本的 Vite API：`createServer({envFile:false,cacheDir:独立目录,server:{host:'127.0.0.1',port:54692,strictPort:true,proxy:{'/api':'http://127.0.0.1:1'}}})`，finally中server.close；三个专项串行，以各自独立浏览器上下文和合成视频运行。`QC_FIXES_URL`、`CUE_FILTERS_URL`、`AUDIO_AUDITION_URL` 指向该服务，`BROWSER_TEST_CHANNEL=bundled`。真实后端命令为隔离副本 `.venv/bin/python scripts/run_isolated_regression.py --suite full` 加上述四个 `--entry` 及 `--pg-bin /private/tmp/cuerelay-regression-tools/postgres/bin`，从不复用已有集群。

依赖扫描可运行 `node docs/plans/incremental-review-five-fixes/scan-dependencies.mjs 当前仓库 固定终点归档目录`；基准目录须含 frontend/src、frontend/benchmark、shared、被引用的后端测试夹具及已安装第三方资产。性能对照文件为 [performance-comparison.test.ts](incremental-review-five-fixes/performance-comparison.test.ts)，复制到本轮隔离根的 performance/comparison.test.ts，旁边保留 base 与 repo 目录、只含node环境的Vitest配置后，以 `vitest run --config vitest.config.mjs --cache=false --silent=false` 运行。

## 中间失败、清理与边界

首轮隔离副本缺少git元数据、之后隔离HOME未找到Chromium，均已补齐后运行；前者未启动数据库，后者测试失败轮也按runner清理。构建首次发现新增测试使用当前TS库目标不支持的Promise.withResolvers，已改普通Promise。音频调试先验证普通速度基线与当前版各3轮、每轮2案例，12组全部一致；重建硬接缝的连续性问题已用安全交叉淡化修复。采集夹具曾强制将每个Gain直连采集器，已改为只拦截最终destination、保留真实内部增益链。最终完整专项未放宽原断言、未配置测试重试。

两轮实际启动的临时集群最终均只余postgres/template0/template1；stop=0、status=3、无postmaster.pid。最终回环端口可重新绑定，无本次临时目录匹配的残留服务进程，全部测试会话退出。Vite/browser均已关闭。原工作树既有审查报告与证据未改变；没有提交、推送、部署或PR。

未重跑完整75场景、25专项或全部后端340项；未覆盖Firefox/WebKit、真实长片主观听感、线上并发与部署混用。依赖图只覆盖静态/字面量可识别内部导入，不推断计算导入、第三方内部或隐式运行时关系。极晚的出点编辑若已无安全接缝，沿用明确停止/重新试听的处理，不能撤回已经播放的音频。本轮无须扩大到其他模块重构。
