# 新功能统一回归（2026-12-05）

## 范围与执行顺序

1. 复用隔离 PostgreSQL / 冷 Vite 缓存 runner；增加完整回归和新功能定向入口，保留旧命令兼容。
2. 维护显式浏览器专项清单，统一执行设置导入导出、表头筛选、ASS报告、TXT填轴/映射/参考/恢复、关键帧、工作位置、分栏记忆和批量诊断。逐脚本记录退出码，失败不跳过其余脚本，不折算成真实数据库E2E。
3. 为个人/组织/项目设置文件、筛选后的完整文档保存、TXT映射与保存恢复增加真实 Session/CSRF/API/PostgreSQL 场景；Django入口与Playwright场景保持一一对应。
4. 后端全量纳入 application.settings_transfer.tests。完整入口同时执行前端单元/类型/构建/ASS引擎及脚本检查。
5. 实际执行新增场景、专项和完整套件，修复测试编排问题，同步覆盖矩阵及架构入口。真实OS权限、听感、外部片源和其他平台仍为人工边界。

不修改产品行为、公共协议或数据库模型。已有QC配置、配对权重和新项目默认行沿用原场景。

## 实际结果

已新增7场统一浏览器测试（总69）、12项专项清单及逐脚本执行/发现检查；`all`组合前端、完整后端和两类浏览器测试，`features`可定向运行，`result_runner`独立输出Django执行/失败/跳过项。无产品行为/模型/运行时依赖变化。

前期验证：新增7场浏览器均通过，Django组织权限最终断言最初把稀疏覆盖字段误认为显式默认值，修为核对存储值未变；有效权限继续由真实HTTP断言。首轮证据 `/private/tmp/cuerelay-aux-media-failures-features-chromium-j3uljyvg/`（Django6通过/1错误，不能记7/7）。专项首次适配错误地用标题开头锚点，实际Playwright grep匹配含文件的完整标题，零匹配失败记录在 `/private/tmp/cuerelay-aux-media-failures-feature-specialists-chromium-g6uj4z9n/`；修正后12/12实际通过（`...-l1ez9r8j/`）。新增发现检查使用真实runner配置及Django selector，守护逐项/单项发现。

完整首轮证据：`/private/tmp/cuerelay-aux-media-failures-all-chromium-4dxjqpn6/`。其间按实际失败修正测试，故该轮不是最终不变源码验收：

- 旧个人显示设置请求断言漏掉两个关键帧字段；改为精确核对完整3字段，保留其他设置隔离断言。
- 两个ASS静态标签场景忽略新增Default样式QC警告，直接等下载超时；显式断言警告并确认，保留文件语义/HTTP再导入/持久化检查。
- 参考字幕创建场景仍假定刷新无选中行。截图显示工作位置正确恢复首行及3条参考，改为同时断言选行恢复、对应参考及无错误空状态，保留窄屏/纯文本/只读检查。
- 同步草稿导出测试时一度对无警告Emphasis场景强制确认，产生一次额外失败；改为每个场景显式选择确认与直接下载，保留二者，不使用超时探测/自动重试。
- Nginx未安装，真实代理测试明确skip；已提供`--nginx`显式路径，不把skip计为通过。

所有失败trace/日志保留，没有提高原统一场景超时、放宽断言、自动retry或修改产品逻辑。最终完整结果见下节。

第二次完整尝试 `/private/tmp/cuerelay-aux-media-failures-all-chromium-1dbasp_c/`：前置检查通过，但项目ASS样本有2条Default字幕，新警告断言误用单元素可见性而严格定位失败。改为本地1项/项目2项的准确数量断言后，向仅本轮Django worker发送一次SIGINT，让当前场景结束后停止并清理；该轮实际243项、1错误/1跳过，属于主动中断的失败尝试，不算完整运行。随后先定向复验所有受影响用例，再运行不变源码的最终完整套件。

`all`中的Vitest会更新默认`.vite/vitest/.../results.json`，所以整目录`default_cache_unchanged`可能为false；应另核对具体差异，不能据此推定普通Vite依赖缓存被改写。真实浏览器场景始终使用证据目录内的独立缓存；未改缓存检测以隐藏差异。

## 最终完整验收

2026-12-05，在修正过的7个旧场景定向7/7通过后（`/private/tmp/cuerelay-aux-media-failures-full-chromium-5vy6t4vy/`），冻结源码执行：

```sh
.venv/bin/python scripts/run_isolated_regression.py --suite all --pg-bin .local-dev/postgres-runtime/pgserver/pginstall/bin
```

完整证据：`/private/tmp/cuerelay-aux-media-failures-all-chromium-kjvk7uq_/`，包括 `metadata.json`、`django-results.json`、逐场JSON/trace、专项逐脚本日志、`scenario-results.jsonl`；逐项核验后的 `verified-summary.json`明确区分统计层级。

| 实际执行 | 最终结果 |
| --- | --- |
| 前端单元 | 84文件、773/773通过，无失败/跳过 |
| scripts unittest | 8/8通过，包括69入口一一选择、实际runner专项发现/单项选择及后端transfer纳入检查 |
| ASS独立引擎 | 通过，包含静态标签渲染及5份语料字形往返 |
| i18n/TypeScript/生产构建 | 通过；保留既有大chunk提示 |
| 系统/迁移一致性 | check通过，makemigrations --check --dry-run无变化 |
| 后端测试 | 317项中316通过、1项Nginx代理skip，无失败/错误 |
| 统一浏览器 | 69/69通过，各入口恰好1场，无跳过/失败/flaky/自动重试 |
| 新功能独立浏览器专项 | 12/12脚本通过，逐脚本结果齐全；不折算为12个真库E2E |
| Django总计（含69场及专项wrapper1项） | 387项中386通过、1项skip，失败/错误0，退出0 |
| 静态检查 | 修改Python AST/JS语法、git diff --check通过；126个浏览器mjs模块静态相对导入图无环 |

Django worker耗时666.895秒，前置检查另计；运行期间源码哈希完全不变。70个新缓存（69逐场+专项共享1个）均从不存在的目录启动，未观察到Vite full-reload。默认缓存唯一差异为Vitest的results.json，普通Vite依赖缓存哈希不变。没有读取frontend环境文件（当时无此类文件），后端与浏览器使用显式隔离配置，未访问开发/生产数据。

Django销毁测试库后只余postgres/template0/template1；pg_ctl stop=0、status=3且无postmaster.pid，Vite均退出。最终只追加验证文档，未再修改已验收的测试/产品源码。未提交/推送，未启用GitHub Actions。

仍需单独验收：Nginx代理（安装后使用--nginx）、其他系统/浏览器完整矩阵、真实OS文件授权/外接盘、真实长片与声音/字体最终观感、原生/GPU内存及真实磁盘耗尽/崩溃。范围未因本轮通过而扩大。
