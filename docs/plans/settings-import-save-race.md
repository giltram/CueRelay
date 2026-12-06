# 设置导入迟到读取覆盖保存值修复（2026-12-06）

## 问题与边界

复审发现原 [F1/F2 修复](settings-import-state-fixes.md) 的 `currentMetadata` 改动引入回归：导入仅 QC 后，后台 GET 已取得 A/revision1，但直到名称或说明 PATCH 成功并显示 C/revision2 后才返回；页面把 C 当作未修改字段替换为 A，并倒退下一次保存的 revision。服务器仍保留 C；这是已保存表单值被旧响应覆盖，不能称为数据库回滚。

本轮仅修改 ProjectSettingsPage 接纳逻辑、相关浏览器夹具和文档；保留按响应完成时草稿判断冲突的 F1 修复及一次消费个人导入的 F2 修复。无新交互、模块依赖、HTTP、模型或后端修改；保留任务开始时的其他未提交改动，不提交或推送。

## 实施与验收计划

1. 在隔离 Vite/内存 HTTP 夹具确认名称、说明回归，并让新增正式断言在修复前失败。
2. `adoptProject` 在冲突计算或任何 setter 前拒绝低于当前已接纳 revision 的快照；接纳/保存成功同步更新实例 ref，防止下一次响应早于 React render。保留同 revision 正常接纳、远端同字段冲突保护及原显式刷新核对流程。
3. 夹具新增请求开始时冻结快照的可选模式；覆盖名称/说明保存后迟到 GET、保存后继续编辑、后续保存 CAS；原冲突、revision/样式变化、刷新失败和个人设置回归继续执行。
4. 执行前端检查、相关浏览器专项和依赖检查，记录实际结果与限制。

## 修复前对照

- 原受控探针在本轮当前源码上运行，名称与说明均 `regression=true`；服务器夹具保留新值，表单恢复旧值。该对照使用 `EXPECT_STALE=1` 断言缺陷存在，仅作为复现证据：[日志](settings-import-save-race/before-probe.log)。
- 新增正式 `settings-transfer.mjs` 断言在修复前退出 1：期望「已保存-name-false」，实际「项目」。该断言要求保留保存值，验收不会反转为缺陷断言：[日志](settings-import-save-race/before-regression.log)。

## 验证结果

| 本轮实际检查 | 结果与证据 |
| --- | --- |
| 修复前正式新增断言 | 退出 1，准确捕获保存值被覆盖，见上文修复前对照。 |
| `settings-transfer.mjs` | 退出 0。名称/说明各覆盖保存后迟到旧 GET、有/无继续编辑、下一次保存使用当前 revision 且无虚假核对阻塞；原 F1/F2、同字段远端冲突、显式刷新、revision/样式变化及刷新失败路径均通过。[浏览器日志](settings-import-save-race/browser.log)。 |
| 原独立受控探针 | 修复后使用默认保存值断言（没有 `EXPECT_STALE=1`），名称/说明均 `regression=false`；服务器夹具与表单均保留新值，无页面异常/意外请求。[同一日志](settings-import-save-race/browser.log)。 |
| `project-settings.mjs`、`personal-settings-pending.mjs`、`settings-response-races.mjs` | 三个相邻专项全部退出 0，保留原元数据/样式/权限/归档及个人偏好保存/响应竞态检查。[同一日志](settings-import-save-race/browser.log)。 |
| Vitest 全部前端单测 | 84 文件、773/773 通过，使用 `startVitest` 的 run 模式和独立 cache 路径。[日志](settings-import-save-race/unit.log)。 |
| i18n、TypeScript | `node scripts/check-i18n.mjs` 与 `npm run typecheck` 均退出 0。[i18n](settings-import-save-race/i18n.log)、[类型](settings-import-save-race/typecheck.log)。 |
| 生产打包 | Vite `build` 使用临时 cache/outDir 和 `envFile:false` 通过；保留既有大 chunk 提示，没有写入默认 dist。[日志](settings-import-save-race/build.log)。 |
| 依赖与差异 | 静态 218 个生产文件/860 条相对导入边无环；本轮唯一改动的产品文件导入集合不变。此次扫描含字面量动态导入，计数不与前轮 846 边直接比较。[结果](settings-import-save-race/dependencies.json)。`git diff --check` 与修改测试脚本的 `node --check` 通过。 |
| 保留既有修复 | 原 `project-settings.mjs`、PersonalPanel、SettingsPage、account-ui README 的任务开始时哈希均保持；F1/F2 代码/文档只在相关项目接纳逻辑与补修说明处增量修改。[哈希检查](settings-import-save-race/preserved-files.json)。 |

所有浏览器专项只监听 loopback，使用新建临时 Vite cache、`envFile:false` 和 HTTP 夹具，不访问真实 `.env` 或开发/生产数据库；不把夹具结果视为落库证明。Vite 实例在 finally 中关闭；未启动后端、数据库或访问私人媒体。前端类型/i18n/单测与打包分别执行，不能把单独的 Vite API 构建说成执行了 `npm run build`。

本轮没有重跑真实数据库、全量端到端测试或全部平台专项；浏览器包含配套 Chromium 及原个人 pending 脚本的 Chrome，不能据此宣称所有并发交错或浏览器均已覆盖。静态扫描不覆盖计算型动态导入或外部包内部依赖。没有新增产品模块/依赖，也没有发现需要随本修复实施的其他架构调整。原审查报告与证据保持原样，未提交或推送。

状态：本项 P2 回归已修复，以上本轮验收通过。
