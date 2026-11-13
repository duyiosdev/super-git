# Super Git — Plan

Git client nhỏ, nhẹ, giao diện học theo Fork, chạy trên trình duyệt (localhost).

## Hiện trạng máy (đã kiểm tra)

| Thứ | Giá trị |
|---|---|
| git | 2.54, `credential.helper=manager` (Git Credential Manager 2.7.3) |
| Git cá nhân | GitHub, tài khoản `duyiosdev` (lưu trong GCM) |
| Git công việc | Bitbucket Server `http://git.example.com:7990` (domain cũ `old.example.org` được `insteadOf` sang) |
| Node | v24.18 |
| claude CLI | `C:\Users\Duy NB\.local\bin\claude.exe` |
| gh CLI | không có — không cần |

**Credential:** app không lưu mật khẩu/token riêng. Mọi thao tác git chạy qua `git` CLI → GCM tự lo auth. Khi cần gọi REST API (liệt kê repo trên server), app lấy token bằng `git credential fill` (đúng cái GCM đang giữ), chỉ giữ trong RAM.

## Kiến trúc

```
Browser (UI tĩnh)  ──HTTP/SSE──▶  Node server (127.0.0.1)  ──spawn──▶  git / claude
                                        │
                                        ├─ GitHub REST API (token từ GCM)
                                        └─ Bitbucket Server REST API (basic auth từ GCM)
```

- **Backend:** Node 24, chỉ dùng `node:http`, `node:child_process`, `node:fs`. Không Express, không thư viện git — gọi thẳng `git` CLI (nhanh, đúng hành vi, dùng chung credential).
- **Frontend:** Preact + htm (1 file vendored, không bundler, không build step). Diff tô màu bằng CSS trên unified diff.
- **Lưu trữ:** `~/.my-git-client/config.json` (thư mục scan, favorites, lịch fetch/pull, thư mục clone mặc định).
- **Chạy:** `node server.js` → mở `http://127.0.0.1:<port>/?t=<token>`. Có thể thêm shortcut Windows Startup sau.
- **Bảo mật (bắt buộc vì server chạy được git/claude):** chỉ bind `127.0.0.1`; token ngẫu nhiên mỗi lần chạy, mọi request phải kèm token (chống web khác gọi vào localhost / DNS rebinding); kiểm `Host` header; chỉ thao tác trên repo nằm trong danh sách đã biết; truyền tham số git dạng mảng (không qua shell).

Ước lượng: ~1.500–2.500 dòng tổng, 0–1 dependency.

## Giao diện (theo Fork)

```
┌ Toolbar: Fetch · Pull · Push · Stash · Branch · ✦Claude ────────────────────┐
│ Sidebar        │ Commit list (graph · message · author · date)               │
│ ★ Favorites    │─────────────────────────────────────────────────────────────│
│ ▸ Local        │ Chi tiết commit / Working copy: file list │ Diff            │
│ ▸ GitHub       │                                                             │
│ ▸ Bitbucket    │                                         [Claude panel trượt]│
│  (repo chưa    │                                                             │
│   clone: mờ +  │                                                             │
│   nút Clone)   │                                                             │
└────────────────┴─────────────────────────────────────────────────────────────┘
```

Badge trên mỗi repo: `↑ahead ↓behind`, chấm vàng nếu có thay đổi chưa commit, thời điểm fetch cuối.

## Các phase

