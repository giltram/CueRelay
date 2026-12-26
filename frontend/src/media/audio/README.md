# 本地音频提取与分析

`local-audio.ts` 是只依赖 Mediabunny 的提取叶子模块；`audio.worker.ts` 组合提取 / 分析 / 缓存；`use-audio-analysis.ts` 是 React 与 Worker 之间的适配层。媒体模块不依赖工作区、字幕 DTO 或后端。视图与坐标属于 `workspace-ui/audio-timeline`。

## 公共契约

- `LocalAudioSource.open(file: Blob, signal?)`：传入已经选择的视频 File。只启用 MP4 容器，选择主音轨，用实际 `AudioDecoderConfig` 检查原生 WebCodecs 和 `track.canDecode()`。不注册额外解码器。
- `metadata`：编码、声道数、采样率、首包时间及元数据中的结束时间（可为 null）。单位均为秒；`endTimestamp` 不是减去音轨起点后的长度。
- `readRange(start, end, consume, signal?)`：流式返回 `[start, end)` 内、保留原声道的 f32 PCM，回调必须同步消费。保留 sample 的 presentation timestamp；不减去首包时间，不拼掉间隙，不伪造静音。负时间的 AAC priming 会在复制时截去，部分首尾帧按采样率裁剪。空区间可返回 0 chunks。
- 每次提取至多 10 秒、16 MiB 输出 PCM。后续宽视野应分段调度与降采样，不能直接提高限制后累积全片 PCM。
- 新请求取消旧迭代器；外部 AbortSignal 仅控制本次 open / read 操作。打开成功后由调用方拥有会话，必须在换片 / 卸载时 `dispose()`。取消抛 `AbortError`；其他错误有 `AudioExtractionError.code`。
- `diagnostics`：累计物理读取字节数、最大单次读取和配置的缓存上限。含库预取，不等同于驻留内存。

## 资源与边界

`BlobSource` 的字节缓存配置为 8 MiB。解码使用 `AudioSampleSink.samples(start,end)` 的内建有限预解码队列，逐块 `copyTo` 后在 finally 中关闭 sample；退出 / 取消时调用 iterator.return，销毁会话时 Input.dispose。模块不保留 PCM，调用方不能无限保留 chunks。库仍会解析容器索引，索引内存和解码器原生内存不属于 8 MiB 字节缓存限额。

提取模块本身不调用整个 File.arrayBuffer、decodeAudioData 或 AudioContext，不发起媒体网络请求。独立试听由下述控制器组合 PCM 与 Web Audio。解码不支持与读取错误由音频区域单独显示，不能清除视频或字幕。阶段 A 的验证页与现有工作区相互独立。

## 验证入口

- 同目录 `local-audio.test.ts`：裁剪、时间偏移、内存预算、取消与错误 / 生命周期单元测试。
- `frontend/experiments/audio-probe.html`：开发服务器专用手动探针，同一 File 同时交给 video 和提取模块。显示 PCM / 读取统计，不输出 PCM 音频。
- `frontend/browser-tests/local-audio.mjs`：FFmpeg 自制样本 + Playwright / Chrome 实际浏览器验证，包括 5 GiB 稀疏容器寻址；详见 [实验记录](../../../../docs/experiments/local-audio.md)。

## Worker 与视图接线

LocalVideoPlayer 的 onFile 发布同一已选 File；EditorWorkbench 将 File、video、毫秒播放时间和选中字幕草稿传给 AudioTimeline。坐标和分析以秒为单位，仅在字幕 / 播放接口边界转换。文件不进入字幕 DTO 或 React 文档数据。

Worker 每次只处理最新视窗，以 2 秒段读取 PCM，用 4096 个 min/max 桶保留约 0.5ms 的瞬态；渲染时按像素合并桶。反相声道不会因下混而消失。单个 ByteCache 以 PCM + 分析 typed arrays 的实际 byteLength 计费，上限 32 MiB；视图只保留当前窗口相交的分析 tiles（视窗最多 60 秒），不接收 PCM。没有多级缓存或全片扫描。

