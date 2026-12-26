# organizations

设置文件（2026-12-05）：`style_templates.validate_template_values`公开纯值校验，供高层预览复用；名称唯一性和写权限仍由既有create/update服务在组织锁内检查。导入按名称新增或更新模板，保留目标身份与未提到模板，不接受文件的外部身份。组织QC、映射和成员业务权限仍经各自公开CAS服务；成员/角色不进入文件。见[设置文件契约](../application/settings_transfer/README.md)。

## 组织member业务权限

`permissions.py`读取shared/member-permissions.json的14个固定key/默认，`services`公开effective_permissions/require_permission/read_permissions/save_permissions。Organization存JSON覆盖与独立permissions_revision；配置读写仅dev/本组织organizer，普通成员只获自身有效权限。写入按User → Organization锁内重查身份并CAS全量替换。can_manage仍保留身份管理含义，添加/移除/角色管理完全不受配置影响。模板三个写入口分别检查create/edit/delete_style_template，不能用整体manage放行。契约和测试见 [成员权限](../../docs/member-permissions.md)。


拥有 Organization、OrganizationMembership 和固定 organizer/member 角色。依赖 accounts 的 User 身份模型、ass_format 的公开纯样式校验及 Django；不依赖 application、HTTP、媒体或格式模块。

公开写入口位于 services.py：create_organization、rename_organization、add_member、change_member；查询鉴权使用 require_access。账号生命周期协调使用公开 lock_user_organizations / ensure_organizer，调用方必须先持有目标 User 锁且处于事务中。

锁顺序：目标 User → Organization（多组织按主键排序）；不在持有组织锁后获取用户锁。成员修改和账号停用均在组织锁下维护至少一名活动 organizer。创建组织和初始活动 organizer 原子提交。默认添加为 member；membership id 必须属于指定组织。

organizer 不能移除或降级其他 organizer（包括先降级再移除）；change_member 在持有组织锁后重新读取操作者身份及目标角色。dev 可管理 organizer，本人可降级或退出，但仍受最后活动 organizer 约束。

所有支持的 API/Admin 写入必须经过这些入口。Admin 成员表只读，不允许删除组织。不要通过直接 ORM update/delete 或 SQL 实施业务变更。唯一关系和角色范围另有数据库约束。

PostgreSQL 竞争测试：tests.py（多线程独立连接，同时降级/移除/退出/停用）。HTTP 越权、Admin 和约束测试：../http_api/test_identity.py。

## 组织样式模板

`style_templates.py` 是公开模板边界：list_templates / template_snapshot 返回独立 JSON 快照，create_template / update_template / delete_template 执行写入。OrganizationStyleTemplate 存名称、完整 ASS 属性、参考脚本设置、可编辑来源说明、自身 revision 与创建/更新者时间；同组织名称唯一，最多 1000 个。项目仅保留来源 UUID/revision，没有删除级联或动态继承。

写锁顺序 User → Organization → Template；在组织锁下重查对应业务权限、模板归属、唯一名称与预期 revision。所有活动成员可读；member写入受三个独立模板权限控制，默认均禁止。template_snapshot 供持有组织锁的 projects 创建/导入事务调用；同组织锁覆盖模板编辑/删除，版本不匹配抛 TemplateConflict。无 Admin 写入口和历史事件平行机制。来源说明仅为文字，不读取路径/URL或上传字体。

## 组织默认术语表

默认术语表身份和词条由独立 glossary 模块拥有，organizations 不反向导入 glossary/projects，也不在 Organization 上增加反向外键。组织设置通过 App 的独立资源插槽展示维护界面；项目空FK解析组织默认，成员显式fork后得到不再同步的项目副本。组织行锁串行化术语写入/fork和成员撤权；权限/迁移见 [术语契约](../../docs/glossary.md)。

## 中英文展示边界（2026-11-15）

校验失败通过 message_contracts.localized 附带具体 reason/params，原中文字符串/异常类型/权限与事务边界继续兼容。HTTP 展示语言不进入组织或样式模板服务。完整维护/语言验收流程见 [国际化文档](../../docs/internationalization.md)。

`edit_project` 的配置展示包含项目名称、说明与参考字幕；参考创建跟随 create_project，后续管理跟随 edit_project。没有新增固定能力、默认值或身份管理授权。

## TXT 角色映射

`speaker_rules.py` 公开 validate_rules/rules_data/read_rules/replace_rules/check_version 与 SpeakerRulesConflict。Organization 保存别名组→精确样式名及独立 speaker_rules_version；所有成员/dev 可读，仅 organizer/dev 可写，User → Organization 锁内重查权限和 CAS。规则至多100组、每组100个唯一别名，每个别名/样式名至多100字符。别名支持 Unicode 字母/标记/数字、下划线和连字符，归一为小写；冒号、空格、正则表达式不可作为别名。projects 通过公开校验契约使用规则，不产生 organizations → projects 反向依赖。创建项目只复制当时规则，此后互不传播。接口 `/api/organizations/{org}/speaker-rules` GET/PUT；测试见 projects/test_speaker_rules.py。

## QC 默认规则

qc_defaults 是模型默认值的叶子，读取 shared/qc-rules.json；qc_rules 公开 validate_rules/default_rules/rules_data/check_version/read_rules/replace_rules/QcRulesConflict。全部成员/dev可读，organizer/dev可写，User → Organization 锁内重查权限与独立 qc_rules_version CAS；无变化不递增。GET/PUT /api/organizations/{org}/qc-rules，PUT严格接受{version,rules}；数值范围/步长、完整开关、关键词及跨字段时长关系由服务端校验。组织修改不影响既有项目。无个人配置或同步入口。

`punctuationPairs` 保存至多32对 Unicode 标点/符号，每对两个码点，不同配对不共用符号，排除ASS花括号/反斜杠和逗号分隔符；允许空列表。0006为旧配置补齐默认值而不改变版本。旧PUT省略此字段时，由公开 `retain_optional_fields` 在资源锁内保留当前值，项目模块复用同一契约。

thresholds 的 `fullWidthCharacterWeight/halfWidthCharacterWeight` 默认1/0.5，正数0.01–100、步长0.01；不参与CPS。0007只补齐旧组织缺失权重，保留现有数值/配置版本。旧PUT可省略任一新权重，`retain_optional_fields` 在锁内分别保留当前值；其余原有阈值仍必填。详见 [长度配置](../../docs/plans/qc-weighted-length.md)。


`enabled.redundant-break` 默认 false。0008 只给缺失字段补 false；已有所有开关、阈值、版本不变。旧 PUT 允许仅省略该新增开关，在锁内由 retain_optional_fields 保留当前值；其他开关仍严格必填。rules_data 在读取旧数据时仅补缺失 false，不写数据库。projects 通过公开服务复用，0010拥有项目迁移。
