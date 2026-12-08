// Run:  node test-ai.js   -> tells you exactly why the online AI fails
const AIConf = require('./game-logic/ai-config.js');
const O = require('./game-logic/ai-online.js');
const c = AIConf.get();
console.log('Node:', process.version, '| fetch:', typeof fetch, '| model:', c.model, '| key:', c.apiKey ? c.apiKey.slice(0, 5) + '… (' + c.apiKey.length + ' chars)' : 'NONE');
O.ping().then(() => console.log('✅ ONLINE AI WORKS')).catch(e => console.log('❌ FAILED  kind=' + e.kind + '\n   ' + e.message));
