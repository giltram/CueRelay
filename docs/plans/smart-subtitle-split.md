# 智能拆分与统一手动保存

2026-12-26，用户已批准实施；不提交或推送。开始时工作树干净，时间轴后处理属于独立范围。

## 计划

1. 扩展无状态 ASS 拆分契约，集中处理显式换行、UTF-16 光标、字素边界、时间与元数据。
2. 新增共享 smart-split 动作和历史偏好兼容；捕获实时视频/试听位置及同一正文版本的折叠光标。
3. 所有拆分只进入工作区历史，移除前端项目拆分写入链；复用草稿、预览、QC、离页保护与手动保存。
4. 更新单元、浏览器及隔离项目持久化回归和双语文档，执行相关检查。

## 决策与边界

- smart 模式：空字符串只按播放头；非空正文同时要求有效折叠光标和内部播放头，绝不比例回退。旧 text/playhead/frame 语义不变。
- smart 使用 ASS 原文的 UTF-16 偏移（textarea 物理换行映射为 \\N）；只接受普通文本与 \\N/\\n。紧邻光标的一个分隔换行删除，其余字符原样保留。
- 单次请求前同步捕获可见播放头，再停播。smart 成功选择第二行、正文光标归零；空轴保留音频操作焦点。失败及迟到结果不提交历史或基准。
- 前端项目写入仅走手动保存。后端旧项目 /split 继续原 revision/权限/事务契约，只兼容旧 text/playhead 请求，不扩展为 smart；本轮不删除公共 API。
- 字素校验使用 regex 的 Unicode \\X，避免手写不完整 Unicode 规则；校验集中在纯格式层，前端不复制字素规则。

## 验证记录

已完成实现；未提交、未推送。文档同步包括架构、编辑/行操作、模块 README、中英文手册和测试覆盖矩阵。未修改时间轴后处理实现。

- `cd frontend && npm test -- --run`：90 文件 / 839 项全部通过；`npm run build`：国际化、TypeScript、生产构建通过。日志 `/private/tmp/cuerelay-smart-unit.log`、`cuerelay-smart-build.log`。
- `scripts/run_isolated_regression.py --suite backend --pg-bin /private/tmp/cuerelay-regression-tools/postgres/bin --nginx /private/tmp/cuerelay-regression-tools/nginx/sbin/nginx`：328 项通过，0 skip；系统与迁移检查通过。最终证据 `/private/tmp/cuerelay-aux-media-failures-backend-chromium-zf886nkk`，31.58 秒。
- 最终定向九项：同一脚本 `--suite targeted`，重复 `--entry` 指定 `test_smart_split_manual_save`、`test_editing_structure_persistence`、`test_unknown_split`、`test_save_refresh_history`、`test_workspace_saves_after_style_changes`、`test_workspace_protects_deleted_history_styles`、`test_conflict_preserves_local_edits`、`test_revocation_preserves_local_edits`、`test_workspace_draft_project`。9/9 真实 Chromium → Session/CSRF/API → PostgreSQL，通过后由 ORM 核实；无 retry/skip。证据 `/private/tmp/cuerelay-aux-media-failures-targeted-chromium-fk1wot2y`，124.63 秒。
- 新项目场景核实：连续智能拆分和其他未保存编辑不改变服务端快照/revision；一步撤销/重做保留 UUID；刷新先读原服务器快照，显式恢复本机草稿保留全部结果 ID；一次手动保存才落库，样式、Layer/Name/Margins/source_id、事件顺序及 ASS 再导入正文保持；下一次真实远端字幕竞争仍保留完整本机冲突稿。
- 最终两轮真库运行均 `envFile:false`、`keepdb:false`、`source_unchanged:true`、`default_cache_unchanged:true`；仅 loopback 独立端口57889/57866，结束仅余 postgres/template0/template1，stop=0、status=3、无 postmaster PID。未接触开发/生产数据库。
- 隔离 Vite：通过 createServer 使用 `envDir:false`、独立 `/private/tmp/cuerelay-smart-vite-cache`、端口5189，结束已关闭。`npm run test:editing-operations` 通过，真实 Python codec + 合成20秒 MP4，包含智能拆分两种顺序、跨焦点/红线、连续拆分、播放视频、独立单次/循环试听（实际循环重启）、空轴、换行、Unicode、非法时间、IME/229/repeat/defaultPrevented、其他输入、失败恢复、迟到响应撤权与防重入。最终日志 `/private/tmp/cuerelay-smart-browser-final.log`。
- `HISTORY_URL=http://127.0.0.1:5189/workspace/local BROWSER_TEST_CHANNEL=bundled npm run test:workspace-history` 通过：完整编辑历史、原生/IME、项目手动保存CAS、旧拆分失败/成功、固定ID、隐藏与实例替换。`LINE_MENU_URL=http://127.0.0.1:5189 BROWSER_TEST_CHANNEL=bundled npm run test:subtitle-line-menu` 通过：真实 B-frame 的帧前/后语义及原行命令；`RESOURCE_RACES_URL=http://127.0.0.1:5189 npm run test:resource-response-races -- archive` 通过：手动保存归档屏障、旧轮询与恢复。日志 `cuerelay-smart-history.log`、`cuerelay-smart-lines.log`、`cuerelay-smart-archive.log` 均在 `/private/tmp`。
- `python3 -m unittest discover -s scripts -p 'test_*.py'`：10 项通过，包括所有 Django/Playwright 场景一一发现及发布材料规则。相对导入静态检查231个生产前端文件、899条边，无循环；新规则层无 Django/项目依赖，前端项目拆分写链不存在。证据 `/private/tmp/cuerelay-smart-dependencies.json`。`git diff --check` 通过。

初轮已修复旧测试假设：手册快捷键表增加一行后的计数、纯转换/手动保存的不同响应形状及即时保存断言；未跳过测试、未用 fixture 代替真库证明。一次历史专项误用根 URL、一次行菜单误用默认5201端口，按上述明确地址重跑通过。

未运行全部72个统一场景或全部23个独立专项；未验收 Firefox/WebKit、真实用户片源、所有输入法/操作系统组合或长媒体。当前实测为 macOS 上配套 Chromium、合成 MP4。构建保留既有大块提示，无新增架构风险或需顺带实施的重构。

部署需要安装 backend/requirements.txt 中新增的 regex==2025.11.3；本地 .venv 已安装并验证。无数据库迁移。旧持久化项目 /split 保留原权限/CAS/快照事务，当前前端不调用；不扩展其 smart 契约。
