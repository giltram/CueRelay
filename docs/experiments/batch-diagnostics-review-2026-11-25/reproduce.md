# 审查修复复测

临时副本路径与基线见 runtime.json。before 由 git archive 1e4be31 产生；after 覆盖实际工作树 frontend/src（包括未跟踪文件）及 package.json，复用既有 node_modules/.venv/许可缓存。构建前核对清单，最终清单和 bundle 哈希另存。无安装，无业务数据库。

- 58203：原审计 serve-reproduction.py，以 AUDIT_WORKSPACE=before / AUDIT_API_PORT=58203 启动，PG socket 指向不存在路径。真实 ASS HTTP 转换。
- 58204：修复版原工作树干净 Vite dev；58210：基线干净 Vite dev。
- 58205/58206：before/after 无插桩生产 preview，proxy 同为 58203。
- 58207/58209：before-probe/after-probe 独立插桩生产 preview。
- 58208：after-probe dev，仅受控 PreviewSession 负例。

正式驱动：frontend/browser-tests/batch-diagnostics-performance.mjs。
`BATCH_PERF_URLS=before=http://127.0.0.1:58205,after=http://127.0.0.1:58206 BATCH_PERF_COUNTS=2000,5000 BATCH_PERF_ROUNDS=5 AUDIT_OUTPUT=<新目录>/production-ab.json node browser-tests/batch-diagnostics-performance.mjs`

独立探针：同参数，端口 58207/58209，BATCH_PERF_ROUNDS=3，脚本 batch-diagnostics-probe.mjs，输出 probe.json。预期内容由同一纯 ASS codec 对实际夹具转换获得，不从旧 ready 状态猜测。精确内容只在临时浏览器内比较；输出只含动作随机 ID、版本、session、匹配布尔值和时间。

负例：`BATCH_PROBE_URL=http://127.0.0.1:58208 AUDIT_OUTPUT=<新目录>/probe-negative.json node frontend/browser-tests/batch-preview-probe-checks.mjs`。同内容真实 setTrack=0 时不能记成功；错误内容和迟到旧版本不能记成功。

原历史报告/JSON/日志/清单/哈希/插桩 patch 不覆盖。旧 instrument.py 按任务要求更新，历史 patch 仍精确保留当时探针；initial-evidence-sha256.json 与最终 evidence-integrity.json 区分这一有意工具修改。
