# 工作区审查 01–05

范围见[审查报告](../reviews/workspace-ui-ux-2026-12-25.md)。保留当前时间调整改动，06–08 不在本次范围。

1. 用实际行选区显示批量范围，区分进入填轴失败和模式内防覆盖提示。
2. 复用时间草稿判断、提交与 QC 导出，提交成功后由字幕表定位下一行。
3. 分离列滚动与表头操作，验证筛选、QC 与术语切换。
4. 运行类型、双语、单元及隔离浏览器测试，记录结果。保持保存格式、历史和后端协议不变。

## 验收记录

| 编号 | 已验证的交互 | 浏览器脚本（位于 `frontend/browser-tests/`） |
| --- | --- | --- |
| 01 | 单选、右键选区外、批量删除及撤销。跨屏选择 1999 行时菜单显示 1999，筛选后全选 240 行时样式标签显示 240 | `subtitle-line-menu.mjs`、`cue-window.mjs`、`cue-filters.mjs` |
| 02 | 只改时间、混合修改、保存后仍有草稿、非法输入和键盘应用。无 QC 问题时继续导出保留原出点 3.00 秒，应用后直接下载为 2.50 秒 | `workspace-navigation.mjs`、`subtitle-qc.mjs`、`subtitle-focus.mjs`、`linked-boundaries.mjs` |
| 03 | 连续推进至虚拟表第 27 行、普通表末尾追加第 41 行。核对焦点、播放位置、多行文本和撤销重做 | `cue-window.mjs`、`subtitle-qc.mjs`、`cue-table.mjs`、`workspace-history.mjs` |
| 04 | 1152 和 1280 像素宽度下带筛选切换面板、Esc 关闭 QC、保留筛选。390 像素下列标题与正文同步横滚 | `cue-filters.mjs`、`cue-table.mjs`、`compact-layout.mjs` |
| 05 | 选中非空行后拒绝进入，切至空行或清空正文后撤下提示。已有 TXT 工作稿恢复和模式内防覆盖仍生效 | `txt-filling.mjs` |

在 `frontend/` 执行 `npm run typecheck` 和 `npm test -- --run`，双语资源检查及 89 个文件的 834 项单元测试通过。从 EditorWorkbench 遍历静态相对导入的 170 个 TS/TSX 文件，未发现循环。浏览器使用隔离数据，未运行全量后端集成回归。

布局测试改为检查当前可用高度和草稿按钮出现前后的实际尺寸，旧版 64 像素差值的背景见[参考字幕布局记录](reference-below-video.md#existing-validation-limitations)。1440×900 下字幕表保持 404 像素，音频区高度未变。焦点测试按现有标签位置和快捷键行为验证，未保存的本地编辑通过取消离开来验证保留。
