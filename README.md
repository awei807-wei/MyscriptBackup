# 个人脚本备份仓库

这是一个个人备份用仓库，用于存储和管理个人开发的各类实用脚本和工具。

## 目录结构

```
.
├── README.md                    # 本文件
├── vcptool/                     # VCP 相关工具集
│   ├── README.md                # 工具说明文档
│   └── ...                      # 具体工具脚本
└── st-to-vcp-converter/         # SillyTavern 预设转换器
    ├── README.md                # 使用文档
    └── st-to-vcp-converter.js   # 转换脚本 v1.2.0
```

## 工具列表

### st-to-vcp-converter

将 SillyTavern (ST) 平台的预设文件转换为 VCPTavern 可用的格式。

**功能特性**:
- ST 预设 → VCPTavern 格式转换
- 智能映射 `relative`/`depth` 规则类型
- `{{LastMessage}}` 占位符自动锚定
- 支持预设分析、过滤选项、交互式选择

**使用方法**:
```bash
node st-to-vcp-converter.js <输入文件.json> [输出文件.json] [选项]
```

详见 [st-to-vcp-converter/README.md](./st-to-vcp-converter/README.md)

### vcptool

VCP 相关工具集，详见 [vcptool/README.md](./vcptool/README.md)

## 说明

- 本仓库仅用于个人备份和版本管理
- 脚本可能依赖特定的运行环境，请参考各目录下的 README 文档

## 许可

个人使用，仅供参考。