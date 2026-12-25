# CueRelay 增量代码审查 · 48b0237 → d821afa

**确认 6 项缺陷，2 项 P2、4 项 P3。** 优先处理联动草稿回写旧时间、旧设置页重新打开实验开关。另有一项循环试听时序问题和三项离线评测问题。未发现可证实的新增 P0/P1、循环依赖或模块越界。下述行号均指固定终点，实测值见[精简证据](code-review-incremental-48b0237-d821afa/results.json)。

## 固定范围与去重

开始时 HEAD 为 `d821afafb43d45bb2f4fb7fd94daa597f24fc8b2`，`git status --porcelain=v1` 为空。从 `48b02379fe63c938b588907f07d1224ffe879bc3`（不含）到该 HEAD（含）只有以下四次提交。以终点 Git 树 `b4d512a0fac69153aa517b0079047e5a6ba33838` 导出临时副本，按两端及分提交差异检查。共 173 个路径，新增 96、修改 77、删除 0。

- [上次独立审查](code-review-incremental-2026-12-06.md)的 [scope.json](code-review-incremental-2026-12-06/scope.json) 与 [manifest.json](code-review-incremental-2026-12-06/manifest.json) 一致，主范围 190、补审 23、去重 199。逐项核对 manifest 的 1018 份 SHA-256，全部匹配起点 Git 内容。三个设置页 snapshot 均匹配起点。旧 checksums 的 46 项也匹配，其中 19 个忽略的日志仅在本机可见。排除上次已覆盖的实现及此次随提交入库的 28 个旧报告和证据路径。
- [首次修复记录](../plans/settings-import-state-fixes.md)末尾明确记载后续复审检查了 F1/F2 并发现新回归。[补修记录](../plans/settings-import-save-race.md)及本地 before-probe.log、before-regression.log 分别证明名称和说明会被旧 GET 回填、保存值断言曾失败。与起点快照、5fef33e 的差异、[保留文件记录](../plans/settings-import-save-race/preserved-files.json)交叉核对，仅排除原 F1 在导入刷新完成时按当时草稿判断同字段冲突、原 F2 一次消费个人导入事件及分区重挂载这两条已复审行为。原探针的 F1/F2 编号与报告相反。
- 补修的 [metadata](../plans/settings-import-save-race/metadata.json) 只证明旧报告文件保留。preserved-files 只有布尔值，原独立复审临时副本已不在，不能证明整份补修经过独立复审。两组设置计划及证据共 10 个入库路径仅用于界定范围。剩余 **135 个路径**按差异核查，其中上述重合片段只读作接口上下文。忽略日志只辅助核实历史，不计入新代码或本次测试。

| 提交 | 实际覆盖 |
| --- | --- |
| 5fef33e | ProjectSettingsPage 的 revision 门禁、保存与显式刷新同步基准、样式接纳、在途快照及下一次 CAS 测试、项目设置 QC 和文件控件夹具。后续 PersonalPanel 变更另审。 |
| 7df4472 | 修饰键、冻结端点、吸附排除、多选波形及频谱投影、预览、G/Enter、拆分、行操作、历史、离开保护与 IndexedDB 恢复。 |
| 7e40d22 | VAD 分窗解码、下混重采样、状态和尾帧、分段、Worker 身份及取消、换片和权限、候选重算与 5000 行上限、TXT、循环试听与共享快捷键。核对依赖锁、模型、许可清单及源码归档规则。 |
| d821afa | 开关默认值、0010 迁移、本人 GET/PATCH、v1 导入导出边界、App 字段版本、面板和工作区。复查共享推理提取，覆盖 benchmark 全部 15 个文件，包括解析、缓存、评测、排名、报告、媒体服务和独立测试配置。 |

同时检查相关测试、手册、双语资源、样式、Vite 配置、忽略规则及模块文档。以下均为已复现问题，未将未经验证的部署或性能猜想列为发现。

## 产品发现

### F1 · P2 · 应用联动草稿会撤销刚粘贴的另一端时间

