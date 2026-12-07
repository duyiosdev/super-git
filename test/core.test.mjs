import assert from 'node:assert/strict';
import { normalizeUrl as n, migrateFavorites as mf, setAliases, commitContext } from '../lib/core.js';

assert.equal(n('https://github.com/Duy/Repo.git'), 'github.com/duy/repo');
assert.equal(n('https://user@github.com/duy/repo'), 'github.com/duy/repo');
assert.equal(n('git@github.com:duy/repo.git'), 'github.com/duy/repo');
assert.equal(n('ssh://git@host.com:7999/proj/repo.git'), 'host.com/proj/repo');
assert.equal(n('http://git.example.com:7990/scm/PROJ/Repo.git'), 'git.example.com/proj/repo');
assert.equal(n('http://git.example.com:7990/projects/PROJ/repos/Repo/browse'), 'git.example.com/proj/repo');
assert.equal(n('http://old.example.org/scm/proj/repo.git'), 'old.example.org/proj/repo'); // no alias configured
setAliases({ 'Old.Example.org': 'git.example.com' });
assert.equal(n('http://old.example.org/scm/proj/repo.git'), 'git.example.com/proj/repo');
assert.equal(n('git@old.example.org:proj/repo.git'), 'git.example.com/proj/repo');
setAliases({});
assert.equal(n(''), '');
const repos = [{ path: 'E:\\a', key: 'h/p/r' }, { path: 'E:\\b', key: 'h/p/r' }, { path: 'E:\\c', key: 'E:\\c' }];
assert.deepEqual(mf(['h/p/r'], repos), ['E:\\a', 'E:\\b']);           // legacy key -> every clone
assert.deepEqual(mf(['E:\\a', 'e:\\A'], repos), ['E:\\a']);           // path kept, case-insensitive dedupe
assert.deepEqual(mf(['E:\\c', 'gh/x/y'], repos), ['E:\\c', 'gh/x/y']); // no-remote repo path, remote-only key
const D = f => `diff --git a/${f} b/${f}\n--- a/${f}\n+++ b/${f}\n@@ -1 +1 @@\n-old\n+new\n`;
const big = Array.from({ length: 50 }, (_, i) => D(`src/f${i}.cs`) + '+x'.repeat(2000) + '\n').join('');
const png = 'diff --git a/i.png b/i.png\nBinary files a/i.png and b/i.png differ\n';
const cc = commitContext({ log: 'abc Fix x', stat: ' 52 files changed', diff: D('a/state.bin') + png + D('Assets/x.meta') + D('src/app.cs') + big });
assert.ok(cc.includes('Recent commits') && cc.includes('52 files changed') && cc.includes('src/app.cs'));
assert.ok(!cc.includes('state.bin') && !cc.includes('i.png') && !cc.includes('x.meta'));      // binary/generated left out
assert.ok(cc.includes('3 binary/generated') && cc.includes('more file diffs omitted') && cc.length < 21500); // capped
assert.ok(commitContext({ stat: 's' }).includes('(no textual diff)'));
console.log('core tests ok');
