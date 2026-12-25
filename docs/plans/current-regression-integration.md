# 近期专项接入与当前版本完整回归

## 范围与约束

- 将近期边界联动、循环试听/时间轴、设置竞态与重挂载、个人设置等待态、项目设置、自动打轴及实验偏好、离线报告专项接入 `--suite all`。
- 保留每个脚本的启动目录、独立服务/共享 Vite 与真实模型边界；Benchmark 单测和工具类型检查纳入 all 前置检查。
- 统一清单拥有脚本路径、工作目录和可选 URL 变量；发现检查验证实际入口和单项选择，不以硬编码旧数量代替覆盖守卫。
- 同步测试手册、覆盖矩阵与架构入口。CI 继续暂停，不修改 workflow 或忽略规则。
- 先定向验证新增专项，修复必要测试编排问题，再冻结源码执行一次完整回归。保留失败、skip、原始日志与清理证据，不把发现数当执行数。

## 环境

任务开始工作树干净。现有 Python/npm/FFmpeg 与浏览器依赖可用；未找到 PostgreSQL、Nginx 或 VAD 人声样本。仅在临时目录准备缺失依赖，不使用开发/生产数据库。

## 结果

2026-12-25当前工作树完整`all`验收通过：69/69统一场景、23/23专项、322/322后端、809/809前端单元、14/14 Benchmark及10/10脚本检查；无失败、错误或跳过。详细统计和证据见下文。

## 接入与预检

- 清单从12项扩至23项；新增11项见覆盖矩阵。支持`path/cwd`、可选`variable/urlPath`与官方人声需求；发现检查使用实际Playwright配置逐项选择，样本缺失/校验失败在启动服务前报错。
- `all`前置检查新增14项Benchmark Node测试及工具独立TypeScript；真实浏览器专项仍单独统计。个人设置等待态、项目设置、垂直缩放沿用单独运行的系统Chrome默认，同时支持统一入口指定bundled Chromium。
- PostgreSQL16.2与Nginx1.28.0从官方源下载并编译到`/private/tmp/cuerelay-regression-tools`，不安装到系统或仓库。官方Silero固定提交人声SHA-256为`89f17d9c94c4b31eb320f424628bcbc920abaddbee6e2760fd868bfb1d9a2e47`。下载首次因沙箱DNS不可用失败，经执行权限机制完成；未启动或使用开发数据库。
- 首轮专项预检：`/private/tmp/cuerelay-aux-media-failures-feature-specialists-chromium-ki7oj6l0`。此轮准备期同步更新清单格式/测试/文档，不作为冻结源码完整验收。audio-timeline首次在commit-timing-checks读取像素时匹配到音频及关键帧两个Canvas而失败；修复相关像素/标尺定位器，明确排除`.audio-keyframes`，保持全部原断言。
- 相对静态import/dynamic import/Worker URL图检查471文件、1326边，可拓扑排序，无产品反向导入Benchmark或测试；不覆盖计算路径或第三方内部。

## 首轮失败与定向复验

- 首轮23专项：21通过、2失败（audio-timeline/auto-timing），无skip/flaky/retry；全部继续执行。失败日志/trace保留在ki7oj6l0目录。
- auto-timing首次在开发模式发现`onnxruntime-web/wasm`后触发Vite依赖优化和`full-reload`，等待候选超时。将既有按需Worker依赖加入Vite预构建，不改变按需加载/推理或生产依赖。独立空缓存复验`e7kvkfqz`：1/1通过，20.707秒，vite-events记录full-reload=0，源码/默认缓存不变。
- audio-timeline修复Canvas定位后，独立复验`4c7fh8va`继续暴露既有Default样式QC警告未确认，等待下载超时；截图明确为0错误/1警告。脚本新增精确单条警告断言与“继续导出 ASS”点击，保留下载文件名/正文校验，不取消QC。第二次独立复验`f9jw0cog`：1/1通过，27.613秒，源码/默认缓存不变。
- 上述每轮均新建/销毁测试库，PostgreSQL停止0/status3/无postmaster PID；不把失败重跑记成首轮成功。入口检查3/3通过（含23项逐项发现与样本预检），Python AST、改动JS语法、git diff --check通过。

