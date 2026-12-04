# 视频关键帧（2026-12-04）

范围：选片后从视频编码索引读取关键帧的呈现时间，在音频波形/频谱和视频进度条标记；接入既有最近 8 CSS px / Shift 取消的定时吸附。个人音频标记/吸附与视频进度条标记使用两个独立开关，均默认开启；只有音频开关关闭时移除关键帧吸附。无批量对齐、镜头分析、外部文件导入或字幕自动修改。

实施顺序：
1. media 独立读取与取消生命周期；只读取 packet 元数据，不解码、不依赖音轨。
2. accounts 模型/迁移/API/默认值；App → EditorWorkbench 显式设置链路。
3. 受控标记、既有吸附入口；保持 10ms 草稿与历史契约。
4. 真实媒体/纯函数/API/迁移/浏览器回归和架构文档。

资源边界（按 F1 修正）：单次读取最多 1MiB，每任务累计实际读取最多 64MiB，单段缓存最多 1MiB；任务取消立即 terminate Worker，结果按 File 隔离。metadataOnly 不能保证底层不读取/保留编码载荷，超限整次停用索引；高密度标记按屏幕像素合并绘制，不创建逐帧 DOM。解析失败仅停用辅助标记，不影响播放和字幕。

## 完成的契约与上游依据

- `media/video-keyframes` 读取容器 key packet 的 PTS；mediabunny 负责 VFR/B 帧和 edit offset。没有音轨时仍读取，不将首帧强行归零。依据：[Aegisub FFMS 视频提供器](https://github.com/Aegisub/Aegisub/blob/master/src/video_provider_ffmpegsource.cpp) 的 KeyFrame/PTS 索引。
- 关闭显示同时取消关键帧吸附。核对了 [Aegisub 上游 audio_marker.cpp](https://github.com/TypesettingTools/Aegisub/blob/master/src/audio_marker.cpp)：`AudioMarkerProviderKeyframes::Update` 在 enabled=false 时清空 markers，`GetMarkers` 仅返回此集合；[经典对话定时 SnapMarkers](https://github.com/Aegisub/Aegisub/blob/master/src/audio_timing_dialogue.cpp) 从同一 provider 取吸附候选，因此隐藏后没有该类吸附目标。本实现将空索引交给音频显示和原吸附入口；后续新增的视频进度条开关独立控制另一处显示。
- `accounts.0008` 新增 show_keyframes=true；无行账号的只读 GET 返回 true，旧行迁移保留其他值和 updated_at。HTTP 白名单与服务均接受严格 bool 的部分更新。
- 设置保存沿用原字段版本、账号隔离和返回工作区刷新机制。显示开关不重建 video、不改变草稿、历史或服务器文档。中英文手册已同步。
- 分配前读取预算与上游兼容边界见 [F1 修复记录](keyframe-read-budget-fix.md)，发布索引最多 1,000,000 个 Float64（8,000,000 字节）；超限整次失败。容器元数据/临时数组额外占内存，详见媒体 README。任务完成/失败 finally dispose，取消则 terminate 整个 Worker；不保留旧 File。Canvas 密集索引按物理像素去重。

## 实际验证

2026-12-04，在隔离 HTTP fixture / 一次性 PostgreSQL 16 容器（端口 55435）完成，未迁移开发数据库、未提交或部署：

- `npm run test -- --run --exclude 'platform-tests/**'`：77 个文件、711 项全部通过，包括真实视频 ffprobe PTS 比对、超限整次拒绝/释放输入和原时间轴/编辑单测。
- `npm run typecheck`、`npm run build`、i18n 校验、`git diff --check` 通过；build 保留原有大 bundle 提示。
- `manage.py test accounts http_api.test_identity --settings=application.test_settings --noinput`：55 项通过，含模型迁移、严格 bool、部分更新原子性、账号隔离、CSRF/身份边界。`check` 与 `makemigrations --check --dry-run` 通过。
- Chrome 147：`test:video-keyframes` 通过。覆盖标记像素位置、8px/Shift、点击与左右键边界拖动、与字幕端点竞争、时间草稿、提交后撤销/重做、设置刷新/隐藏无吸附/重新开启复用、不重建 video、Waveform、全屏进度、无音轨，以及旧 File/取消/卸载后的迟到回调不能发布；1,000,000 个密集标记仍仅一张 Canvas、每次绘制不超过每像素一条线。
- 原 `test:boundary-snap`、`test:video-progress`、`test:fullscreen-playback` 浏览器回归全部通过。
- 检查前端本地 TS/TSX 的相对 import/export/import() 图（包含类型边）：当前和 HEAD 均无循环；新增依赖未反向指向账号、工作区或历史。
- 已查看真实截图，个人开关和时间轴标记布局正常。最新浏览器证据目录：`/private/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-keyframes-browser-RGId05`。

额外运行的测试基础设施限制单独记录：默认 `npm test -- --run` 会把三个 `platform-tests` Playwright 文件误收集进 Vitest，因缺少 CUERELAY_REGRESSION_FIXTURES 失败；上述正式单测命令排除它们后 711 项通过。`settings-response-races.mjs` 前四场通过，随后在 fixture 未覆盖 `GET /api/organizations/1/member-permissions` 处中断，未把此脚本记为全通过。此次没有扩展范围修补这两处测试编排。


## 视频进度条独立开关（2026-12-04）

用户要求视频进度条标记独立于音频显示/吸附，默认开启。新增 accounts.0009 / show_video_keyframes=true，保留 show_keyframes 的音频显示与吸附语义；旧音频关闭的账号不影响新视频字段的默认 true。个人「显示设置」仅增加一个 checkbox，并将原 checkbox 文案明确为「显示音频关键帧并吸附」。沿用同一保存按钮、账号部分更新与字段版本保护，不添加额外交互。

App 显式传两个属性，EditorWorkbench 以 `(showKeyframes || showVideoKeyframes) && visible` 调用同一个媒体 hook，再分别按开关传索引/空索引。普通与全屏的视频标记同时受视频开关控制，音频吸附只看音频开关；切换偏好不重复解析同一个已就绪 File，两个开关都关闭才取消未完成任务。模块依赖、字幕/历史所有权保持不变。

本轮验证：前端 Vitest（排除 platform-tests）711 项通过；账号与 HTTP identity 57 项通过，含四种字段组合、非法值整体拒绝、账号隔离及 0008→0009 保留音频关闭/视频默认开启的迁移。Chrome 专项通过两开关四组合、视频隐藏时音频仍吸附、音频关闭时视频仍显示、设置刷新、索引复用及普通/全屏视频独立显示。原媒体/草稿/历史与密集索引回归仍通过。类型检查、构建、迁移一致性和 diff 空白检查通过；截图确认两个 checkbox 位于同一「显示设置」表单。浏览器证据：`/private/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-keyframes-browser-6wYRjL`。未提交、未部署、未迁移开发数据库。
