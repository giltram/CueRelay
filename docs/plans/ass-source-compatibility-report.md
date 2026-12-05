# ASS 源文件兼容性报告

2026-12-05。目的：ASS 整份导入被拒绝后，用户可以按源文件行号在外部工具中修正。

## 边界与实施

1. 接受仍由原严格 `parse_ass` 决定，不更改子集、保存模型或导出行为。
2. 拒绝后 `rejected_source_report` 复用 `_inspect`/`text_tokens` 的原校验，在下一记录或 override 边界恢复。未知 section 跳过其正文。报告路径不创建文档；结构错误可能遮住同记录后续问题，提示修正后重查。
3. 422 保留原首错及既有 issues/code/message/reason/params/line，增补事件上下文和 report_truncated。限制 200 项，相同行同原因去重；未编辑规范化输出超限仍保留在报告中。
4. `project-data/AssImportError` 只在新报告响应时携带结构。共用 `subtitle-import-ui` 显示原始位置和运行时语言，链接手册现有 styles 章节。两个入口只保留文件名与报告，失败内容不接纳，换文件清报告；编码/SRT/旧服务器沿用原错误。

方向：HTTP → ass_format → 标准库/pysubs2/message_contracts；格式报告仅在模块内部复用 codec/text。前端消费者 → subtitle-import-ui → contracts/i18n/navigation；不反向导入消费者，不在浏览器解析 ASS，无新运行时依赖、数据库或迁移。

## 验证

- 后端 `manage.py test ass_format http_api.test_ass_compatibility --settings=application.test_settings --noinput`：87 项通过。覆盖源行/BOM/三类换行、多标签/Comment、重排 Format、坏时间/Effect/缺样式/无效参数、非法 section 恢复、200 项与 5000 事件、全局输入/规范化大小预算、无效样式避免级联缺失引用及既有往返语料。
- `npm test -- --run src/project-data/ass-api.test.ts src/project-data/subtitle-api.test.ts`：12 项通过，含旧服务错误、字节解码、新报告/请求 ID 和切换语言。
- Chrome `npm run test:ass-report`：两入口、文件替换/移除、保留未保存文字与无效时间草稿、中文/英文、截断和 390px 布局通过；最终文字/手册链接及顶部截断提示复查通过，截图目录 `/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-ass-report-4Xlmir`（临时证据，回归脚本可重建）。

- `npm run build`：国际化一致性、TypeScript 与生产构建通过；Vite 提示现有应用 bundle 大于 500kB，本任务未引入运行时包。`git diff --check` 通过。

## 限制

报告不是任意 ASS 的完整解析器或自动修复器。每条记录在首个结构/字段致命错误后跳到下一记录；正文在支持的 override 边界继续收集。原有 UTF-8/大小预算仍在文件请求前拒绝，因此无法解码的字节不提供猜测行号。没有报告下载、后端文件存储或放宽导入行为。
