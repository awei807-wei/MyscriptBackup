#!/usr/bin/env node
/**
 * RAG Debug CLI - RAGDiaryPlugin 独立调试工具
 *
 * 用法:
 *   node rag-debug-cli.js <command> [options]
 *
 * 命令:
 *   search <query> [--diary <name>] [--k <num>] [--tagBoost <0-1>]
 *   match <keyword> [--diary <name>] [--limit <num>] [--full]
 *   embedding <text>
 *   diary-vector <diaryName>
 *   tag-search <query> [--k <num>]
 *   tag-boost <query> [--boost <0-1>]
 *   semantic-groups [--query <text>]
 *   time-parse <expression>
 *   config-check
 *   stats
 */

const path = require('path');
const fs = require('fs');

// ═══════════════════════════════════════════════════════════════
// 配置和初始化
// ═══════════════════════════════════════════════════════════════

// 项目根目录
const PROJECT_ROOT = path.join(__dirname, '../..');

// 尝试多个可能的环境变量文件位置
const envPaths = [
    path.join(PROJECT_ROOT, 'config.env'),      // 主配置文件
    path.join(PROJECT_ROOT, '.env'),            // 备选
    path.join(__dirname, 'config.env'),         // 插件目录
];

let envLoaded = false;
for (const envPath of envPaths) {
    if (fs.existsSync(envPath)) {
        require('dotenv').config({ path: envPath });
        console.log(`[DEBUG] 已加载环境变量: ${envPath}`);
        envLoaded = true;
        break;
    }
}

if (!envLoaded) {
    console.warn('[DEBUG] ⚠️ 未找到环境变量文件，将使用系统环境变量');
}

// 延迟加载依赖（避免初始化时的副作用）
let knowledgeBaseManager = null;
let SemanticGroupManager = null;
let timeExpressions = null;
let getEmbeddingsBatch = null;

function loadDependencies() {
    if (!knowledgeBaseManager) {
        console.log('[DEBUG] 加载 KnowledgeBaseManager...');
        knowledgeBaseManager = require('../../KnowledgeBaseManager.js');
    }
    if (!SemanticGroupManager) {
        console.log('[DEBUG] 加载 SemanticGroupManager...');
        SemanticGroupManager = require('./SemanticGroupManager.js');
    }
    if (!timeExpressions) {
        console.log('[DEBUG] 加载 timeExpressions...');
        timeExpressions = require('./timeExpressions.config.js');
    }
    if (!getEmbeddingsBatch) {
        console.log('[DEBUG] 加载 EmbeddingUtils...');
        const embeddingUtils = require('../../EmbeddingUtils.js');
        getEmbeddingsBatch = embeddingUtils.getEmbeddingsBatch;
    }
}

// ═══════════════════════════════════════════════════════════════
//                      工具函数
// ═══════════════════════════════════════════════════════════════

function printHeader(title) {
    console.log('\n' + '═'.repeat(60));
    console.log(`  ${title}`);
    console.log('═'.repeat(60));
}

function printSection(title) {
    console.log('\n' + '─'.repeat(40));
    console.log(`  ${title}`);
    console.log('─'.repeat(40));
}

function formatVector(vec, maxShow = 8) {
    if (!vec || !Array.isArray(vec)) return '[null]';
    const preview = vec.slice(0, maxShow).map(v => v.toFixed(4)).join(', ');
    return `[${preview}${vec.length > maxShow ? ', ...' : ''}] (dim: ${vec.length})`;
}

function formatScore(score) {
    return typeof score === 'number' ? score.toFixed(6) : 'N/A';
}

/**
 * 检查必要的环境变量是否已设置
 * @param {string[]} required - 必需的环境变量名列表
 * @returns {boolean} - 是否全部设置
 */
function checkRequiredEnvVars(required) {
    const missing = [];
    for (const name of required) {
        if (!process.env[name]) {
            missing.push(name);
        }
    }
    
    if (missing.length > 0) {
        console.error('\n❌ 缺少必要的环境变量:');
        missing.forEach(name => {
            console.error(`   - ${name}`);
        });
        console.error('\n💡 解决方案:');
        console.error('   1. 确保项目根目录存在 config.env 文件');
        console.error('   2. 或者在运行前设置环境变量:');
        console.error(`      set API_Key=your_api_key`);
        console.error(`      set API_URL=https://your-api-endpoint.com`);
        console.error('\n   config.env 示例:');
        console.error('   ─────────────────────────────────');
        console.error('   API_Key=sk-xxxxxxxxxxxxxxxx');
        console.error('   API_URL=https://api.openai.com');
        console.error('   WhitelistEmbeddingModel=text-embedding-3-small');
        console.error('   VECTORDB_DIMENSION=1536');
        console.error('   ─────────────────────────────────');
        return false;
    }
    return true;
}

async function getEmbedding(text) {
    // 检查必要的环境变量
    if (!checkRequiredEnvVars(['API_Key', 'API_URL'])) {
        throw new Error('环境变量未配置，无法生成 Embedding');
    }
    
    loadDependencies();
    const config = {
        apiKey: process.env.API_Key,
        apiUrl: process.env.API_URL,
        model: process.env.WhitelistEmbeddingModel || 'text-embedding-3-small'
    };
    console.log(`[DEBUG] Embedding 配置: model=${config.model}, apiUrl=${config.apiUrl}`);
    const [vec] = await getEmbeddingsBatch([text], config);
    return vec;
}

// ═══════════════════════════════════════════════════════════════
//                      命令实现
// ═══════════════════════════════════════════════════════════════

