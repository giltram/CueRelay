# CueRelay 独立增量代码审查（2026-12-06）

结论：**发现 2 项已验证的 P2 产品缺陷，均在设置导入后的前端状态协调中。** 一项会绕过项目名称/说明的冲突保护，另一项会在重新进入个人设置时恢复已经过时的导入值。未发现可证实的新增 P0/P1、跨账号/组织越权或循环依赖。没有修复、提交、推送或部署；只新增本报告和同名证据目录。

## 1. 实际范围、快照与排除依据

- 开始记录/固定快照：2026-12-06 01:07:14 +08:00；额度中断后于同日恢复，先重新核对实际退出结果与工作树；报告完成时间：2026-12-06T11:46:41+08:00。中断没有导致测试结果丢失，也没有据历史“通过”记录代替本次执行。
- 仓库：`/Users/wezy/Documents/code/CueRelay`；分支 `main`；实际完整 HEAD：`48b02379fe63c938b588907f07d1224ffe879bc3`。开始时 staged、unstaged、相关 untracked 均为 0。
- **主增量**：`ed602c4f4718e0cc72d4ff305e155d9e2df460f8`（ed602c4，不含）至上述实际 HEAD，再叠加起点实际工作树；共 6 个提交、190 个差异路径。结束 HEAD 未移动，1018 个已记录非审查文件 SHA-256 未变化，因此没有未覆盖的并发产品修改。
- **独立开关补审**：以 `docs/reviews/code-review-incremental-2026-12-04/manifest.json` 的 files 哈希及仍存在的旧副本为实际已覆盖边界，逐文件比较至 `f0d888e`。23 个非审查证据路径不同或缺失，均纳入补审；23 项旧副本内容/缺失状态均与旧 manifest 一致。补审包含 `show_video_keyframes`、accounts.0009、严格 bool/独立部分更新、个人设置与 App 传递、音频吸附/普通及全屏视频各自开关、共享索引生命周期、测试和文档。**不因旧报告或实施者文字提到双开关，就认定旧快照已审查双开关。**
- 两部分去重共 **199 个路径**，完整清单及各文件哈希见 [scope.json](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/scope.json)、[manifest.json](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/manifest.json)；精确补审差异见 [supplemental.diff](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/supplemental.diff)。
- **预算修复排除**：ed602c4 的 10 个非审查报告变更文件，与 `/private/tmp/keyframe-independent-dcmlsgyx/manifest.json` 的专项快照逐文件一致，见 [基线核验](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/baseline-verification.json)。不重审该读取预算实现；全套回归顺带执行相关测试，只作为当前集成验证，不把预算专项扩大解释为此前独立开关已覆盖。
- 上次完整审查的 f550ba5→70fb77d 加当时工作树内容，仅在本轮变更所需的接口和回归上下文中读取。没有重复列出未变化的旧问题。
- 本次临时源码副本：`/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261206-7p02ix_9/snapshot`。旧完整副本：`/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261204-p3a8zwo5/snapshot`。没有读取真实 `.env`、私人媒体或开发/生产数据库。依赖和许可缓存使用已有安装的临时副本，没有安装/升级依赖。

主增量提交（从旧到新）：

```text
e217716b208ee1dc2f45c7f32ffd48ceba32376d add configurable subtitle qc rules
570812770fac183b5f7fd237ca4be15218ba400b restore project editing position
b7755565d37473ead0926ab8d15b81e0675ce7b9 add ass import reports and cue filters
75d40a01b2955a3ebaa249808853624e36ecfbf9 add settings import and export
b6c9c74d7536c5d79b4936fdecd4d1ec789d56a5 fix legacy test fixtures and browser runners
48b02379fe63c938b588907f07d1224ffe879bc3 add feature regression coverage
```

## 2. 可行动发现

### F1 — P2：导入后的后台刷新会把新编辑的元数据草稿绑定到未经核对的新 revision

**定位：** [ProjectSettingsPage.tsx:136](/Users/wezy/Documents/code/CueRelay/frontend/src/project-ui/ProjectSettingsPage.tsx:136)。相关冲突判断在同文件 54–63 行，元数据字段禁用条件在 141 行。

**复现条件与步骤：**

