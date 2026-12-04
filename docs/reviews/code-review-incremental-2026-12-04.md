# CueRelay 一次性增量代码审查（2026-12-04）

结论：**发现 1 项已验证的 P2 资源边界缺陷**：关键帧扫描对 WebM/Matroska 的 `metadataOnly` 假设不成立，仍会整簇读取并保留编码载荷。没有发现可证实的 P0/P1、新权限绕过或服务器数据丢失。旧报告 F1/F2 在本次模型及浏览器复核中未复现，不重复列为发现。未修复产品，未提交或推送。

后续处理：F1 已在当前工作区验证并修复，方案、回归和兼容边界见 [修复记录](../plans/keyframe-read-budget-fix.md)。以下保留原审查快照的历史结论。

## 1. 实际范围与固定快照

- 开始时间：2026-12-04 06:15:07 +08:00；文件快照时间：06:15:23 +08:00；报告生成：2026-12-04 06:26:26 +0800。
- 仓库：`/Users/wezy/Documents/code/CueRelay`，分支 `main`。
- 完整 HEAD：`70fb77db9d2d0ff896f4d15905246c9c1b84cf19`。这是实际开始时读取的 HEAD，并非沿用任务里预告的终点。
- 基线：`f550ba571d26e9668d52c8fcf2f513ac212c8703`（add TXT speaker mapping rules）。重新将该提交的 **919 个非审查证据文件**与上一份完整报告 manifest 比对，全部匹配；没有以仅专项复核的 e4380b5 作为完整基线。见 [基线核验](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/baseline-verification.json)。
- 纳入基线至 HEAD 的四个提交，以及开始时 **0 staged、27 unstaged、11 untracked 文件**。去重差异范围 **106 个路径**，包含已删除文件；完整清单见 [scope.json](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/scope.json)，未提交状态见 [起始状态](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/status-start.txt)。关键帧 reader、Worker、hook、Canvas、迁移及浏览器夹具等 untracked 内容均在快照和审查范围内。
- 为避免并行编辑影响结论，复制 994 个当时已跟踪/未忽略文件并记录 SHA-256；没有加载或复制真实 `.env`、私人媒体或业务数据库。临时副本：`/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261204-p3a8zwo5/snapshot`。[manifest](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/manifest.json) 保存完整提交、范围、状态及逐文件哈希。
- 实际阅读根 AGENTS.md、架构入口、旧报告、review-fixes、video-keyframes、saved-txt-recovery、Tab 计划，及 media/audio-timeline、workspace-ui、workspace-drafts、subtitle-model、subtitle-qc、speaker-rules-ui、account-ui、app-workspace、project-data/project-ui、reference-subtitles、后端 accounts 与浏览器测试契约；沿公开接口及相关测试检查实现。新增依赖仍由组合层向下传值。

提交清单（由旧到新）：

```text
12de828ef713ddd9927f66c0ee711124c872ebae refine TXT filling and speaker rule editing
24b32f0ae964aa8226129a38183a563e638f5d40 restore saved TXT filling progress
e4380b548b1c7545e91681f43ca748367bcffbfc fix TXT filling proof and reference context
70fb77db9d2d0ff896f4d15905246c9c1b84cf19 warn on Default style and drop reload button
```

## 2. 可行动发现

### F1 — P2：WebM 关键帧扫描仍整簇加载编码载荷，缺少实际读取预算

**定位：** [video-keyframes.ts:10](/Users/wezy/Documents/code/CueRelay/frontend/src/media/video-keyframes.ts:10)，10–17 行创建 `BlobSource(maxCacheSize: 1MiB)`、设置 `metadataOnly` 并开始读取；21 行预算仅计算输出关键帧数量。快照源文件见 [reader 快照](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/video-keyframes.snapshot.ts)。

**触发：** 导入可播放、具有较大 Cluster 的 WebM/Matroska，保持默认开启关键帧。无需损坏文件或百万帧；一条关键帧即可触发。可由以下命令生成本次相同的无音轨素材（仅写临时目录）：

```sh
ffmpeg -hide_banner -loglevel error -f lavfi -i 'testsrc2=s=1280x720:r=30:d=4' \
  -an -c:v libvpx-vp9 -lossless 1 -deadline realtime -cpu-used 8 -g 120 \
  -cluster_time_limit 30000 -cluster_size_limit 100000000 /tmp/review-single-cluster.webm
```

