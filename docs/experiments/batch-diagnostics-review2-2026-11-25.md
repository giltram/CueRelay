# 第二轮批量诊断复审修复（2026-11-25）

直接在已有未提交/未跟踪工作树上修复，未提交。原始基线 `1e4be3165fbf25560ca6e0dafe16c58a0131ffd7`。本轮原始 JSON、日志、源码夹具、清单和哈希仅写入 [新目录](batch-diagnostics-review2-2026-11-25/)，前两轮实验/审计目录 111 个既有文件哈希均未改变（evidence-integrity.json）。没有访问业务数据库、安装依赖、上传或部署。

## 五项修复

1. **双侧样本**：转换保留实际敏感修改的 cue ID 集合，直到选样；修改涉及任一侧敏感区时，该行 beforeText/afterText 一起隐藏。删除 token=、反向形成 token= 均不会把另一侧的无标签值带入历史描述。正文和历史文档仍保存真实编辑结果，普通行保留有界样本。
2. **ASS 可见凭证**：复用 `projectCueText` 的可见文本与偏移，将可见凭证映射回源范围，并与原始 ASS 的既有敏感范围合并。在真正匹配和生成结果上判断，结果投影同时用于语法一致性检查。即使敏感行不在八行样本中，整批参数仍隐藏；已经隐藏参数也不会跳过后续行。未涉及敏感修改的样本另保护 ASS 中被格式符打断的敏感片段，保留普通内容。
3. **旧持久批次迁移**：存储包装行独立增加 `batchProjectionVersion=2`，导出格式继续为 v1。旧 replace_all 缺失可信上下文，首次读取时保守隐藏参数及两侧样本文本，覆盖 apply/undo/redo；保留事件/操作 ID、方向、计数、上下文和安全样本 ID，写回后重开不再迁移。普通 v1 事件继续可读。
4. **密集匹配**：敏感范围先排序合并，再二分查询，避免每次命中从头扫描所有范围；复用原文/结果投影。正常参数、实际计数和普通样本内容不变。
5. **停止重复写回**：游标仍检查安全白名单及最终字节预算，仅迁移或实际纠正了有效行才 update。过期、fence 不符及窗口淘汰沿用原规则。每步一条、稳定操作 ID、最多八行、最终安全事件 8192 字节及 1500 条/2 MiB/24 小时契约保持。

依赖仍为 workspace-ui → subtitle-model/contracts/diagnostics，diagnostics → contracts；纯模型不依赖 diagnostics。没有新增全局可变业务状态或跨模块反向依赖。架构入口、workspace/diagnostics README 与浏览器测试说明已同步。

## 已执行检查

| 检查 | 实际结果与证据 |
| --- | --- |
| `npm --prefix frontend test -- --run src build` | **71 文件、596 项通过**，unit-final.log；含全项目相对 import 无环和 diagnostics 叶子边界 |
| `npm --prefix frontend run typecheck` | 退出 0，typecheck-final.log |
| `npm --prefix frontend run build` | 退出 0，build-final.log；保留既有大于 500 kB chunk 提示 |
| `git diff --check` | 退出 0 |
| `test:batch-diagnostics` | 退出 0，batch-browser.log；实际 hook/每步一条/计数/undo-redo/取消/失败/即时下载/IndexedDB/账号 fence |
| `test:diagnostics` | 退出 0，diagnostics-browser.log；含组织/账号切换后的迟到失败 |
| `test:subtitle-search` | 退出 0，search-browser.log |
| 新 Chrome 敏感专项 | 退出 0，sensitive.json/log；7 个案例、28 次真实 ASS 序列化、21 条真实历史批量步骤，逐次下载最终 JSON 并断言虚构凭证值不出现，正文和撤销/重做结果核对通过 |
| 新 Chrome 存储专项 | 退出 0，storage-final.json、storage-frozen.log；冻结旧 recorder/storage 真实写入同一 IndexedDB，然后刷新首次下载；不是只向新存储注入 mock 游标 |
| `test:workspace-history` | **退出 1，整套未通过**：再次在 workspace-history-projects.mjs:82 等待工作区隐藏超时，history-browser.log。此前已有干净基线相同失败证据，见上一轮 history-baseline.log；本次未重跑该基线，不将已执行前缀写成整套通过 |

敏感案例包括删除/形成标签、`Bearer\hREVIEW_OLD`、`to{\i1}ken=REVIEW_OLD`、编辑后形成 ASS 可见标签，以及两种未抽样凭证行。每个案例先序列化原文，替换候选再序列化，然后对真实 past/future 进行 undo/redo 并序列化，最后下载 JSON；apply/undo/redo 使用一个稳定操作 ID。仅使用虚构凭证。

