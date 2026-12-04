# QC 按行加权长度（2026-12-04）

## 契约与计划

- 沿用组织/项目 QC 的 thresholds、独立 CAS 和创建时快照；新增 fullWidthCharacterWeight / halfWidthCharacterWeight，默认 1 / 0.5，允许 0.01–100、步长 0.01。maximumCharacters 系统默认改为 16（2026-12-04校准），超过16才提示。已有组织/项目快照不自动覆盖；新组织及恢复系统默认采用16，新项目继续复制所属组织的当前配置。
- text-long 按显式换行（ASS `\N` / `\n`、CRLF / CR / LF）分别累计字素权重，包含标点与空格，ASS 块不计，`\h` 计半角空格；每条字幕保持一个稳定问题 ID，消息列出所有超限行的近似长度。
- Unicode 17.0 East_Asian_Width W/F 使用全角权重；emoji 表情字素（默认 emoji、VS16 表情、旗帜、键帽）按一个全角；其他字素（含 A 类、其他文字、私用/未知字符）使用半角权重。组合标记/格式控制不单独加权，无可见基字符的字素计零；Tab 近似计一个半角空格。不测量字体像素，也不推断阅读难度。CPS 保持既有独立统计。
- 新数据迁移只补齐缺失权重，保留已有阈值、配对、开关、配置版本及字幕 revision。旧 PUT 省略任一权重时，在现有资源锁内保留当前值；其他必填字段仍严格验证。
- 设置只在原长度规则旁增加两个数字输入与简短说明。覆盖纯统计、QC、HTTP/兼容保存/迁移与现有真实浏览器场景，运行类型、国际化和依赖边界检查。

## 实现与迁移

已完成。长度权重由原共享阈值声明派生前端类型，服务端仍由 organizations 拥有验证，projects 只复用公开接口。`retain_optional_fields` 统一在原资源锁内保留旧请求省略的配对和任一权重；未知字段、原有阈值缺失、非有限数值/布尔值/越界和不合步长均拒绝。创建时深复制组织配置，之后各项目独立。

- organizations.0007 / projects.0009：冻结默认1/0.5，只补缺失键；已存在的权重不覆盖。仅保存 qc_rules 一列，不推进配置版本、字幕revision或更新时间。
- 使用时按原部署步骤运行 `.venv/bin/python backend/manage.py migrate`。本任务只在一次性测试库应用迁移，未迁移开发/生产库、未提交或部署。
- Unicode17.0 W/F 范围表在 `subtitle-model/east-asian-width.ts`，由 `frontend/scripts/generate-east-asian-width.mjs` 从固定[官方数据](https://www.unicode.org/Public/17.0.0/ucd/EastAsianWidth.txt)合并相邻区间生成。完整许可位于 `licenses/texts/unicode.txt`，沿用现有构建声明收集器发布，无新增运行时依赖。

## 实际验证（2026-12-04）

在 main 工作区增量实现，未回退已有QC/配对/术语改动。新建无挂载的 postgres:16 容器，仅监听127.0.0.1:55134，Django每次创建/销毁独立测试数据库；未使用开发库或 `.env`。

- `npm run test --prefix frontend -- --run src build`：最终81文件、745项全部通过；含加权统计、emoji/扩展汉字/组合字素/半角假名/其他文字、控制字符、ASS、所有显式换行、两位小数边界、编辑/导出一致、旧内存规则回退、CPS不变和前端依赖无环/QC纯依赖边界。
- `npm run typecheck --prefix frontend`、`npm run build --prefix frontend`：通过，构建包含中英目录与类型校验；仍有既有大chunk提示。构建输出确认包含 Unicode License V3。
- `CUERELAY_TEST_PGPORT=55134 .venv/bin/python backend/manage.py test projects.test_qc_rules --settings=application.test_settings --noinput -v 1`：14项通过。随后运行 `projects organizations http_api`：162项，161通过、1项因未配置Nginx跳过。覆盖权重验证、原必填字段、旧/部分请求保留、恢复默认、创建快照、独立版本/CAS、真实迁移保留既有配置/字幕、权限和归档边界。
- `browser_tests.regression.WorkspaceRegressionTests.test_qc_rules` 和 `test_qc_rules_races` 两个真实Chromium场景均已通过。调整默认上限前的设置专项含默认80/1/0.5、恢复默认、1.25/0.75保存与重载、组织修改不影响项目、正文第3行5.25而前两行不超限、导出同结果、390px英文无横向溢出；人工查看桌面设置、手机英文设置和QC截图。
- Django check通过，临时测试库 `makemigrations --check --dry-run` 为No changes detected；后端AST扫描71生产文件、184导入边，无环，组织QC无projects/http_api反向依赖。浏览器脚本语法及 `git diff --check` 通过。

首轮新单测把等于上限的行误列为超限，已调整测试输入并复验；首轮浏览器断言误匹配字幕条目的「第1行」位置标签，改用「正文第N行」明确消息后复验通过。未改变严格大于上限才提示的产品行为。最终结果如上，未运行完整浏览器套件。

结束时确认没有test_cuerelay_*数据库残留，临时容器已停止并自动删除。无需继续扩大本任务的架构改动。

## 边界与依据

按逻辑正文的显式换行统计，不模拟播放器自动折行；ASS `\n` 在本统计中同样分行，不随WrapStyle推断实际显示行。Unicode字素分段和emoji属性依赖运行环境的Unicode支持，W/F表固定版本。其他类别按半角是明确的近似策略，不按整句语言调整阈值。默认权重不代表中文阅读难度比例；[Unicode UAX #11](https://www.unicode.org/reports/tr11/)也区分字符属性与字体/排版的实际宽度。

执行日志位于 `/private/tmp/cuerelay-qc-weights-{frontend-final,backend,browser,browser-final,build}.log`，截图在被Git忽略的 `frontend/test-results/qc-rules-settings-isolate-organization-snapshots-and-invalidate-editing-and-export-reports-with-complete-glossary/`。

## 默认上限校准为16（2026-12-04）

用户确认将系统每行近似长度上限从80改为16，权重仍为1/0.5；默认约对应16个汉字或32个英文字符。共享JSON同时驱动前后端默认值与恢复默认。已有组织/项目保存的快照及冻结历史迁移保持原值，新项目仍复制所属组织当前配置，不增加数据迁移。

本次验证：`npm run typecheck --prefix frontend`、中英文资源检查、`npm run test --prefix frontend -- --run src build`（81文件747项，含编辑/导出阶段16/17全角、32/33半角及逐行边界）、浏览器脚本语法检查和`git diff --check`均通过。一次性无挂载PostgreSQL容器内运行`projects.test_qc_rules`及`browser_tests.regression.WorkspaceRegressionTests.test_qc_rules`，共15项通过（14后端+1真实Chromium场景）；确认新建/恢复默认16、保存/重载、独立快照及历史迁移保留80。首次后端运行发现历史迁移测试错误比较最新默认值，已改为断言冻结上限80并复验通过。容器及测试数据库已清理；证据见`/private/tmp/cuerelay-qc-default16-f1lpfbzg/verification.log`。未运行完整浏览器套件。
