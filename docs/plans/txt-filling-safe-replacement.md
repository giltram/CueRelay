# TXT 填轴 G 安全覆盖

## 范围与设计

在现有 TXT 模式增量实现：用户明确选回本工作稿填入且未改动的 cue，界面显示「替换第 X 条」，重新选文 G 替换。空轴填入、后续空行导航、时间草稿、试听和 Tab 编辑契约保持。按仓库当前追加交互，双击仍为原生选词，Tab/Esc 切换编辑；本任务不倒退该已实现契约。

- contracts/txt-filling：可选 proof 记录工作稿 ID、稳定 cue 的完整填入结果及样式定义快照、失效位。旧版本 1 无证明记录保留标记，不能覆盖。
- subtitle-model/txt-filling：同一判定供 UI/写入；替换先释放自身旧分配、合并未填邻居再分配一次，自己重叠/缩短/扩展及不重叠重选均可，其他字幕片段仍拒绝。相同文本但不同来源是有意义的重新分配；相同来源则仅导航、不增加历史或丢弃 redo。
- workspace-ui/edit-history：普通编辑、native history 新基线及导航基线核对结果并把证明失效写入同一状态，改后手动改回不会恢复资格。合法 undo/redo 恢复当时完整状态。外部样式接纳更新所有历史状态的资格，防止旧定义的证明复活。
- use-txt-filling：候选经现有整 ASS 预检；原 EditState 引用、生命周期、权限/可用性与目标判定仍有效才接纳一次。失败、取消、目标/工作稿变更、隐藏和撤权均不写任何候选部分；成功清原生选区。EditorWorkbench 无新增业务规则。
- workspace-drafts：字幕与来源/证明/标记/完成数量/阅读位置仍是同一 IndexedDB 记录。无服务器 TXT、锁、WS、实时协作或自动合并。

## 实际边界

本机记录可检测已观察到的普通编辑（含改过又改回）、当前不匹配字段/样式，以及失效位的恢复；不能检测未被当前客户端接纳的外部中间修改。项目恢复继续用原服务器 revision 检查，不把本机结果快照称为服务器版本日志。恢复不保存撤销栈；恢复后重新建立基线。已有目标范围/选行导航契约不扩展；本次替换不新增、删除字幕或修改时间/ID/无关元数据。

## 验证

- `npm test --prefix frontend -- --run src`：73 个文件、659 项通过。新增自身重选/缩短/扩展/不重叠来源、跨他人分配拒绝、字段/样式/删除保护、旧/异稿证明、改后改回失效及合法 undo/redo、native-history/恢复新基线、外部样式贯穿历史的失效保护，以及无变化导航保留 redo。
- 相关四文件专项（txt-filling、edit-history、history-styles、autosave）：47 项通过；`npm run typecheck --prefix frontend` 通过。
- `npm run build --prefix frontend`：中英 1026 项资源检查、TypeScript 和 Vite 构建通过，保留既有大 chunk 提醒。最终日志 `/tmp/cuerelay-txt-safe-build.log`。
- 生产源码本地 import 图扫描：192 个 TS/TSX 文件，0 个环（排除测试）；人工核对新增依赖仍为 workspace-ui → subtitle-model → contracts，workspace-drafts 只引用 contracts。
- `BROWSER_TEST_CHANNEL=bundled TXT_FILLING_URL=http://127.0.0.1:5297 npm run test:txt-filling --prefix frontend`：完整专项通过，Chromium 正常关闭、退出码 0。真实鼠标拖选验证初填→返回→替换、缩短/扩展/不重叠旧来源释放、只更新目标与一次历史；同一分配无新历史，刷新恢复仍可替换；普通改后改回被拒绝、undo 恢复资格、redo 恢复失效；关闭持稿页后分别注入异稿证明/缺失证明恢复记录，均保留正文/标记/选区并拒绝；相同文件名新稿也不能继承资格。
- 浏览器还检查其他 cue 已填选区拒绝、ASS 候选失败、等待中导航被门禁、退出后普通修改不受迟到替换覆盖，以及真实项目权限观察后的撤权/隐藏迟到替换。后两者明确核对目标旧正文、旧来源、相邻空字幕与原生选区都保持。保留原音频、空选择/范围末尾、编辑 G/Space、IME/Tab/Esc、本机失败重试、账号/标签页隔离及显式项目保存回归。
- 最终截图目录 `/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-txt-filling-KFE2aI`，`replacement-1440.png` / `replacement-800.png` 检查替换提示、来源标记与拒绝反馈；同一布局也在此前成功运行截图中人工检查。

浏览器/监听端口在初始沙箱内因系统 EPERM 不能启动，已通过批准的本机执行完成。HTTP 身份/项目为隔离夹具，ASS codec、Chromium、IndexedDB、媒体解码及 Web Audio 为实际运行；无业务数据库写入。真实 OS 中文输入法候选窗和原生文件选择器仍未手工验收。
