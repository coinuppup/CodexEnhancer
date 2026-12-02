# CodexEnhancer

在 Codex 桌面客户端的输入框旁查看回合速度、Token 用量、配额和上下文。悬停可预览，单击可固定。左侧箭头可将四项指标收成图标。

![Codex 输入框状态栏，依次显示速度、Token 与缓存、配额、上下文与轮次](docs/images/composer.png)

回答结束后，消息末尾会显示该回合的模型、输入、输出、缓存命中率和平均速度。

![一条回答末尾的回合统计](docs/images/reply.png)

## 启动

先安装 Codex 桌面客户端，并将本仓库完整下载、解压到一个固定位置。依赖资源已随仓库提供。

| 系统 | 如何打开 |
| --- | --- |
| macOS | 双击 `launch.command` 或 `CodexEnhancer (Debug).app`。日常可把启动器的替身放到桌面。脚本可使用 Codex 自带的 Node.js；找不到可用运行时时，安装 Node.js 22.13 或更高版本。 |
| Windows | 安装 Node.js 22.13 或更高版本，正常退出已有 Codex 进程，再双击 `launch.cmd`。自定义安装可用 `CE_CODEX_EXE` 指定桌面程序。 |

打开聊天后，指标会自动挂载。Mac 上若提示“退出并重新连接”，请先等当前任务结束再确认。以后开启增强功能时，仍从同一启动器进入。

## 四张卡片

| 速度 | Token 与缓存 |
| --- | --- |
| 查看最近回合、会话均速、峰值，以及日志记录的首个 Token 耗时。回合速度包含工具执行和等待。 | 查看缓存读取、未命中输入和输出，点“查看用量统计”可按日期或模型查看用量。 |
| <img src="docs/images/speed.png" width="323" alt="回合速度卡片实测"> | <img src="docs/images/tokens.png" width="323" alt="Token 与缓存卡片实测"> |

| 配额 | 上下文 |
| --- | --- |
| 按账户实际提供的窗口显示剩余额度、预计耗尽时间及重置时间；有重置卡时可查看张数和到期日。 | 查看窗口占用、轮次与步骤、构成估算和趋势。从底部进入仪表盘、切换语言或设置显示偏好。 |
| <img src="docs/images/quota.png" width="323" alt="配额与重置卡实测"> | <img src="docs/images/context.png" width="323" alt="上下文窗口卡片实测"> |

截图取自 macOS 上的实际 Codex 对话，部分账户数值和日期已遮盖。Windows 启动路径已通过自动化测试，桌面界面尚待 Windows 实机验证。

仪表盘在对话侧栏内提供会话、全局洞察、日周活动和模型用量视图。本地 PDF 引用旁的“增强阅读”支持跳到对应页；阅读器也支持表格和常见 Office 文档。

卡片布局、配额预测和用量图表参考 [AGY Context Dashboard](https://github.com/wycocoyu/agy-context-dashboard)。[组件许可](assets/agy/LICENSE)
