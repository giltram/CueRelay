# 增量审查 F1 修复（2026-12-04）

目标：验证并修复 [增量审查](../reviews/code-review-incremental-2026-12-04.md) 的 WebM 整簇载荷无预算问题。其他复核项没有新的可行动缺陷，不扩展业务范围。

已核对 mediabunny 1.62.0：Matroska readCluster 会整簇请求；BlobSource 缓存不限制单次分配；CustomSource 的 read 回调之前 ReadOrchestrator 已分配连续 Uint8Array，因此仅限制该公开回调仍太晚。

方案：media 内独立的有预算 Blob Source，直接在 Source 读取入口检查请求，再分配 Blob 切片缓冲。不经过 ReadOrchestrator，不修改依赖或解复用算法。每次请求最多 1MiB，每个任务累计实际读取最多 64MiB（含预取和重复读取）；仅保留一段最多 1MiB 的缓存，小请求向前预取 64KiB。超限整次拒绝，由既有 finally dispose / Worker null 回包停用索引。正常播放与字幕契约保持。

兼容边界：Source 基类公开，但实现所需 `_getFileSize/_read/_dispose` 在上游标为 internal，类型声明未列出。适配仅集中在一个文件；升级 mediabunny 必须执行真实 MP4/WebM 和读取预算回归。选择此适配是因为当前公开 CustomSource 回调无法在分配前拦截；不使用私有 demuxer 状态或运行时补丁。

验证计划：先用真实 7MB 单簇 WebM 复现；检查超限前没有媒体大小连续分配；检查多次小读取累计预算、缓存命中、释放；保留 ffprobe PTS 比对，并运行关键帧浏览器专项、类型/构建与依赖环检查。预算限制的是输入字节和单次读取缓冲，不宣称整个 Worker RSS 或所有解复用对象的硬上限；大簇、载荷累计或大型元数据超限的合法媒体允许无辅助索引播放。

## 验证与结果

- 先只添加真实大簇回归，旧实现实际失败：期望预算拒绝，却返回 `Float64Array [0]`；同一运行中原有两个测试通过。FFmpeg 按报告参数合成无音轨约 7MB WebM，未使用私人媒体。
- 修复后 `keyframe-blob-source.test.ts`、`video-keyframes.test.ts`、`video-keyframes-budget.test.ts` 与 `diagnostics/boundaries.test.ts` 共 8 项通过。包含每次实际 Blob 切片不超过 1MiB、全局 Uint8Array 分配观测、累计 64MiB 后下一次读取在切片前拒绝、缓存命中和 dispose 后待完成结果拒绝。随后增加 ArrayBuffer 构造观测并再次运行真实媒体专项通过。
- `npm test -- --run --exclude 'platform-tests/**'`：78 文件、715 项通过；包含前端相对依赖无环与 diagnostics 叶子边界。pretest i18n 校验 1054 条通过。
- `npm run typecheck` 通过；Vite 生产构建通过（2.83 秒，保留既有大 chunk 提示）。构建使用临时配置及输出目录，保留许可/手册/React 插件，关闭 env 文件读取与后端代理。
- `KEYFRAMES_URL=http://127.0.0.1:5299 npm run test:video-keyframes`：真实 Chrome 147.0.7727.101 完整专项通过，含新增大簇 WebM 在实际 Worker 中拒绝后视频播放时间推进、字幕仍可输入、无关键帧标记、Worker 终止；原有 PTS/显示/吸附/Shift/历史/四开关组合/全屏/迟到回复/百万标记回归通过。浏览器证据目录：`/private/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-keyframes-browser-aLBGyr`。
- `git diff --check` 通过。临时 Vite 服务完成后已关闭；没有业务数据库、迁移、提交或部署。

首次本地 Vite 监听与 Chrome 启动被执行沙箱限制，分别经权限审核后重跑成功；不是产品测试失败。临时配置初版直接引入 Vite 实现产生可选模块解析提示，改为仅组合既有配置后启动/构建成功。没有将报告中的旧资源竞态脚本中断算作本轮通过，也未重跑无改动的后端或完整真库浏览器回归。

## 取舍与后续约束

1MiB 限制阻止原报告约 7MB 的整簇请求，也会停用合法大簇或大型元数据媒体的辅助索引；64MiB 是每任务读取预算，包含编码载荷、元数据、预取与重复读取，不能视为零载荷保证或 Worker RSS 上限。完整文件可以远大于预算，只要所需索引读取不触及预算即可；没有按文件总大小拒绝。超过预算时索引整体失败，继续沿用播放与字幕功能。

新增适配只归 media 所有，依赖方向未变，没有循环依赖。未来升级解复用器时优先检查是否已有公开的分配前读取限制或真正跳过 Block 载荷的入口；在此之前不得删除真实大簇分配回归。没有发现本次范围内需要继续扩展的独立架构修复。