**已验证事实：** 本次合成文件 7,079,142 字节，Chrome 147 正常加载为 1280×720、4 秒视频，索引仅 `[0]`。直接调用未经修改的 `readVideoKeyframes`，只在依赖读取接口和 dispose 前插桩观测，真实浏览器得到：

| 指标 | 实测 |
| --- | ---: |
| 单次底层读取请求 | 7,078,625 字节 |
| 对应 ArrayBuffer | 7,078,625 字节 |
| dispose 前 Cluster 中视频编码载荷总量 | 7,077,666 字节 |
| 返回的关键帧索引 | 1 个 Float64，即 8 字节 |

这部分是**编码视频载荷**，不是 README 已说明的 sample table / fragment 索引等元数据开销。已安装的 mediabunny 1.62.0 `MatroskaDemuxer.readCluster` 先对整个 Cluster 调用 `reader.requestSlice(dataStartPos, size)`，随后把 Block 数据保存在 `trackData.blocks`；`metadataOnly` 到 `fetchPacketInCluster` 构造返回 packet 时才替换输出 data。`maxCacheSize` 限制缓存淘汰，不限制满足一次读取请求的连续缓冲或 Cluster 持有的字节。因此新增默认开启的扫描会增加整簇载荷读取/保留，索引数量上限不对此生效。

**影响与边界：** 大簇/高码率输入的内存和 I/O 成本随编码簇大小增长，可能在只有少量关键帧时分配很大的缓冲，破坏“只读元数据、不按媒体载荷大小分配”的实现前提。放到 Worker 和 finally dispose 能取消/释放任务，但不能在分配前限制峰值。这不是声称整个任务应只有 1MiB；问题是载荷读取没有预算且与输出索引上限无关。**本次复现了读取与保留机制，没有进行耗尽内存、浏览器崩溃或未保存数据丢失实验**；这些后果只作为大输入风险，不冒充已复现现象。

**证据：** [真实浏览器数值](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/media-payload-browser.json)、[浏览器日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/media-payload-browser.log)、[Node 独立复核](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/media-payload.json)；[合成素材与读取探针](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/review-media.test.ts)、[浏览器探针](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/review-payload.mjs)、[只观测的读取夹具](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/review-payload-fixture.ts)。依赖版本、源文件哈希和具体实现位置见 [依赖证据](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/dependency-evidence.json)。没有修改产品或依赖以获得结果；浏览器探针在独立测试页调用同一 reader，产品实际在 Worker 执行，未将其表述为 Worker RSS 测量。

**最小修正方向：** 在 media 边界补充对实际解复用读取/保留载荷的预算，超出时按已有失败路径停用辅助索引；或采用真正跳过 Block payload 的索引读取路径。不要仅提高 `MAX_KEYFRAMES` 或把 `metadataOnly` 当成底层零载荷保证。使用真实大簇 WebM 回归验证，现有 `video-keyframes-budget.test.ts` mock 只验证传入 metadataOnly 和输出数量，无法发现此行为。同步修正媒体文档中的零载荷保证。

## 3. 指定增量及旧问题复核

