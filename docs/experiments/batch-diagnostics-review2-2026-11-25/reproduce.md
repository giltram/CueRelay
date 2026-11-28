# 本轮复现

所有命令使用已有 node_modules、.venv、Chrome 与许可证缓存，不安装依赖；测试凭证均为虚构文本。不要覆盖本目录已有输出，将 AUDIT_OUTPUT 和重定向日志改到新目录。

## 本次隔离服务

- 58303：`AUDIT_WORKSPACE=/private/tmp/cuerelay-batch-review-9h9l4h4d/before AUDIT_API_PORT=58303 .venv/bin/python docs/reviews/performance-audit-2026-11-23/serve-reproduction.py`。纯 ASS HTTP，PG socket 指向不存在路径，不使用业务数据库。
- 58304：原工作树 `CUERELAY_API_TARGET=http://127.0.0.1:58303 npm --prefix frontend run dev -- --port 58304`。
- 58305：之前保存的干净基线目录 `/private/tmp/cuerelay-batch-review-9h9l4h4d/before/frontend` 内，`CUERELAY_API_TARGET=http://127.0.0.1:58303 npm run preview -- --port 58305`；源码来自 git archive 1e4be31，沿用已经冻结的原生产 build。
- 58306：`/private/tmp/cuerelay-batch-review2/after/frontend` 内相同 preview 命令（port 58306）。该目录是基线副本覆盖当前完整 frontend/src、build、静态资源、package.json 等；复用 node_modules。先 `CUERELAY_API_TARGET=http://127.0.0.1:58303 npm run build`，之后冻结产品源码。受测源码与工作树产品文件哈希一致，清单排除测试和 README。

新的机器上可将 `git archive 1e4be31` 解到新的 before 目录，再复制为 after 并覆盖工作树前端；复用已安装的 node_modules/许可证缓存。API harness 的 AUDIT_WORKSPACE 使用对应 before 根目录即可。构建与服务启动必须在对应 frontend 目录执行。

## 独立专项（frontend 目录执行）

```sh
DIAGNOSTICS_URL=http://127.0.0.1:58304 AUDIT_OUTPUT=<new-dir>/sensitive.json node browser-tests/batch-diagnostics-sensitive.mjs
DIAGNOSTICS_URL=http://127.0.0.1:58304 BATCH_LEGACY_SRC=<repo>/docs/experiments/batch-diagnostics-review2-2026-11-25/before-fix-src AUDIT_OUTPUT=<new-dir>/storage.json node browser-tests/batch-diagnostics-storage.mjs
```

存储专项在同一个独立 Chrome context 中，将冻结旧 TypeScript writer 用 Vite transformWithOxc 转换为浏览器模块（源代码保持原字节，见哈希）。50 条当前有效批次和旧样本已脱敏但裸参数仍在的 replace_all 真正经旧 IndexedDB 实现写入；随后刷新，用当前 recorder/export 真正下载 JSON。直接包装真实 IDBCursor.prototype.update 计数；不是内存存储替身。

## Node 密集匹配

把本目录 before-fix-src 复制到新临时目录的 src，再在 frontend 内执行：

```sh
DENSE_BEFORE=<temporary-directory-containing-src> AUDIT_OUTPUT=<new-dir>/dense.json node browser-tests/batch-diagnostics-dense.mjs
```

Vite SSR 仅加载 TypeScript 模块，无浏览器、无 CPU 降速；每配置热身各 10 次，交替各 15 次。计时后核对正文、计数、参数、原始样本。安全投影后的样本另由单元测试验证。

## 正式无插桩生产

```sh
BATCH_PERF_URLS=before=http://127.0.0.1:58305,after=http://127.0.0.1:58306 BATCH_PERF_COUNTS=5000 BATCH_PERF_ROUNDS=5 AUDIT_OUTPUT=<new-dir>/production.json node browser-tests/batch-diagnostics-performance.mjs
```

same Chrome/context 配置、1440×900、5000 参考、4× CPU，按 before/after 交替五轮。测试期间不改产品源码，不启动其它回归。页面反馈是成功消息/弹窗关闭后两次 RAF，不是最终像素。第一组 production-ab 保留；最终 clean 组在其它所有回归结束后启动，输出 production-clean-ab。不要混算两组或旧实验。

## 全量检查与其它 Chrome 回归（repo 根目录）

```sh
npm --prefix frontend test -- --run src build
npm --prefix frontend run typecheck
npm --prefix frontend run build
DIAGNOSTICS_URL=http://127.0.0.1:58304 npm --prefix frontend run test:batch-diagnostics
DIAGNOSTICS_URL=http://127.0.0.1:58304 npm --prefix frontend run test:diagnostics
SUBTITLE_SEARCH_URL=http://127.0.0.1:58304 npm --prefix frontend run test:subtitle-search
HISTORY_URL=http://127.0.0.1:58304/workspace/local npm --prefix frontend run test:workspace-history
```

最后一项已知在 workspace-history-projects.mjs:82 离页等待超时；本轮明确退出 1。上一轮同一干净基线的相同超时证据保留在旧目录，不将本轮前缀执行视为整套通过。
