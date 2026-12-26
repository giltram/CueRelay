# 慢放连续出点修复

本轮在 73d13fbc6939bf788d02bc475b2b5ac579bb73a3 的既有待修工作树上继续，禁止提交、推送或改写历史报告。修复前 23 项源码与复审 testedSourceHashes 完全一致。固定隔离快照及原始哈希见 [baseline.json](slow-tail-repair/baseline.json)。所有本轮证据另存本目录。

执行顺序：

1. 固定修复前副本，用生产控制器、WSOLA、48kHz 非静音 PCM 和推进中的 Chromium 离线时钟独立复现五项；不修改原探针。
2. 分清已排程连续覆盖、待重建接缝与 reader 代次；未播放的接缝复用，已开始的包络不能恢复满增益。按真实重叠及输出帧安排淡化，起播前保留原 origin。准备期同时隔离旧成功及失败，保留当前失败。
3. 补充确定性异步/生命周期单测和真实离线渲染回归，保留已有越界保护及再延长矩阵；用合成 MP4、真实 Worker/AudioWorklet 核对。
4. 最终隔离副本运行全部前端单测、i18n/类型/构建、完整音频专项、相关真实后端/浏览器链路及静态依赖检查。独立 HOME、TMPDIR、缓存；不读取 .env，不使用私人媒体或已有服务/数据库。
5. 复核源文件、所有历史审查/计划证据哈希，记录数据库、服务、端口与进程清理及任何失败/覆盖限制。

生产修改限于 media/audio 控制器与明确拥有调度职责的辅助模块（如需要），不改变公共试听接口、QC 工作或持久契约。

## 独立复现与根因

固定副本为 `/private/tmp/cuerelay-slow-tail-repair-ggw3bhtn/before`。新探针共75组离线渲染及2组准备期对照，未使用旧探针生成的波形作为本轮实测。48kHz常量0.5经生产控制器与WSOLA输出，Chromium离线时钟按真实128帧块推进，内部增益链未改写。[完整修复前数据](slow-tail-repair/before-probe.json)、[独立探针](slow-tail-repair/reproduce.mjs)。

| 问题 | 本轮修复前复现 | 根因与修复 |
| --- | --- | --- |
| 连续缩短缺音 | 六档慢放pending open/read出现672帧/14ms精确零；1×及已及时完成对照正常 | 请求中的接缝被再次加50ms，且next被当成覆盖终点。仍在未来的安全接缝原位替换，next只在排程接纳后推进，过期结果不能填回旧尾段；未赶上原接缝明确错误 |
| 多窗增益叠加 | 8ms连续缩短保留7源，0.5叠至3.0；16ms也累积 | 每窗取消包络并重新设1会复活旧贡献。未播放尾段原位丢弃，已开始淡化结束后建立后继接缝；新边界把待播接缝拉回已开始的双窗淡化内时明确停止，不恢复两窗满增益 |
| 边界/首帧跳变 | 2.667ms真实重叠按10ms淡入，幅度跌至0.133333；0.8×单帧从0.5跳至1 | 记录buffer耗尽/裁切后的实际渲染终点，双方使用相同真实重叠；慢放节点与包络共用输出帧，新窗连接前将增益初始化为0 |
| 起播前短选区误报 | 推进1块后10/20/80ms、六档共18组直接error；零时钟对照通过 | 编辑时无条件续加完整50ms。原origin之前可丢弃全段，从原起点重算；保留真实origin，实际迟到仍错误 |
| 旧准备read拒绝 | 旧成功会读新limit，旧拒绝则只读[0,2,2]后error | 拒绝绕过revision。open/read成功和拒绝在同一代次边界核对；取消隔离，当前错误和会话级resume/Context失败仍传播 |

## 回归与实现边界

控制器原31项单测增至41项（全前端895增至905）；覆盖旧open/read成功、拒绝、当前错误、取消、resume失败、原接缝超时和起播前真实截止。生产模块没有新增导入或依赖。

`audio-audition-continuity-checks.mjs`纳入完整试听专项：104组中101组必须成功且全有效区间保持0.5（1e-6浮点容差），无零帧/跳变，原时钟一致；两组故意延迟过接缝和一组已无安全非重叠接缝的编辑必须error并释放。覆盖所有六档及1×、open/read受控延迟、8/16ms连续更新、已经开始的淡化、44.1/48/96kHz窗口边界、极短选区。最多三个慢放源、PCM预算、逐reader释放和截止后精确零共同断言。原有35组区间外信号保护/再延长矩阵完整保留。

