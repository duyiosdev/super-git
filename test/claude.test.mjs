import assert from 'node:assert/strict';
import { stage } from './_stage.mjs';

const m = await stage('claude.js');

assert.deepEqual(m.parseLine('{"type":"system","subtype":"init","session_id":"abc"}'), [{ type: 'session', id: 'abc' }]);
assert.deepEqual(m.parseLine('{"type":"assistant","message":{"content":[{"type":"text","text":"hi"},{"type":"tool_use","name":"Read"}]}}'), [{ type: 'text', text: 'hi' }]);
assert.deepEqual(m.parseLine('{"type":"result","session_id":"abc","result":"hi"}'), [{ type: 'session', id: 'abc' }]);
assert.deepEqual(m.parseLine('{"type":"user"}'), []);
assert.deepEqual(m.parseLine('garbage'), []);

const a = m.buildArgs({ prompt: 'p', sessionId: 's1', allowEdit: true });
assert.equal(a[0], '-p'); assert.ok(!a.includes('p'));                    // prompt goes via stdin, never argv
assert.ok(a.includes('--resume') && a.at(-1) === 's1');
assert.ok(a[a.indexOf('--allowedTools') + 1].includes('Edit Write'));
assert.ok(!m.buildArgs({ prompt: 'p' })[5].includes('Edit'));
const al = o => { const x = m.buildArgs({ prompt: 'p', ...o }); return x[x.indexOf('--allowedTools') + 1]; };
assert.ok(al({ perm: 'git' }).endsWith('Edit Write Bash(git:*) PowerShell(git:*)'));
assert.ok(al({}).includes('PowerShell(git log:*)'));
assert.ok(!al({ perm: 'edit' }).includes('Bash(git:*)'));
assert.equal(al({ perm: 'bogus' }), al({}));                                  // unknown level -> read-only
const f = m.buildArgs({ prompt: 'p', perm: 'full' });
assert.ok(f.includes('bypassPermissions') && !f.includes('--allowedTools'));
assert.ok(m.findClaude().toLowerCase().includes('claude'));
console.log('claude ok');
