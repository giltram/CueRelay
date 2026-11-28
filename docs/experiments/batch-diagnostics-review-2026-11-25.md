# 批量诊断五项审查修复（2026-11-25）

基线 `1e4be3165fbf25560ca6e0dafe16c58a0131ffd7`。本次从已有脏工作树继续，保留原实现、未跟踪文件及两组历史证据。新增原始结果、日志、清单、哈希和隔离插桩 patch 位于 [独立目录](batch-diagnostics-review-2026-11-25/)。历史结果与本次复测分开。

## 修复

1. **凭证参数上下文**：`contracts/sensitive-text` 统一脱敏规则与敏感源范围。全部替换在原真实匹配遍历中检查每个已修改命中的前后源范围，包括八行样本以外的行；任一敏感就隐藏该批 query/replacement，再经安全投影进入真实 EditStep。普通参数、计数和单次替换行为保留；undo/redo 复用同一安全描述和稳定 ID。正文没有因此被改写。
2. **引号跨边界**：匹配凭证时允许有界前缀中的未闭合引号，脱敏后再限长。仍只对安全投影前缀扫描，不扫描任意长度诊断原文；转换的上下文检测受已有字幕行/文件预算约束。256 参数和 512 样本两个边界均覆盖，保留原 Bearer/Basic、赋值、API key、JWT、URL、本地路径规则。
3. **最终 8KiB**：批量外层仅 `operationId/batch`，不混入普通 before/after。Recorder 按批量预算而非普通 16KiB 兜底；IndexedDB 写入和游标读回重新安全投影并按最终事件 JSON UTF-8 字节验证。先缩样本文本，再减少样本，保留参数/准确计数。普通事件、1500 条/2MiB/24h、账号 fence 和组织过滤保持原契约。
4. **探针假阳性**：隔离副本仅在真实执行 `await renderer.setTrack` 返回、版本仍最新，且 action ID/session/预期版本/完整预期 ASS 内容都匹配时记成功。完整预期内容由同一纯 codec 根据预期文本/时间生成；输出不含内容。相同内容更新（新增 setTrack=0）、错误内容与过期版本三个负例均不能成功。正式替换/平移/两类撤销在独立生产插桩运行中验证。
5. **接纳路径文档**：全部替换等待 exportAss 完整 ASS 预检，返回后检查快照、权限和取消；平移只需本地 validateInterval 后同步接纳。因此平移成功后正式 ASS 预览仍可能失败。diagnostics/workspace README 与架构入口已同步，产品校验路径未改。

## 测量口径

正式无插桩生产 A/B：同一 Chrome、1440×900、合成媒体、5000 参考、2000/5000 主字幕、4× CPU，每配置逐轮 before/after 交替各五轮。源码冻结后构建，不在测量期间修改受测源码。各版与插桩版清单/bundle 哈希见 metadata.json、source-manifest-final.json；复现见 reproduce.md。

页面反馈是 click 到成功消息/弹窗关闭并两次 RAF，含必要预检 HTTP，不是 INP 或最终像素。独立探针记录的是应用 `PreviewRenderer.setTrack` 的 Promise 返回；适配器内部 await engine setTrack 和 repaint/manualRender。JASSUB 2.5.23 的 `_demandRender` 在 busy 时会标记 skipped 并提前返回，所以即使 repaint 的 Promise 返回，也不能保证本动作已经实际绘制。此返回**不能证明 Worker 已实际画完、合成器已呈现或最终像素可见**。旧探针的时间戳会被同内容更新刷新，因此旧预览延迟表不能证明本动作 Track 的完成；已在原报告追加边界更正，原数值和 patch 保留。

## 已执行验证

