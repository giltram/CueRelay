# SRT 参考字幕转空轴

## 已批准的实现边界

- 创建仅在 reference_source 有值且 source=null 时允许显式 `use_reference_timing: true`；缺省 false 保持旧行为。样式导入之后用首样式一次初始化，零有效行拒绝事务，不额外生成占位行。
- 已有项目仅在时间调整内生成本地编辑，完整已应用文档是固定覆盖基准，所有样式/隐藏行/空行均保护；无法证明历史占位行来源，一律保留。不修改参考管理权限、原始毫秒、版本和只读面板。
- 纯转换保留参考独立分句，正时长重叠整条跳过，紧贴允许；10ms 最近舍入、5ms向上，原始及量化零时长跳过。新行严格空正文/首样式/独立ID；5000行整批阻止。
- 前后端共同 JSON 样例验证一致性。工作台校验完整候选格式/大小，等待期间核对文档、编辑状态、参考、权限与取消信号；一次历史，选中最早新增行并定位。仅手动保存落库。

## 执行步骤

1. 已完成：纯转换与共同样例、创建 HTTP/服务契约及测试。
2. 已完成：创建复选框/设置指引、时间调整参考页签与工作区原子应用。
3. 已完成：隔离前后端及浏览器回归、双语手册、架构与模块契约同步。

## 验证记录

2026-12-26 实际执行；所有数据库测试使用仓库一次性 PostgreSQL 16.2 编排，不读 .env、不触及开发库。浏览器为锁定的 Chromium + 合成8秒视频/音频；参考/文本样例自行编写。

| 检查 | 实际结果 |
| --- | --- |
| `npm --prefix frontend run test -- --run` | 92文件，861/861通过 |
| `npm --prefix frontend run typecheck`、`npm --prefix frontend run i18n:check`、`npm --prefix frontend run build` | 通过；1246双语资源；构建有既有大chunk提示，无失败 |
| `python -m unittest discover -s scripts -p 'test_*.py'`（仓库 .venv） | 10/10通过；真实Playwright发现核对全部Django入口一一对应、专项清单独立选择 |
| `--suite backend --pg-bin /tmp/cuerelay-regression-tools/postgres/bin --nginx /tmp/cuerelay-regression-tools/nginx/sbin/nginx` | 系统/迁移检查通过，337/337后端通过，0 skip/error/failure |
| `--suite features --entry test_reference_timing_creation --entry test_reference_timing_workspace --entry test_reference_creation --entry test_reference_isolation` | 4/4真实场景通过，无重试/skip；其中新增2例最终再跑2/2通过，确认redo稳定ID与ORM结果 |
| `--suite feature-specialists --feature-specialist reference-timing` | 1/1专项通过（脚本13个检查点，不折算13个真库场景） |
| 前端生产相对import静态图（含类型/动态import，不含test） | 235文件、927依赖边、0循环；新增边只向contracts/timing及纯模型，无参考面板反向依赖 |
| `git diff --check` | 通过 |

隔离命令均为 `.venv/bin/python scripts/run_isolated_regression.py`，浏览器命令同样传入上述 `--pg-bin`。新增2个场景已加入默认FEATURE_ENTRIES；清单当前74个统一场景、24个专项。完整all未在本次执行，不能将旧69场景全量结果视为当前全量结果。

证据目录：最终后端 `/private/tmp/cuerelay-aux-media-failures-backend-chromium-w15lgdl7`；4个真实场景 `/private/tmp/cuerelay-aux-media-failures-features-chromium-pcs6bryj`；新增2例最终复验 `/private/tmp/cuerelay-aux-media-failures-features-chromium-sz7jnsno`；最终专项 `/private/tmp/cuerelay-aux-media-failures-feature-specialists-chromium-74towc52`；构建日志 `/private/tmp/cuerelay-reference-timing-build.log`。含 metadata、Django结果、Playwright日志/trace；均确认测试库销毁、临时PG已停止、无postmaster.pid。最终运行源码哈希保持；并发单测只改变Vitest results.json缓存，Vite依赖缓存未变。中英文650×520截图已实际查看，统计/操作区完整可见。

开发中首轮失败均已解决：新增模板测试夹具漏type字段、浏览器筛选按钮的旧文案定位、并行浏览器编排共用5199端口（后续串行运行）；首轮未传Nginx的skip已由最终含Nginx全后端0skip替代。没有略过失败或自动重试。

## 补充决策与保留边界

- 有效参考可能超过当前视频时长：不裁剪候选；成功完成编辑并关闭弹窗后，沿用现有seek错误反馈，避免已经生成却误报整批失败。专项实际覆盖。
- 本次不引入系统占位标记或猜测性删行；已有0–2秒空行也保留并参与覆盖统计。无新表/迁移、生成API、视频上传或VAD变化。
- 工作区仍为手动保存和原CAS，参考观察仍使用原focus/visibility/约30秒机制，没有实时同步。已保存的参考与生成行之后独立。
- 未执行全部74个统一浏览器场景、24个专项、Firefox/WebKit兼容或真实片源人工翻译验收；不扩大测试结论。未发现本次新增边界/循环问题，无需额外架构重构。
