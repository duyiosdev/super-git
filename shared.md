# Shared contracts (all agents read this + PLAN.md)

Stack: Node 24 (ESM, `"type":"module"`), zero npm deps, frontend vanilla JS (no Preact, no CDN, no build). Windows machine, git 2.54, credentials via Git Credential Manager (never store passwords/tokens on disk).
Layout:
```
server.js            (A) http server, token auth, static, merges route tables
lib/core.js          (A) shared helpers (see below)
lib/scan.js          (A) scan D:\ E:\ for .git
lib/gitroutes.js     (A) /api/git/* + /api/repos + /api/config
lib/remote.js        (B) GitHub + Bitbucket repo listing, clone
lib/scheduler.js     (B) auto fetch/pull
lib/claude.js        (B) claude CLI bridge
public/index.html, app.js, style.css   (C)
```
Route modules export `export const routes = { 'GET /api/x': async (ctx) => value }`. `ctx = {req,res,query,body}` (query = Object.fromEntries(url.searchParams), body = parsed JSON or {}). Handler returns a JSON-able value (sent as 200 JSON); throw `new Error(msg)` -> 400 `{error}`. Streaming handlers call `ctx.sse()` themselves and return `undefined` after ending.
Scheduler exports also `export function start()` called by server.js after listen.

## core.js exports (A writes, B imports)
- `loadConfig()` / `saveConfig(obj)` — sync, file `~/.my-git-client/config.json`, defaults merged:
  `{ roots:["D:\\","E:\\"], cloneRoot:"E:\\Workspaces", favorites:[], auto:{}, presets:[{name,prompt}], repos:[], remoteRepos:[] }`
  - `favorites`: array of repo `key`.
  - `auto`: `{ [localPath]: { fetch:{on:false,intervalMin:10}, pull:{on:false,intervalMin:30} } }` (absent = all off).
  - `repos`: scan cache `[{path,name,remoteUrl,key}]`; `remoteRepos`: remote cache.
- `git(cwd, args[], {onData?}) -> Promise<{stdout,stderr,code}>` — `spawn('git', args, {cwd})`, no shell, `GIT_TERMINAL_PROMPT=0`; onData(chunk,'out'|'err') for streaming.
- `normalizeUrl(url) -> "host/owner/repo"` lowercase; strips scheme, user@, port, `.git`; handles `https://host/owner/repo.git`, `git@host:owner/repo.git`, Bitbucket Server `http://host:7990/scm/proj/repo.git` -> `host/proj/repo`, and `.../projects/PROJ/repos/repo/browse`. Apply git `url.*.insteadOf` is NOT needed: legacy hosts are mapped to the canonical host via `config.hostAliases` (`{ oldHost: canonicalHost }`, edited in Settings).
- `repoKey(r) = normalizeUrl(remoteUrl) || path`.
- `assertRepo(path)` — throws unless `path` is in `config.repos` (security: only known repos).
- `credential(url) -> Promise<{username,password}>` — runs `git credential fill` with `protocol/host/path`, parses output; token kept in memory only, never logged. Use `GIT_TERMINAL_PROMPT=0` (stored creds only; fail clearly if none).
- `sse(res) -> {send(obj), end()}` — headers `text/event-stream`; each `send` writes `data: <json>\n\n`. Events: `{type:'out'|'err',text}` , `{type:'done',code}`, `{type:'error',message}`; claude adds `{type:'text',text}` and `{type:'session',id}`.

## Auth
Server binds 127.0.0.1 only, random token printed as `http://127.0.0.1:<port>/?t=<token>` (default port 4777, env PORT). Every `/api/*` request needs `X-Token` header or `t` query; check `Host` header is `127.0.0.1:<port>` or `localhost:<port>`. Static files need no token. Frontend reads `t` from URL once, keeps in sessionStorage, sends `X-Token` via fetch. Streaming endpoints are POST and read with `fetch` + ReadableStream (parse `data:` lines).

