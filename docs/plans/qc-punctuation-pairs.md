# QC 配对配置

将写死的括号/引号配对改为组织、项目 QC 配置中的 `punctuationPairs`。默认包含 `() [] （） 【】 「」 『』 “” ""`，保持原来的检查范围；规则开关默认值不变。

- 在配对规则右侧用单行输入框编辑，每对之间以英文或中文逗号分隔，复用现有草稿、CAS、保存与恢复默认流程。
- 每项为两个 Unicode 标点/符号码点，至多32对，去空项/边缘空白并去重。每个符号只能属于一对，避免解释歧义；ASS 花括号、反斜杠和用作分隔的逗号不作为配对符号。
- 后端严格校验，数据迁移为既有组织/项目补齐默认值。旧请求省略新字段时保留资源当前配对。
- 纯检查器只检查配置中的符号；保留同字幕范围、ASS 标签投影、网址和英文英寸例外。
- 验证配置检查/默认值、增删配对、错误嵌套、双引号例外、HTTP持久化/旧请求兼容和迁移，并检查中英文与窄屏。

模块依赖方向不变：`{App,project-ui} → qc-rules-ui → {contracts,project-data,i18n}`，`workspace-ui → subtitle-qc → {contracts,subtitle-model}`；配置校验仍归 `organizations/qc_rules`，项目保存复用其公开接口。

## 验证（2026-12-04）

- `npm run test -- --run src/subtitle-qc`：3个文件44项通过，包含配置增删、空列表、嵌套、英寸例外和非BMP符号证据；模块边界检查通过。
- `npm run typecheck`、`npm run i18n:check`、`npm run build`、`git diff --check`通过；构建仍提示主chunk超过500kB。
- 一次性PostgreSQL集群中执行 `projects.test_qc_rules` 和 `browser_tests.regression.WorkspaceRegressionTests.test_qc_rules`，共13项通过；`makemigrations --check --dry-run`无模型漂移。验证默认值、无效配置保留输入、恢复默认、中文逗号、保存/重载、组织项目隔离、真实QC使用新配对、旧请求不清空配置、两级数据迁移以及390px英文无横向溢出。
- 浏览器中文桌面/英文窄屏截图已目视核对。证据：`/private/tmp/cuerelay-aux-media-failures-backend-chromium-lczlm279/`，临时入口 `/private/tmp/cuerelay-punctuation-regression.py` 复用仓库隔离编排，仅缩小测试目标。使用全新集群，未读取 `.env` 或访问开发/生产库；测试库销毁后只余维护/模板库，集群已停止。
