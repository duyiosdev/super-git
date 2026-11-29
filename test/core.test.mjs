import assert from 'node:assert/strict';
import { normalizeUrl as n, migrateFavorites as mf, setAliases } from '../lib/core.js';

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
console.log('core tests ok');