存储专项先用当前 recorder 写入 50 条有效普通替换批次，再用冻结旧 writer 写入参数为裸虚构凭证、样本已脱敏的 apply/undo/redo 及另一组织批次。刷新后首次下载安全，真实 IDBCursor.update 恰为 4；第二次无新增 collect 为 **0**，追加普通事件为 **0**，刷新重开为 **0**。50 条当前有效批次的普通参数保留；普通旧 v1 事件仍可读，组织过滤、另一组织记录迁移和账号 fence 均通过。持久行 bytes 与完整事件 JSON 字节数一致且批量 ≤8192。

早期存储脚本的 TypeScript loader 两次试运行失败，改用 Vite 官方运行时 transformer 后通过；试运行日志与最终成功日志分别保留。首次本地服务启动受 sandbox 绑定限制，获准启动本地隔离服务后完成全部浏览器检查。未把这些试运行写成产品回归通过。

## 密集匹配 Node 对照

无 CPU 降速，10 行，每行 `token=v zzzz ` 重复 N 次，将 z 全部替换为 y。冻结本轮修复前源码，修复前后各热身 10 次，然后按 before/after 交替各 15 次。计时仅包含纯转换，断言放在计时范围之后。实际计数、整份正文、普通 query/replacement、八行样本逐次核对；单元回归另核对安全投影后样本正文与 512 字符上限。原始结果 dense.json，驱动 batch-diagnostics-dense.mjs，源码夹具及哈希见 before-fix-src/ 与 before-fix-source-manifest.json。

| 每行重复数 | 修复前中位数 | 修复后中位数 |
| --- | --- | --- |
| 256 | 8.24 ms | 3.84 ms |
| 512 | 26.66 ms | 7.61 ms |
| 1024（每行 13312 字符） | 117.76 ms | 17.99 ms |

512→1024 的增长从约 4.42× 降至约 2.36×；没有宣称比最初不含安全上下文的转换更快。不同于 Chrome 4× CPU 的生产页面反馈，这组测量仅代表当前机器上的 Node 纯转换。

## 正式无插桩生产对照

沿用已有组合驱动、真实 ASS/WASM、同一 Chrome 147.0.7727.101、1440×900、合成媒体、5000 参考、5000 主字幕、4× CPU。按每轮 before/after 交替各五轮。before 使用之前冻结的干净 `1e4be31` 构建；after 从本轮工作树冻结后构建，测量期间产品源码不改。metadata.json 记录构建和源码哈希，工作树产品源码与受测冻结源码一致（README/测试不属于运行时产品清单）。源码夹具和复现命令见 [reproduce.md](batch-diagnostics-review2-2026-11-25/reproduce.md)。

| 页面反馈 | 基线中位数 | 修复版中位数 | 修复版最大 |
| --- | --- | --- | --- |
| 平移 | 237.46 ms | **40.68 ms** | **70.18 ms** |
| 全部替换 | 511.36 ms | **392.25 ms** | 406.82 ms |

全部替换中位数改善 **119.11 ms**，达到 ≥100 ms；平移五次均 <100 ms。五个替换配对差分别为 96.86、114.58、108.33、135.52、119.11 ms，因此不能说每个配对都改善至少 100 ms。十个配置轮次退出 0，错误列表为空，所有末尾预览 ready。最终无重叠逐轮数据 production-clean-ab.json/log，汇总 production-clean-summary.json；不与第一组或上轮数据混算。

该页面反馈定义仍是点击到成功反馈/弹窗关闭后两次 RAF，包含必要 ASS 预检 HTTP；不是 INP、Worker 完成绘制或最终像素。没有新增/复用有歧义的预览完成探针。初始完整五轮 production-ab 的中位数改善 102.96 ms，平移最大 45.63 ms；该组开始后曾运行一次约 1.7 秒的额外纯测试。为排除此重叠，在所有回归结束后完整重测了上述 clean 五轮。两组原始结果都保留，最终结论使用 clean 组；不据此扩展为弱设备保证。

## 限制和后续

未覆盖真实弱设备/远程网络/长片/任意字幕分布、Firefox/WebKit、真实磁盘耗尽、浏览器崩溃最后一批和最终绘制像素。旧 replace_all 的普通参数/文本也会保守隐藏，这是缺失原始上下文后的明确取舍；保留计数、方向和 ID，不尝试猜测安全。既有历史离页超时独立列出，本次没有扩大修改。未发现需要在本任务外继续改造的架构边界。
