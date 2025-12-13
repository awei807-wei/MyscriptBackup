# SillyTavern 预设转换器

将 SillyTavern (ST) 平台的预设文件转换为 VCPTavern 可用的格式。

## 功能特性

- ✅ 自动解析 ST 预设的 `prompts` 数组和 `prompt_order` 排序
- ✅ 智能映射到 VCP 的 `relative`（相对注入）和 `depth`（深度注入）规则类型
- ✅ 支持多种过滤选项（启用/禁用/可选）
- ✅ 保留原始禁用状态（`--set-disabled`）
- ✅ `{{LastMessage}}` 占位符智能处理（自动锚定到 `last_user`）
- ✅ 预设分析功能（`--analyze`）
- ✅ 交互式选择模式（`--interactive`）

## 安装

无需安装，直接使用 Node.js 运行：

```bash
node st-to-vcp-converter.js <输入文件.json> [输出文件.json] [选项]
```

## 使用方法

### 基本用法

```bash
# 转换预设（输出到默认位置）
node st-to-vcp-converter.js "Ny-Claude-Sigon-1.4.json"

# 指定输出文件
node st-to-vcp-converter.js input.json output.json

# 分析预设结构
node st-to-vcp-converter.js input.json --analyze
```

### 命令行选项

| 选项 | 说明 |
|------|------|
| `--help, -h` | 显示帮助信息 |
| `--verbose, -v` | 显示详细转换报告 |
| `--dry-run` | 仅显示转换结果，不写入文件 |
| `--analyze` | 分析预设结构，不进行转换 |
| `--include-disabled` | 包含明确禁用的 prompts |
| `--include-optional` | 包含可选的 prompts（`system_prompt=false`） |
| `--include-all` | 包含所有非空 prompts |
| `--interactive, -i` | 交互式选择要转换的 prompts |
| `--set-disabled` | 将原本禁用的 prompts 在 VCP 中也设为 disabled 状态 |

### 示例

```bash
# 包含所有禁用的 prompts，并保留禁用状态
node st-to-vcp-converter.js input.json --include-all --set-disabled

# 预览转换结果
node st-to-vcp-converter.js input.json --dry-run --verbose

# 交互式选择
node st-to-vcp-converter.js input.json -i
```

## 格式映射规则

### ST → VCP 规则类型映射

| ST 配置 | VCP 规则类型 | 说明 |
|---------|-------------|------|
| `injection_depth > 0` | `depth` | 深度注入，从消息列表末尾倒数 |
| 在 `chatHistory` 之前 | `relative` (after system) | 注入到 system 消息之后 |
| 在 `chatHistory` 之后 | `relative` (before last_user) | 注入到最后一条用户消息之前 |
| 包含 `{{LastMessage}}` | `relative` (after last_user) | 自动锚定到最后一条用户消息之后 |

### 智能占位符处理

以下占位符会被自动检测并锚定到 `last_user` 目标：

- `{{LastMessage}}`
- `{{LastUserMessage}}`
- `{{lastMessage}}`
- `{{lastUserMessage}}`

## 输出格式

转换后的 VCPTavern 预设结构：

```json
{
  "name": "预设名称",
  "description": "从SillyTavern预设转换而来",
  "rules": [
    {
      "id": "rule-xxx",
      "name": "规则名称",
      "enabled": true,
      "type": "relative",
      "target": "system",
      "position": "after",
      "content": {
        "role": "system",
        "content": "规则内容..."
      }
    }
  ],
  "_meta": {
    "source": "SillyTavern",
    "convertedAt": "2025-12-13T...",
    "originalPromptCount": 85,
    "convertedRuleCount": 76
  }
}
```

## 跳过的内容

以下类型的 prompts 会被自动跳过：

- `marker: true` 的占位符
- 空内容的 prompts
- 标记类型的 identifier（如 `chatHistory`、`worldInfoBefore` 等）

## 版本历史

### v1.2.0
- 新增 `{{LastMessage}}` 占位符智能处理
- 自动锚定到 `last_user` 目标

### v1.1.0
- 新增 `--set-disabled` 选项
- 新增 `--analyze` 预设分析功能
- 新增详细转换报告

### v1.0.0
- 初版发布
- 基本转换功能

## 相关项目

- [VCPToolBox](https://github.com/your-repo/VCPToolBox) - VCP 工具箱
- [VCPTavern](https://github.com/your-repo/VCPToolBox/tree/main/Plugin/VCPTavern) - 上下文注入器插件

## 许可证

MIT License