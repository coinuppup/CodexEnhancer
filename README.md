# CodexEnhancer

在 Codex 桌面客户端的对话里查看速度、Token、配额和上下文，点开指标即可查看详情。

## 安装与启动

1. 安装 Codex 桌面客户端。[下载 Codex](https://openai.com/codex/)
2. 下载本项目的 ZIP，完整解压到固定文件夹。阅读器和图表资源已随仓库提供。[下载最新版](https://github.com/coinuppup/CodexEnhancer/archive/refs/heads/master.zip)
3. 按系统启动，然后打开一个对话。已有用量记录时，输入框旁会显示指标。

| 系统 | 启动方式 |
| --- | --- |
| macOS | 双击 `launch.command` 或 `CodexEnhancer (Debug).app`。日常使用可将启动器替身放在桌面。若提示“退出并重新连接”，先等当前任务结束再确认。启动器可以使用 Codex 自带的 Node.js；若提示缺少运行时，请安装 Node.js 22.13 或更高版本。 |
| Windows | 安装 Node.js 22.13 或更高版本，正常退出已有 Codex 进程，再双击 `launch.cmd`。自定义安装位置可通过 `CE_CODEX_EXE` 指定。 |

启动器调用已安装的官方 Codex，通过本机回环连接在当前窗口挂载增强功能。官方应用的安装文件和签名保持原样，项目也不重新打包 Codex。

## 功能展示

**拖入对话**时，把右侧「已更改的文件」或「所有文件」里的文件名直接拖到输入框，即可插入对应的原生文件引用。顶部已打开的本地文件标签也支持。把左侧其他本地对话的标题拖到同一位置，即可插入可识别的对话引用。松开后可以继续编辑，再自行发送。来自 Finder、资源管理器的系统文件拖放仍由客户端处理。交互参考 [Codex-Pro-Launcher](https://github.com/coinuppup/Codex-Pro-Launcher)。

**输入框状态栏**按顺序显示回合速度、Token 与缓存命中率、剩余配额、上下文占比与轮次。悬停预览，单击固定。侧栏挤窄输入框时，指标自动收成图标。空间只够一个按钮时保留上下文入口。底栏完全被原生控件占用时，可从上一行的小按钮打开仪表盘。拉宽会恢复原来的显示偏好。

![输入框中的四项状态指标](docs/images/composer.png)

**回答末尾的统计行**保留该回合的模型、输入、输出、缓存命中率和平均速度，便于对照不同回答。

![回答末尾的回合统计行](docs/images/reply.png)

| 速度 | Token 与缓存 |
| --- | --- |
| 查看最近回合、会话均速、峰值和首个 Token 耗时。回合速度包含工具执行和等待时间。 | 查看缓存读取、未命中输入和输出。点“查看用量统计”可按日期或模型查看用量。 |
| <img src="docs/images/speed.png" width="323" alt="速度卡片"> | <img src="docs/images/tokens.png" width="323" alt="Token 与缓存卡片"> |

| 配额 | 上下文 |
| --- | --- |
| 按账户提供的窗口展示剩余额度、预计耗尽时间和重置时间。有重置卡时可查看可用张数和到期日。 | 查看窗口占用、轮次与步骤、构成估算和趋势。卡片底部提供仪表盘、全局语言和显示设置。 |
| <img src="docs/images/quota.png" width="323" alt="配额与重置卡"> | <img src="docs/images/context.png" width="323" alt="上下文窗口与趋势"> |

**对话侧栏**提供会话详情、全局洞察、日周活动和模型用量视图。**增强阅读**可从本地 PDF 引用跳到对应页，也支持表格和常见 Office 文档。

以上为 macOS 实机截图，部分账户数值和日期已遮盖。Windows 启动路径已通过自动化测试，桌面展示待实机验证。卡片、配额预测和图表参考 [AGY Context Dashboard](https://github.com/wycocoyu/agy-context-dashboard)。[组件许可](assets/agy/LICENSE)
