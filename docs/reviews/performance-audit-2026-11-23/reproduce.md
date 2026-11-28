# 复现与证据索引

测量执行于 2026-11-23；2026-11-25 完成中断恢复后的文档和状态核对。报告日期保留实际采样日期。全部命令复用现有依赖，不包含安装或升级步骤。下方可移植准备命令是复现说明，不冒充第二次完整执行记录；本次实跑的命令参数和退出状态见 metadata.json、remaining-runs.json 及各日志。

## 1. 创建隔离副本

本次 HEAD 为 `1e4be3165fbf25560ca6e0dafe16c58a0131ffd7`，受测工作树干净。以下归档方式因此与本次跟踪文件快照等价；对脏工作区重新审计时应复制实际工作区并记录差异，不以 HEAD 替代当前改动。

```sh
AUDIT_SOURCE=/Users/wezy/Documents/code/CueRelay
AUDIT_EVIDENCE="$AUDIT_SOURCE/docs/reviews/performance-audit-2026-11-23"
AUDIT_TMP="$(mktemp -d /private/tmp/cuerelay-performance-repro-XXXXXX)"
mkdir "$AUDIT_TMP/workspace"
git -C "$AUDIT_SOURCE" archive 1e4be3165fbf25560ca6e0dafe16c58a0131ffd7 | tar -x -C "$AUDIT_TMP/workspace"
ln -s "$AUDIT_SOURCE/.venv" "$AUDIT_TMP/workspace/.venv"
ln -s "$AUDIT_SOURCE/frontend/node_modules" "$AUDIT_TMP/workspace/frontend/node_modules"
cp -R "$AUDIT_SOURCE/.open-source-cache" "$AUDIT_TMP/workspace/.open-source-cache"
cp "$AUDIT_EVIDENCE"/audit-*.mjs "$AUDIT_TMP/workspace/frontend/browser-tests/"
cd "$AUDIT_TMP/workspace/frontend"
npm run build > "$AUDIT_TMP/build.log" 2>&1
```

缺少已安装依赖、Chrome、FFmpeg、Python venv 或完整许可缓存时，先记录阻碍；本任务没有通过安装依赖或删除许可检查补救。报告的 source-manifest.json 是实际原工作区逐文件指纹，package-lock 和生产 bundle 指纹在 metadata.json。

## 2. 启动本机测试服务

在独立终端设置相同的 `AUDIT_SOURCE`、`AUDIT_EVIDENCE`、`AUDIT_TMP`，记录每个服务 PID。端口须空闲；不能结束占用端口的他人进程。

```sh
AUDIT_WORKSPACE="$AUDIT_TMP/workspace" PYTHONDONTWRITEBYTECODE=1 \
  "$AUDIT_SOURCE/.venv/bin/python" "$AUDIT_EVIDENCE/serve-reproduction.py"
```

该辅助入口与实跑 serve.py 使用相同原 Django application.settings 和线程式 WSGI，只把绝对临时路径参数化。数据库 socket 明确指向不存在的临时路径；不加载 `.env`，无需数据库。本次 HTTP 仅使用正式无状态 ASS 转换；账号、项目等在浏览器层使用一次性夹具。

另一个终端：

```sh
cd "$AUDIT_TMP/workspace/frontend"
CUERELAY_API_TARGET=http://127.0.0.1:58173 \
  npm run preview -- --port 58174 --strictPort
```

## 3. 串行运行生产测量

以下命令在临时副本 frontend 目录执行；前一命令及浏览器结束后再执行下一条。测试日志、结果和媒体均留在临时目录。新复现的输出不要覆盖本报告证据。

```sh
PERF_URL=http://127.0.0.1:58174 \
PERF_COUNTS=100,199,200,201,500,2000,5000 PERF_RATES=1,4 PERF_ROUNDS=3 \
PERF_OUTPUT="$AUDIT_TMP/browser-original.json" \
  node browser-tests/browser-performance.mjs

REFERENCE_PERF_URLS=current=http://127.0.0.1:58174 \
REFERENCE_PERF_ROUNDS=3 REFERENCE_PERF_OUTPUT="$AUDIT_TMP/reference.json" \
  node browser-tests/reference-performance.mjs

PERF_URL=http://127.0.0.1:58174 PERF_COUNTS=201 PERF_RATES=1,4 PERF_ROUNDS=3 \
PERF_OUTPUT="$AUDIT_TMP/threshold.json" \
  node browser-tests/audit-threshold.mjs

PERF_URL=http://127.0.0.1:58174 AUDIT_OUTPUT="$AUDIT_TMP/combined.json" \
  node browser-tests/audit-combined.mjs

PERF_URL=http://127.0.0.1:58174 AUDIT_LIFECYCLE_ONLY=1 \
AUDIT_OUTPUT="$AUDIT_TMP/lifecycle.json" \
  node browser-tests/audit-combined.mjs
```

