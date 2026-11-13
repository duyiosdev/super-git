import assert from 'node:assert/strict';
import { stage } from './_stage.mjs';

const m = await stage('claude.js');

assert.deepEqual(m.parseLine('{"type":"system","subtype":"init","session_id":"abc"}'), [{ type: 'session', id: 'abc' }]);
assert.deepEqual(m.parseLine('{"type":"assistant","message":{"content":[{"type":"text","text":"hi"},{"type":"tool_use","name":"Read"}]}}'), [{ type: 'text', text: 'hi' }]);
assert.deepEqual(m.parseLine('{"type":"result","session_id":"abc","result":"hi"}'), [{ type: 'session', id: 'abc' }]);
assert.deepEqual(m.parseLine('{"type":"user"}'), []);
assert.deepEqual(m.parseLine('garbage'), []);

const a = m.buildArgs({ prompt: 'p', sessionId: 's1', allowEdit: true });
assert.deepEqual(a.slice(0, 2), ['-p', 'p']);
assert.ok(a.includes('--resume') && a.at(-1) === 's1');
assert.ok(a[a.indexOf('--allowedTools') + 1].endsWith('Edit Write'));
assert.ok(!m.buildArgs({ prompt: 'p' })[5].includes('Edit'));
assert.ok(m.findClaude().toLowerCase().includes('claude'));
console.log('claude ok');
