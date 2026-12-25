# F1–F6 修复独立复审 · d821afa 工作树

**六项原触发条件在前后端配套时均修复成功。另有一项 P2 新回归，只在新前端收到旧剪贴板响应时复现。** 同版本组合未发现新增可复现缺陷。另确认两项 P3 既有问题，分别涉及跨页写入同一偏好、离线报告标注。建议优先处理剪贴板响应缺字段时静默丢失时间的情况。

[本次实测数据](incremental-review-fixes-recheck-d821afa/results.json) · [原六项及触发步骤](code-review-incremental-48b0237-d821afa.md) · [实施记录](../plans/incremental-review-fixes.md)。以下行号指本次固定工作树，before 指 HEAD，after 指该工作树。

## 可行动发现

### R1 · P2 · 新回归，旧响应会让 G 撤销已成功的活动行时间覆盖

[ass-api.ts 85–90](../../frontend/src/project-data/ass-api.ts#L85) 只在类型中要求 `overwritten_ids`，运行时直接透传。[use-line-commands.ts 106–109](../../frontend/src/workspace-ui/use-line-commands.ts#L106) 将缺失值传给 [linked-boundaries.ts 59–72](../../frontend/src/workspace-ui/linked-boundaries.ts#L59)。`new Set(undefined)` 得到空集合，文档更新，活动输入和联动草稿都不跟随，弹窗正常关闭。

**复现**　在新前端将剪贴板路由接到 d821afa 原版纯 codec。选中 1–3 秒、3–5 秒两行，以第一行为活动行，完全不拖动、不留草稿。Ctrl+Shift+V 粘贴一条 1.50–2.60 秒 Dialogue，只勾入点，再按 G。两个模拟平台结果一致。证据见 JSON 的 `F1.activeWithoutDraft`，组合顺序为前端、后端。

| 组合 | 粘贴后表格入点 | 活动输入 | G 后入点 |
| --- | ---: | ---: | ---: |
| 旧、旧 | 1.50 | 1.50 | 1.50 |
| 新、新 | 1.50 | 1.50 | 1.50 |
| 新、旧 | 1.50 | **1.00** | **1.00** |

影响是后续保存或导出可能使用旧时间。即使没有联动编辑也能触发，区别于原 F1。已验证的是协议混用行为，未确认真实发布环境会混用版本。后端先升级可降低风险，回滚后端时仍需考虑已加载的新页面。

**最小修正**　在传输层接纳时间覆盖结果前校验实际目标为非空有效 ID 数组，缺失或非法就明确报错并保留原状态及弹窗。插入仍允许空数组。勿用整组选区或值变化推断目标，等值覆盖也可能清除草稿。加一条旧 200 响应集成回归。

### R2 · P3 · 既有问题，两页先后显式写入同一开关，迟到成功响应可回填旧值

[PersonalPanel.tsx 72–76](../../frontend/src/account-ui/PersonalPanel.tsx#L72) 会回传显式编辑的字段。[App.tsx 55–61、128–136](../../frontend/src/App.tsx#L55) 的字段版本拦截在途旧 GET，无法识别已提交但迟到的旧 PATCH 快照。

**复现**　初始关闭。A 页勾选保存，夹具已写入 true，扣住成功响应。B 页读取 true，取消勾选并保存 false。A 页触发 focus，等 GET=false 完成，再释放 A 的 true 响应。前后两版均为服务端 false、A 显示 true，切换设置分区再回来仍为 true。新版本下一次 focus 恢复 false。见 `F2.*.delayedExplicit`。本次只观察到本页状态过期，未发生第二次服务器写回。原 F2 的未编辑字段已不受该迟到响应影响。

**最小修正**　当显式保存期间有同字段刷新重叠时，成功后由 App 按现有账号及读取顺序再取一次权威值。仅凭请求起始顺序无法判定跨页写入的提交顺序。用上述双页时序补测，同时保留旧 GET 不得压过刚保存值的测试。

### R3 · P3 · 既有问题，自定义清单报告误标实际调参片

[run.mjs 80–84](../../frontend/benchmark/vad/run.mjs#L80) 正确记录 `search.tuningId`，但同一对象的 rule 固定写 Dream。[report.mjs 11、13、30–34](../../frontend/benchmark/vad/report.mjs#L30) 的排名、参数选项、汇总及表格也写死片名，且把每个已评分的非 validation 样本都描述为参与调参。

**复现**　基线单片 quiet，页面写“仅 Dream”。修复版将 outside、boundary、inside、second 依次设为 tune，前两项窗口无参考。实际仅 inside 排序，HTML 却写“仅 Dream”，并同时标注 inside、second 为“此片参与调参”。见 `benchmark.beforeSingle` 和 `benchmark.afterMixed`。基线已有硬编码及角色判断，修复后跳过无效首片也能进入该报告路径。误导实验归属，未见验证集进入排序或计算结果错误。

**最小修正**　从 tuningId 生成规则和展示文本，以样本 ID 判断实际参与者，其他 tune 标注“未参与本轮选择”。使用自定义 ID、多 tune 和窗口外首片回归 HTML 可见文本。

## 逐项复核

| 原项 | 判定 | 独立对照与新增测试核对 |
| --- | --- | --- |
| F1 联动草稿 | 修复成功，混用版本见 R1 | 第二行活动，联动入点 3.50，只粘贴首行入点 1.50。基线 G 后为 1.00–3.50、3.00–5.00。修复版实际目标仅 new-line-0，活动输入保持 3.50，G 后为 **1.50–3.50、3.50–5.00**。两平台均核对粘贴后音频预览、未应用即写入 IndexedDB、刷新恢复、G、撤销和重做。 |
| F2 实验偏好 | 修复成功，同字段显式竞写见 R2 | 旧页开启后远端关闭，focus 读取 false，再只保存 waveform。基线显示并写回 true，修复版显示 false、PATCH 无实验字段、服务器仍 false。显式开再关的 false 草稿跨刷新保留。独立挂起保存、刷新、返回 503，忙时禁用、失败后保留选择，重试成功。第二页关闭后第一页刷新并保存不回写。 |
| F3 循环出点 | 修复成功 | 时钟 10 s 起播 1000–1500 ms，10.551 s 调到 1800。基线 11.102 s 已读三次 1.5。修复版此时第二轮仍在播，11.402 s 才进入第三轮，终点依次 **1.5、1.8、1.8**。每次观察仅一个活动 buffer。取消重启准备、替换成单次、旧 open 迟到均未复活旧轮，结束后无残留计时器或 buffer。 |
| F4 评分窗口 | 修复成功，报告归属见 R3 | 3 秒静音，参考 [200,1900) ms，起点评分 2000。基线命中缓存后在 rank 访问 null.usableRate。修复版按预期退出 1，明确列出 quiet [2000,3000)ms。多片时跳过 2000 和恰等于 1900 的起点，选中起点 1000 的 inside，41 组排序完成。 |
| F5 扩展名 | 修复成功 | 同一 SRT 只改扩展名，基线 .srt 有 1 行、.SRT 为 0 行。修复后两者均有 1 行且完成真实 CLI 评分。另测 .sRt、.SrT，核对 .AsS 与 .ass 等价测试。 |
| F6 零预测 | 修复成功 | 全片有参考、真模型零预测。逐片 precision 为 0，基线两组汇总均序列化为 null，修复后 baseline、selected 均为数值 **0**。混合清单只计 3 条有效参考，未评分质量仍为空。每次成功 CLI 的 HTML 内嵌 JSON 均与 results.json 深比较一致。 |

### 契约与测试覆盖

- **F1**　[clipboard.py 87–102](../../backend/ass_format/clipboard.py#L87) 在实际 zip 配对处记录目标，保留 selected_ids，插入返回空列表。[纯测试 12](../../backend/ass_format/test_clipboard.py#L12)、[HTTP 测试 17](../../backend/http_api/test_clipboard.py#L17)、[前端单测 86–105](../../frontend/src/workspace-ui/linked-boundaries.test.ts#L86) 覆盖等值覆盖、局部端点和正文。[浏览器 115–133](../../frontend/browser-tests/linked-boundaries.mjs#L115) 的恢复另起场景，本次补串粘贴与恢复。另跑 225 组纯转换，覆盖乱序不连续多选、单选向后、末行截断、空白行、1–5 行输入及四字段的 15 个非空子集。预览与提交共用 applyTimingDrafts，保存仍只取已应用文档。
- **F2**　[PersonalPanel.tsx 35–37、50–51、72–76](../../frontend/src/account-ui/PersonalPanel.tsx#L35) 区分 undefined 与显式 false。未编辑时请求和成功回调都省略该字段，避免无故推进写入版本。[专项 68–105](../../frontend/browser-tests/auto-timing-preference.mjs#L68) 及后段覆盖未编辑 PATCH 迟到、显式保存后旧 GET、重挂载、禁用入口和 Worker 终止。其他显示字段仍按原方式一起提交，设置文件 v1 范围未扩大。
- **F3**　[控制器 158–180](../../frontend/src/media/audio/audition-controller.ts#L158) 先判断旧轮截止，单次按旧终点结束，循环用新终点决定重启或结束。[新增测试 70–90](../../frontend/src/media/audio/audition-controller.test.ts#L70) 覆盖延长和空区间。独立假时钟测试还核对 reader 释放、输出断开、取消和单次截止。真实 Web Audio 专项的实时缩短、延长和主线程停顿均测得出点后峰值 0。
- **F4–F6**　[选择 27–32](../../frontend/benchmark/vad/search.mjs#L27) 与 [评测 23–25](../../frontend/benchmark/vad/evaluate.mjs#L23) 共用 clip，validation、unscored 不参与搜索。[分派 9](../../frontend/benchmark/vad/subtitles.mjs#L9) 统一大小写。[汇总 74–79](../../frontend/benchmark/vad/evaluate.mjs#L74) 仅纳入 scored，参考裁剪后严格正时长，无预测时独立处理 precision。全无评分时函数返回 null，CLI 已在缺有效 tune 时退出。[新增测试 52–73](../../frontend/benchmark/vad/benchmark.test.mjs#L52) 覆盖选择、混合时长权重与序列化。独立追加 96 组窗口、重叠、空预测及无参考组合，序列化后与逐片指标一致。

## 执行、限制与完整性

- 先读仓库指引、架构入口、相关模块契约、原报告及其 JSON、修复计划和四份 JSON。基线从 Git 导出，工作树按已跟踪及未忽略清单复制。所有测试在临时副本运行，使用本机既有依赖与许可缓存。临时探针不写回仓库。
- 前端两套 `tsc --noEmit`（含 benchmark/vad/tsconfig.json）、i18n 1180 条、`vitest run --cache=false` 88 文件 807 项、Vite build 387 模块、7 个变更 mjs 的 node --check、benchmark Node 测试 13 项、git diff --check 通过。构建仍有大包和插件耗时提示。独立时钟探针每版另跑 2 项通过。
- 后端 unittest ass_format.test_clipboard 11 项、Django application.test_settings 下 http_api.test_clipboard 3 项通过。Django 明确跳过未使用数据库，系统检查无问题。未连接开发或生产库。
- Playwright 配套 Chromium 151.0.7922.34 跑 linked-boundaries、auto-timing-preference、settings-response-races、settings-transfer、audio-audition 通过。另跑 subtitle-line-menu 内存剪贴板副本及上述对照探针。HTTP 为内存夹具，ASS 为真实纯 codec，操作系统平台仅模拟 Win32/MacIntel。ASS 渲染服务被夹具禁用，核实了共享预览投影及音频区间，未检查 libass 出图。实验偏好专项使用 Worker 替身。离线 CLI 另用本机 Chrome 147.0.7727.101、FFmpeg 合成 MP4、真实模型冷跑和缓存复跑。
- 失败与重试记录包括首次回环监听因沙箱 EPERM 失败，获准后隔离重跑。基线单片报告探针误取不存在的第六行而超时，改读首条数据行后前后均通过。基线无窗口参考、大写扩展名和新版全无有效 tune 的非零退出均已单列核对。未执行全量后端、真库端到端、原素材、旧 vertical-zoom、原生系统剪贴板、跨浏览器兼容、人工听感或实际部署验证。未读真实环境文件或私人媒体，未安装升级依赖。所有本次服务和浏览器均已关闭，进程筛查无本次任务残留。
- Python AST 静态扫描两端均 162 文件、444 条边。前端 src 与 benchmark 相对导入扫描两端均 325 文件，1118 → 1119 条边，唯一新增为 search → evaluate。含测试、类型、字面量动态导入及 Worker URL。两端拓扑排序成功，未见生产反向导入 benchmark 或模块越界。未覆盖计算型路径和外部包内部。
- 起止 HEAD 均为 `d821afafb43d45bb2f4fb7fd94daa597f24fc8b2`。起始 25 个已跟踪修改、5 个未跟踪计划及证据、2 个未跟踪原审查文件，无暂存。按委托算法仅取 25+5 个路径，工作树起止与临时副本 SHA-256 均为 `3205d8310e65be6a6db29b3417a51f56d3bf0c78eb407bdc08172d4ac7629410`。初次数目探查的宽通配还列入 15 个忽略日志，已排除。逐文件复比起始清单 1201 项差异为 0，原报告与证据保留，未发现并发变化。仓库仅新增本报告与同名目录 results.json，未提交、推送、部署或创建 PR。