/**
 * RAG 完整召回命令 - 模拟 RAGDiaryPlugin 的完整召回流程
 * 包括：语义组检测 → 向量增强 → 向量搜索 → 结果展示
 */
async function cmdRag(query, options) {
    printHeader(`RAG 完整召回测试: "${query}"`);
    loadDependencies();
    
    await knowledgeBaseManager.initialize();
    
    const diaryName = options.diary;
    const k = options.k || 5;
    const useGroup = options.group || false;
    const useTime = options.time || false;
    const tagBoost = options.tagBoost || 0;
    
    if (!diaryName) {
        console.error('\n❌ 必须指定日记本名称 (--diary <name>)');
        console.log('\n💡 使用 stats 命令查看可用的日记本列表');
        return;
    }
    
    console.log(`\n📋 召回参数:`);
    console.log(`   日记本: ${diaryName}`);
    console.log(`   K值: ${k}`);
    console.log(`   语义组增强: ${useGroup ? '✅ 启用' : '❌ 禁用'}`);
    console.log(`   时间感知: ${useTime ? '✅ 启用' : '❌ 禁用'}`);
    console.log(`   TagBoost: ${tagBoost}`);
    
    // ═══════════════════════════════════════════════════════════════
    // 步骤 1: 生成查询向量
    // ═══════════════════════════════════════════════════════════════
    printSection('步骤 1: 生成查询向量');
    const startEmbed = Date.now();
    let queryVector = await getEmbedding(query);
    console.log(`  耗时: ${Date.now() - startEmbed}ms`);
    console.log(`  原始向量: ${formatVector(queryVector)}`);
    
    if (!queryVector) {
        console.error('❌ 向量生成失败');
        return;
    }
    
    // ═══════════════════════════════════════════════════════════════
    // 步骤 2: 语义组检测与向量增强 (如果启用)
    // ═══════════════════════════════════════════════════════════════
    let activatedGroups = null;
    let enhancedVector = null;
    
    if (useGroup) {
        printSection('步骤 2: 语义组检测与向量增强');
        
        // 创建 SemanticGroupManager 实例
        const sgm = new SemanticGroupManager(knowledgeBaseManager);
        await sgm.initialize();
        
        // 检测语义组
        console.log(`\n  [2.1] 检测语义组...`);
        activatedGroups = sgm.detectAndActivateGroups(query);
        
        if (activatedGroups.size > 0) {
            console.log(`  ✅ 检测到 ${activatedGroups.size} 个语义组:`);
            let idx = 1;
            for (const [groupName, data] of activatedGroups) {
                console.log(`     [${idx}] ${groupName}`);
                console.log(`         激活强度: ${formatScore(data.strength)}`);
                console.log(`         匹配词元: ${data.matchedWords.join(', ')}`);
                idx++;
            }
            
            // 获取增强向量
            console.log(`\n  [2.2] 生成增强向量...`);
            enhancedVector = await sgm.getEnhancedVector(query, activatedGroups, queryVector);
            
            if (enhancedVector) {
                // 计算向量变化
                const similarity = cosineSimilarity(queryVector, enhancedVector);
                console.log(`  ✅ 向量增强完成`);
                console.log(`     增强后向量: ${formatVector(enhancedVector)}`);
                console.log(`     原始↔增强 相似度: ${formatScore(similarity)}`);
                
                // 使用增强后的向量进行搜索
                queryVector = enhancedVector;} else {
                console.log(`  ⚠️ 向量增强失败，使用原始向量`);
            }
        } else {
            console.log(`  ⚠️ 未检测到匹配的语义组`);console.log(`     将使用原始查询向量进行搜索`);
        }
    } else {
        printSection('步骤 2: 语义组检测 (已跳过)');
        console.log(`  ℹ️ 未启用语义组增强，使用 --group 选项启用`);
    }
    
    // ═══════════════════════════════════════════════════════════════
    // 步骤 3: 时间表达式解析 (如果启用)
    // ═══════════════════════════════════════════════════════════════
    let timeRanges = [];
    
    if (useTime) {
        printSection('步骤 3: 时间表达式解析');
        
        // 使用 RAGDiaryPlugin 的 TimeExpressionParser
        const TimeExpressionParser = require('./RAGDiaryPlugin.js').TimeExpressionParser || null;
        
        if (TimeExpressionParser) {
            const parser = new TimeExpressionParser('zh-CN');
            timeRanges = parser.parse(query);
            
            if (timeRanges.length > 0) {
                console.log(`  ✅ 检测到 ${timeRanges.length} 个时间范围:`);
                timeRanges.forEach((range, i) => {
                    console.log(`     [${i + 1}] ${range.start.toISOString()} ~ ${range.end.toISOString()}`);
                });
            } else {
                console.log(`  ⚠️ 未检测到时间表达式`);
            }
        } else {
            console.log(`  ⚠️ TimeExpressionParser 不可用，跳过时间解析`);
            
            // 简单的时间表达式检测
            const simpleTimePatterns = ['昨天', '前天', '上周', '上个月', '最近', '今天'];
            const foundPatterns = simpleTimePatterns.filter(p => query.includes(p));
            if (foundPatterns.length > 0) {
                console.log(`  ℹ️ 检测到时间关键词: ${foundPatterns.join(', ')}`);
                console.log(`     但无法解析为具体时间范围`);
            }
        }
    } else {
        printSection('步骤 3: 时间表达式解析 (已跳过)');
        console.log(`  ℹ️ 未启用时间感知，使用 --time 选项启用`);
    }
    
    // ═══════════════════════════════════════════════════════════════
    // 步骤 4: 执行向量搜索
    // ═══════════════════════════════════════════════════════════════
    printSection('步骤 4: 执行向量搜索');
    
    console.log(`\n  搜索参数:`);
    console.log(`     日记本: ${diaryName}`);
    console.log(`     K值: ${k}`);
    console.log(`     TagBoost: ${tagBoost}`);
    console.log(`     使用向量: ${enhancedVector ? '增强向量' : '原始向量'}`);
    
    const startSearch = Date.now();
    const results = await knowledgeBaseManager.search(diaryName, queryVector, k, tagBoost);
    const searchTime = Date.now() - startSearch;
    
    console.log(`\n  ✅ 搜索完成`);
    console.log(`     耗时: ${searchTime}ms`);
    console.log(`     召回数量: ${results.length}`);
    
    // ═══════════════════════════════════════════════════════════════
    // 步骤 5: 展示召回结果
    // ═══════════════════════════════════════════════════════════════
    printSection('步骤 5: 召回的日记内容');
    
    if (results.length === 0) {
        console.log('\n  ❌ 未召回任何日记内容');
        console.log('\n  💡 可能的原因:');
        console.log('     - 日记本名称不正确');
        console.log('     - 日记本中没有相关内容');
        console.log('     - 向量索引未建立');
        return;
    }
    
    // 按来源文件分组，并查询每个文件的总chunk数以判断是完整日记还是片段
    const groupedResults = new Map();
    const db = knowledgeBaseManager.db;
    
    // 准备查询语句：获取文件的总chunk数和当前chunk的索引
    const getChunkInfoStmt = db.prepare(`
        SELECT
            c.chunk_index,
            (SELECT COUNT(*) FROM chunks WHERE file_id = c.file_id) as total_chunks
        FROM chunks c
        JOIN files f ON c.file_id = f.id
        WHERE f.path = ? AND c.content = ?
        LIMIT 1
    `);
    
    results.forEach((r, idx) => {
        const sourceFile = r.sourceFile || '未知来源';
        if (!groupedResults.has(sourceFile)) {
            groupedResults.set(sourceFile, { chunks: [], totalChunks: null });
        }
        
        // 查询chunk信息以判断是完整日记还是片段
        let chunkInfo = { chunkIndex: 0, totalChunks: 1 };
        try {
            const info = getChunkInfoStmt.get(sourceFile, r.text);
            if (info) {
                chunkInfo = {
                    chunkIndex: info.chunk_index,
                    totalChunks: info.total_chunks
                };
                // 更新文件的总chunk数
                groupedResults.get(sourceFile).totalChunks = info.total_chunks;
            }
        } catch (e) {
            // 查询失败时使用默认值（视为完整日记）
        }
        
        groupedResults.get(sourceFile).chunks.push({
            ...r,
            rank: idx + 1,
            chunkIndex: chunkInfo.chunkIndex,
            totalChunks: chunkInfo.totalChunks
        });
    });
    
    console.log(`\n  📚 召回结果 (共 ${results.length} 条，来自 ${groupedResults.size} 个文件):\n`);
    
    let fileIdx = 1;
    for (const [sourceFile, fileData] of groupedResults) {
        const fileName = require('path').basename(sourceFile);
        const totalChunks = fileData.totalChunks || 1;
        const isFragment = totalChunks > 1;
        
        console.log(`  ${'─'.repeat(55)}`);
        // 显示完整/片段日记标识
        if (isFragment) {
            console.log(`  📄 [文件 ${fileIdx}] ${fileName} 【片段日记 - 共${totalChunks}块】`);
        } else {
            console.log(`  📄 [文件 ${fileIdx}] ${fileName} 【完整日记】`);
        }
        console.log(`     路径: ${sourceFile}`);
        console.log(`     召回块数: ${fileData.chunks.length}`);
        
        fileData.chunks.forEach(chunk => {
            // 如果是片段日记，显示片段位置信息
            if (isFragment) {
                console.log(`\n     [Rank ${chunk.rank}] 【片段 ${chunk.chunkIndex + 1}/${totalChunks}】 相似度: ${formatScore(chunk.score)}`);
            } else {
                console.log(`\n     [Rank ${chunk.rank}] 相似度: ${formatScore(chunk.score)}`);
            }
            
            // 显示标签信息
            if (chunk.matchedTags && chunk.matchedTags.length > 0) {
                console.log(`     匹配标签: ${chunk.matchedTags.join(', ')}`);
                console.log(`     标签得分: ${formatScore(chunk.tagMatchScore)}`);
            }
            // 显示内容（截断到合理长度）
            const content = chunk.text || '';
            const maxLen = 400;
            const displayContent = content.length > maxLen
                ? content.substring(0, maxLen) + '...[截断]'
                : content;
            console.log(`     ${'·'.repeat(50)}`);
            // 缩进显示内容
            const lines = displayContent.split('\n');
            lines.forEach(line => {
                console.log(`     ${line}`);
            });
        });
        
        fileIdx++;
    }
    
    // ═══════════════════════════════════════════════════════════════
    // 汇总信息
    // ═══════════════════════════════════════════════════════════════
    printSection('召回汇总');
    
    console.log(`\n  📊 统计信息:`);
    console.log(`     查询文本: "${query}"`);
    console.log(`     目标日记本: ${diaryName}`);
    console.log(`     召回数量: ${results.length} 条`);
    console.log(`     来源文件: ${groupedResults.size} 个`);
    
    if (results.length > 0) {
        const scores = results.map(r => r.score);
        const avgScore = scores.reduce((a, b) => a + b, 0) / scores.length;
        const maxScore = Math.max(...scores);
        const minScore = Math.min(...scores);
        
        console.log(`\n  📈 相似度分布:`);
        console.log(`     最高: ${formatScore(maxScore)}`);
        console.log(`     最低: ${formatScore(minScore)}`);
        console.log(`     平均: ${formatScore(avgScore)}`);}
    
    if (useGroup && activatedGroups && activatedGroups.size > 0) {
        console.log(`\n  🔗 语义组增强:`);
        for (const [groupName, data] of activatedGroups) {
            console.log(`     - ${groupName} (强度: ${formatScore(data.strength)})`);
        }
    }
    
    if (useTime && timeRanges.length > 0) {
        console.log(`\n  ⏰ 时间范围过滤:`);
        timeRanges.forEach((range, i) => {
            const start = range.start.toLocaleDateString('zh-CN');
            const end = range.end.toLocaleDateString('zh-CN');
            console.log(`     - ${start} ~ ${end}`);
        });
    }
    
    console.log(`\n  ⏱️ 性能指标:`);
    console.log(`     向量生成: ${Date.now() - startEmbed - searchTime}ms`);
    console.log(`     向量搜索: ${searchTime}ms`);
}