真实Worker补充包含直接0–990ms对照、准备尾段open/read被连续编辑作废、50ms紧截止；七档共28组，使用合成反相立体声440Hz MP4，原窗口增益和会话增益都保留。普通AAC每个解码块对应一个源，按真实PCM字节预算检查；WSOLA每窗一个源，另断言最多3源。实时播放头按取样时的推进时钟核对，容许跨一次128帧取样块，离线时钟保持精确不变。

新采集器`audition-continuity-capture.worklet.js`只用于本回归；原采集器及原专项断言未改。独立诊断发现原始currentFrame可能重复后跳号：不同PCM块重复标同一帧，被稀疏数组覆盖后产生假的128帧零洞，普通速度未编辑对照也发生。新采集器保留原始frame，并从首块锚点按每次真实输出块长度累计renderFrame，连续复制每块输出，不覆盖、不插值、不补造PCM。[原始对照](slow-tail-repair/worker-diagnostic.json)、[逐块计数对照](slow-tail-repair/worker-sequence.json)。十组新对照均gap=0、最大相邻差0.007434；原帧号修正数量也保留。这里检查渲染PCM，不承诺物理设备从不丢帧。

## 最终验证结果

最终副本为同一隔离根的`final`，独立HOME/TMPDIR/cache、依赖副本、公开许可证缓存；没有.env或私人媒体。依赖复制首次丢失.bin相对符号链接，已恢复后才执行有效完整检查，初次失败日志保留。

| 已执行检查 | 结果 |
| --- | --- |
| 全前端单测 | 93文件905项通过 |
| i18n / 类型 / 构建 | 1262资源、tsc、Vite均通过；保留原构建大包提示 |
| 编排脚本单元 | 10项通过 |
| 最终离线音频 | 104连续性 + 原35出点/延长组全部通过 |
| 最终真实Worker定向 | 28组通过：22组正常finished，最大零洞0帧、相邻差0.007434；6组紧截止明确预取error，截止后峰值均0；所有节点释放 |
| 音频提取/生命周期/复用 | 原脚本均通过；提取含合成5GiB稀疏寻址；卸载14/14、清除15/15 Worker终止，页面错误为空 |
| 静态/依赖 | 5个脚本语法、diff --check通过；342文件1195边均可拓扑排序，无新增/删除边、反向导入或未解析边 |
| 真库综合验证 | 首轮417项：409通过、8 error、无skip；6个统一场景及2个媒体入口另起新集群定向8/8通过。340后端、75统一场景及2媒体入口共417个不同入口均有通过记录；没有第二次全量417项运行 |
| 既有完整专项 | video-restore、audio-timeline、audio-audition 3/3通过；完整试听专项同时执行原断言及新增104 + 35 + 28组 |
| 生产媒体链路 | 生产包180秒/6声道媒体、多窗试听、预览/定位/资源清理通过 |

真库编排只在新临时副本扩展测试目标与场景的Vite模式选择，保留项目runner的数据库守卫、夹具、全部原断言、超时、冷缓存、retries:0和清理。一个全新集群组合全部后端、75统一浏览器场景、180秒六声道媒体及3个原专项。PostgreSQL二进制和Nginx均使用显式公开工具路径；不复用已有服务或集群。实际命令与临时编排见[integration-orchestrator.py](slow-tail-repair/integration-orchestrator.py)、[wrapper](slow-tail-repair/run-integration.py)。

首轮不是全绿。六个统一场景失败为`test_workspace_draft_leave`、`test_workspace_merge_project`、`test_workspace_post_processing_project`、`test_workspace_protects_deleted_history_styles`、`test_workspace_saves_after_style_changes`、`test_workspace_time_shift_project`。原始截图包括草稿仍在保存，后续多个Vite服务未能启动；系统日志显示16:35:28开始合盖睡眠及反复维护唤醒，与失败时间重合，Playwright墙钟等待跨过数分钟但Python活跃耗时只有数秒。另两个Platform入口因本轮临时编排没有安装该类的run_browser适配器而未执行浏览器，属于本轮编排错误。[首轮完整日志](slow-tail-repair/integration-first-django.log)、[首轮元数据](slow-tail-repair/integration-first-metadata.json)、[限定时段睡眠记录](slow-tail-repair/sleep-wake-evidence.log)均原样保留。

