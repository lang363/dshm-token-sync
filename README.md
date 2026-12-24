# dshm-token-sync

适配 DSH `0.3.0-rc.4`（`engines.dsh: ^0.3.0-rc.4`）。

把 **dsh-cost-meter 账本**里的每日 Token 汇总同步到个人私有 GitHub 看板。

- **登录**：GitHub 设备码（OAuth Device Flow），不再手动创建 PAT。
- **部署**：自动创建私有仓库，写入 SVG 渲染器与 Actions 工作流，并开启同步。
- **管理**：同步阶段、每轮上传/待同步/冲突计数、看板设备、暂停/恢复、退出登录。

**一步到位**：登录后直接点「一键部署看板并开启同步」（默认仓库 `账号/dshm-token-dashboard`，设备名默认「DSHM 设备」）；已接入后点「一键同步」立即上传，平时每 5 分钟自动同步。需要改仓库或设备名时点「自定义设置」。

安装后重启 Host，在 **设置 → GitHub 用量同步** 操作。核心权限：`repo` 与 `workflow`；也可改用只授权目标仓库 Contents 读写的细粒度令牌。

只上传每日 Token 用量与会话计数，不上传对话。

## 数据来源

直接读取 `$DSH_HOME/storages/cost-meter/ledger.json` 的 `days` 聚合：

- Token = `input + output + cacheRead + cacheWrite`（与 cost-meter 界面一致，`reasoning` 已包含在输出中，不重复计算）。
- 会话数 = 当日 `sessions` 数组长度。
- 模型调用统计 = 当日 `byProviderModel` 的 `provider:model` 聚合（调用次数、Token、费用），看板会生成「模型调用统计」表。
- 账本缺失或格式异常时停止上传并提示，不会用其他来源顶替。
