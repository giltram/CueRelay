# 增量审查五项修复复审 · 73d13fb 工作树

**四项 QC 原复现已闭环。慢放原越界样本已消失，但建议合入前修复下列音频问题。** 最直接的影响是连续拖动出点后，试听能在缺失一段声音的情况下正常结束。确认四组新增回归，另有一处准备期旧请求错误仍未隔离。

基准为 `73d13fbc6939bf788d02bc475b2b5ac579bb73a3`。审查覆盖 `git diff HEAD` 的 22 个文件及未跟踪的 `frontend/browser-tests/audio-audition-end-checks.mjs`。工作树和隔离快照的 23 项均匹配实施记录 testedSourceHashes。原报告及三份证据、实施方校验清单所列 20 项均重新计算 SHA-256 并匹配。未扩大到原审查排除的历史问题。

[独立检查与哈希](incremental-five-fixes-recheck-73d13fb/results.json) · [波形测量](incremental-five-fixes-recheck-73d13fb/waveforms.json) · [复现探针](incremental-five-fixes-recheck-73d13fb/probes.md)

## 新增回归

以下时间均为 AudioContext 秒，出点是源毫秒。离线测量用 Chromium OfflineAudioContext、生产控制器与 TempoStretcher，输入为 48 kHz 单声道常量 0.5，便于逐采样识别断音和叠加。相同 41 组操作在基准版有效区间内部均保持 0.5。探针不重写离线节点的增益链。

### 1 · P2 · 连续缩短会跨过尚未补齐的音频