/**
 * 计算余弦相似度
 */
function cosineSimilarity(vecA, vecB) {
    if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
    let dotProduct = 0, normA = 0, normB = 0;
    for (let i = 0; i < vecA.length; i++) {
        dotProduct += vecA[i] * vecB[i];
        normA += vecA[i] * vecA[i];
        normB += vecB[i] * vecB[i];
    }
    if (normA === 0 || normB === 0) return 0;
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * 搜索命令 - 测试向量搜索
 */
async function cmdSearch(query, options) {
    printHeader(`搜索测试: "${query}"`);
    loadDependencies();
    
    // 等待初始化
    await knowledgeBaseManager.initialize();
    
    console.log('\n[步骤 1] 生成查询向量...');
    const startEmbed = Date.now();
    const queryVec = await getEmbedding(query);
    console.log(`  耗时: ${Date.now() - startEmbed}ms`);
    console.log(`  向量: ${formatVector(queryVec)}`);
    
    if (!queryVec) {
        console.error('❌ 向量生成失败');
        return;
    }
    
    console.log('\n[步骤 2] 执行搜索...');
    const k = options.k || 5;
    const tagBoost = options.tagBoost || 0;
    const diaryName = options.diary || null;
    
    console.log(`  参数: diary=${diaryName || '全部'}, k=${k}, tagBoost=${tagBoost}`);
    
    const startSearch = Date.now();
    const results = await knowledgeBaseManager.search(diaryName, queryVec, k, tagBoost);
    console.log(`  耗时: ${Date.now() - startSearch}ms`);
    console.log(`  结果数: ${results.length}`);
    
    printSection('搜索结果');
    results.forEach((r, i) => {
        console.log(`\n[${i + 1}] Score: ${formatScore(r.score)}`);
        console.log(`    来源: ${r.sourceFile}`);
        if (r.matchedTags && r.matchedTags.length > 0) {
            console.log(`    匹配标签: ${r.matchedTags.join(', ')}`);
            console.log(`    标签得分: ${formatScore(r.tagMatchScore)}`);
        }console.log(`    内容: ${r.text.substring(0, 200)}${r.text.length > 200 ? '...' : ''}`);
    });
}

/**
 * Embedding 命令 - 测试向量生成
 */
async function cmdEmbedding(text) {
    printHeader(`Embedding 测试: "${text}"`);
    
    const startTime = Date.now();
    const vec = await getEmbedding(text);
    const elapsed = Date.now() - startTime;
    
    if (vec) {
        console.log(`\n✅ 成功生成向量`);
        console.log(`  维度: ${vec.length}`);
        console.log(`  耗时: ${elapsed}ms`);
        console.log(`  预览: ${formatVector(vec, 16)}`);
        
        // 计算向量范数
        const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0));
        console.log(`  L2范数: ${norm.toFixed(6)}`);
    } else {
        console.error('❌ 向量生成失败');
    }
}

