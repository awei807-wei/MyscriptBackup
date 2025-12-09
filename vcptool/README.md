# 记忆检索诊断器 (RAG Debug CLI)

VCPToolBox RAG 系统的独立调试工具，用于测试和诊断 RAGDiaryPlugin 的各个子模块。

## 功能特性

- **RAG 完整召回测试** - 模拟完整的 RAG 检索流程
- **向量搜索测试** - 测试语义搜索功能
- **文本匹配测试** - 关键词搜索功能
- **Embedding 生成测试** - 测试向量生成
- **语义组检测** - 测试语义组配置和激活
- **时间表达式解析** - 测试时间感知功能
- **TagBoost 增强** - 测试标签增强功能
- **系统统计** - 查看数据库和索引状态

## 依赖环境

此脚本需要在 VCPToolBox 项目环境中运行，依赖以下模块：

- `KnowledgeBaseManager.js` - 知识库管理器
- `SemanticGroupManager.js` - 语义组管理器
- `EmbeddingUtils.js` - 向量生成工具
- `timeExpressions.config.js` - 时间表达式配置
- `dotenv` - 环境变量加载

## 环境变量配置

需要在项目根目录的 `config.env` 文件中配置：

```env
API_Key=sk-xxxxxxxxxxxxxxxx
API_URL=https://api.openai.com
WhitelistEmbeddingModel=text-embedding-3-small
VECTORDB_DIMENSION=1536
```

## 命令列表

### RAG 完整召回测试（推荐）

```bash
node rag-debug-cli.js rag <query> --diary <name> [options]
```

**参数：**
- `--diary <name>` - 指定日记本（必需）
- `--k <num>` - 返回结果数（默认: 5）
- `--group` - 启用语义组增强
- `--time` - 启用时间感知
- `--tagBoost <0-1>` - TagMemo 增强因子（默认: 0）

**示例：**
```bash
node rag-debug-cli.js rag "RAG系统优化" --diary "代码" --k 10 --group
node rag-debug-cli.js rag "昨天的会议记录" --diary "工作" --group --time
```

### 向量搜索测试

```bash
node rag-debug-cli.js search <query> [options]
```

**参数：**
- `--diary <name>` - 指定日记本（可选）
- `--k <num>` - 返回结果数（默认: 5）
- `--tagBoost <0-1>` - TagMemo 增强因子（默认: 0）

**示例：**
```bash
node rag-debug-cli.js search "今天的工作计划" --k 10
node rag-debug-cli.js search "JavaScript" --diary "代码" --tagBoost 0.5
```

### 文本匹配测试

```bash
node rag-debug-cli.js match <keyword> [options]
```

**参数：**
- `--diary <name>` - 指定日记本（可选）
- `--limit <num>` - 返回结果数（默认: 20）
- `--full` - 显示完整内容（默认截断到300字符）

**示例：**
```bash
node rag-debug-cli.js match "VCPToolBox" --limit 5
node rag-debug-cli.js match "RAG" --diary "代码" --full
```

### Embedding 生成测试

```bash
node rag-debug-cli.js embedding <text>
```

**示例：**
```bash
node rag-debug-cli.js embedding "测试文本"
```

### 日记本向量测试

```bash
node rag-debug-cli.js diary-vector <name>
```

**示例：**
```bash
node rag-debug-cli.js diary-vector "代码"
```

### 标签搜索测试

```bash
node rag-debug-cli.js tag-search <query> [--k <num>]
```

**示例：**
```bash
node rag-debug-cli.js tag-search "JavaScript" --k 15
```

### TagBoost 增强测试

```bash
node rag-debug-cli.js tag-boost <query> [--boost <0-1>]
```

**示例：**
```bash
node rag-debug-cli.js tag-boost "JavaScript编程" --boost 0.5
```

### 语义组测试

```bash
node rag-debug-cli.js semantic-groups [--query <text>]
```

**示例：**
```bash
node rag-debug-cli.js semantic-groups
node rag-debug-cli.js semantic-groups --query "代码优化"
```

### 时间表达式解析测试

```bash
node rag-debug-cli.js time-parse <expression>
```

**示例：**
```bash
node rag-debug-cli.js time-parse "三天前"
node rag-debug-cli.js time-parse "上周"
node rag-debug-cli.js time-parse "yesterday"
```

### 配置检查

```bash
node rag-debug-cli.js config-check
```

### 系统统计

```bash
node rag-debug-cli.js stats
```

## 输出说明

### RAG 召回结果

召回结果会按来源文件分组显示，并标注：

- **【完整日记】** - 该文件只有一个 chunk，表示是完整的短日记
- **【片段日记 - 共X块】** - 该文件被分割成多个 chunk，表示是长文档的片段
- **【片段 x/y】** - 当前召回的是第 x 个片段，共 y 个片段

### 相似度分数

- 分数范围：0.0 ~ 1.0
- 分数越高表示语义相似度越高
- 一般 > 0.7 表示高度相关

## 注意事项

1. 此脚本需要在 VCPToolBox 项目的 `Plugin/RAGDiaryPlugin/` 目录下运行
2. 首次运行需要确保数据库已初始化（运行过 VCPToolBox 主程序）
3. 需要配置有效的 API Key 才能使用 Embedding 相关功能

## 版本历史

- **v1.0** - 初始版本，包含基础调试功能
- 中文名：记忆检索诊断器

## 相关项目

- [VCPToolBox](https://github.com/awei807-wei/VCPToolBox) - 主项目