# 页面布局与顶栏提示

`PageLayout` 是共享页面容器，接收 main 的原生属性/ref，以及 title、actions、navigation 插槽。所有完整页面共用固定 44px 顶栏；消息区可在栏内滚动，消息出现、更新或消失不会增加页面高度。窄屏工具栏允许横向滚动，控件不换行撑高顶栏。

`HeaderNotice` 通过 React context/portal 将声明处的提示渲染到所属 PageLayout 的顶栏，默认 role=status，错误可指定 role=alert。消息文本、状态、重试动作及生命周期仍由调用模块持有；不建立全局消息队列、定时器或业务状态。隐藏保留的工作区拥有独立目标，不会向其他页面发布旧提示。组件必须位于 PageLayout 内；弹窗的表单校验/确认仍留在弹窗内，保证 dialog 的可访问性和焦点边界。

依赖：React / ReactDOM。页面、账号、项目、工作区、样式及诊断展示组件可向下依赖此模块；此模块不读取路由、业务数据或网络。

浏览器验证：`frontend/browser-tests/compact-layout.mjs`。

`Modal.tsx` 拥有所有页面共用的原生 dialog 展示、焦点约束 / 恢复、Escape 与文件 input cancel 边界。2026-11-07 从 account-ui 原样下移，账号 / 项目 / 样式 / 工作区均显式依赖 page-ui；不读取业务状态，调用者通过 onClose / showCloseButton 控制可关闭性；可选 initialFocusSelector 在 showModal 后聚焦弹窗内部指定元素（时间调整默认偏移输入），省略时沿用浏览器原生初始焦点。此所有权避免新增粘贴覆盖弹窗使 workspace-ui 反向依赖 account-ui。

## 中英文展示边界（2026-11-15）

ExportDiagnostics 展示控件归本模块，向下调用 diagnostics/export；诊断数据层不依赖 i18n。Modal 标题/关闭按钮可翻译，但挂载与焦点恢复 effect 不依赖标题。共享布局允许表单按钮、标题和说明换行；紧凑工作区顶栏按既有所有权横向滚动。完整维护/语言验收流程见 [国际化文档](../../../docs/internationalization.md)。