1. 项目设置页已加载名称 A、revision 1，表单尚未修改。
2. 导入仅包含 QC 的项目设置文件。成功回调立即启动 `api.get(projectId).then(adoptProject)`，但没有把页面置为 busy。
3. GET 尚未完成时，用户把名称改成 C；另一成员已经把服务器名称改成 B、revision 2。
4. GET 返回 B/revision 2。该回调捕获的 `adoptProject` 仍看到发请求时的 `name=A`，判定没有本地名称冲突；其函数式 `setName` 又保留用户刚输入的 C，同时 `setProject` 接纳 revision 2。
5. 点击“保存修改”，发送 `{name:C, revision:2}`，没有出现原有“项目名称或说明已被其他操作更新”的阻止提示。

**实际结果与影响：** 独立 Chromium 探针捕获 `name="本地新草稿", revision=2`；随后在另建的一次性 PostgreSQL 测试库中，通过真实项目 PATCH 接口回放该请求，得到 **HTTP 200**，数据库名称变为“本地新草稿”、revision 3，远端“其他成员的新名称”被覆盖。说明字段具有相同闭包/更新结构。这里不是服务器 CAS 失效，而是新入口在用户未核对远端变化时推进了本地保存基准。既有打开样式流程会持有 busy，此次新增的无 busy 后台调用引入了可编辑窗口。

**证据：** [浏览器探针与捕获结果](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/settings-probe.log) 中 `F2 reproduced`（探针执行顺序编号，与本报告排序不同）；[可复现浏览器脚本](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/settings-probe.mjs)；[真实 HTTP/数据库回放日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/metadata-db.log)、[回放脚本](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/review_metadata_db.py)；[审查时源码](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/ProjectSettingsPage.tsx.snapshot)。

**最小修正方向：** 将导入后的读取纳入页面已有的刷新/busy 生命周期，在接纳读取结果前阻止新的元数据编辑/保存，或以读取完成时的当前草稿和基准计算冲突；不要使用发请求时闭包中的草稿来授权新的 revision。补充“导入成功→GET 延迟→新草稿与远端修改→保存”的回归，无须新增确认控件。

### F2 — P2：重新挂载个人设置表单时，会再次套用已经过时的导入结果

**定位：** [PersonalPanel.tsx:40](/Users/wezy/Documents/code/CueRelay/frontend/src/account-ui/PersonalPanel.tsx:40)（40–47 行）；持续保存导入结果的父状态在 [SettingsPage.tsx:30](/Users/wezy/Documents/code/CueRelay/frontend/src/account-ui/SettingsPage.tsx:30)，52、66 行负责写入和重新传递。

**复现条件与步骤：** 导入显示偏好，把音频模式改成 waveform；随后在同页改回 spectrum 并成功保存；通过设置页内导航进入“组织设置”，再返回“个人设置”（不刷新整个页面）。

**实际结果与影响：** 服务器/应用已保存值仍为 spectrum，但表单重新显示 waveform。`SettingsPage` 在个人/组织分区切换期间保留旧 `imported` 对象；新的 `PersonalPanel` 先用最新 `settings` 初始化，随后挂载 effect 又应用旧导入对象。同样会影响已导入的关键帧开关、快捷键和鼠标设置。当前复现的是错误表单状态；它不会自行写服务器，但用户下一次保存该分组会重新写入这些旧值。

**证据：** [浏览器结果](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/settings-probe.log) 中 `F1 reproduced {"server":"spectrum","ui":"waveform"}`，无 pageerror 或意外请求；同一 [浏览器脚本](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/settings-probe.mjs) 使用实际 App 和隔离 HTTP 夹具复现，不把夹具当作数据库证明。源码快照：[PersonalPanel](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/PersonalPanel.tsx.snapshot)、[SettingsPage](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/SettingsPage.tsx.snapshot)。

**最小修正方向：** 将导入结果作为只消费一次的当前表单更新，消费后清除/确认该事件，或限制其作用于导入发生时的表单实例。新挂载的表单应以最新已保存 settings 为准。补充“导入→再次保存→切换设置分区→返回”的回归。

## 3. 主增量审查覆盖