- `audit-threshold.mjs` 相比原驱动只有阅读坐标从旧 thead.bottom 改为正文容器 top；原阶段、轮次和断言保留。
- `audit-combined-initial.mjs` 是本次主要交互测量的实际初始驱动。其列表 fixture 误带 document/reference/media，因此不采用其生命周期部分的列表载荷和背景 CPU 结论。
- `audit-combined.mjs` 修正列表为摘要，并支持仅运行生命周期；本次最后独立 lifecycle.json 使用此版本。两版主交互阶段相同，未发起项目列表请求。可复现时直接使用校正版，不必重演夹具错误。
- 正式生产包未加入应用代码探针；两种组合驱动只通过浏览器 init script 记录性能、资源计数与 API 路径/字节，不保存业务正文。

真实媒体另串行执行原脚本。先将 `MEDIA_FILE` 和 `MEDIA_ASS` 设为**已有且明确获准本地测试**的匹配文件绝对路径，不搜索或代选其他私人媒体。原本地路径和文件名不放入证据。

```sh
PERF_URL=http://127.0.0.1:58174 \
MEDIA_FILE="$MEDIA_FILE" MEDIA_ASS="$MEDIA_ASS" \
MEDIA_CYCLES=8 MEDIA_RELEASE_SECONDS=30 MEDIA_OUTPUT="$AUDIT_TMP/media.json" \
  node browser-tests/media-memory.mjs
```

本次未设置 `MEDIA_DEV_URL`，因此没有宣称开发专用同一 hook 换片探针已运行。原媒体驱动没有额外 Chrome 参数；参考及组合驱动按原代码使用 `--disable-audio-output` 和 autoplay 参数。基本驱动和媒体驱动沿用原启动参数，不能把不同驱动当严格 A/B。

## 4. 诊断计时归因（与性能表分开）

再建立相同源码的独立临时副本，依赖仍复用已有版本。仅在该副本应用 `diagnostic-instrumentation.patch`，然后构建并以 58176 提供 preview。不要在原仓库应用补丁。`prepare-diagnostic.py` 保存本次具体路径下的准备过程，属于执行证据；新复现不应直接照抄其中旧临时路径。

```sh
# 在新诊断副本根目录；假定 AUDIT_DIAGNOSTIC_WORKSPACE 指向它。
cd "$AUDIT_DIAGNOSTIC_WORKSPACE"
patch -p1 < "$AUDIT_EVIDENCE/diagnostic-instrumentation.patch"
cp "$AUDIT_EVIDENCE/audit-diagnostic.mjs" frontend/browser-tests/
cd frontend
npm run build
CUERELAY_API_TARGET=http://127.0.0.1:58173 \
  npm run preview -- --port 58176 --strictPort
```

另一个终端在诊断副本 frontend：

```sh
PERF_URL=http://127.0.0.1:58176 AUDIT_DIAGNOSTIC=1 \
AUDIT_OUTPUT="$AUDIT_TMP/diagnostic.json" \
  node browser-tests/audit-diagnostic.mjs
```

该 probe 固定 5000 行、4× CPU、3 轮；在原 record 的入口/ finally 只增加时钟和计数。没有移除诊断或实现优化。报告诊断值是同步墙钟总量，与 CDP ScriptDuration 不是同义指标。

**已知关闭问题：** 本次三轮和断言完成、JSON 已保存后，Chrome 已退出而 Node 留在 browser.close。检查确认 PID 6960 无 Chrome 子进程后只终止该 Node，实际退出 143。复现时也须确认自己的进程归属，不能使用泛化 pkill、不能将被终止的进程写成正常通过。

## 5. 证据口径与清理

| 文件 | 用途 |
|---|---|
| browser-original.json / threshold.json | 基础 14 组及校正坐标后的阈值复测 |
| reference.json | 正式预览禁用的独立参考测量 |
| combined.json 的 runs | 正式预览开启的组合交互；其原 lifecycle 不作最终结论 |
| lifecycle.json | 摘要列表修正后的三次隐藏/返回/项目替换 |
| media-original.json | 8 轮真实媒体及全进程 RSS 趋势 |
| diagnostic.json / instrumentation patch | 诊断逐行记录开销归因，独立构建 |
| metadata.json / remaining-runs.json / 日志 | 环境、bundle、命令参数、退出状态、失败与修正 |
| source-manifest.json / final-verification.json / checksums.json | 受测文件及最终工作区/证据完整性 |
| boundaries.json | 177 个生产模块的相对 import 无环和诊断叶子扫描结果 |

本次仅停止自己启动的服务：58173/PID 99344、58174/PID 99437、58176/PID 6950。退出后 lsof 未发现这些端口监听；恢复到 2026-11-25 再核查仍为空。重新执行时 PID 会不同，须重新核对归属，勿使用这些历史 PID。

没有复跑历史基线，也没有优化后的实现；所有优化目标均为后续验收建议。参考素材、真实媒体、浏览器 profile、构建包等大中间产物不复制入仓库。
