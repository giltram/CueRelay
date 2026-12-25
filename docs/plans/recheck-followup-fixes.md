# F1–F6 复审后续修复 R1–R3

基线 HEAD：`d821afafb43d45bb2f4fb7fd94daa597f24fc8b2`。直接接续已有未提交 F1–F6 修改；原审查报告、results.json 和原实施证据保留。没有提交、推送、部署或 PR。

## 决策与实现

- R1：独立新增浏览器用例在旧 200 响应后等不到错误，单测证明缺失/非法目标被直接接纳。`project-data/ass-api` 在返回覆盖结果前校验非空、无重复、存在于原文档和结果文档的 ID 列表，不根据值变化或整组选区推断。缺失/非法时抛双语结构化错误，原文档、活动输入、联动草稿和弹窗保留，可以重试。插入无需覆盖元数据，旧响应归一为空数组。覆盖等值、局部目标、正文和非法目标的传输测试，加上两模拟平台无草稿/联动草稿拒绝及重试、G/撤销重做/恢复专项。
- R2：双页内存 HTTP 独立复现 A 开启并扣住已提交成功、B 关闭成功、A 接纳 focus GET=false 后迟到 PATCH=true 回填。App 维护已接纳设置读取计数，仅设置页 PATCH 与接纳读取重叠时重新 GET 权威值，再让 PersonalPanel 发布本次字段并清草稿；读取期间又接纳刷新则重读。沿用字段版本拦截早发 GET，保留未编辑实验字段省略、未保存显式选择、忙时禁用、失败保留/重试和账号 epoch 门禁。重新读取失败时不发布旧成功，保留草稿供用户重试（PATCH 本身可能已在服务器提交）。不增加持久字段或跨页通信。
- R3：CLI rule 使用实际 tuningId；排名说明、选项、汇总、逐片参数和参与标注由 tuningId 决定。其他 tune 显示“未参与本轮选择”；validation 保留独立留出说明。所有 ID 通过 textContent 展示。移除评分起点说明的固定片名。CLI 的 Vite 缓存放到其输出目录，方便临时副本完整隔离。

依赖方向未变：App 编排账号请求与设置接纳；传输契约校验在 project-data；时间草稿仍由 workspace-ui 拥有；离线报告只消费工具层数据。不涉及服务端模型、HTTP 持久协议或数据库迁移。

## 实际验证

结果与日志在 [同名目录](recheck-followup-fixes/results.json)。

- 新回归修复前失败：R1 传输2项、旧响应浏览器；R2 双页显式保存；R3 多 tune 报告可见文本。
- 全量 Vitest：88 文件、809 项通过（含原 F1/F3 回归）。前端与 benchmark 两套 tsc、i18n 1181 项、Vite build 387 模块通过。构建仍有既有大包/插件耗时提示，envFile:false、临时 cacheDir/outDir。
- Node benchmark 单测13项通过；纯 ASS clipboard unittest 11项、Django clipboard HTTP SimpleTestCase 3项通过，不使用业务数据库。
- Chromium 151.0.7922.34：linked-boundaries（Win32/MacIntel 平台模拟）、auto-timing-preference（双页竞写、重读失败/重试及原实验入口/Worker替身）、settings-response-races、真实 Web Audio audio-audition 均通过。HTTP 全为内存夹具，ASS 使用纯 Python codec，视频均为 FFmpeg 合成。
- CLI 临时副本使用真实模型与3秒静音 MP4、大写 `.SRT`，多个 tune 中 outside/boundary 窗口无参考，实际选 inside，41组搜索；second 未参与选择，validation 保留独立身份。HTML 内嵌 JSON 与结果深比较一致，baseline/selected 零预测 precision=0。仅 outside 的缓存重跑按预期退出1并报窗口，无排序异常。原素材未访问。
- 相对导入扫描326文件1122边无环，生产未导入benchmark；范围包含静态、类型、字面量动态导入/Worker URL，不含计算型路径与外部包内部。后端本次无代码变更，沿用原复审的依赖方向；没有新增依赖。

## 失败历史与限制

首次沙箱监听回环 EPERM，随后工具审批运行隔离服务，无审批拒绝。R1 首次浏览器调用误传根地址，改工作区地址后得到协议失败；修复后新增重试用例最初沿用默认正文勾选，补明确入点选择后通过。R3 首次修复后探针取到片源核查的首个 summary，改为准确排名标题后通过。偏好专项一次旧 `.subtitle-export:enabled` 等待超时，截图显示工作区已挂载；改为挂载后独立启用断言后完整通过。未为这些测试准备问题修改产品行为。

未执行全量后端、真库端到端、原素材 benchmark、原生 Windows、跨浏览器兼容、libass 图像、人工听感、长片性能或既有 vertical-zoom 专项。不声称证明实际多服务部署/数据库提交顺序。权威 GET 仍可能在未被本页观察到的更晚远端写入后短暂过期，后续既有 focus/轮询收敛；本次解决已接纳较新读取被迟到 PATCH 覆盖的确定性竞态。

无真实 .env、私人媒体、开发/生产库访问，无依赖安装或升级。临时合成产物保留于系统临时目录用于追溯。本次服务与浏览器完成后关闭。没有发现需扩大范围的架构重构。