| 模块/契约 | 本次审查与验证结论 |
| --- | --- |
| QC 配置、配对符号、加权长度 | 阅读共享声明、校验/兼容字段保留、组织/项目独立 CAS、创建快照、迁移、纯检查器、配置 UI 与过期响应门禁。单测、迁移/多连接竞争、真实浏览器 QC/导出与撤权竞态通过；没有额外已验证缺陷。 |
| 完整术语输入与账号/组织边界 | 核对组织锁下全量有效表快照、旧写保留 non_recommended、fork 复制、缺失/失败不当作空表，以及请求代次和账号撤权。真实服务端与浏览器覆盖通过。 |
| 设置文件导入导出 | 核对同 scope/版本/大小/严格字段、签名绑定账号目标文件、分组 fingerprint、锁内重新鉴权、权限变化、归档、原子回滚、预览过期/冲突、模板和样式保留身份、项目默认/旧共享术语表复制。后端与标准端到端通过；发现上面的 F1/F2 前端状态缺口。 |
| ASS 兼容性报告 | 严格解析仍是接受入口，报告只在拒绝后收集，记录/标签边界恢复、200 项上限、Comment/源行/重排字段映射、无部分文档或持久写入。137 个独立差分样本的接受/拒绝、首错和成功序列化结果与 ed602c4 全部一致（84 个接受）；另有单测、真实 HTTP 与浏览器失败保稿/创建原子性验证。 |
| 字幕表头筛选 | 展示集合、真实匹配集合和完整文档分离；活动行暂留、隐藏批量选择剔除、替换冻结 ID、全文保存/导出/QC/草稿、TXT 进入清除条件。真库场景验证 480 行中只修改 240 匹配行，完整文档和隐藏事件保持；独立浏览器专项验证查找、替换、选择与 TXT 集成。 |
| 项目位置恢复 | 核对账号/组织/项目/视频摘要与大小隔离、稳定 cue ID、授权前保留时钟、元数据就绪后暂停恢复、不改 revision/草稿/历史；位置存储单测及含300行窗口化表格的 video-restore 专项通过。 |
| 测试基础设施与旧夹具 | 核对69入口的真实选择、12专项清单、独立退出结果、ORM最终断言与夹具/真库区分。完整入口实际重跑通过；额外旧入口的失败和基线定位见下一节，未放宽断言或修改原测试。 |
| 模块边界 | Python AST 与保守 TS 相对导入扫描覆盖298个生产文件、1098条边，包含 type-only 边；与 ed602c4 比较，无新增或现存静态强连通环。人工检查新跨模块边：格式/纯QC不依赖HTTP/ORM/UI，设置编排向下调用所有者公开接口，未发现需要单列的已证实架构风险。扫描不涵盖计算型动态导入或 Django 注册关系。 |

证据：[ASS差分结果](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/ass-differential.json)、[差分执行脚本](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/review-ass-differential.py)、[依赖扫描结果](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/dependencies.json)、[依赖扫描脚本](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/review-dependencies.py)。

## 4. 关键帧独立开关补审

旧快照实物确认只有一个显示开关；本次单独审查新增双开关契约，而非重审整个提取器。

- accounts.0009 为已有设置新增 video=true，保留原 audio=false、其他偏好和 updated_at；无设置行不凭空创建。实际迁移测试通过。
- GET/PATCH 的严格 bool、非法整份拒绝、独立部分更新与账号隔离测试通过；个人设置保存结果经 App 显式传递。
- `showKeyframes || showVideoKeyframes` 决定共享索引任务是否需要运行；分别向音频/视频传只读索引或 EMPTY_KEYFRAMES。任一显示仍开时不多建独立任务；两者关闭/隐藏时取消未完成任务，已完成的当前 File 索引可复用。
- video-keyframes 浏览器专项实际覆盖四种开关组合、音频隐藏后无关键帧吸附、普通/全屏视频标记、保存/刷新/复用、换片/取消/卸载后的迟到回调。该专项退出0；没有额外已证实缺陷。预算相关用例是全套专项的附带集成回归，不替代上述补审边界。

## 5. 实际执行检查与限制

所有测试使用临时源码与缓存；完整入口为原仓库命令在快照中运行，`--suite all --pg-bin /Users/wezy/Documents/code/CueRelay/.local-dev/postgres-runtime/pgserver/pginstall/bin`。不使用 keepdb、不自动重试；每个统一浏览器场景使用新的 Vite 缓存、`envFile:false` 和本次测试 API。首次受限执行在 loopback bind 处失败、未启动数据库；随后获执行权限后运行成功，属于环境预备失败。

