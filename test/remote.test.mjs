import assert from 'node:assert/strict';
import { stage } from './_stage.mjs';

const m = await stage('remote.js');

const gh = m.parseGithub([{ name: 'a', full_name: 'duyiosdev/a', owner: { login: 'duyiosdev' }, clone_url: 'https://github.com/duyiosdev/a.git', html_url: 'https://github.com/duyiosdev/a', private: true, description: null }]);
assert.deepEqual(gh[0], { provider: 'github', owner: 'duyiosdev', name: 'a', key: 'github.com/duyiosdev/a', cloneUrl: 'https://github.com/duyiosdev/a.git', webUrl: 'https://github.com/duyiosdev/a', private: true, description: '' });

const bb = m.parseBitbucket({ isLastPage: true, values: [
  { slug: 'r1', name: 'R1', project: { key: 'PROJ' }, public: false, links: { clone: [{ name: 'ssh', href: 'ssh://git@h:7999/proj/r1.git' }, { name: 'http', href: 'http://h:7990/scm/proj/r1.git' }], self: [{ href: 'http://h:7990/projects/PROJ/repos/r1/browse' }] } },
  { slug: 'noclone', project: { key: 'X' }, links: {} },
] });
assert.equal(bb.length, 1);
assert.equal(bb[0].owner, 'PROJ');
assert.equal(bb[0].cloneUrl, 'http://h:7990/scm/proj/r1.git');
assert.equal(bb[0].key, 'h/proj/r1');

assert.deepEqual(m.parseBases('credential.http://old.example.org:7990.provider bitbucket\ncredential.http://git.example.com:7990.provider bitbucket\ncredential.https://x.provider github\n', { 'old.example.org': 'git.example.com' }), ['http://git.example.com:7990']);

// routes: cloned flag computed live
globalThis.__stub.config.remoteRepos = bb;
globalThis.__stub.config.repos = [{ path: 'E:\\x', key: 'h/proj/r1' }];
const r = await m.routes['GET /api/remote-repos']();
assert.equal(r.repos[0].cloned, true);
assert.equal(r.repos[0].localPath, 'E:\\x');
globalThis.__stub.config.repos.push({ path: 'E:\\y', key: 'h/proj/r1' });
assert.deepEqual((await m.routes['GET /api/remote-repos']()).repos[0].localPaths, ['E:\\x', 'E:\\y']);
assert.equal(m.isStale({ remoteRepos: [] }), true);
assert.equal(m.isStale({ remoteRepos: bb, remoteFetchedAt: Date.now() }), false);
assert.equal(m.isStale({ remoteRepos: bb, remoteFetchedAt: Date.now() - 7 * 3600e3 }), true);
console.log('remote ok');