/**
 * 日记本向量命令 - 测试日记本名称向量
 */
async function cmdDiaryVector(diaryName) {
    printHeader(`日记本向量测试: "${diaryName}"`);
    loadDependencies();
    
    await knowledgeBaseManager.initialize();
    
    const startTime = Date.now();
    const vec = await knowledgeBaseManager.getDiaryNameVector(diaryName);
    const elapsed = Date.now() - startTime;
    
    if (vec) {
        console.log(`\n✅ 获取成功`);
        console.log(`  维度: ${vec.length}`);
        console.log(`  耗时: ${elapsed}ms`);
        console.log(`  预览: ${formatVector(vec, 16)}`);
        console.log(`  来源: ${elapsed < 10 ? '缓存命中' : '新生成'}`);
    } else {
        console.error('❌ 获取失败');
    }
}

/**
 * 标签搜索命令 - 测试标签向量搜索
 */
async function cmdTagSearch(query, options) {
    printHeader(`标签搜索测试: "${query}"`);
    loadDependencies();
    
    await knowledgeBaseManager.initialize();
    
    const k = options.k || 10;
    console.log(`\n参数: k=${k}`);
    
    const startTime = Date.now();
    const results = await knowledgeBaseManager.searchSimilarTags(query, k);
    const elapsed = Date.now() - startTime;
    
    console.log(`耗时: ${elapsed}ms`);
    console.log(`结果数: ${results.length}`);
    
    printSection('相似标签');
    results.forEach((r, i) => {
        console.log(`  [${i + 1}] ${r.tag} (score: ${formatScore(r.score)})`);
    });
}

/**
 * TagBoost 命令 - 测试标签增强
 */
