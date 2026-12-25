# 离线 VAD Benchmark

从仓库根目录运行（Node 26、已安装的 frontend npm 依赖、本机 Chrome、ffprobe）：

```sh
node frontend/benchmark/vad/run.mjs
node frontend/benchmark/vad/serve.mjs
# 打开 http://127.0.0.1:5199/
```

第一条一次跑三组，完成退出；第二条为报告提供白名单媒体字节范围读取，Ctrl+C 停止。报告也可直接打开 `.local-vad-benchmark/report.html` 并选择原片，不内嵌视频。特殊字符文件名通过 File 传给浏览器；媒体服务只接受清单 ID，不能用请求读取任意路径。服务只绑定127.0.0.1并校验Host，无目录列表、CORS、写接口或外部资源。不要向公网代理此服务。

`results.json` 包含逐片核查、默认/选定参数质量、案例、完整搜索排名及汇总；`cache/*.json` 是真实约32ms概率、帧起点、媒体终点及原默认区间。所有输出/原始资料已忽略，不提交、打包或上传；不保存字幕正文。

复跑默认复用缓存；`--refresh` 强制重新解码和推理。缓存键含完整媒体内容SHA256、媒体终点、模型/WASM/MJS、共享推理/下混重采样/LocalAudioSource源码、依赖锁及浏览器版本。分段参数与参考不影响声学概率，故更新它们可以直接重评。缓存读取校验帧数/时间/概率范围；每次新推理比较原默认输出与缓存回放10ms轴，失败终止，不静默使用。`baselineConsistent` 保存首次实测证据。

`samples.json` 唯一拥有匹配、样式、窗口、依据与角色；文件名匹配必须唯一且同名配对。`VAD_INPUT` 可指定只读素材目录，`VAD_MANIFEST` 指定本地JSON清单。后续新增 MP4+ASS/SRT 时显式选择对白样式（SRT视为对白）、startMs与 tune/validation/unscored 角色。ID 必须为非空且唯一的字符串，在探测媒体前校验。多个tune目前只取首个评分窗口内有有效参考的样本，需独立运行分别探索。缺参考不算静音；若替换第三组完整对白，需要核查其样式后在本地清单启用全片评分。启动每次重新读取字幕和探测媒体，打印配对、时长、样式、有效/排除行和异常；完整排除清单在结果与报告核查区。

依赖方向：测试工具 → media/vad/{inference,segments} → media/audio；产品不导入 benchmark。probe.html/probe.worker.ts 仅用于开发服务；共享 inference 的可选帧观察者不会让生产累计概率。没有正式工作区调试接口或已有字幕过滤。默认分段参数、模型、产品行为不变。

`evaluate.mjs` 只拥有毫秒半开区间评测与确定性二部图归属；报告内写明匹配门槛、裁剪端点、重叠、零分母、加权口径。`search.mjs` 固定41组候选的有界预定搜索，仅按首个评分窗口内有有效参考的 tune 的可用率等排序；选定后在留出片一次验证，不依验证结果反向选择，不自动改产品。覆盖F1及持续有声基线仅作补充，不能替代行级可用率。

计时分开记录每片真实完整推理（含本地模型/运行库加载，但不含Node素材哈希、选片与文件系统盘点）、纯回放、缓存读取。主线程16ms轮询最大间隔不是用户输入延迟。环境记录CPU/浏览器；不推断峰值驻留内存或人工节时。

验证：

```sh
node --test frontend/benchmark/vad/benchmark.test.mjs
cd frontend
npm run typecheck
npx tsc --noEmit -p benchmark/vad/tsconfig.json
npx vitest run src/media/vad/segments.test.ts src/workspace-ui/auto-timing.test.ts
npm run build
# 报告服务运行时（含AV1原片播放、错误筛选、案例seek与file选择）
node benchmark/vad/check-report.mjs
```

运行 `serve.mjs` 时可用 `VAD_REPORT_PORT` 换端口，检查脚本用 `VAD_REPORT_URL` 对应。

边界规则：ASS/SRT 扩展名分派忽略大小写；tune 仅选择裁剪到 `[startMs, duration)` 后仍有有效参考的首个样本，全部无效时错误列出样本 ID 和窗口，不进入排序。汇总仅纳入已评分样本，有参考但零预测时 precision=0，完全无评分参考时 aggregate 返回 null。以上规则由 benchmark.test.mjs 覆盖。

自定义清单：搜索规则和报告标题/参数选项/汇总均以实际 search.tuningId 展示。多个 tune 只由评分窗口内有参考的首片决定排名，其他 tune 明确标记未参与本轮选择。`node frontend/benchmark/vad/report-browser.mjs` 用合成报告验证可见归属及特殊字符 ID；无需媒体或 HTTP。CLI 的 Vite cacheDir 与结果一起位于输出目录，临时副本不会写共享依赖缓存。

清单角色 unscored 主动排除评分，即使窗内有参考也显示“清单指定不评分”；与窗口缺少有效对白参考共用报告原因展示，二者均不进入排名和汇总。

HTTP 媒体 ID 使用 `/media?id=<encodeURIComponent(id)>`，使合法的 `.`、`..` 不被浏览器按路径段归一化。`serve.mjs` 按查询参数原字符串查媒体映射的自有键，继续兼容旧报告 `/media/<encoded-id>` 路径；不把 ID 当文件路径。`node benchmark/vad/report-browser.mjs` 在独立临时目录生成媒体并运行真实服务，核对点段、复杂字符及 `__proto__` 的媒体字节、HEAD、Range、旧路径兼容与未知键 404。
