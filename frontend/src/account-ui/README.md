# 账号界面

设置文件（2026-12-05）：SettingsPage组合共享settings-transfer-ui。个人导入只回传和接纳所选字段，PersonalPanel按imported字段刷新相应草稿，不清空密码/未选分组；个人保存或语言保存进行时禁用导入。组织成功只通过App的分组版本key重载所选资源，未选面板保持；成员权限默认不选。语言导入调用LanguageControl.acceptImported清除旧失败/临时选择。文件契约及验证见[共享界面](../settings-transfer-ui/README.md)。

导入事件只消费一次（2026-12-06）：PersonalPanel 应用所选字段后调用稳定的 `onImportedConsumed`，SettingsPage 清除 `imported`。该事件不充当长期保存快照；个人/组织分区切换后新表单只以最新 `settings` 初始化，不能重放旧导入覆盖之后已保存的显示、快捷键或鼠标偏好。回归与证据见[修复记录](../../../docs/plans/settings-import-state-fixes.md)。

## 设置页间距

个人、组织和项目设置共用 `styles.css` 的布局规则：`.settings-content` / `.settings-sections` 用 24px gap 分隔主要设置分组，`.account-form` 用 12px gap 排列组内标题、说明、字段和操作。标题放在所属分组内；模块不另加外部 margin、padding 或分隔线撑大组间距。权限 fieldset 保留禁用语义，嵌套布局不额外叠加边距。

组织成员表使用 `.member-table` 独立分配列宽：账号列承接剩余空间并允许长用户名换行，角色下拉框保持 9rem，角色与操作列按内容保留空间、不拆行；不沿用通用表格的首尾列宽。

## 组织member权限（2026-11-22）

SettingsPage仅对can_manage组合MemberPermissionsPanel，按账号/组织挂载；14项分组复选框、明确保存、全量CAS、冲突保留选择，明确重新加载才替换草稿。MembersPanel名称表单使用rename_organization，添加/移除/角色控制仍用can_manage。Organization.effective_permissions只表示当前操作者能力；共享contracts/permissions读取固定默认，不能提升身份权限。资源/API见 [权限契约](../../../docs/member-permissions.md)。


首次使用提示：App 仅在设置已加载且服务端明确返回 `handbook_seen: false` 时组合 HandbookPrompt；未登录、会话/切换保护弹窗中或正在阅读手册时不弹。提示只包含打开手册（默认新标签页）和稍后阅读，Escape 等同稍后阅读。App 立即关闭并按账号保存本页已关闭状态，异步 POST `/me/handbook`，只有相同账号代次的成功响应才更新设置；失败仅报告到页头，本页不重复打扰、下次进入可再提示。提示期间暂停工作区快捷键，不重建编辑器。PersonalSettings 页在密码表单前保留「使用手册」入口，带组织上下文；手册本身由独立 handbook-ui 拥有。createDefaultSettings 的 handbook_seen=true 只是未加载时的保守占位，实际提示以服务端状态为准；不使用 Storage 或诊断存储记录已读。

App 编排会话、组织上下文、登录/保护弹窗及工作区所有权。App 显式创建并传递 account-ui/api.ts 客户端实例；实例负责同源 Session 请求、当前 CSRF Cookie、结构化错误、账号一致性头和旧上下文响应过滤，通过显式回调通知会话失效，不使用模块级账号全局状态。LoginForm、MembersPanel、PersonalPanel 只通过公开 HTTP 契约操作数据，不访问 EditorWorkbench 内部状态。

会话观察以最新请求为准；focus、visibilitychange、30 秒检查重叠产生的 request_superseded 由 App 静默忽略，不作为账号变更提示显示。主动登录/退出期间，客户端直接丢弃后台会话观察，避免观察请求使主动操作过期；主动操作完成或失败后恢复检查。原有旧账号响应过滤与真正账号切换的稿件保护仍生效。回归：api.test.ts；`npm run test:session-observation`（真实 Chrome、默认 5173 服务，SESSION_URL 可覆盖；HTTP 隔离夹具，不写开发数据库）。

客户端分别记录身份请求的发起版本和最近成功确认版本。请求发出后，若已有成功的会话/登录/退出确认，则该请求迟到的 authentication_required/account_changed 只返回 request_superseded，不再通知 App 失效；检查尚未成功时仍接纳真实认证失败，成功确认之后新发的请求仍可使会话失效。旧账号响应继续由 expectedUser 隔离。App / ProjectsPanel 对预期的 request_superseded 保持静默。账号切换经用户明确放弃后，App 接纳所有权即返回，再独立加载组织/设置；草稿删除不等待这些读取。客户端级边界见 api.test.ts；真实 IndexedDB 与 App 登录框状态见 `test:context-refresh` 的 account/authentication 组。

