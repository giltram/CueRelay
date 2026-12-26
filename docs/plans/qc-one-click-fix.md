# QC 一键修复

## 范围与计划

1. 扩展共享规则及旧配置兼容：多余换行默认关闭，保留原开关、阈值、配置版本和字幕 revision；组织/项目设置及 v1 设置文件复用原链路。
2. subtitle-qc 纯检查输出精确证据；纯修复模块基于有效报告规划正文编辑，预估与应用共用结果，不依赖工作区。
3. 工作区编排校验完整候选、复查快照/账号项目/规则术语/权限门禁，接纳一次历史并在原阶段重查；不自动导出或保存。
4. QC 面板提供单项清理、按类型批量、同写法同译名术语替换；只列当前有效命中，全文含隐藏和未展示问题。双语文档与针对性回归同步。

## 关键决定

- 直接复用 qcText 的 UTF-16 投影；对可见字符分别编辑，跨标签保留原格式，不按 source start/end 整段删除。
- 混合空格命中中，普通清理只处理 U+0020。连续普通空格分段压缩，特殊空格隔断；只有显式选择特殊空格才移除边缘特殊空格、将命中的特殊/混合连续空格压为一个普通空格。`\h` 永远隔断和保护。
- Tab 先转一个普通空格，再组合本批选择且已启用的首尾/连续普通空格清理；其它规则不在替换后重新匹配，避免级联。
- 术语仅采用完整术语快照中明确且唯一的推荐译名；拒绝标签、反斜杠和换行注入。同写法全部替换独立于批量清理。
- 迟到的检查/格式校验响应必须同时核对上下文代次与报告身份。正文修复保留时间草稿、选区及视频位置。

## 验证

实际完成：纯检查/修复规划保持独立；七类清理、术语、规则兼容、QC内单项/批量、权威校验后单步历史、原阶段自动重查已接入。组织0008/项目0010只补缺失开关；没有运行开发/生产库迁移，没有提交或推送。实施前 git status 为空。

| 实际执行 | 结果与证据 |
| --- | --- |
| `npm --prefix frontend run test -- --run` | 93文件、881测试全部通过；含新增20项纯规划测试及原边界测试 |
| `npm --prefix frontend run build` | i18n 1262项、TypeScript、Vite生产构建通过；仍有原主包超过500kB提示，无新增运行时依赖 |
| `.venv/bin/python scripts/run_isolated_regression.py --suite backend --pg-bin /private/tmp/cuerelay-regression-tools/postgres/bin --nginx /private/tmp/cuerelay-regression-tools/nginx/sbin/nginx` | 340/340通过、0skip，Django check / makemigrations --check通过；`/private/tmp/cuerelay-aux-media-failures-backend-chromium-ytq3pzpg` |
| 同runner `--suite full --entry test_qc_fixes_workspace --entry test_qc_rules --entry test_qc_rules_races --pg-bin /private/tmp/cuerelay-regression-tools/postgres/bin` | 最终3/3通过，真实 HTTP/会话/CSRF/codec/数据库，手动保存前后独立GET、刷新与最终ORM核对；`/private/tmp/cuerelay-aux-media-failures-full-chromium-k19uq12s` |
| `QC_FIXES_URL=http://127.0.0.1:5338 node frontend/browser-tests/qc-fixes.mjs` | 最终24个检查点全部通过，155行含隐藏/未展示命中、预估/应用一致、7类单项、联动草稿/历史、精确术语、过期响应/权限/账号/规则/术语/重入、ASS/SRT原阶段与手动下载、格式失败、门禁和英文390px键盘；`/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-txt-filling-8W6IF2`，已实际查看截图 |
| `SUBTITLE_QC_URL=http://127.0.0.1:5338 node frontend/browser-tests/subtitle-qc.mjs` | 原有9项检查点全部通过，定位/只读/备份/错误阻断/警告继续/失败检查/5000问题/窄屏；`/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-subtitle-qc-CN6XGt` |
| `.venv/bin/python -m unittest scripts.test_regression_selection scripts.test_feature_regression` | 4项通过，75统一场景与25专项一一对应；新增入口已纳入full/features与专项清单；之后单独复跑feature inventory的3项也通过 |
| 生产TS/TSX静态相对import图检查、QC模块边界测试、`git diff --check` | 237模块未发现循环；QC仍仅依赖同模块/contracts/subtitle-model；差异空白检查通过 |

测试服务均仅回环；前端使用envFile:false及独立临时Vite缓存，后端一次性PostgreSQL不读取.env、不借用开发库。数据库已销毁、进程已停止。并行Vitest写入既有开发缓存使部分runner的default_cache_unchanged为false，不是源文件/业务数据改动；最终定向runner的source_unchanged为true。

## 保守边界与未验证项

- 只有当前有效报告中已启用规则实际命中的正文会改变。普通空格与特殊空格分开；原规则和阈值不因界面默认选择而改变。
- 同写法多个不同推荐译名、没有明确译名、危险标签/反斜杠/控制换行/硬空格术语匹配、替换类重叠冲突不自动替换。删除后会拼成新ASS语法的整行也跳过并提示。标签原文与非目标字段保持。
- 预估可保守跳过局部不安全命中；权威完整格式校验失败则整次不接纳，不部分写历史或丢草稿。已有codec拒绝正文实际控制换行/Tab；修复可清除命中的非法字符，但若仍保留内部实际控制换行等非法内容，则明确拒绝整次候选，不擅自编码正常换行或放宽codec。
- 未运行完整75场景/25专项all套件，也未运行Firefox/WebKit、真实OS辅助技术、真实长片或5000行清理压力测试。已有5000问题检查回归不作为5000行修复性能证据。
- 未发现本次新增循环或反向业务依赖，无需追加无关架构重构。