视窗请求的 `retained` 仅声明同一 File/Worker 下 UI 当前仍持有的 tile 起点和 spectrum 能力；固定分段与分析参数保证这些结果可复用。Worker 跳过已满足模式的 tile，不重复 postMessage typed arrays；波形升级频谱或新进入视窗的分段仍照常分析/发送。hook 先裁剪到当前窗口，不新增永久 Map、不 transfer Worker 唯一缓存。旧请求 id、换片/卸载隔离不变，已有 tile/spectrum 对象身份保留后 UI 的 WeakMap 图像自然复用。若未来增加 FFT/分析参数，须同时扩展此复用契约，不能只按起点复用。回归见 `audio-worker.test.ts`、`npm run test:audio-reuse` 和 [性能验证](../../../../docs/experiments/browser-performance.md)。

每个 File 单独拥有 Worker；替换 / 卸载直接 terminate。视窗请求带递增 id，Worker 取消旧 readRange，UI 忽略旧 id；缓存命中循环也让出事件队列，避免旧视窗阻挡新请求。重计算和解码不在主线程。视窗 Worker 始终只做分析；普通播放头读取 video.currentTime，独立试听时读取试听控制器，完成时保留音频出点。手动平移暂时停止跟随，主动定位 / seeked 恢复。

## 频谱

`spectrum.ts` 使用 fft.js 4.0.4（MIT，零运行时依赖），不用大型可视化框架。Hann STFT 的 FFT 长度按采样率选择最接近 43ms 的 2 次幂（512–8192），hop 为 FFT/4；48kHz 时为 2048 / 512。使用绝对时间 hop 网格和相邻 PCM，避免 2 秒分段边缘重新起窗。每声道单独 FFT 后平均功率，避免反相下混抵消。频率线性映射 0Hz–Nyquist，行数为 min(512, FFT/2)，低频行在前；每行聚合覆盖 FFT bins 的峰值，并包含 DC / Nyquist 端点。

单边峰值幅度功率以 Hann coherent gain 校正：普通 bin 用 4|X|²/sum(window)²，DC / Nyquist 用 |X|²/sum(window)²；声道间取平均，再做 10log10。固定 -80..0dBFS 映射至 0..255，阈值以下为零，不按帧或文件增益归一化。该值是打轴显示的峰值幅度标度，不是功率谱密度、RMS 或校准声学测量。颜色与目标显示高度的重采样属于 UI 模块，不进入 Worker。与 Aegisub 的幅度压缩不同，保留 Hann 的泄漏控制；调查依据与验证见 [频谱显示记录](../../../../docs/experiments/spectrum-display.md)。

两种模式共用 AudioTile 和同一个 PCM LRU，频谱仅在请求时计算；首尾窗最多多读相邻 2 秒段。谱图的 typed array 也计入同一 32 MiB 预算。FFT 每 16 列让出 Worker 事件队列并检查取消。UI 模式切换不重置坐标或播放器，ready 状态绑定 mode + start + end，避免新视窗暂时显示旧完成状态。

最终集成回归：`test:audio-timeline` 验证正式页面与生产包；`test:audio-lifecycle` 用开发专用 hook 探针验证快速换片 / 卸载，另在正式页面验证无音轨不阻断视频与字幕。探针允许换片仅用于测试，不改变生产页面原有的成功选片固定规则。资源验证计数指 terminate 调用，不等同于操作系统级原生内存审计。

AudioDisplayMode 仅是分析请求/输出的类型契约；个人偏好的保存和读取属于 accounts/account-ui/App。media 不访问账号或浏览器 Storage，受控 mode 改变时沿用同一个 File/Worker/PCM 缓存。

## 独立选区试听（2026-10-29）

