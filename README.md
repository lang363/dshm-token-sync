# dshm-token-sync

把 DSH「上下文洞察」中的每日 Token 和会话汇总同步到你自己的 GitHub 私有用量看板。公开仓库 [lang363/dshm-token-sync](https://github.com/lang363/dshm-token-sync) 只分发插件代码，**不是上传目标**。每个人的看板仓库必须另外建立，并始终保持私有。

## 安装前

- **DSH Host：**此包面向 DSH `0.2.3-alpha.3`，声明运行时 Node.js `>=22`（DSHM 使用内置运行时）。Host 需能加载 bundle 和 Web 设置面板并提供本机凭证服务，还需启用「上下文洞察」。插件使用 `dsh-context` `0.90.0` 的跨会话总览接口；先确认该 Host 能打开「所有会话」总览并完成历史覆盖。其他版本或其他客户端未验证。
- **私有看板：**先准备一个有初始提交、在个人 GitHub 账号名下（不是组织）的私有仓库，例如 `your-account/your-private-dashboard`。其默认分支须已部署能读取 `usage/<device-id>/<date>.json`（`schema: 2`、`source: "dsh-context/overview-days"`）的看板渲染器和工作流，且 GitHub Actions 可以运行并更新看板。建议先在私有库手动跑一次工作流。空仓库不会自行生成看板。带有「搭建私有看板」入口的新版可以下载空白模板；`v0.1.0` 不含该入口。请解压并把内容提交到私有仓库默认分支的根目录，确认隐藏的 `.github/workflows/dashboard.yml` 一同提交，然后在 **Actions → Token 用量热力图 → Run workflow** 运行一次。已有可用看板不必安装模板。

## 接入

1. 在真正运行模型、保存会话的**目标 Host** 安装一次。如果多个设备只是访问同一个远程 Host，不要重复安装；如果各自运行模型，才分别安装。不要在多个 Host 之间复用本机状态或匿名设备 ID，也不要在已有采集器正常运行时再启动一个。
2. 在鸿蒙 DSHM，从 **设置 → 插件 → 安装插件** 使用 `github:lang363/dshm-token-sync#v0.2.0`，或使用该 Host 支持的 URL 形式 `https://github.com/lang363/dshm-token-sync#v0.2.0`（此标签的安装尚未实机验证）。如安装器不支持相应格式或标签，请勿用私有看板仓库、工作区目录或归档代替来源。安装后启用 bundle，完全退出并重启 Host；只刷新网页不会重启 Host。
3. 在 GitHub 创建 **fine-grained personal access token**：资源所有者选你自己，仓库范围**只**选你的私有看板，仓库权限仅授 **Contents: Read and write**（保留默认的 Metadata 只读），并设置到期时间。为每台 Host 分别创建令牌，便于独立吊销。不需要给令牌授予 Actions 或 Workflows 写权限。
4. 从目标 Host **本机**的所有者会话打开 **设置 → GitHub 用量同步**，填写私有看板的 `owner/repo`、设备名和该令牌，再点击 **连接并开启**。插件核验目标是否为私有个人仓库、读取它实际的默认分支，不要求分支名为 `main`。首次连接成功后，目标仓库保存在本机且不可通过连接设置替换；后续可换令牌或设备名，暂停也不会解除绑定。不要在 Remote、局域网页、聊天、配置文件、GitHub 提交或 Actions Secrets 里填写令牌；插件使用 Host 凭证服务，不使用 GitHub 登录 OAuth。
5. 同步成功后，在你的私有仓库默认分支检查 `usage/<device-id>/<date>.json`。看板由该私有仓库的工作流生成，可能晚于上传。历史覆盖尚未完成、Host 离线或校验失败时，没有新快照不代表零用量。同一份历史如果分别出现在多个 Host，不会跨 Host 去重。

## 数据与暂停

新 Host 在首次配对成功前不会上传；已配对 Host 重启后会保留目标和启用状态。启用后，Host 运行时约每 5 分钟检查一次，也可用 **立即同步**。**暂停同步**会停止后续自动同步，不会删除 GitHub 已接收的快照。需要收回权限时，可在 GitHub 吊销对应 Host 的令牌。仓库提交历史可能保留已上传的数据。

插件只提交按日汇总，包括匿名设备 ID、设备名、日期、更新时间、Token 用量、会话计数及格式标识，不提交对话正文、会话 ID、文件路径或凭证。请勿在设备名里填写敏感信息；统计也不等同于账单。

**验证范围：**离线构建和模拟 GitHub 测试不能代替实机验证。公开标签安装、重启后设置页加载、真实令牌上传、现有设备迁移和 Actions 渲染均需另外验证。