`page-ui/Modal`（共享展示模块）使用原生 dialog 的焦点约束和焦点恢复。showCloseButton 默认为 true，归档确认框设为 false，保留底部取消按钮；此属性只控制标题旁关闭按钮，不影响 Escape。onCancel 只响应弹窗自身（event.target === event.currentTarget），忽略文件 input 冒泡的 cancel，避免取消选片关闭整个表单；真正的 Escape 仍经 onClose 关闭，未提供 onClose 时阻止默认关闭。App 通过 shortcutsPaused 暂停工作区快捷键，通过 WorkbenchHandle.leaveState/saveProject/exportDraft 处理切换前的本地稿件。普通会话检查或同账号重新登录不能重建工作区。

MembersPanel 隐藏 organizer 对其他 organizer 的角色修改和移除入口（dev 除外），后端仍独立校验。移除其他成员使用 Modal 二次确认，移除自己经 App 的退出/稿件保护流程。组织名与添加成员表单共用 member-form 栅格对齐。账号入口、成员表和移除确认统一只显示 username，不重复展示另一份账号名。PersonalPanel 不提供显示名或资料字段；新密码/确认新密码前后端均校验，成功清空三项密码，个人设置仅保留退出账号入口。

默认键位来自根 shared/timing-shortcuts.json，包含 delete-row（删除当前字幕行），默认 Ctrl/Meta+Delete/Backspace；Meta 对应 macOS Cmd。只有删行动作额外允许这四个组合，其余既有动作保留原可绑定范围。设置只存动作覆盖，空列表禁用，删除键恢复全部默认别名。校验回归在 shortcuts-validation.test.ts 和 workspace-ui/timing-shortcuts.test.ts；完整交互验证在 frontend/browser-tests/user-system.mjs；删行设置的录制、刷新、覆盖替换、禁用、恢复默认及输入框保护见 frontend/browser-tests/delete-shortcut-settings.mjs（模拟 API，不写开发数据库）。

页面路由由 navigation 拥有；未登录深链接保留 URL，成功后由 App 加载原请求资源。接受不同账号仍需原稿保护并重置到入口；同账号恢复不替换实例。navigation 不请求 Session，账号客户端不解析页面 URL。

PersonalPanel 的快捷键输入保留原始字符串草稿（含末尾逗号、空格与未输入完整的键码），不能在 onChange 中 split/trim/filter 后回填。只在保存或录制校验时解析成 ShortcutOverrides；成功保存后用服务端响应格式化草稿，失败保留输入。单项/全部恢复直接移除相应草稿，留空解析为空列表。浏览器回归使用 pressSequentially 验证逗号逐字输入及多绑定保存/刷新，避免只用 fill 掩盖问题。

局部 busy 在请求期间同时禁用全部快捷键输入、录制按钮/录制框、单项/全部恢复和鼠标边界勾选，成功/失败后恢复，确保响应仅确认已提交版本。延迟成功、延迟失败及失败后草稿/录制恢复见 `frontend/browser-tests/personal-settings-pending.mjs`（`npm run test:personal-settings-pending`，可设 PERSONAL_SETTINGS_URL；真实 Chrome，API 为内存夹具）。

`SettingsPage.tsx` 负责独立设置页的页头、个人/组织分类导航及既有面板组合，通过显式 props 接收用户、当前组织、设置、导航和受保护动作。唯一新增直接依赖为 navigation 的链接和 Route 类型；navigation 不反向依赖 account-ui。`/settings` 或带组织上下文的 `/organizations/:organizationId/settings/personal` 展示 PersonalPanel 和退出账号/Admin，`/organizations/:organizationId/settings/organization` 展示 MembersPanel。组织不可访问时显示明确状态与重试；无组织禁用组织入口；会话无效时禁用表单。面板不读取隐藏编辑器，App 负责退出、移除自己及组织变更时的原有保护。

设置入口默认新开标签页，来源工作区不隐藏、不主动暂停；设置页内个人/组织分类显式使用 target="_self"，在当前标签页切换并保留组织 URL 上下文。组织切换器只在项目列表；新页面通过显式组织 URL 延续列表/项目上下文。仅同文档历史浏览设置时隐藏工作区、暂停播放/快捷键，回退恢复内存；个人/组织设置不再用 Modal，成员移除二次确认与登录/保护继续用 Modal。未保存设置输入仍只属于面板，导航离开不自动保存。浏览器回归见 user-system.mjs（密码/快捷键/权限/保护）和 navigation.mjs（深链接/刷新/新标签页/布局/保留实例）。

