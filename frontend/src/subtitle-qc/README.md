# 字幕质量检查

`check-subtitles.ts` 是无 React、DOM、HTTP、存储依赖的纯检查入口：

```ts
checkSubtitles(document, { phase: 'editing' | 'export', videoDurationMs, rules, terms, thresholds, formatIssues })
```

仅依赖 `contracts` 与 `subtitle-model`，不依赖工作区或媒体。输入为当前已应用的不可变内存文档；输出为 `{id, type, cueIds, severity, message, measurements}` 数组。`message` 为 contracts/messages 的语言无关 descriptor（兼容无 metadata 的旧服务器字符串），包含稳定 key/params；当前语言只由 SubtitleQcPanel 在渲染时解析。问题 ID 由规则类型和字幕 ID 生成，不含易变化的行号或测量值；文档级格式问题允许 cueIds 为空。纯检查无内容修改、保存或后台计算；显式修复另由下述纯规划接口拥有。

## 规则和默认值

| 类型 | 判定 | 严重度 |
| --- | --- | --- |
| invalid-time | 复用 subtitle-model/timing 的整数/10ms/范围/start ≤ end 契约；零时长仅触发时长过短，不计算 CPS | error |
| duration-short / duration-long | 时长 <500ms 或 >7000ms | warning |
| overlap | 时间排序中相邻且同样式，重叠 >100ms 且占较短行 >25% | warning |
| outside-video | 出点超过已知有限正片长 | warning |
| empty-text | 去格式和空白后无可见正文；纯标点不算空 | editing info / export warning |
| high-cps | 精确 CPS >20，消息保留一位小数 | warning |
| text-long | 任一显式行近似加权长度 >16；全角默认1、半角默认0.5，均可配置 | warning |
| repeated-text | 同样式相邻非空可见正文相同，间隔 0–1000ms | warning |
| missing-style | style_id 不在当前样式定义中 | error |
| default-style | 字幕引用的当前样式名称精确为 `Default`（按 style_id 查定义，不按 ID 或来源名称判断） | warning |
| unsupported-ass | 由唯一后端 codec 检查，不在前端复制标签白名单 | error |

`default-style` 在编辑与导出阶段均为 warning，允许继续导出；未被字幕使用的 Default 样式不提示，缺失的样式仅报 missing-style。提示复用现有问题定位和修改后重查流程。

兼容默认值和数值范围集中在 `shared/qc-rules.json`，`contracts/qc-rules` 提供类型和默认值。组织/项目设置通过独立 CAS 保存完整规则；纯入口显式接收 `rules` 和完整有效 `terms`，不读取远端资源。旧 `thresholds` 参数继续支持测试/旧调用，旧内存规则缺失权重时使用默认值。`subtitle-model/text-statistics` 拥有两套独立统计：CPS 按 Unicode 字素计数，忽略 ASS 块、空白、N/n/h 转义和标点；text-long 用 `subtitleLineLengths` 按显式行累计全/半角权重，包含标点和空格、忽略 ASS 块，`\h` 按半角空格计。两者均不截断字素，长度权重不参与 CPS。表格 CPS 继续向下取整显示，QC 比较保留实际精度。可见文本投影用于统计，不等于格式校验。

长度消息列出所有超限行（1基）和测量值、上限及当前权重，每条 cue 仍只有一个稳定问题 ID。measurements 为最长超限行的 `weightedLength/lineNumber/fullWidthCharacters/halfWidthCharacters` 及 `overlongLines` 数量。只检查显式 `\N/\n/CRLF/CR/LF`；不模拟播放器软换行。全角判定为固定 Unicode 17.0 EAW W/F 或 emoji 字素；其余类别（包括 A 类歧义字符、其他文字和私用字符）按半角，独立标记/格式控制不加权，Tab 近似半角空格。权重0.01–100、步长0.01，末尾四舍五入到两位，避免浮点误报。近似长度不代表字体像素或经验证的阅读难度；系统默认上限16，已有组织/项目快照保持原值。完整契约与迁移见 [长度配置](../../../docs/plans/qc-weighted-length.md)。

