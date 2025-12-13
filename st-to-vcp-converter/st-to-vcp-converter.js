#!/usr/bin/env node
/**
 * SillyTavern 预设转换器 - 将ST预设转换为VCPTavern格式
 *
 * 用法:
 *   node st-to-vcp-converter.js <输入文件.json> [输出文件.json]
 *
 * 示例:
 *   node st-to-vcp-converter.js "../Ny-Claude-Sigon-1.4 内置Sigon智能引擎.json" "../presets/ny-sigon.json"
 *
 * @author CodeAssistant
 * @version 1.2.0
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');

/**
 * ST预设中的标记类型（占位符，不包含实际内容）
 */
const MARKER_IDENTIFIERS = ['chatHistory',
    'worldInfoBefore',
    'worldInfoAfter',
    'charDescription',
    'charPersonality',
    'scenario',
    'personaDescription',
    'dialogueExamples'
];

/**
 * ST预设中需要特殊处理的占位符（锚定到last_user）* 这些占位符在ST中引用最后一条消息，在VCP中需要锚定到last_user目标
 */
const LAST_MESSAGE_PLACEHOLDERS = [
    '{{LastMessage}}',
    '{{LastUserMessage}}',
    '{{lastMessage}}',
    '{{lastUserMessage}}'
];

/**
 * 检测内容中是否包含LastMessage相关占位符
 * @param {string} content - 要检测的内容
 * @returns {boolean}
 */
function hasLastMessagePlaceholder(content) {
    if (!content) return false;
    return LAST_MESSAGE_PLACEHOLDERS.some(placeholder => content.includes(placeholder));
}

/**
 * 生成唯一的规则ID
 * @returns {string}
 */
