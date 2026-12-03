# 字幕 QC 验证

## Default 样式警告（2026-12-03）

- 新增规则按当前样式名精确匹配 `Default`，编辑与导出均为 warning。单元测试覆盖独立样式 ID、改名后消失、来源名称不参与判断、未使用的 Default 不提示、缺失样式仍报 error，以及不修改输入文档。
- `npm test -- --run src`：73 文件、698 项通过，包含 QC 规则和全前端相对导入无环检查。`npm run typecheck`、`npm run build`、`git diff --check` 通过；构建仍提示主包超过 500kB。
- `npm run test:subtitle-qc`：真实 Chrome 回归通过；编辑与导出阶段的 Default 警告断言及实际继续下载 ASS 均通过。无浏览器异常或意外请求；报告目录 `/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-subtitle-qc-36p31J`。
- 默认 `npm test -- --run` 的 708 项测试通过，但另外收集的三个 `platform-tests/*.spec.mjs` 套件因缺少 `CUERELAY_REGRESSION_FIXTURES` 在导入阶段失败，因此不宣称该命令整体通过。未修改平台测试配置。

2026-11-07，macOS / Chrome 147.0.7727.101 / Node 26。浏览器使用合成 MP4、隔离 HTTP 夹具和真实 Python 纯 ASS codec；未写开发数据库、未提交或部署。

## 自动检查

- `cd frontend && npm run typecheck` 通过。
- `npm test -- --run`：43 文件、395 项通过，包括 QC 正常/异常/阶段/CPS/标签/重叠/样式/空项目/5000 行/修改重查，以及全前端相对导入无环检查。
- `npm run build` 通过；Vite 仍报告主包超过 500kB 的体积提示，没有为本任务进行无关拆包。
- `cd backend && DJANGO_SECRET_KEY=qc-test-only ../.venv/bin/python manage.py test ass_format http_api.tests http_api.test_qc http_api.test_clipboard --verbosity 0`：54 项通过，Django 系统检查无问题。仅 SimpleTestCase / 纯格式测试，不创建业务数据。
- `git diff --check` 通过。

## 浏览器

Vite 为 `http://127.0.0.1:5211`，测试各自使用隔离浏览器上下文。

- `npm run test:subtitle-qc` 通过。1440×900 下 QC 422px、字幕表 984px，视频和频谱宽高与关闭时相同；1200×768、1440×600、1024×768、390×844 通过宽度/可见性/页面无横向溢出断言。已人工查看桌面、手机及短窗口截图。
- 问题定位选中原字幕 ID，表格只滚动自身，视频暂停并定位入点；正文修复进入当前内存文档，旧结果立即失效，重查不再出现该问题。QC 开关不重建表格，保留原始时间草稿和查找。
- 手动检查空轴为 Info，导出前为 Warning；导出阶段关闭后重新打开 QC 回到编辑阶段。已验证不支持标签禁用继续、普通 Warning 可实际下载 ASS、无问题直接下载，以及检查服务失败明确显示未完成而不取代原导出器。
- 延迟检查期间修改文档：旧响应不能恢复旧问题或允许继续导出。项目未验证视频时复用已知媒体基准检查；项目未保存文字发送当前内存快照，无字幕保存请求；归档项目继续可查看，编辑禁用。
- 重新加载保护弹窗内的备份下载不重复进行 QC，导出后取消仍保留未保存文字。
- 窄屏 Ctrl/Cmd+F 显示原表格并聚焦原查找框；查找状态保留，面板 Escape、普通正文编辑及撤销均正常。
- `SUBTITLE_SEARCH_URL=http://127.0.0.1:5211 npm run test:subtitle-search` 通过，覆盖搜索、高亮、IME、试听、草稿和只读。表格缓存后再次通过。
- `HISTORY_URL=http://127.0.0.1:5211/workspace/local npm run test:workspace-history` 通过，包含项目保存/撤销/CAS、拆分、原生输入历史及实例保留/替换。该旧脚本的 HISTORY_URL 要求完整页面 URL，首次误传 origin 后已终止并以正确 URL 重跑。
- `LINE_MENU_URL=http://127.0.0.1:5211 npm run test:subtitle-line-menu` 通过，覆盖多选、原生剪贴板、菜单键盘、延迟响应、项目保存和隐藏元数据。确认缓存行事件调用最新回调。
- `CUE_TABLE_URL=http://127.0.0.1:5211 npm run test:cue-table` 通过，覆盖 CPS、选行定位、列宽拖动/键盘/重置及媒体尺寸。

任务设计阶段已发现旧 compact-layout 套件在其他页面顶栏 boundingBox 为 null（原第 122 行）。当时工作区桌面/短窗口/窄屏断言已完成；本任务未修改该无关测试，不将其报告为整套通过。

## 5000 行测量与调整

- Chrome 中纯 QC 五次约 7.5–14.8ms。完整检查仅在打开/重查/普通导出时运行；不随播放头、选择或时间输入草稿重复运行。
- 后端对真实重新解析的 5000 Dialogue 文档检查三次：217.29 / 212.83 / 213.97ms，中位 213.97ms。包含 codec 原始模板预检、逐行校验和完整输出验证。
- 最初直接渲染 5000 问题，打开约 1371ms，主线程长任务 325 / 503 / 164ms。改为表格节点 memo 与问题首批 100 条、按需每次追加 100 条后，最终实测打开约 558ms，长任务 119 / 75ms，统计始终包含全部 5000 问题。已验证追加后为 200 条。
- 打开耗时包含 HTTP 夹具、Python 进程桥接与浏览器渲染；这些是本机合成结果，不是跨设备性能保证。仍有现有大表格宽度重排成本，未引入 Worker、复杂增量 QC 或虚拟表格框架。

最终 QC 截图/JSON 报告：`/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-subtitle-qc-SdSsfZ`。临时目录可能被系统清理，可运行测试重新生成。

## 已知边界

- 检查当前已应用内存文档；未提交时间草稿只提示，沿用保存/导出语义，不自动提交。
- 重叠只检查时间相邻且同样式的显著重叠，可能漏掉不同样式或非相邻叠字；全部为 Warning。重复只比较非空可见文字，不作语义推断。
- 后端每条字幕报告首个致命格式错误；修复后重查才能看到该行后续错误。格式检查失败不会显示完整通过。
- 阈值为集中默认常量，没有规则设置 UI；正文长度采用既有 CPS 的计数字素口径，不按画面实际像素宽度判断排版。
- 已验证 Chrome；Safari / Firefox 和真实字幕组长片工作流未验收。没有发现需要在本任务继续实施的无关架构重构。

## 中断恢复后的复核

按用户要求重新核对执行计划、工作区差异、规则/检查生命周期/导出代码与落盘浏览器报告，确认功能实现和文档均已完成，没有依赖会话记忆的未完成实现步骤。

恢复后再次执行类型检查、全前端 395 项测试、上述后端 54 项测试和 QC 浏览器端到端，均通过。浏览器无 pageerror 或意外请求，5000 行核心约 8.5–17.2ms，5000 问题打开约 584ms，最大观测长任务 124ms；与此前测量一致。新报告和截图在 `/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-subtitle-qc-wVXz9e`。未扩大至 Safari/Firefox 或修改已有 compact-layout 基线失败；构建已在最后一次功能修改后通过，恢复期间仅更新文档。
