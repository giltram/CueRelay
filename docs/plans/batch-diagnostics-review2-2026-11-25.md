# 第二轮批量诊断修复

基于当前脏工作树直接修改，不提交。原基线 1e4be31，前一轮证据保持原路径和哈希；本轮证据写入 docs/experiments/batch-diagnostics-review2-2026-11-25/。

1. 真实转换以 raw + projectCueText 可见文本定位敏感范围，排序合并后低复杂度查询。每个修改行保留安全标记；涉及敏感区的样本两侧同时隐藏，未抽样行也影响批次参数。
2. 新存储批次标记安全投影版本 2。无版本的旧 replace_all 保守隐藏参数和两侧文本，保持 ID、方向、计数、上下文及样本 ID；迁移/纠正后只写一次。普通 v1 事件不变。
3. 补纯转换、真实历史/导出与真实 IndexedDB 回归，直接统计 IDBCursor.update，验证账号 fence 和组织过滤。
4. 冻结修复前源码，Node 256/512/1024 密集匹配交替测量；正式无插桩生产 5000 行/5000 参考/4× CPU，基线与修复版交替五轮。
5. 执行全 src/build 测试、类型、生产构建、Chrome batch/diagnostics/search/history 回归；报告实际结果和未覆盖边界。

已完成：五项修复、596 项测试、类型/构建、Chrome 专项及两组生产五轮对照。最终使用无其它回归重叠的 clean 五轮：平移最大 70.18 ms，替换中位数改善 119.11 ms。既有 workspace-history 离页超时另列，未扩大修复。完整证据见同名 experiments 报告。
