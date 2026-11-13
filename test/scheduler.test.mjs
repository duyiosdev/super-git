import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stage, sh } from './_stage.mjs';

const m = await stage('scheduler.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mgc-repo-'));
const origin = path.join(tmp, 'origin'), a = path.join(tmp, 'a'), b = path.join(tmp, 'b');
fs.mkdirSync(origin);
const id = ['-c', 'user.name=t', '-c', 'user.email=t@t'];
await sh(origin, ['init', '-b', 'main']); await sh(origin, ['config', 'receive.denyCurrentBranch', 'ignore']);
fs.writeFileSync(path.join(origin, 'f.txt'), '1');
await sh(origin, ['add', '.']);
await sh(origin, [...id, 'commit', '-m', 'c1']);
await sh(tmp, ['clone', origin, a]);
await sh(tmp, ['clone', origin, b]);

const push = async (repo, name) => { fs.writeFileSync(path.join(repo, name), name); await sh(repo, ['add', '.']); await sh(repo, [...id, 'commit', '-m', name]); };
const lastLog = async () => (await m.routes['GET /api/auto/log']()).at(-1);

// upstream advances; clone b fetches
await push(a, 'a1.txt'); await sh(a, ['push']);
await m.runAction(b, 'fetch');
assert.equal((await lastLog()).ok, true);
assert.equal((await m.routes['GET /api/auto/status']())[b].behind, 1);

// dirty -> skipped
fs.writeFileSync(path.join(b, 'f.txt'), 'dirty');
await m.runAction(b, 'pull');
assert.match((await lastLog()).message, /skipped: dirty/);
await sh(b, ['checkout', 'f.txt']);

// clean -> ff pull
await m.runAction(b, 'pull');
assert.equal((await lastLog()).ok, true);
assert.ok(fs.existsSync(path.join(b, 'a1.txt')));
assert.equal((await m.routes['GET /api/auto/status']())[b].behind, 0);

// diverged -> skipped
await push(a, 'a2.txt'); await sh(a, ['push']);
await push(b, 'b1.txt');
await m.runAction(b, 'fetch');
await m.runAction(b, 'pull');
assert.match((await lastLog()).message, /skipped: diverged/);

// tick honors interval
globalThis.__stub.config.repos = [{ path: b, key: 'k' }];
globalThis.__stub.config.auto = { [b]: { fetch: { on: true, intervalMin: 10 }, pull: { on: false } } };
const n = (await m.routes['GET /api/auto/log']()).length;
await m.tick(1e12);
assert.equal((await m.routes['GET /api/auto/log']()).length, n + 1);
await m.tick(1e12 + 1000);
assert.equal((await m.routes['GET /api/auto/log']()).length, n + 1);
console.log('scheduler ok');