### P0 — Khung (nền tảng)
- `server.js`: router nhỏ, token auth, serve static, helper `git(repoPath, args)` → `{stdout, stderr, code}`.
- Config load/save.
- Scan toàn bộ ổ `D:\` và `E:\` (danh sách ổ/thư mục sửa được trong config) tìm `.git`, đọc `remote.origin.url`.
  - Gặp `.git` thì dừng, không đi sâu vào trong repo đó; bỏ qua `node_modules`, `Library`, `$RECYCLE.BIN`, `System Volume Information`, thư mục ẩn; giới hạn độ sâu ~6.
  - Scan chạy nền khi khởi động, kết quả cache vào config để mở app tức thì; có nút Rescan.
- Sidebar hiển thị repo local.

### P1 — Git cơ bản
- Log (`git log --format=...` phân trang 200 commit), chi tiết commit, diff file.
- Working copy: `status --porcelain=v2`, stage/unstage file, commit (message + amend).
- Fetch / Pull / Push, checkout branch, tạo/xoá branch, stash/pop.
- Output lệnh dài (fetch/push) stream qua SSE để thấy tiến độ.

### P2 — Repo từ server (kể cả chưa có trên máy) ⭐
- GitHub: lấy cả repo cá nhân lẫn repo của mọi org anh tham gia — `GET /user/repos?per_page=100&affiliation=owner,collaborator,organization_member` (phân trang), nhóm theo owner/org.
- Bitbucket Server: `GET /rest/api/1.0/repos?limit=1000` (phân trang `start`), nhóm theo Project.
- Khớp với repo local theo URL đã chuẩn hoá (bỏ `.git`, `https/ssh`, áp `insteadOf`) → đánh dấu "đã clone" / "chưa clone".
- Nút **Clone** → chọn thư mục (mặc định `E:\Workspaces\<repo>`, sửa được) → `git clone` stream tiến độ.
- Cache danh sách vào config, nút Refresh.

### P3 — Favorites + Auto fetch/pull ⭐
- Sao ★ trên repo (local hoặc remote). Section Favorites ở đầu sidebar, kéo thả sắp xếp.
- Mặc định **tắt hết**. Anh tự bật và cài riêng cho từng repo, fetch và pull độc lập nhau:
  `{ fetch: {on, intervalMin}, pull: {on, intervalMin} }` — vd fetch 5 phút, pull 30 phút. Không có cài đặt toàn cục.
- Cài đặt ngay trên repo (chuột phải / icon ⏱ trong sidebar).
- Scheduler trong server đọc cài đặt này; `fetch --all --prune` theo lịch. `pull` **chỉ khi** working tree sạch và fast-forward được (`pull --ff-only`); nếu không → chỉ fetch + báo trên badge. Không bao giờ tự merge/rebase/đè thay đổi.
- Chạy tuần tự / giới hạn 2–3 repo song song để không nghẽn mạng. Log kết quả từng lần.
- Thông báo trình duyệt (Notification API) khi có commit mới trên repo favorite.

### P4 — Claude CLI ⭐
- Panel chat bên phải; mỗi lần gửi: `claude -p "<prompt>" --output-format stream-json --verbose` với `cwd` = repo đang mở, stream về UI qua SSE.
- Giữ hội thoại bằng `--resume <session_id>` (lấy từ output stream).
- Chèn ngữ cảnh 1 click: commit đang chọn, diff đang xem, staged diff.
- Preset prompt (sửa được trong config): "Viết commit message từ staged diff" (kết quả điền thẳng vào ô commit), "Giải thích commit này", "Review diff", "Tóm tắt thay đổi từ lần pull trước".
- Quyền tool: mặc định chỉ cho đọc (`--allowedTools "Read Grep Glob Bash(git log:*) Bash(git diff:*) Bash(git status:*) Bash(git show:*)"`); có công tắc "cho phép sửa file" rõ ràng trên panel.
- Nút Stop → kill process.

### P5 — Hoàn thiện
- Vẽ commit graph dạng lane như Fork (thuật toán gán lane từ parent hash, render SVG/canvas).
- Phím tắt, dark/light theme, tìm kiếm commit / repo.
- Blame, file history (nếu cần).

## Thứ tự & ước lượng

| Phase | Nội dung | Ước lượng |
|---|---|---|
| P0 | Khung + scan local | 0.5 ngày |
| P1 | Git cơ bản | 1.5–2 ngày |
| P2 | Repo từ GitHub + Bitbucket, clone | 1 ngày |
| P3 | Favorites + auto fetch/pull | 1 ngày |
| P4 | Claude panel | 1 ngày |
| P5 | Graph lane + polish | 1–2 ngày |

P2–P4 (3 tính năng anh cần nhất) độc lập nhau sau khi xong P0–P1, có thể làm song song.

## Không làm (trừ khi anh cần)
Merge conflict editor 3 chiều, interactive rebase UI, submodule, LFS UI, Git Flow, tạo PR, đa người dùng / chạy từ xa, Electron/Tauri (web localhost là đủ; bọc Tauri sau nếu muốn app riêng).

## Đã chốt
1. Scan repo local: toàn bộ ổ `D:\` và `E:\`. Clone mới mặc định vào `E:\Workspaces`.
2. Auto fetch/pull: mặc định tắt; anh tự bật và cài tần suất riêng cho từng repo, fetch và pull tách riêng.
3. GitHub: lấy cả repo cá nhân và repo của mọi org anh tham gia.
