# 临时慢速试听

## 已确认范围与决定

- Shift+S 为可覆盖的一次性慢速试听；旧显式绑定优先，不新增工作区常驻入口。
- 账号偏好 slow_audition_rate 默认 0.75，仅允许 0.5/0.6/0.7/0.75/0.8/0.9；沿用设置分字段版本、账号门禁与刷新。
- 独立试听 Worker 按窗口做同步多声道 WSOLA（波形相似重叠相加），节点仍以原采样率播放；不改视频或字幕。原片媒体时间 = 起点 + 输出经过时间 × rate。
- 保调器持有一段交叉淡化尾和不足一 hop 的输出；窗口读取保留有限上下文，所有声道使用同一匹配偏移。普通路径保持原采样裁剪。
- 片尾5ms脉冲回归发现最后一粒度可能重复较早采样、衰减末音；现将末 hop 锚定真实出点，完整/部分 hop 均验证末采样，延长时从端点续接且不重置输出时钟。
- v1 设置 display 组可携带新增偏好；旧文件缺失字段时不覆盖目标值。

## 实施顺序

1. 实现并测量有界保调、排程与媒体时钟；覆盖窗口衔接、出点修改和取消。
2. 接通共享键位、账号设置/迁移/导入导出、临时文字、中英文手册。
3. 执行单元、后端、真实浏览器 PCM 与静态/构建检查，记录结果与限制。

## 验证

- `cd frontend && npm run typecheck`、`npm run test -- --run`、`npm run build`：857/857（91个文件）通过，类型与生产构建通过。包含 i18n 双语/占位符、手册键位表、前端相对依赖无环及开源发布材料校验。
- `.venv/bin/python scripts/run_isolated_regression.py --suite backend --pg-bin /private/tmp/cuerelay-regression-tools/postgres/bin --nginx /private/tmp/cuerelay-regression-tools/nginx/sbin/nginx`：333/333 通过，0 skip；Django check / makemigrations --check 通过。一次性 PostgreSQL 已停，测试库已销毁；不读取 .env、不使用开发数据库。
- `python3 -m unittest discover -s scripts -p 'test_*.py'`：10/10 通过。
- `cd frontend && BROWSER_TEST_CHANNEL=bundled npm run test:audio-audition`：Chromium 151.0.7922.34 实际执行；全部通过，包括完整首尾粒度的3kHz邻音检查、片尾脉冲、慢速错误/隐藏/卸载清理，以及设置保存失败保留草稿。媒体是 FFmpeg 自制信号，设置 HTTP 是浏览器 fixture；后端账号持久化/真实 HTTP/迁移/导入导出由上面的 PostgreSQL 测试独立验证。

## 维护与未验证边界

- WSOLA 的40ms粒度会改变瞬态形状；极短选区通过复用内部采样补足时长，不保证无感知伪影。未做人声/复杂音乐主观音质评审，也未测操作系统扬声器端到端延迟。
- 自动回归使用锁定 Chromium；本轮不扩大 Firefox/WebKit 支持，也未运行全部统一工作区 E2E 或 VAD 专项。
- 极高采样率与声道数组合（例如192kHz/32声道）超出上下文预算时慢放明确失败；普通速度路径不受此限制。预取未及时完成同样明确报错，不跳音或改视频。
- v1旧文件缺少倍率时保留目标值；新导出带有新字段，不能保证尚未升级的旧版本接受。
- 不新增运行时依赖；没有许可清单变更。保留已有模块方向，没有进一步扩大重构范围。

## 最终测量

实测数据保存在 [JSON记录](slow-audition-results.json)。真实 Worker 读取 FFmpeg MP4，选区外用0.8幅度的3kHz测试音，选区内用0.125幅度的440Hz音。扩展用反相立体声440Hz源。

| 情况（均0.75×） | 原片范围 | 预期输出 | 实测有效输出 | 音高 | 约2秒时原片位置 |
| --- | --- | --- | --- | --- | --- |
| none | 10–13s | 4.000000s | 3.999958s | 440.002Hz | 11.5025s |
| shorten | 10–11.5s（播放中缩短） | 2.000000s | 1.999979s | 440.556Hz | 11.5000s |
| extend | 10–14s（由11.2s延长） | 5.333333s | 5.333312s | 439.872Hz | 11.5025s |

六档 OfflineAudioContext 输出均保调：440Hz测得439.909–440.083Hz；跨窗最大相邻采样差0.014403（信号幅度0.25），反相声道残差0，范围外输出0。真实Worker各轮截止后峰值0；全选区（包括首尾粒度）的3kHz/440Hz幅度比最大0.000948331，末端脉冲最后一采样为0.125、截止外为0。

本机各轮准备耗时106.8–115.9ms，另有既有50ms排程余量；不代表设备扬声器延迟。约2秒查询会受渲染块/轮询粒度影响；确定性时钟单元精确验证10–13s在0.75×时2秒对应11.5s，最终位置13s。

浏览器原始result.json和时间轴/设置截图：`/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-audition-rzt7Jv`。后端隔离运行记录：`/private/tmp/cuerelay-aux-media-failures-backend-chromium-8fv_98r_`；测试库销毁、PostgreSQL停止，0失败/错误/skip。临时目录不作为长期依赖，关键数值已存入上述JSON。

最终未提交或推送；只在一次性测试库运行迁移0011，未改本地业务数据库。
