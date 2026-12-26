# CueRelay 增量代码审查 · d821afa → 73d13fb

**确认 5 项新增问题，P2 两项、P3 三项。** 优先处理 QC 术语替换将原本可识别的凭证值写进诊断记录，以及慢速试听缩短选区后混入下一段声音。另列一处多选回归测试缺口，未将既有筛选行为计为新缺陷。

- 起点（不含） `d821afafb43d45bb2f4fb7fd94daa597f24fc8b2`
- 终点（含） `73d13fbc6939bf788d02bc475b2b5ac579bb73a3`
- 独立只读审查，GPT-6.3 Astra，high。下文源码行号均对应固定终点。共 7 次提交，净差异 276 个路径。核对了 [范围及快照清单](code-review-incremental-d821afa-73d13fb/scope.json)，[运行结果](code-review-incremental-d821afa-73d13fb/results.json) 和 [独立探针](code-review-incremental-d821afa-73d13fb/probes.md) 可交叉复核。

## 已确认的新增发现

### 1 · P2 · QC 批量替换术语后，已脱敏的凭证值在诊断中重新出现

**位置**　`73d13fb` 的 [EditorWorkbench.tsx 521–525](../../frontend/src/workspace-ui/EditorWorkbench.tsx#L521) 经 [edit-diagnostics.ts 50–56](../../frontend/src/workspace-ui/edit-diagnostics.ts#L50) 进入 [safety.ts 43、56–57](../../frontend/src/diagnostics/safety.ts#L43)。

**复现**　两行合成字幕分别为 `token=REVIEW_MARKER`、`token=EXAMPLE`。将非推荐写法 `token` 的唯一推荐译名设为「令牌」，点击「全部替换同写法（2 处）」。执行前诊断库不含标记。执行后，Chromium 的 `diagnosticReport()` 返回同一事件的前值 `token=[redacted]` 和后值 `令牌=REVIEW_MARKER`，诊断 IndexedDB 也能检出完整标记。撤销时标记进入 before，重做时又进入 after。见结果的 `qcBrowser`，账号隔离有效。

**影响与修正**　新命令走普通逐行编辑，前后文本各自脱敏。改掉赋值标签后，原本已识别的值失去识别依据。用户分享诊断文件时可能一同分享该值。未观察到自动上传，未使用真实凭证。建议给 QC 替换步骤附带只记录类别和计数的安全诊断描述，沿用同一步骤的撤销和重做投影。若要保留样本，应复用现有全部替换对改动前后及可见文本的联合保护。回归需同时检查导出内容和持久事件，保留正常字幕替换结果。

### 2 · P2 · 已排程的慢放缩短出点后，截止前仍能听到新选区外的声音

**位置**　`eca2fcc` 的 [audition-controller.ts 154–169、178–183](../../frontend/src/media/audio/audition-controller.ts#L154) 和 [tempo-stretcher.ts 46–50、76–81](../../frontend/src/media/audio/tempo-stretcher.ts#L46)。

**复现**　48 kHz 单声道，前 1 秒全静音，从第 1 秒开始为峰值 0.5 的 1 kHz 测试音。用生产控制器和保调器预排 0–2 秒，在尚未渲染时调用 `updateEnd(1000)`，用 Chromium OfflineAudioContext 渲染。对照组从一开始只排 0–1 秒。输入由内存 reader 提供，未经过编码器。下标含控制器的 50 ms 准备余量。

| 速度 | 新截止采样 | 缩短后首个非静音采样 | 截止前峰值 | 直接排 1 秒的峰值 |
|---|---:|---:|---:|---:|
| 0.5× | 98400 | 97921 | 0.5 | 0 |
| 0.6× | 82400 | 81985 | 0.5 | 0 |
| 0.75× | 66400 | 无 | 0 | 0 |
| 1× | 50400 | 无 | 0 | 0 |

**影响与修正**　所有组截止后的峰值均为零。问题发生在截止前最后约 9–10 ms，影响拖出点判断下一句是否漏音。旧出点参与了保调选样及交叉淡化，更新增益截止无法移除已混入的采样。建议缩短时作废受影响的未播尾段及在途旧结果，以新源出点限制重算尾段，保持原播放时钟。回归应比较新出点前后的波形，并保留再延长对照。见 `audioBrowser`。

### 3 · P3 · 单行密集命中使打开 QC 同步耗时呈平方增长

**位置**　`73d13fb` 的 [QcFixActions.tsx 23](../../frontend/src/workspace-ui/QcFixActions.tsx#L23) 和 [plan-fixes.ts 46–58](../../frontend/src/subtitle-qc/plan-fixes.ts#L46)。

**复现**　开启不可见字符检查，单行重复「甲 + U+200B」。在同一 Vitest 进程中分别测量原检查、构建修复列表和整批规划，单位为毫秒。8192 对正好是 [codec 允许的 16384 个字符](../../backend/ass_format/text.py#L48)。

| 命中数 | 原检查 | 构建修复列表 | 整批规划 |
|---:|---:|---:|---:|
| 1024 | 1.2 | 28.5 | 0.7 |
| 2048 | 2.0 | 104.6 | 1.2 |
| 4096 | 3.2 | 402.1 | 2.1 |
| 8192 | 6.4 | 1691.4 | 5.1 |

**影响与修正**　打开面板时即同步处理全文。每个命中都从头查两次偏移，又重建整行并重新投影。面板限制显示 100 项无法限制这一步，用户尚未点击修复就需等待。上述为单次纯函数实测，未计入 DOM 渲染。建议每行预建原文到可见偏移的索引，只对可能拼出 ASS 语法的邻域做单项安全检查，保留最终组合计划的整行一致性检查。增加密集命中规模对照。见 `pureMeasurements`。

### 4 · P3 · 术语表读取失败时，面板允许点击必然被拒绝的修复

**位置**　`73d13fb` 的 [SubtitleQcPanel.tsx 41](../../frontend/src/workspace-ui/SubtitleQcPanel.tsx#L41)、[use-subtitle-qc.ts 51–56、89–91](../../frontend/src/workspace-ui/use-subtitle-qc.ts#L51) 和 [EditorWorkbench.tsx 514–517](../../frontend/src/workspace-ui/EditorWorkbench.tsx#L514)。

**复现**　项目开启术语和首尾空格检查，正文为「 甲」，令术语快照 GET 返回 503，ASS 检查正常完成。面板显示术语表未读取，同时「修复此处」和「批量修复文本」均可点击。点击单项得到「字幕已变化，请重新查找后再试」，正文实际未变。见 `qcBrowser` 的 incomplete 和 clicked。

**影响与修正**　提交端正确拒绝 `qc-input-unavailable`，界面只排除了格式错误等状态。建议复用报告完整性判断，缺少术语快照时保留重新检查，隐藏或禁用修复。测试应覆盖失败后重查成功、动作重新可用。

### 5 · P3 · 自动重查结束甚至撤销后仍提示正在重查

**位置**　`73d13fb` 的 [QcFixActions.tsx 41–55、76](../../frontend/src/workspace-ui/QcFixActions.tsx#L41)。

**复现**　沿用发现 1。自动重查结束，面板同时显示「已修复 2 行，正在重新检查。」和「未发现当前规则可识别的问题。」。撤销恢复两行原文后，前一条成功提示仍留在过期报告上。见 `qcBrowser` 的 after、undo。

**影响与修正**　旧反馈可能让用户误以为撤销后的文档正在自动检查。切换报告时 effect 中止请求并关闭弹窗，却继续显示上次操作的反馈。建议由实际 checking 状态控制进行中提示，报告更新或失效后清除上次反馈。补测重查完成及撤销后显示的状态。

## 多选测试缺口及契约边界

[qc-fixes.mjs 69、90](../../frontend/browser-tests/qc-fixes.mjs#L69) 读取 `.row-number[aria-pressed=true]`，该属性只表示活动行。[CueRow.tsx 36、48](../../frontend/src/workspace-ui/CueRow.tsx#L36) 将完整选择放在 `tr[aria-selected=true]`。原断言无法发现非活动行脱选。

用发现 1 的两行，先多选并按 `token` 筛选，再批量替换。实测行级选区为 [1, 2] → [2] → 撤销 [1, 2] → 重做 [2]，活动行始终为 2。[筛选契约](../../frontend/src/workspace-ui/README.md#表头筛选与条件选择2026-12-05) 明确要求移除已隐藏的非活动目标，[QC 手册](../../frontend/src/handbook-ui/handbook.md#修复检查命中) 却笼统承诺选区保持。建议用行级属性分别断言仍匹配和不再匹配的场景，手册注明筛选例外。保留现有隐藏目标保护，不将脱选本身判为新增回归。

## 范围与排除依据

先核对 AGENTS.md、架构入口和下列报告、同名目录的 results.json、修复计划及可用校验清单，再按模块查阅接口、README、差异和测试。以下排除只作用于对应的已复审实现和已知问题。

| 旧报告与计划 | 已复核并去重的内容 |
|---|---|
| [原增量审查](code-review-incremental-48b0237-d821afa.md) · [F1–F6 计划](../plans/incremental-review-fixes.md) | 真实覆盖 ID 与联动草稿、未编辑实验偏好、循环轮次交界出点、有效评分窗口、扩展名大小写、零预测汇总 |
| [F1–F6 复审](incremental-review-fixes-recheck-d821afa.md) · [R1–R3 计划](../plans/recheck-followup-fixes.md) | 旧覆盖响应拒绝与插入兼容、跨页显式竞写权威重读、实际 tuningId 归属 |
| [R1–R3 复审](recheck-followup-fixes-review-d821afa.md) · [后续计划](../plans/followup-regression-fixes.md) | 构建夹具类型、权威 GET 等待期同字段版本、清单唯一非空字符串 ID、主动不评分说明 |
| [后续复审](followup-regression-fixes-review.md) · [末轮计划](../plans/late-settings-and-dot-media-fixes.md) | PATCH 等待期版本检查、点段媒体 ID 查询参数和旧路径兼容 |
| [末轮复审](late-settings-and-dot-media-fixes-review.md) | 较新刷新被吞、浏览器启动失败残留服务、孤立 UTF-16 代理项均为已报告问题，不重复计数，也未假定已修好 |

**首提交核验。** `d55bf58` 的 87 个路径中，50 个是上述报告、计划及证据。对原有 34 个路径重新计算 `git diff --diff-filter=M d821afa d55bf58` 原始字节 SHA-256，结果为 `b9bfcb27d2d81a4359bded2cc72c8d50cb23db4728b54ff2f007674e63ae8312`，与[末轮 integrity.diffSHA256](late-settings-and-dot-media-fixes-review/results.json) 一致。该摘要不含此前未跟踪的新文件，另以 Git blob 内容计算 SHA-256。

- `frontend/benchmark/vad/manifest.mjs` 与[前轮 integrity.changes](followup-regression-fixes-review/results.json) 一致。
- `frontend/benchmark/vad/report-browser.mjs` 和 `frontend/browser-tests/settings-reread-remount.mjs` 与末轮 `integrity.testedMatched` 一致。该组五项也和[末轮计划校验清单](../plans/late-settings-and-dot-media-fixes/integrity.json)一致。
- 逐项比对前轮文件哈希时，架构入口及 benchmark、account-ui 两个 README 的旧值不能直接套用，已核对新增说明及上述末轮补丁摘要。未发现快照之后另加的产品补修。37 个非历史路径中 16 个随后再变，均重新纳入，详见范围清单 `changedAgain`。未用整个提交或文件名作为排除条件。

**后续实际审查。** `d55bf58..73d13fb` 共 205 个路径，其中 [UI/UX 专项](workspace-ui-ux-2026-12-25.md) 及截图 12 项只作去重和预期参考。其余包括 35 个后端、133 个前端、3 个 scripts、3 个 shared 及 19 个文档路径。重点如下。

| 提交 | 重点核对 |
|---|---|
| deaf142 | 专项清单、筛选与调度、语音样本预检、Vite 依赖预构建和回归选择 |
| 231b426 | 时间平移与后处理、重叠及选区边界、关键帧、历史与批量诊断、表头及定位、时间草稿、菜单和 TXT 入口。01–05 的实现重新审查，06–08 旧体验问题不重报 |
| 5c89ce5 | 文本光标、字素与 ASS 换行、视频和试听时钟、草稿与请求取消、项目拆分改为手动保存、旧接口兼容 |
| eca2fcc | 速度设置、快捷键与旧覆盖、迁移及设置文件、Worker 保调、调度和动态出点 |
| b6920c8 | 创建选项、SRT 量化与覆盖、参考版本和权限、校验取消、单步历史及手动保存 |
| 73d13fb | 规则迁移及旧 PUT/导入、命中证据与正文投影、术语快照、单项及批量计划、诊断、重查和导出阶段 |

## 实际检查与边界

| 检查 | 结果 |
|---|---|
| 前端副本 `npm test -- run --cache=false`、`npm run build` | 93 文件、881 项全部通过。双语资源 1262 项、tsc、Vite 397 模块构建通过。保留大包和插件耗时提示 |
| 回归入口与工具 | `python -m unittest scripts.test_regression_selection scripts.test_feature_regression` 4 项通过。benchmark 的 Node 单测 14 项及独立 tsc 通过。42 个后续变更的 mjs 均通过 node --check。固定范围 git diff --check 通过 |
| `scripts/run_isolated_regression.py --suite backend` | Django check 无问题，makemigrations --check --dry-run 无变化，340 项通过，0 跳过 |
| 同入口 `--suite full` 加 6 个显式 `--entry` | 真实 Django、一次性 PostgreSQL 和 Chromium，QC 修复、参考创建和工作区生成、智能拆分手动保存、项目及本地时间后处理 6/6 通过。方法名、退出码见 results.json 的 full.scenarios |
| 独立探针 | 合成视频和内存 HTTP 夹具验证 QC、真实浏览器 IndexedDB 和诊断报告对象。内存 PCM、真实保调器和离线渲染验证出点。另测纯函数耗时。探针执行完成与上述行为缺陷分开判断 |

**依赖与环。** 对两端 `frontend/src` 与 `frontend/benchmark` 的 TS、TSX、JS、MJS 以 Rolldown AST 解析相对静态、类型、再导出、字面量动态导入及 URL，后端用 Python AST 解析 backend 内可识别导入。前端由 325 文件 / 1118 边变为 342 / 1195，后端由 162 / 444 变为 169 / 454。四张文件图均完成拓扑排序，无产品反向导入 benchmark。检查新增跨模块边后，工作区向下消费纯字幕、媒体和传输模块，格式层未反向依赖项目或 UI。未确认新增依赖环或边界违规。起点未复制的两项 ONNX 第三方资产不计内部边。未覆盖计算路径、包初始化副作用、Django 隐式运行时关系、构建脚本或第三方内部依赖。

**隔离与完整性。** 从终点 git archive 建立临时副本，复用已有依赖，隔离 HOME、临时目录与缓存。首轮前端启动因缺少许可缓存而失败，复制已有缓存后重跑成功。首次回环监听受沙箱限制，获准后在副本重跑。后端及六场景各自建库，结束后均只剩 postgres、template0、template1，停库退出 0、状态码 3、无 postmaster.pid。六场景运行器的 `source_unchanged=false` 已核对，副本当时只新增两个独立探针文件，原文件修改及删除均为零。另按固定终点 Git blob 核验 1298 个文件全部一致，排除 .env.example。按三个临时目录筛查残留进程为零。未读取真实 .env、私人媒体或开发生产库，未操作已有服务。

未运行完整 75 场景和 25 专项、真实长片听感、Firefox/WebKit、线上并发迁移或部署混用测试。音频发现不推断所有速率和片源均受影响。未修改产品、原测试、配置、依赖、旧报告或既有文档。源工作树仅新增本报告和同名证据目录，无提交、推送、部署或 PR。
