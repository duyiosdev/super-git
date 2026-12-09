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
// chat history: first turn creates a record, a resumed turn moves it to the new session id and appends
let L = m.recordTurn([], { id: 's1', repo: 'E:\\r', prompt: 'Why?\nmore', reply: 'Because', perm: 'git', now: 1 });
assert.equal(L.length, 1); assert.equal(L[0].title, 'Why?'); assert.equal(L[0].perm, 'git'); assert.equal(L[0].msgs.length, 2);
L = m.recordTurn([{ id: 'x', msgs: [] }, ...L], { id: 's2', prevId: 's1', repo: 'E:\\r', prompt: 'next', reply: 'ok', err: 'boom', now: 2 });
assert.equal(L.length, 2); assert.equal(L[0].id, 's2'); assert.equal(L[0].title, 'Why?'); assert.equal(L[0].msgs.length, 4);
assert.equal(L[0].msgs[3].err, 'boom'); assert.equal(L[0].created, 1); assert.equal(L[0].updated, 2);
assert.ok(m.recordTurn([], { id: 'a', prompt: 'x'.repeat(30000), reply: '' })[0].msgs[0].text.length < 20100);
console.log('claude ok');