| 实际执行 | 结果与证据 |
| --- | --- |
| scripts unittest discover | **8/8通过**；[日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/scripts.log)。 |
| `npm run test -- --run` | **84文件、773/773通过**，含 pretest i18n 检查；[日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/unit.log)。 |
| `npm run build` | i18n、TypeScript、生产构建通过；保留现有大chunk提示；[日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/build.log)。 |
| `npm run test:ass-compatibility` | 实际 ASS 引擎渲染与5组语料 roundtrip 通过；[日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/ass-engine.log)。 |
| Django check / makemigrations --check --dry-run | 无系统问题、无待生成迁移；[摘录](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/django-checks-excerpt.log)。 |
| 后端完整测试 | **316通过，1跳过**；跳过的是没有配置 NGINX_BINARY 的真实反向代理请求大小测试，不能算通过。 |
| 统一真实服务端/本地浏览器入口 | **69/69通过**；[每场退出/耗时](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/scenario-results.jsonl)。每场是否涉及落库以其断言为准，不把所有场景都称为写库证明。 |
| 新功能独立专项 | **12/12通过**；[逐脚本结果](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/specialist-results.json)。这些主要是 HTTP 夹具专项，不是另外12个真库场景。 |
| Django 统计口径 | 总计387个测试方法：317个后端方法、69个统一入口、1个调度12专项的方法；**386通过、1跳过**。[原始结果](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/django-results.json)、[运行元数据](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/regression-metadata.json)。 |
| 额外旧浏览器入口 | cue-window、handbook、style-management、subtitle-line-menu、workspace-history **5项通过**；project-settings **1项失败**。[结果](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/legacy-results.json)。handbook/project-settings 保留其脚本硬编码 Chrome，其余使用 bundled Chromium。 |
| project-settings 失败定位 | 当前与 ed602c4 原源码/原测试均在84行报 `1 !== 0`：测试假设没有文件输入，而既有参考字幕选择器存在。当前测试只把断言改为 visible，仍不能排除该控件；其夹具还未处理新增QC GET。列为验证限制/既有测试欠账，不计作本次新增产品缺陷；失败后续步骤没有执行。[当前日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/legacy-project-settings.log)、[基线日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/baseline-project-settings.log)、[基线结果](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/baseline-results.json)。 |
| 独立设置浏览器探针 | 两项复现断言通过、无 pageerror/意外请求；[日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/settings-probe.log)。 |
| F1真实数据库回放 | 单独PID命名测试库，**1项通过**；HTTP200、实际名称覆盖、revision3，随后销毁测试库；[日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/metadata-db.log)。 |
| ASS差分/依赖/空白检查 | 137样本无差异；静态依赖无环；`git diff --check ed602c4 HEAD`退出0。[diff检查](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/diff-check.log)。 |

完整本次原始运行目录：`/private/tmp/cuerelay-aux-media-failures-all-chromium-8h0_t6bt`，包含 django.log、逐场 Playwright 日志与 trace。为避免把会话存储、合成账号凭据或数据库内容收入仓库，只持久保存必要结果/源码/复现证据，不复制浏览器 trace、数据库目录或服务口令文件。

未执行真实 Nginx、Firefox/WebKit、真实用户媒体或人工 OS 文件授权矩阵；不宣称穷尽恶意输入、所有并发交错或长期性能。ASS差分不是全格式等价证明。浏览器夹具证实 F2 的 UI 状态，F1 额外有真实数据库回放；二者证据级别已区分。没有把标准回归通过解释为不存在 F1/F2。

## 6. 结束完整性与清理

结束核对见 [final-integrity.json](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/final-integrity.json)：HEAD/分支和1018个已记录源文件哈希保持不变；只新增本报告与同名目录。原工作树默认 Vite 缓存与运行前克隆副本的哈希一致。完整 runner 报告的 `default_cache_unchanged=false` 指**临时源码副本**里的默认缓存因单测/构建变化，并非原工作树缓存被修改，不能将这个标志冒称为 true。

一次性主测试库及独立回放测试库均已销毁；集群最终只剩 postgres/template0/template1，`pg_ctl stop=0`、status=3、无 postmaster PID。浏览器探针/额外旧专项/基线服务均已在 finally 关闭。证据见 [数据库列表](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/databases-after.txt)、[停止日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/stop.log)、[服务状态](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-06/status.log)。临时原始证据保留供复查；未干扰已有开发或生产服务。