## 冻结源码完整验收

基线提交`d55bf58`加本任务工作树改动。完成上述定向复验后冻结源码执行以下命令；完整结果如下。CI草案仍被gitignore忽略，未追踪，不改workflow。

```sh
.venv/bin/python scripts/run_isolated_regression.py --suite all \
  --pg-bin /private/tmp/cuerelay-regression-tools/postgres/bin \
  --nginx /private/tmp/cuerelay-regression-tools/nginx/sbin/nginx \
  --vad-human-wav /private/tmp/cuerelay-regression-tools/silero-test.wav
```


### 最终完整结果（2026-12-25）

原始证据目录：`/private/tmp/cuerelay-aux-media-failures-all-chromium-nbpl7mdn`。结构化汇总已保存在仓库 [results.json](current-regression-integration/results.json)，其中包含各专项退出码/耗时、准备期失败历史、日志SHA-256及清理结果。

| 检查层级 | 实际结果 |
| --- | --- |
| 前端单元 | 88文件，809/809通过 |
| Benchmark Node单元 | 14/14通过 |
| scripts检查 | 10/10通过，含69场景一一选择、23专项逐项/单项发现和人声预检 |
| 主应用/Benchmark类型、i18n、生产构建、独立ASS引擎 | 全部退出0；保留既有大包/插件耗时提示 |
| Django系统/迁移检查 | check通过；makemigrations --check --dry-run无变化 |
| 真实PostgreSQL后端 | 322/322通过，含真实Nginx大请求代理；0 skip |
| 统一浏览器场景 | 69/69通过，每场恰好一个测试 |
| 独立浏览器专项 | 23/23通过，逐脚本结果齐全；不折算为项目落库证明 |
| Django总计 | 392/392通过（322后端+69场景+1专项wrapper），0失败/错误/skip |
| Playwright总计 | 92/92通过（69+23），0 skip/flaky/retry；70份报告 |

Django阶段（不含前置检查）1224.735秒，整体退出0。运行期间source-before/source-after逐文件哈希完全一致；本轮70份共享测试服务的vite-events中full-reload=0。标准单元命令更新了`frontend/node_modules/.vite/vitest/.../results.json`，因此原始metadata的`default_cache_unchanged=false`；差异仅这一份Vitest结果缓存，Vite依赖缓存全部未变，不能将原始false改写为true。

结束后数据库只余postgres/template0/template1，停止退出0、状态3且无postmaster PID；lsof确认5199及本轮PostgreSQL64209无监听。自启动服务专项均正常退出。原始 [metadata](/private/tmp/cuerelay-aux-media-failures-all-chromium-nbpl7mdn/metadata.json)、[Django结果](/private/tmp/cuerelay-aux-media-failures-all-chromium-nbpl7mdn/django-results.json)、[逐场退出记录](/private/tmp/cuerelay-aux-media-failures-all-chromium-nbpl7mdn/scenario-results.jsonl)、[完整日志](/private/tmp/cuerelay-aux-media-failures-all-chromium-nbpl7mdn/django.log)均保留，原始大日志不复制入库。

完整运行结束后仅补充结果文档/JSON，未再修改产品或测试源码。无新增业务API/模型/依赖边，CI继续暂停，workflow仍未追踪且被忽略；未提交、推送或部署。

边界保持：本轮是当前all范围的Chromium完整验收，不包含独立平台/180秒媒体/生产入口矩阵、原生OS授权/Windows/Safari、真实长片/峰值内存/听感或崩溃/磁盘耗尽验收。离线真实素材质量评测仍需单独执行；真实VAD专项里的项目API仍为fixture，未新增生成后保存/刷新的真库闭环。没有把这些范围计为通过，也未附带无关重构。
