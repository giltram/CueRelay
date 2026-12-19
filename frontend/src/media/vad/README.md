# 本机语音检测

依赖方向：`workspace-ui → media/vad/use-vad → vad.worker → inference → {audio/LocalAudioSource, resample, segments, onnxruntime-web/wasm}`。纯算法和 Worker 不依赖 React、字幕或账号。`SpeechRange` 为原容器秒时间；只输出边界，无文字/PCM/概率序列进入工作区。无上传、CDN、GPU或服务器推理。

显式点击才建立 Worker/加载模型及运行库；每次新会话状态清零。Silero v6.2（MIT）固定提交 `be95df9152c0d7618fa1edfeb296fc3dae32376f` 的 `src/silero_vad/data/silero_vad.onnx` 自托管于 public/vad。ONNX Runtime Web 1.24.3（MIT），只启用 WASM、numThreads=1、proxy=false。文件名中的 threaded 是上游构建名，单线程配置不启动 pthread。MJS/WASM 由 Vite URL 导入生成同源资源；生产 CSP 沿用 self/wasm-unsafe-eval。来源、完整许可和 SHA-256 见 licenses/{npm,assets}.json、texts/silero-vad.txt 和 texts/onnxruntime*.txt。

`vad.worker.ts` 复用主音轨提取，约 2s / 3MiB 原 PCM 窗口（高采样率/多声道缩窗），两侧 3ms FIR guard，逐声道均值下混，窗函数 sinc 抗混叠重采样至绝对 16kHz 网格。时间空隙保留为零，不将首包移至零点；每帧 512 点加 64 点上下文，保留 [2,1,128] 循环状态跨解码块，尾帧补零并裁到媒体时长。反相声道均值可能抵消，这是首版单声道 VAD 的已知限制，不影响原音轨/频谱/试听。

`SpeechSegmenter` 阈值0.5、退出阈值0.35、静音300ms、最短250ms、前80ms/后120ms留白；最长12s连续语音切段，留白不互相重叠。这些是粗打轴参数，不表示句子/说话人/字幕分行正确；短语气词、音乐、噪声、重叠语音需要人工复核。最多5000候选，超限失败，无部分应用。

资源按窗口释放，不累积全片 PCM 或概率数组；候选数组最多5000项、提取源字节缓存8MiB。ORT WASM堆、模型、原生解码、索引与GC驻留另计，不能把PCM预算当作总内存上限。完成/失败/取消 terminate Worker；换片、隐藏、权限失效、卸载、pagehide、历史代次变化清理并隔离旧结果。重新可见不会自动运行。Worker终止由浏览器回收其解码和WASM资源，无跨会话缓存。

验证：segments.test.ts、workspace-ui/auto-timing.test.ts；`VAD_HUMAN_WAV=/path/test.wav npm run test:auto-timing` 对开发或生产预览运行真实模型，VAD_URL可覆盖地址。样本不打包，取自上述固定提交的 tests/data/test.wav。实测见 docs/plans/silero-vad.md。

离线质量工具见 [Benchmark](../../../benchmark/vad/README.md)。共享 `inference.ts` 保持相同连续预处理/模型/尾帧行为，提供可选同步帧观察者；产品不传观察者，不积累概率。`SpeechSegmenter` 的可选完整参数对象供离线回放，省略时仍使用冻结的原默认值。工具层单向依赖媒体层，不被产品导入。