| 范围 | 本次结论与验证 |
| --- | --- |
| 关键帧提取、时间定位与兼容 | 真实无音轨 MP4/WebM 的 VFR、B 帧、非零 PTS offset 与 ffprobe 比对通过；坏输入单测通过。显示和吸附使用同一只读索引，保留 8 CSS px、最近目标、Shift 与 10ms 草稿规则。资源缺陷见 F1。 |
| Worker 生命周期、旧结果、渲染开销 | 浏览器专项验证关闭/换 File/卸载后保留的迟到回调不能发布，Worker terminate，当前索引复用、video 不重建；百万索引仍一张 Canvas，每物理像素最多一笔。没有将这项绘制预算等同于整个解复用器内存预算。 |
| 个人设置与迁移/API | 真实 PostgreSQL 下迁移保留旧设置与 updated_at，无行读取不建行，严格 bool、整份验证后部分更新、账号隔离、身份/CSRF 既有测试通过；浏览器设置保存/刷新/隐藏无吸附/重新开启通过。 |
| 12de828：Tab、旧 TXT 导入移除、角色规则及间距 | 读取新编辑目标/DOM 交接逻辑；完整填轴、角色规则专项通过。删除的解析/弹窗/hook 无生产引用残留，`readTranslationFile` 仍服务填轴。角色提示仅查询、不阻止保存，失败/过期查询不认定缺失；设置间距改变未发现行为回归。不报告审美偏好。 |
| 24b32f0：静默恢复与保护 | 完整 saved-txt-recovery 专项通过，包含唯一候选、revision/完整快照、未应用时间、多候选、活动标签、查询失败、等待时新编辑/新版本/隐藏及 TXT 保留。核对 Web Lock/IndexedDB 精确认领与恢复前原 EditState 门禁，没有发现静默覆盖新字幕。 |
| e4380b5：旧 F1/F2 集成 | 键序无关证明比较、真实差异/invalidated/畸形证明单测通过；保存后对象键重排恢复及替换/撤回、参考目标手动切换/重复定位/G 推进/试听结束/退出恢复浏览器专项通过。未重新运行真库浏览器 JSONB 全链。 |
| 70fb77d：Default QC 与重载移除 | 编辑/导出 warning、允许继续导出及缺失样式区分通过单测/浏览器；生产重载按钮移除、底层 reload 迁到显式实验调用方，参考响应竞态全套及资源专项 workspace/reload 部分通过。资源总脚本中断限制见下节。 |
| 模块边界与循环依赖 | 前端依赖环/diagnostics 叶子测试通过；后端 AST 扫描 68 个生产文件、165 条静态边无环。新媒体代码不向上读取账号 API、历史或保存内部。无额外已证实架构风险需要列为发现。 |

## 4. 实际执行的检查

依赖复用本机已有安装及已有许可源码缓存，没有安装或升级。测试/构建在临时副本运行；Vite 临时包装保留插件与许可校验，关闭 env 文件读取、关闭 API 代理、使用独立缓存。浏览器只连接本次 `127.0.0.1:5298`，账号/项目 API 均为虚构 HTTP 夹具，纯 ASS codec 真实执行。

| 命令/检查 | 本次结果 |
| --- | --- |
| `npm run typecheck` | 通过；[日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/typecheck.log)。 |
| `npm run test -- --run --config vite.review.ts --exclude 'platform-tests/**'` | **77 文件、711 项通过**；pretest i18n 校验 1053 条通过；[日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/unit-cached.log)。 |
| `node node_modules/vite/bin/vite.js build --config vite.review.ts --outDir <临时目录>/dist` | 通过，2.78 秒；原有大 chunk 提示保留；[日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/build.log)。类型与 i18n 是上面单独执行，不称为再次完整 npm build。 |
| `manage.py test accounts http_api.test_identity projects organizations --settings=application.test_settings --noinput -v 2` | **148 项通过**，35.167 秒；[日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/backend.log)。 |
| Django `check` 与 `makemigrations --check --dry-run` | 通过；[系统检查](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/backend-check.log)、[迁移一致性](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/backend-migrations.log)。 |
| `python -m unittest scripts.test_regression_selection -v` | 1 项入口选择检查通过，20.930 秒；不是整套真库浏览器执行；[日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/regression-selection.log)。 |
| 相对依赖/静态导入检查 | 前端包含在 711 项中，后端 [扫描结果](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/backend-dependencies.json) 无环。不覆盖动态导入/Django 注册关系。 |
| `git diff --check` | 通过；[日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/diff-check.log)。 |
| 独立 WebM 载荷探针 | Node 1 项断言通过、真实 Chrome 复核通过；“通过”表示确认 F1，非表示缺陷已修复。 |

十个完整浏览器专项重新执行成功：

| 脚本 | 证据 |
| --- | --- |
| video-keyframes | [日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/browser-keyframes-retry.log) |
| saved-txt-recovery | [日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/browser-saved-txt-recovery-retry.log) |
| txt-filling-reference | [日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/browser-txt-filling-reference-retry.log) |
| txt-filling | [日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/browser-txt-filling.log) |
| txt-speaker-rules | [日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/browser-txt-speaker-rules.log) |
| subtitle-qc | [日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/browser-subtitle-qc.log) |
| boundary-snap | [日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/browser-boundary-snap.log) |
| video-progress | [日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/browser-video-progress.log) |
| fullscreen-playback | [日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/browser-fullscreen-playback.log) |
| reference-response-races | [日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/browser-reference-races.log) |

