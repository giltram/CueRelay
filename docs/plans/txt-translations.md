# TXT 译文填入

> 2026-12-03：该批量导入功能已按用户要求移除；以下为历史实施与验证记录。TXT 文件读取由填轴模式继续使用。

2026-11-29，用户确认：仅填入选中的已有空字幕行，跳过 TXT 空白行。不创建待打轴行，不自动扩展单选范围，不覆盖已有文字。

实现边界：

- 文件仅 UTF-8（可含 BOM）、`.txt`、最多 1MiB；CRLF / CR / LF 分行，跳过空白行，非空行正文原样保留。
- 预览显示完整非空译文及原 TXT 行号、有效行数、跳过空行数、选中行数；按字幕表稳定时间顺序对应选中行。
- 有效译文须为 1–5000 行，与选择精确等长；任一目标非空则拒绝整批。无部分写入、静默截断或扩展。
- 完整候选快照经既有 ASS 导出接口验证，正文沿用编辑器 ASS 支持范围，不自动转义或清洗。失败保留译文预览及现有文档/历史/草稿。
- 成功仅改变目标正文，一次内存历史操作；保留时间草稿、多选、样式、元数据、事件顺序及保存基准。项目仍需手动保存。
- 等待读取/验证时冻结编辑，取消、隐藏、账号暂停、权限或工作区变化使旧结果失效；沿用项目视频校验与编辑权限。

依赖：`workspace-ui/use-txt-import → {project-data/subtitle-api, project-data/ass-api, subtitle-model/txt-translations, contracts, diagnostics}`。解析及纯映射不依赖 UI、HTTP 或诊断。没有新后端接口或持久字段。

## 验证（2026-11-29 至 11-30）

- `npm test --prefix frontend -- --run src`：71 个文件、631 个测试通过，包含 TXT 文件解码、纯解析/精确映射/元数据保持、5000 行上限及现有历史测试。
- `npm run build --prefix frontend`：国际化目录、TypeScript 与生产构建通过；仍有原有大 bundle 提示。`git diff --check` 通过。静态遍历三个新增模块的相对 TS 导入，未发现涉及新增模块的循环；依赖方向与文首一致。
- `TXT_TRANSLATIONS_URL=http://127.0.0.1:5297 npm run test:txt-translations --prefix frontend`：真实 Chromium、Python ASS codec、合成视频、真实 IndexedDB，隔离 HTTP 无业务数据库写入。覆盖按表顺序精确映射、未选行/元数据/原始时间/多选保持、一次撤销重做与重做分支、草稿、空白/行数/已有文字/编码/1MiB/5000行/ASS拒绝、取消和撤权后迟到结果、视频门禁及手动项目保存。最终截图目录 `/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-txt-translations-ZOoNLB`；此前两轮也通过。
- 弹窗在 zh-CN / en / en-XA、1440px / 800px 下通过边界与按钮可达检查；已人工查看中文宽屏和英文/伪本地化窄屏截图。OS 原生选文件权限、真实多人数据库保存和其它浏览器不属于本次专项覆盖。

附带检查未全通过，未扩展本次功能范围修复：

- 默认 `npm test --prefix frontend -- --run` 发现 3 个 `platform-tests/*.spec.mjs` 被 Vitest 收集，缺少 `CUERELAY_REGRESSION_FIXTURES` 而失败；其余 73 个文件的 640 个测试通过（新增 5000 行边界用例前的统计）。单测目录明确限定 `src` 后全部通过。
- 原 `workspace-history.mjs` 在 `workspace-history-projects.mjs:82` 等待带未保存/未应用时间草稿的工作区隐藏，实际出现现有离页保护弹窗；`subtitle-line-menu.mjs:253` 在相同导航/返回旧流程等待 4 行超时。二者在本次实现和 `git show HEAD:frontend/src/workspace-ui/EditorWorkbench.tsx` 对照下均在相同位置失败。对照使用临时 Vite loader 替换工作台入口，未更改仓库文件，保留无关新增 locale/CSS；与 TXT 无交互的编辑/历史部分均运行到该导航断言。未将这两个专项记为通过。

架构复核：新增纯规则只向下依赖 contracts / cue-order，文件读取仍归 project-data，历史/草稿/权限仍由既有工作台拥有。无新增公开 API、数据模型或模块边界问题。上述测试入口与导航断言维护是独立后续事项。
