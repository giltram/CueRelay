# 相邻字幕边界联动

已确认：先多选首尾相接的字幕，Windows Ctrl / macOS Command 拖动共享边界；保留普通单端拖动。联动只生成时间草稿，两条同步预览，G / Enter 原子应用，拖动和提交各占一步历史。

实现边界：

- AudioBoundary 只报告按下时的端点及联动意图，修饰键按平台检测；联动可用左键拖动出点，原右键出点拖动保持。
- workspace-ui 在按下时冻结已选且时间完全重合的端点；不根据拖动途中碰到的标记新增目标。其他行时间草稿由 EditState 持有，音频与字幕预览消费投影；排除本次移动的端点吸附自身。
- G / Enter 校验所有待应用区间后一次应用，保留原下一行选择规则。换活动行与普通单行草稿一样丢弃本组草稿；多选集合变化本身不应用时间。
- 可选本机草稿字段保存其他行时间，不改服务器 ASS DTO、revision 或 API。恢复后可以直接提交，不依赖恢复多选。

检查：纯转换/选中范围/精确重合/非法区间/历史和草稿测试，真实浏览器覆盖 Windows 与 macOS 修饰键、双向联动、普通拖动、同步预览、G/Enter、撤销重做及取消；类型、双语资源、构建与依赖检查。

实现完成：其他行草稿使用 contracts/timing-draft 的可选结构；未改服务器字幕 DTO/API。previewDocument 和 commitTiming 共用 applyTimingDrafts 校验/投影，拆分也包含已显示的联动草稿，避免只应用一侧。原时间排序决定下一行，选择对象来自修改后的文档。

实际验证（2026-12-19）：

- 基线：现有时间轴、历史、提交共 67 测试及 typecheck 通过。
- `cd frontend && npm test -- --run`：86 文件、787 测试通过。
- `npm run typecheck`、`npm run build`（含双语资源检查）通过；构建仍提示主包超过 500kB。
- 隔离 Vite `127.0.0.1:5327`，`npm run test:linked-boundaries`：Chromium 151.0.7922.34，两种模拟平台上下文通过；含错误修饰键、双向联动、未选中排除、同步预览、G/Enter、非法相邻区间整组拒绝、普通右键拖动、撤销重做、取消/迟到指针和真实 IndexedDB 恢复。无页面错误或意外 HTTP 请求。
- `BOUNDARY_SNAP_URL=http://127.0.0.1:5327/workspace/local npm run test:boundary-snap`：系统 Chrome 147.0.7727.101，原吸附、Shift、方向键、播放头、缩放平移及历史回归通过。
- `HISTORY_URL=http://127.0.0.1:5327/workspace/local npm run test:workspace-history`：拖动、取消、捕获中撤销、连续方向键、原子提交、删除、IME、样式、导入、项目保存/CAS/拆分、隐藏/实例替换全部通过。
- 从 EditorWorkbench 与草稿 store 可达的 164 个前端模块检查静态相对导入（含类型导入），无循环；新依赖保持向下。`node --check frontend/browser-tests/linked-boundaries.mjs`、`git diff --check` 通过。

浏览器测试使用合成视频、真实格式 codec 和隔离 HTTP fixture，不写业务数据库。平台映射由 navigator.platform 模拟，未在 Windows 原生系统执行人工验收；未运行后端全量回归。未发现本任务需要追加的无关架构改造。

## 多选音频高亮补修

用户反馈多选时只有一条区间高亮。原因是音频绘制只接收 active selection，没有消费工作区 selectedIds。现通过显式只读参数传递稳定的选择集合，cue-intervals 投影各条选中区间，draw-audio 共用原 active 色表及联合裁剪路径；当前行使用时间草稿，其他行使用有效预览。保留空隙与当前行的入出点控件，不新增状态或颜色。

实际验证：音频区间/联动定向 7 文件、58 测试与 typecheck 通过。扩展后的真实 Chromium 联动专项在两种模拟平台下均通过四行多选、空隙保留、重叠、改单选像素检查及原联动/提交/历史/恢复检查；页面错误及意外 HTTP 请求均为零。`AUDIO_REUSE_URL=http://127.0.0.1:5327 npm run test:audio-reuse` 通过：暂停零 RAF/DOM 变化、隐藏零持续 RAF、tile/canvas/mode 复用及恢复定位保持。`npm run build`（含双语资源与类型）通过，保留原主包尺寸提示；脚本语法与 git diff --check 通过。此次仅在既有模块间增加显式只读参数，导入依赖方向未变化。

## 选区对比度调整

按用户要求增强高亮：仅将原 active RGB 色表各通道向白色提升剩余距离的 12%，底色由 64/32/96 改为 87/59/115；保留原能量曲线、白色端点与未选区色表，波形共用该底色。原像素断言同步更新。

验证：色表原有 8 项测试、typecheck、两种模拟平台的完整多选/联动浏览器专项通过，实际查看截图 `cuerelay-linked-boundaries-3cnmNt/selected-MacIntel.png`。额外 vertical-zoom 专项的频谱亮度/波形幅度检查在区分信号与关键帧 Canvas 后通过，随后因已有 ruler-checks.mjs 的 canvas 定位器匹配两个节点而失败；未将完整专项计为通过，未扩展修复标尺测试。无新增模块依赖。git diff --check 与修改脚本的语法检查通过。
