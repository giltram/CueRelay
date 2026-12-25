# R1–R3 后续修复独立复审 · d821afa 工作树

**建议暂缓合入。三项原复现均已通过，但有两项新增回归。** R1 新测试使标准前端构建失败。R2 的权威重读可能覆盖本页第二次成功保存的设置，随后还能把旧音频模式写回。原 F1–F6 的触发路径均未见回退。

| 项目 | 判定 | 关键证据 |
| --- | --- | --- |
| R1 剪贴板 | 运行时修复成功，构建受阻 | 旧 200 缺目标时拒绝覆盖，草稿和弹窗保留。用有效响应重试后按 G，入点保持 1.50 秒。插入仍可用。 |
| R2 设置 | 原双页时序修复，整体部分通过 | A 已读到 B 的关闭结果后，A 的迟到成功不再回填开启。切换分区后发生的同页竞写仍会被旧重读覆盖。 |
| R3 离线报告 | 唯一字符串 ID 的清单通过 | 多 tune 跳过两条无效窗口及一条 validation，只有实际调参片标为参与。另有两项既有清单边界问题。 |

[结构化证据与命令](recheck-followup-fixes-review-d821afa/results.json) · [上次复审](incremental-review-fixes-recheck-d821afa.md) · [后续实施记录](../plans/recheck-followup-fixes.md)。行号对应本轮工作树。HEAD 为 `d821afafb43d45bb2f4fb7fd94daa597f24fc8b2`，本轮审查对象同时含未提交的 F1–F6、R1–R3。上轮 F1–F6 工作树没有独立提交，旧行为依据原报告、对应证据和改动归属区分。HEAD 仅用于定位共同基线及核实更早就存在的代码。

## 新增回归

### P1 · R1 测试夹具阻断标准构建

