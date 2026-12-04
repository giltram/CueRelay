# 本地视频与项目片源恢复

本模块拥有本地视频选择、完整 SHA-256 校验、视频节点及 Object URL 生命周期。不上传视频，不读取账号服务，不保存字幕或播放位置。音频提取/试听见 [audio](audio/README.md)。

`playback.ts` 的 MAX_TIME_MS / validateInterval 下移至纯 `subtitle-model/timing`，本模块继续重导出原接口，供媒体操作与 QC 共享同一时间契约。新增依赖方向为 media/playback → subtitle-model → contracts，无反向依赖。

## 公开接口与职责

- `video-file-access.ts`：`SelectedVideo { file, handle? }` / `InitialVideo { file, handle?, sha256 }` 为显式内存交接契约；`VideoFileHandle` 仅申请 read。`videoStorageKey(actorId, organizationId, projectId, media)` 按账号、组织、项目、SHA-256 和大小隔离；`readVideoHandle` / `rememberVideoHandle` 在 origin 内的 IndexedDB `cuerelay-local-video/handles` 读写句柄，不存视频字节、文件路径或校验通过标记。事务完成才认为写入成功。
- `VideoFilePicker.tsx`：用户点击时优先 `showOpenFilePicker`，取消不改变选择。普通本地工作区、不支持的环境或选择器失败后的再次点击使用 hidden 文件 input。组件卸载/禁用后丢弃迟到选片结果。
- `use-video-source.ts`：唯一拥有 File/固定状态、读取与校验任务、进度、重新授权和本机记录提示。自动恢复和手动导入共用校验；读取/校验结果通过 AbortController 隔离。隐藏、身份/访问失效或卸载取消未完成任务；取消不会自动循环重试，手动导入可立即接管。
- `media-manifest.ts` / `file-hash*.ts`：新建项目检查可播放首帧和合法时长，再以 Worker 分块计算完整 SHA-256；打开已有项目核对大小和完整摘要。播放器 loadedmetadata 继续检查合法时长后才通知 verified。新建同页的 InitialVideo 已完成完整校验，允许复用该次摘要；刷新后的句柄必须重新取 File/算完整摘要，不相信文件名、修改时间或旧摘要。
- `LocalVideoPlayer.tsx`：video 节点、Object URL 创建/释放、元数据/播放错误、进度条与全屏 UI；通过 onFile 发布同一个接受的 File。只有播放器元数据通过后才记住句柄。校验失败不解锁编辑，不改变字幕或服务器基准。

工作区通过 `playbackControls` 提供播放和时钟，通过 `subtitleToggle` 提供字幕开关。播放控制行仅显示上层注入的额外动作和预览字幕开关；时间字号为13px（较窄列为12px），总时长为11px。导入视频入口位于 video-stage 中央，沿用同一 VideoFilePicker 和校验流程；metadata 校验成功进入 locked 后移除按钮及文件 input，校验取消/失败仍保留重试入口，已经固定后的播放错误不解除固定状态。

仅本播放器 stage 全屏时，单击 video 通过显式 `onTogglePlayback` 回调交给工作区切换播放/暂停；全屏按钮不触发此回调，普通画面点击保持原行为。全屏 Space 与左右方向键的过滤由 `playback.ts` 提供，工作区拥有实际播放、5 秒相对定位及试听取消，不在媒体组件中建立第二套播放状态。

普通模式与全屏复用同一份 `.video-progress` JSX、样式及 `onSeek` 接口，同时仅挂载一条进度条。全屏时进度条位于 stage 内的视频下方，独占底部空间，不覆盖画面及 ASS canvas；普通模式恢复原有位置。点击、拖动与原生方向键/Home/End 定位保持当前播放/暂停状态，不改字幕或时间草稿。全屏下鼠标主键点击/拖动结束（pointerup）后将焦点移回 `.video-stage`（tabIndex=-1，仅供程序聚焦），不阻止原生拖动；之后 Space 切换播放、左右键跳转 5 秒。通过 Tab 进入滑条则保留焦点，方向键/Home/End 及 Space 均遵守原生输入规则。普通模式和非鼠标输入的焦点行为不变。

全屏进度条底色沿用播放器深灰绿 `#17231f`，仅在 `.video-fullscreen-progress` 内覆盖轨道与滑块配色：已播放/滑块为 `#8db69f`，未播放为 `#46514b`。尺寸和形状复用原样式，普通模式配色不变。

全屏 stage 仅承接鼠标操作后的播放焦点，不显示容器级 outline；进度条、按钮和倍速选择通过键盘聚焦时仍保留各自的焦点提示。

支持 base-select 时，倍速按钮固定64px宽，文字和原生箭头作为一组水平/垂直居中；`::picker-icon` 随 select 的 `:open` 状态翻转，开菜单朝上，关闭朝下，不引入额外开关状态。

