# 音频时间轴

滑块外观：右侧调整与视频进度共用全局 CSS 尺寸变量 `--slider-thumb-size`（12px 圆形把手）和 `--slider-track-size`（4px 轨道），配色适应各自底色。底部横向滚动条保持总高 10px，仅将把手上下留白从 2px 减至 1px，加粗 2px，不占用额外画布空间。

`AudioTimeline` 只接收 File、既有 video、视频毫秒时间 / 时长、只读试听状态 / 位置 getter、只读 cues、字幕草稿与动作回调，不持有字幕文档或历史副本，不自行播放声音。

多选高亮通过工作区显式传入的只读 selectedIds 绘制：`selectedCueIntervals` 分别投影所有已选行区间，当前活动行使用其时间输入草稿，其他行使用 cues 的有效预览时间。复用原 active 色表与联合裁剪路径，保留行间空隙，重叠部分不叠加变亮；Waveform/Spectrum 共用此规则。入出点控件仍只显示当前活动行，选择不另建音频状态。EditorWorkbench 按 EditState 缓存 ID 数组，播放时钟更新不会造成额外画布重绘。回归见 cue-intervals.test.ts、browser-tests/linked-boundaries.mjs 的四行多选/间隙/改单选像素检查，以及 test:audio-reuse。

选区色表在原 Icy Blue 基础上增强明暗对比：RGB 各通道向白色提升剩余距离的 12%，选区背景由 64/32/96 变为 87/59/115，保持原能量曲线和白色端点。未选区色表不变，频谱能量/垂直缩放及波形幅度不变；Waveform 共用更明显的选区背景。

显示模式是受控 mode 属性，由 App 的账号设置经 EditorWorkbench 传入，默认 Spectrum；选择和显式保存入口位于个人设置的「音频显示」，工作区不提供切换器。mode 更新只改变分析/绘制请求，不重置坐标、File、video 或已有 PCM；本组件不请求账号设置或持久化偏好。音频区域不再有标题 / 模式 / 缩放 / 当前工具栏，原高度全部给画布。普通滚轮（纵向或横向）平移，Shift+滚轮缩放；wheelViewport 统一指针锚点、边界约束与 deltaMode 单位。

右侧保留 18px 给 Vertical Zoom 原生竖直滑块；移除常驻文字和倍率，悬停提示当前倍率。向上增强、向下减弱，双击滑块恢复默认；方向键、Home / End 可操作。`AudioTimeline` 独立持有 `verticalZoom`（默认 1.0，范围 0.5–4.0，步长 0.01），仅在组件卸载时重置；切 mode、File 或水平视窗不重置。它不进入 Worker 请求、账号偏好、字幕 DTO、video 音量或播放状态。

画布下方是 10px 高的横向滚动条，与画布等宽。底部不再显示播放时间、入出点信息或滚轮操作提示，也不保留状态栏占位；省出的高度由画布使用。`AudioScrollbar` 接收同一个 AudioViewport、秒时长及 onScroll 回调，不存储另一份视窗；滑块长度按可见时长占比计算，最小 24px，短视频全部可见或未加载媒体时填满并禁用。拖动使用 pointer capture，可点击轨道定位，方向键移动视窗的 10%、PageUp / PageDown 移动一屏、Home / End 到两端。滚动只平移视窗并暂停自动跟随，不定位视频或修改字幕，播放头拖动时继续冻结视窗。缩放、滚轮、字幕选择和播放跟随通过原视窗同步滚动条。真实浏览器回归位于 `browser-tests/audio-scrollbar-checks.mjs`，由 vertical-zoom 脚本调用。

Spectrum 将 Worker 已有 -80..0dBFS 对应的归一化能量 `e` 映射为 `e ** (1 / verticalZoom)`，再查原 normal / inactive / active 色表。1.0 保持原图；增大提亮弱信号，减小压暗弱信号，零能量与满量程端点不动，避免整段高亮截断。频率采样、时间坐标及颜色方案保持，低于原 -80dBFS 分析阈值的信号不能通过显示缩放恢复。Waveform 只将峰值显示幅度乘以同一个值并限定在波形区域内，不修改峰值缓存或音频。