[ass-api.test.ts 第 9、63、70、73 行](../../frontend/src/project-data/ass-api.test.ts#L63) 的共享对象未声明类型，展开后 `schema_version` 推断为 `number`。新增的三处 `pasteAssLines(original, …)` 要求 [AssDocument 第 17–18 行](../../frontend/src/contracts/subtitles.ts#L17) 的字面量 `2`。旧测试只用该对象构造模拟响应，没有这些类型约束。

在 frontend 直接执行 `node_modules/.bin/tsc --noEmit`，原目录和隔离副本均退出 1，三条 TS2345 完全相同。副本运行 [npm run build](../../frontend/package.json#L55)，i18n 成功后停在 tsc，未进入 vite build。单独运行 Vite 打包和 Vitest 均成功，不能据此判定标准构建通过。此结果与[实施记录第 18 行](../plans/recheck-followup-fixes.md#L18) 不符。见 JSON `execution.typeErrors` 与 `npmBuild`。

**最小修正**　给第 9 行夹具加 `AssDocument` 类型标注，或只对 `schema_version: 2` 保留字面量类型。保留全部断言，再跑标准构建。

### P2 · R2 重读跨过更新的成功保存，旧值重新生效

[App.tsx 第 145–157 行](../../frontend/src/App.tsx#L145) 在 PATCH 与刷新重叠时直接请求 GET。循环只比较已接纳的上下文读取次数。另一次本地保存只推进[字段版本，第 55–62 行](../../frontend/src/App.tsx#L55)，这次 GET 没有[普通 GET 的字段门禁，第 129–138 行](../../frontend/src/App.tsx#L129)。[SettingsPage 第 38–41、67 行](../../frontend/src/account-ui/SettingsPage.tsx#L38) 允许切换分区并重建表单。旧表单即使已经卸载，仍会在 [PersonalPanel 第 73–76 行](../../frontend/src/account-ui/PersonalPanel.tsx#L73) 调用 App 的 `onSettings`。

同一账号、单个标签页。以下顺序由内存 HTTP 在请求处理时冻结响应，两次独立运行及一次追加写回均复现。只需延迟第一次重读，无需外部设备或额外写入者。

| 顺序 | 请求和操作 | 结果 |
| --- | --- | --- |
| 1 | 初始关闭、频谱。改为开启、波形，保存。夹具提交 PATCH ①，暂不返回 | 服务器为开启、波形 |
| 2 | focus GET 返回开启、波形。释放 PATCH ①，扣住由此产生的 GET ① | GET ① 已冻结为开启、波形 |
| 3 | 点组织设置再回个人设置。改为关闭、频谱，保存并等到“已保存” | PATCH ② 成功，页面和服务器均为关闭、频谱 |
| 4 | 释放 GET ① | 页面立刻显示开启、频谱。再切换分区回来显示开启、波形。服务器仍为关闭、频谱 |
| 5 | focus 刷新，只勾实验开关并保存 | 刷新把开关纠正为关闭，音频表单仍为波形。第三次 PATCH 带上波形，服务器的频谱选择被覆盖 |

见 JSON `R2.probes` 中 remount1、remount2 及 `R2.writeback`。最后一次写回检查退出 1，期望 spectrum，实得 waveform。对照 `R2.controls[0]` 让 GET ① 在切换分区前返回，最终保持关闭、频谱。此次新增的是 PATCH 已返回后，额外 GET 仍能回填旧值的窗口。原有音频表单保留本地值、显示保存提交整组字段的行为扩大了影响。未观察到后台自动写回，最后一步需要用户再次保存。

**最小修正**　在 App 发起重读时记录本次 PATCH 涉及的字段版本。返回后如同字段在等待期间已被新保存推进，丢弃这份快照并重新读取，沿用账号门禁。避免无关字段保存触发重读。补上卸载重挂载、旧重读最后返回、第三次请求体及跨字段对照测试。

## 既有问题

### P3 · 自定义清单未限制 ID，可能混用片源或中断报告交互

[run.mjs 第 18、25、84、91 行](../../frontend/benchmark/vad/run.mjs#L84) 接受重复或数字 ID。选定参数回放按 ID 取首项，媒体映射保留末项。[report.mjs 第 33、35、38 行](../../frontend/benchmark/vad/report.mjs#L33) 也依赖 ID 唯一，且下拉框返回字符串。

- 两条 tune 都叫 `same`，分别匹配 alpha 和 beta。CLI 退出 0，排名只用第一项的 1 条参考。网页却两次写“此片参与调参”，选择第二项仍显示 alpha，媒体映射指向 beta。本次两份静音视频内容相同，已证实归属和索引错误，未测出由不同声学内容导致的分数偏差。
- 仅有数字 ID `7` 时 CLI 也退出 0。浏览器用字符串 `"7"` 查找失败，首次渲染读取 undefined.baseline 报错，切参数再报 undefined.selected，评分窗口为空。

见 `R3.dup`、`R3.numeric`。HEAD 的 run 第 85、94 行及 report 第 31、36 行已有对应查找和展示问题。**建议** 在探测及推理前要求非空、唯一字符串 ID，失败时指明清单项，避免生成含糊结果。

### P3 · 主动排除的样本被误报为缺少对白

[run.mjs 第 74 行](../../frontend/benchmark/vad/run.mjs#L74) 按角色排除 unscored。[report.mjs 第 33、48、49 行](../../frontend/benchmark/vad/report.mjs#L33) 对所有无质量值的样本给出相同的缺参考说明。混合清单的 unrated 在窗内有 1 条有效参考，JSON 保留该行且未评分，网页结论与切片后的窗口提示却都说缺少有效对白。统计排除正确，原因误导。上轮证据的 skip 及 HEAD 报告已有此行为。**建议** 共用未评分原因，按角色主动排除时显示“清单指定不评分”，否则按窗口是否有参考说明。见 `R3.mixed.samples[5]` 与 `dom`。

## 复核证据与边界

- **R1 / F1**　[ass-api 第 89–100 行](../../frontend/src/project-data/ass-api.ts#L89) 在发布前要求覆盖目标非空、唯一、存在于两份文档。插入归一为空列表。纯 codec 另跑 300 组，含逆序不连续选择、单选向后及末行截断、1–5 行夹空白、四字段全部 15 种非空组合。双语传输探针覆盖缺字段、仅存在于一份文档及重复目标。两模拟平台的独立串联测试依次执行等值出点消除联动草稿、撤销、正文覆盖、局部入点覆盖，每步先拒绝缺字段 200 再重试。确认正文和端点同时进入 IndexedDB，重载恢复后 G 从 1.50–3.00、3.00–5.00 得到 **1.50–3.50、3.50–5.00**，撤销重做一致。旧插入成功且可撤销。原专项另覆盖无草稿活动行。未发现其他可复现回退。
- **R2 / F2**　独立双页夹具让 A 开启、B 关闭，A 接纳关闭后再收到旧 PATCH。A 最终关闭且只发生两次写入。再测重读期间两个 focus GET 逆序到达，旧刷新未覆盖新值，重读再取一次后正确收敛。显式未保存选择保持，独立的快捷键和鼠标保存未被覆盖。重读期间切至账号 2 后释放账号 1 响应，账号 2 仍关闭、频谱。原专项另覆盖 503 重读失败保留草稿、重试、旧 GET、未编辑时省略实验字段、关停 Worker 和导入。重读失败前 PATCH 可能已经提交，失败提示不证明回滚。
- **F3**　独立假时钟在 10.552 秒更新已截止的 1000–1500 ms 区间，分别改为 1200、1500、1700、1000、800 ms，循环与单次共 10 例。循环后两轮均采用新有效终点，空区间结束，单次按原截止结束。释放后无计时器或占用 buffer。真实 Web Audio 专项中停顿、缩短、延长的出点后峰值均为 0。
- **R3 / F4–F6**　3 秒合成静音 MP4、真实 Silero 推理一次，其余同内容命中隔离缓存。`.SrT` 有 1 行 [200,1900) ms，`.AsS` 有 2 行。混合清单按顺序跳过起点 2000、1900 的 tune 和 2 行 validation，以起点 1000 的 1 行 tune 排 41 组，其后 2 行 tune 明示未参与。逐项核对 JSON rule、排名标题、预测选项、汇总、逐片表格、参与文字及交互切片。包含中文、引号、尖括号、& 和结束脚本标签的 ID 按文本显示，未生成 marker 节点，正常清单无页面异常。四份成功生成的 HTML 内嵌 JSON 与各自 results.json 深比较一致。混合汇总仅计 5 行，默认和选定 precision 均为数值 0。仅两条无效 tune 复跑按预期退出 1，列明两个窗口。README [第 21 行](../../frontend/benchmark/vad/README.md#L21) 仍写仅按 Dream 排序，与文末及实现不一致，建议改为首个窗内有参考的 tune。

**未证实的风险**　结构有效但谎报目标的服务端仍可能让草稿与文档不一致，本轮真实 codec 未产生此类结果。持续刷新若每次都抢在权威 GET 前被接纳，循环可能延长等待，未实测永久饥饿。未观察到的后续他页写入仍依赖 focus 或轮询。以上均不计入新增缺陷。

## 执行、完整性与清理

命令和退出码在 JSON `execution.commands`。使用已有依赖和许可缓存的临时副本，Vite 使用 `envFile:false` 和隔离缓存及输出。临时 Vitest 配置继承项目配置。未修改产品、现有测试或原证据。

| 实际检查 | 结果 |
| --- | --- |
| `git diff --check`、9 文件 `node --check`、`node scripts/check-i18n.mjs`、`tsc --noEmit -p benchmark/vad/tsconfig.json` | 通过，双语 1181 项 |
| `tsc --noEmit`、`npm run build`、单独调用 Vite build | 前两项失败。单独打包 387 模块通过，保留大包、插件耗时、临时外部输出目录及 envFile 弃用提示 |
| `vitest run --config review.config.mts --cache=false`、`node --test benchmark/vad/benchmark.test.mjs` | 88 文件 809 项及 13 项通过。临时时钟、传输探针另 12 项通过 |
| `PYTHONPATH=backend .venv/bin/python -m unittest ass_format.test_clipboard` 和相同环境的 `-m django test http_api.test_clipboard --settings=application.test_settings -v2` | 11 + 3 通过，Django 明确跳过 default 数据库 |
| `node browser-tests/<专项>.mjs`、`node benchmark/vad/report-browser.mjs` | linked-boundaries、settings-response-races、settings-transfer、personal-settings-pending、audio-audition、report-browser 通过。auto-timing-preference 从副本根目录运行通过。独立探针的写回断言失败已单列 |
| `VAD_INPUT=$T/synth VAD_MANIFEST=$T/<清单>.json node frontend/benchmark/vad/run.mjs` | mixed、single、dup、numeric 退出 0，invalid 预期 1。DOM 观察另见 R3，CLI 成功不保证交互正确 |

**失败和重试**　首次回环监听 EPERM，后续专项未启动。获准后隔离重跑。进程核对首次也受沙箱限制，获准后复查。临时传输探针最初复用已消费的 Response，两项失败，改为每次请求新建 Response 后原断言通过。依赖探针首次按 JS 解析 TS 失败，显式设置语言后完成。未放宽任何断言，保留构建及写回失败。

**模块边界**　Rolldown AST 扫描 src 与 benchmark/vad 326 文件、1122 条内部边，Python AST 扫描 backend 162 文件、444 条边，均通过拓扑排序。含类型、字面量动态导入和 URL，字体、ASS 夹具及外部 ORT 资源不计入内部图。未发现生产反向依赖 benchmark 或新增越界。App 编排请求，project-data 校验传输，workspace-ui 管理草稿，离线工具向下复用媒体模块。未分析计算路径和第三方包内部。

**范围与完整性**　浏览器为 Chromium 151.0.7922.34 和 Chrome 147.0.7727.101。使用内存 HTTP、纯 ASS、合成媒体、Win32/MacIntel 平台模拟及实验 Worker 替身。未读取真实 .env、私人素材或业务库，未安装或升级依赖。未验证全量后端、真库并发、生产混部、原生系统剪贴板、跨浏览器、libass 出图、长片性能、人工听感和旧 vertical-zoom。未提交、推送、部署或创建 PR。

起始 32 个已跟踪修改、13 个未跟踪文件，无暂存。已记录 HEAD、差异和各文件 SHA-256。原工作树 1207 个已跟踪及未忽略文件与副本逐字节相同，原报告与 JSON 保持不变。另补查 34 个忽略日志，其修改及状态变更时间均早于开审，复比未变。所有本轮服务与浏览器已关闭，按临时路径及服务 PID 查无残留。仓库仅新增本报告和同名目录 results.json。
