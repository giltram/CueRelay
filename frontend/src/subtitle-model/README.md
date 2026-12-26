# 字幕纯模型工具

共享的无 React / DOM / HTTP / 存储函数；只向下依赖 contracts，不导入消费者。

- `cue-order.ts`：稳定时间排序，不修改文档 cues 的 ASS 导出顺序。
- `cue-merge.ts`：`mergeCueLines(document, ids)` 按 ASS 事件顺序合并至少两个有效 ID，保留首条的入点、身份、样式和 ASS 元数据，出点取最大值，正文以空格拼接。验证输入时间并返回不可变候选文档和幸存行；调用者通过原 ASS 序列化器预检完整文档后才写入历史。回归见 `cue-merge.test.ts`。
- `style-snapshot.ts`：withStyleSnapshot 只替换权威 source/styles/script，保留 cues 引用；由 project-data 保存合并和 workspace-ui 历史适配共用。是否允许合并由保存策略校验，纯函数不访问服务器或历史。
- `snapshot-equality.ts`：JSON 快照内容比较忽略对象键序，保留数组顺序、字段存在性与标量类型；避免 PostgreSQL JSONB 对象键序变化导致保存策略误报冲突。
- `timing.ts`：已应用字幕的非负整数、10ms 网格、10 小时以内和 start ≤ end 契约。零时长行允许编辑和持久化，不自动拉长；视频帧与拆分的正时长要求由各操作负责。原 `media/playback` 重新导出同名接口，保持已有调用方兼容；QC 直接引用纯模型。
- `batch-samples.ts`：仅消费转换已知的实际修改数和共享的不可变 cue 引用，最多投影八行，按原 ASS 事件顺序覆盖首中尾；不做字段 diff、不持有 recorder、历史或完整副本。批量公开投影归 contracts/batch-edit。
- `time-shift.ts`：`shiftCueTimes(document, targets, offsetMs)` 接受明确的全文标记或字幕 ID 集合，以及带方向的毫秒偏移。复用 `validateInterval` 检查所有目标行的结果，失败只返回原因。成功保留文档事件顺序、时长和字幕元数据，未修改行复用原引用。成功另返回明确时间平移描述（范围、偏移、实际行数及有界行数样本），由调用方接纳后用于诊断；零偏移或无目标时返回原文档且没有描述。零时长和上下界测试见 `time-shift.test.ts`。
- `ass-text.ts`：查找用词法投影，仅识别完整 override 块，不验证数值范围、整行相互作用或完整 ASS。不能作为导入/保存/导出合法性依据；后端 ass_format 仍独占正式规则。
- `text-statistics.ts`：可见文本投影、独立 CPS 字素统计及 `subtitleLineLengths(text, weights)` 近似按行加权长度。后者包含标点/空格，忽略 ASS 块，按显式换行分行，返回行号、全/半角字素数及加权长度；不会改变前者。只依赖 contracts 和本模块 `east-asian-width.ts` 固定 Unicode 17.0 W/F 表，生成器为 `frontend/scripts/generate-east-asian-width.mjs`，许可归 `licenses/texts/unicode.txt`。emoji（默认表情、VS16、旗帜、键帽）按单个全角字素；其他 EAW 类（含 A）、其他文字/私用/未知字符用半角，独立标记/控制不加权，Tab 近似半角。完整分类、边界及测试见 `text-statistics.test.ts` 和 [长度契约](../../../docs/plans/qc-weighted-length.md)。投影不判断 ASS 合法性，格式支持范围仍由后端 ass_format 独占。

直接消费者包括 workspace-ui、project-ui、project-data、media/playback 和 subtitle-qc。测试位于 workspace-ui/cue-cps.test.ts、media/playback.test.ts 与 subtitle-qc/check-subtitles.test.ts。


`txt-filling.ts` 拥有个人填轴的纯转换：从当前 cue 开始按表格时间顺序找后续空行、保留来源的手动目标切换、一次候选填入、受保护片段编辑、关联状态与未填正文判断。数据结构归 `contracts/txt-filling`，本模块不依赖 React、DOM、历史、存储、媒体或服务端。UTF-16 偏移由调用方通过原生 Selection 提供，禁止截开 surrogate pair；连续选区可跨 CR/LF；通过 contracts/txt-filling 的 `txtSourceToCueText` 将 CRLF/CR/LF 转为 ASS `\N`，来源片段保留原文，分配快照记录转换后的字幕正文。项目模式按 `txt-speakers.ts` 映射来源行角色，本地工作区保留原始正文行为。目标校验和准备结果供工作台逐次验证/接纳，不表示服务器租约或保存成功。回归见 `txt-filling.test.ts`。


