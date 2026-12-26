2026-12-20 复审回归补修：App 权威设置重读同时检查本次 PATCH 字段版本，避免分区重挂载的新成功保存被旧读取覆盖；保持账号门禁和跨字段独立。离线 benchmark 在探测前校验唯一非空字符串 ID，报告共用主动不评分原因。无新增生产依赖边或持久协议，见 [修复验证](plans/followup-regression-fixes.md)。

# CueRelay 架构入口

2026-12-26 慢放连续出点补修：`media/audio/audition-controller`继续独占原origin、已接纳连续前缀与reader代次；未播放接缝原位替换，已开始包络与后继接缝不重叠，窗的实际渲染终点约束双方淡化。准备期过期成功/拒绝一并丢弃，AudioContext失败保持会话级。无公共接口、依赖边、QC或持久契约变化；非静音离线及真实Worker回归见[独立修复记录](plans/slow-tail-repair.md)。

2026-12-26 增量审查五项补修：QC 修复沿既有 `contracts/batch-edit → diagnostics` 安全描述使用无正文 `qc_fix`，实际历史步骤复用执行/撤销/重做投影。`subtitle-qc` 按行索引命中偏移并局部验证单项、最终整行验证组合，报告完整性由纯 `qcReportComplete` 供面板和提交共用。修复反馈随报告失效清除，重查状态归实际 checking。慢放出点改变由原控制器保留 origin、裁掉旧PCM尾段并以新reader重算，revision拒绝旧结果；无新依赖边、公共HTTP或字幕持久契约。筛选选择保护不变，手册明确隐藏非活动行的例外。见 [修复验证](plans/incremental-review-five-fixes.md)。


