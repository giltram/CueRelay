# glossary

## 设置文件（2026-12-05）

`settings_transfer`公开`snapshot/portable_entry/validate_entries/entry_key/conflicting_originals/merge_entries`，由上层设置编排调用。按精确trim后原词匹配，覆盖译名/备注/非推荐写法，保留匹配ID及未提供词条；变化才递增词条revision。文件或目标对同一待导入原词存在多译名时报告歧义，不任选记录、不删除旧词条。组织锁内完整校验后分批bulk写入，失败回滚；没有新模型。`services.copy_table`复用原fork完整复制实现，供projects隔离旧共享表，仍检查fork权限，不拥有项目关联。完整契约和验证见[设置文件模块](../application/settings_transfer/README.md)。

## 组织member权限（2026-11-22）

组织写入/默认身份具象化检查edit_organization_glossary，fork检查fork_project_glossary，项目词条检查edit_project_glossary。沿用组织锁内重新鉴权；项目编排另按use_organization_glossary检查切回，原归档/默认表只读与独立版本不变。见 [成员权限](../../docs/member-permissions.md)。


拥有组织默认/项目术语表数据及 Entry；不拥有项目关联、不依赖 projects/HTTP/ASS。组织默认以 `is_organization_default` 条件唯一约束标识，一组织至多一张，身份不可更换。迁移0002将既有表保留为非默认，不合并旧数据。

公开边界 services.py：organization_table（查询或原子具象默认）、table_summary、list_entries、read_entry、save_organization_entry、fork_organization_table、save_entry。组织表首次成功添加原子建表/写词条，读取不创建空表。fork从当前组织默认完整快照复制三字段，分批500条、新UUID/revision1/操作者时间，无来源、新旧区分或后续同步；空源可fork空项目表。项目归属、只读/归档和引用数由 projects 公开编排服务负责；外部不得访问本模块私有ORM。

写入 User → Organization → Glossary → Entry；上层持有相同 User/Organization 及 Project 锁后可调用。组织写入与fork在组织锁下串行，所以复制一致；失败事务全部回滚。无signals/全局共享业务状态。组织默认只能经组织设置HTTP维护；项目上下文禁止写默认表，必须先fork。

`shared/glossary-limits.json` 双端唯一限制：原词/译名各200 Unicode码点，备注2000，表名100，搜索200。trim后必填非空，拒绝NUL/非法Unicode。普通文本存储/展示，同表原词+译名完全相同唯一（编辑排除自身），同原词允许不同译名。查询三字段ORM icontains字面包含、忽略拉丁大小写，每页25。词条独立revision/CAS，不依赖字幕保存版本。

完整权限、项目关联和HTTP见 [术语契约](../../docs/glossary.md)。测试：projects.test_glossary / test_glossary_migration（真实PostgreSQL、独立连接并发、失败回滚、旧数据保留）。

## 中英文展示边界（2026-11-15）

错误采用无语言状态的 message_contracts metadata，保留原异常/冲突 code 与中文 message。术语正文和表名不因界面翻译改写；组织默认标题只在前端按 uses_organization_default 作为固定界面标题显示。完整维护/语言验收流程见 [国际化文档](../../docs/internationalization.md)。

## 明确非推荐写法（2026-12-04）

Entry.non_recommended 为字面字符串列表，归glossary拥有；公开entry_data/save_entry/save_organization_entry包含该字段。最多100项、每项200码点，去首尾空白/空项/重复，禁止与推荐translation相同；仍沿用词条revision CAS。旧写请求省略字段时保留已有值，旧词条迁移为空列表；显式空列表清空，HTTP null拒绝。组织fork完整复制此字段。qc_entries是项目编排调用的公开全量投影，调用方持有组织锁保证一致性；不反向依赖projects或QC。

非推荐写法每项不得包含控制字符（含换行/Tab）；多行输入只用于分隔列表项。
