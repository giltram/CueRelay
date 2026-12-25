# 迟到设置保存与点段媒体 ID 独立复审

**两项原问题均已修复。建议先处理 P2 双页写回回归。** 自动重读与稍后发起的刷新重叠时，另一页保存的音频模式仍可能被覆盖。另有一项新增的测试进程泄漏和一项既有的异常字符串编码问题。未发现 F1、F3–F6、R1、R3 及标准构建回退。

对象为 `d821afafb43d45bb2f4fb7fd94daa597f24fc8b2` 加本地未提交修复。[结果、命令和日志](late-settings-and-dot-media-fixes-review/results.json) 中的 `execution.commands` 按名称索引原始输出行和退出码，`settings.probes` 保存逐次请求及表单、服务器状态。前轮 App 和报告渲染器取自独立旧副本，SHA-256 与[前轮证据](followup-regression-fixes-review/results.json)一致。对照分别只替换这两处中的一处，未把 HEAD 当成补修前快照。

## P2 · 新触发路径会吞掉较新的跨页刷新，下一次保存写回旧音频模式

[App.tsx 第 149–166 行](../../frontend/src/App.tsx#L149) 新增的同字段检查让以下时序进入重读循环。问题出在重读结果的发布与 [第 115、129–138 行的刷新过滤](../../frontend/src/App.tsx#L115) 之间。[双页探针](late-settings-and-dot-media-fixes-review/review-order.mjs) 的 `order-auth-first`、`order-again` 两次得到相同轨迹，退出 1。

1. A 页从关闭、频谱保存开启、波形。服务器已提交，扣住 PATCH ① 成功响应。切组织再回个人，勾选再取消，显式保存关闭、频谱，等到已保存。到此只有初始化 GET。
2. 释放 PATCH ①。扣住 A 自动发出的 GET α，它读到关闭、频谱。此时没有 focus、页面可见性变化或额外读取。
3. 同账号 B 页打开设置并成功保存波形。A 触发一次 focus，扣住 GET β，它已经读到关闭、波形。按 **α 先、β 后** 释放，两次响应均成功，期间没有其他写入。
4. A 切组织再回个人，仍为关闭、频谱。只勾实验开关保存，PATCH ③ 携带 `spectrum`，把 B 的波形覆盖。预期重挂载及 PATCH ③ 均为 `waveform`。覆盖需要再次保存，未观察到自动写入。

| 对照 | A 重挂载 | PATCH ③ | 退出码 |
| --- | --- | --- | --- |
| 当前，α 先完成，两次 | 频谱 | spectrum | 1、1 |
| 当前，β 先完成，α 到达后自动再读，order-focus-first | 波形 | waveform | 0 |
| 补修前 App，相同用户动作，无 α，order-prior | 波形 | waveform | 0 |
| 补修前 App，在释放 PATCH ① 前额外 focus 以进入旧重读路径，prior-with-refresh | 频谱 | spectrum | 1 |

**归属**　旧循环已有此竞态。本次补修使此前无需重读就能接纳 β 的一组操作也受影响。旧版对照在释放 PATCH ① 的瞬间仍有前轮指出的开关错误，表中仅比较 β 完成之后的结果。

**原因与建议**　α 返回时 β 尚未接纳，读取计数没有变化。旧 [PersonalPanel 第 73–76 行](../../frontend/src/account-ui/PersonalPanel.tsx#L73) 把 α 当作保存结果回传，[App 第 57–61 行](../../frontend/src/App.tsx#L57) 推进字段版本。β 在 α 发布前冻结的版本随即失效，音频字段被过滤。这次重挂载排除了当前面板保留本地音频草稿的干扰。建议在 App 区分写入确认与后续读取的顺序，让重读与上下文 GET 共享读取次序，或检测重读期间新发起的刷新并再次取权威值。保留写入前旧 GET 的屏障、账号检查和跨字段独立。两种返回顺序都应断言重挂载及第三次请求体。

## P3 · 新报告测试在浏览器启动失败后遗留 HTTP 服务

[report-browser.mjs 第 36–40、70 行](../../frontend/benchmark/vad/report-browser.mjs#L36) 先启动服务，等 Chromium 启动成功才进入清理保护。[启动失败探针](late-settings-and-dot-media-fixes-review/launch.py) 仅为该子进程指定空的 Playwright 浏览器目录。测试因找不到可执行文件退出 1，一秒后 PID 59050 的父进程已为 1，合成报告目录仍在。探针确认进程组归属后已关闭该服务，复查为空。证据见 `launch` 和 `cleanup`。

预期启动失败也释放服务和临时目录。建议从创建临时目录起使用外层 finally，分别保护浏览器、子进程和目录清理，避免前一步失败跳过后续释放。顺带同步 [README 第 42、46 行](../../frontend/benchmark/vad/README.md#L42) 对 ffmpeg 合成媒体和实际回环监听的说明。

## P3 · 既有边界，孤立 UTF-16 代理项通过清单校验后无法载入媒体

[manifest.mjs 第 5–11 行](../../frontend/benchmark/vad/manifest.mjs#L5) 接受 JSON 字符串 `"raw\ud800"`。它在 JavaScript 中是非空字符串，含一个未配对的高代理项。合成清单在末尾增加该项后，真实 CLI 退出 0。切换到该项时，[report.mjs 第 41 行](../../frontend/benchmark/vad/report.mjs#L41) 的 `encodeURIComponent` 抛出 `URI malformed`，视频 src 为空，尚未发出媒体请求。前轮渲染器也失败。见 `cli-edge`、`media-edge`、`media-lone`、`media-prior-lone`。

若保持现有字符串契约，可为这种值使用单独标识的可逆编码，例如独立查询参数传递 JSON 转义字符串，服务端还原后仍仅查自有键。直接替换为 U+FFFD 会让不同 ID 合并。正常 Unicode、单点及双点未受此问题影响。

## 原问题与回归验证

- **迟到 PATCH**　独立 `order-late` 在第一次响应释放前只看到初始化读取，释放后扣住第 2 个 GET，尚未主动刷新。面板、服务器及重挂载均关闭、频谱。第三次仅勾开关，提交 true、spectrum，服务器一致。全程无 focus 或可见性事件。`order-failure` 让自动 GET 返回 503，也未发布旧成功。两项退出 0。
- **GET 等待与 F2 / R2**　原样运行 settings-reread-remount 八场景。旧权威 GET 等待中推进同字段后，在任何后续主动刷新前捕获重试，总读取 4 次。PATCH、GET 等待期只保存快捷键和鼠标的对照分别 1、3 次，无额外重读。账号切换、逆序刷新、重试 503 均通过。auto-timing-preference 的双页原例、显式草稿、未编辑省略、失败重试、Worker 清理通过。原双页例在旧 PATCH 返回前已接纳刷新，与上面的 β 在 α 后完成有别。
- **点段与特殊 ID**　[独立 HTTP 探针](late-settings-and-dot-media-fixes-review/review-media.mjs) 先运行真实 CLI 的 10 项报告，再用 30 个带独立尾字节的媒体验证精确映射。包括 `.`、`..`、字面百分号编码、加号与空格、前后空白、斜线、换行、NUL、组合字符、中文、表情、脚本结束标签、`__proto__` 及登记的 `constructor`。浏览器对点段实际加载 `/media?id=.` 和 `/media?id=..`。全部时长 3 秒，脚本和媒体错误为零。查询参数还原值与 ID 严格相等，完整 GET 字节一致，HEAD 200 长度正确且无正文，尾部开放及超长范围均 206、内容及 Content-Range 正确，越界 416。未登记和继承键返回 404，POST 405。旧路径在 28 个非点段样本逐一比对完整字节。旧点段路径仍受浏览器归一化限制，需重新生成报告。新查询 URL 需配套新服务。
- **F1 / R1**　纯 ASS codec 11 项及 300 组覆盖矩阵通过。project-data 单测覆盖缺失或异常目标、等值覆盖和旧插入响应。linked-boundaries 在 Win32、MacIntel 模拟下验证联动草稿、旧响应拒绝及重试、历史与恢复。
- **F3**　控制器单测和浏览器试听通过，循环、出点更新和资源生命周期断言保留。Web Audio 停顿、缩短、延长的出点后峰值均为 0。
- **F4–F6 / R3**　3 秒静音 MP4，主清单真实 Silero 推理 1 次，另 9 次命中本轮缓存。混合大小写 SrT、AsS 分别读取 1、2 行。跳过窗外、恰好结束在起点和留出样本，以第 4 项实际 ID 排 41 组。两种模式汇总 5 行，零预测 precision 为数值 0。HTML 内嵌数据与结果深比较一致，主动排除与缺参考说明正确。9 份非法 ID 在创建输出前失败，另一次无有效 tune 窗口报出两项范围，均预期退出 1。

## 执行与完整性

| 检查 | 结果 |
| --- | --- |
| 标准 npm run build、两套 tsc --noEmit | 均 0。1181 条资源、387 模块。保留 envFile 弃用、大包和插件耗时提示 |
| npm test -- run --cache=false、benchmark 单测、纯 codec、矩阵 | 均 0。88 文件 809 项、14 项、11 项、300 组 |
| 原设置重挂载、报告 HTTP、实验偏好、settings-response-races、settings-transfer、personal-settings-pending、linked-boundaries、audio-audition | 首次重挂载监听被沙箱拒绝，退出 1。获准后原样重跑及其余专项均 0 |
| git diff --check、12 个 node --check、依赖扫描 | 均 0。Python 162 文件 444 边，前端 327 文件 1126 边，均可拓扑排序，产品未反向导入 benchmark |
| 合成 CLI、独立探针 | 主清单、边界清单生成、正常 HTTP 均 0。负例及发现的失败和对照逐项见上，完整记录包含 51 次验证命令 |

复用前轮合成生成器、矩阵、扫描和浏览器调度脚本的独立副本。扫描覆盖 Python AST 与前端相对引用、字面量动态导入及 URL，未覆盖计算路径和第三方内部。App 仍负责设置顺序，面板只回传提交字段。媒体映射由离线 CLI 生成，[服务第 17–23 行](../../frontend/benchmark/vad/serve.mjs#L17) 仅按自有键取文件，无新生产依赖或持久字段。

临时根目录见 JSON 的 execution.root。复跑时将设置探针置于副本 frontend/browser-tests，媒体探针置于 frontend，在 frontend 运行 node 并使用对应命令参数。prior 对照使用前轮 App，prior-with-refresh 在第二次成功后、释放第一次响应前再完成一次 focus。媒体 cli 模式使用本轮合成结果，chars 模式另建独立媒体映射，prior-lone 导入前轮渲染器。测试使用已安装依赖、复制的许可缓存及已有 Python 环境。仅副本 Vite 配置增加 envFile:false 和独立缓存。只用隔离回环、内存 API、纯 ASS、合成媒体和独立浏览器上下文。未读真实 .env、私人素材或开发生产库，未安装或升级依赖。未测真实数据库并发、完整后端、部署混用、其他浏览器引擎、长片和人工听感。连续刷新是否造成无限重读未证实。

初始 34 个跟踪修改、48 个未跟踪文件，暂存差异为空。写报告前 HEAD、差异、暂存区、状态和 1447 个文件的 SHA-256 一致，含 plans/reviews 下 437 个文件。副本中原有文件仅 Vite 隔离配置不同。浏览器和服务均已关闭。首次 ps 被沙箱拒绝，获准后两次按唯一临时目录和失败探针 PID 复查均为零。副本留在系统临时目录。项目只新增本报告、结果及三个独立探针。未改产品、原测试、配置、计划或已有证据，未提交、推送、部署或创建 PR。
