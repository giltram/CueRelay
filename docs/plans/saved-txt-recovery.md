# 已保存项目的 TXT 静默恢复

## 行为与边界

项目保存仍只提交字幕，TXT 原文、改写和分配进度继续保存在既有 IndexedDB 草稿中。刷新后，只有唯一可恢复候选包含 TXT、无时间草稿、baseRevision 等于当前保存版本，且完整字幕与服务器加载快照一致时，才尝试静默恢复。

`workspace-ui/workspace-changes.isSavedTxtDraft` 拥有纯匹配规则；`use-workspace-draft` 在初始化时复用既有服务器 revision 查询、来源标签页 Web Lock 和 IndexedDB 精确认领。`EditorWorkbench` 仅给未修改、可访问、可见的项目提供接纳接口；接纳时再次检查原 EditState，添加 TXT 并建立恢复基线，保留当前服务器字幕、选行、时间输入及关闭的填轴模式。再次进入模式时，已有普通选行优先，没有选行则继续仍存在的 TXT 当前目标；目标已删除则保持无目标。

多个候选、未保存字幕/时间、本地工作区、只读、服务器版本变化、查询/认领失败或等待期间用户操作均保留显式恢复路径。认领后失去接纳资格时保留已转移归属的候选，不删除记录。活动标签页的材料仍不可认领。自动恢复不新建记录，不上传 TXT，不放宽冲突保护。无新增存储字段、后端接口或模块反向依赖。

## 验证结果（2026-12-03）

- `npm test -- --run src/workspace-ui/workspace-changes.test.ts src/workspace-drafts/autosave.test.ts src/workspace-ui/edit-history.test.ts src/workspace-ui/history-styles.test.ts src/subtitle-model/txt-filling.test.ts`：5 文件、70 项通过。纯匹配包含完整字幕及样式/脚本/来源差异、revision、时间草稿和无 TXT。
- `TXT_FILLING_URL=http://127.0.0.1:5173 BROWSER_TEST_CHANNEL=bundled npm run test:saved-txt-recovery`：13 组真实浏览器场景通过。填轴 → 退出 → 保存 → 两次刷新均无恢复提示，不改变普通选行，不增加记录；直接进入模式即可继续填下一条，无自动服务器保存。普通编辑保存仍无草稿。未保存字幕/时间、版本或快照差异、多候选、只读、活动/已关闭标签页、失败查询、检查期间的新 revision/新编辑/隐藏均保留正确边界。等待查询期间的新编辑也实际写入 IndexedDB。
- 同环境 `npm run test:txt-filling`：原有完整专项通过，包含填入/替换/撤回、历史、来源恢复、试听、权限与异步取消；共享夹具抽取后行为不变。
- `npm run typecheck`、`npm run build`（含 i18n 检查）和 `git diff --check` 通过。遍历 194 个生产 TS/TSX 文件的静态运行时相对导入，未发现循环；检查新依赖仍为 workspace-ui 向下读取 contracts/workspace-drafts/subtitle-model，没有数据模块反向依赖。
- 最终专项证据目录：`/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-txt-filling-5saMBP`；已查看 `saved-reload.png`，无草稿恢复面板。完整填轴专项目录：`/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-txt-filling-NcInqp`。

测试使用真实 App、Python ASS codec、媒体和浏览器存储，项目 HTTP 为隔离夹具，不访问真实项目或开发数据库。存储格式和后端保存契约不变；本次未扩大为 TXT 服务器同步或通用草稿合并。