- `npm --prefix frontend run typecheck`：退出 0。
- `npm --prefix frontend test -- --run src build`：70 文件、583 测试通过，含全项目相对 import 无环与诊断叶子边界。
- `npm --prefix frontend run build`：退出 0，保留已有大于 500kB chunk 提示。
- `test:batch-diagnostics`：真实 Chrome/IndexedDB/即时下载，普通输入与错误顺序、5000 行批量和 undo/redo 每步一条、交错/新分支、计数、拒绝/取消、凭证参数/正文、持久字节白名单、写失败及跨账号 fence。
- `test:diagnostics`：通过，含组织/账号切换后延迟失败与导出隔离。
- `test:subtitle-search`：通过，含普通替换、搜索、媒体/导航及 IME 契约。
- `test:workspace-history`：**整套未通过**。当前与干净基线均在 `workspace-history-projects.mjs:82` 等待隐藏工作区超时，离页保护仍显示未保存正文/时间草稿。此点之前的本地原生 undo/redo、真实 Chrome IME、样式、导入基线及项目保存/拆分等断言已执行；不把前缀执行写为整套通过。

## 新的正式生产结果

20 个配置轮次正常退出，错误列表为空，所有末尾预览状态 ready。每行每版五个反馈样本，中位数如下；原始逐轮数据见 production-ab.json，聚合见 production-summary.json。

| 主字幕 / CPU | 平移反馈 before → after | 全部替换 before → after | 替换减少 |
| --- | --- | --- | --- |
| 2000 / 4× | 108.8 → 32.1 ms | 217.8 → 177.1 ms | 40.7 ms |
| 5000 / 4× | 244.3 → **38.4 ms** | 496.3 → **372.5 ms** | **123.9 ms** |

5000 行修复版平移五轮最大 43.6 ms，低于 100 ms；替换中位数改善 123.9 ms，五个配对轮次各自也均改善至少 100 ms。2000 行替换改善 40.7 ms，不扩展为该配置也达到 ≥100 ms。上下文凭证检查已包含在修复版热路径里；这组新数据不与历史数据混算。

两组历史目录共 63 个既有文件，62 个哈希完全一致，唯一改变是按审查要求修复的 instrument.py；原始 JSON、日志、清单、哈希和历史插桩 patch 均未改，见 evidence-integrity.json。原实验报告仅追加证据边界更正。

## 新的独立插桩结果

2000/5000 行、4× CPU，各版逐轮交替三轮，12 个配置轮次退出 0，48 个动作全部精确匹配预期内容/时间与版本并实际完成 setTrack 接口返回，错误列表为空。修复版这四种动作的 editor/batch 调用均为一条；基线替换/撤销为 2000/5000 条，平移/撤销为 2001/5001 条。独立受控负例：同内容新增 setTrack=0 且无成功标记，错误内容和过期版本也无成功标记。

5000 行应用 renderer 接口返回时间（动作开始→返回；三轮中位数）：

| 阶段 | before → after |
| --- | --- |
| 全部替换 | 862.4 → 744.1 ms |
| 撤销替换 | 559.9 → 364.6 ms |
| 平移 | 565.2 → 391.6 ms |
| 撤销平移 | 555.8 → 367.4 ms |

5000 行 record 同步累计中位数：替换 183.975→1.495 ms，平移 173.375→0.965 ms（含阶段必要 HTTP 记录）；修复版 observe 同步范围全配置最大 1.125 ms。record 嵌套在 observe 内，不能相加。插桩构建与正式页面反馈分开，不能混为无插桩数据。

正式无插桩 5000 行替换阶段仍有 5 个长任务、最大 154 ms；修复版撤销替换/平移/撤销平移阶段均未观察到长任务。2000 行替换同样还有 5 个长任务、最大 80 ms。不能把整体长任务归因于诊断或宣称整步替换无卡顿。5000 行每次替换仍有两次正式 ASS 请求（预检和预览），服务端单请求墙钟中位数 before 113 / after 112 ms；业务校验没有被省略。

最终 `test:batch-diagnostics` 完整复测退出 0；额外验证将旧 IndexedDB 行注入两份 4096 字符正文后，新 recorder 经存储读回只保留 batch/operationId，最终事件 ≤8192 字节，见 batch-browser-final.log。

## 限制

未验证最终绘制/像素计时、真实弱设备、远程网络、长片、任意字幕分布、Firefox/WebKit、真实磁盘耗尽或浏览器崩溃最后一批。没有新增业务数据库访问、依赖安装、上传、提交或部署。未发现本次需要继续扩大的模块边界改造；完整历史套件的既有离页等待问题另行处理。