Spectrum 本体（22px 标尺以下）左键单击设置入点草稿，右键按下设置出点草稿并阻止原生右键菜单；坐标复用 timeAtX，经过下述标记吸附后由 boundaryTime 限定到既有 10ms 网格。右键使用 PointerEvent 的小数坐标，contextmenu 仅负责阻止菜单，避免该 MouseEvent 坐标取整引起一格偏差。左键移动超过 3px 仍为平移，不会顺带设置入点。播放头 / 入点边界的左键拖动优先，普通出点边界用右键拖动（下述联动支持修饰左键），标尺与 Waveform 仍单击定位视频。

鼠标定时及边界拖动共用 `boundary-snap.ts`：默认吸附到 8 CSS px 范围内最近的可见标记，距离相同取较早者，Shift 临时取消。目标包含其他字幕的真实入出点、当前时间草稿另一端，以及显示播放头的实时位置（试听 getter 优先，否则 video.currentTime）。当前行的已应用旧边界不作为目标；视窗截断边缘不产生虚假标记，视窗外 / 超过媒体与 ASS 上限的目标被排除。目标距离按原始指针时间计算，最终仍限定到 10ms / 媒体范围；不改变非法区间校验、方向键 10/100ms 微调、草稿提交或历史分组。`AudioTimeline` 按 cues / selectionId 缓存其他行端点，目标可见性按指针手势的视窗快照判断，仅通过显式 pointerTime 回调把规则交给 AudioBoundary；不向下传字幕文档或历史状态。关键帧由上层媒体 hook 通过只读 Float64Array 显式传入，二分选取手势视窗内目标，与其他标记一起按原始时间竞争最近者；最终仍走同一 10ms 网格。关闭个人「显示音频关键帧并吸附」时传入空索引，因此没有不可见关键帧吸附。时间轴不读取账号 API 或索引任务；标记 Canvas 共用 media 的只读覆盖组件，位于 22px 标尺以下，Waveform/Spectrum 都显示。编码关键帧不保证切镜，索引读取和资源边界见 [媒体模块](../../media/README.md#编码关键帧2026-12-04)。

规则参考 Aegisub 的 [默认 Snap Distance/Enable](https://github.com/Aegisub/Aegisub/blob/master/src/libresrc/default_config.json)、[Shift 与像素距离换算](https://github.com/Aegisub/Aegisub/blob/master/src/audio_display.cpp) 和 [SnapMarkers 最近标记选择](https://github.com/Aegisub/Aegisub/blob/master/src/audio_timing_dialogue.cpp)。纯函数回归见 `boundary-snap.test.ts`；真实 Chrome 回归为 `npm run test:boundary-snap`（默认 5173，可用 BOUNDARY_SNAP_URL 覆盖，FFmpeg + 隔离 HTTP fixture，无开发数据库写入）。实际检查与限制见 [吸附验证记录](../../../../docs/experiments/boundary-snap.md)。

onBoundaryChange 是统一的时间草稿回调：ASS 文档就绪、canEdit 通过、工作区可见、快捷键未暂停且无转换 / 待确认导入时可用，不要求已选字幕。G / Enter（或个人覆盖键）统一校验并进入下一条，逆序等非法区间由原校验处理，不自动交换边界。点击定时不定位视频、不移动视窗，也不重置缩放。浏览器验证见 `browser-tests/boundary-click-checks.mjs`。

本地工作区初始化或导入无行 ASS 时，EditorWorkbench 经 `../cue-defaults.ts` 补一条 0–2 秒空文本字幕并选中；加载视频后直接显示两条分开的入 / 出点线，使用文档第一种样式。已有行不被重新初始化，未修改的默认行不触发刷新 / 导入确认；编辑后的草稿和已导入字幕继续保护。删除所有行后的 0 / 0 草稿仍可显示、定时，不立即补回被删行。非空文档没有选中行时仅显示已存在的字幕区间。无效时间字符串仍暂不绘制活动边界，原输入保留。

出点边界不拦截左键的 down / up 事件，交给 Spectrum 的入点点击或视窗平移处理，因此可以直接把上一条的出点用作下一条入点。匹配按键的边界拖动用 pointerId / 视窗快照 / 抓取偏移管理捕获；结束或取消后释放。出点自己的 contextmenu 仅阻止菜单，避免右键拖动结束时由父级重设时间；方向键微调仍保持。两条边界重合 / 零长度时允许保留草稿、提交和创建，不自动拉长；倒序时间不能提交。零时长无区间色带，但仍可用入点 / 出点控件调整。

连续打轴流程是：左击定入点 → 右击定出点 → G / Enter 提交并下一条。EditorWorkbench 调用 `../commit-timing.ts` 写回当前行；存在下一行时只选择它，保留其时间、样式与文本；位于末尾时新增并选中空行，起点沿用刚提交行的出点、默认时长 2 秒、样式继承，默认时长与初始化共用常量。“创建新行”和“循环试听 / 提交并下一条”按钮行均已移除，提交和试听快捷键保留。显示 / 导航共用 `../../subtitle-model/cue-order.ts`，不重排原始 ASS 数据；非法区间或新增行超出时间范围时整次拒绝，不改变选中行或丢弃草稿。下一条选择沿用已有选择跟随视窗逻辑，不移动视频播放位置。回归见 cue-defaults / commit-timing 与 `browser-tests/commit-timing-checks.mjs`。

- `viewport.ts`：秒坐标、0.5–60 秒视窗、以指针为锚的缩放、平移边界；`xAtTime` 是标尺、频谱和 DOM 覆盖线共用的时间到位置映射。
- `ruler.ts`：纯函数负责 Aegisub 3.2.2 八档刻度、整数毫秒 tick 索引、相对上一条实际显示标签的前缀省略、测量避让；仅计算可见视窗。
- `draw-ruler.ts`：在原 canvas 顶部 22px 内绘制黑底蓝字、6px / 4px 刻度与一物理像素底线；导出 AUDIO_RULER_HEIGHT，供绘制和点击区域分派共用，不拥有视窗或交互状态。
- `draw-audio.ts`：canvas 像素绘制，合并峰值桶；先绘制普通信号，再对其他字幕区间的联合裁剪区切换 inactive 色表，最后对全部已选区间（当前行用时间草稿）的联合裁剪区切换 active 色表。重叠区间不累计变亮，已选区间优先；波形共用同一范围背景，峰值仍只绘制一次。不解码媒体、不修改状态。
- `AudioTimeline.tsx`：模式 / 视窗、pointer / wheel 生命周期，视频 / 音频试听的只读播放头和边界叠加。
- `AudioScrollbar.tsx`：受控横向滚动条、滑块比例、pointer capture 与键盘平移；只依赖视窗类型和既有时间格式化函数。
- `AudioCueIntervals.tsx` / `cue-intervals.ts`：其他字幕的只读边界及底线，区域填色由 Canvas 的实际频谱色表承担，不再叠加蓝色透明遮罩。入点为橙色、出点为紫色的 2px 虚线（90% 不透明度），与活动边界共用局部 CSS 颜色变量。相邻区间共享时刻时，出点线在左侧、入点线在右侧，保留两种颜色。只生成可见区间，按 cues / 当前行 / 视窗缓存投影；intervalPosition / xAtTime 同时用于 Canvas 裁剪及 DOM 边界。只绘制真实可见的端点，截断边缘不冒充字幕边界；pointer-events:none，不拦截定时、拖动、定位或滚轮。当前行从只读边界中排除，保留橙 / 紫实线与入 / 出文字。直接读取现有 cues，因此导入、提交、修改、删除后同步更新。
- `BoundaryCaps.tsx`：当前行滑块与非当前行边界共用上下两个 9px 三角端帽，入点向右、出点向左，形状参考 Aegisub PaintFoot。端帽不扩大命中区，pointer-events:none；随竖线定位到频谱本体顶 / 底，不覆盖标尺，不在裁剪边缘伪造端点。
- `AudioBoundary.tsx`：有 pointer capture 的可访问边界滑块；拖动及方向键将时间吸附到 10ms，Shift 方向键为 100ms。仅更新 EditorWorkbench 的 changeTimeDraft；G / Enter 通过 commitAndAdvance 提交。逆序等草稿继续由原校验拒绝，未绕过字幕契约。局部 CSS 覆盖全站按钮的绿色焦点外框；鼠标聚焦通过 data-pointer-focus 隐藏外框（避免主动 focus 继承之前的键盘焦点样式），按键或失焦清除此标记。键盘的 :focus-visible 使用与入 / 出点一致的 1px 内框，不改变命中区或编辑行为。
- `draw-spectrum.ts`：仅绘制 Worker 的时频能量；每个组件持有 SpectrumImageCache（WeakMap），每个 tile 缓存一份目标高度的 Uint8 能量、一份共用 ImageData 临时缓冲、normal / inactive / active 最多三张 canvas 和各自最新 zoom。拖动只重着色并原地上传，不重新采样、不累积历史 zoom 图像；随 tile 释放，不创建全局缓存。高度 / DPR 改变时按需重建。
- `spectrum-pixels.ts`：纯函数负责能量重采样与显示曲线 / 色表映射；normal 保留原黑 / 蓝 / 青 / 白色表，inactive / active 沿用 Aegisub 3.2.2 Icy Blue 的 HSL 参数。缩小按覆盖频带取最大值，放大插值能量，再量化为原有 256 档颜色索引。重着色只生成 256 项查找表并写入既有 RGBA 缓冲。低频在底部，alpha 恒为 255；三种状态共用同一能量和采样算法，不改 dBFS / FFT，不用 CSS invert 或整图滤镜。
- `media/audio/use-audio-analysis.ts`：Worker 会话与陈旧结果隔离，视图仅接收当前窗口的分析 tiles。

播放头 RAF 从独立试听控制器 getter 读取音频位置（完成后保持出点），idle 时回到 video.currentTime；只更新一条 DOM 线和 footer 时钟，波形仅在数据 / 视窗 / 尺寸 / 显示状态变化时重绘。视窗在无视频元数据时不被跟随逻辑重置。字幕行选择经 revealInterval，仅在区间超出视窗时移动；已可见的下一行保留视窗与之前区间的上下文，输入时间草稿不会重置缩放或平移。已有 seekVideo / EditorWorkbench 的操作仍是播放和字幕状态入口。

`visible` 从 EditorWorkbench 显式传入。只有可见工作区、可见标签页中的视频播放/音频试听运行持续 RAF；暂停、结束、隐藏、卸载取消。play / pause / seeking / seeked / timeupdate、试听阶段/终点、视窗/尺寸变化及 visibilitychange 作离散刷新；恢复显示读取当前时钟。时钟、播放头位置/hidden 和试听 data 属性仅在值变化时写 DOM。无定时轮询，不改变普通视频和独立试听的时钟所有权。`npm run test:audio-reuse` 对暂停两秒零 RAF/DOM 写入、隐藏零持续 RAF、恢复后暂停定位、模式/tile 复用作真实浏览器断言。

音频画布也在 verticalZoom 变化时重绘；React effect 经 requestAnimationFrame 合并更新，每帧使用最新参数。主 canvas 只在实际尺寸 / DPR 变化时调整 backing store，普通重绘重设坐标矩阵并覆写背景，避免重复清空 / 分配画布。验证命令：`cd frontend && node browser-tests/vertical-zoom.mjs`，默认连接 5173（可用 AUDIO_TIMELINE_URL 覆盖），API 使用浏览器内 fixture，无需数据库；真实 Chrome / FFmpeg 验证颜色、拖动、复位、缓冲复用、模式切换、水平缩放、播放头 / 标尺和窄屏。详情见 [垂直缩放记录](../../../../docs/experiments/vertical-zoom.md)。

红色播放头的可拖命中区为 12px，悬停光标为 ew-resize，没有新增悬浮提示。AudioTimeline 的同一个 pointer capture 生命周期通过 `TimelineDrag.kind` 区分视窗平移与播放头定位；按下时记录既有 AudioViewport 和抓取偏移，拖动通过 timeAtX → 原 onSeek → seekVideo 更新视频时间。拖动期间阻止视窗自动跟随 / 滚轮缩放平移，指针出界时限定到当前可见范围；不自动延伸视窗。定位保留视频原来的播放 / 暂停状态，不修改字幕草稿。

pointerup / pointercancel / lostpointercapture 均清理拖动状态，按 pointerId 隔离多指操作。播放头与字幕边界重叠时边界优先命中，保留原边界编辑。video.currentTime 在定位时可能取整到微秒；判断可见范围允许 1µs 容差，并把边缘显示位置约束到 0–100%，避免边缘舍入误触发平移或隐藏播放头。真实浏览器回归位于 `browser-tests/playhead-checks.mjs`，由 audio-timeline 脚本调用。

左 / 右键操作 stage 时显式 focus({preventScroll:true})，右键定出点不再保留此前输入框的焦点。边界滑块继续在匹配按键拖动时保留自身焦点，方向键微调不变；workspace 的快捷键过滤允许 role=slider 上的 Enter / Space 提交 / 试听，避免原生 button 元素的激活规则吞掉打轴动作。普通按钮的鼠标点击由 EditorWorkbench 将焦点交回 main。默认 Tab（个人设置可选 Ctrl+Space）在 main 或 audio-stage（含边界滑块）聚焦时进入字幕文本框，再按当前绑定返回 main；由上层 subtitle-focus.ts 唯一处理，时间轴不新增模式或键盘监听器。改为 Ctrl+Space 后 Tab 恢复原导航；其他控件、Shift+Tab、文本输入和 IME 保留原行为。两组时间采集 / ±10ms 按钮已移除，时间输入框仍可编辑；真实键盘回归见 `browser-tests/shortcut-focus-checks.mjs` 与 `browser-tests/subtitle-focus.mjs`。

Ctrl / Cmd + Delete 或 Backspace 由工作区删除当前行，音频组件不自行修改字幕。输入框内保留原生按词 / 按行删除，IME、长按重复及待确认导入继续保护。删除后工作区选择相邻行或重置空文档草稿；背景区间从新 cues 更新。首条标记、历史区间的平移 / 缩放对齐、鼠标穿透和删除回归见 `browser-tests/commit-timing-checks.mjs`；投影与视窗规则见 cue-intervals / viewport 测试。

本目录 viewport 测试覆盖坐标不变量；完整页面交互见 `frontend/browser-tests/audio-timeline.mjs`。布局继续使用项目 CSS 变量和原音频占位的空间。

## Aegisub 标尺契约

参考 [3.2.2 AudioDisplayTimeline 的 ChangeZoom / Paint](https://sources.debian.org/src/aegisub/3.2.2%2Bdfsg-3/src/audio_display.cpp/)。保留现有频谱绘制与 0.5–60 秒缩放范围，只替换原重复全时间标签和纵向网格。按像素每秒选择绝对时间刻度；225px/s 对应 100ms 短刻度 / 1s 长刻度，500px/s 对应 10ms / 100ms，20px/s 对应 1s / 10s。标尺与频谱、播放头、字幕边界共用 `AudioViewport`，不引入滚动状态。

按任务要求，首个完整显示的标签始终包含小时（例如 `0:00:05`），而非源码中短音频可省略小时的行为；其后按已绘制标签省略重复小时 / 分钟。秒补两位，小数精度为 1 或 2 位。`measureText` 检查完整文字与 4px 间距；碰撞或右侧裁剪时只跳过文字，不跳过刻度，也不更新前缀上下文。极窄窗口允许没有能完整容纳的标签。

Canvas 采用 getBoundingClientRect 的小数 CSS 尺寸，与 DOM 覆盖线一致；backing store 按完整 DPR 取整后，用实际横纵比例映射回 CSS 坐标，避免 clientWidth 取整造成位置偏差。ResizeObserver 和 resolution 媒体查询分别触发尺寸 / 屏幕 DPR 改变后的重绘。纯函数回归见 `ruler.test.ts`；`browser-tests/ruler-checks.mjs` 由既有 audio-timeline 浏览器回归调用，验证真实画布文字、缩放、滚动、resize / DPR 和点击标尺定位。字体采用现有 11px 等宽字体，不保证与 Aegisub 平台原生字体逐像素一致。

空文件、读取中、分析中与错误状态只占音频区域。输入非法时间时暂不绘制边界，保留编辑器原文；切文件时不显示旧数据。窗口结束点包含视频结束时刻，避免暂停在片尾时反复触发跟随重绘。

## 深色频谱与波形

频谱显示线性 0..Nyquist（48kHz 音轨显示至 24kHz），上限 / 下限文字来自实际 SpectrumTile，不再硬编码 8kHz / 80Hz。固定 -80..0dBFS 色阶在区间外使弱能量接近黑色，强能量依次为蓝、青与白；区间内使用不同 HSL 色表，静音背景有意显示为紫色调，强信号偏青绿 / 浅色，当前行更亮。不做逐帧自动归一化或降噪，不掩盖真实谐波。波形使用同样的区间背景与浅蓝峰值，播放头为亮红，入出点为橙 / 紫；状态提示限定在 `.audio-timeline` 内使用深色，没有改变全站主题和布局。

计算与显示选择的证据、兼容范围见 [频谱调查](../../../../docs/experiments/spectrum-display.md)。数值测试为 `media/audio/spectrum.test.ts`；颜色、频率方向、窄频带保留与上下采样见 `spectrum-pixels.test.ts`。浏览器回归使用带静音的 1kHz / 3kHz / 12kHz 合成 MP4；图中横向线条是已知正弦信号，不代表真实语音观感验收。

区间状态色表、端帽的源码依据与回归见 [区间绘制记录](../../../../docs/experiments/interval-rendering.md)。这不是完整照搬 Aegisub 的 FFT / 能量模型：沿用原 normal 色表和分析尺度，仅引入其区间色表参数与 marker feet 形状。

项目集成：打开项目不初始化默认行或改写已保存快照；本地 File 通过项目 SHA-256 校验后发布给分析 Worker。归档/会话失效/未验证媒体时禁用边界草稿更新及提交、删除。项目保存仍只包含已提交字幕；模式切换和隐藏恢复不重建 video。交互回归在 `browser-tests/main-audio-integration.mjs`，登录使用隔离项目浏览器库，运行方式见仓库集成记录。

账号 mouseSetsCueBoundary 受控属性默认 true，沿 App → EditorWorkbench 传入。false 时只改变频谱背景单击：左击与标尺共用原 onSeek，右击不更新出点。边界组件/拖动、播放头拖动、平移/缩放保持原逻辑；组件不持久化设置。播放头裁剪与拆分快捷键独立于此开关，规则见 [编辑操作契约](../../../../docs/editing-operations.md)。

## 试听与视频时间的边界

普通工作区 Space / S 和 Q / W / E / D 经原个人快捷键映射调用 media/audio 的独立试听控制器。开始时只暂停视频，不跳到选区；视频进度条 / ASS 始终读静止的 video，音频播放头读控制器。组件仅通过 getAuditionPosition 读取音频时钟；preparing / error 复用画布内的状态提示，不自行创建声音或修改视频。频谱滚动 / 缩放请求仍只取消分析，不中断试听。主动拖动播放头 / 点击标尺定位仍走 onSeek，工作区先取消声音，再定位视频。普通播放及全屏 Space 继续使用 video。范围算法、焦点 / IME、个人配置及字幕草稿契约保持。

选区试听（Space / S 或个人覆盖键）准备和播放期间，右键点击、出点拖动及边界方向键通过 EditorWorkbench 显式更新控制器出点，按视频时长截断；缩短 / 延长都保留音频时钟，新出点已经被播放头越过则立即停止。时间草稿和手势历史仍由工作区唯一拥有，时间轴不保存播放范围。改入点、手输时间和固定 500ms 试听期间的边界修改仍取消试听；完成后改出点不自动播放。真实输出、右键和拖动回归位于 `browser-tests/audio-audition.mjs`。

控制器、独立 Worker、预算与测试见 [audio README](../../media/audio/README.md)；真实输出验证见 [试听记录](../../../../docs/experiments/audio-audition.md)。

字幕表格的主动行号 / 文本选择由 EditorWorkbench.selectCueFromTable 负责：停止试听、暂停并定位视频到该行已应用入点；时间轴继续通过 video 和选择属性更新。G / Enter、删除 / 拆分等程序化选行不自动定位。无视频仍可选行，超片长入点保留原时间并显示定位错误，验证见 [字幕表格记录](../../../../docs/experiments/cue-table.md)。

## 工作区历史回调

相邻边界联动：先多选首尾相接的字幕，Windows Ctrl / macOS Command 在 pointerdown 时启用联动。修饰键来自 `boundary-modifier.ts` 的平台映射；修饰左键可拖出点，原右键出点拖动保留。`onBoundaryGesture(point, linked)` 由工作区冻结已选且按草稿时间精确重合的其他端点，句柄 `targets` 只用于排除正在移动的吸附目标；拖动途中不增补目标，释放修饰键也不拆开本次手势。普通点击与方向键不启用联动。

AudioTimeline 的 cues 接收工作区完整有效预览投影，因此其他行端点及信号区间与当前草稿同步，字幕表/保存仍接收已应用文档。G / Enter 统一应用由上层负责；取消手势保留两侧已发生的草稿修改，撤销同步恢复。时间轴不保存其他行的时间副本或跨行绑定。类型与持久化边界见 [工作区契约](../README.md#相邻边界联动)。浏览器回归 `npm run test:linked-boundaries` 在真实 Chromium 指针事件中模拟 Windows/macOS 平台映射；不等同于两种操作系统的原生人工验收。

字幕历史属于上层 workspace-ui。onBoundaryChange 报告一次单击；onBoundaryGesture 返回工作区发放的 change/end 句柄，AudioBoundary 只保留指针/键盘生命周期。pointerdown 前 begin，pointerup/cancel/lostpointercapture/blur 后 end；方向键同键 repeat 到 keyup/blur 合并一次。取消保留已经发生的草稿修改。historyEpoch 在工作区恢复时终止 capture/旧按键，工作区令牌同步失效，迟到事件不能覆盖撤销。回调撤除（隐藏、忙碌、弹窗、无权限等）同样结束手势。时间轴不拥有字幕历史、文档副本或保存状态。

恢复 epoch 改变时跳过基于 selectionId 的 revealInterval，因此撤销/重做不主动移动视窗；媒体位置/缩放/视窗不进历史。完整契约和真实浏览器回归见 [工作区模块](../README.md)。

视频进度条的「显示视频进度条关键帧」偏好与本模块独立，关闭它不会改变音频标记或吸附。两个开关都关闭时上层取消未完成的索引任务，任一开启时共用同一份索引。

自动打空轴仅经工作区应用后成为普通 cues；时间轴不拥有检测状态或模型，沿用已有试听、拖动及G/Enter微调，不新增算法依赖。

慢速试听时只读 AuditionState.rate，在图内右上角（避开22px标尺和垂直缩放）显示紧凑倍率文字，无新布局、交互或状态所有权。pointer-events:none / user-select:none，边界和播放头层级高于文字。普通试听/空闲不渲染。进度仍由现有 RAF 读取控制器原片毫秒，不使用倍率换算自己的时钟。