排序不修改原始 ASS 事件顺序；相邻比较为线性扫描，排序 O(n log n)。重叠是保守提示，不推断叠字意图，不报告不同样式重叠；不同样式也可能存在实际问题，需人工检查。重复比较折叠空白，保留大小写/标点，不检查语义相似。

`formatIssues` 来自 `project-data.inspectAss` / `contracts/subtitle-qc`，与本地同类型、同字幕问题去重。后端每条字幕返回首个致命格式错误；修复后重查可能出现该行后续错误。文档整体错误由原序列化器验证。

测试：`check-subtitles.test.ts`；浏览器：`npm run test:subtitle-qc`。集成所有权、快照、导航和导出规则见 [workspace-ui](../workspace-ui/README.md#字幕-qc)。实际测量见 [验证记录](../../../docs/experiments/subtitle-qc.md)。

## 可配置规则（2026-12-04）

所有原有提示（含 empty-text）有独立开关，已有默认阈值保持；invalid-time、missing-style、unsupported-ass 为始终生效的 error，不能关闭。新增 edge-space、repeated-space、tab、invisible-character、unpaired-punctuation、mixed-punctuation、short-gap、terminology、leftover 均为 warning，默认关闭。时长/间隙/重叠时间按10ms，比例按0.01，CPS/长度上限为正整数，权重按0.01，具体有限范围见共享声明。

`text-rules.ts` 提供只读可见投影与原文 UTF-16 start/end（0基、半开区间）及精确 evidence；命中后的 ASS 标签不计入区间，命中跨标签时区间保留原格式。空格/不可见字符消息同时显示 U+ 码点。仅去掉 ASS `{…}` 块，显式 `\N/\n` 作为换行，`\h` 受保护，不复制 codec 标签白名单。不可见检测不扩大到所有 Cf，保留 ZWJ/ZWNJ、组合音标及变体选择符。

- 首尾/连续空格只含 U+0020/U+00A0/U+3000，按可见行检测；Tab U+0009 单独提示；零宽/不可见仅 U+200B/U+2060/U+FEFF。
- 配对仅在同一 cue 内（含双语换行）按 `rules.punctuationPairs` 使用栈匹配非对称配对，相同开闭符号按偶数；默认 `() [] （） 【】 「」 『』 “” ""`，可在规则右侧用逗号分隔配置，移除后不检查，空列表不检查任何配对。默认不检查单引号/撇号/尖括号，花括号和反斜杠由ASS格式独占。按Unicode码点遍历、证据仍为原文UTF-16位置。正常 `It's Alan’s book`、`「甲\N乙」` 不报；`“你好`、`([)]` 报。混用仅检查紧邻汉字的 `,;:!?`，且同一 cue 已使用对应全角标点；含 http(s):// 或 www. 的 cue 跳过。`你好,世界，再见！` 报，`English, words; 12:30 3.14` 不报，不推断语义。
- short-gap 沿用时间排序的全局相邻，同样式且双方合法时间，严格 `0 < gap < minimumGapMs`；100ms门槛下10/90ms报，0/100ms或重叠不报。不同样式/多轨交错不跨越比较，优先减少误报，不猜有意叠字。
- terms 只消费 glossary 拥有的 `{translation, non_recommended}`，仅显式非推荐写法命中才提示推荐译名。不会从原词推断错误译文；明确且唯一的推荐译名可由用户选择替换。
- 遗留词按大小写敏感字面匹配；纯 ASCII 字母数字下划线词要求两侧非 ASCII 字母数字下划线，其他词为子串。`TODOish` 不命中 `TODO`；`待确认` 可命中句中。保存时去首尾空白、忽略空行、保序去重，至多100项、每项100码点，不支持正则。

新增契约测试：`text-rules.test.ts`、`check-subtitles.test.ts`。完整迁移、HTTP、UI与验证记录见 [QC实施记录](../../../docs/plans/qc-rules.md)。

标点保守例外：包含 http(s):// 或 www. 的整条 cue 跳过配对和混用检查，避免 URL 路径的合法括号误报；ASCII 裸双引号紧跟数字且当前无开放引号时视为英寸，不开启配对（`6.5" screen`正常，`"2026"`仍正常配对）。


## 显式文本修复（2026-12-26）

`plan-fixes.ts` 仅向下依赖 contracts、同模块检查类型及 qcText：

- `qcFixCatalog(document, issues, rules)` 只从本次已启用规则的精确证据生成单处动作，返回可操作动作与不安全/歧义跳过数。
- `planQcFixes(document, catalog, {ids | kinds}, rules)` 返回不可变完整候选、去重的正文变化行及跳过数。预估和接纳消费同一结果；无变化返回原文档引用。调用方必须先确认报告快照有效，再用权威 ASS 导出器验证完整候选。若候选仍有原 codec 不接受的实际控制换行等内容，整次拒绝而不改编码规则。
- 七类清理：普通首尾空格、连续普通空格、Tab、特殊空格、指定不可见字符、多余换行、QC 已明确推荐的混用标点。前三项批量默认选中，后四项默认不选；这不是规则开关，不开启任何关闭的检查。术语独立按精确原写法与唯一推荐译名选择全部当前匹配。

按原可见 UTF-16 单元写入，跨标签时保留每个标签原文；正文之外的 cue 字段、source、styles、script 和事件顺序不变。CRLF/CR/LF 和 ASS N/n 投影为显式换行；多余换行删除边缘换行、内部连续只留第一个（保留其原 N/n 形式），规则默认关闭。硬空格 h 不参与任何空格修复。

混合空格中普通清理只删除/压缩各段 U+0020，U+3000/U+00A0 隔断普通连续空格。明确选择特殊空格时，只删除首尾命中的特殊字符，或将命中的特殊/混合连续序列压为一个普通空格。重叠的首尾/连续删除取并集，同一类别同一范围只计一次。Tab 先转普通空格，再组合本批选择且已启用的普通首尾/连续规则；不在输出上重跑术语、标点、不可见字符等匹配。

不可见清理仅删除 U+200B/U+2060/U+FEFF，保护 ZWJ/ZWNJ、组合音标、变体选择符与 emoji。标点沿用 QC 紧邻汉字、同 cue 已有对应全角字符及 URL 例外；不执行一般性标点转换。术语沿用原大小写/字面/ASCII 边界，歧义或包含花括号、反斜杠、控制字符/换行、硬空格的匹配不自动替换。替换类重叠冲突全部跳过；如果删除使原文字拼成新的 ASS 转义/标签，整行保守跳过。两者均返回跳过数，不提交半份候选。

测试：`plan-fixes.test.ts`（七类、混合空格、Unicode/标签、重叠、术语、150行与预估一致）；浏览器 `npm run test:qc-fixes`。工作区权限、历史、格式校验、重查及导出由 workspace-ui 拥有，纯规划不读取 UI 或 HTTP。

修复目录按需为每行建立原文 start/end → 可见 UTF-16 位置索引，单项检查只投影改动及相邻可见单元（包含中间原始标签）。允许的编辑不会插入花括号或反斜杠；局部检查阻止边界拼成 ASS 转义。最终组合计划仍比较整行投影，阻止多个独立删除共同拼成语法。密集命中规模回归覆盖1024/2048/4096/8192处及同一候选的 ids/kinds 预估一致性。

`qcReportComplete({formatError, issues})` 是报告完整性判断，格式读取错误或 `qc-input-unavailable` 均不授权修复。工作区展示与提交门禁共用它；读取失败的报告仍可展示和重新检查。