使用各脚本对应 URL 环境变量指向 5298；TXT 三项及角色规则使用 `BROWSER_TEST_CHANNEL=bundled`，其余沿脚本指定的 Chrome/Chromium。已查看关键帧时间轴和个人设置截图；保留 [合成媒体时间轴截图](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/keyframes-timeline.png)。

数据库是本轮新建、无宿主挂载的 `postgres:16` 容器 `cuerelay-review-20261204-p3a8zwo5`，随机 loopback 端口 53108。测试设置固定专用角色/库，不继承业务 PG 配置；Django 创建并销毁 `test_cuerelay_72270`。收尾容器仅剩初始化库及维护/模板库，随后已停止并因 `--rm` 自动删除。没有迁移开发/生产数据库。

### 失败、处理及未通过部分

- 首次单测/Vite 因临时副本未复制根 `.open-source-cache`，许可插件尝试联网下载时 DNS 失败，尚未进入测试。复制已有缓存后保留校验重新执行通过；原失败保存在 [首次单测日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/unit.log)、[首次服务日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/vite.log)。没有绕过许可插件或安装依赖。
- loopback 监听/Docker socket 需要执行权限审核；获准后只使用本轮临时服务/容器。首次监听拒绝日志见 [监听日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/vite-cached.log)，没有自动审核拒绝后绕过。
- 首轮关键帧以及恢复/参考浏览器用例受到临时 Vite `/var` 与 `/private/var` allowlist 路径差异影响，Worker 请求被拒。更正临时包装配置为真实路径后完整重跑通过；未改产品。失败日志分别为 [关键帧首次](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/browser-keyframes.log)、[恢复首次](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/browser-saved-txt-recovery.log)、[参考首次](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/browser-txt-filling-reference.log)，服务记录见 [Vite 日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/vite-isolated.log)。
- `resource-response-races.mjs` 总脚本的 workspace、authentication/初次进入部分通过，随后 `recoveredSupersededRoute` 在第 166 行等待重新进入请求时得到 0 而非 1，中断，**未记为全套通过**。该场景在脏稿点击首页后立即 goBack，未处理离页确认；本次没有修补既有测试，也没有据此宣称产品新回归。另单独运行已迁移的 `reload` 场景成功。见 [总脚本日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/browser-resource-races.log)、[reload 日志](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/browser-resource-reload.log)。余下未运行分支仍是验证限制。
- **只读执行边界说明：** 首次失败启动时 node_modules 整体软链接到原依赖，Vite 短暂在原 `frontend/node_modules/.vite-temp` 生成并自行删除了配置 bundle。随后改用临时 node_modules 目录及逐包软链接，使后续配置/缓存均落临时目录；结束未留有本次 `vite.review.ts.timestamp-*` 文件。见 [边界核验](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/cache-boundary.json)。产品源码、测试、配置和既有文档均未修改，但不能声称所有忽略目录在执行期间完全没有临时写入。

## 5. 覆盖限制与收尾

未执行完整统一真库浏览器回归、全部历史浏览器专项或 Safari/Firefox/Windows；未测试真实私有长片、系统选片/撤权 UI、全解复用格式/编码组合、OS 中文输入法、崩溃及内存耗尽。HTTP 浏览器夹具与 PostgreSQL 后端测试是两类独立证据，不能合并声称完整真库端到端全部通过。单次 Cluster 的实测缓冲不是浏览器整体 RSS 测量。没有为本次审查擅自增加产品功能要求。

结束前按起始 994 个文件逐一比较哈希，HEAD、分支、原 staged/unstaged/untracked 范围均未变，未观察到并发产品修改；见 [原文件复核](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/workspace-verification.json)。报告结论仅适用于该快照。Vite 所属会话已退出（143），专用 PostgreSQL 容器已停止删除；没有动用户已有服务。最终只新增本报告和同名证据目录，不提交、不推送。

最终核验时间：2026-12-04 06:27:03 +0800。994 个原文件仍全部一致，Git 仅新增本报告和证据目录；[最终状态](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/final-workspace-verification.json)、[服务清理](/Users/wezy/Documents/code/CueRelay/docs/reviews/code-review-incremental-2026-12-04/service-cleanup.json)。