全屏控制行左侧复用 `playbackControls` 的播放按钮和当前时间/总时长，中间为进度条，右侧为原生倍速选择（0.5/0.75/1/1.25/1.5/2×）。窄屏仅将进度条换到下一行。播放/时钟控件同时仅挂载一份，退出时回到普通 transport；倍速直接修改同一 video.playbackRate，React 仅通过 ratechange 镜像选择值，退出全屏保留该 video 的速度，不持久化到账号/项目，不改变独立音频试听速度。select 焦点沿用现有快捷键保护；鼠标选定倍速（含再次选择当前项）后，等原生菜单完成关闭再将焦点交回全屏 stage，恢复 Space/左右键播放快捷键。仅以 ref 记录输入来源，键盘事件清除鼠标标记；键盘选择保留 select 焦点，卸载/离开全屏/焦点已移走时不抢回。

倍速继续使用原生 select/option；`@supports (appearance: base-select) and selector(::picker(select))` 内仅用 CSS 增强：弹层优先向上、右侧对齐、每行至少28px，继承全屏深色配色。高度受可用视口限制，空间充足时完整展示六项；极短视口保留原生滚动。不支持时保持系统菜单。选项选择、方向键/Enter、Esc 及外点关闭由浏览器负责，无额外菜单组件或开关状态；选择后的鼠标焦点交接由上述逻辑负责。API 参考：[MDN](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms/Customizable_select)。

## 恢复行为与边界

App 将当前已登录且仍有项目访问权的账号 ID 传入工作区；工作区构造项目专属 key，媒体模块不反查账号或路由。新建项目经 ProjectForm → ProjectsPanel → App → app-workspace → EditorWorkbench 显式传递 SelectedVideo。只有 media 的存储函数执行 IndexedDB 读写，业务 HTTP DTO 不变。

读取句柄前仅 queryPermission；未获授权时显示原位提示和「重新授权视频」。requestPermission 必须在用户点击时同步发起，始终为 read，无写入/目录授权。权限仍被拒绝时保留重新授权和导入入口。文件不存在、设备断开、读取失败、摘要不匹配均回到可手动导入状态；成功的普通 input 导入删除该 key 的旧句柄，避免以后恢复错误文件。本机存储失败不会阻止本次有效视频使用。