[audition-controller.ts 209–219](../../frontend/src/media/audio/audition-controller.ts#L209)、[239–262](../../frontend/src/media/audio/audition-controller.ts#L239)

0.5× 试听 0–2000。在 1.720 缩至 1000，延迟新 reader 的 open，在 1.744 再缩至 990，允许最新读取立即完成。第一次把旧窗裁到 1.780，第二次用新的 50 ms 余量把接缝推到 1.794。旧窗已没有覆盖这段的排程，第一次重建也已作废。控制器直接把 next 推到新接缝，无法再发现断档。

**第 85440 至 86111 帧连续 672 帧静音，缺 14 ms**，播放位置照常推进。六档慢放均复现，1× 和第一次重建及时完成的 24 ms 间隔对照无断档。见 comparison 的 pending、resolved。另用合成 440 Hz MP4、真实 Worker 和 AudioWorklet，在两次正常 finished 的连续拖动中分别采到 864 和 1312 帧连续静音，即 18 和 27.33 ms。另一次明确报错，单次缩短对照也观察到 128 帧静音。实时数据受调度影响，精确因果以受控探针为准。

建议用实际连续覆盖的末帧约束下一次接缝。旧尾段尚未补齐时从原裁切点衔接，若已无法赶上，按既有预取错误停止。只有排好连续 PCM 才推进可播终点。增加跨渲染块且第一次 open 或 read 未返回的非静音回归。

### 2 · P2 · 重复重建会把多条淡化中的旧窗一起恢复到满增益

[audition-controller.ts 237–255](../../frontend/src/media/audio/audition-controller.ts#L237)、[170–181](../../frontend/src/media/audio/audition-controller.ts#L170)

0.5× 试听 0–2000，第一条重建已排好。在 1.720 和 1.728 依次缩至 1000、990。新接缝落在上一段 10 ms 交叉淡化里。循环对每个跨过新接缝的窗都取消原曲线、把增益设回 1 并延长 stop。六档慢放的 rapid 测量均将 0.5 叠至 1.0。

从 1.688 起每 8 ms 将出点从 1000 递减到 950，仍持有 buffer 的源节点由 2 增至 **7**，峰值达到 **3.0**，存在削波风险。16 ms 间隔也保留到 5 个节点。见 stack、stack16。[现有重复更新测试](../../frontend/src/media/audio/audition-controller.test.ts#L451) 没有推进时钟。探针证明快速 reader 下违反最多三个排程窗的约束，未证明真实 Worker 达到该吞吐或实际内存超过 16 MiB。

建议在尚未播放的接缝上替换待播尾段，避免再保留一层旧窗。对已开始的淡化保持当前总增益连续，不能逐窗恢复到 1。回归应同时断言峰值、存活节点和停止后的释放。

### 3 · P3 · 单次重建的 10 ms 淡化在窗口边界和首帧处有跳变

[audition-controller.ts 172–175](../../frontend/src/media/audio/audition-controller.ts#L172)、[240–250](../../frontend/src/media/audio/audition-controller.ts#L240)、[262](../../frontend/src/media/audio/audition-controller.ts#L262)

- 0.5× 试听 0–4000，在 3.997333 缩至 2150。接缝位于源 1.998667 秒，旧窗只剩 2.667 ms 输出，下一窗已释放。延后 stop 无法补出 buffer 之外的采样，新窗仍按 10 ms 淡入。第 194400 帧从 0.5 跌到 0.133333，差 0.366667。同一时刻缩至 2180 无跳变。应按真实重叠帧数共同安排淡入淡出，或保留足够的安全前缀。
- 0.8× 试听 0–2000，在 1.080 缩至 990。第 54240 帧出现单帧尖峰，邻域为 `[0.5, 0.5, 1, 0.5, 0.5, 0.5]`。新窗增益在 at 之前仍为默认 1，接缝换算得到 54240.00000000001 帧。建议在连接前将新窗增益初始化到 0，并用同一输出帧安排节点与包络。帧取整差异是可能原因，已实测的是尖峰。

两种波形各独立复现 3 次，见 edge 的 boundary 和 one-window。

### 4 · P3 · 尚未起播的短选区被直接判为预取超时

[audition-controller.ts 158–163](../../frontend/src/media/audio/audition-controller.ts#L158)、[208–218](../../frontend/src/media/audio/audition-controller.ts#L208)

计划在 50 ms 起播。只推进一个渲染块到 2.667 ms，播放头仍为 0，此时将 2000 缩为 10、20 或 80。六档共 18 组全部直接进入 error，均未打开第二个 reader。时钟为零时相同操作均成功，一个渲染块后缩至 100 也成功。见 edge 的 at-zero、after-one-quantum。

控制器把每次编辑都按还需完整 50 ms 排程余量处理，算出的 earliest 大于安全点 0。此时整段尚未播放，可以直接丢弃旧窗，从原起点重建，仍以原 origin 校验实际是否来得及。这里没有要求已播过安全点的会话继续播放。

## 尚未闭环的异步路径

**P3 · 准备期过期 read 的失败仍会结束新选区。** [audition-controller.ts 139–154](../../frontend/src/media/audio/audition-controller.ts#L139)、[164](../../frontend/src/media/audio/audition-controller.ts#L164)、[200](../../frontend/src/media/audio/audition-controller.ts#L200)

0.5× 准备 0–2000，在首次读取等待期间缩至 1000。旧读取成功时按新 limit 重读并播放。若旧读取因已剔除的后半段出错，异常绕过 revision 检查，直接进入外层 fail。探针记录的读取只有 `[0,2,2]`，新范围未尝试，直接启动 0–1000 可播放。见 results 的 otherProbes。此为注入 reader 拒绝的控制器复现，未用损坏媒体复现。建议在准备循环中同时核对成功与拒绝的版本，只丢弃已作废读取的错误，保留当前读取和 AudioContext 的真实失败。

## 五项核对与测试边界

| 原发现 | 复审结论 |
|---|---|
| QC 诊断泄露 | 已闭环。实际 edits.batch 历史步骤在执行、撤销、重做共用 operationId，qc_fix 只有计数和空样本。报告对象、下载 JSON 与 IndexedDB 无合成标记。补测浏览器草稿与手动保存请求保留改名后的原值，保存后诊断仍无标记。未推断可清理历史旧事件。 |
| 慢放越界 | 原反例已消失。1× 和共享配置的六档慢速共 35 组全部通过，直接、预排缩短和播放中缩短在截止前后峰值均为零，再延长恢复测试音且新截止后为零，时钟不变。既有迟到 open/read、取消、准备期成功和 resume 用例通过。新增连续性问题见上。 |
| 密集命中 | 原不可见字符路径已闭环。四档各三次逐项比对目录和组合计划。另用固定种子生成 2 万行，涵盖 ASS、硬空格、转义、CRLF、Unicode、术语等，115251 个单项或组合计划与基准一致。 |
| 术语快照失败 | 已闭环。面板与提交共用 qcReportComplete。503 时无单项及批量入口，重查成功后恢复并能提交。 |
| 反馈生命周期 | 已闭环。延迟检查时只显示实际 checking，完成及撤销后无旧提示。校验错误后直接重查、文档失效及撤权均清除错误。 |

两类筛选均使用 tr 的 aria-selected 核对实际 cue ID。仍匹配时保留两行，脱离筛选时只留活动行，撤销恢复、重做再次移除。隐藏批量目标保护专项通过，中英文手册例外准确。音频专项只改接向最终 destination 的连线，内部窗增益仍经过会话增益。原矩阵的截止前信号为静音，无法单独检出上述缺口和叠加。

| 密集命中数 | 1024 | 2048 | 4096 | 8192 |
|---|---:|---:|---:|---:|
| 基准中位数 ms | 29.71 | 101.16 | 398.12 | 1657.98 |
| 当前中位数 ms | 1.65 | 2.23 | 5.88 | 9.19 |

**性能边界。** [plan-fixes.ts 89](../../frontend/src/subtitle-qc/plan-fixes.ts#L89) 的既有术语路径每个命中仍扫描 hardSpaces。8192 个「甲」后接 4096 个 ASS 硬空格，目录中位数 40.41 ms，等长普通文字对照 9.17 ms。该路径仍有命中数乘硬空格数的成本，未归为新增回归。原不可见字符测量不能外推到所有命中组合。

**实际执行。** 独立快照中 93 文件 895 项单测、1262 项 i18n、tsc、Vite 397 模块构建、三个变更脚本 node --check、git diff --check 通过。QC 原脚本第三次完整通过 27 组，前两次在 [qc-fixes.mjs 118](../../frontend/browser-tests/qc-fixes.mjs#L118) 应用修复前拖动得到 1.43 秒而非 1.50 秒。基准也跑过且该次通过，未证明偏差来自本次改动。另跑筛选 8 组、完整音频专项、四个真实 Django/PostgreSQL/Chromium 场景，均通过。两端前端静态图 342 文件、1195 边，边无变化，拓扑排序完整，未见新增环或反向依赖。

**隔离及清理。** 只使用合成媒体、合成字幕、独立缓存和一次性数据库。首次回环监听被沙箱拒绝，获准后在隔离目录执行。PG 只剩系统库，stop 0、status 3、无 postmaster.pid。临时目录未发现残留服务，四个核对端口均无监听。未运行全量后端、全部场景或跨浏览器验证，未评估真实长片听感。只新增本报告及同名证据，未修改已有文件、提交、推送、部署或创建 PR。
