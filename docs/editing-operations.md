# 播放头裁剪与字幕拆分

2026-12-26：所有拆分统一为工作区本地编辑，项目由「保存项目」手动持久化。

## 用户操作

个人设置「快捷键」内的「鼠标点击设置字幕边界」默认开启，随「保存快捷键」保存。关闭后频谱背景左击只定位播放头，标尺始终可定位；右击背景不改出点。边界拖动、缩放和平移不变。

- **智能拆分字幕**默认 Ctrl+Enter（macOS Cmd+Enter），可改绑或清除。旧用户显式绑定优先于新增默认，不占用旧绑定。普通 Enter 仍换行。
- 正文严格为空时只需当前行内部的播放头，拆成两条空轴。有正文时必须同时有有效折叠文本光标和当前行内部播放头：按光标分文字、按播放头分时间，任一无效明确提示，绝不按文字比例回退。
- 可以先定位播放头再放正文光标，也可以先放光标再点标尺、拖红线或试听。只记住同一活动行、同一正文版本和历史代次的折叠光标；换行、改文、选区、导入/恢复、撤销/重做后不使用旧光标。按键时优先读取 textarea 的实时选区。
- 使用用户看到的播放头：视频播放/暂停取 video.currentTime；独立单次/循环试听取控制器实时位置。同步捕获后才停播，按既有 10ms 网格对齐，必须严格处于当前有效时间输入内部；包含相邻边界联动草稿，非法输入原样保留。
- 例：10.000–15.000 的 `你知道吗，|我昨天在学校碰到了一个老朋友` 在 11.200 拆为 10.000–11.200 `你知道吗，` 与 11.200–15.000 `我昨天在学校碰到了一个老朋友`。
- 智能拆分支持普通文本及显式换行（textarea LF 规范化为 ASS `\N`，原文 `\N`/`\n` 均支持）。紧邻光标时只去掉一个承担分隔作用的换行，优先左侧；其余换行、空格、标点和文字保留。两侧必须有非空白正文；拒绝选区、字素内部、ASS 格式块或其他转义。沿用 5000 行/文件大小限制，不产生零时长；短于 QC 阈值允许拆分，由 QC 提醒。
- 智能拆分后单选第二条；非空正文恢复文本焦点、光标归零，空轴保留音频操作焦点。播放头停在切点，保持音频视野，便于连续拆分。多选时只拆活动行。

旧动作的语义、键位和选择习惯保留：

- 设置入点/出点为播放头：默认未绑定，读取实时视频时间，按已应用另一端校验，仅更新当前端点，不换行。
- 播放头拆分：默认未绑定，只接受严格空文本，使用视频时间，成功选第一条。
- 文本光标拆分：默认未绑定，要求正文输入聚焦且光标两侧有非空白文字，只支持无标签/转义的普通文本；时间按 Unicode 码点数比例舍入到 10ms，成功选第一条并把文本光标放到末尾。
- 帧前/帧后分割：沿用真实帧时间、批量目标、保留两份正文及选副本规则，见[字幕行操作](subtitle-line-operations.md)。

所有命令沿用会话、权限、媒体校验、可见性、忙碌、弹窗与填轴门禁。只有本工作区正文输入特许文本/智能拆分，其他输入框保留原生行为。IME、keyCode 229、长按和已处理事件不触发。

## 保存、历史和协作边界

文本、播放头、智能与帧分割都只修改本地工作区。项目与本地复用 `POST /api/ass/split → ass_format.splitting → codec` 的纯转换；它不能访问项目、会话或数据库。前端已移除 onSplit、app-workspace.split 和 projectApi.split 保存链。拆分不写项目、不推进 revision、不接纳保存基准，也不会连带保存其他编辑。转换失败、响应丢失、权限/可见性/快照失效均保留原稿、时间草稿、选区、历史及保存状态，无自动重试。

一次成功拆分只记录一步完整 EditState 历史，包括文档、活动行、多选/锚点和原始时间草稿；重做复用相同结果 UUID。草稿恢复、未保存提示、预览、QC 失效及离页保护消费同一文档。项目仍须点击「保存项目」，经既有权限、归档、revision CAS、固定 source/styles/script 校验后保存一次完整快照。冲突保护本机稿；样式兼容重试仍仅用于已确认的纯样式变化。普通本地工作区通过文件导出保留结果。

两条结果有新的稳定 `new-<UUIDv4>` ID。保留 style_id、可选 ass_fields、原始 source_id 锚点及 Layer/Name/Margins/受支持 Effect、原事件位置、模板和 Comment。Dialogue 导出顺序由 document.cues 决定；表格仍按时间排序。

**旧 API 兼容边界：**后端 `POST /api/organizations/:org/projects/:project/split` 仍为旧客户端保留 text/playhead 的立即保存语义，调用 projects.split_cue → save_document，继续锁 User → Organization → Project 并鉴权/CAS。它不接受 smart 的 split_at 字段，当前前端从不调用。仅旧客户端调用这个接口时仍可能在响应丢失前已提交；需显式重读确认。没有 AI 断句、离线解析器、多人实时同步、版本历史或行备注。

## 验证与升级

后端安装 backend/requirements.txt（新增固定版本 regex，以 Unicode `\X` 检查完整字素边界）；无需数据库迁移，同步升级前后端。

- 单元/构建：`cd frontend && npm test -- --run && npm run build`。
- 纯格式：`PYTHONPATH=backend .venv/bin/python -m unittest ass_format.test_splitting`。
- HTTP/偏好：`.venv/bin/python backend/manage.py test http_api.test_smart_split accounts.test_shortcuts --settings=application.test_settings`。
- 真实 Chromium：隔离 Vite 上运行 `EDITING_URL=http://127.0.0.1:5189/workspace/local npm --prefix frontend run test:editing-operations`，包含 smart-split-checks、project-split-checks，使用 FFmpeg 合成媒体和真实 Python codec。
- 真实项目落库：`scripts/run_isolated_regression.py --suite targeted --entry test_smart_split_manual_save --pg-bin /absolute/postgres/bin`；统一入口负责一次性 PostgreSQL、HTTP、独立 Vite 缓存和清理，见[测试手册](testing.md)。

实际结果与未验证范围见[实施记录](plans/smart-subtitle-split.md)。