音频显示偏好：Settings 增加 audio_display_mode，createDefaultSettings 为账号切换提供默认 Spectrum 和空快捷键覆盖。PersonalPanel 的「显示设置」显式保存该字段及两个独立的关键帧显示偏好，快捷键保存提交 shortcut_overrides 和鼠标边界偏好；后端响应仍包含完整设置，但 onSettings(changes: Partial<Settings>) 仅回传本次写入字段的服务端值，App 合并而不替换快照，避免迟到响应覆盖并发语言写入。面板内尚未保存的另一类输入不被覆盖，错误保留选择。App 沿用 focus/visibilitychange/30 秒检查将服务端偏好传给工作区；设置 GET 按字段版本保护后发成功写入，同时补齐其余字段并完成首次 ready，没有新增 Storage 或标签页通信。类型仅向下引用 media/audio 的 AudioDisplayMode；不会从编辑器内部读取模式。首次加载与交错 PATCH 回归见 `browser-tests/settings-response-races.mjs`。

鼠标边界点击偏好 mouse_sets_cue_boundary 默认为 true，位于「快捷键」标题下，随原「保存快捷键」按钮提交。勾选框用局部 personal-checkbox 横向布局与文字左对齐，16px 原生控件不继承普通文本框的全宽显示；不修改其他表单的默认布局。后端仅接受 boolean、按账号隔离；音频显示 PATCH 不提交此字段，也不重置未保存勾选。新增四个播放头/拆分动作均默认空绑定，仍用 shared 唯一动作表与有效绑定冲突检测；只有这四个动作扩展 Ctrl/Meta/Alt/Shift + 原基础键范围，已有动作可绑定范围与默认不变。文本拆分仅允许已配置绑定在具体字幕 textarea 聚焦时执行。详见 docs/editing-operations.md 与 editing-operations 浏览器回归。

undo/redo 默认 Cmd/Ctrl+Z 和 Cmd/Ctrl+Shift+Z 同样来自共享 JSON。二者接受与播放头/拆分相同的修饰组合范围。兼容规则：未覆盖的新增 undo/redo 默认别名若被个人显式绑定占用则让出该别名；设置输入展示实际有效绑定，不让旧配置因新增默认失效。显式绑定之间的冲突仍拒绝；前端 effectiveBindings 与后端 effective_bindings 使用同一规则。输入框内保留原生撤销，工作区协调方式见 workspace-ui/README.md。

toggle-text-focus 使用同一 shortcut_overrides，默认 Tab，只能在「字幕输入焦点切换」下拉框选择 Tab / Ctrl+Space，选项和默认来自共享 JSON。该动作不展示自由输入、录制或单项恢复按钮；选择 Tab 或全部恢复默认即可恢复。随保存快捷键提交，busy 时禁用，失败保留草稿，音频显示保存不覆盖未保存选择。普通快捷键循环排除此动作，前后端仍统一检查它与其他动作的最终绑定冲突；App 的原有设置检查将保存结果传入保留的工作区，无新同步通道。浏览器回归见 subtitle-focus.mjs 与 personal-settings-pending.mjs。