依赖方向：`workspace-ui → use-audio-audition → {audition-controller, audition-reader}`；`audition-reader → audition.worker → local-audio`。协议 / 预算由 `audition-protocol.ts` 声明，控制器不依赖 React、video、账号、分析 Worker 或字幕。

- `AudioAuditionController.start({start,end})` 接受毫秒容器时间；同步取消旧会话并在用户手势内创建 / resume AudioContext，进入 preparing。短范围全部准备，长范围先准备两窗后开始；准备期间不输出声音。
- `start(range, true, {loop: true})` 循环当前选区，`isLooping` 同步反映准备／播放中的循环状态。每轮结束释放旧节点与 Worker，复用 AudioContext，按同一有界预算重新准备；轮间可能有准备间隔，不保证无缝。出点跟随沿用最新有效出点；停止、替换、错误及生命周期清理均取消循环，空区间不重播。
- `start(range, true)` 开启选区出点跟随；`updateEnd(end)` 在 preparing / playing 更新出点，不重启会话、不改变起点或音频时钟。每次会话的 GainNode 在渲染时钟上排程截止，缩短后再延长仍复用已排程采样，超过已解码出点则串行预取续段；不增大原 PCM 窗口预算。新出点不晚于当前播放位置时同步结束；已结束的会话不因延长复活。固定 500ms 试听不接受出点跟随。
- `state` / `getPosition()` 是只读输出：idle / preparing / playing / finished / error、毫秒 position（null 表示 UI 使用视频位置）、message。位置只由 AudioContext.currentTime 推导，正常结束固定在请求出点；不读取或写入 video.currentTime。
- `scheduleAuditionChunks` 仅复制 `[start,end)` 中的采样到 AudioBuffer，保留 PCM 声道和 PTS；间隙通过未排程的时间自然静音，不把音轨首包移到零点。每块提前设置 start/stop，最后一帧按精确出点停止。50ms 初始排程余量只是开始前的准备时间，不缩短试听区间，不以提前停止补偿延迟。输出采样率转换 / 设备声道映射由 Web Audio 完成。
- `audition.worker.ts` 每次会话独立创建，按需使用 `LocalAudioSource.readRange`；串行请求，PCM transferable 发回后不保留缓存。分段最多 2 秒 / 4 MiB，高采样率 / 多声道自动缩短每窗；两个已排程窗加一个正在读取的窗，连同一次 AudioBuffer 复制的逻辑 PCM 上界 16 MiB。已播窗口及时断连并置空 buffer，不累积全片。保留分析 LRU 32 MiB、每个源读取缓存 8 MiB；容器索引、原生解码器及 GC 瞬时驻留不属于这些预算。
- 25ms 定时器仅更新状态 / 预取未来窗口。出点无需主线程及时执行；在已排程音频耗尽前无法完成预取时停止并明确报错，不迟到播放、不改变 PTS、不回退旧 video 路径。没有新增选区总长度限制。
- `stop()` 同步停止 / 断连所有已排程节点，终止 Worker、拒绝在途读取、隔离旧结果，回到 idle。重复触发从新范围起点准备。完成也终止 Worker；AudioContext 在同一可见 File 生命周期内复用，dispose / 换片 / 隐藏 / 卸载 / pagehide 时关闭，pageshow 可新建控制器恢复使用。
- `useAudioAudition(file,video,visible)` 在开始试听时仅 pause 视频；普通视频播放、seeking、emptied/error 都取消试听。工作区的播放 / 定位入口还会在操作前同步 stop，进入全屏也 stop，随后 Space 保留普通 video 播放/暂停。
- hook 只把阶段变化交给 React；AudioTimeline 的 RAF 读取 getPosition 更新一条播放头和 footer 时钟，不为音频进度重绘字幕表或频谱、不回写视频。准备 / 错误提示位于已有音频 footer；滚动 / 缩放 / 模式切换不会触碰试听会话。

