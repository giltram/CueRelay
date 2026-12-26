# Project and ASS transport

设置文件（2026-12-05）：`settings-transfer-api`提供三个scope的export/preview/apply与2MiB严格UTF-8/JSON文件解码。服务端拥有结构校验、权限、预览签名和合并；前端保留原文件对象对应的数据，不构造另一份设置快照或自动重试未知写结果。类型位于contracts/settings-transfer和contracts/personal-settings，交互位于settings-transfer-ui。

`subtitle-api.readTranslationFile` reads `.txt` translation files locally with strict UTF-8 decoding (optional BOM, 1MiB). It does not parse rows, send file bytes, or own editor state. The workspace's TXT filling mode validates the candidate with `ass-api.exportAss` before one undoable edit; project persistence remains explicit. Decode/encoding/type/budget tests are in `subtitle-api.test.ts`.

`projects-api` exposes authenticated project requests through an injected JsonRequest. `project-style-save` and `project-document-save` own the existing one-shot safe retry policies; document/source/style equality stays in explicit lower-level contracts/helpers. They do not own editor state or translate messages.

`ass-api` is the stateless conversion boundary for import/export/inspection/split/clipboard. `styles-api` also exposes template requests and local pure style transformations. Non-success responses preserve all specific issues, source lines and reason/params as contracts/messages descriptors inside MessageError; request IDs remain attached. Older servers retain exact legacy message details. Display code formats errors in its current language; changing language never repeats a request or retries a save.

Dependencies: project-data → contracts/subtitle-model/diagnostics/browser APIs. No React, i18n instance, workspace internals or navigation lifecycle ownership. Focused tests are colocated; real integration and language acceptance commands are in docs/testing.md and docs/internationalization.md.

`subtitle-api` dispatches `.ass` files to the existing `importAss` and strictly decodes `.srt` UTF-8 (optional BOM, 1MiB) before `/api/srt/import`. The response is the same v2 document with canonical ASS source, so ProjectForm sends it through the unchanged project creation contract. `exportSrt` sends only the supplied applied document to `/api/srt/export`; it does not submit timing drafts or persist anything. Parsing, precision, markup and escaping belong exclusively to backend `srt_format`, which depends on the ASS public boundary. Transport/error/encoding tests: `subtitle-api.test.ts`; full subset: `backend/srt_format/README.md`.

ASS import 422 responses with `report_truncated` become `AssImportError`, retaining a typed `contracts/ass-compatibility` report, render-time message descriptors and request ID. Older servers, encoding/size errors and other endpoints keep the existing MessageError fallback. The data layer does not interpret ASS source positions or invent repairs; the server owns validation and event metadata. Tests: `ass-api.test.ts`.

`projects-api.replaceReference(id, version, source)` 仅 PUT 独立参考资源；创建可选 reference_source，项目detail含reference。`readSrtFile` 复用正式SRT的严格UTF-8/BOM/1MiB读取，只解码，不转换ASS、不发请求；项目服务唯一验证参考SRT与持久化。reference_subtitles的明文DTO在contracts/projects，不参与字幕保存/导出或安全样式重试。

`reference-snapshot.newestReference(current, incoming)` 为同一资源/生命周期的独立参考快照提供纯版本接纳：仅更高 version 替换，相同版本保留对象，undefined 不清除，带新 version 的 cues=null 明确清除。由 app-workspace 观察/显式重载与 project-ui 参考设置共用；身份、权限、正文 revision 和请求反馈排序仍归调用方。测试：`reference-snapshot.test.ts`。

剪贴板覆盖响应的运行时契约：pasteAssLines 校验 overwritten_ids 为非空、唯一且存在于输入和结果文档的 ID 数组，包含等值覆盖。缺失/非法即抛结构化错误，不向工作区发布结果；普通插入兼容旧响应，目标归一为空。传输回归见 ass-api.test.ts。

所有工作区拆分通过 ass-api.splitAss 的无状态 `/api/ass/split`；smart 显式携带 split_at 及 raw ASS UTF-16 光标。projectApi 不再暴露 split 写入，拆分不影响保存基准/revision。旧后端项目 /split 仅为旧客户端保留，当前前端无调用链。

创建请求可选严格布尔 `use_reference_timing`（缺省 false）；true 仅允许 source=null 且 reference_source 非 null，由服务端在创建事务中初始化空轴。已有项目不增生成 API：工作台只用原无状态 exportAss 验证完整候选，再进入普通手动保存/CAS。