2026-12-26 QC 显式修复：`workspace-ui/{SubtitleQcPanel,QcFixActions,EditorWorkbench} → subtitle-qc/plan-fixes → {contracts, subtitle-qc/text-rules}` 将有效报告的精确证据转换成纯正文计划，预估与接纳共用；保留所有 ASS 标签和非目标字段。工作台校验完整候选并复查账号项目/权限/规则术语快照，单步本地历史后在原检查阶段重查，不自动导出或保存。共享 redundant-break 默认 false，organizations.0008/projects.0010 只补缺失开关；旧 PUT 保留当前值，旧 v1 设置文件解释为 false。无新运行时依赖或反向边。接口、边界及实际验证见 [QC模块](../frontend/src/subtitle-qc/README.md#显式文本修复2026-12-26)、[工作区](../frontend/src/workspace-ui/README.md#qc-显式修复2026-12-26) 与 [实施记录](plans/qc-one-click-fix.md)。


2026-12-25 回归编排扩展：`all`保留69个统一场景，显式专项清单扩至23项，并纳入Benchmark单元/类型检查。清单唯一拥有脚本路径、工作目录与可选共享服务地址；自启动服务专项保持隔离。Vite同时预构建既有ONNX Worker依赖，避免首次检测期间整页重载；官方VAD人声由显式参数传入、缺失或哈希不符即失败，测试层不被产品依赖，无业务API/模型/模块边界变化。CI继续暂停；范围、执行和证据见 [本轮记录](plans/current-regression-integration.md)。

2026-12-19 复审后续 R1–R3：`project-data/ass-api` 接纳覆盖响应前校验实际目标 ID，旧响应明确失败并保留草稿；插入兼容无元数据。App 设置页 PATCH 与已接纳刷新重叠时重新读取权威设置，沿用字段版本及账号隔离。离线工具规则及报告以实际 tuningId 标注选择归属。无新依赖边/持久字段，见 [修复与验证](plans/recheck-followup-fixes.md)。

2026-12-19 增量审查修复：纯 ASS clipboard 响应补充实际 `overwritten_ids`（插入为空），`use-line-commands → linked-boundaries.overwriteTimingDrafts` 按覆盖字段同步对应时间草稿，避免前端重复推断 codec 的行数及目标。PersonalPanel 未编辑实验偏好跟随已接纳设置，只有显式本地编辑才 PATCH/回传该字段；循环试听交界按最新出点重启，单次试听保留原结束语义。离线 benchmark 按评分窗口选 tune、格式分派忽略大小写、汇总复用零预测规则。无新依赖边或持久字段；[验证记录](plans/incremental-review-fixes.md)。

2026-12-19 自动打空轴实验入口：`accounts.PersonalSettings.show_auto_timing` 默认 false，个人显示设置显式保存后由 App 按字段版本接纳并传入工作区；关闭时同步隐藏入口和候选提示，useVad 的 active 门禁清理 Worker。仅增加账号偏好及迁移0010，不改变检测/字幕保存算法；v1设置文件不携带实验开关。契约与验证见 [实施记录](plans/experimental-auto-timing.md)。

2026-12-19 离线 VAD Benchmark：测试工具 `frontend/benchmark/vad → media/vad/{inference,segments} → media/audio` 单向复用真实连续推理，生产 Worker 只消费默认语音区间，可选帧观察仅由工具启用。内容/实现哈希缓存、纯区间及行级评测、按片隔离搜索与中文离线报告均在工具层，原始资料与生成物本地忽略，不进入工作区或产品保存路径。契约与复跑见 [工具说明](../frontend/benchmark/vad/README.md)，实施与验证见 [记录](plans/vad-benchmark.md)。

2026-12-19 循环试听：共享 `loop-selection` 默认 Shift+Space，由 EditorWorkbench 经 useAudioAudition 调用音频控制器开始／停止；控制器拥有循环与每轮有界资源释放，工作区不新增定时器或状态副本。快捷键校验、个人覆盖及双语手册同步，无新模块依赖或持久化字段。契约与回归见 [音频模块](../frontend/src/media/audio/README.md) 和 [工作区](../frontend/src/workspace-ui/README.md#循环试听)。

2026-12-19 多选音频高亮补修：`EditorWorkbench → AudioTimeline → {draw-audio, cue-intervals}` 显式传入稳定的已选 ID 集合，按各行真实区间共同使用原 active 色表；当前行仍用时间草稿，其他行用有效预览，空隙保留、重叠不叠亮。无新增状态所有权、持久化或依赖边界；验证见 [音频契约](../frontend/src/workspace-ui/audio-timeline/README.md) 和 [联动记录](plans/linked-boundary-drafts.md)。

2026-12-19 相邻边界联动：`EditorWorkbench → linked-boundaries → {line-selection, media/playback, subtitle-model/timing, contracts}` 在 Windows Ctrl / macOS Command 拖动开始时冻结已选且精确重合的端点；AudioBoundary 只报告意图/生命周期并通过句柄排除移动端点吸附。EditState 与本机 TimingDraft 的可选 linkedTiming 保存其他行未应用时间，音频/ASS 共用完整有效预览，G / Enter 原子校验应用并沿用原下一行选择与历史分组。无永久绑定、服务器 DTO/API/revision 或新增运行时依赖。边界与验证见 [工作区契约](../frontend/src/workspace-ui/README.md#相邻边界联动) 和 [实施记录](plans/linked-boundary-drafts.md)。

2026-12-06 设置导入状态修复：`account-ui/SettingsPage → PersonalPanel` 将 `imported` 作为一次性事件，消费后明确清除，重挂载从最新已保存设置初始化；`project-ui/ProjectSettingsPage` 通过实例内 `currentMetadata` 在异步刷新完成时比较当前草稿与基准，保留名称/说明冲突审阅门槛。没有新增模块依赖、HTTP/模型或交互步骤。复现、回归与旧项目设置测试夹具修复见[修复记录](plans/settings-import-state-fixes.md)。

2026-12-06 复审补修：`ProjectSettingsPage/adoptProject` 在比较草稿和更新状态前拒绝低于当前已接纳 revision 的快照；接纳或保存成功同步推进实例 ref，避免旧 GET 覆盖已保存名称/说明、倒退下一次保存基准或误报草稿冲突。保留 F1/F2 原行为与模块边界；请求开始时冻结旧快照的回归及验证见[补修记录](plans/settings-import-save-race.md)。

2026-12-05 新功能统一回归：`scripts/run_isolated_regression → {Django RecordingDiscoverRunner, Playwright}` 组合前端检查、全部后端、69个真实服务端/本地浏览器场景及12个独立专项。`feature-specialists.json`唯一拥有专项清单，`platform-tests/features`只调度现有浏览器脚本并逐项保留退出/耗时/日志；真实项目场景仍由 `browser_tests/regression`播种及ORM核对，HTTP fixture不计为落库证明。测试层不被产品模块依赖，无产品API/模型变更。边界、命令与实际结果见 [测试手册](testing.md) 和 [实施记录](plans/new-feature-regression.md)。

2026-12-05 设置导入导出：`http_api/settings_transfer_views → application/settings_transfer → {accounts, organizations, projects, glossary, ass_format}` 在高层编排已保存设置的同类型 JSON 文件导出、预览及分组选中原子导入。版本1/2MiB上限，签名预览绑定账号/目标/文件及各分组基准，User → Organization → Project锁内重新鉴权及冲突检查；普通偏好PATCH也锁User。样式/模板按名称更新、保留未提到项；纯ASS合并保留ID/源锚点/字幕引用。术语按原词覆盖译名/备注/非推荐写法，歧义原词禁用该分组；项目在默认或旧共享表上先创建独立副本。QC/映射/术语不touch字幕revision。`{account-ui,project-ui} → settings-transfer-ui → {contracts,project-data,page-ui,i18n}` 共享文件交互，成功只刷新所选分组；个人语言导入显式清理旧临时/失败选择，保留其他表单与工作区。无新模型/迁移或上行依赖。契约见 [编排模块](../backend/application/settings_transfer/README.md)、[界面模块](../frontend/src/settings-transfer-ui/README.md)，验证见 [实施记录](plans/settings-transfer.md)。

2026-12-05 ASS 文件兼容性报告：严格 `parse_ass` 拒绝后，`http_api/ass_views → ass_format/rejected_source_report → {codec,text,errors}` 只读复用原规则，在记录/标签边界收集至多 200 项并标记截断。源文件 1 基行、Dialogue/Comment 共同事件序号、原始时间/样式与标签通过 422 issues/`report_truncated` 返回；保留原首错，不产生部分文档或持久副作用。`{project-ui,workspace-ui} → subtitle-import-ui → {contracts,i18n,navigation}` 共用直接展示，`project-data/AssImportError` 保留结构及运行时翻译。失败字幕/表单保持，换文件清旧报告；格式损坏后需修正重查。契约和验证见 [格式边界](../backend/ass_format/README.md)、[报告模块](../frontend/src/subtitle-import-ui/README.md) 与 [实施记录](plans/ass-source-compatibility-report.md)。

2026-12-05 表头筛选：`EditorWorkbench → use-cue-filters → {cue-filters, line-selection}` 拥有实例级临时条件、匹配/暂留行和隐藏选择协调；`CueTable → {CueColumnFilter, use-cue-search, use-cue-window}` 只消费展示投影。纯筛选向下复用既有 ASS 可见投影、英文折叠及稳定时间排序；原完整序号/ASS 事件顺序不变。查找和冻结 ID 的替换限定真实匹配集合，保存/导出/QC/历史/草稿仍处理完整文档。活动行不匹配时暂留；外部隐藏目标与 TXT 进入显式清除条件以保持原完整文档流程。没有后端字段、持久化或新运行时依赖。边界见 [工作区契约](../frontend/src/workspace-ui/README.md#表头筛选与条件选择2026-12-05)，验证和既有失败的 HEAD 对照见 [实施记录](plans/cue-column-filters.md)。

2026-12-04 项目工作位置：`EditorWorkbench → {project-position-storage, use-project-position}` 在当前浏览器的 localStorage 按账号/组织/项目/视频摘要和大小保存活动 cue ID 与视频毫秒位置，独立于服务器字幕 revision、草稿和历史。新实例以现存 ID 初始化既有选择/时间输入并通过 CueTable reveal 显示；视频校验/元数据就绪后，`use-project-position → media/playback` 一次恢复独立播放位置并暂停。媒体仍唯一拥有视频节点，位置记录不进入媒体句柄数据库；缺失行不猜测，未加载零时钟不覆盖，失去身份/访问或隐藏后停止记录。无新增 UI、HTTP 或运行时依赖，方向保持向下。边界、写入节奏及验证见[工作区契约](../frontend/src/workspace-ui/README.md#项目工作位置恢复2026-12-04)。

2026-12-04 QC设置布局：`qc-rules-ui` 每条规则以细线分组，勾选项在上、参数和说明在下方缩进；数字输入收窄，同组字段随可用宽度换行。组织与项目共用 `styles.css` 中的布局，无接口、状态或模块依赖变化；`qc-rules-ui → navigation/routes`仅生成新标签页手册章节链接；检查范围与例外由`handbook-ui`双语Markdown拥有，设置只保留简短提示；重载入口仅在读取失败或保存冲突时显示，入口附带丢弃未保存修改的说明。当前展示契约见 [QC规则设置](../frontend/src/qc-rules-ui/README.md)。

2026-12-04 QC加权长度：`shared/qc-rules.json` 在既有thresholds中增加全/半角权重（默认1/0.5），`qc-rules-ui` 在长度规则下方编辑。`subtitle-qc → subtitle-model/text-statistics → {contracts, east-asian-width}` 按显式行累计完整字素，含标点/空格，固定Unicode17.0分类，报告超限行及近似长度；CPS保留原独立统计。organizations/qc_rules拥有严格验证及旧PUT在锁内保留缺失权重，projects复用公开接口；0007/0009仅补缺失值、不改配置version或字幕revision。系统默认上限16（2026-12-04校准），已有组织/项目快照保留原值，无新运行时包或反向依赖。分类、许可、迁移及验证见[长度配置](plans/qc-weighted-length.md)。

2026-12-04 QC配对配置：`shared/qc-rules.json` 增加 `punctuationPairs` 默认八对符号，`qc-rules-ui` 在配对开关下方以逗号分隔单行编辑。`organizations/qc_rules` 拥有校验与旧请求省略字段的保留，projects复用其公开接口；0006/0008分别为已有组织/项目补齐原范围，保留独立配置version及字幕revision。`subtitle-qc/text-rules` 只消费显式配置、保持网址和英寸例外；依赖方向不变。契约与验证见[配对配置](plans/qc-punctuation-pairs.md)。

2026-12-04 QC配置：`shared/qc-rules.json → organizations/qc_defaults` 是兼容默认值；`organizations/qc_rules`拥有校验/组织设置，`projects/qc_rules`拥有创建时独立快照与独立CAS（不改字幕revision）。`{App,project-ui} → qc-rules-ui → {project-data,contracts,i18n}` 仅在组织/项目设置组合。工作区沿用既有项目观察单调接纳配置，`workspace-ui → subtitle-qc → {subtitle-model,contracts}`显式传规则/完整术语快照。glossary拥有non_recommended字面列表和fork复制；projects/glossary_services在组织锁内通过其公开qc_entries读取全量有效快照，`workspace-ui → glossary-data`编排读取、失效与过期请求隔离。新增规范warning默认关闭，格式不变量始终生效，失败不作空表，无个人规则/后台自动修复/WS。迁移与实际验证见[实施记录](plans/qc-rules.md)。


2026-12-04 增量审查 F1 修复：`media/video-keyframes → keyframe-blob-source → mediabunny.Source` 在分配前限制每次读取 1MiB、每任务累计实际读取 64MiB，单段缓存最多 1MiB；不将 metadataOnly 视为零载荷保证。超限沿用 Worker 失败路径，播放/编辑继续。Source 实现方法的上游 internal 兼容约束、真实大簇 WebM 回归及取舍见 [修复记录](plans/keyframe-read-budget-fix.md)。无上层业务依赖变化。

2026-12-04 编码关键帧：`accounts.PersonalSettings.{show_keyframes,show_video_keyframes}` 分别控制音频标记/吸附与视频进度条标记，均默认开启，0008/0009 迁移/API 部分更新沿用账号边界；`App → EditorWorkbench → media/use-video-keyframes → Worker → mediabunny` 读取视频主轨容器 key packet 的真实呈现时间，不依赖音轨、不做切镜分析。只读索引显式传给 AudioTimeline 和 LocalVideoPlayer 的 Canvas 标记，前者在原 8 CSS px / Shift / 最近目标 / 10ms 草稿契约内吸附。音频显示关闭时清空关键帧吸附目标，视频进度条显示独立开关；两者共用一个按需读取任务。没有批量自动对齐、外部导入或字幕自动修改。媒体取消、资源预算、Aegisub 源码依据与验证见 [实施记录](plans/video-keyframes.md) 和 [媒体契约](../frontend/src/media/README.md#编码关键帧2026-12-04)。


2026-12-03 QC 增加 `default-style`：纯检查按 `cue.style_id` 查当前样式名称，精确为 `Default` 时在编辑与导出阶段均返回 warning，沿用现有问题定位、重查及允许继续导出路径。无新增依赖、后端接口或持久化字段；规则契约见 [QC 核心](../frontend/src/subtitle-qc/README.md)。

2026-12-03 审查修复：`subtitle-model/txt-filling → snapshot-equality` 解析既有 cue/样式证明并按 JSON 结构比较，忽略 JSONB 键序；真实差异、畸形证明和既有 invalidated 仍拒绝。`EditorWorkbench → ReferencePanel` 在填轴时传当前目标的已应用区间，手动点目标复用参考定位请求，普通选行/时间草稿保持。无存储格式、HTTP 或依赖方向变化。见 [验证与修复记录](plans/review-fixes-2026-12-03.md)。

2026-12-03 已保存项目的 TXT 静默恢复：`workspace-ui/{EditorWorkbench,use-workspace-draft,workspace-changes} → workspace-drafts` 在唯一候选、无时间草稿、完整字幕相同且 revision 重新确认时，沿用既有 Web Lock/IndexedDB 认领，仅恢复个人 TXT。服务器字幕、选行与模式状态保持；新操作或生命周期变化阻止迟到接纳。未保存修改、多候选、冲突和失败保留显式恢复入口，并按用途展示提示。无新存储字段、HTTP 接口或模块反向依赖。见 [工作区契约](../frontend/src/workspace-ui/README.md#已保存项目的-txt-恢复2026-12-03) 和 [实施记录](plans/saved-txt-recovery.md)。

2026-12-03 移除旧「导入 TXT 译文」的批量映射入口、弹窗和专用解析/编排。TXT 填轴模式继续使用 `project-data/subtitle-api.readTranslationFile` 在本机解码，不依赖已移除的批量导入流程。

设置页布局由 `styles.css` 统一拥有：个人、组织和项目设置通过 `.settings-content` / `.settings-sections` 保持主要分组间 24px，组内 `.account-form` 保持 12px；业务面板不叠加外部间距。组合和契约见 [账号界面](../frontend/src/account-ui/README.md#设置页间距)，无业务依赖变化。

组织映射样式提示由 `speaker-rules-ui/use-organization-style-names → project-data/styles-api` 读取组织模板名称，在目标输入失焦后精确匹配，仅作提示、不影响规则保存。查询失败及过期结果不判定缺失；项目设置仍只依赖自身样式。具体行为见 [映射设置模块](../frontend/src/speaker-rules-ui/README.md)。

2026-12-03 TXT 角色样式映射：组织规则由 organizations/speaker_rules 拥有，项目创建时复制到独立项目规则，后续由 projects/speaker_rules 以独立 CAS 维护，不参与字幕 revision。组织仅 organizer/dev 写，活动项目所有成员可写。`speaker-rules-ui → {project-data, contracts}` 由 App 插槽与 ProjectSettingsPage 组合；既有 app-workspace 项目观察单调接纳 speaker_rules.version，不替换正文/媒体。`workspace-ui → subtitle-model/txt-speakers → contracts` 按完整来源行识别别名与角色，目标按项目样式名精确匹配，无前缀用 Default；未知前缀/缺失样式/跨角色拒绝。来源原文不变，赋值保存被移除前缀范围，恢复时验证相同投影。正文/样式/来源共用一次历史，配置不追溯已填行。范围、迁移与验证见 [实施记录](plans/txt-speaker-rules.md)。

2026-12-02 TXT 单次撤回沿用 `workspace-ui → subtitle-model → contracts`。纯模型复用 G 的可信替换判定并返回合并后的来源范围。工作区只对清空正文的候选做 ASS 预检，两种动作均一次写入既有历史和本机草稿。已删除 cue 的快照可从异常提示定位与释放。行为、恢复与验证见[实施记录](plans/txt-filling-release.md)。

2026-12-02 TXT 填轴允许一次选取跨换行的连续文字：`contracts/txt-filling.txtSourceToCueText` 统一将 CRLF/CR/LF 转为 ASS `\N`，由纯模型准备字幕和草稿恢复校验共同使用；来源片段/偏移仍保留原文，分配快照记录实际字幕正文。撤销、可信替换和本机恢复沿用同一状态，无新增存储字段或模块反向依赖。

2026-12-02 TXT G 安全覆盖：`subtitle-model/txt-filling` 统一拥有 fill/replace/blocked 判定、工作稿/cue 结果证明、旧来源释放和新分配；`workspace-ui/edit-history` 在普通编辑与基线边界调用纯模型使已变分配失效，合法 undo/redo 恢复整份状态，`history-styles` 同步保护外部定义接纳。UI 共用同一判定，仅显示「替换第 X 条」或拒绝原因；一次异步 ASS 校验后以原 EditState/生命周期/权限接纳字幕与来源。proof 是既有个人 IndexedDB 记录的可选扩展，缺失时只恢复标记、禁止覆盖；无新服务器模型或反向依赖。限制与验证见 [安全覆盖执行记录](plans/txt-filling-safe-replacement.md)。

2026-12-03 填轴 Tab 改为工作区级切换：`EditorWorkbench → TxtFillingPanelHandle.keydown → use-txt-filling-editor → txt-filling-selection → contracts`。最近点击的未填文字、G 后的 reading、首次第一段依次确定编辑目标，不再要求 TXT 焦点/原生选区；其他输入控件、弹窗、IME 和 Shift+Tab 保留原行为。模式状态/权限门禁仍归 use-txt-filling，DOM 交接与瞬时目标归独立 UI hook；没有新增持久字段、历史步骤、全局监听器或反向依赖。契约和验证见 [工作区](../frontend/src/workspace-ui/README.md#txt-填轴模式2026-12-02) 与 [实施记录](plans/txt-filling-tab-workspace.md)。

2026-12-02 TXT 填轴模式：`workspace-ui/{use-txt-filling,TxtFillingPanel} → subtitle-model/txt-filling → contracts/txt-filling`。个人 TXT 原文、可编辑片段、cue ID 关联和目标/阅读进度纳入同一 EditState/IndexedDB 草稿；按用户追加要求，进入时从当前选中行开始，模式内可直接点字幕表换目标，currentTarget 与完成数量分离，旧单行范围不再限制后续填入。单次正文填入与来源标记共用一次历史。服务器只收到选中文字产生的字幕候选/显式项目保存，不接收 TXT 工作稿；保存后仍保留个人恢复材料。音频试听仍由 media 独立拥有，图形替换不关闭试听资源。无新增服务器模型、全轴锁、租约或自动合并。详情与证据见 [填轴执行记录](plans/txt-filling-mode.md) 和 [工作区契约](../frontend/src/workspace-ui/README.md#txt-填轴模式2026-12-02)。


2026-11-30 新项目默认字幕：projects.create_project 对 source=null 的创建在样式导入后补一条 0–2 秒空字幕并原子持久化，格式空文档与显式导入保持原样。app-workspace.adoptCreated 经 App 的 initialSelectedCueId 显式交给 EditorWorkbench，只初始化选行/时间，不改服务器基准、编辑历史或 G/Enter 连续提交规则。无新模型/协议或反向依赖，契约见 [工作区](../frontend/src/workspace-ui/README.md#新项目默认行2026-11-30) 和 [项目](../backend/projects/README.md)。

2026-11-29 项目视频分栏记忆：`workspace-ui/EditorWorkbench → workbench-layout-storage → contracts/projects` 构造账号/组织/项目/视频 SHA-256 与大小隔离的 localStorage key，显式传给 ResizableWorkbench。仅持久化用户请求的宽度比例，拖动结束/键盘调整保存、双击删除；初始化及标识变化恢复，屏幕/参考区约束不回写，高度仍由现有布局公式推导。存储不可用/内容损坏回退默认，不进入字幕、草稿、历史或项目 revision；普通本地工作区仍只保留内存布局。无新增后端协议、模块反向依赖或控件。契约及回归见 [工作区模块](../frontend/src/workspace-ui/README.md#项目视频分栏记忆2026-11-29)。

2026-11-28 批量诊断与会话补修：全部替换从完整原文及 ASS 可见文本识别凭证，样本先遮挡再限 512 个 UTF-16 单元。全部替换对样本脱敏后仍可见的文本检查完整凭证副本，包含普通文字与保留的赋值标签相接的副本，以及来自未抽样命中行的副本。命中则在建立历史描述前遮挡整批参数和样本正文。IndexedDB 物理版本 5 在升级事务内清理无标记及 v2–v6 的全部替换投影，包装行版本为 7，导出格式仍为 v1。登录及退出以当前诊断 Cookie 匹配响应头，无头响应经新的会话观察确认。被动查询在会话副本上执行 Django 认证，保留 CSRF 初始化。匹配旧密钥的会话由后续普通请求完成换钥和发放 Cookie。前端在发出查询前捕获共享 fence，身份确认、批写和导出通过 IndexedDB 事务与跨页失效信号协调。契约见 [批量采集边界](../frontend/src/diagnostics/README.md#批量采集边界) 和 [账号安全](account-security.md)。

2026-11-26 批量诊断补修：全部替换在抽样前检查原始 ASS 和可见文本中的敏感范围及左边界。命中但文本相同的行参与安全判断，实际改动才计数。查找或替换参数含有命中行识别出的完整敏感值时，与触及敏感范围一样，隐藏整批参数及样本两侧正文。IndexedDB 物理版本升至 2，原地保留 store 和账号 fence。版本升级事务先清理无标记、v2 和 v3 的全部替换记录，再允许新版访问；旧写入器收到 `versionchange` 后关闭，显式打开物理版本 1 会被拒绝。包装行版本为 4，导出格式仍采用 v1。依赖方向保持 `workspace-ui → {contracts, subtitle-model, diagnostics}` 和 `diagnostics → contracts`。契约见 [批量采集边界](../frontend/src/diagnostics/README.md#批量采集边界)。

2026-11-25 第二轮批量诊断修复：全部替换复用查找的 ASS 可见文本/偏移，将原文与可见凭证范围合并后二分查询；敏感实际改动的行在选样时同时隐藏前后文本，未抽样敏感行仍隐藏整批参数。IndexedDB 包装行独立标记 batchProjectionVersion=2，未按该规则处理的旧 replace_all（包括 undo/redo）保守隐藏参数和样本文本后迁移一次；有效当前行不再重复 update，普通 v1 格式、账号 fence、组织过滤和预算保持不变。新证据见 [第二轮验证](experiments/batch-diagnostics-review2-2026-11-25.md)。

2026-11-25 审查修复：contracts/sensitive-text 统一有界前缀脱敏与实际替换命中范围判定；全部替换任一修改命中的原文/结果敏感即隐藏批次参数，再安全投影进入 EditStep。批量 data 仅 operationId/batch，Recorder 和 IndexedDB 交接均按含外壳的安全 JSON 强制 8KiB。全部替换等待 exportAss 后检查快照/权限/取消；时间平移仅本地 validateInterval 后接纳，不等待预览，后续 ASS 预览仍可能失败。纯模型不依赖 diagnostics，规则仅向下依赖 contracts。新证据与历史口径更正见 experiments/batch-diagnostics-review-2026-11-25.md。

2026-11-25 批量诊断：仅时间平移（全文/选区）和全部替换返回 contracts/batch-edit 的明确计数/参数及最多八行投影；纯转换仍不依赖诊断。`EditorWorkbench → use-edit-history → {edit-history, edit-diagnostics → diagnostics}` 将安全有界描述和稳定操作 ID 附在实际 EditStep，接纳后每步一条，undo/redo 随真实 past/future 引用原 ID；先 flush 普通输入，跳过该步完整 diff。其它命令保留精细采集，不以行数猜测摘要。diagnostics 继续仅向下依赖 contracts；safeData 白名单/脱敏后按含外壳的 UTF-8 JSON 限批量 8KiB，样本覆盖首中尾，准确计数/参数优先，抽样、安全截断与窗口淘汰分开。owner/scope/context、组织过滤、IndexedDB fence、总量1500条/2MiB及历史原子性/限额不变。契约见 [工作区](../frontend/src/workspace-ui/README.md#批量诊断2026-11-25)、[诊断](../frontend/src/diagnostics/README.md#批量采集边界)，验证见 [实施记录](experiments/batch-diagnostics.md)。

2026-11-23 参考快照乱序接纳：`{app-workspace, project-ui} → project-data/reference-snapshot → contracts/projects` 共用纯版本比较；同一资源/生命周期仅更高 reference.version 替换，相同版本保留对象，带版本的 cues=null 明确清除。工作区状态确认保留权限及参考快照，旧显式 reload 仅在新确认 revision/status 相同且无更新拒绝时采用正文，并合入已接纳的最新参考；观察仍不能替换正文/revision/媒体。设置页 props 与 PUT 结果共用单调接纳，写请求完成反馈/候选清理独立于权威快照是否更新，后续 CAS 用最新版本。身份/项目/会话屏障保持，无全局状态或反向依赖。契约见工作区、项目 UI 与 project-data README，回归入口 `npm run test:reference-response-races`。

2026-11-29 全屏视频：`media/LocalVideoPlayer` 仅在本 stage 全屏时将 video 单击通过显式 onTogglePlayback 回调交给 `workspace-ui/EditorWorkbench`；左右方向键复用全屏键盘过滤和 seekPlayback，以实时视频时钟跳转 ±5 秒并截断媒体边界，保持播放/暂停。全屏 stage 内的视频下方复用普通进度条 JSX/样式，始终只挂载一条，通过相同 onSeek → seekPlayback 定位；控制行左侧复用 playbackControls 的播放按钮和时钟，右侧倍速由 media 直接设置同一 video.playbackRate，并通过 ratechange 镜像 UI；退出全屏保留速度，不持久化。全屏滑条鼠标操作结束、鼠标选定倍速并关闭原生菜单后，焦点回到 stage，恢复 Space/左右键播放快捷键；Tab 聚焦滑条及 select 保留原生键盘操作，退出恢复原布局。播放和定位继续统一取消音频试听，不更改字幕/时间草稿/历史；无新增业务状态或反向依赖。交互契约及回归见 [工作区模块](../frontend/src/workspace-ui/README.md#全屏视频交互)。

2026-11-23 参考字幕整份浏览：`workspace-ui → reference-subtitles/ReferencePanel → {matching, use-reference-window → window}`。工作台仅增加主表每次选行（含重复点击）的瞬时定位序号，不进入文档/历史；参考模块独占完整只读列表的可变行高窗口、测量/阅读锚点和跟随。手动浏览/选字暂停跟随，主表点击及视频/真实音频播放启动恢复；匹配组未变化不提交逐帧 React 更新。窗口保留可视区及前后各6行，远距目标先挂载再按真实换行高度校正；宽度变化保留阅读行。收起/隐藏/卸载停止相应观察与采样，不向 media 或 workspace-ui 内部表格模块反向依赖。契约见 [对照模块](../frontend/src/reference-subtitles/README.md)，实际浏览器对照见 [验证记录](experiments/reference-scroll.md)。

工作区字幕表由 `CueTable → {CueTableHeading, CueRow, use-cue-window}` 组合：固定单行表头统一列名和工具按钮，不显示字幕总数；表头与正文显式共享列宽并同步横向滚动，QC/术语切换不隐藏工具。窗口化只计算正文容器坐标，表头不拥有字幕或历史。契约见 [工作区模块](../frontend/src/workspace-ui/README.md#字幕表渲染与滚动)。

2026-11-22 项目参考字幕：`projects` 独占可空 reference_cues / 独立 reference_version；创建原子初始化，项目设置 PUT 以参考版本 CAS，仅更新两列，不触及正文 revision/document/updated_at。创建用可配置 create_project，后续补传/替换/清除用 edit_project（组织设置已明确包含参考字幕）。`{projects/services, projects/reference_services} → srt_format.parse_reference_srt → {blocks, text}` 共用严格 SRT 扫描，原始毫秒和安全纯文本不进入 ASS。迁移 projects.0005 为旧项目设 null/1。

前端 `project-ui → project-data` 管理文件与持久化，`app-workspace` 沿用同一 ReadOrder/身份/项目代次，在进入/返回/focus/visibility/30秒观察中只接纳新参考及能力/归档，不换正文或媒体；`workspace-ui → reference-subtitles → {contracts, i18n, React}` 显式传已应用选中区间、现有视频及独立音频真实时钟。面板由EditorWorkbench通过ResizableWorkbench的mediaFooter显式组合在视频及播放控制下方，收起按钮由EditorWorkbench经LocalVideoPlayer的通用additionalActions插槽与显示/隐藏预览字幕同行组合，视频导入入口位于画面中央且验证成功后移除；收起状态归工作区，面板受控隐藏且无独立标题行，节省22px用于参考正文。media不依赖参考业务。参考使用紧凑行距/内边距，占本列剩余高度并内部滚动；上方与展开参考预算同步压缩32px交给字幕表，默认媒体列以400px为期望值并受当前16:9画面宽度限制，两侧留白回收给右侧频谱/编辑区（仍优先保留编辑区480px），播放控制空间不足时自然换行；控制区通过公开布局节点实测，播放控制行无论参考是否展开均保留4px底部内边距；参考区不叠加顶部外边距，另预留82px展开预算，参考框以4px下边距与右侧字幕输入保持一致；展开/收起预算同时约束16:9视频与分栏拖动；默认与拖动统一按列宽预留16:9画面高度，空间受限时缩小列宽并保留字幕表144px最低高度，窄屏保持视频/参考/编辑顺序。面板独立动画订阅、时间重叠匹配、纯文本只读/可收起；无匹配明确提示，无文件无占位。参考对照面板不改写正式字幕；显式转空轴由下述独立纯转换处理，参考正文不进入正式导出、历史、QC、保存和预览。完整边界见 [对照模块](../frontend/src/reference-subtitles/README.md)，部署/验证见 [执行计划](plans/project-reference-subtitles.md)。

2026-11-22 组织权限：organizations拥有固定14项member业务权限、默认覆盖与独立CAS配置；业务服务在原User → Organization锁内按具体操作鉴权。前端在组织设置显式保存，并按有效权限控制独立入口；保留工作区通过原ReadOrder及focus/visibilitychange/30秒观察，只更新能力/归档状态，不替换稿件或媒体。成员/角色管理固定能力保持原样。公共契约、依赖、快照交叉校验与验证入口见 [组织member权限](member-permissions.md)。


2026-11-22 常用 ASS 静态标签：用户确认颜色/透明度、an、pos、裸 r。`ass_format/text.py::text_tokens` 独占词法、范围与整行组合校验，codec 和 SRT 共用；SRT 显式省略颜色/透明度/定位，r 恢复基础格式，透明文字变为可见。`workspace-ui/cue-search → subtitle-model/ass-text` 仅投影词法可识别块，不验证文件或数值；预览、替换、合并、剪贴板和保存仍走正式导出规则。an/pos 每行最多一次，合并重复明确拒绝；具名 r 仍拒绝，style_id、source 锚点、事件顺序、revision 与权限不变。依赖为 `srt_format → ass_format → {message_contracts, stdlib, pysubs2}`，无反向依赖；规则见 [格式模块](../backend/ass_format/README.md)，验证见 [实施记录](plans/ass-static-compatibility.md)。

2026-11-21 SRT：相邻纯 `srt_format` 拥有严格块解析、毫秒量化及内联正文转换，向下依赖 `ass_format` 的公开默认文档/完整验证/序列化与资源上限，ASS 不反向依赖 SRT。`http_api/srt_views → srt_format → {ass_format, message_contracts, stdlib}`；前端 `{ProjectForm, EditorWorkbench} → project-data/subtitle-api → 纯格式 HTTP`，无前端第二套 parser。SRT 转为同一 v2 ASS 文档/源锚点，项目初始化及保存/revision/样式权限不变。工作区顶栏用统一「导出」原生下拉选择 `.ass` / `.srt`，沿用各格式原有流程；普通 SRT 导出用现有 QC 面板一次说明损失，离页及草稿备份保持 ASS；没有实时协作或新持久字段。用户已确认最近 10ms、5ms 向上（每边界误差 ≤5ms、允许零时长）及 b/i/u/s 保留，不能无损表达的数据整份拒绝。完整编码/标签/顺序/损失规则、模块接口和测试索引归 [SRT 格式模块](../backend/srt_format/README.md)，实际验证归 [实施记录](plans/srt.md)。

状态：2026-10-22 已实现首个 Coding Task 的本地媒体 / ASS 验证台；自动检查和合成浏览器检查见 [实验记录](experiments/media-ass.md)。真实片源制作验收尚未完成。根目录 `AGENTS.md` 已归档用户提供的原文。

Planning Review 已结束，已确认默认见 [产品决策](product.md) 与 [D-R1](decisions/0001-initial-architecture.md#d-r1)。当前落地媒体 / ASS 本地工作区及固定方案 A 的用户/多组织/个人设置切片。下文完整项目协作结构仍是未来设计，不代表已实现。

2026-10-23 已实现 [用户系统与固定权限方案 A](user-system.md)：PostgreSQL、自定义 User、Django Session/CSRF、多组织 organizer/member、个人快捷键及内存编辑保护。账号/组织切片后已增量接入 [项目面板](projects.md)：项目初始化、固定视频基准、归档和手动字幕快照保存；验收见 [用户系统记录](experiments/user-system.md)。

2026-12-26 编辑拆分：`workspace-ui/EditorWorkbench → use-cue-split → {cue-splitting, project-data/ass-api} → /api/ass/split → ass_format.splitting → codec`。纯规则集中于格式层，regex 的 Unicode 字素校验补全边界；hook 仅拥有临时光标/请求状态，历史和可编辑快照仍唯一属于 use-edit-history。智能拆分显式冻结光标、有效时间草稿与视频/独立试听实时位置，选第二条并保留切点/视野。所有拆分只进入本地历史与本机草稿，只有手动保存更新项目基准/revision；前端 onSplit/app-workspace.split/projectApi.split 链已移除。后端旧持久化 /projects/:id/split 仅保留旧 text/playhead 兼容语义，当前前端不调用，无数据库迁移或新上行依赖。契约见[编辑操作](editing-operations.md)，实际验证见[实施记录](plans/smart-subtitle-split.md)。

2026-10-24 样式管理 A 阶段：组织模板表与项目 v2 样式快照、稳定 style_id、具名原子操作、复制导入/批量属性修改、脚本设置及受限等比适配已实现。复用项目 revision/权限/事务、原 ASS codec 和 JASSUB。组织设置增加模板库，项目设置和本地工作区组合样式面板与独立样本预览；未新增 WS、历史事件或审核系统。已确认范围、迁移/API/测试入口见 [样式管理](style-management.md)。

2026-10-30 工作区内存撤销 / 重做：`workspace-ui/use-edit-history.ts` 唯一拥有 document、选择和原始时间草稿，`edit-history.ts` 提供独立不可变转换，最多 100 步，共享文档引用。AudioTimeline / AudioBoundary 只通过显式手势句柄报告操作；一次拖动/连续方向键为一步，G/Enter 的提交、选下一行与新增行原子恢复并复用 UUID。文本、行样式、本地样式、裁剪、删除、拆分统一接入；真实原生 historyUndo/historyRedo 输入建立安全新基线，避免两套重做栈重复重放。保存成功后的 revision/保存基准独立于编辑历史，所有拆分只产生本地编辑，Z 不发送反向保存请求；成功导入清空历史，失败保留；隐藏恢复保留，重载或替换实例清空。共享 JSON 声明 Cmd/Ctrl+Z、Cmd/Ctrl+Shift+Z，旧个人显式绑定优先于新增默认别名，双端校验显式冲突。详细粒度、输入边界、保存语义和回归入口见 [工作区模块](../frontend/src/workspace-ui/README.md)，实际执行结果与限制见 [历史验证记录](experiments/workspace-history.md)。

## 中英文展示边界（2026-11-15）

2026-11-16 review F1–F3 复核修复及反馈补修：工作区纯 QC/导出与会话/编辑快捷键暂停解耦，术语操作保留账号门禁；App 按字段接纳成功 PATCH，并以各字段的内存版本合并 GET，保护已写入字段、补齐其余设置并完成首次 ready。语言 hook 以单份 choice 明确区分 pending/saved/failed/transient；成功选择仅在尚未 ready 时临时展示，ready 后立即采用 App.saved 并清理，不要求与本地值相等，后续远端更新可正常展示。待保存、失败重试与临时伪语言继续保留用户选择。ass_format/clipboard 将严格 UTF-8 编码失败转换为既有 AssError/422。无新增模块依赖、HTTP API 或持久字段；PersonalPanel/SettingsPage 的 onSettings 只回传本次保存字段。失败复现、定向回归与执行结果见 [修复记录](plans/workspace-review-fixes-2026-11-16.md)。

已接入 i18next / react-i18next，产品语言、浏览器匹配与中文回退统一于 `shared/languages.json`。App 持有语言偏好，`SettingsPage` 仅在个人设置正文呈现语言控件。账号偏好使用 PersonalSettings.language_preference / accounts.0007，账号与请求代次隔离。登录页沿用已有匿名偏好，否则根据浏览器语言匹配。普通语言变化只订阅展示，不改变工作区 key、编辑历史、File/句柄、媒体 Worker 或 ASS 渲染器生命周期。资源按现有模块分文件，类型由资源生成；纯规则/QC/媒体控制器只依赖 contracts/messages，后端通过标准库叶子 message_contracts 提供 reason/params，并保留既有错误 code/message。展示层重译已有问题、通知和错误，不重新执行业务操作。

依赖为 `{App, UI presentation} → i18n → {contracts, shared registry, external runtime}`、`{backend business, HTTP} → message_contracts → stdlib`。诊断导出控件移入 page-ui，诊断数据格式继续稳定。双语手册仍由既有 Markdown 构建插件预编译，章节/快捷键 ID 稳定；共享布局及 Playwright 语言矩阵检查长文案、可达性、草稿/选择/历史/媒体保留，首次截图不自动批准。公开契约、新功能/新语言流程与本地命令见 [国际化](internationalization.md)、[术语对照](i18n-terminology.md)；实际结果见 [执行记录](plans/internationalization.md)。

## 当前可运行入口

2026-11-19 批量时间平移：`workspace-ui → subtitle-model/time-shift → {timing, contracts}`。字幕表入口按现有 cue ID 选择或明确作用于全文，纯转换统一校验 ASS 时间并保留事件顺序。EditorWorkbench 用现有未应用时间草稿规则保护输入，一次历史编辑同步应用文档和活动行的时间输入。项目保存、QC、ASS Track 更新及 IndexedDB 恢复沿用原文档生命周期。契约与回归见 [工作区模块](../frontend/src/workspace-ui/README.md#批量时间平移)。

2026-11-15 工作区批量行样式：EditorWorkbench 的样式下拉框消费完整多选 ID，沿用 Cmd/Ctrl/Shift 选取规则；line-styles.ts 仅依赖 contracts，提供共同样式投影（混合为空）及不可变批量分配。一次历史编辑保留选择、活动行、锚点和原始时间草稿，无变化不增加历史步骤；仍显式保存项目。契约与测试见 [工作区模块](../frontend/src/workspace-ui/README.md#字幕行样式)。

2026-11-15 工作台保存接纳远端样式：contracts/projects 显式声明当前/已保存文档、revision、历史样式引用的内存输入及实际保存结果；app-workspace → project-data/project-document-save 在明确冲突且远端 cues/source 未变时，用最新定义与本地 cues 安全重试一次。所有历史样式引用必须仍有效，成功后 workspace-ui/history-styles 统一更新当前/past/future 定义，保留文档共享、字幕编辑、草稿、多选与媒体实例，撤销不回退远端样式。subtitle-model/style-snapshot 提供向下共享的纯转换；不新增后端协议/迁移或反向依赖，不在后台接纳版本。真实字幕竞争、删除历史所需样式或未知失败均保留旧状态。详见 [工作区契约](../frontend/src/workspace-ui/README.md#保存与生命周期) 和 [实施记录](plans/workspace-style-save.md)。

2026-11-14 项目样式保存：ProjectSettingsPage 每次打开管理器前读取最新项目；project-data/project-style-save 在明确版本冲突且 source/styles/script 未变时，使用最新完整字幕快照和 revision 安全重试一次，assign 额外校验目标 Cue 原分配。真实样式冲突、网络未知结果和第二次竞争保留输入；后端 CAS/事务/权限/验证不变，不新增 API、持久字段或反向依赖。工作台仍显式重载接受样式，媒体及历史不自动替换。职责与测试见 [项目面板](../frontend/src/project-ui/README.md)，约束见 [实施记录](plans/project-style-save.md)。

2026-11-12 零时长插入：按用户确认，普通前后插入遇紧贴边界时创建起止相同的空行。subtitle-model/timing 与 ass_format/codec 统一允许 start ≤ end，供编辑、预览、复制、保存及 ASS 往返；不新增临时行状态、持久化路径或模块依赖。QC 以短时长警告并跳过零时长 CPS，空选区试听不播放；视频帧读取及拆分仍保留正时长要求。契约与验证见 [字幕行操作](subtitle-line-operations.md) 和 [实施记录](plans/zero-duration-insertion.md)。

2026-11-11 ASS 兼容性修复：纯 `ass_format` 在既有 v2 契约内收紧结构化脚本键、样式名称与数字词法，按源行定位引用错误，并在导入返回前复用完整序列化预检，避免接受无法原样导出的文档。保留原始模板锚点、UUID、保存/revision 路径与模块依赖方向；没有新增解析框架或更改协作/UI。兼容边界只维护于 [格式模块](../backend/ass_format/README.md#文件兼容性契约)，自制语料/HTTP/项目闭环及独立 WASM 对照见 [验证记录](experiments/ass-compatibility.md)。该对照修正了第一阶段 F4 将 Default 回退误判为空白归一化的结论。

同日复核补修 R1–R3：语法规范化仅处理 ASCII 空格/Tab，先保留并校验原始字段，名称/字体定义不删除尾空白；共享样式身份校验拒绝 Default 非规范大小写变体，保留普通大小写名称区分。新增原始词法语料及逐 Cue 模型/引擎样式一致性对照，避免只检查文件往返相等。依赖及公共契约不变；证据与结果仍归上述格式模块和验证记录。

2026-11-07 浏览器性能优化：workspace-ui/CueRow 按不可变 cue 与逐行标志 memo，CPS 只随正文/已应用时间计算；use-cue-window / cue-window 只拥有超过 200 行的 DOM 窗口、高度测量和 reveal，完整字幕/选择/搜索/历史仍归原模块。AudioTimeline 接收显式 visible，仅在可见播放/试听期间持续 RAF；media/audio 的视窗请求声明当前仍持有的分析 tile，Worker 只发送缺失/模式升级数据，复用既有 WeakMap 图像，不改变 32MiB LRU。没有新增运行时依赖或反向依赖；ASS 序列化/预览调度与保存协议不变。职责与回归见 [工作区模块](../frontend/src/workspace-ui/README.md#字幕表渲染与滚动)、[音频模块](../frontend/src/media/audio/README.md)；数据及待测边界见 [性能验证](experiments/browser-performance.md)。

2026-11-08 窗口化检查 R1/R2 修复：use-cue-window 以可见行 ID / 行内偏移持有阅读锚点，统一在布局提交中测量高度、更新累计偏移并恢复；定位目标保持到新窗口测量稳定。零尺寸隐藏不失效缓存，实际调宽后按同一锚点恢复；窗口化容器禁用浏览器原生滚动锚定，用户原生滚动/焦点移动优先接管。职责、依赖、字幕/选择/保存所有权不变，F3/F6 保留原边界。连续多行与软换行回归及验证见 [修复记录](experiments/browser-performance-window-fixes.md)。

2026-11-09 R3 阈值切换：use-cue-window 的阅读锚点跟踪覆盖原生小列表和窗口化模式；小列表用实际 DOM 更新当前阅读行/偏移与测量，跨 200 行时显式交接，避免删除/撤销恢复旧锚点。原生模式只在模式边界恢复锚点，普通布局继续沿用浏览器行为；滚动状态不进入编辑历史。依赖和公开接口不变，回归与范围见 [R3 记录](experiments/browser-performance-window-fixes.md#r3跨-200-行阈值的阅读位置交接2026-11-09)。

2026-11-10 R4 删除阅读锚点：use-cue-window 在读取新布局前，基于上次提交的行顺序将被删除的锚点交给仍存在的后继，无后继再取最近前驱；沿用行内偏移并由现有行高恢复逻辑限制。cue-window 纯函数拥有相邻行选择，hook 仅保留行数组引用，不依赖字幕选择或编辑历史；原生模式普通布局规则、窗口化阈值及模块依赖不变。回归与实际验证见 [R4 记录](experiments/browser-performance-window-fixes.md#r4删除阅读锚点时的相邻行交接2026-11-10)。

2026-11-10 性能后续验证：混合行高的生产操作序列暴露模型偏移与 DOM 偏移不一致，跨阈值时发生数像素阅读位置变化。use-cue-window 现在对已挂载锚点统一读取/恢复真实 DOM 位置，未挂载才使用累计高度模型，保持现有测量提交、删除邻行、短行截断和所有权。新增删除边界回归；生产性能/真实媒体内存驱动及 FFmpeg 素材生成入口归入 [浏览器测试说明](../frontend/browser-tests/README.md)。实际结果、复验命令与待测范围见 [后续验证记录](experiments/browser-performance-follow-up.md)，未扩大性能重构或引入运行时依赖。

2026-11-07 自动字幕 QC：`subtitle-qc` 纯函数依赖 contracts/subtitle-model，检查当前内存中已应用字幕；共享字素统计与时间契约下移 subtitle-model，media/playback 保持原接口重导出。`ass_format.inspection` 复用 codec 的文档/逐行验证和完整导出，POST `/api/ass/inspect` 仅作无状态只读适配，无数据库访问或第二套格式规则。workspace-ui/use-subtitle-qc 持有一次检查的文档引用与时长，修改立即标记待重查、取消过期请求，不接管编辑历史/保存 revision；未提交时间草稿只提示、不自动应用。QC 按钮位于查找旁，宽容器在原字幕区右侧按 30% / 320–480px 显示，窄容器临时切换，视频与频谱尺寸不变。问题复用原选行/定位，普通导出预检可继续 Warning，离页备份保持直接下载。5000 问题实测后仅对未变表格作 memo、问题按 100 条逐批展示，不引入 Worker/增量框架或依赖。规则、接口、所有权与限制见 [QC 核心](../frontend/src/subtitle-qc/README.md)、[工作区](../frontend/src/workspace-ui/README.md#字幕-qc)；实际检查见 [验证记录](experiments/subtitle-qc.md)。

2026-11-07 项目视频本机恢复：media/video-file-access 封装只读选片及 IndexedDB 句柄记录，按账号/组织/项目/媒体 SHA-256 与大小隔离；use-video-source 统一手动/自动完整校验、取消和授权状态，LocalVideoPlayer 继续唯一拥有视频节点和 Object URL。新建项目显式传递 SelectedVideo，App 注入当前可访问账号身份，工作区隐藏/身份失效取消未完成恢复。刷新/新标签页读取服务器字幕后尝试恢复片源，校验通过前仍禁编辑；无授权须点击重新授权，失败保留手动入口。只记句柄，不复制/上传视频，不恢复字幕草稿、历史或播放位置。普通本地工作区不恢复。职责、依赖和限制见 [媒体模块](../frontend/src/media/README.md)，验证见 [实验记录](experiments/video-restore.md)。

2026-11-07 开源发布材料：自有代码 GPL-3.0-only；`licenses/` 唯一持有第三方版本、声明、资产与上游源码哈希，`scripts/prepare_open_source.py` 验证并生成应用/依赖源码与许可静态目录，Vite 的 `build/open-source-plugin.ts` 仅作构建/开发适配。手册普通链接访问 `/open-source/`，无业务 API 或新运行时依赖；nginx 为该目录隔离 SPA 回退。源码归档使用显式目录/文件类型且不遍历符号链接，排除环境、数据库、片源和构建输出。维护、WASM 固定提交与替换方法见 [许可材料](../licenses/README.md)。

2026-11-07 鼠标定时吸附：`workspace-ui/audio-timeline/boundary-snap.ts` 统一点击 / 拖动的最近标记选择，沿用 Aegisub 默认 8 CSS px、Shift 临时取消，最后保留 10ms 精度。AudioTimeline 从只读 cues、当前草稿另一端和实时播放头派生目标，通过显式 pointerTime 回调交给 AudioBoundary；不引入偏好、文档 / 历史副本或反向依赖。2026-12-04 扩展接收媒体关键帧索引，显示关闭时同时排除该类吸附目标。契约、源码依据及回归见 [时间轴模块](../frontend/src/workspace-ui/audio-timeline/README.md)。

2026-11-07 选区试听实时出点：EditorWorkbench 将音频时间轴的出点修改显式交给 `useAudioAudition.updateEnd`；控制器保持同一音频时钟，用会话 GainNode 排程新截止，延长时预取后续分段，新出点落在播放头后方立即停止。准备阶段同样接受更新，完成后不自动重播；固定 500ms 试听保留原行为。无新增模块依赖或历史状态，契约与回归见 [音频模块](../frontend/src/media/audio/README.md) 和 [时间轴模块](../frontend/src/workspace-ui/audio-timeline/README.md)。

2026-11-07 项目列表静默更新：App 的会话/权限/偏好检查保留 focus、visibilitychange 和 30 秒检查；成功加载组织/个人设置后用版本号显式通知 ProjectsPanel 更新，不再依赖组织对象引用。已有同查询列表在后台请求中保留表格与分页交互，失败保留数据并提供重试；首次/新查询仍显示加载状态，权限或资源失效清除旧数据。无新增依赖方向或持久化，契约与浏览器回归见 [项目面板模块](../frontend/src/project-ui/README.md)。

2026-11-07 手册 Markdown 化：正文迁到 `frontend/src/handbook-ui/handbook.md`，带稳定 ID 的二级标题唯一生成目录。Vite 构建插件使用 devDependency Marked 18.1.3 预编译介绍/章节 HTML；快捷键使用正文中的完整标准 Markdown 表格，可直接在 MarkText 阅读，测试核对 shared JSON 默认键位；运行时只展示生成的 JS 模块，不加载原始文件、不携带解析器。构建工具只向下引用 `handbook-ui/content` 类型契约，页面不依赖构建工具。Markdown 的原始 HTML、缺少/重复章节 ID 均在编译时拒绝。维护和验证见 [手册模块](../frontend/src/handbook-ui/README.md)。

2026-11-07 首次使用手册：`accounts.User.handbook_seen` 拥有账号级确认状态，GET `/api/me/settings` 只读返回，POST `/api/me/handbook` 以空 JSON 幂等确认本人；原个人偏好 PATCH 和 safe_user 身份投影不变。accounts.0006 仅将升级前 last_login 非空的账号标记为已提示，未登录/新账号保留首次提示。App 组合 account-ui/HandbookPrompt、账号代次保护和工作区快捷键暂停；点击打开/稍后阅读/Escape 立即收起并异步持久化，失败不阻塞操作。navigation 拥有 `/handbook` 及带组织上下文的地址，设置与首次提示默认新开同一手册；`handbook-ui → {navigation, page-ui}` 只拥有静态正文/阅读样式，不依赖工作区内部或请求账号。目录只滚动正文、不添加路由历史。内容职责和维护点见 [手册模块](../frontend/src/handbook-ui/README.md)，检查及部署见 [验证记录](experiments/user-handbook.md)。

2026-11-19 字幕查找替换沿用查找条、原文投影、时间排序和 cue ID。查找游标增加原文位置和编辑 epoch，结果从内存稿派生。纯 `workspace-ui/cue-replacement → cue-search → subtitle-model/cue-order` 生成保留 ASS 标签、行元数据与事件顺序的候选稿。EditorWorkbench 经既有无持久化 `project-data/ass-api.exportAss` 校验后一次写入历史，保留选择和未应用的时间输入。项目仍显式按 revision 保存，预览、QC 失效和本机草稿走原文档链路。显式定位复用选行与媒体定位，替换只更新正文。查找在只读工作区仍可用，替换沿用既有可编辑和生命周期门禁。交互、格式策略及回归入口见 [工作区模块](../frontend/src/workspace-ui/README.md#字幕文本查找)。

本机 PostgreSQL 的持久目录、连接配置及启停操作见 [本机开发数据库](local-development.md)；数据库结构由各模块 migrations 管理。

2026-10-24 实时 ASS 预览：`workspace-ui` 把当前文档及有效时间草稿交给 `ass-preview`，复用后端唯一 ASS 序列化器；JASSUB 2.5.23 在本地 Worker/WASM 叠加到现有 video。120ms 合并、过期响应隔离、串行 Track 更新、暂停强制重绘、全屏及同源 Noto Sans SC fallback 见 [预览模块](../frontend/src/ass-preview/README.md)，实测见 [验证记录](experiments/ass-preview.md)。没有新增自动保存或协作传输；Style 写接口见下述样式管理契约，项目远端修改仍经显式重载接受。

2026-10-29 字幕预览时间基准：`ass-preview` 的 JASSUB 适配层在暂停 / 定位期间统一按 `video.currentTime` 渲染，防止非帧对齐出点的试听暂停后，较早的视频帧时间戳重新显示已结束字幕；正常播放继续跟随视频帧。只调整渲染请求，不修改媒体位置、字幕数据或模块依赖。入点定位与重复空格试听的像素回归见预览模块测试。

2026-10-23 音频阶段 B–D 已接入正式打轴页：`media/audio` 负责本地 MP4 分段 PCM、Worker 内的峰值 / Hann STFT 分析与 32 MiB LRU；`workspace-ui/audio-timeline` 负责 canvas、共享秒坐标视窗和交互。LocalVideoPlayer 通过 onFile 显式发布同一个 File，字幕状态仍归 EditorWorkbench。普通播放的时间与声音源仍是 video；普通工作区的选区 / 500ms 试听改由独立 Web Audio 控制器输出音频，视频位置与 ASS 保持静止。Waveform / Spectrum 切换复用 PCM，不改变缩放、平移或播放头。边界拖动 / 键盘只更新工作区的 changeTimeDraft，commitAndAdvance 统一校验、提交并选择下一条。阶段 A 的 `experiments/audio-probe.html`、生命周期探针只用于开发。契约见 [audio README](../frontend/src/media/audio/README.md)，B–D 实测见 [时间轴记录](experiments/audio-timeline.md)，大文件边界见 [A 记录](experiments/local-audio.md)。

2026-10-29 独立选区试听：分析 Worker 的 32 MiB LRU 与试听互相独立。试听复用 LocalAudioSource 的 MP4/WebCodecs、PTS 和采样裁剪，以每窗最多 2 秒 / 4 MiB、两个已排程窗加一个在途读取处理任意原支持长度；PCM 含瞬时复制最多 16 MiB，每源仍采用 8 MiB 字节读取缓存。音频出点由预先设置的 AudioBufferSourceNode.stop 控制；主线程定时器只负责补充未来分段与状态，无法把出点后的 PCM 放进输出。无音轨 / 不支持 / 读取或预取失败在音频状态栏明确提示，不回退 video 试听，不改变字幕、草稿、保存状态或接口。

显示模式为 accounts.PersonalSettings 的账号偏好，默认 Spectrum；入口位于个人设置的「音频显示」，工作区不显示切换按钮。App 通过既有设置加载/重新聚焦/30 秒检查取得偏好，以 audioMode 传给 EditorWorkbench，再传 AudioTimeline 的受控 mode；两者不持有另一份模式状态，也不拥有偏好持久化。保存设置不替换保留的编辑器或 File，因此不重置字幕、时间草稿、视频、视窗或 PCM 缓存。原音频工具栏已移除，空间交给画布；普通滚轮平移、Shift+滚轮以指针为锚缩放（兼容浏览器将 Shift 滚轮改为水平 delta 的情况）。

红色播放头支持拖动定位：AudioTimeline 在现有 pointer capture 中区分 pan / seek，复用既有 AudioViewport、timeAtX 和 onSeek；不直接持有或改写视频播放状态。定位拖动期间冻结视窗，字幕边界重叠时保留编辑优先级；边缘判断允许媒体定位的微秒舍入，契约见时间轴 README。

2026-10-29 音频画布下方增加 10px 横向滚动条，右侧垂直缩放栏收窄至 18px，倍率通过悬停提示显示。`AudioTimeline → AudioScrollbar` 传入现有 AudioViewport、时长与平移回调，滚动条只管理指针捕获，不持有第二份视窗；拖动、轨道点击和键盘均复用原平移与跟随开关，不改字幕或视频。布局和交互契约见 [时间轴 README](../frontend/src/workspace-ui/audio-timeline/README.md)。

2026-10-24 Vertical Zoom：`AudioTimeline` 本地持有独立 verticalZoom（默认 1.0，0.5–4.0），右侧原生竖直滑块实时调整 / 双击复位。Spectrum 在 UI 层对归一化 dB 能量应用 `e ** (1 / verticalZoom)` 后查既有三种状态色表；Waveform 缩放并约束峰值显示高度。每 tile 复用目标高度的量化能量、共享 ImageData 和最多三张当前 zoom 的 canvas，RAF 合并绘制，不重新解码 / FFT、不积累历史缩放图像。Worker、字幕、播放和坐标契约不变；状态随组件实例保留，不持久化到账号。实现与验证见 [时间轴 README](../frontend/src/workspace-ui/audio-timeline/README.md) 和 [垂直缩放记录](experiments/vertical-zoom.md)。

Spectrum 本体左键单击设置入点、右键设置出点，统一经 onBoundaryChange → changeTimeDraft 更新现有草稿，吸附 10ms。只在文档就绪、canEdit 通过、工作区可见、快捷键未暂停且无转换 / 待确认导入时提供回调；G / Enter 调用 commitAndAdvance。图内点击定时不 seek 视频，标尺和 Waveform 单击定位、播放头 / 边界拖动及左键拖动平移继续保留。标尺高度由 draw-ruler 导出的常量与绘制共用，没有新增时间状态或字幕副本。

`workspace-ui/cue-defaults.ts` 在本地工作区加载或导入无行 ASS 时补一条 0–2 秒空文本字幕并选中，样式为文档第一项；已有行不改动。默认 2000ms 常量与连续打轴共用，后端空文档接口保持原样。EditorWorkbench 的 hasEdits 仅在真实时间草稿、文本 / 样式编辑、提交或删除时设为 true；未修改的默认行不触发离页 / 导入替换确认，导入标记仍受保护。删空不会强制重新插入，刷新后才重新初始化。

空文档的时间草稿也传给 AudioTimeline，不再以已有选中行作为绘制入 / 出点的前提；删空后的 0 / 0 草稿可保留，只有提交才校验区间。工作区同时显式传入只读 cues；`AudioCueIntervals.tsx` 显示视窗内其他行的橙色入点 / 紫色出点虚线和底线，不持有历史副本、没有点击 / 拖动命中区。`cue-intervals.intervalPosition` / xAtTime 同时投影 Canvas 区间裁剪与 DOM 边界，裁剪处不生成假端点。当前行保留橙 / 紫可编辑实线与文字；BoundaryCaps 为两类边界提供共用的上下朝内三角，不增加命中区。`viewport.revealInterval` 仅在所选区间超出视窗时移动视窗，连续提交到已可见的下一条不会挤走前文。

边界拖动按鼠标键区分：入点左键，出点右键；出点不拦截左键，因此共享时间点可直接左击设置下一条的入点草稿。边界的右键菜单只阻止默认菜单，不重复设置时间；两种拖动都沿用原草稿与校验。

连续打轴由 `workspace-ui/commit-timing.ts` 纯函数负责：校验当前时间草稿、写回当前行，选择已有下一行；末尾才新增空文本行，起点等于本次出点、时长 2000ms、样式继承当前行。“创建新行”和“循环试听 / 提交并下一条”按钮行均已移除，保留 G / Enter 提交。页面默认行直接作为当前行写回；删除所有行后再从空草稿提交仍可创建当前行和下一条。非空文档未选择行时要求先选择，不隐式覆盖或追加。`subtitle-model/cue-order.ts` 是 CueTable、提交导航与项目设置共同的时间排序规则，下一条取自提交前显示顺序，原始 ASS 事件数组顺序保持。新增行不会按视频时长截断；若超出既有 10 小时支持范围则整次操作拒绝，保留草稿与文档。测试见 cue-defaults / commit-timing 与 `browser-tests/commit-timing-checks.mjs`。

delete-row 已纳入个人快捷键设置，默认 Ctrl / Cmd + Delete（也接受 Backspace）；共享 JSON 唯一声明四个默认别名，覆盖替换全部默认、空列表禁用、删除覆盖恢复默认，不再有固定删行分支。只有此动作额外接受 Ctrl/Meta+Delete/Backspace；输入框 / IME / 重复保护复用 allowsShortcutFocus；所有动作按共享默认与个人覆盖精确匹配修饰键，保持原始 KeyboardEvent，不复制其原型属性。按钮与快捷键统一调用 `line-edits.ts/deleteLines`（2026-11-07 扩展为多选批量删除），删除后选显示顺序的下一行、没有下一行则选上一行，删空时清除选择并重置 0 / 0 草稿；不定位或截断视频，不改变剩余 ASS 事件顺序。单元回归见 line-edits / timing-shortcuts，真实浏览器同时验证输入框和待确认导入不能被删行快捷键穿透。

2026-10-30 字幕输入焦点切换：shared/timing-shortcuts.json 的 toggle-text-focus 唯一声明默认 Tab 和 Tab / Ctrl+Space 两个 allowed_bindings；前后端要求恰选一个，并纳入现有有效绑定冲突检查。个人设置用独立下拉框复用 shortcut_overrides 保存，无模型迁移；改绑后旧 Tab 恢复原生导航，全部恢复默认回到 Tab。EditorWorkbench 由个人覆盖计算当前键位，显式传给 workspace-ui/subtitle-focus.ts；后者只在 main、音频 audio-stage（含边界滑块）与字幕 textarea 间切换，保留光标和选区。普通 timingShortcut 排除导航动作，避免进入试听分派；工作区保留转换 / 拆分 / 导入确认 / 弹窗 / 暂停 / 可见性、可编辑选中行和非全屏保护。焦点来自 DOM，不新增模式状态或改动字幕 / 时间 / 保存；长按只切换一次，IME、Shift+Tab、其他修饰组合和控件保留原行为。契约和真实浏览器验证见 [焦点切换记录](experiments/subtitle-focus.md)。

时间轴顶部标尺复现 Aegisub 3.2.2 的八档刻度和时间前缀省略：`ruler.ts` 计算可见绝对时间刻度 / 测量避让，`draw-ruler.ts` 在既有 canvas 顶部绘制；`viewport.xAtTime` 统一标尺、频谱与覆盖线坐标。没有第二套视窗或滚动状态，缩放锚点和编辑交互继续由 AudioTimeline 持有。精确契约与测试入口见 [时间轴 README](../frontend/src/workspace-ui/audio-timeline/README.md#aegisub-标尺契约)。

频谱显示沿用提取 / Hann STFT 和共享坐标，采用线性 0..Nyquist 与固定 -80..0dBFS 峰值幅度标度。`media/audio/spectrum.ts` 唯一拥有频带 / 能量契约；UI 的 `spectrum-pixels.ts` 负责峰值保留的纵向重采样与 normal / inactive / active 色表。normal 保留黑蓝青白；后两者参考 Aegisub Icy Blue HSL 参数，直接映射同一能量，而非叠加透明蓝色。draw-audio 先 normal，再按其他行联合区域重绘 inactive，最后当前时间草稿 active，重叠不累加；更改区间触发重绘，不触发分析 / 解码。draw-spectrum 的组件级 WeakMap 为每个 tile / 色表缓存一张目标物理高度图像，按需处理相交区域，DPR 变化时重建。波形共用区间背景，峰值绘制不变。深色样式限定音频区域；不更改全站主题、播放和字幕编辑入口。调查与验证见 [频谱显示记录](experiments/spectrum-display.md) 和 [区间配色记录](experiments/interval-rendering.md)。

运行和全部验证命令见 [README](../README.md)。当前已有账号/组织数据库、迁移和 Session 认证；已有项目快照存储，尚无 WebSocket 或实时协作。

真实数据库浏览器回归由 `backend/browser_tests/regression.py` 拥有隔离数据库与播种，`frontend/regression` 拥有 Playwright 场景；`scripts/test_regression_selection.py` 仅通过用例发现检查两端入口一一对应，不导入业务模块或启动服务。运行约定见 [测试说明](testing.md)。

- `backend/manage.py`、`application/{settings,urls,asgi}.py`：Django/DRF 组合根，PostgreSQL 与环境配置，默认受保护接口；`application/admin.py` 显式注册 dev 专用 Admin，`identity_admin.py` 协调账号停用与组织约束。
- `accounts`：AbstractUser（username 同时用于登录和显示）、PersonalSettings、本人密码/设置服务；AccountBackend + LoginAttempt 以 PostgreSQL 行锁共享账号登录限制，统一密码验证器设置 15–1024 字符。见 [局部契约](../backend/accounts/README.md) 与 [安全/部署契约](account-security.md)。不依赖 organizations 或 HTTP。
- `organizations`：Organization、OrganizationMembership、固定角色鉴权、成员写入与事务约束，见 [局部契约](../backend/organizations/README.md)。依赖 accounts 的公开 User 身份及 ass_format 的纯样式校验；目标用户锁在组织锁之前，多组织按 id 锁定，维护至少一名活动 organizer。
- `http_api/identity_views.py`：Session/登录/退出/本人只读身份、密码/设置、组织及成员 JSON 适配。身份、成员和项目操作者统一显示 username，无自定义显示名；改密要求两份新密码一致。organizer 不能移除或降级其他 organizer，由 organizations.services 在组织锁内重查；dev 仍受最后活动 organizer 约束。Django CSRF 中间件保护匿名登录和全部写入；身份从 Session 获取，白名单拒绝未知字段。与纯格式公开接口分离。
- `http_api/auth_security.py`：在 CSRF 前限制现有密码入口的请求体和 Admin 密码长度；将认证 backend 的重试秒数转换为 API/Admin 共用的 429 JSON/Retry-After。实际密码校验和账号计数只由 accounts 拥有，不再使用进程内 IP 缓存。
- `projects`：组织项目生命周期、固定媒体基准、有限 ASS 快照、revision 冲突保护，写入锁操作者 User → Organization → Project；契约见 [projects README](../backend/projects/README.md)，HTTP 适配在 `http_api/project_views.py`。
- `project-ui/{ProjectsPanel,ProjectForm,ProjectSettingsPage}.tsx`：列表、搜索/分页、创建弹窗和独立项目设置页。App 组合 navigation 和 app-workspace，项目保存/重载经明确接口，见 [project-ui README](../frontend/src/project-ui/README.md)。
- `media/{file-hash,file-hash.worker,media-manifest}.ts`：本地完整 SHA-256 与可播放/时长检查，Worker 分块且可取消；不读账号/组织、不上传视频。
- `shared/timing-shortcuts.json`：后端和前端共同读取的默认键位唯一来源，个人设置仅保存覆盖。
- `ass_format`：纯格式公共入口 `parse_ass` / `serialize_ass` / `empty_document`，原始行锚点适配隔离 pysubs2 保留局限，见 [局部契约](../backend/ass_format/README.md)。
- `http_api/ass_views.py`：`GET /api/ass/empty`、`POST /api/ass/import {source}` 返回 `{document}`；`POST /api/ass/export {document}` 返回 ASS 文本。400 为请求契约错误，422 为不支持或非法内容（issues；源文件导入附带 report_truncated 及定位上下文），413 为请求过大；无持久副作用。
- `frontend/src/main.tsx → App.tsx → workspace-ui/EditorWorkbench.tsx`：EditorWorkbench 通过 workspace-ui/use-edit-history 唯一拥有页面内存字幕状态和选中区间；App/account-ui/project-ui 编排 Session、组织、项目面板、设置和弹窗，navigation 统一页面 URL/历史，app-workspace 持有保留实例和项目加载，经 WorkbenchHandle 查询本地内容/导出，经 header 与 shortcutsPaused 接口组合工作区，不让会话检查卸载编辑器；通过 `project-data/ass-api.ts` 显式导入和导出字幕。前端不解析或生成 ASS。已移除原件 / 被拒原件下载及其 File 状态；只保留成功导入标记用于原有离页保护，待确认导入的 File 仅在替换确认期间暂存。常规转换状态位于顶栏；ASS 源文件兼容性报告在工作区正文中以有高度上限的只读列表显示。
- `media/LocalVideoPlayer.tsx`、`playback.ts`：本地 File/Object URL 生命周期、时间契约、焦点与 IME 快捷键过滤；不包含定位测量工具。LocalVideoPlayer 拥有视频下方的导入控件，media/use-video-source 拥有媒体 File / 固定及验证状态，通过 `controls: ReactNode` 接收 workspace-ui 提供的播放按钮与时钟，同一行显示；没有视频标题 / 文件名栏。导入使用真实按钮，项目优先通过只读文件句柄选择器选片，其他情况同步触发 hidden 文件 input；鼠标和键盘都可选片，取消不改变已选视频，校验/固定时同时禁用按钮和 input。
- LocalVideoPlayer 关闭原生 controls，在画面外下方渲染原生 range 进度条，接收受控 currentTime / duration（毫秒）和 onSeek，不持有另一份播放时间，不添加音量按钮。EditorWorkbench 的 seekPlayback 为进度条与 AudioTimeline 共用跳转入口，取消旧试听、调用 seekVideo 并立即同步显示时间，保留原播放 / 暂停状态，不修改字幕或时间草稿。验证见 [视频进度条记录](experiments/video-progress.md)。
- 2026-10-25 视频全屏：LocalVideoPlayer 使用 16px SVG 图标 / 28px 按钮，监听 Fullscreen API 更新进入/退出图标、title 和 aria-pressed；仍只全屏 video/canvas 所在 stage。EditorWorkbench 在本视频进入全屏时同步取消现有试听观察器（清理句柄保存在 ref），保留时间和播放/暂停状态。全屏中的无修饰 Space 优先普通播放/暂停，允许 video/全屏按钮焦点并阻止按钮再次激活，保留输入框/IME/重复/弹窗/工作区可见性保护；不读取时间草稿或个人试听键位。退出全屏不恢复旧试听，普通工作区恢复个人配置下的 Space/S 行为。未改后端、字幕状态或预览链路；浏览器回归见 `frontend/browser-tests/fullscreen-playback.mjs`。
- `workspace-ui/CueTable.tsx`：按时间展示行号、入、出、CPS、style、字幕文本，点击行号/文本选择字幕，并在视频可用时停止试听、暂停视频、定位到该行已应用入点，不自动播放；未加载视频仍可选择，超出片长的行保留选择与原时间并提示定位错误。此行为仅由 EditorWorkbench 的表格选择入口编排，G / Enter、删除等程序化选行继续不定位视频，不提供独立定位列；空文本以弱化色斜体 `（empty）` 占位，不写回正文。`cue-cps.ts` 只从已应用时间和当前文本派生每秒字符数，不进入 DTO 或保存数据；按 Unicode 字素统计并忽略 ASS 块、空白、标点，整数向下取整（参考 [Aegisub 网格](https://github.com/TypesettingTools/Aegisub/blob/master/src/grid_column.cpp) 与[默认计数选项](https://github.com/TypesettingTools/Aegisub/blob/master/src/libresrc/default_config.json)）。非正/非有限时长显示 `—`，不复制 Aegisub 的短时长隐藏或告警配色。回归见 cue-cps.test.ts；表格文本列占剩余宽度。
- `workspace-ui/cue-column-widths.ts` 定义字幕列默认值、可调范围和表格最小宽度（保留 180px 文本空间）；CueTable 用 colgroup/fixed layout 应用宽度并在实例内持有状态。入/出默认 100px、CPS 44px、style 88px，行号固定 44px。`CueColumnResizeHandle` 仅处理表头右边界的 Pointer Capture 与键盘动作；支持取消/失去捕获、双击默认、方向键 8px/Shift 24px 与 Home/End，宽度由 CueTable 统一约束。调宽不更换字幕或媒体实例，不写 Storage/DTO；同页历史保留实例时保留列宽，刷新或更换实例恢复默认。窄屏在表格内滚动，不挤压最后一列；验证见 [字幕表格记录](experiments/cue-table.md)。
- `shared/timing-shortcuts.json` 唯一声明可配置默认键位，`workspace-ui/timing-shortcuts.ts` 负责全部动作（含删行）的个人覆盖、校验和分派；默认 G / Enter 提交并下一条，S / Space 单次播放选区，Q / W 播放入点前 / 出点后 500ms，E / D 播放选区开头 / 结尾最多 500ms。EditorWorkbench 复用当前时间草稿和 `commitAndAdvance`，通过单一 keydown 监听器分派；I/O/J/K/U/P/L/N 不再绑定，过时提示及时间采集 / 微调按钮已移除。`media/playback.ts` 的 `auditionRange` 只截断试听范围到媒体边界，空交集不播放，不改字幕时间；`media/audio/use-audio-audition` 连接独立的 `AudioAuditionController`，以音频时钟提前排程原声道 PCM；移除 `watchPlaybackRange` 及其 RAF 出点暂停路径。控制器唯一拥有试听状态 / 位置，时间轴通过只读 getter 更新播放头 / 时钟，避免每帧重绘整张字幕表；完成时停在音频出点。开始试听只暂停 video，不定位它；普通播放 / 主动定位同步取消试听，全屏 Space 仍切换普通视频播放。试听使用独立 Worker 和有界分段预取，频谱请求不参与其取消链；隐藏 / 换片 / 卸载释放资源。契约与输出采样验证见 [独立试听记录](experiments/audio-audition.md)。映射、焦点 / IME、范围和播放生命周期回归见 timing-shortcuts / playback / range-playback 测试；本次验证见 [快捷键验收记录](experiments/aegisub-shortcuts.md)。
- `workspace-ui/TimePointControl.tsx`：入点 / 出点的同构输入控件，仅接收值与 onChange，区间状态和校验仍由 EditorWorkbench 编排；两组“当前时间 / −10ms / +10ms”按钮及其采集 / 微调回调已移除，边界滑块仍支持方向键微调。EditorWorkbench 的 main 只在鼠标点击普通按钮后接收焦点（tabIndex=-1、preventScroll），避免 Enter / Space 再次激活刚点击的按钮；键盘 / Tab 激活继续保留按钮原生行为，边界 role=slider 不转移焦点。AudioTimeline 左 / 右键操作显式聚焦 stage，右键设置出点不再遗留输入框焦点。`allowsShortcutFocus` 允许 slider 上的 Enter / Space，保留输入框 / 视频控件 / IME、修饰键、重复及 defaultPrevented 过滤；普通键盘焦点按钮 / 链接仍保留原生激活。回归见 `browser-tests/shortcut-focus-checks.mjs`。页面采用紧凑工具栏、视频与字幕编辑双栏、独立字幕表；不改变字幕数据或格式模块边界。
- `workspace-ui/ResizableWorkbench.tsx` 拥有桌面上下区域与左右分栏的布局、ResizeObserver 尺寸测量和 Pointer Capture 生命周期；接收 `media` / `editor` / `subtitles` ReactNode，不访问字幕 DTO 或媒体内部状态。默认左栏比例 44%（901–1100px 为 38%），以400px为期望宽度并受当前画面高度约束，回收两侧留白给右侧编辑区，播放控件可自然换行，通过中间 16px 命中区拖动调整；方向键微调，Shift 加大步长，Home / End 到边界，双击恢复默认。比例仅存于当前组件状态，窗口变化时重新约束，拖动不重建 video。
- `workspace-ui/workbench-sizing.ts` 唯一负责宽高边界：媒体栏通常最低 300px，高度预算不足时可更窄以贴合画面；编辑栏最低 480px；继续向右拖时按 16:9 视频宽度反推上方区域所需高度，字幕表相应缩小但最低保留 144px。最大视频宽度由整个布局剩余高度减去字幕最低高度、上下间距和视频控件/边框预算决定，不再被当前上方区域高度锁死。默认与拖动均按最终列宽预留16:9画面高度；默认列宽依据期望比例、400px期望宽度和当前上方区域的画面高度计算；手动拖动的宽度上限仍取整个布局可用高度，允许主动放大画面。列宽不再为控件额外保留画面外的宽度差额，首次轻微/竖直拖动不会额外放大；控制换行沿用现有实测高度补偿，极短窗口优先保留字幕表最低高度。向左拖恢复空间，双击清除用户比例、恢复较大的默认宽高；窗口变小时重新约束，900px 以下不启用拖动增高。CSS 的 `--subtitle-min-height` / `--divider-width` / `--video-controls-space` / `--default-media-share` 是布局测量契约，避免 JS 复制间距和断点默认值；边界回归见同目录 sizing 测试及 browser-tests/workbench-resize.mjs。
- 工作区桌面布局由窗口高度约束：上方以 clamp(348px, 54dvh - 52px, 508px) 为基础预算，并从初始布局就按默认列宽预留16:9画面高度（短窗口可收缩，继续右拖可在字幕最低高度约束内增高），右侧为音频时间轴、同一行入点 / 出点 / 样式和字幕文本编辑；下方字幕表填满剩余高度并独立滚动、固定表头。音频支持峰值波形、频谱、0.5–60 秒视窗、滚轮平移 / Shift+滚轮缩放 / 拖动平移、点击定位和字幕草稿边界显示，不包含语音识别。样式下拉框按 name 展示、以稳定 style_id 修改当前行引用；样式定义由独立 style-ui 面板经具名服务操作。
- `styles.css` 的 `.video-stage` 始终保持 16:9，以媒体栏宽度和可用高度共同限制尺寸；`.media-panel` 提供尺寸容器，以90px初始化独立进度条和播放控制预算，随后按公开布局节点实测更新，包含窄栏换行高度，禁止 flex 将视频框压扁。不同画幅片源通过 object-fit: contain 等比显示。快捷键说明展开项已删除，快捷键本身保留；时间 / 样式合并与顶栏压缩省出的高度由下方字幕列表承接。编辑器内部滚动，长错误在顶栏内滚动，不挤走字幕表。900px 以下隐藏分隔线并恢复页面纵向滚动，依次展示紧凑视频 / 播放控制、音频 / 编辑器和字幕表，返回桌面时复用用户比例和同一个 video。
- `ass-preview` 已恢复实时 ASS 渲染，核心 hook 接收 workspace-ui 注入的 serialize 函数；StyleSamplePreview 组合组件直接使用 project-data.exportAss，统一复用后端序列化。LocalVideoPlayer 通过 controls 插槽组合播放 / 字幕开关，预览状态由 EditorWorkbench 直接渲染到顶栏，媒体验证进度及取消按钮也进入顶栏，全屏包含 video/canvas；不增加媒体层对渲染器的依赖。字体管理、定位测量和手输时间跳转仍未提供；保留按字幕行定位和区间试听所需的内部 seek。`CueTable.tsx` 的时间显示排序不修改 ASS 事件顺序。

当前后端依赖是 `application → http_api → {accounts, organizations, projects, ass_format}`，`application → {accounts, organizations}` 负责 Admin 协调，`projects → {organizations, accounts, ass_format}`，`organizations → {accounts, ass_format}`，`ass_format → pysubs2`；accounts/ass_format/media 不反向感知组织。前端 `App → {account-ui, project-ui, workspace-ui, style-ui, navigation, app-workspace}`，`{project-ui, account-ui/SettingsPage} → navigation`，`app-workspace → {project-data, contracts, navigation 路由类型}`，`project-ui/workspace-ui → {project-data, media}`、`workspace-ui → ass-preview → {contracts, project-data, JASSUB}`，`project-data` / `workspace-ui` / `CueTable` 引用 `contracts`，`{workspace-ui, project-ui} → style-ui → {project-data, ass-preview, page-ui/Modal}`；App 通过 SettingsPage 的 ReactNode 插槽组合组织库，style-ui 不访问工作区内部。底层不反向依赖 UI。媒体字节不会进入转换 DTO。导出使用后端序列化器。时间采集吸附 10ms，不宣称可靠逐帧。编辑导出保留受支持语义。

## 紧凑页面顶栏（2026-11-06）

2026-11-07 编辑控件外点击：workspace-ui/EditorWorkbench 与 TimePointControl 使用独立的窄 label 关联字幕正文、入点、出点及样式控件，布局容器不再充当输入激活区；工作区普通空白鼠标点击显式聚焦 main，交互控件保持自身规则。无新增状态或模块依赖，焦点契约及浏览器回归见 [工作区模块](../frontend/src/workspace-ui/README.md#字幕输入焦点)。

[page-ui](../frontend/src/page-ui/README.md) 唯一负责 PageLayout 页面壳和 HeaderNotice 的页面局部 portal 目标，依赖 React / ReactDOM，不读取业务状态。登录/会话初始化、项目列表、个人/组织设置、项目设置、路由状态页及工作区共用 44px 顶栏和 28px 栏内按钮。保存、加载、报错、会话及预览等页面反馈由调用模块保留状态，声明 HeaderNotice 后显示到自己的顶栏，文本过长在栏内滚动，不新增内容行；隐藏工作区仍拥有独立目标。弹窗的确认和校验留在 dialog 内，不破坏焦点 / 可访问性边界。前端 UI 模块可向下依赖 page-ui，diagnostics 不导入 page-ui，而由 SettingsPage 通过 onError 接收下载错误。

诊断入口仅在个人设置正文，已移除公共顶栏、登录页及会话初始化页入口；说明保留导出内容，删除“不包含密码等认证凭证”半句。项目未校验片源时不再显示选片提示，编辑与保存的校验规则保持不变。工作区入点 / 出点 / 样式共用一行，上方编辑区域减少 52px；字幕表继续填满剩余视口。实际检查见 [紧凑布局记录](experiments/compact-layout.md)。

## 1. 阅读路径与文档所有权

| 文档 | 唯一负责的问题 |
| --- | --- |
| [product.md](product.md) | 为谁做、必须做什么、P0/P1/P2、成功标准与待确认产品假设 |
| [domain-model.md](domain-model.md) | 实体、时间/版本含义、权限、状态派生、ASS 可编辑契约与结构性操作 |
| [invariants.md](invariants.md) | 必须始终成立的业务约束及验证责任 |
| [realtime-protocol.md](realtime-protocol.md) | 命令、确认、租约、游标、重放、冲突与重连的传输语义 |
| [milestones.md](milestones.md) | 实验门槛、开发顺序、任务与验收 |
| [0001 初始决策](decisions/0001-initial-architecture.md) | 方案选择的理由、替代方案、代价和重新评估条件 |

新任务先定位涉及的不变量、命令及所属模块，再读相应测试。当前实际入口见上节；下文尚未在入口列出的协作模块均为将来实施建议。

## 2. 整体方案

推荐保留 Python + Django/DRF/Channels、PostgreSQL、Redis，以及 React + TypeScript + Vite 的模块化单体。Django 一个 ASGI 应用服务，可按实际容量运行多个进程；不是微服务。HTTP 承担持久命令和查询，WS 承担事件、在线状态和租约交互；两种入口调用同一个项目业务接口。

```mermaid
flowchart LR
    Local[用户本地视频与本地缓存] --> Media[浏览器 media Worker / video]
    Media --> UI[React 协作编辑器]
    UI -->|HTTP 命令/快照/重放/ASS| HTTP[DRF 适配层]
    UI <-->|WS 事件/租约/在线状态| WS[Channels 适配层]
    HTTP --> Domain[projects 业务命令与查询]
    WS --> Domain
    Domain --> PG[(PostgreSQL 权威状态与历史)]
    Domain --> ASS[ass_format 纯格式适配]
    WS <-->|非持久分发/在线状态| Redis[(Redis)]
```

没有媒体字节从浏览器进入后端的箭头。ASS 是允许上传的小型字幕文档，与本地视频不同。前端渲染器可消费字幕与本地视频，不得自动查找远程字体、上传诊断帧或调用云端解码。

## 3. 后端模块与依赖

P0 采用少量实际责任模块，而不是为每个候选实体建立一个 Django app。尤其把行、租约、审核、样式放在同一项目业务边界中，避免拆成互相依赖的 subtitles/reviews/locks 服务。

| 建议模块 | 所有权与公共接口 | 禁止依赖 |
| --- | --- | --- |
| accounts | 已实现 User、Session 身份/本人密码和设置；不建立全局工种体系 | 不依赖组织、项目、传输层 |
| organizations | 已实现多组织、固定角色、组织模板与鉴权/最后活动管理者约束 | 依赖 accounts 和 ass_format 公开纯校验；停用协调在 application |
| ass_format | 纯解析/预检/序列化/文本子集验证，输入字节或明确 DTO，输出文档数据/问题列表；无 ORM/网络副作用 | 不依赖 Django 项目模型、React、Redis |
| projects | 项目/成员/媒体基准/样式/字幕/审核/租约/历史/回执的唯一数据所有者；公开 `commands` 和 `queries` 的具名操作及结果 DTO | 不依赖 HTTP、WS、Redis 或前端；不自行广播 |
| http_api | 身份提取、CSRF、请求验证、命令映射、快照/重放/导入导出响应；提交后触发通知 | 不访问 projects 私有 ORM 模型，不重新实现审核/锁规则 |
| collaboration | Channels 连接、Origin 检查、逐次鉴权、事件发送、水位轮询、租约传输和 Redis 在线状态；广播只发送安全投影 | 不直接修改项目模型，不把 Redis 当租约或历史来源 |
| application | ASGI/路由/配置及组合根；连接 HTTP 提交回调与 collaboration 通知函数 | 业务模块不反向依赖此层 |

```mermaid
flowchart TD
    application --> http_api
    application --> collaboration
    http_api --> projects
    http_api --> accounts
    http_api --> organizations
    organizations --> accounts
    organizations --> ass_format
    http_api --> ass_format
    http_api --> collaboration
    collaboration --> projects
    collaboration --> accounts
    projects --> accounts
    projects --> ass_format
```

箭头表示“允许导入”，不表示每个文件必须导入。http_api → collaboration 仅用于提交后的通知入口，该入口不导入 http_api；projects 返回已提交事件信息，业务层不反向调用通知。accounts/ass_format 是底层，organizations 位于 accounts 上层，所有依赖保持无环。Django 设置由组合根安装各模块，不算业务逆向导入。

首个 M1 验证任务的无持久副作用 ASS 转换接口可直接调用 ass_format 公开接口；正式项目导入、保存与导出仍由 projects 执行权限、快照及事务规则。

projects 内按具体职责组织聚焦文件：模型定义、权限、时间与文本校验、行命令、审核命令、租约命令、项目/样式命令、导入导出编排、查询和日志记录。公开入口与固定事务顺序放在局部 README；内部命令可共享少量事务/鉴权帮助函数，但不互相循环调用。业务操作直接使用 ORM，不机械引入 Repository/Factory、通用事件总线或多层 Service。

其他模块只通过公开命令/查询读取数据，即便同处一个进程也不导入私有 models。`projects` 是一个项目编辑业务模块，不是承载登录、媒体解码、UI 或任意共享工具的杂物箱；将来出现独立生命周期再按证据提取。

## 本机草稿保存与恢复

EditorWorkbench 观察编辑历史中的不可变 ASS 文档与未应用时间，project-data 继续负责项目 HTTP 保存及 revision 校验。新的 [workspace-drafts](../frontend/src/workspace-drafts/README.md) 只负责本机恢复副本，使用账号、组织、项目和标签页身份进行隔离。通过 `sessionStorage` 延续刷新身份，通过 Web Locks 给复制标签页分配不同 ID。项目恢复前读取最新服务端 revision，冲突时保留可导出的草稿。服务器成功回执更新保存基准，再清理已提交内容或按新 revision 保留剩余输入。用户可以显式恢复已关闭标签页的草稿。

未选行的时间草稿记录输入基准，恢复后仍能区分初始出点与清空选择后的零出点。QC 和诊断复用该判断，诊断和本机草稿再结合当前字幕文档基准。恢复、放弃和导出用共享锁排除活动来源页，并按记录 ID 核对归属和代次。退出组织成功后，App 更新成员角色，保留 dev 权限可访问的组织，先尝试删除明确放弃的活跃草稿，再刷新组织列表和个人设置。

真实数据保护回归见 `frontend/regression/data-protection.spec.mjs`：独立 organizer HTTP 撤权后保留只读工作区及完整本机稿；项目保存真提交后截断响应，保留旧确认 revision、不自动重试，允许备份和明确重载恢复。非法原始时间保留在输入/IndexedDB，ASS 只导出已应用文档。测试通过既有公开路径注入故障，无新增业务接口或依赖；执行记录和覆盖边界见 [测试说明](testing.md#数据保护回归2026-11-22) 与 [覆盖矩阵](testing-coverage.md)。

## 4. 前端模块与数据所有权

下表包含未来协作结构；ass-preview 已实现本地实时预览，project-data 的 WS/协作状态等仍是未来设计。当前依赖以文首可运行入口为准。

| 模块 | 职责与接口 |
| --- | --- |
| contracts | HTTP/WS 的类型、错误类别与无副作用数据结构；不把后端 ORM 模型自动当成客户端模型 |
| project-data | HTTP/WS 客户端、服务器副本、连续序号应用、回执关联与重同步；独立草稿身份/代次、未决命令持久化和恢复也由此模块负责，规则见协议第 3/5 节；不依赖 UI 或媒体，不引入通用离线队列 |
| workspace-drafts | 标签页与记录身份、IndexedDB 事务及本机快照写入，依赖 contracts 和浏览器 API |
| media | 文件选择、本地校验 Worker、播放/跳转/试听、未来峰值缓存；只输出播放接口、验证状态和允许的元数据，禁止依赖网络客户端 |
| ass-preview | 本地字幕渲染与字体能力提示；接收字幕快照/本地 video 句柄，第三方引擎封装在这里，不承担保存和业务权限 |
| workspace-ui | 字幕列表、时间输入、翻译/审核队列、样式管理、历史视图和冲突界面；组合 project-data/media/ass-preview；快捷键只在正确焦点与非 IME composition 时工作 |
| app | 登录与路由、页面组合、会话生命周期和全局错误出口 |

依赖是 `app → workspace-ui → {project-data,media,ass-preview} → contracts`，app 也可直接组合底层公共接口。底层模块不引用页面组件。media 不读取全局 store；UI 用显式参数把当前行/视频位置连接起来。共享服务器状态与当前选中行、播放时间、未提交草稿分别管理，远端更新不能抹掉本地输入。

最初只用足够的 React 状态管理与一个明确的服务器副本；不同时引入多个争夺字幕权威的缓存库。列表窗口化、Worker 和渲染器按真实压力选择；UI 套件待交互原型后确定，不 fork 完整字幕编辑器。

## 5. 核心调用路径

### 保存一行

1. UI 在媒体验证通过后请求整行租约；project-data 保存其会话与 token。用户输入留在本地草稿。
2. 停输/周期生成冻结的 HTTP 命令，先在本地持久化命令 ID、请求、预期版本及草稿 ID/代次，再发送；落盘失败不发送。服务端限制可写字段并调用统一命令。其他持久命令同样遵循此发送前约束。
3. projects 开短事务，锁 Project，重查权限和幂等回执，再查租约/行版本/输入约束；写数据、序号、历史和成功回执，原子提交。
4. HTTP 成功响应给调用者；适配层在提交后尝试通知 collaboration，经 Redis 分发已提交事件。通知失败不回滚已提交保存，也不把它报告成“未保存”。
5. 其他窗口按连续序号应用；丢消息由数据库重放补齐。发起窗口用回执确认对应草稿代次，同时也按序处理项目事件，不能跳游标。

审核、成员修改、样式修改、删除采用同样的事务入口。取锁/续期也走 projects 的短事务，但不改变 project_seq。具体前置条件与失败恢复由协议统一定义。

### 读取、导入与导出

P0 一致快照采用同一 Project 事务锁，在锁内读取完整的项目状态并复制为 DTO，然后释放锁再编码/传输。项目初始化事务成功后，所有项目写入都取同一锁，保证不会混合多个时点；这是规模受限的简单方案，不应在锁内进行文件格式化或网络发送。若 5,000 行压力导致锁时间超预算，再评估 PostgreSQL 一致性读事务，不先引入快照服务。

ASS 预检在事务外执行并有大小/耗时限制，失败文件不持久化，原件仍由本地 File 提供；成功提交时重新校验原件摘要、项目空状态、权限、预期序号与样式版本，并将原件和业务数据一次写入或全部回滚。导出先取带 project_seq 的一致快照，再由 ass_format 生成文件。已导入原件有独立受权下载入口，不能被工作稿导出替代。

## 6. 持久化、同步与运维边界

PostgreSQL 保存所有业务状态、EditLease、版本、ChangeEvent/成功回执、成功导入的受限 ASS 原件。Redis 只承担 Channels 消息分发及可丢失在线状态；重启后在线状态可重新登记，租约不会凭空变成可覆盖权限。Channels 的异步消费者通过同步事务适配调用 projects，整个事务留在一个同步执行单元内，不能在持有数据库锁时跨 await 等待网络。

推荐每项目短事务串行写入：它把项目序号、权限、审核与样式竞态统一到一个锁顺序，适合初期 3–10 人的小组。代价是热点项目吞吐上限与大批量操作阻塞，必须通过 S4 压测；不能在未测量时承诺无限扩展。

Channels 分发可丢失组消息，因此 WS 不是可靠日志。提交后广播只提供低延迟；消费者按固定周期从数据库查询水位/权限，客户端可通过 HTTP 独立校验并重放。它也覆盖“提交后进程在广播前崩溃”和“最后一条消息丢失”。P0 不新增可靠消息队列/outbox worker；若后来要求更严格推送时延或规模，再明确记录决策。依据：[Channels channel layer 规范](https://channels.readthedocs.io/en/stable/channel_layer_spec.html)、[Django 提交后回调](https://docs.djangoproject.com/en/5.2/topics/db/transactions/#performing-actions-after-commit)。

Alpha 期间保留项目全部业务历史与成功命令回执，不截断审计；重放可以设有界窗口，过旧客户端走全量快照。未来留存/脱敏策略需保留幂等安全边界。日志只记录命令 ID、序号、错误与必要耗时，不默认记录字幕全文/租约 token/媒体路径。备份必须涵盖数据库、ASS 原件和恢复所需配置，恢复后客户端强制重新同步和取锁。

备份恢复可能生成与旧缓存序号相同的另一段历史，水位大小不能识别它。[D-R1](decisions/0001-initial-architecture.md#d-r1) 已选择显式恢复代号；字段及切换细节推迟到相关恢复机制开发阶段，不作为首个媒体/ASS 验证任务的前置工作。普通应用进程/Redis 重启不等同于数据库回退。

## 7. 权限与安全边界

当前切片以 [user-system](user-system.md) 为权限权威：站点 dev=is_superuser，组织固定 organizer/member。普通成员不按打轴/翻译/校对限制；不实现动态 RBAC 或项目级权限矩阵。以下 WS/项目安全语义仅为后续方向。

推荐同源部署与 Django session cookie（HttpOnly、Secure、适当 SameSite），HTTP 写请求校验 CSRF；WS 校验可信 Origin 与认证会话，握手通过不等于永久授权。每次命令、重放和数据发送都重查项目权限；活动连接定期复核会话/成员关系，撤权信号只是加速，不能依赖可能丢失的广播完成撤权。

客户端不被视为可信：时间、样式引用、可编辑字段、review 绑定、项目归属和版本全部在服务端验证。租约 token 是私密凭证，事件里只展示占用者与到期提示。字幕/ASS 作为不可信文本；HTML 转义，格式解析限制大小/行数/复杂度，渲染器不执行输入、不自动请求任意外部资源。导入许可不等于允许访问其中的本地路径。

媒体摘要可能暴露文件可识别性，仅成员可读，不建立全局可枚举的文件查询。网络只允许产品规定的元数据，字体默认随应用合法分发或用户本地选择；未解决字体授权/缺字提示前不能承诺各设备显示完全相同。

## 8. 技术事实、候选组件与验证状态

下列资料于 2026-10-22 查阅；它们说明能力/限制，不是本项目实验结果。实现时重新确认具体版本、维护状态、许可证及传递依赖，不在 Planning 阶段安装或锁定版本。

| 候选/事实 | 设计结论与来源 |
| --- | --- |
| 原生 video | currentTime 设置是寻址，不自动证明逐帧；requestVideoFrameCallback 的 mediaTime 可辅助观测实际帧。按 S1 实测，不能把 `1/fps` 加减等同 VFR 逐帧。[currentTime](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/currentTime)、[帧回调](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback) |
| 容器与文件访问 | 扩展名不能决定编码可播放；标准选片作基线，持久句柄只做增强。[媒体容器说明](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Containers)、[File System API](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API) |
| 增量哈希 | SubtleCrypto.digest 不接受流式输入；推荐 Worker 顺序读取固定大小块，交给增量 SHA-256，不能散列各块再拼接摘要充当文件 SHA-256。hash-wasm 是支持分块输入的候选，需核验实际发行包及许可证。[MDN digest](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest)、[hash-wasm 官方仓库](https://github.com/Daninet/hash-wasm) |
| 波形 | wavesurfer.js（BSD-3-Clause 候选）可评估显示与区间交互，不能当作长视频低内存解码方案；官方说明大音频整段解码存在内存风险，须验证本地分段解码/峰值方案。[官方仓库及 FAQ](https://github.com/katspaugh/wavesurfer.js) |
| ASS 渲染 | 当前恢复并固定 JASSUB 2.5.23：本地 Worker/WASM、同源中文 fallback、实时 Track 更新、跨源隔离与单线程路径均已在 Chrome 合成实测。色彩及失败清理适配见预览模块；Safari/Firefox 仍待实测。wrapper、WASM 及传递依赖许可证不同，不能把整个发行包概括为 MIT，见实验记录。渲染能力不决定可编辑子集。[JASSUB](https://github.com/ThaUnknown/jassub)、[libass](https://github.com/libass/libass) |
| ASS 格式 | pysubs2（MIT）可作为解析/测试候选，但不能未验证就承担原始数据保真；通过 ass_format 隔离依赖，必要时为严格子集做小型保留适配。[官方文档](https://pysubs2.readthedocs.io/en/latest/) |
| Redis | 许可证与版本有关，不能把所有新版本都当成 BSD；M0 记录使用版本和许可路径。若不符合分发要求，再评估替代实现并实测 channels_redis，不能仅凭协议相似认定兼容。[Redis 许可证表](https://redis.io/legal/licenses/) |

## 9. 验证与后续维护

2026-11-11 回归基础：统一运行和覆盖索引见 [测试运行手册](testing.md)，审计/首轮范围见 [实施计划](plans/regression-testing.md)。`application.test_settings` 固定本机专用测试库连接，Django 创建并销毁独有测试数据库；`browser_tests.regression` 用 LiveServerTestCase 编排真实后端、隔离数据和 FFmpeg 合成视频，`frontend/regression` 复用已有 Playwright 包并管理 Vite/Chromium。测试编排向下依赖现有公开服务，不增加产品接口或改变业务模块依赖；纯规则/权限/样式继续复用既有 Django/Vitest/独立 JASSUB 测试。GitHub Actions 按用户要求暂缓，workflow 草案仅保留本地并由 `.gitignore` 忽略，当前统一入口为本地测试命令。

测试分层为纯格式/状态测试、PostgreSQL 事务竞争测试、HTTP/WS 契约与故障注入、浏览器端到端测试、真实用户打轴验收。按 [不变量](invariants.md) 建立测试索引，按 [里程碑](milestones.md) 把实时协作放到早期可测切片。所有数据修改入口都应被同一组业务测试覆盖，不为每种传输重复实现规则。

首个切片已建立格式 / HTTP 契约 / 时间与快捷键测试，执行结果见实验记录；当前只检查实际模块的依赖方向，未来协作事务和恢复验证尚未执行。每个任务更新涉及的公共接口与架构说明，只在出现实际职责分离需求时提取新模块。

## main / audio 集成约束

2026-10-23：用户选择 audio 精简打轴工作流（提交并下一行、末行续行，移除旧采集/微调/循环/创建按钮）。保留 main 的账号/组织、个人快捷键和项目保存契约。Ctrl/Cmd+Delete/Backspace 为删行默认键；2026-10-24 已将 delete-row 纳入共享默认与个人设置覆盖表。shared 默认 commit 标签与实际行为一致。时间轴边界与提交/删除统一受 canEdit 保护，账号弹窗、隐藏或未验证片源时不能通过新交互修改草稿/字幕。

EditorWorkbench 的保护状态同时服务 beforeunload 与 WorkbenchHandle.leaveState：实际未保存的文档/时间输入、忙碌和待确认导入受保护；项目或媒体存在本身不触发保护。默认首行只用于本地空文档/空 ASS 导入，打开项目不隐式改写已保存快照。集成状态与验证见 [执行记录](plans/main-audio-integration.md)。

## 前端导航与工作区生命周期

2026-12-03 顶栏移除常驻「重新加载项目」及 App → EditorWorkbench 的 onReload 参数；保留 app-workspace.useWorkspace.reload，供未来有明确需求的上下文恢复流程复用。当前主动获取服务器正文使用浏览器刷新，未新增菜单/快捷键/冲突入口；后续接入必须沿用 App 未保存保护、成功替换后才清理明确放弃的草稿，轮询仍不得接纳远端正文。设计理由、接口与失败语义见 [项目重载入口约定](../frontend/src/app-workspace/README.md#项目重载入口约定2026-12-03)。

2026-11-21 离开确认：`workspace-ui/workspace-changes` 统一按保存快照内容和原始时间输入投影未保存状态；`app-workspace/navigation-transition` 只计算路由的离开/替换边界，App 通过工作台显式接口保存、放弃或取消。保存失败不跳转，未应用时间必须返回处理或明确放弃；新标签页仍独立。无新增持久字段/API/反向依赖。契约与本轮验证限制见 [离开确认记录](plans/workspace-navigation-guard.md)。

首页 `/` 保持根地址并展示当前可访问组织的项目列表，所有页面的 CueRelay 标题经 navigation.HomeLink 返回首页；EditorWorkbench 通过 title 插槽接收链接，保持 workspace-ui 不依赖 navigation。回首页在路由提交前检查未保存改动；无改动或「保存并离开」后隐藏保留实例，历史可恢复；「明确放弃并继续」清除原实例及活跃草稿，历史重返加载服务器快照。

2026-10-24：页面路径由 [navigation](../frontend/src/navigation/README.md) 唯一定义，采用原生 History API 和真实链接。App 根据是否离开工作区或替换当前实例，在 commit 前检查实际未保存状态并编排确认；popstate 先恢复已提交历史条目，取消不改页面，确认重放原跨度。入口默认组织只用于 `/` 和 `/projects`，登录、刷新、直接访问不能覆盖显式组织/项目地址。工作区新开列表不改变本页 visible，同页返回列表才隐藏并暂停。

App 分别管理组织列表和个人设置的数据版本与反馈版本。当前账号 epoch 内，成功数据按发起顺序接纳，不等待更晚发起且尚未成功的请求；暂时失败只更新反馈，不推进数据版本，不能遮蔽较早成功返回的撤权结果。较新成功数据阻止旧数据覆盖；较新反馈阻止旧错误重现或旧成功清除新错误。个人设置另按各字段的写入版本合并。会话检查错误也单独保存，重试成功清除，不覆盖草稿操作等其他反馈。App 与 ProjectsPanel 共用无外部依赖的 [request-state/ReadOrder](../frontend/src/request-state/README.md)，调用方负责 epoch/查询生命周期隔离；项目列表的明确权限/资源拒绝属于权威数据结果，同查询后台刷新不作废在途读取，切查询/组织/可用性或卸载才作废。身份失效由账号客户端单独决定：请求发出后已有成功会话/登录/退出确认时，迟到的认证失败作为 request_superseded 静默丢弃；仅发起但未成功的身份检查不屏蔽真实认证失败。

工作区按登录会话及项目接口加载，个人设置暂不可用时使用当前账号已知设置或默认值。账号接纳只完成所有权/路由/默认设置切换，随后后台加载上下文，不阻塞已明确放弃的旧草稿清理。项目列表的本地工作区链接使用已知路由/选择组织 ID，不依赖组织对象是否加载成功；默认组织未知时入口禁用，成功确定组织或确认无组织后开放，实例的草稿范围保持固定。退出组织并处理明确放弃的草稿后解除 busy，再独立刷新上下文；项目列表停在通用 `/projects`，直到收到成功的组织列表响应，再从中选择可访问组织，不等待个人设置。显式组织地址继续按原路由规则处理。补充 review 的实现与验证见 [11-18 修复记录](plans/context-refresh-review-2026-11-18.md) 和 [11-19 反馈修复](plans/context-refresh-follow-up-2026-11-19.md)。

[app-workspace](../frontend/src/app-workspace/README.md) 负责单个保留实例、指定资源加载、创建 File 交接、保存/重载和归档/撤权观察。新项目/组织/账号、明确重载或离开前明确放弃更换/清空实例；同文档历史重返同项目和轮询只观察归档，不替换内存文档/revision。同一账号/项目的路由读取、reload 和后台状态检查共用 ReadOrder，clear/替换/会话禁用使旧上下文失效；状态数据遵循顺序，路由恢复另以本次路由发起版本为门槛：只有有效的新成功检查能恢复，双暂时失败保留路由重试，旧隐藏轮询成功不能清除新路由错误；每次路由尝试同步记录恢复事实，与后续权限状态独立；后来撤权后迟到的旧路由错误不能隐藏只读编辑器，迟到取消也不能触发多余重读。工作区独立持有项目检查反馈，成功恢复只清除该项目错误，不触及 App 的资源/用户操作消息。save 确认归档时建立新状态屏障，旧 active 轮询不能解除只读，真正较新成功仍可恢复。显式 reload 可以采用被较新成功状态确认的相同 revision/status 快照；较新拒绝、归档确认或不同 revision 阻止替换，返回 false 并保留原实例及持久草稿。预期 request_superseded 在观察路径静默处理，尚未恢复的工作区路由/当前列表读取被取代时直接重读资源，不依赖组织接口成功。列表另外持有每查询的 pending 计数与最后有效末页，finally 无条件收尾；旧总数在较新请求尚未结束时不能跳转，全部结束后仍可按有效总数校正越界页，暂时失败只保留反馈；用户切换过滤条件或手动页码（含重选标签回首页）清除旧查询反馈，同查询重试和自动校正继续保留相关错误。搜索防抖只提交与已生效查询不同的最终值，改回原值不重置页码、反馈或请求。职责与验证见 [资源响应补修](plans/resource-response-review-2026-11-19.md) 与 [五项复核修复](plans/resource-response-follow-up-2026-11-19.md)。字幕与草稿仍归 EditorWorkbench，File/Object URL 归 LocalVideoPlayer，底层不依赖导航。工作区恢复副本由 workspace-drafts 保存在本机 IndexedDB。部署和验证见 [运行契约](frontend-deployment.md) 与 [导航记录](experiments/frontend-navigation.md)。

2026-10-24 设置页：项目列表右上角统一通过真实「设置」链接进入 `/settings` 或带组织上下文的个人设置地址；组织设置为 `/organizations/:organizationId/settings/organization`，旧 `/organizations/:organizationId/settings` 由既有入口规范化流程 replace 到新地址。`account-ui/SettingsPage` 只组合页面布局和 PersonalPanel / MembersPanel，App 保留账号、组织和退出保护编排；路由仍由 navigation 唯一定义。默认新开设置页不改变来源工作区；同文档离开工作区前检查未保存改动；取消留在原页，无改动或保存成功后浏览设置隐藏并保留实例，明确放弃则清空原实例和活跃草稿；跨组织仍经原保护步骤，退出或移除自己也检查隐藏实例。列表不再提供「返回工作区」，同文档浏览器历史恢复原工作区，项目链接默认新开独立工作区。同文档内存保留与刷新/新标签页的独立状态边界不变。验证和限制见 [设置页记录](experiments/settings-pages.md)。

2026-10-24 标签页规则：navigation.RouteLink 默认新标签页并隔离 opener，HomeLink、设置页内个人/组织分类和错误页返回入口显式使用当前页；组织下拉仅出现在首页/项目列表。新建项目为列表本地操作：App 先处理保留工作区保护，再由 ProjectsPanel 打开 ProjectForm 单页弹窗，在本标签页选片、创建并 adopt 工作区；只有成功后才 push 项目 URL。旧创建地址规范到组织列表，无独立创建路由或跨窗口 File 交接。个人设置与本地工作区各增加带组织的上下文 URL，保证新 tab 不静默选回默认组织，保留原无组织入口。详情及验证见 [标签页记录](experiments/tab-navigation.md)。

2026-10-24 音频显示偏好：accounts.0004 添加 audio_display_mode（waveform/spectrum，默认 spectrum，数据库检查约束）。GET/PATCH /api/me/settings 在既有 Session/CSRF/账号一致性边界内扩展此字段；PATCH 接受非空字段子集，未提交字段保留，旧快捷键请求继续兼容。PersonalPanel 显式保存，App 沿用原有设置检查应用到已打开的工作区，无新增标签页通信/草稿存储。运行与验证见 [音频显示设置记录](experiments/audio-preferences.md)。

2026-10-24 创建弹窗修正：名称/说明和视频/字幕合并为同一表单；新建按钮留在当前列表，不新开 tab。Modal 的 cancel 处理只响应自身 target，文件 input 的冒泡取消不会关闭整份表单；真正 Escape/明确取消继续工作，忙碌时禁止误关。职责与验证见 [project-ui](../frontend/src/project-ui/README.md) 和 [创建表单记录](experiments/project-form.md)。

2026-10-24 项目设置页：项目列表移除打开/只读查看按钮，以项目名称进入工作区；管理操作直接显示项目设置及归档/恢复，不再折叠。navigation 新增 `/organizations/:organizationId/projects/:projectId/settings`，App 组合 project-ui/ProjectSettingsPage，设置页经 project-data 读取并更新名称/说明，保持 revision 冲突校验和显式刷新，不修改保留工作区的文档或 revision。ProjectForm 仅负责创建。沿用 organizer/dev 管理权限、归档只读及 RouteLink 新标签页规则；详情和浏览器回归见 [project-ui](../frontend/src/project-ui/README.md)。

2026-10-25 项目样式入口移至项目设置，项目工作区顶部移除入口，本地工作区保留。所有成员可进入设置管理活动项目样式；名称/说明仍仅 organizer/dev 修改，归档样式只读。ProjectSettingsPage 拥有一份 ProjectDetail/revision，元数据与样式串行写入，名称/说明草稿独立；样式操作使用已保存字幕，无需视频，不提交工作区草稿。已打开工作区保持旧文档/revision，保存正常冲突，显式重载后才采用新样式。app-workspace 不再提供样式回调。共享纯排序下移 subtitle-model，`{project-ui, workspace-ui} → subtitle-model → contracts`，避免项目设置依赖编辑器内部。验证见 [实施记录](plans/project-styles-in-settings.md)。

2026-10-26 现有项目的组织模板导入支持多选，通过 `import_many` 具名操作一次提交整批，复用 `projects.document_styles.import_templates` 与新建项目相同的模板快照校验/纯格式转换。沿用原事务、锁顺序和 revision 检查，只持久化一次；任一项失败整批不保存，前端保留选择与输入。旧单模板 import 继续兼容，未增加模块间依赖；API 与测试入口见 [样式管理](style-management.md)。

2026-10-26 审计修复：样式数值使用无上下文的精确 Decimal 边界比较；个人快捷键请求期间冻结输入/录制/恢复操作；API 代理 JSON 请求预算明确为 3MiB，ASS 仍限制 1MiB。projects 的只读 check_style_migration 复用纯格式升级验证器，固定 v1 历史夹具保护严格拒绝及整体回滚，不新增业务模块间依赖。修复决策、运行命令与结果见 [实施记录](plans/repository-audit-fixes-2026-10-26.md)。


## 问题诊断与一键导出（2026-10-30）

[浏览器 diagnostics](../frontend/src/diagnostics/README.md) 独立拥有格式、安全白名单、有界记录、IndexedDB 与中文 JSON 导出；[后端 diagnostics](../backend/diagnostics/README.md) 拥有 HTTP 关联及安全 JSON 日志。依赖方向是 `{App, account-ui, project-data, workspace-ui, media, ass-preview} → diagnostics → {contracts, 浏览器 API}`、`application → diagnostics → Django/标准库`，无反向业务导入。Worker 仅复用 diagnostics/safety 纯函数和格式类型，不引入账号或工作区依赖。

2026-11-06 用户诊断归属：App 通过 `provideAccountStatus` 提供只读用户和当前组织，诊断叶子在账号/代次/组织校验后仅导出用户名、用户 ID、dev 身份及组织角色/管理权限。`environment.account` 和下载文件名复用同一投影与导出时间，用户名进行文件名安全替换/长度限制；用户不可用明确标记，不回退旧账号。元数据仅在导出时读取，不落诊断存储、不增加请求，禁止复制完整用户对象或密码/令牌等认证凭证。字段和回归入口见诊断模块 README / export.test.ts。

EditorWorkbench/媒体层通过显式事件和只读状态 getter 接入；编辑观察器消费已有不可变状态引用；普通编辑在现有分组边界/诊断停输定时器/导出前生成字幕逐行差异，明确的时间平移/全部替换则消费实际 EditStep 上的安全有界描述并跳过该步全量 diff（包括对应 undo/redo，见入口批量契约）。不读写私有业务状态，不更改撤销分组。字幕、媒体、保存 revision、历史的原有所有权不变。默认允许实际编辑正文；禁止采集认证信息、原始请求/响应/console、媒体内容、文件名/路径/摘要或完整字幕快照。原始错误文本可能回显密码，故仅采集安全错误类型/源码位置。

默认 1500 条、普通每条 16KiB、批量每条 8KiB、总事件 2MiB、24 小时，2 秒批写；按旧事件淘汰，记录缺失/脱敏/截断和内存降级。全部替换在命中行收集完整凭证值，再检查样本脱敏后仍可见的副本，包括来自未采样行的值。IndexedDB 物理版本 5 在升级事务内遮挡旧 replace_all 文本。登录、退出更新独立的浏览器诊断代次，无头响应通过新的会话观察确认。被动观察保留 CSRF 初始化，认证的会话变更只作用在副本上。普通请求沿用 Django SessionMiddleware 的响应处理。诊断在会话查询前读取共享 fence，并在事务中比较最新状态。观察到过期时即使 Cookie 同代也轮换 fence、清空旧记录；迟到观察无法用旧 fence 重新绑定、写入或导出。批写及导出共用 fence 检查。跨页内存失效通知弃用接收页的账号状态，同时保留同账号冻结页降级的正常读取。无共享读写或通知时的边界见 [诊断账号生命周期](../frontend/src/diagnostics/README.md#安全与账号生命周期)。

`diagnostics/errors` 的 `captureDiagnosticOrigin()` 在操作起点捕获账号代次及页面上下文，`reportFailure` 必须显式接收此 origin；同账号切页保留原组织/项目，账号变化丢弃旧错误，业务模块仍向下依赖诊断叶子。身份确认取消待写定时器时重置句柄，后续事件继续 2 秒批写。

账号、项目与 ASS 客户端共用 HTTP 包装，X-Request-ID 追踪单次请求；后端最外层中间件覆盖成功、认证/CSRF 拒绝、冲突和异常。无响应标记结果未知，不推断服务端未提交。服务端默认 stderr JSON 行，可选单进程 5MiB × 4 轮换文件；多进程交给部署日志管理器做有界轮换。维护者按 requestId 查询，不新增日志下载接口。未来 command_id 与本次 requestId 含义不同，未提前实现协作框架。详细格式/接入/运维与已知限制见模块 README，实际验证见 [诊断验证记录](experiments/diagnostics-v1.md)。

## 字幕行菜单与批量操作（2026-11-07）

字幕行右键菜单、Ctrl/Cmd 多选 / Shift 连选、插入 / 视频帧插入 / 重复 / 帧前后分割 / 剪切复制粘贴 / 四字段粘贴覆盖统一接入既有内存编辑历史。列表继续时间排序，文档 cues 顺序拥有导出 Dialogue 顺序；source ID / 新行可选 ass_fields 仅保留元数据，项目原始模板不替换。`line-selection` / `line-edits` 是纯转换，`use-line-commands` 编排实际帧时间和系统剪贴板，并校验迟到响应的快照、可见性及权限。`http_api → ass_format/clipboard → codec` 为无状态转换，无项目或数据库写入；设置通过原共享 JSON 声明新命令和默认。通用 Modal 下移 page-ui，避免 workspace-ui 与 account-ui 的反向依赖。规则、公开契约与验证入口见 [字幕行操作](subtitle-line-operations.md)。

2026-11-19 字幕行合并：`workspace-ui/use-line-commands → subtitle-model/cue-merge` 按文档顺序合并选中 ID，保留首条的身份和元数据。命令经既有 `project-data/ass-api → /api/ass/export → ass_format/codec` 校验完整候选快照，当前工作区、权限和选择仍有效时提交一次内存历史。保存、草稿和预览继续消费同一文档。行为与上游源码见 [合并字幕行](subtitle-line-operations.md#合并字幕行)。

## 组织默认术语表与项目副本

2026-11-13（调整2026-11-12首版）：glossary拥有组织唯一默认表、词条及fork快照；projects拥有可空关联、独立关联版本、有效表解析和包含归档的使用计数。`projects/glossary_services → glossary/services → organizations/accounts`，无反向私有ORM或signals。项目默认只读组织表；成员明确fork当前组织词条后，自由维护副本，复制后的新旧词条无区别，不再同步/回写。组织默认只在「设置→组织设置」维护；App通过organizationGlossary插槽组合公开UI，account-ui只做布局。organizer/dev可切回默认，旧表/词条不合并删除；既有显式关联迁移保留。

前端 `{App,workspace-ui,project-ui} → glossary-ui → glossary-data/contracts`，复用表单、分页和冲突草稿；工作区与QC共用侧栏。术语/fork只更新独立资源及关联列，不touch字幕revision/document/保存基准，插入才进入正常字幕历史。打开/返回/明确刷新时获取最新数据，无多人实时同步。迁移 glossary.0002 / projects.0004、锁序/权限/归档/接口见 [当前术语契约](glossary.md)、[后端模块](../backend/glossary/README.md) 和 [本轮验证](experiments/organization-glossary.md)。

## 可重复的浏览器验收编排（2026-11-22）

2026-12-05旧测试维护：Vitest与独立浏览器/平台测试显式分界；修复中的旧专项默认使用锁定Playwright配套Chromium并等待完整关闭，不依赖系统更新器。HTTP夹具仅拥有明确的设置读取；离页/选行/QC断言遵守现有产品契约，无产品代码或依赖方向变化。当前统一入口62场景，数量及实际执行结果分别维护于[覆盖矩阵](testing-coverage.md)与[修复记录](plans/legacy-test-repairs.md)。


`backend/browser_tests/regression_fixture.py` 统一拥有测试库守卫、真实账号/项目和8秒合成媒体；`regression.py` 仍显式逐一选择统一Chromium场景，`platforms.py` 组合相同夹具提供独立平台/媒体/生产专项，不继承整套统一测试。`scripts/run_isolated_regression.py → {一次性PostgreSQL, Django测试入口, scripts/browser-regression}` 提供逐场空Vite缓存、envFile:false、独立证据、真实日志及服务清理；默认统一入口与产品模块依赖不变。辅助入口与故障场景通过真实公开HTTP/服务向下验证，不添加产品诊断接口。Firefox/WebKit仍属兼容性评估，不扩大产品支持范围；命令、资源预算与手工边界见 [测试手册](testing.md) 和 [本轮计划](plans/e2e-aux-media-failures-2026-11-22.md)。

## 浏览器自动打空轴（2026-12-19）

`workspace-ui → media/vad → {media/audio/LocalAudioSource, onnxruntime-web/wasm}` 仅本地分段检测，独立按需单线程 Worker 输出原容器秒区间。`workspace-ui/auto-timing` 负责10ms量化、跳过已有行重叠和5000行原子限额；EditorWorkbench 只编排启动/候选应用，以原 use-edit-history 单步追加、保留选择/时间/TXT。没有服务器API、DTO或保存语义变化；候选不持久化，不计未保存文档。完整契约见 [VAD模块](../frontend/src/media/vad/README.md)、[实施验证](plans/silero-vad.md)。

2026-12-20 迟到 PATCH 与报告媒体补修：App 把同字段版本检查扩展至 PATCH 自身等待期，复用权威 GET 重试与账号门禁，不新增状态所有权或依赖边。离线报告与 serve 约定使用查询参数传递原字符串媒体 ID，保留旧路径兼容及自有键白名单。独立失败复现和验证见 [实施记录](plans/late-settings-and-dot-media-fixes.md)。

2026-12-25 时间轴后处理：`workspace-ui/TimePostProcessingForm → subtitle-model/timeline-post-processing → {contracts, timing, cue-order}` 提供按 style_id 的独立纯预览。工作台复用本地关键帧索引、草稿保护和单步批量历史；不改变 QC 相邻规则、ASS顺序、API或保存语义。共享边界原子吸附、复杂重叠冻结，完整候选验证后接纳。契约见[字幕模型](../frontend/src/subtitle-model/README.md)、[工作区](../frontend/src/workspace-ui/README.md#时间轴后处理)与[实施记录](plans/timeline-post-processing.md)。

时间轴后处理弹窗由自身拥有可滚动内容和常驻操作区；共享 `postProcessingFields` 声明驱动UI及纯转换的生效规则校验。统计跳过项仅涉及处理范围，不改变时间转换和选区保护。字段错误与全局草稿/快照/安全错误分开显示。

2026-12-25 时间操作统一入口：`CueTable → EditorWorkbench → TimeAdjustmentDialog → page-ui/Modal` 统一弹窗与焦点边界，`TimeShiftForm` / `TimePostProcessingForm` 是互斥表单。工作台单一可空mode控制开启及快捷键保护；只在规则页签按需加载关键帧索引，两项纯转换、历史与保存协议保持独立。Modal 可选 initialFocusSelector 明确首次焦点，未传入的调用者行为不变。

2026-12-25 工作区审查 01–05：`EditorWorkbench` 复用现有编辑历史、时间草稿与 QC 门禁，向 `CueTable → useCueWindow` 发出单次定位请求。表头操作独立于列滚动，菜单和样式共用选区，TXT 入口提示由 `useTxtFilling` 管理。无新增模块依赖或持久化协议。见[工作区编辑反馈](../frontend/src/workspace-ui/README.md#工作区编辑反馈)与[验证记录](plans/workspace-ui-review-1-5.md)。

2026-12-26 临时慢速试听：共享 slow-selection（默认 Shift+S，旧显式键位优先）由 EditorWorkbench 复用有效草稿/门禁，向独立 AudioAuditionController 传入一次性 rate。`audition.worker → tempo-stretcher → local-audio`（PCM类型）提供有界、多声道同步 WSOLA，不改节点 playbackRate、视频/字幕/保存状态。控制器唯一拥有输出到原片时间映射、出点及取消；AudioTimeline 只临时显示倍率。账号 slow_audition_rate 经0011/服务/HTTP/现有版本化刷新传入；v1 display 导入兼容缺失字段。无新运行时依赖/循环边，无常驻入口。算法预算/限制见 [音频契约](../frontend/src/media/audio/README.md#一次性慢速试听)，执行与测量见 [实施记录](plans/slow-audition.md)。

2026-12-26 SRT参考转空轴：创建 POST 可选 use_reference_timing=false，projects.create_project → srt_format.reference_timing 与正式 SRT 共用量化，在原事务/导入样式后初始化；已有项目由 workspace-ui/{TimeAdjustmentDialog,ReferenceTimingForm,EditorWorkbench} → subtitle-model/reference-timing → contracts/timing，以完整已应用文档固定基准补未覆盖区间。同批参考保留独立分句，原行/元数据/事件顺序不变。无新生成/保存API、模型字段或持续同步；无状态 exportAss 校验候选后核对编辑/参考/权限及取消信号，单步历史、最早新增行定位、普通草稿/QC/手动保存/CAS保持。参考设置及只读面板职责不变，前后端共同样例与隔离回归见 [实施记录](plans/reference-empty-timing.md)。
