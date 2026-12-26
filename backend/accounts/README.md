# accounts

设置文件（2026-12-05）：`validate_settings`公开复用现有偏好校验，不执行写入；`save_settings`在事务中锁活动User后部分更新，与高层设置导入串行。导出只含语言/显示/快捷键鼠标，不含密码、身份、defaults或handbook_seen；成功导入只回传已写字段供App按字段接纳。见[设置文件契约](../application/settings_transfer/README.md)。

账号首次使用确认由 `User.handbook_seen` 持有，默认 false，不与可缺省的 PersonalSettings 行耦合。settings_for 只读附带此状态，save_settings 不接受此字段；acknowledge_handbook(user) 幂等地只更新本人为 true，不创建个人设置行、不改密码/会话、无重置接口。HTTP `POST /api/me/handbook` 只接受 `{}`，复用登录、CSRF 和账号一致性保护。0006 迁移将 last_login 非空的旧用户标记 true，其余旧邀请账号及之后新建账号保留 false。safe_user 的 id/username/is_dev 契约保持不变。回归：test_migrations.HandbookMigrationTests 与 http_api.test_identity 的确认/账号隔离/CSRF/部分设置写入测试。

拥有 User 身份、本人密码、PersonalSettings。User 与 services 中 safe_user、settings_for、save_settings、change_password 是公开契约；shortcuts 读取根 shared JSON 并验证覆盖。delete-row 与其他动作共用覆盖/禁用/恢复及最终有效绑定冲突校验；仅此动作额外支持 Ctrl/Meta+Delete/Backspace，旧账号无覆盖时继续使用这四个默认组合，无需迁移。无组织、HTTP、媒体或格式依赖。账号统一以 username 登录和显示；safe_user 仅返回 id、username、is_dev，不再提供独立显示名。HTTP 改密边界先校验新密码与确认值一致，再调用 change_password 验证旧密码及密码策略。

不隐式创建设置记录，不保存明文密码。账号角色只使用 Django is_superuser；组织角色不在本模块。账号停用的跨组织协调入口由 application.identity_admin 拥有；不在此反向导入 organizations。

backends.AccountBackend 是统一的 Django 密码登录入口，继承 ModelBackend；同步和异步认证共用 PostgreSQL LoginAttempt 行锁，检查/密码校验/滑动窗口计数同事务。账号键为规范化用户名摘要，未知账号也计数；5 次/15 分钟触发固定 5 分钟冷却，锁定请求不续期。失败必须在提交后抛 PermissionDenied 终止兼容 backend 回退。此模块不生成 HTTP 响应，只在 request 上标记 login_retry_after。参数在 application.settings，详细入口/状态与部署契约见 [安全文档](../../docs/account-security.md)。

password_validation.MaximumLengthValidator 与 Django 验证器共同拥有 15–1024 字符密码策略；change_password 在哈希前再次检查长度，并验证旧密码。登录不应用新密码长度下限。LoginAttempt 不注册 Admin，不保存密码；management/commands/clear_login_attempts.py 供每日清理至少 24 小时未更新的状态。

测试：tests.py 覆盖密码/API/Admin/滑动窗口/冷却/独立连接并发和异步认证；../http_api/test_identity.py 覆盖 CSRF、会话及设置。首次迁移在 migrations/0001_initial.py；新增登录状态为 0002_loginattempt.py；0003_remove_user_display_name.py 删除旧显示名列及其数据，保留账号主键、密码和关联。必须在首次 migrate 前配置 AUTH_USER_MODEL。

test_migrations.py 验证 0002 旧账号升级后密码、会话、设置、成员与项目关联保留；旧显示名不会恢复或迁移成第二个名称字段。

