# 旧测试入口与专项修复（2026-12-05）

范围：修复已记录的测试配置、HTTP 夹具、过期导航/QC断言与 TXT 浏览器退出；保持产品契约和原有有效断言，不新增功能场景。

## 执行计划

1. 复现默认 Vitest 误收集及旧浏览器专项失败，保留独立临时日志。
2. 按现有模块契约修正：单元测试范围、显式 QC 测试数据、未保存离页保护、设置 API 夹具；诊断 TXT 退出挂起，修复资源清理原因。
3. 运行所有受影响命令，核对无跳过、无放宽断言；运行类型、构建及统一回归入口选择检查。
4. 同步测试手册、覆盖矩阵和目录说明。区分本轮实际通过、历史结果与未运行范围。

## 修复结果

- Vitest显式排除 `platform-tests/**`，保留原84个单元文件。默认命令不再误收集3个需要Django夹具的平台文件。
- 长列表夹具改用非Default样式及明确超限的单行；使用规范ASS `\N`，避免编辑器规范化实际换行后留下非预期修改。恢复编辑文本后才验证干净实例隐藏，保留几何、虚拟窗口、QC远行定位、批量选择和历史断言。
- 行菜单按当前busy/离页弹窗契约验证迟到粘贴：操作中禁放弃、响应在弹窗下完成不写文档、取消后原文/路由保留。
- 项目历史在撤销回已保存快照后测试隐藏；保留媒体节点/时钟及redo历史。未保存稿在实际离页处明确放弃，继续验证项目/组织/账号替换和历史清空。
- 样式及共享设置夹具补充明确的GET权限/QC/映射快照，使用shared默认值；未知请求仍失败。样式设置允许当前字幕/设置文件输入，但仍断言没有视频输入/节点、无需视频即可管理样式。
- 修复中的旧专项及TXT共享harness默认使用Playwright配套Chromium；仍支持显式 `BROWSER_TEST_CHANNEL=chrome` 或 `bundled`。移除cue-window的3秒关浏览器竞速和强制process.exit，实际等待关闭。
- TXT恢复断言同步项目工作位置契约：刷新保留已选择cue，进入TXT后显式选择下一空行继续，不假定刷新清空选择。
- 新增 `npm run test:settings-response-races`，同步手册及统一入口62场景索引；未新增E2E场景、产品代码或运行时依赖，未启用CI。

## 实际验证

证据目录：`/private/tmp/cuerelay-legacy-tests-20261205/`。浏览器通过同一独立Vite origin `http://127.0.0.1:5330`，`envFile:false`、独立临时cacheDir、关闭HMR；使用隔离HTTP夹具、真实Python codec、合成媒体及IndexedDB，不连接业务数据库。该共享Vite不是逐场空缓存的真库E2E验收。

| 实际执行 | 结果 | 最终日志 |
| --- | --- | --- |
| `npm run test -- --run` | 84文件、773/773通过；无失败/跳过 | unit-after.log |
| `test:cue-window`对应脚本 | 通过，完整关闭 | cue-window-after-4.log |
| `test:subtitle-line-menu`对应脚本 | 通过 | subtitle-line-menu-after-1.log |
| `test:workspace-history`对应脚本 | 通过 | workspace-history-after-2.log |
| `test:style-management`对应脚本 | 通过 | style-management-after-1.log |
| `test:settings-response-races`对应脚本 | 完整7场景通过 | settings-response-races-after-1.log |
| `test:txt-filling`对应脚本 | 通过，打印browser closed且退出0 | txt-filling-after-1.log |
| `test:saved-txt-recovery`对应脚本 | 完整恢复/候选/迟到检查通过 | saved-txt-recovery-after-3.log |
| 共享夹具相关专项：TXT参考、角色映射、离页保护 | 3脚本通过 | txt-filling-reference-related.log、txt-speaker-rules-related.log、workspace-navigation-related.log |
| scripts unittest discover | 6/6通过，含当前62入口一一选择 | scripts.log |
| `npm run build` | 双语校验、TypeScript、生产构建通过；保留既有chunk提示 | build.log |
| JS语法、静态相对导入图 | 修改脚本语法通过；95个浏览器mjs模块无静态相对导入环 | 工具实际执行 |

结束后本轮Vite进程已停止（143）；未保留业务服务。`git diff --check` 通过。

以上共10个独立浏览器脚本最终实际通过，分轮执行，不把脚本内断言折算为额外E2E；本轮未运行62场景真实数据库全套，不把选择检查当成浏览器执行。

## 失败与诊断历史

- 默认单元基线773项通过但3个平台文件误收集，整个命令失败；修复后默认命令退出0。
- 原cue-window复现QC目标缺失；后续两轮到达隐藏步骤仍失败，临时草稿差异探针确认ASS换行规范化导致文档不同。规范夹具后完整通过，探针未保留到测试代码。
- 行菜单原延迟粘贴场景在返回后等不到4行；设置竞态原前4场通过后因member-permissions未知请求中断；样式原无文件输入断言失败并记录缺失QC/映射读取。修复后均完整通过。
- 系统Chrome的TXT基线跑完业务断言，关闭日志停在gracefully-close-start；浏览器主进程已不在，日志仍有Chrome更新器输出。Playwright本地实现等待子进程close（包括stdio）；配套Chromium对照同一脚本正常关闭、记录process-exit及临时目录清理。基线挂起Node进程经确认后单独终止（137），不记通过、不终止系统更新器；未改Playwright内部实现或忽略关闭失败。
- 历史脚本的环境准备曾误把origin作为HISTORY_URL，导致初始行等待失败/超时；此旧变量要求完整 `/workspace/local` URL，修正运行参数后通过。这些运行器错误不算产品缺陷。
- 共享夹具相关验证发现saved-TXT旧断言仍假定刷新没有选择，之后又假定进入TXT沿用旧自动下一行。按项目位置与当前选行契约修改断言/操作后完整通过。失败日志保留，不使用自动retry或skip。

## 剩余边界

本轮只维护已识别的旧测试。其他独立脚本没有全部执行；系统Chrome显式通道仍受该机器更新器影响。跨浏览器、真实系统授权/片源/设备、崩溃与完整网络故障矩阵仍沿用覆盖矩阵边界。没有发现本任务引入的产品模块边界变化或循环依赖。