诊断：api 只向 diagnostics 交付 user.id 和本次身份确认的代次与顺序校验。会话查询先读取共享 fence，解析成功正文后等待有界的跨页确认，过期结果返回 `request_superseded`。登录和退出的代次头必须匹配当前新版 Cookie。无代次头时，保持主动操作在途，发起一次新的会话观察并比较身份；观察沿用本页顺序、Cookie 和请求前共享 fence，确认完成后才接纳主动响应。账号/项目请求与 ASS 共用 diagnosticFetch，诊断不采集认证数据或请求/响应正文。事务和降级协议见 [诊断账号生命周期](../diagnostics/README.md#安全与账号生命周期)。

页面顶栏由 `page-ui/PageLayout` 统一，PersonalPanel 的保存/录制反馈、MembersPanel 页内错误等通过 HeaderNotice 显示在 44px 栏内，不增加表单高度。dialog 的校验仍留在弹窗。个人设置正文独有诊断导出按钮；ExportDiagnostics 通过 onError 把错误交给 SettingsPage，诊断模块不反向依赖页面布局。回归：`npm run test:compact-layout`、`npm run test:personal-settings-pending`。

字幕行菜单动作也由 shared/timing-shortcuts.json 自动枚举，可录制、禁用和恢复默认，双端允许 Ctrl/Meta/Alt/Shift 组合。旧显式绑定压过新增默认，但两个显式绑定仍拒绝冲突。详见 [字幕行操作](../../../docs/subtitle-line-operations.md)。

组织默认术语维护通过 SettingsPage.organizationGlossary 的 ReactNode 插槽组合（App 注入 glossary-ui/OrganizationGlossary）；account-ui 不导入术语私有实现。组织设置的成员可按既有维护权限查询、添加和编辑组织词条；项目默认只读，显式fork成为不再同步的项目副本。接口/版本边界见 docs/glossary.md。

## 中英文展示边界（2026-11-15）

`SettingsPage` 仅在个人设置正文呈现语言控件。App 通过 i18n/use-language-preference 管理当前语言、保存与重试状态；控件在账号设置首次加载期间可用，因此不受其他个人表单的加载或局部保存状态影响。PersonalPanel 不以语言为 key，不因翻译重建密码/快捷键草稿。语言 PATCH 只提交 language_preference；反馈保留 Error/descriptor，由展示时解析。快捷键名称由 i18n/shortcuts 读取翻译资源，动作 ID/默认绑定仍归 shared JSON。完整维护/语言验收流程见 [国际化文档](../../../docs/internationalization.md)。


## TXT 角色样式映射（2026-12-03）

组织设置另接收 organizationSpeakerRules ReactNode 插槽，由 App 组合 speaker-rules-ui；account-ui 不依赖映射模块内部。所有成员查看、can_manage 的 organizer/dev 修改，服务端固定身份权限独立重查。

关键帧显示（2026-12-04）：Settings.show_keyframes / createDefaultSettings 默认 true。个人设置在「显示设置」表单提供「显示音频关键帧并吸附」和「显示视频进度条关键帧」两个独立复选框（show_keyframes / show_video_keyframes），均默认 true，与 audio_display_mode 共用显式保存按钮；该表单只回传这三个提交字段的服务端值，快捷键/语言保存不触及它们。App 原有字段版本、focus/visibility/30 秒检查和账号切换默认值继续生效，显式传至 EditorWorkbench，再共用媒体 hook 读取索引；音频开关控制波形/频谱及关键帧吸附，视频开关仅控制普通/全屏视频进度标记，互不影响。未增加工具栏、阈值配置、Storage 或跨页广播。

自动打空轴实验入口（2026-12-19）：个人「显示设置」的「显示自动打空轴按钮（实验功能，效果不稳定，谨慎尝试）」默认关闭，与显示偏好共用保存按钮，仅回传本次提交字段。App 按原字段版本合并 show_auto_timing，刷新/账号切换沿用既有默认及检查流程；失败保留草稿。v1设置文件不导入导出该实验开关，导入显示分组不改变它。入口及生命周期由工作区消费，个人设置不依赖VAD实现。见 [实施记录](../../../docs/plans/experimental-auto-timing.md)。

实验开关的未编辑状态（2026-12-19）：PersonalPanel 以 undefined 表示没有本地编辑，显示值直接跟随已接纳 settings；显式 boolean 草稿跨普通 GET 保留。显示保存只在存在本地编辑时提交并回传 show_auto_timing，成功清除草稿、失败保留；避免旧设置页仅保存音频模式时重新开启远端已关闭入口。其他显示字段的原有保存契约不变。

跨页显式竞写（2026-12-19）：App 给 SettingsPage 的 request 在 /me/settings PATCH 期间若有已接纳设置刷新，成功后重新 GET 权威值再交面板发布本次字段；重读期间再有刷新则重试读取。失败保留显式草稿，账号 epoch 变更拒绝旧结果。字段版本继续阻挡保存前发出的旧 GET。专项 auto-timing-preference.mjs 使用两页先提交、扣响应夹具覆盖此时序及权威重读失败。

权威重读期间的重挂载保存：App 在每次重读开始冻结本次 PATCH 字段的内存版本；等待期间同字段被新的成功保存推进时丢弃旧快照并重读，无关快捷键/鼠标字段保存不会触发重读。接纳前仍检查账号 epoch 及已接纳刷新次数。PersonalPanel 可卸载，但旧异步响应不得发布比新保存更旧的字段。回归：`browser-tests/settings-reread-remount.mjs`（含第三次 PATCH 内容）。

2026-12-20 迟到 PATCH：App 在发出设置 PATCH 前冻结字段版本；等待期间若同字段已被另一表单成功保存，也进入现有权威 GET 循环。GET 等待期间继续检查字段版本和已接纳读取，账号代次变化仍拒绝旧请求；无关字段保存不触发重读。不能根据请求顺序推断服务端提交顺序。`settings-reread-remount` 在任何主动刷新前捕获并扣住自动 GET，验证重挂载及第三次仅改实验开关的请求体，另覆盖重读失败和 PATCH/GET 两种跨字段、账号对照。

临时慢速试听：PersonalPreferences.slow_audition_rate 默认 0.75，候选值由 shared/audio-audition-rates.json 声明。「显示设置」内的音频选项沿用一个保存按钮；未编辑的倍率实时跟随已接纳设置，显式草稿则跨刷新保留，只在编辑该字段时 PATCH/回传它。成功/导入清除草稿；失败保留。App 原有账号代次、PATCH/GET 字段版本与 focus/visibility/30 秒刷新直接覆盖此字段，不增加 Storage 或广播。工作区显式接收 slowAuditionRate；不会改变正在播放的会话。