async function cmdTagBoost(query, options) {
    printHeader(`TagBoost 测试: "${query}"`);
    loadDependencies();
    
    await knowledgeBaseManager.initialize();
    
    const boost = options.boost || 0.6;
    console.log(`\n参数: boost=${boost}`);
    
    // 生成原始向量
    console.log('\n[步骤 1] 生成原始向量...');
    const originalVec = await getEmbedding(query);
    if (!originalVec) {
        console.error('❌ 向量生成失败');
        return;
    }
    console.log(`  原始向量: ${formatVector(originalVec)}`);
    
    // 应用 TagBoost
    console.log('\n[步骤 2] 应用 TagBoost...');
    const startTime = Date.now();
    const result = knowledgeBaseManager.applyTagBoost(originalVec, boost);
    const elapsed = Date.now() - startTime;
    
    console.log(`  耗时: ${elapsed}ms`);
    
    if (result.info) {
        console.log(`\n✅ TagBoost 成功`);
        console.log(`  增强后向量: ${formatVector(Array.from(result.vector))}`);
        console.log(`  匹配标签数: ${result.info.matchedTags.length}`);
        console.log(`  匹配标签: ${result.info.matchedTags.slice(0, 10).join(', ')}${result.info.matchedTags.length > 10 ? '...' : ''}`);
        console.log(`  Spike数量: ${result.info.spikeCount}`);
        console.log(`  总Spike得分: ${formatScore(result.info.totalSpikeScore)}`);
        // 计算向量变化
        const originalNorm = Math.sqrt(originalVec.reduce((s, v) => s + v * v, 0));
        const fusedNorm = Math.sqrt(Array.from(result.vector).reduce((s, v) => s + v * v, 0));
        console.log(`\n  原始向量范数: ${originalNorm.toFixed(6)}`);
        console.log(`  增强向量范数: ${fusedNorm.toFixed(6)}`);
    } else {
        console.log('\n⚠️ TagBoost 未生效（可能标签索引为空）');
        console.log(`  返回原始向量: ${formatVector(Array.from(result.vector))}`);
    }
}

/**
 * 语义组命令 - 测试语义组检测
 */
async function cmdSemanticGroups(options) {
    printHeader('语义组测试');
    loadDependencies();
    
    await knowledgeBaseManager.initialize();
    
    // 创建 SemanticGroupManager 实例
    const sgm = new SemanticGroupManager(knowledgeBaseManager);
    await sgm.initialize();
    
    // 兼容处理：直接访问 sgm.groups 对象（SemanticGroupManager 没有 getAllGroups 方法）
    const groupEntries = Object.entries(sgm.groups || {});
    console.log(`\n已加载语义组数量: ${groupEntries.length}`);
    
    printSection('语义组列表');
    groupEntries.forEach(([groupName, groupData], i) => {
        const autoLearnedWords = groupData.auto_learned || [];
        const allKeywords = [...(groupData.words || []), ...autoLearnedWords];
        const hasVector = sgm.groupVectorCache && sgm.groupVectorCache.has(groupName);
        
        console.log(`\n[${i + 1}] ${groupName}`);
        console.log(`    关键词: ${allKeywords.slice(0, 5).join(', ')}${allKeywords.length > 5 ? '...' : ''}`);
        console.log(`    权重: ${groupData.weight || 1.0}`);
        console.log(`    向量状态: ${hasVector ? '已计算' : '未计算'}`);
        if (groupData.vector_id) {
            console.log(`    向量ID: ${groupData.vector_id}`);
        }
    });
    
    // 如果提供了查询，测试语义组检测
    if (options.query) {
        printSection(`语义组检测: "${options.query}"`);
        
        const queryVec = await getEmbedding(options.query);
        if (queryVec) {
            // detectAndActivateGroups 返回 Map，不是数组
            const detected = sgm.detectAndActivateGroups(options.query);
            console.log(`\n检测到的语义组: ${detected.size}`);
            
            let idx = 1;
            for (const [groupName, data] of detected) {
                console.log(`  [${idx}] ${groupName}`);
                console.log(`      激活强度: ${formatScore(data.strength)}`);
                console.log(`      匹配词元: ${data.matchedWords.join(', ')}`);
                idx++;
            }
            
            // 测试向量增强
            if (detected.size > 0) {
                const enhanced = await sgm.getEnhancedVector(options.query, detected, queryVec);
                console.log(`\n增强后向量: ${formatVector(enhanced)}`);
            }
        }
    }
}

/**
 * 文本匹配命令 - 在日记中搜索包含特定关键词的条目
 */