G 安全覆盖：`txtTargetDecision` 是 UI 与命令共用的 fill/replace/blocked 判定；稳定 cue ID、当前工作稿 ID、完整 cue 结果与样式定义快照均须匹配且证明未失效。`prepareTxtFill` 仅释放当前 cue 自己的来源，再切分/建立唯一新分配；拒绝占用别人的片段。相同来源分配返回 changed=false，仅由调用方导航。`invalidateTxtAssignments` 在普通编辑/新基线边界永久标记该状态下的不匹配证明；undo/redo 恢复完整状态而不是重新推断归属。旧记录无 proof 可保留关联，不能取得覆盖权。模型无服务器版本或外部编辑日志，未观察的中间版本无法检测。

证明保留既有 JSON 字符串格式，校验时解析并复用 `sameSnapshotValue` 比较 cue/样式，忽略 JSONB 对象键序，保留数组顺序、字段与标量差异。无法解析的证明保守拒绝，已持久化的 `invalidated` 不会被重新推断为可信；缺失样式仍兼容旧空字符串快照。回归包含新默认行/插入行的键重排、恢复后替换/撤回及畸形证明。

`txtReleaseDecision` 只为当前工作稿关联返回动作，直接复用 `txtTargetDecision` 的 replace 资格决定能否清空正文。`prepareTxtRelease` 核对调用方看到的动作、稿件、cue 与片段 ID，一次返回候选文档、工作稿和合并后准确的 UTF-16 来源范围。仍存在的行按最新时间重建目标。已删除的行可用关联快照定位，释放后目标为空。解除关联复用传入的文档引用，清除最近一次分配时不推测其它片段的先后顺序。

`txt-speakers.ts` 只依赖 contracts，接受完整来源文本、UTF-16 选区、别名组与当前文档，按来源行判断角色；同一行拆句沿用角色，无前缀行用 Default。大小写/空白/中英文冒号兼容；样式名称精确匹配，未知/缺失/跨角色/不完整前缀拒绝。前缀删除范围只改变字幕投影，不改变来源偏移；contracts/txt-filling 同时供恢复校验使用。已填相同范围为导航，不重套配置。剩余正文与阅读锚点忽略角色前缀。测试：txt-speakers.test.ts。

`timeline-post-processing.ts` 的 `postProcessTimes(document, targets, options, context)` 是无媒体/UI依赖的已应用快照转换。按完整时间列表稳定排序再按 style_id 分组，不改变 ASS 事件顺序；未选中行和零时长行是固定边界，复杂重叠连通分量冻结。固定顺序为轻微交错重叠修正→按请求比例分配有限间隙的延伸→只延长前句出点的严格短间隙消除→四方向关键帧吸附。共享边界由前句出点拥有，取两端方向范围交集并原子移动。上下界、最短时长、完整同样式扫描共同保护候选。关键帧由调用方传入排序的本地毫秒索引，二分最近帧、等距较早、10ms量化后再次检查范围；不依赖视口。

返回同一文档或不可变候选、去重修改行、完整时间列表原行号/前后值/规则原因与每规则影响行/间隙或共同边界/端点/安全跳过计数。跳过按范围内受保护行和涉及范围的受阻调整尝试统计，并非去重行数；相邻对两行均不在范围时不计数（空选区为0，20行短间隙只选首行计1项边界阻断）。仅启用规则的参数参与数值校验；非法输入/整体非法结果抛错，不返回可应用候选。O(n log n + n log k)，不做逐对重叠扫描。测试见 `timeline-post-processing.test.ts`。

`reference-timing.ts` 的 previewReferenceTiming(document, references) / appendReferenceTiming(document, preview, createId) 是纯快照转换，仅依赖 contracts 与 timing。预览以完整已应用文档为固定基准，合并原行区间后按时间扫描候选，O(n log n + r log r)，正时长重叠整条跳过；候选不互相遮挡，端点紧贴允许。保留有效空正文参考，10ms最近舍入、5ms向上，原始与量化后零时长计无效。返回总数/覆盖/无效/区间/5000行限额；追加保留原对象、ASS元数据和事件相对顺序，使用首样式、空正文和注入的独立ID。零候选返回原对象，超限抛错；调用方仍须完整格式/大小验证且重新核对快照后接纳。测试与后端共用 backend/srt_format/fixtures/reference-timing.json。不复用 VAD 的同批去重规则，不反向依赖 workspace-ui/参考面板。