PersonalSettings.audio_display_mode 是账号级显示偏好，默认 spectrum，仅接受 waveform/spectrum，choices 与数据库检查约束共同限定；迁移 0004 给旧记录补默认值，不改快捷键及 updated_at。settings_for 没有记录时返回默认值且不隐式创建。save_settings(user, changes) 接受公开设置字段的非空子集，先验证整份输入，再由 update_or_create 仅更新所提交字段；音频显示与快捷键不会互相覆盖。HTTP 继续检查身份、CSRF 和账号一致性，GET 返回完整设置，旧的 shortcut_overrides PATCH 保持兼容。回归包括 http_api/test_identity.py 的部分更新/失败原子性/账号隔离和 test_migrations.py 的旧设置保留。

undo/redo 默认与标签均由 shared/timing-shortcuts.json 声明，允许既有编辑动作的修饰组合格式。effective_bindings 在未显式覆盖 undo/redo 时过滤已被个人显式覆盖占用的新增默认键；保留旧配置，不自动改写已存覆盖。显式冲突继续拒绝，前端使用同样规则；无模型/迁移变更。测试：accounts.test_shortcuts。

toggle-text-focus 默认 Tab；shared JSON 的 allowed_bindings 限定为 Tab / Ctrl+Space，覆盖必须恰含一个选项，不接受禁用、多别名、裸字符或其他组合。沿用 shortcut_overrides 存储、默认覆盖归一化和跨动作有效绑定冲突检查；旧账号无覆盖继续 Tab，音频等部分更新保留选择。无模型或迁移变更。accounts.test_shortcuts 验证双端规则，http_api.test_identity 验证 API 持久化、失败原子性、账号隔离及恢复默认。

## 中英文展示边界（2026-11-15）

PersonalSettings.language_preference 由迁移 0007 添加，默认 system；语言清单从 shared/languages.json 派生，不复制到业务分支。GET 保持无行不创建，PATCH 验证整份变更后仅更新提交字段，拒绝不支持值和 en-XA。账号一致性/CSRF/部分更新保持原边界。回归：test_language.py、http_api/test_i18n.py。完整维护/语言验收流程见 [国际化文档](../../docs/internationalization.md)。

关键帧显示（2026-12-04）：PersonalSettings.show_keyframes 为 BooleanField(default=True)，迁移 0008 给已有设置行补 true、保留 updated_at 与其他字段，不为无设置账号创建行。settings_for 无行时返回 true；save_settings 仅接受严格 bool，全部验证通过后按提交字段部分更新。GET/PATCH /api/me/settings 沿用 HTTP 白名单、Session/CSRF/账号一致性保护。测试：accounts.test_migrations.KeyframeDisplayMigrationTests、http_api.test_identity 的 keyframe_display_preference。

视频进度条独立偏好（2026-12-04）：0009 新增 show_video_keyframes=true，原 show_keyframes 仅拥有音频显示与吸附。迁移不复制原开关：已有音频关闭的账号仍默认开启视频标记，并保留音频值、updated_at 与其他偏好。两字段都接受严格 bool 的独立部分 PATCH，任一非法值阻止整份更新；无行 GET 仍不创建记录。验证见 VideoKeyframeDisplayMigrationTests 和 HTTP video_keyframe_preference 测试。

自动打空轴实验入口（2026-12-19）：0010 新增 PersonalSettings.show_auto_timing=false，已有设置行默认关闭，保留其它字段和 updated_at；无设置行时只读返回 false。本人 GET/PATCH 沿用身份、CSRF、账号一致性和严格布尔/部分更新边界。它不进入 settings_transfer 的 v1 分组，不能由导入显示配置意外启用。回归：AutoTimingOptInMigrationTests、HTTP auto_timing_opt_in_is_strict_partial_and_personal。

slow_audition_rate 为账号级 FloatField，默认 0.75；shared/audio-audition-rates.json 声明六个允许值，服务层拒绝布尔/字符串/其他数值，数据库检查约束兜底。0011 给旧账号补默认且保留 updated_at/键位；无记录读取不隐式创建。HTTP 字段白名单同步，PATCH 只更新提交字段。新 slow-selection 默认 Shift+KeyS 沿用「旧显式绑定优先」规则，前后端一致。test_slow_audition.py 覆盖设置/HTTP/隔离/迁移；文件往返归 application/settings_transfer/tests.py 集成验证，生产依赖方向不变。
