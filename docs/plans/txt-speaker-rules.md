# TXT 填轴说话人映射

## 已确认行为（2026-12-03）

- 组织管理员/dev 维护组织规则，所有项目成员可维护项目规则；归档项目只读。
- 创建项目时复制组织规则；之后组织和项目互不传播，既有项目默认空配置。
- 每条规则包含一组角色别名和目标样式名称，按项目样式名称精确匹配；缺少样式/未知前缀提示配置，不自动导入或创建样式。
- 行首别名识别忽略大小写和冒号两侧/行首空白，支持中英文冒号；冒号必需。
- 一行拆成多条字幕沿用该行角色；无前缀行使用 Default，不继承上一行。括号旁白/译者注正常填入。
- 不同角色的跨行选区拒绝；同一角色可跨行。正文去除选区中的完整前缀，TXT 原文保留。
- 配置只影响后续填入，正文和样式同一步撤销；QC Default 检查不在本次范围。

## 模块和实施顺序

1. contracts 定义规则、来源前缀删除范围及恢复投影；subtitle-model 负责按来源行解析和生成候选。
2. organizations 拥有纯规则校验和组织 CAS；projects 拥有创建时复制及独立项目 CAS；http_api 仅适配。
3. speaker-rules-ui 复用同一简洁表单，由 App 插槽/ProjectSettingsPage 组合；工作区使用项目规则，不读取设置 UI。
4. 既有项目观察通道单调接纳规则版本，不接纳远端字幕。规则在异步 ASS 校验期间变化时拒绝迟到结果。
5. 单元、权限/继承/冲突、恢复和浏览器端到端回归；迁移检查、类型/国际化/构建与依赖检查。

## 验证记录

- 前端全套单元：`npm run test -- --run --exclude 'platform-tests/**'`，76 文件 700 项通过。后续 Unicode/表单可访问性调整后，类型检查、构建和相关55项单元再次通过。
- 后端：隔离 Docker PostgreSQL 16（独立随机 loopback 端口），`projects organizations http_api.test_identity` 117项通过；新增历史升级及 Unicode 校验后 `projects.test_speaker_rules` 8项通过。数据库测试均自动创建/销毁独立 test DB，不读取 .env，不写开发库。
- `BROWSER_TEST_CHANNEL=bundled npm run test:txt-speaker-rules` 通过：组织/项目权限与独立规则、冲突保留输入、桌面/390px、前缀兼容及去除、拆句角色、正文/样式撤销重做、跨角色拒绝、旁白 Default、补充来宾及新规则观察、同角色跨行、校验中改规则拒绝迟到候选、IndexedDB 显式恢复。截图已逐张检查。产物：`/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-txt-speaker-rules-WaTYL7/`。
- `BROWSER_TEST_CHANNEL=bundled npm run test:txt-filling` 原有完整专项通过并正常退出。产物：同临时根目录 `cuerelay-txt-filling-TQGLMS/`。
- `npm run build`（含 i18n/typecheck）、`makemigrations --check --dry-run`、`git diff --check` 通过。静态本地导入扫描：前端195模块/785边，后端62模块/158边，无环；设置UI不依赖工作区内部。
- 浏览器初次尝试暴露测试夹具缺少权限端点和测试未点击既有「恢复草稿」；均修正测试准备。项目 style 下拉框补充明确 aria-label，避免 option 文本混入标签匹配。Chrome147在关闭阶段停滞，已停止仅本次测试的两个 Node 进程，最终两项专项改用仓库 bundled Chromium，均 exit=0。失败运行不计通过。

## 启用边界

新增 `organizations.0004` 与 `projects.0006`；只添加独立规则/版本字段，保留已有字幕、样式和项目 revision。迁移已在隔离库验证；本次没有迁移开发数据库或重启开发服务。部署时先运行 Django migrate，再启动新版后端/刷新前端。
本地工作区没有项目规则，继续保留原文填入行为。别名只支持字母/数字/组合标记/下划线/连字符，必须带中英文冒号；不支持正则或省略冒号。样式名称精确匹配，改名后需相应更新规则，缺失时填入明确拒绝。
