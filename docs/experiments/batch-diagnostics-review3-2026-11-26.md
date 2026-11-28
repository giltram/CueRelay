# 批量诊断第三轮修复与验证

## 处理边界

- 全部替换在生成样本前检查每个命中行的原始 ASS 与可见文本。命中但正文相同的行也进入安全检查。实际改动前后识别出的完整敏感值与查找和替换参数比较，沿用英文大小写折叠。命中触及敏感范围（含左边界）或参数包含完整值时，整批参数及样本前后正文统一遮挡。历史文档使用原始编辑结果，计数使用实际改动，撤销和重做沿用同一步的操作 ID。
- IndexedDB 在同一数据库中从物理版本 1 升至 2。事务复用两个 store 及原有账号 fence，先清理旧投影，再允许打开升级后的连接。旧写入器依既有 `versionchange` 处理关闭，显式打开版本 1 收到 `VersionError`。旧全部替换只有采样后的描述，缺少完整安全上下文，因此无标记、v2 和 v3 一律遮挡四类文本字段。事件及操作 ID、方向、计数、样本 ID、时间平移和普通事件保留。版本升级超时的身份请求失去更新 fence 的权限。导出格式仍是 v1。

## 浏览器及静态检查

一次性 Chrome 147.0.7727.101，使用合成视频和虚构输入。项目/身份为隔离夹具，ASS 请求经过本机真实 Python 序列化接口。

| 验证 | 结果 |
| --- | --- |
| 真实工作区全部替换、撤销、重做 | 17 个场景，51 次完整 JSON 下载和 51 次 IndexedDB 核对。每步检查全部字幕正文及操作 ID。大小写命中无改动场景计 19 处。逗号换分号的敏感边界仍遮挡整批。 |
| 同账号双标签页升级 | 升级一次更新无标记 4 条、v2 3 条、v3 7 条。首次新版导出、5 次交替空 collect 和新版重开均为零写入。50 条合法新版批次的数据、参数、样本两侧正文保留。旧连接关闭，重开收到 `VersionError`。组织过滤、账号切换、旧 fence 拒绝、阻塞超时及迟到身份请求回滚均验证通过。 |
| 既有 Chrome 回归 | `test:batch-diagnostics`、`test:diagnostics`、`test:subtitle-search` 通过。`test:workspace-history` 在 `workspace-history-projects.mjs:82` 等待工作区隐藏时再次超时，和先前干净基线及候选版相同。 |
| 单测、类型及构建 | `npm test -- --run src build` 共 71 文件、606 项通过，包含前端模块循环及 diagnostics 依赖方向检查。`npm run typecheck`、`npm run build`、`git diff --check` 通过。未限定目录的 Vitest 另加载了三份需要 Playwright 夹具的 `platform-tests`，因缺少该夹具环境变量报错。 |

## 性能

生产构建使用冻结的 `1e4be31` 基线与本轮候选版。5000 主字幕、5000 参考字幕，Chrome 4× CPU，每版交替五轮。到成功反馈或弹窗关闭后两次 RAF 的中位数和目标如下。十轮末尾预览均为 ready。

| 指标 | 基线 | 候选 | 结果 |
| --- | ---: | ---: | --- |
| 全部替换 | 489.02 ms | 368.03 ms | 中位数改善 120.99 ms，达到改善 ≥100 ms |
| 时间平移 | 218.67 ms | 40.21 ms | 最慢 42.35 ms，五轮均低于 100 ms |

密集匹配另用 Node 26.4.0 无降速，对比第三轮修复前 v3。每档十行，热身各 10 次、交替各 15 次。256、512、1024 个重复段的中位数分别为 3.48→3.91 ms、6.65→7.51 ms、13.61→15.55 ms。候选版从 512 扩到 1024 时约为 2.07 倍；密集场景中位耗时较 v3 高约 12%–14%。每轮核对正文、匹配计数和样本。

## 重现入口

从 `frontend` 运行 `browser-tests/README.md` 的两个批量安全专项。存储专项所需的冻结 writer 源码均在仓库中。生产性能仍使用 `batch-diagnostics-performance.mjs`，设置 `BATCH_PERF_COUNTS=5000`、`BATCH_PERF_ROUNDS=5`，通过 `BATCH_PERF_URLS` 指定两份独立生产预览。密集匹配使用 `batch-diagnostics-dense.mjs`，`DENSE_BEFORE` 指向只读 v3 前端目录。

本轮完整下载、IndexedDB 行、逐轮性能及日志写入 `/private/tmp/cuerelay-batch-v4.BqTmAQ/`，对应 `sensitive.json`、`storage.json`、`production.json`、`production-summary.json` 和 `dense.json`。此前实验原始文件继续保留。持久化迁移的范围是应用的 IndexedDB，已下载的历史文件和其他浏览器的实机表现在本轮验证范围之外。