[linked-boundaries.ts 第 30–35、42–51 行](../../frontend/src/workspace-ui/linked-boundaries.ts#L30) · [EditorWorkbench.tsx 第 592–598 行](../../frontend/src/workspace-ui/EditorWorkbench.tsx#L592) · [commit-timing.ts 第 24 行](../../frontend/src/workspace-ui/commit-timing.ts#L24)

两行分别为 1–3 秒和 3–5 秒，多选并以第二行为活动行，联动拖动入点到 3.50 秒。用 Ctrl+Shift+V 粘贴一行入点为 1.50 秒的 Dialogue，勾选入点后确认。第一行在表格中变成 1.50–3.00 秒。按 G 后变为 **1.00–3.50 秒**，刚粘贴的入点丢失。两种模拟平台均重现，剪贴板使用内存替身，纯 codec 返回 200。

联动只移动了第一行的出点，却缓存了两个端点。粘贴覆盖更新文档和活动行输入，保留旧的 linkedTiming。应用时完整区间回写，覆盖了更新的入点。后续保存或导出会带出错误时间。

建议在覆盖成功时按实际覆盖的行和字段同步草稿，保留未覆盖的待应用端点，移除已与文档一致的草稿。回归应覆盖剪贴板行数少于选中行数、G 和撤销重做。

### F2 · P2 · 旧设置页保存音频模式会重新开启已关闭的实验入口

[PersonalPanel.tsx 第 35、42–51、69–72 行](../../frontend/src/account-ui/PersonalPanel.tsx#L35) · [App.tsx 第 128–136 行](../../frontend/src/App.tsx#L128)

开启实验入口后打开个人设置，保持该复选框未编辑。在另一页关闭该开关，再让旧页获得焦点。使用真实 App 和内存 HTTP 夹具模拟另一页写入，实测刷新 GET 返回 false，等待两帧后复选框仍为 true。只把音频模式改为 waveform 并保存，PATCH 携带 `show_auto_timing: true`，夹具中的偏好被改回 true。

面板只在挂载时从 settings 初始化该值，后续普通读取不会同步它。App 的字段版本保护可以拦截迟到的 GET，此处发生的是一次新的显式 PATCH。影响限于同账号的入口偏好，未触发自动推理。

建议区分未编辑偏好与本地草稿。未编辑时跟随已接纳设置，从 PATCH 和成功回传字段中省略未改动的开关。补测远端关闭后仅保存音频模式，以及本地已改但未保存时的刷新。

### F3 · P3 · 循环轮次交界处会丢失最后一次出点调整

[audition-controller.ts 第 139、158–176 行](../../frontend/src/media/audio/audition-controller.ts#L158) · [EditorWorkbench.tsx 第 446–448 行](../../frontend/src/workspace-ui/EditorWorkbench.tsx#L446)

循环播放 1000–1500 ms。渲染时钟刚过旧出点、25 ms 定时器尚未执行时，将出点延长至 1800 ms 并松手。控制器在写入新值前调用 finish，循环分支立即按旧范围重启，返回成功。用户看到的新出点和实际反复播放的区间持续不一致。

复用原测试的假音频时钟和 reader。初值 10 s，起播预留 50 ms，在 10.551 s 调用 updateEnd(1800) 返回 true，再推进一轮。三次读取终点均为 1.5 s，预期为 1.5、1.8、1.8 s。建议保持当前轮已结束的语义，重启循环前应用最新出点并判断空区间。保留单次试听不恢复播放的回归。

## 离线工具发现

以下使用 3 秒合成静音 MP4 和一条 200–1900 ms 的 SRT 参考。均不影响工作区中的生产推理。

### F4 · P3 · 调参窗口内没有参考时排序崩溃

[run.mjs 第 80–83 行](../../frontend/benchmark/vad/run.mjs#L80) · [evaluate.mjs 第 23–25 行](../../frontend/benchmark/vad/evaluate.mjs#L23) · [search.mjs 第 22 行](../../frontend/benchmark/vad/search.mjs#L22)

将 tune 样本 startMs 设为 2000。命令读取 1 行、命中缓存，但裁剪后无参考，quality 为 null。排序访问 usableRate 抛出 TypeError，退出码 1，未生成本轮结果。应根据裁剪后的有效参考选择调参样本。全部不可评分时明确指出样本和窗口，避免进入排序。

### F5 · P3 · 大写 SRT 扩展名使有效参考被静默丢弃

[run.mjs 第 28–31 行](../../frontend/benchmark/vad/run.mjs#L28) · [subtitles.mjs 第 9 行](../../frontend/benchmark/vad/subtitles.mjs#L9)

配对时用小写扩展名，传给解析器时又使用原值。相同内容传入 `.srt` 得到 1 行，传入 `.SRT` 进入 ASS 分支得到 0 行。验证片由此被排除在评分之外。建议在格式分派前统一小写，并补混合大小写测试。

### F6 · P3 · 有参考但无预测时，汇总精确率写成 null

[run.mjs 第 86–89 行](../../frontend/benchmark/vad/run.mjs#L86) · [evaluate.mjs 第 65–66 行](../../frontend/benchmark/vad/evaluate.mjs#L65) · [report.mjs 第 20 行](../../frontend/benchmark/vad/report.mjs#L20)

使用全片计分和真实模型得到零预测。逐片 precision 为 0，results.json 默认与选定参数的汇总 precision 均为 null。汇总直接计算 0/0，JSON 序列化后与无参考混淆。应与逐片规则一致，在已有计分参考且预测总时长为零时返回 0，补测序列化后的结果。

## 本次独立验证

| 检查 | 实际结果 |
| --- | --- |
| 前端 | 临时副本 `npm test -- --run` 通过 88 文件、803 项。`npm run build` 通过，含 TypeScript 和双语 1180 项校验，存在大包和插件耗时提示。初次副本缺许可缓存，补入既有缓存后完整重跑。 |
| 后端 | `scripts/run_isolated_regression.py --suite backend` 使用全新 PostgreSQL，320 项中 319 通过，1 项真实反向代理测试因未配置 NGINX_BINARY 跳过。包含设置迁移、HTTP、快捷键及设置文件测试。 |
| 浏览器 | linked-boundaries、settings-transfer、auto-timing、auto-timing-preference、settings-response-races、project-settings、audio-audition 通过。试听脚本首次在生产预览无法动态导入源码，改用隔离开发服务器通过。开关专项使用 Worker 替身，生产预览另用合成语音和静音跑真实模型，分别新增 2 行和 0 行，覆盖取消、模型加载失败、TXT、只读和项目切换。 |
| 缩放专项 | **未通过**。vertical-zoom.mjs 的频谱、波形及播放头检查完成，至第 150 行调用 [ruler-checks.mjs 第 31、55 行](../../frontend/browser-tests/ruler-checks.mjs#L31) 时，canvas 同时命中信号与关键帧两层。基线已有该选择器及双画布，未归为新增缺陷。后续窄屏断言未执行。 |
| benchmark | Node 测试 10 项及独立 tsconfig 检查通过。真实推理冷跑和缓存复跑通过 41 组搜索。合成报告能播放案例，Range 返回 206 和 10 字节，未知 ID 返回 404，POST 返回 405。另跑 F4–F6 边界探针。 |
| 构建及依赖 | 发布脚本单测 6 项通过，模型、WASM、MJS 哈希与清单一致，源码包包含模型，未含 benchmark 目录、私有输入或生成物。18 个变更的非历史证据 mjs 均通过语法检查。完整 diff 检查仅旧 supplemental.diff 的 45 行尾空白，排除旧审查目录后通过。 |
| 依赖方向 | Python AST 和前端相对导入扫描，含类型、字面量动态导入和 Worker URL。扫描 backend、frontend/src、frontend/benchmark，含测试。起点 461 文件、1502 边，终点 487 文件、1562 边，均未检出环。新增工具单向依赖媒体层，生产代码未导入 benchmark。未覆盖计算型动态路径及外部包内部依赖。 |

未使用真实 .env、开发或生产数据库、私人视频或原三片 benchmark 素材。未安装或升级依赖。浏览器接口使用内存夹具，未重跑全部真实浏览器端到端场景、原三片 check-report、原生 Windows、所有浏览器、长片峰值内存或生产 Nginx。未独立核验上游许可法律结论。未发现有足够依据需另列的未确认架构风险。

## 结束与完整性

临时 PostgreSQL 仅余 postgres、template0、template1 后停止，stop=0、status=3，无 postmaster.pid。临时编排器的 source_unchanged 与 default_cache_unchanged 为 false，前后清单差异仅为并行生成的临时 voice.aiff，Vite 缓存在副本内变化。另按 Git blob 逐一复核固定树全部 1194 个文件，差异为 0。临时预览、开发和报告服务均已关闭，进程筛查无匹配。

结束 HEAD 与起始完整哈希一致。仓库状态仅新增本报告和同名目录的 results.json，无已跟踪文件或暂存区变更。未修改产品代码、原测试、配置、依赖或既有文档，未提交、推送、部署或创建 PR。