只在支持 API 的安全上下文中自动恢复。用户清理网站数据、撤销权限、切换浏览器/设备后可能需要重新导入。句柄记录是本机便利缓存，不能替代项目服务器快照或字幕保存；不跨账号自动复用，不恢复本地工作区视频、未保存字幕或历史。项目选行与播放位置由上层 workspace-ui 的独立个人位置记录恢复（见[工作区契约](../workspace-ui/README.md#项目工作位置恢复2026-12-04)），媒体模块不持有这份存储；视频通过校验后才定位，保持暂停。多个标签页独立校验，不共享视频实例或草稿。

依赖：`{project-ui, app-workspace(仅类型), workspace-ui} → media → {contracts, diagnostics, page-ui, React, @noble/hashes}`；media 不反向依赖其调用方。音频和预览仍由工作区通过显式 File/节点组合。

## 验证

- `npm test -- --run` / `npm run typecheck` / `npm run build`。
- `npm run test:video-restore`：Chrome、FFmpeg、Vite 默认 5204（`VIDEO_RESTORE_URL` 可覆盖），隔离 HTTP 夹具，不写开发数据库。使用真实 IndexedDB 和可序列化 OPFS 句柄；系统选片/权限决定用夹具模拟，覆盖跨刷新、重新授权、完整摘要、取消/迟到结果、账号/组织/项目/基准隔离、创建交接、选择器/存储失败及本地工作区行为。
- `npm run test:video-progress`：普通视频选片/播放/进度和布局回归。真实操作系统选片及浏览器持久授权 UI 仍需人工验收。
- `npm run test:fullscreen-playback`：Vite 默认 5173（`FULLSCREEN_PLAYBACK_URL` 可覆盖），真实 Chrome Fullscreen API 和合成视频，隔离 HTTP 夹具。覆盖全屏 Space/鼠标播放暂停、左右键 5 秒跳转、长按/边界、进度条布局/样式/点击/拖动/原生键盘/时钟同步、退出全屏及字幕草稿保留。

## 中英文展示边界（2026-11-15）

onError 与资源钩子的 notice 使用 contracts/messages.MessageValue；LocalVideoPlayer 在展示时解析。纯校验/解码/哈希不读取语言，Worker 通过 errorMessage 传递可结构化克隆的 descriptor。语言订阅不进入 File、句柄、Object URL 或 Worker 的生命周期依赖；验证数值与媒体基准不变。完整维护/语言验收流程见 [国际化文档](../../../docs/internationalization.md)。

## 展示组合边界

视频下方的项目参考字幕由上层 EditorWorkbench → ResizableWorkbench.mediaFooter 组合。LocalVideoPlayer 通过通用可选 additionalActions 插槽在预览字幕开关旁展示上层注入的动作；不读取动作业务状态。播放器只拥有 video/进度/播放控制；不导入 reference-subtitles 或读取参考状态。CSS 在媒体列预留 footer 的展开/收起空间，必要时缩小16:9画面，媒体节点和生命周期保持不变。

播放器的 `.video-stage` / `.transport` 是工作区使用的公开布局测量节点：ResizableWorkbench 只读取两者边界和尺寸变化，计算进度/播放控制的实际高度，不读取媒体业务状态。隐藏或全屏导致无法测量正常布局时沿用当前预算。

## 编码关键帧（2026-12-04）

`use-video-keyframes.ts` 由 EditorWorkbench 调用，拥有当前 File 的独立 `keyframes.worker.ts`。`video-keyframes.ts/readVideoKeyframes` 仅遍历主视频轨道的容器 key packet 信息，将 mediabunny 已应用 composition time / edit offset 的 PTS 转成毫秒；不减首帧时间，不按 FPS 推算，不解码画面，不遍历音轨；解复用整簇时仍可能读取音视频编码载荷。关键帧是编码随机访问标记，并不保证切镜。索引不上传、不持久化、不修改字幕。

File 更换/移除、未完成时两个显示开关都关闭或隐藏工作区、卸载均 terminate Worker。任务回调有 active 门禁，返回值另以 File 身份校验；旧任务不能污染新媒体。已完成索引只保留当前 File，在隐藏/显示偏好往返时复用；旧 File 立即释放。失败仅记录无媒体内容的诊断事件并停用辅助标记，原播放/编辑继续。

`keyframe-blob-source.ts` 在任何 Blob 切片缓冲分配前限制单次请求最多 1MiB、每任务累计实际读取最多 64MiB（含预取、重复读取），仅保留一段最多 1MiB 的缓存；小请求向前预取最多 64KiB。mediabunny 1.62.0 的 metadataOnly 仅使返回包不带载荷，WebM/Matroska 仍可能整簇读入编码数据。超大簇、累计载荷或大型元数据触及预算时整次停用辅助索引，不发布部分结果。该预算约束输入字节和单次缓冲，不是整个 Worker RSS 上限；解析对象、容器索引和排序仍额外占内存，任务可立即 terminate。结果仍最多 1,000,000 个 Float64 毫秒值（8,000,000 字节）。

读取适配直接实现 Source 的 `_getFileSize/_read/_dispose`，不经过会在 CustomSource.read 回调前分配连续缓冲的 ReadOrchestrator。这三个实现方法上游标为 internal，兼容范围明确固定于当前依赖版本；升级时必须运行真实解复用和预算测试，不向其他媒体调用方暴露这些接口。取舍与执行证据见 [F1 修复记录](../../../docs/plans/keyframe-read-budget-fix.md)。

`keyframe-index.ts` 是排序/去重后的只读 Float64Array 及二分范围查询契约，不导入解复用器。`KeyframeMarkers.tsx` 只接收索引与可见毫秒范围，以 Canvas 投影，只绘制真实范围内标记，每个物理像素至多一条线、无逐帧 DOM。音频使用既有视窗，视频使用 0–duration，进度条两端扣除半个原生滑块宽度；pointer-events:none 保留所有原生操作。普通/全屏共用原进度条的受控组合。

依赖保持 `{workspace-ui, LocalVideoPlayer} → {media keyframe hook/overlay/index}`、`Worker → reader → mediabunny`，媒体层不读取设置 API、历史或字幕端点。两个公开设置值由 App → EditorWorkbench 显式传递：任一显示开关开启且工作区可见时 enabled=true，共用一个索引任务；show_keyframes 关闭仅向音频渲染/吸附传空索引，show_video_keyframes 关闭仅向普通/全屏视频进度条传空索引。视频开关不参与吸附判定。

验证：`keyframe-blob-source.test.ts` 验证分配前请求预算、累计实际读取、缓存及释放；`video-keyframes-budget.test.ts` 验证索引超限整次拒绝/输入释放/metadataOnly 请求；`video-keyframes.test.ts` 用 ffprobe 比对真实无音轨 MP4/WebM 的 VFR、B 帧及非零 offset，并用真实约 7MB 单簇 WebM 验证未整簇分配/读取；`npm run test:video-keyframes`（Vite 默认 5251，KEYFRAMES_URL 可覆盖）覆盖真实大簇 WebM 在实际 Worker 中超限后仍可播放/编辑，以及真实 Chrome 显示坐标、点击/左右键拖动、Shift/8px、最近字幕端点、草稿历史、设置刷新/复用、隐藏无吸附、Waveform、全屏、无音轨，以及显式保留的迟到 Worker 回调在替换/取消/卸载后不能发布、百万密集索引绘制预算。测试用 `browser-tests/keyframe-hook-fixture.tsx` 仅由 Vite 测试地址加载，不进入产品入口/构建。验证结果见 [实施记录](../../../docs/plans/video-keyframes.md)。
