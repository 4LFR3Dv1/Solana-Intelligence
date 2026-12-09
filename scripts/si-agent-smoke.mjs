import { completeAgent } from '../server/agent.mjs';

const prompt = process.argv.slice(2).join(' ') || 'Responda apenas SOLANA_INTELLIGENCE_OK.';
const result = await completeAgent(prompt);
console.log(JSON.stringify(result, null, 2));
