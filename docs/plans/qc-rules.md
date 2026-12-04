# QC 规则与术语一致性（2026-12-04）

## 契约与执行计划

1. `shared/qc-rules.json` 保存兼容默认值及数值范围；organizations 拥有公开验证和组织规则，projects 拥有独立快照与 CAS。创建项目在现有组织锁事务内复制。旧组织/项目迁移为独立系统默认值，不回填当前组织规则。字幕 revision 不变。
2. 扩展纯 QC 输入（规则、完整有效术语快照），保留现有格式校验边界。新增规则默认关闭，既有规则默认值不变。格式错误始终生效。
3. glossary 增加明确非推荐写法列表（旧词条默认空）；fork 复制。项目公开完整 QC 快照接口在组织锁内读取有效表及全部词条，避免分页竞态；读取失败明确不完整，禁止将其当作检查成功。
4. 设置页复用独立保存/重载和生命周期隔离；工作区沿用项目观察单调接纳规则，术语在检查前、focus/visibility/30秒观察及当前页面写入后刷新。纯 QC 不发 HTTP。
5. 增加规则/后端/浏览器回归；运行前后端测试、构建、架构检查，在专用 PostgreSQL 隔离库运行真实场景，记录实际结果。

## 明确的检查语义

- 所有新增规范为 warning，仅定位，不改写。ASS 块排除；\\N/\\n 为可见换行，\\h 为显式硬空格，不作为意外空格。保留 UTF-16 原文偏移和命中证据。
- 空格：只检查 U+0020/U+00A0/U+3000 的首尾及连续串，Tab U+0009 单独开关；不可见字符仅 U+200B/U+2060/U+FEFF，不报告 ZWJ/ZWNJ、变体选择符或组合音标。
- 配对仅限单条字幕（跨双语换行），检查 () [] （） 【】 「」 『』 “”；ASCII 双引号成对；不检查单引号/英文撇号、尖括号、花括号。不推断跨行引用。标点混用只检查 CJK 字符紧邻 ASCII ,;:!? 且同条也有对应全角标点；跳过含 URL 的行，不检查英文句子、数字小数点。
- 间隙：时间排序后全局相邻、同样式、合法时间；仅 0 < gap < threshold，紧贴/重叠不报；不跨过不同样式轨道，不推断叠字。
- 术语/遗留词按大小写敏感字面匹配；纯 ASCII 单词限定 ASCII 字母数字下划线边界，中文及其他词为子串。不做翻译判断。术语只匹配显式非推荐写法并提示推荐译名。
- 遗留词每行一项，保存去首尾空白、忽略空行、保序去重。上限100词，每词100码点；不支持正则。

## 实施与验证

实现完成。规则保存、项目创建快照和术语字段均已落库；工作区编辑/ASS与SRT导出预检复用相同纯检查入口。组织/项目规则与术语关联/词条各用自己的CAS，不参与字幕revision。所有新规范warning默认关闭，兼容既有默认行为。

### 迁移与发布

在既有部署环境运行 `.venv/bin/python backend/manage.py migrate`，应用：

- organizations.0005：旧组织系统默认QC规则、qc_rules_version=1。
- projects.0007：旧项目各自独立系统默认规则、qc_rules_version=1；不复制迁移时的组织配置。迁移使用冻结的兼容基线，未来修改运行时默认值不会重写历史迁移。
- glossary.0003：旧词条non_recommended=[]，保留既有表归属、fork关系和词条revision。

新项目从当时组织规则在create_project同一组织锁事务内复制。此后组织与项目双向隔离，无重新同步流程。组织术语表仍保持当前有效表/fork语义。迁移不重写字幕正文或字幕revision。不需要数据文件、个人规则或手工补填旧项目。本次仅迁移一次性测试库，未迁移开发/生产库；未提交、推送或部署。

### 实际验证（2026-12-04）

使用无挂载的专用postgres:16临时容器，随机loopback端口60834；Django为每次运行创建/销毁test_cuerelay_*数据库。没有访问开发数据库。结束时确认没有残留test_cuerelay_*数据库，已停止并移除该容器及临时Vite服务。测试账号及8秒合成视频沿用regression_fixture。

- `npm run test --prefix frontend -- --run src build`：80文件、735项通过；包含纯规则正常/异常/边界/Unicode与格式误报、术语字面匹配、架构依赖无环和QC纯依赖边界。最后一次新增URL/数字引号用例包含在该计数中。
- `npm run typecheck --prefix frontend`、`npm run build --prefix frontend`：通过（build包含i18n校验）。保留既有大chunk提示。
- `CUERELAY_TEST_PGPORT=60834 .venv/bin/python backend/manage.py test projects organizations http_api --settings=application.test_settings --noinput -v 1`：158项，套件成功，1项真实Nginx代理专项因未安装Nginx跳过；不将此项视为通过。覆盖配置严格校验/版本、权限与跨组织/归档/CSRF/账号边界、创建事务与双向隔离、不污染字幕revision、真正双连接CAS竞争、历史迁移、术语兼容/完整分页之外快照/fork。
- Django check通过；同临时库makemigrations --check --dry-run报告No changes detected。
- `browser_tests.regression.WorkspaceRegressionTests.test_qc_rules`、`test_qc_rules_races`：真实Chromium分别通过；最后组合运行2/2通过，资源取消收尾调整后race专项再次通过。验证中文设置/CAS输入保留/组织隔离、术语维护与超过一页完整读取、词条变化和读取失败、工作区草稿保留与编辑/导出规则一致、延迟格式/术语请求不能覆盖新规则或撤权、390px英文设置无横向溢出、个人设置无QC入口。检查了手机端英文设置和桌面QC截图。
- `npm run test:subtitle-qc --prefix frontend`：原有真实Chrome本地/项目QC场景通过，18次inspect，无页面错误或意外请求；5000行纯检查五次约8.6–17.9ms，大UI打开211ms，无long task。数值只代表本机该次运行。
- `.venv/bin/python -m unittest scripts.test_regression_selection -v`：通过，Django入口与Playwright场景一一匹配。
- 后端静态AST导入扫描72个生产文件、126条相对/绝对源码依赖，无环；organizations QC叶子/glossary服务不反向导入projects/http_api。前端全源码无环及QC边界在上述单测中执行。git diff --check通过。

早期尝试的问题均记录在临时日志：首次后端命令误写不存在的http_api.test_glossary（实际测试归projects），随后正确套件通过；历史迁移用例错误使用过时accounts历史模型，被改为迁移前建立账号；浏览器成员夹具的username字段和DELETE空JSON请求按现有API修正后通过。没有为了让测试通过而改变产品权限。

### 保留的边界

没有WS/跨页即时推送，外部变化在既有focus/visibility/30秒观察或重查时接纳。完整术语快照接口返回全部必要字段，在组织锁内构造；非常大的术语表会增加响应大小/锁持有时间，未引入分页拼接或把超时当空表。标点是明确、保守的字面规范，不判断翻译或跨cue引用。仅检查与定位，不自动替换/清理。

仓库默认 `npm test -- --run` 还会错误收集platform-tests中的3个Playwright模块并因缺少专用fixture环境失败；本次未扩展任务修复该既有测试发现配置，使用显式src/build范围运行了全部80个单元测试文件。完整统一浏览器套件及Nginx专项未运行；本次相关真实浏览器场景如上。

标点保守例外：包含 http(s):// 或 www. 的整条 cue 跳过配对和混用检查，避免 URL 路径的合法括号误报；ASCII 裸双引号紧跟数字且当前无开放引号时视为英寸，不开启配对（`6.5" screen`正常，`"2026"`仍正常配对）。
