# 最新修复独立复审 · d821afa 工作树

**上轮 P1、P2 和两项 P3 的原触发路径均通过，未发现可归因于最新补修的新产品回归。** 设置保存仍有一条可导致旧值写回的路径，建议优先处理。离线报告另有两个合法 ID 无法通过 HTTP 加载媒体。两项在 HEAD 都已有对应问题。

复审对象为 `d821afafb43d45bb2f4fb7fd94daa597f24fc8b2` 加本地未提交 F1–F6、R1–R3 和最新修复。[本次命令、退出码与观测](followup-regression-fixes-review/results.json) · [上轮复审](recheck-followup-fixes-review-d821afa.md) · [本轮实施记录](../plans/followup-regression-fixes.md)。按上轮错误日志确定触发顺序，本次结果取自新副本。未提交的中间版本没有独立提交，归属判断以 HEAD 对照、原证据及当前代码为限。

## 原问题逐项核验

| 原问题 | 结果与独立证据 |
| --- | --- |
| P1 构建 | [夹具第 10 行](../../frontend/src/project-data/ass-api.test.ts#L10) 标注 AssDocument，展开后仍满足 [schema_version 字面量 2](../../frontend/src/contracts/subtitles.ts#L18)。拒绝非法目标、等值覆盖和旧插入断言仍在。标准 npm build 依次执行 i18n、tsc、Vite，1181 项、387 模块，退出 0。独立两套 tsc 均为 0，原三处 TS2345 未复现。 |
| P2 权威 GET 迟到 | 原时序通过。扣住重试 GET 后独立验证请求确由应用发出，第三次 PATCH 仍为 spectrum。另见下文未触发 GET 的既有竞态。 |
| P3 清单 | [run 第 19–22 行](../../frontend/benchmark/vad/run.mjs#L19) 在 mkdir、哈希、目录枚举、ffprobe 和推理之前调用 [校验函数](../../frontend/benchmark/vad/manifest.mjs#L2)。数字、布尔、null、对象、数组、全角空格混合制表和换行、空串、重复字符串、缺 ID 共 9 次，以不存在的输入目录运行，全部退出 1，错误准确指出项号，每次输出目录均不存在。合法复杂 ID 通过，点段例外见下文。 |
| P3 未评分说明 | [report 第 28、34、49–50 行](../../frontend/benchmark/vad/report.mjs#L28) 共用角色优先的说明。unrated 在窗内有 1 条参考，两种模式均不评分，结论、窗口、误差区均显示“清单指定不评分”。outside、boundary 和样式全部排除的 empty 均显示“缺少有效对白参考，未评分”。[README 第 17、21 行](../../frontend/benchmark/vad/README.md#L17) 均已按首个窗内有参考的 tune 描述，未见固定 Dream 说法。 |

### P2 原时序与对照

1. 同账号从关闭、频谱改成开启、波形。内存路由在收到 PATCH ① 时提交并冻结成功响应。focus 读取已提交状态后才释放 PATCH ①，扣住随后发出的权威 GET ①。
2. 个人 → 组织 → 个人，重新挂载后保存关闭、频谱，等到“已保存”。此时页面、服务端均为关闭、频谱。释放旧 GET ①。
3. **尚未主动刷新时**，读取次数从 3 增至 4。单独扣住第 4 个请求，页面仍为关闭、频谱。返回最新快照后再切换分区，仍为关闭、频谱。另一轮让这次重试返回 503，也未覆盖新保存。
4. focus 后只勾选实验开关，PATCH ③ 的 show_auto_timing 为 true，audio_display_mode 为 spectrum，服务器最终开启、频谱。见 JSON 的 settings.probes.retry 和 retry-failure。

快捷键 / 鼠标保存对照总共 3 次读取，无额外重读。两个 focus 逆序返回后，重挂载和第三次请求仍为频谱。账号 1 的旧响应在账号 2 接管后释放，账号 2 保持关闭、频谱。双页专项中，A 开启、B 关闭、A 读到关闭、A 的旧成功最后返回，重挂载仍关闭。未编辑时省略实验字段，显式草稿跨刷新保留，保存或重读失败后可重试。PATCH 可能已提交，重读失败不意味着回滚。

**测试覆盖缺口**　[settings-reread-remount 第 65–80 行](../../frontend/browser-tests/settings-reread-remount.mjs#L65) 的重挂载及请求体断言有效，但第 76 行主动刷新也会增加 reads。因此第 80 行单独无法区分“丢弃旧结果后不重试”和“自动重试”。建议在释放旧 GET 前注册下一次 GET 的等待，在主动刷新前断言该请求已发出。本次独立探针已按此序验证。

## 新确认的既有缺陷

### P2 · 两次保存之间没有刷新时，迟到的 PATCH 仍可造成旧值写回

[App.tsx 第 145–161 行](../../frontend/src/App.tsx#L145) 仅在 PATCH 期间接纳过上下文读取时进入循环。字段版本从第 155 行才开始记录，未覆盖 PATCH 自身的等待期。[分区切换第 38–41、67 行](../../frontend/src/account-ui/SettingsPage.tsx#L38) 会重新挂载表单。[PersonalPanel 第 36–38、72–76 行](../../frontend/src/account-ui/PersonalPanel.tsx#L72) 的旧提交完成后仍会调用 onSettings。音频选择保存在表单本地，每次保存显示设置都会提交它。

| 顺序 | 当前工作树实测 |
| --- | --- |
| ① 初始关闭、频谱，改开启、波形并保存。服务端提交，扣住成功响应。期间不触发 focus 或轮询 | 仅初始化 1 次 GET |
| ② 切至组织再回个人。勾选后取消以显式提交关闭，选择频谱，保存并等到已保存 | 页面和服务端均关闭、频谱 |
| ③ 释放 PATCH ① | 读取次数仍为 1。当前面板变为开启、频谱，切分区回来变为开启、波形。服务端仍关闭、频谱 |
| ④ focus 刷新后仅勾实验开关并保存 | 刷新得到关闭、波形。PATCH ③ 携带 waveform，服务端频谱被覆盖 |

当前工作树两次复现，见 settings.probes 的 late-patch 和 late-patch2。同一探针在 HEAD 也得到重挂载开启、波形和第三次写回波形，见 baseline-patch。HEAD 在步骤③切分区前开关仍关闭，步骤④刷新后仍开启，当前未编辑开关会跟随 App，**错误状态显现的时机有变化，重挂载和写回问题已经存在**。写回需要再次保存，无后台自动写入证据。

建议在发出 PATCH 前冻结所提交字段的版本。响应到达时若同字段版本已推进，也进入现有权威重读循环，保留刷新顺序、账号隔离和无关字段对照。直接拒绝所有迟到 PATCH 无法处理服务器实际提交顺序与请求顺序不同的情况。

### P3 · 合法 ID 为单点或双点时，报告无法加载对应视频

[report.mjs 第 41 行](../../frontend/benchmark/vad/report.mjs#L41) 把 encodeURIComponent(id) 直接拼为路径段。[serve.mjs 第 13–17 行](../../frontend/benchmark/vad/serve.mjs#L13) 依赖 /media/ 后的完整 ID。HEAD 的 report 第 38 行逻辑相同，serve 文件逐字节一致。

1. 在已有有效 tune 的合成清单里加入 ID 为 `.`、`..` 的两项。CLI 退出 0，媒体映射含两键。
2. 用 Chrome 在内存 HTTP 报告切换这两项。浏览器实际请求分别为 `/media/` 和 `/`，video.error.code 都为 4，时长不可用。评分说明和参数切换仍正常。证据为 vad.dom 的 network 和 observations。
3. 单独去掉两项后原样重跑 CLI 和同一 DOM 断言，8 项均加载 3 秒媒体。含中文、表情、空格、引号、百分号、问号、井号、斜线、结束脚本标签的调参 ID 和 __proto__ 正常，未生成 marker 元素，未捕获脚本异常。

建议给媒体 ID 加固定非点前缀并在服务端对应剥离，或改用查询参数，继续只按白名单映射取文件。补 HTTP 模式的点段回归，保留现有字符串 ID 契约。未发现该问题影响评分结果。

## 原 F1–F6 与 R1–R3

- **F1 / R1 通过**　覆盖仅按实际目标和指定字段更新草稿，旧 200 缺目标时保留弹窗和草稿，重试后按 G 得到 1.50–3.50、3.50–5.00，撤销重做及恢复专项通过。旧插入可无目标元数据。独立 codec 矩阵验证 4 种选择 × 1–5 行夹空白 × 15 种非空字段组合，共 300 例，核对文档顺序、末行截断、原选择与未覆盖字段。
- **F2 / R2 原例通过**　双页、刷新、显式与未编辑草稿、导入、失败和账号对照如上。仍须区分迟到 PATCH 与迟到权威 GET。
- **F3 通过**　10.552 秒时给已截止的 1000–1500 ms 区间设置 800、1000、1200、1500、1700 ms 出点。单次和循环共 10 例，非空循环后两轮读取新端点，空区间和单次结束，释放后无定时器或占用 buffer。Web Audio 停顿、缩短、延长的出点后峰值均为 0。
- **F4 / R3 通过**　跳过起点 2000、1900 ms 的 tune 和 2 行 validation，取起点 1000 ms 的首个有效 tune 排 41 组。排名规则、标题、参数、汇总与逐片表格使用实际 ID，仅一片标为参与，second 未参与，hold 为独立留出。只有无效窗口时列出两者并预期退出 1。
- **F5 / F6 通过**　3 秒合成静音 MP4，真实 Silero 推理一次，其余相同内容命中本轮缓存。`.SrT` 读取 1 行，`.AsS` 读取 2 行。两份成功输出的 HTML 内嵌 JSON 与各自结果深比较相等。汇总只计 5 行，默认和选定模式零预测 precision 都为数值 0。

## 执行、边界与清理

[JSON](followup-regression-fixes-review/results.json) 的 execution.commands 和 suite 记录工作目录、实际命令、退出码和日志摘要哈希。临时探针只存在于隔离目录，复跑时按上文时序构造。使用复制的前端依赖、许可缓存和已有 Python 虚拟环境，独立缓存、临时目录及输出。副本 Vite 配置仅加 envFile:false 与 cacheDir。没有修改仓库配置或原测试。

| 检查 | 退出码和结果 |
| --- | --- |
| git diff --check、11 个 node --check、两套 tsc --noEmit、npm run build | 全部 0。保留 envFile 弃用、大包和插件耗时提示 |
| npm test -- run --cache=false、node --test benchmark/vad/benchmark.test.mjs | 0，88 文件 809 项及 14 项。独立时钟另 10 项通过 |
| PYTHONPATH=backend .venv/bin/python -m unittest ass_format.test_clipboard、同环境 -m django test http_api.test_clipboard --settings=application.test_settings -v2 | 0，11 + 3 项，Django 明确跳过 default 数据库。额外矩阵 0 |
| npm run test:settings-reread-remount、auto-timing-preference、linked-boundaries、settings-response-races、settings-transfer、personal-settings-pending、audio-audition、report-browser | 首次回环监听 EPERM 退出 1，获准后重跑。全部专项最终 0 |
| 合成 CLI 与独立探针 | mixed、valid、dom-valid、retry、retry-failure 为 0。非法 ID 九次及无效窗口预期 1。迟到 PATCH 当前两次及 HEAD 一次、含点段的 DOM 断言均为 1，保留失败证据 |
| 依赖扫描 | 0。复用既有扫描脚本副本指向新目录。Python AST 162 文件 444 边，前端相对引用 327 文件 1125 边，均可拓扑排序。生产未反向依赖 benchmark。涵盖类型、字面量动态导入及 URL，未覆盖计算路径和第三方包内部 |

App 负责版本与请求编排，PersonalPanel 发布保存字段，project-data 校验传输，workspace-ui 管理时间草稿，纯 ASS 返回实际覆盖 ID。离线清单校验仅由工具与测试使用。未发现最新补修改动持久协议或引入反向依赖。

**未证实风险与范围**　持续接纳刷新可能延长重读等待，未证明会无限等待。未观察到的远端更新仍依赖后续刷新。仅用内存 HTTP、纯 codec、合成媒体、Chromium 151 和 Chrome 147、Win32/MacIntel 模拟及实验 Worker 替身。报告媒体响应由内存路由模拟，实际请求路径由浏览器记录。未访问真实 .env、私人素材、开发或生产库，未安装升级依赖。未验证真实库并发、线上混部、全后端、原生剪贴板、其他引擎、长片性能或人工听感。

**完整性**　初始 33 个已跟踪修改、29 个未跟踪文件，暂存差异为空。写报告前复比 HEAD、diff、暂存区、状态及 1394 个文件 SHA-256 均一致，含 reviews/plans 下 384 个文件及其中 171 个日志。HEAD 对照解包有 locale 提示，探针实际运行完成。首次 ps 被沙箱拒绝，获准后两次核查本轮临时路径和服务 PID 23444 均无残留。服务和浏览器已关闭，临时副本留在系统临时目录。仓库仅新增本报告及同名目录 results.json。未提交、推送、部署或创建 PR。
