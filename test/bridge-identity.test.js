import test from 'node:test';
import assert from 'node:assert/strict';
import { verifiedBridge, loadAgentConfig } from '../server/agent.mjs';

test('production requires a configured origin and verifies identity before sharing credentials', async () => {
  const config = await loadAgentConfig();
  const env = { RAILWAY_ENVIRONMENT_ID: 'production' };
  const health = { status: 'alive', mode: 'interactive', route: config.route, principal: config.principal, models: [config.model] };
  let calls = 0;
  const request = async (url, options) => {
    calls++;
    assert.equal(options.headers, undefined);
    assert.equal(options.redirect, 'error');
    assert.equal(url, 'http://xenos.railway.internal:8080/healthz');
    return Response.json(health);
  };
  for (const url of ['', config.bridge_url, 'http://untrusted.example']) {
    env.SI_AGENT_BRIDGE_URL = url;
    await assert.rejects(verifiedBridge(config, env, request));
  }
  assert.equal(calls, 0);
  env.SI_AGENT_BRIDGE_URL = 'http://xenos.railway.internal:8080';
  assert.equal((await verifiedBridge(config, env, request)).bridge_url, env.SI_AGENT_BRIDGE_URL);
  for (const field of ['principal', 'route', 'models', 'mode']) {
    const original = health[field];
    health[field] = 'wrong';
    await assert.rejects(verifiedBridge(config, env, request), /identity mismatch/);
    health[field] = original;
  }
});