验证：`audition-controller.test.ts`、`audition-reader.test.ts`、原 `local-audio.test.ts` 和 `range-playback.test.ts`；`npm run test:audio-audition` 使用真实 Chrome / FFmpeg、OfflineAudioContext 与 AudioWorklet 捕获实际渲染 PCM。开发专用 `experiments/audio-audition.html` 验证同一 hook 的换片 / 隐藏 / 卸载，不属于生产入口。结果、命令与限制见 [试听验证记录](../../../../docs/experiments/audio-audition.md)。

诊断：分析、独立试听及 Worker 通信边界向 diagnostics 叶子报告有限阶段/安全错误，不采集 PCM、File、文件名或摘要。Worker 通过纯 safety 函数传回安全类型和源码位置；主线程覆盖 error/messageerror，过期结果/正常取消继续隔离。分析状态只读提供，不能通过诊断恢复媒体。见 ../../diagnostics/README.md。

## 中英文展示边界（2026-11-15）

AudioExtractionError 兼容 Error 并保留 descriptor；控制器状态和 Worker error 消息携带 MessageValue，协议 type/数值字段不变。React 展示钩子格式化消息；纯解码/试听调度不依赖 i18next 或语言状态。普通翻译变化不会新建分析/试听 Worker。完整维护/语言验收流程见 [国际化文档](../../../../docs/internationalization.md)。

## 自动打空轴消费者

`media/vad/vad.worker.ts` 用独立 LocalAudioSource 分段读取同一 File 主音轨，不占用分析或试听 Worker、不共享缓存。VAD 在独立 Worker 下混与重采样；本模块的原声道/PTS契约不变。见 [VAD契约](../vad/README.md)。

循环轮次交界：updateEnd 在旧渲染截止已过而 tick 尚未运行时，先记录新出点，再按新范围启动下一轮；新范围为空则结束。单次试听仍按旧截止结束，不被迟到延长恢复。确定性假时钟回归见 audition-controller.test.ts。

## 一次性慢速试听

`start(range, true, {rate})` 在同一控制器/AudioContext 内替换上一轮；仅支持 shared/audio-audition-rates.json 的六档速度，不能与 loop 同时启用。`rate` 缺省 1，因此普通选区、固定边界片段、TXT 和循环仍走原 PCM 路径。

依赖方向增加 `audition.worker → tempo-stretcher → local-audio`（仅 PCM 类型）。TempoStretcher 是无浏览器/账号/字幕依赖的纯流式 WSOLA：20ms 合成 hop，40ms 粒度，±10ms 归一化相关搜索；全部声道共享匹配偏移，不做下混或重采样。Worker 在当前选区内多读前后最多 80ms 上下文，填充真实 PTS 间隙，跨 read 保留一 hop 尾部及不足一 hop 的待输出采样。末 hop 对齐真实源出点，保留片尾短音；后续出点延长从真实端点续接，保留绝对输出帧计数。上下文按请求时间补足真实静音间隙，不用较早的声音填掉音轨静音尾。极短选区仅复用其内部采样，不读取相邻语音。无新增第三方依赖或媒体上传。

慢速窗口按声道/采样率/倍率缩短，输出至多 2MiB，解码和上下文至多 2MiB；常规两个排程窗；出点重建时至多额外保留一个已裁到接缝的旧前缀窗。三个至多2MiB的排程窗、一次在途输出及 AudioBuffer 复制、解码/平面工作区和尾部仍有界于逻辑16MiB PCM预算。采样格式大到仅上下文就超过工作预算时明确报无法保调，不降调或整片解码。原生解码器、索引、GC 和每源 8MiB 文件缓存的既有预算口径不变。

