# 设置导入导出

## 已确认行为

- 个人、组织和项目设置各有导入/导出入口。JSON文件只包含已保存设置，不包含密码、身份、字幕、视频、参考字幕、成员名单或名称说明。
- 导入先预览、按分组选择、一次确认。未选分组保持；样式/模板同名更新、新项添加、未提供项保留。
- 个人分组：语言、显示、快捷键与鼠标。组织分组：QC、角色映射、模板、术语、成员业务权限。项目分组：QC、角色映射、样式、脚本、术语。成员业务权限默认不勾选。
- 用户确认术语按原词覆盖译名，同时覆盖备注/非推荐写法，保留匹配ID及未提到词条。待导入原词存在多译名时禁用该分组并指出最多十个歧义原词，不任选记录；其他分组仍可导入。
- 版本1文件限制2MiB，只导入相同类型设置页。可在不同账号/组织/项目间复用，不转移数据库身份或来源关系，不支持组织/项目文件相互转换。

## 实施边界

`http_api/settings_transfer_views → application/settings_transfer → {accounts, organizations, projects, glossary, ass_format}`。高层编排通过公开服务操作，不访问模板/词条私有ORM。纯样式合并归ass_format，项目持久化归projects。

导出、预览、应用在User → Organization → Project锁内读取一致快照。15分钟签名凭证绑定账号/目标/文件及各分组基准；确认重验所选分组、权限和归档状态，在单一事务应用，任何错误全部回滚。未选分组竞争不阻止应用。QC/映射/术语修改不touch字幕revision。

项目术语导入默认表或旧共享表时先创建独立项目副本，不写组织默认/其他项目，检查既有fork/edit权限。样式合并保留ID/源锚点/字幕引用，新增样式生成新ID。

前端`settings-transfer-ui → {contracts, project-data, page-ui, i18n}`由SettingsPage和ProjectSettingsPage组合。成功只重载所选面板，保留其他表单草稿和工作区。普通偏好PATCH锁User与导入串行，个人保存/语言待保存期间禁用导入；导入语言通过acceptImported清除旧失败/临时选择。没有新增模型/迁移、全局状态或反向依赖；各模块README及docs/architecture.md已同步。

未知网络写入结果不自动重试，应重读已保存设置核对；不把网络错误等同于事务未提交。

## 实际验证（2026-12-05）

- 临时PostgreSQL：`application.settings_transfer.tests accounts.test_shortcuts http_api.test_identity projects.test_styles projects.test_qc_rules projects.test_glossary` 93项通过，证据`/private/tmp/cuerelay-settings-transfer-k_x0w_8r/tests.log`。随后新增真实项目复制/关联/QC整事务回滚用例，完整导入导出定向21项全部通过，证据`/private/tmp/cuerelay-settings-transfer-ez1jovpl/tests.log`。包括三scope完整文件往返、术语覆盖/无变化、身份与引用保留、权限/归档/CSRF/账号、凭证绑定/过期、失败回滚、共享表隔离与独立连接并发。均不读取.env、不用开发数据库。
- Vitest定向59项通过；typecheck、i18n检查和生产build通过。build有既有大chunk提示。
- `SETTINGS_TRANSFER_URL=http://127.0.0.1:5197 node browser-tests/settings-transfer.mjs`：三个设置页的下载/上传、类型校验、分组选择、冲突保留、未选表单保留、权限默认不勾选、语言失败选择恢复、术语覆盖提示/请求、歧义分组禁用、项目副本提示、归档只导出及390/1440布局通过，无页面错误/额外请求。截图`/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-settings-transfer-ui-5KHkML`。浏览器用隔离HTTP夹具；实际合并与原子性由PostgreSQL验证。
- 静态相对import/Python AST扫描没有涉及修改模块的循环；glossary/accounts/organizations无新上行依赖。`git diff --check`通过。