async function cmdMatch(keyword, options) {
    printHeader(`文本匹配测试: "${keyword}"`);
    loadDependencies();
    
    await knowledgeBaseManager.initialize();
    
    const db = knowledgeBaseManager.db;
    const diaryName = options.diary || null;
    const limit = options.limit || 20;
    const showFull = options.full || false;
    
    console.log(`\n参数: diary=${diaryName || '全部'}, limit=${limit}, full=${showFull}`);
    
    // 构建查询
    let query;
    let params;
    
    if (diaryName) {
        query = `
            SELECT
                c.id as chunk_id,
                c.content,
                c.chunk_index,
                f.id as file_id,
                f.path as file_path,
                f.diary_name,
                f.updated_at,
                (SELECT GROUP_CONCAT(t.name, ', ')
                 FROM file_tags ft
                 JOIN tags t ON ft.tag_id = t.id
                 WHERE ft.file_id = f.id) as tags
            FROM chunks c
            JOIN files f ON c.file_id = f.id
            WHERE c.content LIKE ? AND f.diary_name = ?
            ORDER BY f.updated_at DESC
            LIMIT ?
        `;
        params = [`%${keyword}%`, diaryName, limit];
    } else {
        query = `
            SELECT
                c.id as chunk_id,
                c.content,
                c.chunk_index,
                f.id as file_id,
                f.path as file_path,
                f.diary_name,
                f.updated_at,
                (SELECT GROUP_CONCAT(t.name, ', ')
                 FROM file_tags ft
                 JOIN tags t ON ft.tag_id = t.id
                 WHERE ft.file_id = f.id) as tags
            FROM chunks c
            JOIN files f ON c.file_id = f.id
            WHERE c.content LIKE ?
            ORDER BY f.updated_at DESC
            LIMIT ?
        `;
        params = [`%${keyword}%`, limit];
    }
    
    const startTime = Date.now();
    const results = db.prepare(query).all(...params);
    const elapsed = Date.now() - startTime;
    
    console.log(`\n查询耗时: ${elapsed}ms`);
    console.log(`匹配结果数: ${results.length}`);
    
    if (results.length === 0) {
        console.log('\n❌ 未找到匹配的日记条目');
        console.log('\n💡 提示:');
        console.log('   - 尝试使用更短或更通用的关键词');
        console.log('   - 检查关键词是否有拼写错误');
        console.log('   - 使用 stats 命令查看数据库中的日记本列表');
        return;
    }
    
    printSection('匹配的日记条目');
    
    // 按文件分组显示
    const groupedByFile = new Map();
    results.forEach(r => {
        const key = r.file_path;
        if (!groupedByFile.has(key)) {
            groupedByFile.set(key, {
                file_path: r.file_path,
                diary_name: r.diary_name,
                updated_at: r.updated_at,
                tags: r.tags,
                chunks: []
            });
        }
        groupedByFile.get(key).chunks.push({
            chunk_id: r.chunk_id,
            chunk_index: r.chunk_index,
            content: r.content
        });
    });
    
    let fileIndex = 1;
    for (const [filePath, fileData] of groupedByFile) {
        const fileName = path.basename(filePath);
        const updateTime = fileData.updated_at
            ? new Date(fileData.updated_at * 1000).toLocaleString('zh-CN')
            : '未知';
        
        console.log(`\n${'─'.repeat(50)}`);
        console.log(`📄 [${fileIndex}] ${fileName}`);
        console.log(`   日记本: ${fileData.diary_name}`);
        console.log(`   路径: ${filePath}`);
        console.log(`   更新时间: ${updateTime}`);
        if (fileData.tags) {
            console.log(`   标签: ${fileData.tags}`);
        }
        console.log(`   匹配块数: ${fileData.chunks.length}`);
        
        fileData.chunks.forEach((chunk, idx) => {
            console.log(`\n   [Chunk ${chunk.chunk_index}] (ID: ${chunk.chunk_id})`);
            
            // 高亮显示关键词
            let displayContent = chunk.content;
            if (!showFull && displayContent.length > 300) {
                // 找到关键词位置，截取上下文
                const keywordIndex = displayContent.toLowerCase().indexOf(keyword.toLowerCase());
                if (keywordIndex !== -1) {
                    const start = Math.max(0, keywordIndex - 100);
                    const end = Math.min(displayContent.length, keywordIndex + keyword.length + 100);
                    displayContent = (start > 0 ? '...' : '') +
                                   displayContent.substring(start, end) +
                                   (end < displayContent.length ? '...' : '');
                } else {
                    displayContent = displayContent.substring(0, 300) + '...';
                }
            }
            
            // 简单的关键词高亮（用 【】 包裹）
            const highlightRegex = new RegExp(`(${keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
            displayContent = displayContent.replace(highlightRegex, '【$1】');
            
            console.log(`   ${displayContent}`);
        });
        
        fileIndex++;
    }
    
    // 统计信息
    printSection('匹配统计');
    console.log(`  总匹配文件数: ${groupedByFile.size}`);
    console.log(`  总匹配块数: ${results.length}`);
    
    // 按日记本统计
    const diaryStats = new Map();
    for (const [, fileData] of groupedByFile) {
        const dn = fileData.diary_name;
        diaryStats.set(dn, (diaryStats.get(dn) || 0) + 1);
    }
    
    console.log(`\n  按日记本分布:`);
    for (const [dn, count] of diaryStats) {
        console.log(`    - ${dn}: ${count} 个文件`);
    }
}

/**
 * 时间解析命令 - 测试时间表达式解析
 */
function cmdTimeParse(expression) {
    printHeader(`时间解析测试: "${expression}"`);
    loadDependencies();
    
    const now = new Date();
    
    console.log(`\n当前时间: ${now.toISOString()}`);
    console.log(`时区: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`);
    
    let matched = false;
    
    // 遍历所有语言的配置
    for (const [locale, config] of Object.entries(timeExpressions)) {
        // 检查硬编码的时间词
        if (config.hardcoded) {
            for (const [keyword, value] of Object.entries(config.hardcoded)) {
                if (expression.includes(keyword)) {
                    matched = true;
                    printSection(`${locale} - 硬编码匹配`);
                    console.log(`\n✅ 匹配硬编码关键词: "${keyword}"`);
                    console.log(`  语言: ${locale}`);
                    console.log(`  配置: ${JSON.stringify(value)}`);
                    
                    // 计算日期
                    if (value.days !== undefined) {
                        const targetDate = new Date(now);
                        targetDate.setDate(targetDate.getDate() - value.days);
                        console.log(`  计算日期: ${targetDate.toISOString().split('T')[0]}`);
                    } else if (value.type) {
                        console.log(`  类型: ${value.type} (需要特殊处理)`);
                    }
                }
            }
        }
        
        // 检查正则模式
        if (config.patterns) {
            for (const pattern of config.patterns) {
                const match = expression.match(pattern.regex);
                if (match) {
                    matched = true;
                    printSection(`${locale} - 正则匹配`);
                    console.log(`\n✅ 匹配正则模式`);
                    console.log(`  语言: ${locale}`);
                    console.log(`  模式: ${pattern.regex.toString()}`);
                    console.log(`  类型: ${pattern.type}`);
                    console.log(`  匹配组: ${JSON.stringify(match.slice(0))}`);
                    
                    // 尝试解析数字
                    if (match[1]) {
                        const numMap = {
                            '一': 1, '二': 2, '三': 3, '四': 4, '五': 5,
                            '六': 6, '七': 7, '八': 8, '九': 9, '十': 10
                        };
                        const num = numMap[match[1]] || parseInt(match[1]);
                        console.log(`  解析数值: ${num}`);
                        
                        // 计算日期
                        if (pattern.type === 'daysAgo') {
                            const targetDate = new Date(now);
                            targetDate.setDate(targetDate.getDate() - num);
                            console.log(`  计算日期: ${targetDate.toISOString().split('T')[0]}`);
                        } else if (pattern.type === 'weeksAgo') {
                            const targetDate = new Date(now);
                            targetDate.setDate(targetDate.getDate() - num * 7);
                            console.log(`  计算日期: ${targetDate.toISOString().split('T')[0]}`);
                        } else if (pattern.type === 'monthsAgo') {
                            const targetDate = new Date(now);
                            targetDate.setMonth(targetDate.getMonth() - num);
                            console.log(`  计算日期: ${targetDate.toISOString().split('T')[0]}`);
                        }
                    }
                }
            }
        }
    }
    
    if (!matched) {
        console.log('\n❌ 未匹配任何时间模式');
        console.log('\n可用的时间模式示例:');
        console.log('  中文: 昨天, 上周, 三天前, 最近, 前几天');
        console.log('  英文: yesterday, last week, 3 days ago, recently');
    }
}

/**
 * 配置检查命令
 */
async function cmdConfigCheck() {
    printHeader('配置检查');
    
    const checks = [
        { name: 'API_Key', value: process.env.API_Key, sensitive: true },
        { name: 'API_URL', value: process.env.API_URL },
        { name: 'WhitelistEmbeddingModel', value: process.env.WhitelistEmbeddingModel },
        { name: 'VECTORDB_DIMENSION', value: process.env.VECTORDB_DIMENSION },
        { name: 'IGNORE_FOLDERS', value: process.env.IGNORE_FOLDERS },
        { name: 'TAG_BLACKLIST', value: process.env.TAG_BLACKLIST },
    ];
    
    printSection('环境变量');
    checks.forEach(c => {
        const status = c.value ? '✅' : '❌';
        const display = c.sensitive && c.value ? `${c.value.substring(0, 8)}...` : (c.value || '未设置');
        console.log(`  ${status} ${c.name}: ${display}`);
    });
    
    printSection('文件检查');
    const files = [
        { name: 'KnowledgeBaseManager', path: '../../KnowledgeBaseManager.js' },
        { name: 'SemanticGroupManager', path: './SemanticGroupManager.js' },
        { name: 'AIMemoHandler', path: './AIMemoHandler.js' },
        { name: 'timeExpressions.config', path: './timeExpressions.config.js' },
        { name: 'semantic_groups.edit.json', path: './semantic_groups.edit.json' },
    ];
    
    files.forEach(f => {
        const fullPath = path.join(__dirname, f.path);
        const exists = fs.existsSync(fullPath);
        console.log(`  ${exists ? '✅' : '❌'} ${f.name}`);
    });
    
    printSection('数据库检查');
    const dbPath = path.join(__dirname, '../../VectorStore/knowledge_base.sqlite');
    if (fs.existsSync(dbPath)) {
        const stats = fs.statSync(dbPath);
        console.log(`  ✅ SQLite 数据库存在`);
        console.log(`     大小: ${(stats.size / 1024 / 1024).toFixed(2)} MB`);
        console.log(`     修改时间: ${stats.mtime.toISOString()}`);
    } else {
        console.log(`  ❌ SQLite 数据库不存在`);
    }
}

/**
 * 统计命令
 */
async function cmdStats() {
    printHeader('RAG 系统统计');
    loadDependencies();
    
    await knowledgeBaseManager.initialize();
    
    // 获取数据库统计
    const db = knowledgeBaseManager.db;
    
    printSection('数据库统计');
    const fileCount = db.prepare('SELECT COUNT(*) as count FROM files').get().count;
    const chunkCount = db.prepare('SELECT COUNT(*) as count FROM chunks').get().count;
    const tagCount = db.prepare('SELECT COUNT(*) as count FROM tags').get().count;
    const relationCount = db.prepare('SELECT COUNT(*) as count FROM file_tags').get().count;
    
    console.log(`  文件数: ${fileCount}`);
    console.log(`  Chunk数: ${chunkCount}`);
    console.log(`  标签数: ${tagCount}`);
    console.log(`  文件-标签关联数: ${relationCount}`);
    
    printSection('日记本统计');
    const diaries = db.prepare('SELECT diary_name, COUNT(*) as count FROM files GROUP BY diary_name ORDER BY count DESC').all();
    diaries.forEach(d => {
        console.log(`  ${d.diary_name}: ${d.count} 文件`);
    });
    
    printSection('索引统计');
    console.log(`  已加载日记索引数: ${knowledgeBaseManager.diaryIndices.size}`);
    console.log(`  日记名称向量缓存: ${knowledgeBaseManager.diaryNameVectorCache.size}`);
    console.log(`  Tag共现矩阵大小: ${knowledgeBaseManager.tagCooccurrenceMatrix?.size || 0}`);
    
    printSection('配置信息');
    console.log(`  向量维度: ${knowledgeBaseManager.config.dimension}`);
    console.log(`  Embedding模型: ${knowledgeBaseManager.config.model}`);
    console.log(`  批处理窗口: ${knowledgeBaseManager.config.batchWindow}ms`);
    console.log(`  最大批处理大小: ${knowledgeBaseManager.config.maxBatchSize}`);
}

// ═══════════════════════════════════════════════════════════════
//CLI 入口
// ═══════════════════════════════════════════════════════════════

function printUsage() {
    console.log(`
RAG Debug CLI - RAGDiaryPlugin 独立调试工具

用法:
  node rag-debug-cli.js <command> [arguments] [options]

命令:
  rag <query>                 ★★ RAG 完整召回测试（推荐）
    --diary <name>            指定日记本（必需）
    --k <num>                 返回结果数（默认: 5）
    --group   启用语义组增强
    --time    启用时间感知
    --tagBoost <0-1>          TagMemo 增强因子（默认: 0）

  search <query>              向量搜索测试（语义搜索）
    --diary <name>            指定日记本（可选）
    --k <num>                 返回结果数（默认: 5）
    --tagBoost <0-1>          TagMemo 增强因子（默认: 0）

  match <keyword>             文本匹配测试（关键词搜索）
    --diary <name>            指定日记本（可选）
    --limit <num>             返回结果数（默认: 20）
    --full                    显示完整内容（默认截断到300字符）

  embedding <text>            测试 Embedding 生成

  diary-vector <name>         获取日记本名称向量

  tag-search <query>          标签向量搜索
    --k <num>                 返回结果数（默认: 10）

  tag-boost <query>           测试 TagBoost 增强
    --boost <0-1>             增强因子（默认: 0.6）

  semantic-groups             查看语义组配置
    --query <text>            测试语义组检测（可选）

  time-parse <expression>     测试时间表达式解析

  config-check                检查配置和依赖

  stats                       显示系统统计信息

示例:
  node rag-debug-cli.js rag "RAG系统优化" --diary "代码" --group
  node rag-debug-cli.js rag "昨天的会议记录" --diary "工作" --group --time
  node rag-debug-cli.js search "今天的工作计划" --k 10
  node rag-debug-cli.js match "VCPToolBox" --limit 5
  node rag-debug-cli.js match "RAG" --diary "代码" --full
  node rag-debug-cli.js embedding "测试文本"
  node rag-debug-cli.js tag-boost "JavaScript编程" --boost 0.5
  node rag-debug-cli.js time-parse "三天前"
  node rag-debug-cli.js stats
`);
}

function parseArgs(args) {
    const result = { command: null, args: [], options: {} };
    
    let i = 0;
    while (i < args.length) {
        const arg = args[i];
        if (arg.startsWith('--')) {
            const key = arg.slice(2);
            const value = args[i + 1];
            if (value && !value.startsWith('--')) {
                result.options[key] = isNaN(value) ? value : parseFloat(value);
                i += 2;
            } else {
                result.options[key] = true;
                i++;
            }
        } else if (!result.command) {
            result.command = arg;
            i++;
        } else {
            result.args.push(arg);
            i++;
        }
    }
    
    return result;
}

async function main() {
    const args = process.argv.slice(2);
    if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
        printUsage();
        process.exit(0);
    }
    
    const parsed = parseArgs(args);
    
    try {
        switch (parsed.command) {
            case 'rag':
                if (!parsed.args[0]) throw new Error('缺少查询参数');
                await cmdRag(parsed.args[0], parsed.options);
                break;
                
            case 'search':
                if (!parsed.args[0]) throw new Error('缺少查询参数');
                await cmdSearch(parsed.args[0], parsed.options);
                break;
                
            case 'match':
                if (!parsed.args[0]) throw new Error('缺少关键词参数');
                await cmdMatch(parsed.args[0], parsed.options);
                break;
                
            case 'embedding':
                if (!parsed.args[0]) throw new Error('缺少文本参数');
                await cmdEmbedding(parsed.args[0]);
                break;
                
            case 'diary-vector':
                if (!parsed.args[0]) throw new Error('缺少日记本名称');
                await cmdDiaryVector(parsed.args[0]);
                break;
                
            case 'tag-search':
                if (!parsed.args[0]) throw new Error('缺少查询参数');
                await cmdTagSearch(parsed.args[0], parsed.options);
                break;
                
            case 'tag-boost':
                if (!parsed.args[0]) throw new Error('缺少查询参数');
                await cmdTagBoost(parsed.args[0], parsed.options);
                break;
                
            case 'semantic-groups':
                await cmdSemanticGroups(parsed.options);
                break;
                
            case 'time-parse':
                if (!parsed.args[0]) throw new Error('缺少时间表达式');
                cmdTimeParse(parsed.args[0]);
                break;
                
            case 'config-check':
                await cmdConfigCheck();
                break;
                
            case 'stats':
                await cmdStats();
                break;
                
            default:
                console.error(`未知命令: ${parsed.command}`);
                printUsage();
                process.exit(1);
        }
    } catch (error) {
        console.error(`\n❌ 错误: ${error.message}`);
        if (process.env.DEBUG) {
            console.error(error.stack);
        }
        process.exit(1);
    }
    
    // 正常退出
    process.exit(0);
}

main();