## API (all JSON unless streaming)
Config/repos (A):
- `GET /api/config` -> config (without `repos`,`remoteRepos`); `PUT /api/config` body = partial `{roots,cloneRoot,favorites,auto,presets}` merged shallowly, returns config.
- `GET /api/repos` -> `{scanning:bool, repos:[{path,name,remoteUrl,key}]}`; `POST /api/repos/scan` starts background scan (all of config.roots, stop descending at `.git`, skip node_modules/Library/$RECYCLE.BIN/System Volume Information/dot-dirs, max depth 6, skip unreadable dirs) saves cache, returns `{scanning:true}`. Scan also auto-starts on server start. `POST /api/repos/add {path}` adds a single path manually.
Git (A) — every `path` goes through `assertRepo`:
- `GET /api/git/status?path` -> `{branch,upstream,ahead,behind,files:[{path,x,y}]}` (porcelain v2; x=index y=worktree status char)
- `GET /api/git/branches?path` -> `{current,local:[{name,upstream,ahead,behind}],remote:[name]}`
- `GET /api/git/log?path&skip=0&limit=200&all=1` -> `[{hash,parents:[hash],refs:[string],author,email,date(ISO),subject}]` (all=1 means `--all`, topo order)
- `GET /api/git/commit?path&hash` -> `{hash,author,email,date,message,files:[{status,path}]}`
- `GET /api/git/diff?path&hash&file` (commit diff of one file) | `?path&file&staged=1|0` (working copy; untracked file -> show as all-added) -> `{text}` (unified diff)
- `POST /api/git/stage|unstage|discard {path,files:[...]}` -> `{ok:true}`
- `POST /api/git/commit {path,message,amend?}` -> `{ok:true}`
- `POST /api/git/checkout {path,branch}`, `/branch/create {path,name,from?}`, `/branch/delete {path,name,force?}`, `/stash/push {path,message?}`, `/stash/pop {path}` -> `{ok:true}` (error text from git stderr on failure)
- STREAMING `POST /api/git/fetch|pull|push {path}` (fetch=`fetch --all --prune`, pull=`pull --ff-only`, push=`push`)
Remote (B):
- `GET /api/remote-repos` -> `{refreshing:bool, repos:[{provider:'github'|'bitbucket',owner,name,key,cloneUrl,webUrl,private,description,cloned:bool,localPath|null}]}` from cache, `cloned` computed live by matching `key` against `config.repos`. `POST /api/remote-repos/refresh` fetches all (returns `{refreshing:true}`, runs background, cache to config). GitHub: `https://api.github.com/user/repos?per_page=100&affiliation=owner,collaborator,organization_member` paginated, credential from `credential('https://github.com')` (basic auth user:token or `Authorization: Bearer`). Bitbucket Server: for each distinct host in git config `credential.http://HOST.provider=bitbucket` (read via `git config --global --get-regexp`), `GET http://HOST/rest/api/1.0/repos?limit=100&start=N` paginated by `isLastPage/nextPageStart`, basic auth from `credential()`; cloneUrl = the link with `name:"http"`; owner = project key. Failures of one provider are returned as `errors:[{provider,message}]` and do not break the other.
- STREAMING `POST /api/clone {cloneUrl,dest}` -> `git clone --progress`; after success add the repo to `config.repos` (key via repoKey). Validate `dest` does not exist or is empty.
Auto (B):
- `GET /api/auto/log` -> last 100 `[{time,path,action:'fetch'|'pull',ok,message}]`; `GET /api/auto/status` -> `{ [path]: {ahead,behind,dirty,lastFetch(ISO|null)} }` for repos with fetch/pull configured or favorites (also updated after manual fetch is NOT required).
- Scheduler: tick every 30 s; per repo per action run when `on` and `now-last >= intervalMin`; max 3 concurrent; pull only if `status --porcelain` clean AND `merge-base --is-ancestor HEAD @{u}` (ff possible) else skip & log `skipped: dirty/diverged`. Runs `fetch --all --prune` / `pull --ff-only`. Last-run times kept in memory.
Claude (B):
- STREAMING `POST /api/claude {path,prompt,sessionId?,allowEdit?}` -> spawn `claude -p <prompt> --output-format stream-json --verbose` (+ `--resume <sessionId>`), cwd=path; Windows: spawn `C:\Users\Duy NB\.local\bin\claude.exe` resolved via PATH lookup, fallback that path. Default `--allowedTools "Read Grep Glob Bash(git log:*) Bash(git diff:*) Bash(git status:*) Bash(git show:*)"`; allowEdit adds `Edit Write`. Prompt passed as arg array (no shell). Parse each stdout JSON line: assistant text -> `{type:'text',text}`; `system/init` or `result` carrying `session_id` -> `{type:'session',id}`; end -> `{type:'done',code}`. Client disconnect kills the process. `POST /api/claude/stop {path}` kills the running one for that path.

## Frontend (C)
Single page, Fork-like 3 columns: left sidebar (search box; sections ★ Favorites, Local, GitHub, Bitbucket; remote repos not cloned shown dimmed with Clone button; each repo row: name, branch/↑↓/dirty dot from `/api/auto/status`; ★ toggle (writes `favorites` via PUT /api/config); ⏱ opens a small popover to edit that repo's `auto` fetch/pull on+interval); center: toolbar (Fetch Pull Push Stash Branch ✦Claude) + commit list with lane graph (SVG, compute lanes from `parents`) + a "Working copy" top row with change count; right/bottom: commit detail or working-copy panel (file list, stage/unstage buttons, commit message box + Commit/Amend, diff viewer with line coloring). Claude panel slides in from right: prompt box, preset buttons (from `config.presets`), "insert current commit/diff/staged diff" buttons, allowEdit toggle (default off, clearly labeled), Stop button, streamed output, keeps sessionId. Dark theme default + light toggle via CSS vars. Streaming output shown in a bottom log strip. Escape all text (no innerHTML with untrusted data).
Presets default in config: commit-message-from-staged-diff (result fills commit box), explain commit, review diff, summarize changes since last pull.
