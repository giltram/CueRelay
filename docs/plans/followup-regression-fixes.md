# 复审新增回归与清单边界修复

基线为 d821afa 上已有未提交 F1–F6 / R1–R3；不重置工作树，不修改原报告及原证据。范围仅为最新复审的 P1、P2 和两项确认 P3。

## 执行计划

1. 隔离副本复现 tsc、重挂载设置竞写、报告原因及非法清单；先保留失败日志。
2. 夹具明确 AssDocument 类型；App 权威重读按本次 PATCH 字段版本检测更新保存并重试，保留账号门禁和刷新顺序。
3. 清单在媒体访问前校验 ID；报告各处共用未评分原因；同步 README。
4. 标准 npm build、两套类型检查、全量前端单元、纯 codec/HTTP、相关浏览器和合成 CLI 验证，检查依赖边界及清理。

环境与结果将写入 [结构化证据](followup-regression-fixes/results.json)。仅使用已有依赖、复制许可缓存、独立输出、envFile:false、合成媒体与内存 HTTP，不读取真实 .env、私人素材或业务库，不提交、推送、部署或创建 PR。

## 实际修复与验证

- P1：共享夹具显式声明 `AssDocument`，保留全部测试断言。修前 tsc 三条 TS2345，标准 npm build 停在 tsc；修后标准 `npm run build`、独立 tsc 及 benchmark tsc 均通过。临时 Vite 配置只增加 envFile:false 和隔离 cacheDir，仍执行原 npm build 的 i18n → tsc → vite 全链路，没有用单独打包替代。i18n 1181 项，Vite 387 模块；保留既有大包、插件耗时及 envFile 弃用提示。
- P2：权威 GET 开始时冻结字段版本，返回后若本次 PATCH 同字段已被新成功保存推进则重读；账号 epoch 和已接纳刷新计数继续约束接纳。跨字段保存不触发额外重读。新浏览器回归冻结第一次重读，在个人/组织分区切换重挂载后完成第二次保存，最后释放旧 GET，再核对第三次 PATCH。修前重挂载得到开启/波形，第三次 PATCH 写回波形；修后重挂载关闭/频谱，第三次只改实验开关仍提交频谱。兼顾跨字段、刷新乱序、账号切换后释放旧读取；原双页迟到成功、失败保留/重试及显式草稿专项通过。
- P3：`benchmark/vad/manifest.mjs` 唯一拥有 ID 校验，在目录枚举、媒体探测、推理及输出前要求非空、唯一字符串，错误标明清单项。原 numeric/dup CLI 均错误退出0；修后数字、重复、空白 ID 即使素材目录不存在也先以清单错误退出1。报告结论、窗口说明及误差区共用角色优先的未评分原因，不改变评分与汇总。同步 README 两处过时调参说明。
- 单元：Vitest 88 文件 / 809 项，Node benchmark 14 项；纯 ASS clipboard 11 项、Django HTTP clipboard 3 项通过。HTTP 测试明确跳过 default 数据库。
- 浏览器：linked-boundaries（Win32/MacIntel 模拟，含 R1 拒绝旧响应与重试、恢复/撤销重做）、settings-response-races、settings-transfer、personal-settings-pending、audio-audition、auto-timing-preference、report-browser 均通过；全部内存 HTTP、纯 codec 和合成媒体。保留原 F1–F6/R1–R3 的测试和断言。
- CLI：3秒合成静音 MP4 + `.SrT` / `.AsS`，真实模型推理建立本次隔离缓存，随后内容命中缓存。跳过两个无效 tune 窗口，选 inside，排名41组，second 未参与、hold 为独立验证、unrated 有1条参考但主动不评分；汇总4条有效人工、零预测 precision=0。HTML 内嵌 JSON 深比较一致，逐片/参数交互无异常。仅无效 tune 清单按预期退出1并列明两个窗口。
- 依赖：Python AST 162文件444边及相对 TS/JS import/type/dynamic import/URL 扫描327文件1125边，拓扑排序通过；生产未反向导入 benchmark。新 manifest 校验仅由工具与测试消费，无新生产依赖边或持久字段。

## 失败历史与验证边界

原报告及证据的哈希未变；继承工作树文件均保留，仅修改本任务列明文件。最初浏览器沙箱启动失败，经工具审批重跑；首次副本未复制许可缓存及 Python 依赖路径，补已有缓存和依赖链接后继续。隔离配置 envFile 的 TypeScript 额外属性报错通过临时 spread 配置解决。账号用例先后错等 GET、错用按钮文本、未等待切换完成、误假设入口路由，逐项对照现有契约修正；同页导航使用既有 sameTab 助手，没有修改产品行为或降低断言。日志保留于同名目录。依赖扫描首次跟随外部 ORT 链接越界，改为相对路径词法归一化后完成。

未执行全量后端、真实库并发、生产混部、原素材/长片性能、原生 Windows/剪贴板、其它浏览器引擎、libass 出图或人工听感；不声称覆盖这些范围。依赖扫描不覆盖计算路径及第三方内部。没有因未证实风险扩展产品范围，也没有发现需要额外实施的架构重构。

最终 `npm run test:settings-reread-remount` 四场全部退出0；同字段及刷新乱序场景第三次 PATCH 均为 spectrum，跨字段场景不增加重读，账号2仍关闭/频谱。所有本次服务和浏览器由 finally 关闭，本次隔离路径查无剩余 Node 服务。没有提交、推送、部署或 PR。原报告、原 JSON 和既有计划证据逐文件 SHA-256 比较未变。
