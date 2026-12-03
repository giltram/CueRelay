# 2026-12-03 审查缺陷验证与修复

来源：[增量审查报告](../reviews/code-review-since-2026-11-28-2026-12-03.md)。仅处理其中 F1/F2，不改写历史审查证据。

## 执行计划

1. F1：补充对象键重排后经历史基线恢复的回归，复现可信分配失效。复用 subtitle-model 的语义快照比较，兼容已有字符串证明；解析失败和已 invalidated 记录继续拒绝。
2. F2：用真实 App/Chromium、合成媒体与隔离 HTTP 复现参考匹配错误。EditorWorkbench 将填轴目标投影为参考上下文，手动点击复用参考定位请求；普通选行和时间草稿保持。
3. 执行模型/恢复/历史/参考及边界检查、类型检查和相关浏览器专项；将结果和限制补入本记录，更新模块契约。

## 验证结果

F1 已确认并修复：修复前新增的默认行/插入行两项模型回归均因 `proof.invalidated=true` 失败，其余 41 项通过。修复后 43 项全部通过。证明仍沿用原字符串格式，使用同模块的 `sameSnapshotValue` 比较解析后的 JSON；真实正文、样式、时间、元数据差异与已失效状态继续受到既有测试保护。畸形 JSON 的 cue/style 证明均保守拒绝。

F2 已确认并修复：修复前真实 Chromium 在目标 4–5 秒时仍得到 `REFERENCE EARLY`，新增浏览器回归在期望 `REFERENCE LATE` 处失败。修复仅在 EditorWorkbench 派生参考 cue 并推进手动定位请求；不改普通选择、时间草稿、参考模块内部或媒体行为。

本轮实际执行（配置/缓存/构建产物与日志位于 `/private/tmp/cuerelay-review-fixes-8Xl7Cm`）：

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过。 |
| `npm run test -- --run --config /private/tmp/cuerelay-review-fixes-8Xl7Cm/vite.config.ts --exclude 'platform-tests/**'` | 75 文件、705 项通过，包含历史/恢复、参考匹配、账号、批量脱敏及生产依赖环/诊断边界；pretest i18n 校验 1052 项通过。 |
| `node node_modules/vite/bin/vite.js build --config /private/tmp/cuerelay-review-fixes-8Xl7Cm/vite.config.ts --outDir /private/tmp/cuerelay-review-fixes-8Xl7Cm/dist` | 通过，3.99 秒；保留既有 >500kB chunk 提示。类型检查和 i18n 是前面独立执行的检查。 |
| `BROWSER_TEST_CHANNEL=bundled npm run test:txt-filling-reference` | 通过。手动换目标、滚动后重复点击重新定位、真实音频试听完成回到目标、G 自动推进、退出恢复普通选行和原始时间草稿。 |
| `BROWSER_TEST_CHANNEL=bundled npm run test:saved-txt-recovery` | 通过。新增项目保存→服务器对象键重排→刷新静默恢复→替换/撤回；原有恢复隔离、版本与生命周期门禁保持通过。 |
| `BROWSER_TEST_CHANNEL=bundled npm run test:txt-filling` | 通过。原有安全覆盖、撤回/解除关联、历史、刷新恢复、音频、生命周期与权限专项。 |
| `node --check`（两个修改/新增的浏览器脚本）、`git diff --check` | 通过。 |

浏览器服务为本轮独立启动的 `127.0.0.1:5297` Vite，临时配置保留原插件及许可校验，仅禁用 env 文件加载并指定临时缓存；没有连接业务后端/数据库、安装依赖或修改存储格式。测试使用真实 App、Python codec、合成视频、Web Audio 与 IndexedDB，项目 API 使用内存 HTTP 夹具。未重跑 PostgreSQL JSONB 实验或完整真库端到端链；键重排模拟与原审查的数据库证据相符。没有修改后端，因此本轮未重跑原报告的后端会话密钥轮换专项。

失败记录如实保留：首次沙箱内 Vite 绑定 loopback 被 EPERM 拒绝，Chromium 启动亦受沙箱限制；经执行权限审核后使用同一隔离命令成功。没有自动审核拒绝。首次修复后参考浏览器测试将试听结束错误断言为 `idle`，实际契约为 `finished`，更正该测试断言后全场通过，产品代码未为此调整。上述失败、缺陷复现和成功日志均在临时目录中。

既有已经写入 `invalidated=true` 的证明保持保守拒绝：无法区分历史真实修改与旧键序误判，不自动抹掉该标志。修复阻止后续纯键序变化再次失效。依赖仍为 `workspace-ui → subtitle-model → contracts`、组合层 → reference-subtitles，无新循环或越界；未发现需要本轮额外实施的架构改动。

收尾：本轮 Vite 已通过所属 exec 会话发送 Ctrl+C 停止（退出码 130），所有专项均关闭各自浏览器。沙箱不允许附加 `ps` 进程清单核查，因此服务清理依据所属会话的退出结果。修改留在工作区，未提交或推送。