AuditionChunk 在协议中明确区分于 LocalAudioSource.PcmChunk：拉伸后 PCM 保留原片起点时间戳，但 sample count 是输出时长。排程裁剪、start/stop、GainNode 出点和预取截止统一除以 rate；`getPosition` 则用经过时间乘 rate，所有播放头/参考字幕/拆分消费者仍读原片毫秒。live updateEnd 保留 session.origin。普通速度保留已解码 PCM；慢放的 WSOLA 选样/末粒依赖源出点，因此缩短出点时不能只更新增益。控制器在两个80ms源上下文之前截住受影响旧节点，销毁旧reader/Worker及在途结果，从接缝创建独立保调器并重排尾段；在安全源上下文内用10ms交叉淡化衔接独立保调器的波形相位。只有已排程或在途读取的上下文受新出点影响时才重建；必要时从 next 前最多80ms重算以保留淡化重叠。连续更新复用仍在未来且安全的原接缝，不叠加新的50ms余量；`next`只表示已接纳的连续前缀，在新尾段真正排好后才前进。未播放的替换尾段原位丢弃，已经开始的淡化须结束后才建立后继接缝，不能把多条旧窗同时恢复满增益。每窗记录实际渲染终点（含buffer耗尽），双方用同一实际重叠终点淡化；慢放源节点和包络共用输出帧取整，新窗连接前将初始增益设为零，避免首帧泄漏。revision同时阻止旧读取/打开的成功和拒绝覆盖当前结果。准备期（包括等待resume）缩短出点则丢弃全部旧准备结果重算，AudioContext的真实失败属于整个会话，不随reader代次作废。50ms起播余量内的缩短可从原起点重算，保留原origin并以它检验实际截止。接缝已播放时，仅可在新出点前的安全上下文之前前移；新尾段赶不上原时钟时，沿用预取失败路径停止，不能倒退、延迟播放时钟或继续输出可能越界的旧PCM。延长时保留原出点内已安全的PCM及reader，并立即预取后续，不能复活已结束的一轮。自然结束/已播窗口等最后两个渲染块排空后才断连，避免 currentTime 领先渲染块导致提前缺尾；精确 GainNode 截止不推迟。主动取消保持同步停止。

AuditionState.rate 只在开始实际慢放后提供；hook 仅为倍率/阶段变化重绘。结束、普通试听替换、错误、视频操作、换片、隐藏页面/工作区和卸载均清理。时间轴只显示非交互临时文字；设置不归 media 持有。

单元：tempo-stretcher.test.ts、audition-controller.test.ts。真实浏览器：audio-audition.mjs 用 OfflineAudioContext 和生产 Worker/AudioWorklet 捕获已知频率的 PCM，检查六档保调、时长、立体声、窗口衔接、出点更新、键位/IME、倍率显隐、视频倍速及设置刷新；详细测量见 docs/plans/slow-audition.md。

截止前回归由 `browser-tests/audio-audition-end-checks.mjs` 纳入既有试听专项：内存48kHz PCM在1秒前静音、之后为1kHz测试音。七档速度 × 直接1秒/预排缩短/再延长/播放中缩短/播放中再延长共35组，在真实 OfflineAudioContext 同时检查截止前后波形及原时钟。控制器单元另覆盖旧在途读取、迟到open、连续更新、取消及准备期更新。

非静音连续性回归：`browser-tests/audio-audition-continuity-checks.mjs`纳入完整试听专项，推进Chromium离线时钟并覆盖受控open/read延迟、8/16ms连续更新、已开始淡化、44.1/48/96kHz窗口边界与0.8×首帧、起播前10/20/80ms及真实超时；断言完整成功区间的幅度、零帧、原时钟、出点及最多三个排程源和释放。`audio-audition-worker-continuity.mjs`用合成MP4/生产Worker/真实增益链/AudioWorklet核对七档速度；严格实时截止允许明确预取错误，成功完成不得吞音。准备期的成功/拒绝、当前错误、resume失败和取消由控制器单测覆盖。本轮复现、验证及限制见[修复记录](../../../../docs/plans/slow-tail-repair.md)。