function generateRuleId() {
    return `rule-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * 判断prompt是否应该被跳过
 * @param {Object} prompt - ST prompt对象
 * @param {Object} options - 转换选项
 * @param {boolean} options.includeDisabled - 是否包含禁用的prompts
 * @param {boolean} options.includeSystemPromptFalse - 是否包含system_prompt为false的prompts
 * @returns {boolean}
 */
function shouldSkipPrompt(prompt, options = {}) {
    const { includeDisabled = false, includeSystemPromptFalse = false } = options;
    
    // 跳过marker（占位符）
    if (prompt.marker === true) {
        return true;
    }
    
    // 跳过没有实际内容的prompt
    if (!prompt.content || prompt.content.trim() === '') {
        return true;
    }
    
    // 跳过标记类型的identifier
    if (MARKER_IDENTIFIERS.includes(prompt.identifier)) {
        return true;
    }
    
    // 处理enabled状态
    if (!includeDisabled) {
        // 如果明确禁用，跳过
        if (prompt.enabled === false) {
            return true;
        }
        
        // 如果system_prompt为false且没有enabled字段，默认视为禁用
        if (prompt.system_prompt === false && prompt.enabled === undefined && !includeSystemPromptFalse) {
            return true;
        }
    }
    
    return false;
}

/**
 * 获取prompt的启用状态描述
 * @param {Object} prompt - ST prompt对象
 * @returns {string}
 */
function getPromptStatus(prompt) {
    if (prompt.marker === true) return 'marker';
    if (!prompt.content || prompt.content.trim() === '') return 'empty';
    if (MARKER_IDENTIFIERS.includes(prompt.identifier)) return 'marker-id';
    if (prompt.enabled === false) return 'disabled';
    if (prompt.system_prompt === false && prompt.enabled === undefined) return 'optional';
    if (prompt.enabled === true || prompt.system_prompt === true) return 'enabled';
    return 'unknown';
}

/**
 * 判断prompt在prompt_order中相对于chatHistory的位置
 * @param {string} identifier - prompt的identifier
 * @param {Array} promptOrder - prompt_order数组
 * @returns {'before'|'after'|'unknown'}
 */
function getPositionRelativeToChatHistory(identifier, promptOrder) {
    if (!promptOrder || !Array.isArray(promptOrder)) {
        return 'unknown';
    }
    
    // 找到character_id为100000的order（默认配置）
    const defaultOrder = promptOrder.find(po => po.character_id === 100000);
    if (!defaultOrder || !Array.isArray(defaultOrder.order)) {
        return 'unknown';
    }
    
    const order = defaultOrder.order;
    let chatHistoryIndex = -1;
    let promptIndex = -1;
    
    for (let i = 0; i < order.length; i++) {
        if (order[i].identifier === 'chatHistory') {
            chatHistoryIndex = i;
        }
        if (order[i].identifier === identifier) {
            promptIndex = i;
        }
    }
    
    if (chatHistoryIndex === -1 || promptIndex === -1) {
        return 'unknown';
    }
    
    return promptIndex < chatHistoryIndex ? 'before' : 'after';
}

/**
 * 将ST prompt转换为VCPTavern rule
 * @param {Object} prompt - ST prompt对象
 * @param {Array} promptOrder - prompt_order数组
 * @param {Object} options - 转换选项
 * @returns {Object|null} - VCPTavern rule对象，或null（如果应该跳过）
 */
function convertPromptToRule(prompt, promptOrder, options = {}) {
    if (shouldSkipPrompt(prompt, options)) {
        return null;
    }
    
    const { setDisabled = false } = options;
    
    // 判断原始prompt是否是禁用状态
    const originalStatus = getPromptStatus(prompt);
    const wasDisabled = originalStatus === 'disabled' || originalStatus === 'optional';
    
    const rule = {
        id: generateRuleId(),
        name: prompt.name || '未命名规则',
        // 如果设置了setDisabled且原本是禁用的，则在VCP中也禁用
        enabled: setDisabled && wasDisabled ? false : true,
        content: {
            role: prompt.role || 'system',
            content: prompt.content
        }
    };
    
    // 检测是否包含LastMessage占位符
    const contentHasLastMessage = hasLastMessagePlaceholder(prompt.content);
    
    // 判断注入类型
    const injectionDepth = prompt.injection_depth || 0;
    if (contentHasLastMessage) {
        // 🔑 特殊处理：包含LastMessage占位符的规则
        // 强制使用relative类型，锚定到last_user
        rule.type = 'relative';
        rule.target = 'last_user';
        rule.position = 'after';  // 注入到最后一条用户消息之后
        rule._lastMessageAnchored = true;  // 标记此规则经过LastMessage特殊处理
    } else if (injectionDepth > 0) {
        // 深度注入
        rule.type = 'depth';
        rule.depth = injectionDepth;
    } else {
        // 相对注入
        rule.type = 'relative';
        
        const position = getPositionRelativeToChatHistory(prompt.identifier, promptOrder);
        
        if (position === 'before') {
            // 在chatHistory之前的prompt → 注入到system之后
            rule.position = 'after';
            rule.target = 'system';
        } else {
            // 在chatHistory之后的prompt → 注入到last_user之前
            rule.position = 'before';
            rule.target = 'last_user';
        }
    }
    
    return rule;
}

/**
 * 从ST预设文件名生成VCPTavern预设名称
 * @param {string} filename - 文件名
 * @returns {string}
 */
function generatePresetName(filename) {
    // 移除扩展名和路径
    const basename = path.basename(filename, '.json');
    // 简化名称
    return basename
        .replace(/[_\-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * 转换ST预设为VCPTavern格式
 * @param {Object} stPreset - ST预设对象
 * @param {string} sourceName - 源文件名（用于生成预设名称）
 * @param {Object} options - 转换选项
 * @returns {Object} - VCPTavern预设对象
 */
function convertSTToVCP(stPreset, sourceName = 'converted', options = {}) {
    const vcpPreset = {
        name: generatePresetName(sourceName),
        description: `从SillyTavern预设转换而来`,
        rules: [],
        _meta: {
            source: 'SillyTavern',
            convertedAt: new Date().toISOString(),
            originalPromptCount: stPreset.prompts?.length || 0,
            options: { ...options }
        }
    };
    
    // 获取prompt_order
    const promptOrder = stPreset.prompt_order || [];
    
    // 转换每个prompt
    if (Array.isArray(stPreset.prompts)) {
        for (const prompt of stPreset.prompts) {
            const rule = convertPromptToRule(prompt, promptOrder, options);
            if (rule) {
                vcpPreset.rules.push(rule);
            }
        }
    }
    
    vcpPreset._meta.convertedRuleCount = vcpPreset.rules.length;
    
    return vcpPreset;
}

/**
 * 分析ST预设中的prompts状态
 * @param {Object} stPreset - ST预设对象
 * @returns {Object} - 分析结果
 */
function analyzeSTPreset(stPreset) {
    const analysis = {
        total: 0,
        enabled: [],
        disabled: [],
        optional: [],
        markers: [],
        empty: []
    };
    
    if (!Array.isArray(stPreset.prompts)) {
        return analysis;
    }
    
    for (const prompt of stPreset.prompts) {
        analysis.total++;
        const status = getPromptStatus(prompt);
        
        switch (status) {
            case 'enabled':
                analysis.enabled.push(prompt);
                break;
            case 'disabled':
                analysis.disabled.push(prompt);
                break;
            case 'optional':
                analysis.optional.push(prompt);
                break;
            case 'marker':case 'marker-id':
                analysis.markers.push(prompt);
                break;
            case 'empty':
                analysis.empty.push(prompt);
                break;
        }
    }
    
    return analysis;
}

/**
 * 打印预设分析报告
 * @param {Object} analysis - 分析结果
 */
function printAnalysis(analysis) {
    console.log(`
╔════════════════════════════════════════════════════════════════╗
║                    ST预设分析报告                              ║
╠════════════════════════════════════════════════════════════════╣
║ 总Prompt数量: ${String(analysis.total).padEnd(47)}║
║ ├─ 启用的: ${String(analysis.enabled.length).padEnd(51)}║
║ ├─ 禁用的: ${String(analysis.disabled.length).padEnd(51)}║
║ ├─ 可选的(system_prompt=false): ${String(analysis.optional.length).padEnd(29)}║
║ ├─ 标记/占位符: ${String(analysis.markers.length).padEnd(46)}║
║ └─ 空内容: ${String(analysis.empty.length).padEnd(51)}║
╚════════════════════════════════╝
`);
    
    if (analysis.enabled.length > 0) {
        console.log('\n【启用的Prompts】');
        analysis.enabled.forEach((p, i) => {
            console.log(`  ${i + 1}. [${p.role || 'system'}] ${p.name || p.identifier}`);
        });
    }
    
    if (analysis.optional.length > 0) {
        console.log('\n【可选的Prompts】(使用 --include-optional 包含这些)');
        analysis.optional.forEach((p, i) => {
            const prefix = p.name?.startsWith('▪') ? '⚙️' : '  ';
            console.log(`  ${prefix}${i + 1}. [${p.role || 'system'}] ${p.name || p.identifier}`);
        });
    }
    
    if (analysis.disabled.length > 0) {
        console.log('\n【禁用的Prompts】(使用 --include-disabled 包含这些)');
        analysis.disabled.forEach((p, i) => {
            console.log(`  ${i + 1}. [${p.role || 'system'}] ${p.name || p.identifier}`);
        });
    }
}

/**
 * 交互式选择要转换的prompts
 * @param {Object} stPreset - ST预设对象
 * @returns {Promise<string[]>} - 选中的prompt identifiers
 */
async function interactiveSelect(stPreset) {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });
    
    const question = (q) => new Promise(resolve => rl.question(q, resolve));
    
    const analysis = analyzeSTPreset(stPreset);
    printAnalysis(analysis);
    
    const allSelectable = [...analysis.enabled, ...analysis.optional, ...analysis.disabled];
    
    console.log('\n请输入要包含的prompt编号（用逗号分隔，或输入 "all" 包含全部，"enabled" 只包含启用的）:');
    allSelectable.forEach((p, i) => {
        const status = getPromptStatus(p);
        const statusIcon = status === 'enabled' ? '✓' : status === 'optional' ? '○' : '✗';
        console.log(`  ${statusIcon} ${i + 1}. [${p.role || 'system'}] ${p.name || p.identifier}`);
    });
    
    const answer = await question('\n选择: ');
    rl.close();
    
    if (answer.toLowerCase() === 'all') {
        return allSelectable.map(p => p.identifier);
    }
    
    if (answer.toLowerCase() === 'enabled') {
        return analysis.enabled.map(p => p.identifier);
    }
    
    const indices = answer.split(',').map(s => parseInt(s.trim()) - 1).filter(i => !isNaN(i) && i >= 0 && i < allSelectable.length);
    return indices.map(i => allSelectable[i].identifier);
}

/**
 * 生成转换报告
 * @param {Object} stPreset - 原始ST预设
 * @param {Object} vcpPreset - 转换后的VCP预设
 * @returns {string}
 */
function generateReport(stPreset, vcpPreset) {
    const totalPrompts = stPreset.prompts?.length || 0;
    const convertedRules = vcpPreset.rules.length;
    const skippedCount = totalPrompts - convertedRules;
    
    // 统计启用和禁用的规则数
    const enabledRules = vcpPreset.rules.filter(r => r.enabled).length;
    const disabledRules = vcpPreset.rules.filter(r => !r.enabled).length;
    
    // 统计LastMessage锚定的规则数
    const lastMessageAnchoredRules = vcpPreset.rules.filter(r => r._lastMessageAnchored).length;
    
    let report = `
╔════════════════════════════════════════════════════════════════╗
║           SillyTavern → VCPTavern 转换报告                     ║
╠════════════════════════════════════════════════════════════════╣
║ 预设名称: ${vcpPreset.name.padEnd(50)}║
╠════════════════════════════════════════════════════════════════╣
║ 统计信息:                                                      ║
║   • 原始Prompt数量: ${String(totalPrompts).padEnd(42)}║
║   • 转换后Rule数量: ${String(convertedRules).padEnd(42)}║
║     - 启用: ${String(enabledRules).padEnd(50)}║
║     - 禁用: ${String(disabledRules).padEnd(50)}║
║   • 跳过的Prompt数: ${String(skippedCount).padEnd(42)}║`;

    // 如果有LastMessage锚定的规则，显示提示
    if (lastMessageAnchoredRules > 0) {
        report += `
║                ║
║ ⚡ LastMessage占位符处理:║
║   • 检测到 ${String(lastMessageAnchoredRules).padEnd(2)} 条规则包含 {{LastMessage}} 占位符        ║
║   • 已自动锚定到 last_user 目标                                ║`;
    }

    report += `
╠════════════════════════════════╣
║ 转换后的规则:║
╚════════════════════════════════════════════════════════════════╝
`;
    
    vcpPreset.rules.forEach((rule, index) => {
        let typeInfo = rule.type === 'depth'
            ? `深度注入 (depth: ${rule.depth})`
            : `相对注入 (${rule.position} ${rule.target})`;
        
        // 如果是LastMessage锚定的规则，添加标记
        if (rule._lastMessageAnchored) {
            typeInfo += ' ⚡';
        }
        
        const statusIcon = rule.enabled ? '✓' : '✗';
        report += `\n  ${statusIcon} ${index + 1}. [${rule.content.role}] ${rule.name}\n`;
        report += `     类型: ${typeInfo}\n`;
        report += `     内容预览: ${rule.content.content.substring(0, 60)}...\n`;
    });
    
    // 如果有LastMessage锚定的规则，添加说明
    if (lastMessageAnchoredRules > 0) {
        report += `
────────────────────────────────────────────────────────────────
⚡ 说明: 标记为 ⚡ 的规则包含 {{LastMessage}} 占位符，已自动转换为锚定到 last_user 目标的相对注入规则。
   VCP会将这些规则注入到最后一条用户消息之后。
────────────────────────────────────────────────────────────────
`;
    }
    
    return report;
}

/**
 * 主函数
 */
async function main() {
    const args = process.argv.slice(2);
    
    if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
        console.log(`
SillyTavern 预设转换器 v1.2.0
=============================

用法:
  node st-to-vcp-converter.js <输入文件.json> [输出文件.json] [选项]

参数:
  输入文件.json    SillyTavern预设文件路径
  输出文件.json    (可选) 输出的VCPTavern预设文件路径
                   如果不指定，将输出到 ../presets/<预设名>.json

示例:
  node st-to-vcp-converter.js "../Ny-Claude-Sigon-1.4 内置Sigon智能引擎.json"
  node st-to-vcp-converter.js input.json output.json --include-disabled --set-disabled
  node st-to-vcp-converter.js input.json --analyze

选项:
  --help, -h           显示此帮助信息
  --verbose, -v        显示详细转换报告
  --dry-run            仅显示转换结果，不写入文件
  --analyze            分析预设结构，不进行转换
  --include-disabled   包含明确禁用的prompts
  --include-optional   包含可选的prompts (system_prompt=false)
  --include-all        包含所有非空prompts
  --interactive, -i    交互式选择要转换的prompts
  --set-disabled       将原本禁用的prompts在VCP中也设为disabled状态

智能处理:
  • {{LastMessage}} / {{LastUserMessage}} 占位符会自动锚定到 last_user 目标
  • 这些规则会被转换为相对注入，注入到最后一条用户消息之后
`);
        process.exit(0);
    }
    
    // 解析参数
    const inputFile = args.find(arg => !arg.startsWith('-'));
    const outputFile = args.filter(arg => !arg.startsWith('-'))[1];
    const verbose = args.includes('--verbose') || args.includes('-v');
    const dryRun = args.includes('--dry-run');
    const analyzeOnly = args.includes('--analyze');
    const includeDisabled = args.includes('--include-disabled') || args.includes('--include-all');
    const includeOptional = args.includes('--include-optional') || args.includes('--include-all');
    const interactive = args.includes('--interactive') || args.includes('-i');
    const setDisabled = args.includes('--set-disabled');
    
    if (!inputFile) {
        console.error('错误: 请指定输入文件');
        process.exit(1);
    }
    
    // 解析输入文件路径
    const inputPath = path.resolve(__dirname, inputFile);
    
    if (!fs.existsSync(inputPath)) {
        console.error(`错误: 输入文件不存在: ${inputPath}`);
        process.exit(1);
    }
    
    console.log(`\n正在读取: ${inputPath}`);
    
    // 读取ST预设
    let stPreset;
    try {
        const content = fs.readFileSync(inputPath, 'utf-8');
        stPreset = JSON.parse(content);
    } catch (error) {
        console.error(`错误: 无法解析JSON文件: ${error.message}`);
        process.exit(1);
    }
    
    // 验证是否为ST预设
    if (!stPreset.prompts || !Array.isArray(stPreset.prompts)) {
        console.error('错误: 输入文件不是有效的SillyTavern预设（缺少prompts数组）');
        process.exit(1);
    }
    
    // 分析模式
    if (analyzeOnly) {
        const analysis = analyzeSTPreset(stPreset);
        printAnalysis(analysis);
        process.exit(0);
    }
    
    // 交互式选择
    let selectedIdentifiers = null;
    if (interactive) {
        selectedIdentifiers = await interactiveSelect(stPreset);console.log(`\n已选择 ${selectedIdentifiers.length} 个prompts`);
    }
    
    // 转换选项
    const options = {
        includeDisabled,
        includeSystemPromptFalse: includeOptional,
        selectedIdentifiers,
        setDisabled
    };
    
    // 转换
    console.log('正在转换...');
    const vcpPreset = convertSTToVCP(stPreset, path.basename(inputFile), options);
    
    // 生成报告
    if (verbose || dryRun) {
        console.log(generateReport(stPreset, vcpPreset));
    }
    
    if (dryRun) {
        console.log('\n[Dry Run] 转换结果预览:');
        console.log(JSON.stringify(vcpPreset, null, 2));
        process.exit(0);
    }
    
    // 确定输出路径
    let outputPath;
    if (outputFile) {
        outputPath = path.resolve(__dirname, outputFile);
    } else {
        // 默认输出到presets目录
        const safeName = vcpPreset.name
            .replace(/[<>:"/\\|?*]/g, '')
            .replace(/\s+/g, '-')
            .toLowerCase();
        outputPath = path.resolve(__dirname, '..', 'presets', `${safeName}.json`);
    }
    
    // 确保输出目录存在
    const outputDir = path.dirname(outputPath);
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }
    
    // 写入文件
    try {
        fs.writeFileSync(outputPath, JSON.stringify(vcpPreset, null, 2), 'utf-8');
        console.log(`\n✅ 转换完成!`);
        console.log(`   输出文件: ${outputPath}`);
        console.log(`   转换规则数: ${vcpPreset.rules.length}`);
        
        // 显示启用/禁用统计
        const enabledCount = vcpPreset.rules.filter(r => r.enabled).length;
        const disabledCount = vcpPreset.rules.filter(r => !r.enabled).length;
        if (disabledCount > 0) {
            console.log(`   - 启用: ${enabledCount}`);
            console.log(`   - 禁用: ${disabledCount}`);
        }
    } catch (error) {
        console.error(`错误: 无法写入输出文件: ${error.message}`);
        process.exit(1);
    }
}

// 导出函数供其他模块使用
module.exports = {
    convertSTToVCP,
    convertPromptToRule,
    shouldSkipPrompt,
    generateReport,
    analyzeSTPreset,
    getPromptStatus,
    hasLastMessagePlaceholder,
    LAST_MESSAGE_PLACEHOLDERS
};

// 如果直接运行此脚本
if (require.main === module) {
    main().catch(err => {
        console.error('错误:', err.message);
        process.exit(1);
    });
}