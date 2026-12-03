# TXT 角色样式映射设置

`SpeakerRulesSettings` 接收 request、organizationId、可选 projectId/styles、enabled/editable。
组织表单通过 App → SettingsPage 的 ReactNode 插槽组合，项目表单由 ProjectSettingsPage 组合。
组织管理员/dev 可写组织规则；活动项目的所有成员可写项目规则。后端独立重查权限。

每行是一组角色别名和精确目标样式名称。别名原始逗号输入只在保存时解析，项目目标使用现有样式下拉框；组织目标输入名称，缺失的项目样式保留并明确显示。无新建样式/模板导入副作用。

表单使用单组列标题「角色别名 / 目标样式」，窄屏同样保持每行对应关系；输入和删除按钮保留带行号的无障碍名称。

组织目标样式在失焦后通过 `use-organization-style-names → project-data/styles-api.templateApi` 重新读取组织样式名称，按去除两侧空白后的完整名称精确匹配。缺失时在对应输入下提示并通过 aria-describedby 关联，不阻止保存；空名称、正在输入、读取失败/过期或禁用时不报缺失。查询与规则保存独立，项目设置不读取组织样式库。组织/权限/生命周期变化隔离迟到查询，无轮询或样式副作用。

保存时忽略别名和样式均为空（含纯空白）的行，成功后从表单移除；仅填写一项的行仍提交后端校验，失败时保留全部输入。

只依赖 contracts、project-data 的 speaker-rules-api/styles-api 和 i18n；不读取工作区、样式 UI 内部或字幕草稿。
规则采用独立 version CAS；保存失败保留输入，明确重新加载才丢弃规则草稿。请求中禁用编辑，生命周期/权限变化隔离迟到响应。
工作区通过既有项目观察通道取得新规则，仅影响后续填入。测试：browser-tests/txt-speaker-rules.mjs。
