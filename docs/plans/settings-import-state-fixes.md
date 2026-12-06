# 设置导入状态修复（2026-12-06）

依据：`docs/reviews/code-review-incremental-2026-12-06.md` 的 F1/F2。

## 范围与约束

- F1：ProjectSettingsPage 接纳异步读取时，以当前元数据草稿和已保存基准计算冲突；保留草稿与现有显式刷新确认流程，不修改服务器 CAS 或添加交互步骤。
- F2：PersonalPanel 只消费一次当前导入事件，消费后由 SettingsPage 清除；重挂载以最新 settings 初始化，仅更新导入所选字段。
- 不修改后端、公开 HTTP、数据模型或工作区；既有审查证据保持原样。

## 执行与验证

1. 在隔离 Vite 缓存/HTTP 夹具中复现两项缺陷。
2. 修复两个状态生命周期，并在 settings-transfer 浏览器专项加入当前草稿竞态、已有草稿冲突、刷新失败恢复、导入后保存/切区返回的断言。
3. 执行相关浏览器专项、前端单测及生产构建、真实服务端设置导入场景；检查差异和依赖边界。
4. 在本文记录实际结果与限制，更新模块文档及架构入口。


## 验证结果

审查 F1/F2 均在本次修改前重现。原探针中编号相反：`F1 reproduced` 对应报告 F2（服务器 spectrum、界面 waveform）；`F2 reproduced` 对应报告 F1（旧代码发出本地名称和 revision=2，夹具接受覆盖）。[本次复现日志](settings-import-state-fixes/baseline.log) 无 pageerror/意外请求。使用原审查探针，仅将源码/依赖路径指向当前仓库、Vite 缓存改为新建临时目录；不修改原审查证据。本轮浏览器夹具不是数据库落库证明。

已完成：

- F1 以 `currentMetadata` 实例 ref 镜像当前草稿和基准；响应完成时计算冲突，继续保留草稿与既有显式刷新提示。
- F2 以稳定消费回调清除导入事件；不重建当前表单，不覆盖密码/未导入分组，之后重挂载采用最新保存设置。
- 复现报告中的旧 `project-settings.mjs:84` 失败，修正测试对参考 SRT 选择器的过时假设：继续要求无视频/弹窗、唯一可见文件控件必须为参考 SRT，并明确检查隐藏 JSON 入口；补齐 QC GET 夹具，没有删除后续断言。原失败的[日志摘录](settings-import-state-fixes/legacy-before.log)与修复后的[完整结果](settings-import-state-fixes/legacy-after.log)分别保留。

| 本次实际检查 | 结果 |
| --- | --- |
| `npm run test -- --run` | 84 文件、773/773 通过，含 pretest i18n 检查；[日志](settings-import-state-fixes/unit.log)。 |
| `npm run build` | i18n、TypeScript、生产构建通过，保留既有大 chunk 提示；[日志](settings-import-state-fixes/build.log)。 |
| `npm run test:settings-transfer` | 新增两项缺陷回归及原三种 scope 的检查全部通过，无页面异常/意外请求；[日志](settings-import-state-fixes/browser.log)。 |
| `npm run test:personal-settings-pending`、`npm run test:settings-response-races` | 保存中禁用/失败保稿/恢复，以及七组偏好响应竞态通过；[日志](settings-import-state-fixes/adjacent.log)。 |
| `npm run test:project-settings` | 原项目元数据、样式刷新冲突、归档、权限、重试和深链接流程全部通过；[日志](settings-import-state-fixes/legacy-after.log)。 |
| 真实服务端设置导入 | `test_transfer_personal`、`test_transfer_organization`、`test_transfer_project` **3/3 通过**，无失败/错误/跳过、无自动重试；[结果](settings-import-state-fixes/django-results.json)、[逐场退出](settings-import-state-fixes/scenario-results.jsonl)。 |
| 依赖检查 | 三个产品文件的模块 import 集合未变化；218 个前端生产文件/846 条静态相对导入边无环（含 type-only，未覆盖计算型动态导入）；[结果](settings-import-state-fixes/dependencies.json)。 |
| 差异检查 | `git diff --check` 与两个修改的浏览器脚本 `node --check` 通过。 |

新增浏览器断言明确验证：显示/两个关键帧开关/快捷键/鼠标偏好导入后再次保存，原页个人→组织→个人切换保留最新值，新导入仍可应用；名称与说明分别在 GET 前/在途编辑，远端同字段更新后保留本地草稿且保存不发送 PATCH，显式刷新核对后才能保存；刷新失败保留草稿，只有 revision/样式变化时允许正常保存。保留原选择性导入、语言失败恢复、未选草稿及窄屏断言。

浏览器专项分别使用新临时 Vite 缓存、`envFile:false`、loopback 与 HTTP 夹具。真实服务端命令：

```sh
.venv/bin/python scripts/run_isolated_regression.py --suite features \
  --entry test_transfer_personal --entry test_transfer_organization \
  --entry test_transfer_project \
  --pg-bin /Users/wezy/Documents/code/CueRelay/.local-dev/postgres-runtime/pgserver/pginstall/bin
```

该 runner 创建独立 PostgreSQL 集群，结束后只剩系统库，`stop=0`、`status=3`、无 postmaster PID，源码和默认 Vite 缓存检查均未变。见[运行元数据](settings-import-state-fixes/metadata.json)、[数据库清单](settings-import-state-fixes/databases-after.txt)、[停止日志](settings-import-state-fixes/stop.log)。未访问开发/生产数据库、私人媒体或真实 `.env`。

本轮仅改前端状态和相关测试/文档，未重复执行全量后端、69 个统一场景或其他无关专项；不能据此宣称覆盖所有并发交错和浏览器。没有新增模块/运行时依赖或发现需附带实施的架构重构。原审查报告和证据保持原样，未提交或推送。

状态：两项产品缺陷与相关旧测试欠账已修复，以上实际检查通过。

后续复审（同日）：原 F1/F2 复现路径通过，但确认 F1 的 `currentMetadata` 改动引入旧 GET 晚于 PATCH 成功返回时覆盖已保存表单的回归。原夹具释放时才读取最新项目，未覆盖在途旧快照。复现、revision 接纳门禁及补充回归见[独立补修记录](settings-import-save-race.md)；以上历史结果不能视为该交错已被当时的测试覆盖。