定向复验使用新命名runner修正Platform适配器，媒体入口明确选择已经构建的生产包，并用进程作用域`caffeinate -i`防止空闲睡眠，不改变系统持久设置。没有改产品源码、原场景、夹具、超时或retries:0。8/8通过，264.203秒；这是定向复验，不改写首轮为417/417。[复验日志](slow-tail-repair/integration-followup-django.log)、[元数据](slow-tail-repair/integration-followup-metadata.json)、[独立编排](slow-tail-repair/integration-followup-orchestrator.py)、[wrapper](slow-tail-repair/run-integration-followup.py)。完整音频数据见[audio-complete-result.json](slow-tail-repair/audio-complete-result.json)，三个专项的完整stdout也分别归档。

此前两次完整音频运行的中间失败也保留：第一次隔离副本未接Python codec路径；第二次新测试误把普通AAC多chunk源节点按慢放3源限制计算。均为本轮测试编排/新断言问题，修正其契约后继续，未改变既有声音断言。额外提取专项首轮URL指向应用首页而非experiment，超时日志保留，修正URL后只重跑该项通过。

## 复跑布局

不要直接在归档目录执行脚本或复用任何历史临时目录。新建隔离根，创建`home/tmp/cache`，把待验证工作树（含未跟踪的新测试）复制到`final`，排除.env、私人媒体、依赖缓存与生成物；依赖及公开许可证缓存另复制，保留node_modules内相对符号链接，`.venv`连接到隔离的Python依赖副本。所有进程的HOME/TMPDIR/缓存指向新根。

把`verify-checks.py`、`run-integration.py`及所需mjs放在新根；把`integration-orchestrator.py`放到`final/scripts/slow-tail-validation.py`，再由`run-integration.py`启动。Node runner的工作目录为`final/frontend`，归档脚本中的`./final/...`导入相对于新根。浏览器使用显式公开Playwright二进制路径，Vite使用envFile:false和新cacheDir；所有端口必须为空闲且strictPort，不能接管已存在服务。归档runner包含本机工具路径，其他机器须替换为已安装的同版本工具路径。

修复前副本不是`git archive HEAD`：它包含当时23项待审工作树。要重跑修复前探针，应再复制本轮保留的`before`，按baseline清单核对源码后，在新的副本运行`reproduce.mjs`及Vite公开API启动器。原before和既有报告/证据保持只读。

## 完整性、清理及覆盖限制

[结构化结果](slow-tail-repair/results.json)记录26项最终待审源码/模块文档哈希（原23项加3个新增测试文件），全部与最终隔离副本匹配；固定before的原23项仍匹配复审。任务开始时已有的274份审查、计划及证据文件SHA-256全部不变。其他既有未提交源码保持原值，QC修复没有被改写。Git HEAD仍为原73d13fb；没有提交、推送、部署或创建PR。

两轮各新建一次性集群，第二轮没有重用第一轮数据库。Django均销毁测试库；剩余库只含postgres/template0/template1，两轮stop=0、status=3、无postmaster.pid。没有匹配本任务隔离目录的残留进程，9个核对端口均可重新绑定，进程作用域的睡眠断言随测试退出；见[cleanup.json](slow-tail-repair/cleanup.json)。所有本轮临时源快照、合成数据及原始浏览器trace留在结构化结果所列新目录，不清理、覆盖历史验证目录。

未做第二次完整417项运行，不能把首轮表述为全绿。最终受影响项及未执行入口已定向全部通过，当前没有遗留的失败项。未覆盖Firefox/WebKit、私人或真实长片、物理设备声音/主观听感、线上负载或部署混用；本轮只用合成数据和真实Chromium渲染链路。静态图只覆盖字面量可解析导入；逻辑PCM和节点计数不代表原生解码器、GC或设备内存审计。极晚编辑若没有安全兼容接缝会明确停止，不保证任何时刻的拖动都可继续。没有扩大到无关模块重构。
