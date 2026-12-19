# 自动打空轴实验入口

- 个人账号偏好 show_auto_timing 默认 false，新增迁移保留其它设置和 updated_at；严格布尔、部分更新沿用本人设置API。
- 个人「显示设置」增加实验功能复选框，沿用保存按钮与App字段版本保护。实验开关不纳入v1设置文件分组，导入显示配置不启用实验功能。
- App显式传给工作区；关闭时入口和候选提示隐藏，检测Worker取消；原检测/应用/保存算法不变。
- 验证默认/启停/刷新/失败保持/账号隔离、迁移、现有设置并发、类型/构建及依赖边界；保留当前未提交改动，不提交。

## 已完成与验证

- 默认隐藏入口及候选提示；个人显示设置以单个复选框明确标注实验功能，并提示分段需要人工调整。设置保存、跨页刷新、账号隔离和旧GET字段保护沿用现有流程，不新增本地Storage或额外保存按钮。
- 0010迁移默认关闭且保留其它设置和updated_at；后端严格bool、验证失败整份不写、独立部分PATCH测试已执行。未迁移开发/生产数据库。
- 前端88文件803项通过；`npm run build`（含双语资源校验和tsc）通过。10项独立Benchmark测试归Node test运行器，Vite排除benchmark目录，修复整套Vitest误收集问题。
- 后端隔离完整回归320项：319通过、1项既有Nginx代理测试因未配置NGINX_BINARY跳过，无失败/错误；`check`、`makemigrations --check --dry-run`通过。临时集群已停止、测试库销毁，无postmaster PID。证据在本机临时目录，不进版本控制。
- 浏览器专项9项检查通过：默认隐藏、实验标签、失败保留、保存刷新、入口显示、关闭终止Worker且不改字幕、旧GET不覆盖新保存、关闭隐藏、账号隔离；pageerror=0。截图检查确认沿用现有显示设置布局。Worker为明确生命周期替身，非真实推理验证。
- 同步旧快捷键测试中的失效断言：循环试听加入后Shift+Space已允许覆盖，改为确实非法的Shift+Escape，产品快捷键行为未更改。

复跑：根目录 `node frontend/browser-tests/auto-timing-preference.mjs`；`cd frontend && npm test -- --run && npm run build`；后端沿用 `scripts/run_isolated_regression.py --suite backend --pg-bin <本机PostgreSQL bin>` 的一次性集群。无无关架构重构，未提交或推送。部署需先执行新增迁移。
