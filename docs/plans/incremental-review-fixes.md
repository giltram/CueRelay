# 增量审查 F1–F6 修复

范围：独立核实 `docs/reviews/code-review-incremental-48b0237-d821afa.md` 六项发现，保留原报告及证据。只修复确认缺陷，不处理旧 vertical-zoom 标尺选择器。无提交、依赖升级、真实环境或数据库访问。

计划：先增加回归并记录失败；分别修复工作区覆盖草稿、实验偏好、循环出点和离线评测；运行单元/类型/构建、隔离 HTTP 浏览器专项及模块依赖检查。执行结果补在本文。

## 核实与实现

| 项目 | 修复前独立核实 | 最终修复与回归 |
| --- | --- | --- |
| F1 | 浏览器原实现粘贴后活动入点从3.50回到3.00；另用临时 Vite 只读加载 HEAD 的 EditorWorkbench/use-line-commands，G 后得到1.00–3.50，确实撤销刚粘贴的1.50入点（f1-before.log）。 | 纯 codec 增加 `overwritten_ids`，显式报告实际覆盖行，包含值相同的覆盖；原 selected_ids 不变，插入返回空列表。前端按实际目标和字段同步活动/联动草稿，保留未覆盖端点并移除已与文档一致的草稿。纯回归覆盖等值覆盖、正文覆盖和未覆盖活动行；Windows/macOS模拟浏览器覆盖少于选中行数的粘贴、G、撤销重做及恢复。 |
| F2 | 原代码刷新GET=false后复选框仍true，新增浏览器断言失败（f2-before.log）。 | undefined表示未编辑，跟随已接纳设置；显式boolean草稿跨刷新保留，仅编辑时PATCH并成功回传实验字段。浏览器覆盖远端关闭后仅保存音频、显式本地编辑/保存失败、迟到GET，以及未编辑字段的迟到PATCH响应不能覆盖较新GET。 |
| F3 | 假音频时钟10.551秒、旧范围1000–1500ms，updateEnd(1800)后读到的下一轮仍止于1.5秒；空区间测试也失败（f3-before.log）。 | 先判断当前轮已过截止，再为循环写入最新出点后重启；空区间结束。单次试听仍按原截止结束。新增2项确定性测试；保留原单次试听不复活测试，真实PCM及工作区浏览器专项通过。 |
| F4 | 将原选择逻辑抽为纯函数后，回归证明错误选择窗口外参考样本（benchmark-before.log）。 | 以clip后的有效参考选首个tune；全部无效时报样本ID和窗口。真实CLI用outside [2000,3000)与inside [0,3000)两个样本选中inside，41组搜索成功；只有outside时退出1，明确报错而非排序TypeError。 |
| F5 | 原解析器.SRT回归得到0行，.srt为1行（benchmark-before.log）。 | 格式分派统一小写，混合大小写SRT/ASS回归通过；真实CLI读取quiet.SRT得到1行。 |
| F6 | 原汇总逻辑抽为纯函数后，序列化precision为null，新增断言失败（benchmark-before.log）。 | aggregate统一已评分样本汇总，零预测precision=0，无评分参考返回null；测试含混合评分/未评分样本、时长加权及JSON序列化。真实静音模型零预测，baseline/selected汇总precision均0。 |

新接口元数据来自纯格式转换，不涉及项目保存、数据库模型、revision或新的持久字段。消费链仍为 `workspace-ui → project-data HTTP → http_api → ass_format`；时间草稿转换留在已有linked-boundaries内。新工具依赖仅 `search → evaluate`，不增加上行依赖。

## 实际验证

- `frontend`: `tsc --noEmit`、`tsc --noEmit -p benchmark/vad/tsconfig.json` 均退出0；全量 `vitest run --cache=false` 88文件/807测试通过。
- `npm run i18n:check`：中英1180资源项通过。使用现有Vite配置、`envFile:false`、临时cacheDir/outDir调用build：387模块，退出0；仍有既有大包和插件耗时提示。未使用真实.env，未覆盖默认dist。
- `node --test frontend/benchmark/vad/benchmark.test.mjs`：13项通过。
- `PYTHONPATH=backend .venv/bin/python -m unittest ass_format.test_clipboard`：11项通过。`python -m django test http_api.test_clipboard --settings=application.test_settings`：3项SimpleTestCase通过，禁止数据库访问，未创建或连接业务数据库。
- linked-boundaries、auto-timing-preference、audio-audition浏览器专项退出0。前两项使用Playwright配套Chromium，音频专项也显式使用bundled；浏览器版本151.0.7922.34。HTTP为内存夹具，ASS为真实纯codec，媒体全部FFmpeg合成。临时Vite仅回环、envFile:false、cacheDir临时隔离；音频专项从frontend工作目录运行。
- 真模型CLI在临时副本执行，输入为3秒合成静音MP4和200–1900ms大写扩展名SRT。输出/概率缓存全部在临时目录，未读取原benchmark素材。无效窗口复跑命中该隔离缓存，按预期退出1。
- 变更的7个mjs文件均 `node --check` 通过；`git diff --check`通过。
- 前端相对导入扫描325文件/1119边；Python AST扫描162文件/433边；均无环，生产代码未导入benchmark。扫描覆盖静态、类型及字面量动态导入/Worker URL，不覆盖计算型路径和外部包内部依赖。结果见imports.json、python-imports.json。

## 失败历史与限制

- 首次沙箱内浏览器启动无法监听回环地址（EPERM），后通过工具审批运行隔离服务，无审批拒绝。
- F1首次增加真实codec夹具时，旧浏览器样本的line-* ID不合法；只将测试ID改为new-line-*后复现和验证。临时HEAD基线脚本首次在/tmp找不到playwright，改用绝对模块路径后得到f1-before.log中的确切G失败。
- F3首次修复被原单次试听回归检出结束位置从500变1500；已修正，最终全量807项通过。
- 真实benchmark临时副本首次缺父tsconfig，补入仓库既有文件后同一次CLI完成真实推理与搜索。
- 首次音频浏览器专项在实时缩短出点的状态等待超时，未记为通过。只读原控制器基线运行越过该处，但因从仓库根目录运行而在后续旧夹具相对路径失败。最终按原专项工作目录frontend完整重跑通过；未修改音频专项断言或产品行为来绕过这些失败。
- vertical-zoom旧标尺双canvas选择器问题保留上轮记录，本轮不修复、不重跑，也不声称通过。
- 未重跑全量后端、全套真库浏览器、原三片benchmark、原生Windows、所有浏览器、长片内存和人工听感。F2专项Worker替身只证明生命周期；真模型由隔离benchmark验证。
- 原审查报告和results.json保持原样；未安装/升级依赖，未提交、推送、部署或创建PR。所有本次启动的浏览器/临时Vite服务已退出；最终进程筛查无匹配的任务node服务，无现有服务被停止。没有需要在本任务追加的架构重构。

原始回归日志与合成benchmark精简结果在同名目录。类型/构建/清理退出状态汇总于results.json。

后续复审 R1–R3 已独立复现并修复，详见 [后续修复记录](recheck-followup-fixes.md)。原记录、报告和证据保留，不重写前次结论。
