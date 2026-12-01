# Codex 体验增强与深度阅读套件 (Codex Enhancer Kit for macOS)

专为 macOS 上的 OpenAI Codex (ChatGPT 桌面端) 打造的高保真体验加固套件。
针对 **频繁自动升级** 进行了架构级解耦设计，代码与配置 100% 独立持久化于本目录（`/Users/coinupup/Documents/CodexEnhancer`）。

---

## 🚀 核心功能一览

### 1. 拖拽文件即引用本地绝对路径 (Core Feature)
- **精准拦截**：彻底接管 Codex 默认的“当作云端附件上传”逻辑，将 Finder 中的文件拖拽到输入框时光标处直接插入其本地物理绝对路径（如 `"/Users/coinupup/Documents/data.xlsx"`）。
- **空格自动转义**：包含空格的路径自动添加双引号，方便 Agent 命令行与脚本直接调用。
- **状态完美同步**：绕过 React 状态劫持，确保输入内容与受控状态完全一致。

### 2. 学术级 PDF 深度阅读引擎 (3300+ 行全功能移植)
- **单页视口独立高宽比计算**：彻底修复封面特种尺寸导致正文页高亮整体下移与横向漂移的缺陷，实现 **0 像素偏移贴合**。
- **多栏防串选与物理锚点吸附**：注入 `.endOfContent` 遮罩与 `document.caretRangeFromPoint` 物理点击锚点，消除段落划选到空白时跨栏全选雪崩。
- **视口居中等比平滑缩放**：以当前阅读行中点作为焦点等比缩放，彻底杜绝跳页与横向晃动。
- **文献链接跳转与“↩ 返回正文”胶囊**：解析 PDF 标注层，点击引用的 `[1]` 或 `Fig. 2` 平滑定位文末参考文献，右下角自动浮现返回胶囊，支持快捷键一键无缝回跳。

### 3. Office 三件套与数据表格本地离线速览
- **Excel (`.xlsx`, `.xls`)**：现代清爽浅色表格界面，支持多 Sheet 标签切换、单元格公式与范围查看、冻结表头与高亮查找。
- **Word (`.docx`)**：高保真排版呈现，纸张立体阴影，原地快速阅览。
- **PPT (`.pptx`)**：逐页幻灯片自适应画布绘制与方向键翻页。
- **CSV / TSV**：纯文本堆叠直接渲染为带行列标号（A, B, C... / 1, 2, 3...）的交互式网格。

### 4. 学术大图与交互增强
- **聊天视口大图 380px 限制**：防止长截图撑爆聊天区域。
- **Photoshop 级定点缩放漫游引擎**：光标定点 20%-1000% 无漂移缩放，`空格+左键拖拽` 或 `鼠标中键` 自由漫游。
- **文件药丸/路径右键菜单**：复制绝对路径、复制相对路径、在访达中显示 (Reveal in Finder)。
- **对话轮次导航器 (Turn Navigator)**：紧凑楼层导航，长对话平滑直达。

---

## 🛠️ 安装与使用指令

在终端中执行以下命令（纯 Python 标准库，零外部依赖）：

### 1. 检查状态
```bash
python3 /Users/coinupup/Documents/CodexEnhancer/codex_patch.py --check
```

### 2. 一键安装 / 升级后自愈恢复
```bash
python3 /Users/coinupup/Documents/CodexEnhancer/codex_patch.py --install
```
> [!TIP]
> 当 Codex 自动升级覆盖了客户端文件时，仅需重新运行一次上述 `--install` 命令，**0.5 秒** 即可重新接入并完成 macOS 重签名！

### 3. 一键还原官方原版
```bash
python3 /Users/coinupup/Documents/CodexEnhancer/codex_patch.py --restore
```
随时恢复 100% 纯净出厂状态。
