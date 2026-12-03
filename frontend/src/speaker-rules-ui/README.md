# TXT 角色样式映射设置

`SpeakerRulesSettings` 接收 request、organizationId、可选 projectId/styles、enabled/editable。
组织表单通过 App → SettingsPage 的 ReactNode 插槽组合，项目表单由 ProjectSettingsPage 组合。
组织管理员/dev 可写组织规则；活动项目的所有成员可写项目规则。后端独立重查权限。

每行是一组角色别名和精确目标样式名称。别名原始逗号输入只在保存时解析，项目目标使用现有样式下拉框；组织目标输入名称，缺失的项目样式保留并明确显示。无新建样式/模板导入副作用。

只依赖 contracts、project-data/speaker-rules-api 和 i18n；不读取工作区或字幕草稿。
规则采用独立 version CAS；保存失败保留输入，明确重新加载才丢弃规则草稿。请求中禁用编辑，生命周期/权限变化隔离迟到响应。
工作区通过既有项目观察通道取得新规则，仅影响后续填入。测试：browser-tests/txt-speaker-rules.mjs。
