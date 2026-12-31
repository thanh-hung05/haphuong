/**
 * Server Control Center (Shared by Dual Access Flow in index.html & admin.html)
 * Provides:
 * - Real 6-card Dashboard Health Monitor (never fakes Connected)
 * - Supabase Cloud Connection Form + TEST SERVER CONNECTION + SAVE + GENERATE config.js + DISCONNECT
 * - Supabase Auth + site_admins verification
 * - Database Overview (admin_db_overview RPC)
 * - Storage Manager (new-year-media: music/, backgrounds/, decorations/, photos/)
 * - Music Manager (upload, validate existence, select, loop, preview)
 * - Letter Management (Mobile/Desktop live preview + real Supabase update)
 * - Guest Replies (filters: all/new/read/archived, mark read/archived, delete, Realtime)
 * - System Settings & Security/Logs
 */
window.ServerControlCenter = (() => {
  'use strict';

  const BUCKET = 'new-year-media';
  const STORAGE_FOLDERS = ['music', 'backgrounds', 'decorations', 'photos'];

  const NAV_ITEMS = [
    { id: 'dashboard', icon: '📊', label: 'Dashboard' },
    { id: 'connection', icon: '🔌', label: 'Supabase Connection' },
    { id: 'database', icon: '🗄️', label: 'Database' },
    { id: 'storage', icon: '☁️', label: 'Storage Manager' },
    { id: 'music', icon: '🎵', label: 'Music Manager' },
    { id: 'letter', icon: '💌', label: 'Letter Management' },
    { id: 'replies', icon: '💬', label: 'Guest Replies' },
    { id: 'auth', icon: '🔐', label: 'Authentication' },
    { id: 'settings', icon: '⚙️', label: 'System Settings' },
    { id: 'security', icon: '🛡️', label: 'Security & Logs' }
  ];

  const state = {
    activeTab: 'dashboard',
    hostEl: null,
    onExitToEnvelope: null,
    supabase: null,
    session: null,
    isAdmin: false,
    testPassed: false,
    testedUrl: '',
    testedKey: '',
    currentContent: null,
    replies: [],
    replyFilter: 'all',
    storageFolder: 'music',
    repliesChannel: null,
    logs: [],
    services: {
      supabase: { label: 'SUPABASE STATUS', status: 'not_configured', detail: 'Chưa kiểm tra', checkedAt: '—' },
      database: { label: 'DATABASE STATUS', status: 'not_configured', detail: 'Chưa kiểm tra', checkedAt: '—' },
      storage: { label: 'STORAGE STATUS', status: 'not_configured', detail: 'Chưa kiểm tra', checkedAt: '—' },
      functions: { label: 'EDGE FUNCTIONS STATUS', status: 'not_configured', detail: 'Chưa kiểm tra', checkedAt: '—' },
      music: { label: 'MUSIC STATUS', status: 'not_configured', detail: 'Chưa kiểm tra', checkedAt: '—' },
      website: { label: 'WEBSITE STATUS', status: 'not_configured', detail: 'Chưa kiểm tra', checkedAt: '—' }
    }
  };

  function addLog(level, message) {
    const time = new Date().toLocaleTimeString('vi-VN');
    state.logs.unshift({ time, level, message });
    if (state.logs.length > 50) state.logs.pop();
    renderLogs();
  }

  function formatTime(iso) {
    if (!iso || iso === '—') return '—';
    try {
      return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));
    } catch {
      return iso;
    }
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes)) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function statusText(s) {
    return {
      connected: 'Connected',
      disconnected: 'Disconnected',
      connecting: 'Connecting...',
      error: 'Error',
      not_configured: 'Not Configured'
    }[s] || 'Not Configured';
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildShellHTML() {
    const navButtons = NAV_ITEMS.map(
      (item, idx) => `
      <button type="button" class="scc-nav-btn ${idx === 0 ? 'is-active' : ''}" data-scc-tab="${item.id}">
        <span aria-hidden="true">${item.icon}</span>
        <span>${item.label}</span>
      </button>`
    ).join('');

    return `
    <div class="scc-root">
      <div class="scc-drawer-backdrop" id="scc-drawer-backdrop"></div>
      <aside class="scc-sidebar" id="scc-sidebar" aria-label="Điều hướng Server Control Center">
        <div class="scc-brand">
          <div class="scc-brand__eyebrow">HAPPY NEW YEAR 2027</div>
          <div class="scc-brand__title">SERVER CONTROL CENTER</div>
        </div>
        <nav class="scc-nav">${navButtons}</nav>
        <div class="scc-sidebar-foot">
          <span class="scc-badge scc-badge--not_configured" id="scc-sidebar-auth-badge">Chưa đăng nhập Admin</span>
          <button type="button" class="scc-btn-secondary" id="scc-btn-exit-guest">Về màn hình thiệp</button>
        </div>
      </aside>

      <div class="scc-main">
        <header class="scc-topbar">
          <div class="scc-topbar__left">
            <button type="button" class="scc-menu-btn" id="scc-menu-btn" aria-label="Mở menu quản trị">☰</button>
            <div>
              <h1 style="font-family:'Playfair Display',Georgia,serif;font-size:clamp(1.15rem,3vw,1.5rem);color:#E0F2FE;">
                SERVER CONTROL CENTER
              </h1>
              <p style="font-size:0.8rem;color:rgba(255,249,252,0.68);" id="scc-config-origin-note">
                Đang đọc cấu hình...
              </p>
            </div>
          </div>
          <div class="scc-topbar__right">
            <span class="scc-badge scc-badge--not_configured" id="scc-top-conn-badge">Not Configured</span>
            <button type="button" class="scc-btn-secondary" id="scc-btn-run-all-checks">Kiểm tra máy chủ</button>
          </div>
        </header>

        <!-- 1. DASHBOARD -->
        <section class="scc-panel is-active" id="scc-panel-dashboard">
          <div class="scc-status-grid" id="scc-status-grid"></div>
          <div class="scc-card">
            <h2 class="scc-card__title">Tổng quan vận hành</h2>
            <p class="scc-card__desc">
              Trạng thái chỉ chuyển sang <strong>Connected</strong> sau khi kiểm tra thực tế từng dịch vụ trên Supabase Cloud.
            </p>
            <div style="display:flex;flex-wrap:wrap;gap:0.75rem;">
              <button type="button" class="scc-btn-primary" data-jump-tab="connection">Cấu hình kết nối Supabase</button>
              <button type="button" class="scc-btn-secondary" data-jump-tab="auth">Đăng nhập Admin (Supabase Auth)</button>
            </div>
          </div>
        </section>

        <!-- 2. SUPABASE CONNECTION -->
        <section class="scc-panel" id="scc-panel-connection">
          <div class="scc-card">
            <h2 class="scc-card__title">SUPABASE CLOUD CONNECTION</h2>
            <p class="scc-card__desc">
              Chỉ nhập <strong>Project URL</strong> và <strong>Publishable Key</strong> (hoặc anon public key). Tuyệt đối không nhập Database Password hay khóa bí mật server vào trình duyệt.
            </p>

            <div class="scc-alert scc-alert--info" id="scc-local-override-banner" style="display:none;">
              Đang sử dụng cấu hình lưu cục bộ trên trình duyệt này (<code>localStorage</code>). Để áp dụng cho toàn bộ khách truy cập trên GitHub Pages, hãy nhấn <strong>GENERATE config.js</strong> và thay file vào repository.
            </div>

            <div class="scc-field">
              <label class="scc-label" for="scc-inp-url">SUPABASE PROJECT URL</label>
              <input type="url" id="scc-inp-url" class="scc-input" placeholder="https://your-project.supabase.co" autocomplete="off" />
              <p class="scc-help">Nhập địa chỉ Project URL được cung cấp trong Supabase Dashboard.</p>
            </div>

            <div class="scc-field">
              <label class="scc-label" for="scc-inp-key">SUPABASE PUBLISHABLE KEY</label>
              <input type="password" id="scc-inp-key" class="scc-input" placeholder="sb_publishable_..." autocomplete="off" />
              <p class="scc-help">Nhập khóa công khai để website kết nối với Supabase API.</p>
              <div class="scc-key-toolbar">
                <button type="button" class="scc-btn-secondary" id="scc-btn-toggle-key">Hiện khóa</button>
                <button type="button" class="scc-btn-secondary" id="scc-btn-copy-key">Sao chép</button>
                <button type="button" class="scc-btn-secondary" id="scc-btn-clear-conn">Xóa dữ liệu nhập</button>
              </div>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:0.75rem;margin-top:1rem;">
              <button type="button" class="scc-btn-primary" id="scc-btn-test-conn">TEST SERVER CONNECTION</button>
              <button type="button" class="scc-btn-pink" id="scc-btn-save-conn" disabled>SAVE SERVER CONFIGURATION</button>
              <button type="button" class="scc-btn-secondary" id="scc-btn-gen-config">GENERATE config.js</button>
              <button type="button" class="scc-btn-danger" id="scc-btn-disconnect">DISCONNECT SERVER</button>
            </div>

            <div id="scc-conn-feedback" style="margin-top:1rem;"></div>

            <div class="scc-table-wrap" style="margin-top:1rem;">
              <table class="scc-table">
                <thead>
                  <tr>
                    <th>Dịch vụ</th>
                    <th>Trạng thái</th>
                    <th>Chi tiết kiểm tra thực tế</th>
                  </tr>
                </thead>
                <tbody id="scc-conn-results-body">
                  <tr><td colspan="3" style="opacity:0.7;">Nhấn <strong>TEST SERVER CONNECTION</strong> để kiểm tra từng dịch vụ.</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- 3. DATABASE MANAGEMENT -->
        <section class="scc-panel" id="scc-panel-database">
          <div class="scc-card">
            <h2 class="scc-card__title">Quản lý Database (PostgreSQL + RLS)</h2>
            <p class="scc-card__desc">Kiểm tra các bảng <code>site_content</code>, <code>guest_replies</code>, <code>site_admins</code>, <code>unlock_attempts</code> và trạng thái RLS.</p>
            <div id="scc-db-gate"></div>
            <div style="display:flex;flex-wrap:wrap;gap:0.65rem;margin-bottom:1rem;">
              <button type="button" class="scc-btn-primary" id="scc-btn-refresh-db">Kiểm tra Database &amp; RLS</button>
            </div>
            <div class="scc-table-wrap">
              <table class="scc-table">
                <thead>
                  <tr>
                    <th>Tên bảng</th>
                    <th>Row Level Security (RLS)</th>
                    <th>Số lượng bản ghi</th>
                  </tr>
                </thead>
                <tbody id="scc-db-table-body">
                  <tr><td colspan="3" style="opacity:0.7;">Đăng nhập Admin và nhấn "Kiểm tra Database &amp; RLS".</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- 4. STORAGE MANAGER -->
        <section class="scc-panel" id="scc-panel-storage">
          <div class="scc-card">
            <h2 class="scc-card__title">Storage Manager — Bucket <code>new-year-media</code></h2>
            <p class="scc-card__desc">Bucket ở chế độ Private. Chỉ tài khoản quản trị trong <code>site_admins</code> mới có quyền tải lên, nghe thử hoặc xóa file.</p>
            <div id="scc-storage-gate"></div>
            <div style="display:flex;flex-wrap:wrap;gap:0.5rem;margin-bottom:1rem;" id="scc-storage-folder-tabs">
              ${STORAGE_FOLDERS.map(
                (f, i) => `<button type="button" class="scc-btn-secondary ${i === 0 ? 'is-selected-folder' : ''}" data-folder="${f}">${f}/</button>`
              ).join('')}
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:0.75rem;align-items:center;margin-bottom:1rem;">
              <input type="file" id="scc-storage-file-input" class="scc-input" style="flex:1;min-width:220px;" />
              <button type="button" class="scc-btn-primary" id="scc-btn-storage-upload">Tải file lên Storage</button>
            </div>
            <div id="scc-storage-msg"></div>
            <audio id="scc-storage-audio-preview" controls style="width:100%;margin:0.75rem 0;"></audio>
            <div class="scc-table-wrap">
              <table class="scc-table">
                <thead>
                  <tr>
                    <th>Tên file</th>
                    <th>Loại</th>
                    <th>Dung lượng</th>
                    <th>Cập nhật</th>
                    <th>Quyền</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody id="scc-storage-list-body">
                  <tr><td colspan="6" style="opacity:0.7;">Chưa tải danh sách Storage.</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- 5. MUSIC MANAGER -->
        <section class="scc-panel" id="scc-panel-music">
          <div class="scc-card">
            <h2 class="scc-card__title">Music Manager — Happy New Year MP3</h2>
            <p class="scc-card__desc">Quản lý nguồn phát nhạc sau khi mở khóa thiệp. Hệ thống xác minh file tồn tại trước khi lưu cấu hình mới.</p>
            <div id="scc-music-gate"></div>
            <form id="scc-music-form">
              <div class="scc-grid-2">
                <div class="scc-field">
                  <label class="scc-label" for="scc-music-source">Nguồn nhạc</label>
                  <select id="scc-music-source" class="scc-select">
                    <option value="supabase">Supabase Storage (Signed URL)</option>
                    <option value="github">GitHub Assets (assets/happy-new-year.mp3)</option>
                  </select>
                </div>
                <div class="scc-field">
                  <label class="scc-label" for="scc-music-path">Đường dẫn Storage</label>
                  <input type="text" id="scc-music-path" class="scc-input" placeholder="music/happy-new-year.mp3" />
                </div>
              </div>
              <div class="scc-field" style="display:flex;align-items:center;gap:0.6rem;">
                <input type="checkbox" id="scc-music-loop" style="width:18px;height:18px;accent-color:#FF8FB8;" />
                <label for="scc-music-loop" style="font-size:0.9rem;">Lặp lại bài nhạc sau khi kết thúc</label>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:0.65rem;margin-bottom:1rem;">
                <button type="submit" class="scc-btn-primary" id="scc-btn-save-music">Lưu cấu hình nhạc</button>
                <button type="button" class="scc-btn-secondary" id="scc-btn-verify-music">Kiểm tra đường dẫn &amp; Nghe thử</button>
              </div>
              <div id="scc-music-msg"></div>
              <audio id="scc-music-preview" controls style="width:100%;"></audio>
            </form>
          </div>
        </section>

        <!-- 6. LETTER MANAGEMENT -->
        <section class="scc-panel" id="scc-panel-letter">
          <div class="scc-card">
            <h2 class="scc-card__title">Letter Management — Nội dung thiệp 2027</h2>
            <p class="scc-card__desc">Chỉnh sửa nội dung thiệp Dương lịch 2027 gửi Hà Phương và xem trước trên giao diện Mobile / Desktop.</p>
            <div id="scc-letter-gate"></div>
            <div class="scc-grid-2">
              <form id="scc-letter-form">
                <div class="scc-grid-2">
                  <div class="scc-field">
                    <label class="scc-label" for="scc-let-recipient">Tên người nhận</label>
                    <input type="text" id="scc-let-recipient" class="scc-input" required />
                  </div>
                  <div class="scc-field">
                    <label class="scc-label" for="scc-let-sender">Tên người gửi</label>
                    <input type="text" id="scc-let-sender" class="scc-input" required />
                  </div>
                </div>
                <div class="scc-grid-2">
                  <div class="scc-field">
                    <label class="scc-label" for="scc-let-title">Tiêu đề sự kiện</label>
                    <input type="text" id="scc-let-title" class="scc-input" required />
                  </div>
                  <div class="scc-field">
                    <label class="scc-label" for="scc-let-date">Ngày sự kiện</label>
                    <input type="text" id="scc-let-date" class="scc-input" required />
                  </div>
                </div>
                <div class="scc-field">
                  <label class="scc-label" for="scc-let-subtitle">Câu giới thiệu</label>
                  <input type="text" id="scc-let-subtitle" class="scc-input" />
                </div>
                <div class="scc-grid-2">
                  <div class="scc-field">
                    <label class="scc-label" for="scc-let-greeting">Lời chào</label>
                    <input type="text" id="scc-let-greeting" class="scc-input" required />
                  </div>
                  <div class="scc-field">
                    <label class="scc-label" for="scc-let-signature">Chữ ký</label>
                    <input type="text" id="scc-let-signature" class="scc-input" required />
                  </div>
                </div>
                <div class="scc-field">
                  <label class="scc-label" for="scc-let-body">Nội dung lá thư</label>
                  <textarea id="scc-let-body" class="scc-textarea" required></textarea>
                </div>
                <div class="scc-field">
                  <label class="scc-label" for="scc-let-secret-title">Tiêu đề hộp quà bí mật</label>
                  <input type="text" id="scc-let-secret-title" class="scc-input" />
                </div>
                <div class="scc-field">
                  <label class="scc-label" for="scc-let-secret-body">Nội dung hộp quà</label>
                  <textarea id="scc-let-secret-body" class="scc-textarea" style="min-height:105px;"></textarea>
                </div>
                <div id="scc-letter-msg"></div>
                <button type="submit" class="scc-btn-pink" id="scc-btn-save-letter">Lưu nội dung thiệp lên Supabase</button>
              </form>

              <div class="scc-preview-shell">
                <div style="display:flex;gap:0.5rem;margin-bottom:0.85rem;">
                  <button type="button" class="scc-btn-secondary" id="scc-prev-desktop">Desktop</button>
                  <button type="button" class="scc-btn-secondary" id="scc-prev-mobile">Mobile (360px)</button>
                </div>
                <div class="scc-preview-paper" id="scc-preview-paper">
                  <h3 id="scc-prev-greeting">Gửi Hà Phương,</h3>
                  <div class="scc-preview-paper__body" id="scc-prev-body"></div>
                  <p class="scc-preview-paper__sig" id="scc-prev-sig">From: Thanh Hưng</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 7. GUEST REPLIES -->
        <section class="scc-panel" id="scc-panel-replies">
          <div class="scc-card">
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.75rem;margin-bottom:0.85rem;">
              <div>
                <h2 class="scc-card__title">Guest Replies — Lời hồi đáp từ Hà Phương</h2>
                <p id="scc-realtime-status" style="font-size:0.82rem;color:rgba(255,249,252,0.7);">Realtime chưa bật</p>
              </div>
              <button type="button" class="scc-btn-secondary" id="scc-btn-refresh-replies">Tải lại</button>
            </div>
            <div id="scc-replies-gate"></div>
            <div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-bottom:1rem;" id="scc-reply-filters">
              <button type="button" class="scc-btn-secondary" data-filter="all">Tất cả</button>
              <button type="button" class="scc-btn-secondary" data-filter="new">Chưa đọc</button>
              <button type="button" class="scc-btn-secondary" data-filter="read">Đã đọc</button>
              <button type="button" class="scc-btn-secondary" data-filter="archived">Đã lưu trữ</button>
            </div>
            <div class="scc-item-list" id="scc-replies-list"></div>
          </div>
        </section>

        <!-- 8. AUTHENTICATION -->
        <section class="scc-panel" id="scc-panel-auth">
          <div class="scc-card" style="max-width:520px;">
            <h2 class="scc-card__title">Admin Authentication (Supabase Auth)</h2>
            <p class="scc-card__desc">
              Mã điều hướng chỉ mở giao diện thiết lập. Mọi thao tác đọc/sửa Database, Storage và Replies bắt buộc phải đăng nhập Supabase Auth và nằm trong bảng <code>site_admins</code>.
            </p>
            <div id="scc-auth-state-box"></div>
            <form id="scc-auth-form">
              <div class="scc-field">
                <label class="scc-label" for="scc-auth-email">Email quản trị</label>
                <input type="email" id="scc-auth-email" class="scc-input" autocomplete="username" placeholder="admin@example.com" required />
              </div>
              <div class="scc-field">
                <label class="scc-label" for="scc-auth-pass">Mật khẩu tài khoản</label>
                <input type="password" id="scc-auth-pass" class="scc-input" autocomplete="current-password" placeholder="••••••••" required />
              </div>
              <div id="scc-auth-msg"></div>
              <div style="display:flex;flex-wrap:wrap;gap:0.65rem;">
                <button type="submit" class="scc-btn-primary" id="scc-btn-auth-login">Đăng nhập Supabase Auth</button>
                <button type="button" class="scc-btn-danger" id="scc-btn-auth-logout" style="display:none;">Đăng xuất</button>
              </div>
            </form>
          </div>
        </section>

        <!-- 9. SYSTEM SETTINGS -->
        <section class="scc-panel" id="scc-panel-settings">
          <div class="scc-card" style="max-width:680px;">
            <h2 class="scc-card__title">System Settings — Trạng thái hoạt động website</h2>
            <p class="scc-card__desc">Kiểm soát trạng thái xuất bản của tấm thiệp và xem trước trải nghiệm người nhận.</p>
            <div id="scc-settings-gate"></div>
            <div class="scc-field">
              <label class="scc-label" for="scc-set-published">Trạng thái website</label>
              <select id="scc-set-published" class="scc-select">
                <option value="true">Đang hoạt động (Cho phép mở khóa thiệp)</option>
                <option value="false">Tạm đóng bảo trì</option>
              </select>
            </div>
            <div id="scc-settings-msg"></div>
            <div style="display:flex;flex-wrap:wrap;gap:0.65rem;">
              <button type="button" class="scc-btn-primary" id="scc-btn-save-settings">Lưu trạng thái website</button>
              <a href="index.html" class="scc-btn-secondary">Mở trang thiệp (index.html)</a>
            </div>
          </div>
        </section>

        <!-- 10. SECURITY & LOGS -->
        <section class="scc-panel" id="scc-panel-security">
          <div class="scc-card">
            <h2 class="scc-card__title">Security &amp; Diagnostic Logs</h2>
            <p class="scc-card__desc">Không lưu mật khẩu, token hay secret key vào trình duyệt hoặc nhật ký lỗi.</p>
            <div class="scc-alert scc-alert--ok">
              • RLS bật trên cả 4 bảng (<code>site_content</code>, <code>guest_replies</code>, <code>site_admins</code>, <code>unlock_attempts</code>).<br />
              • Mật khẩu mở thiệp xác minh phía Edge Function qua Secret <code>SITE_PASSWORD</code>.<br />
              • Bucket <code>new-year-media</code> đặt chế độ Private + Signed URL.
            </div>
            <div class="scc-log-box" id="scc-log-box"></div>
          </div>
        </section>
      </div>
    </div>`;
  }

  function renderDashboardCards() {
    const grid = document.getElementById('scc-status-grid');
    if (!grid) return;
    grid.innerHTML = Object.entries(state.services)
      .map(
        ([key, svc]) => `
      <article class="scc-service-card">
        <div class="scc-service-card__top">
          <span class="scc-service-card__name">${escapeHtml(svc.label)}</span>
          <span class="scc-badge scc-badge--${svc.status}">${statusText(svc.status)}</span>
        </div>
        <p class="scc-service-card__detail">${escapeHtml(svc.detail)}</p>
        <div class="scc-service-card__foot">
          <span>Kiểm tra: ${escapeHtml(svc.checkedAt)}</span>
          <button type="button" class="scc-btn-secondary" style="min-height:32px;padding:0.25rem 0.7rem;font-size:0.75rem;" data-recheck="${key}">Kiểm tra lại</button>
        </div>
      </article>`
      )
      .join('');

    grid.querySelectorAll('[data-recheck]').forEach((btn) => {
      btn.addEventListener('click', () => runConnectionCheck());
    });

    // Update top connection badge from real Supabase API + DB state
    const topBadge = document.getElementById('scc-top-conn-badge');
    const overall = state.services.supabase.status;
    topBadge.className = `scc-badge scc-badge--${overall}`;
    topBadge.textContent = statusText(overall);
  }

  function renderLogs() {
    const box = document.getElementById('scc-log-box');
    if (!box) return;
    if (!state.logs.length) {
      box.innerHTML = '<div style="opacity:0.65;">Chưa có sự kiện nào được ghi nhận.</div>';
      return;
    }
    box.innerHTML = state.logs
      .map(
        (l) =>
          `<div><span style="color:#94A3B8;">[${escapeHtml(l.time)}]</span> <strong style="color:${
            l.level === 'error' ? '#FDA4AF' : l.level === 'ok' ? '#6EE7B7' : '#67E8F9'
          };">${escapeHtml(l.level.toUpperCase())}</strong>: ${escapeHtml(l.message)}</div>`
      )
      .join('');
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    state.hostEl.querySelectorAll('.scc-nav-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.sccTab === tabId));
    state.hostEl.querySelectorAll('.scc-panel').forEach((p) => p.classList.toggle('is-active', p.id === `scc-panel-${tabId}`));

    // Close mobile drawer on navigation
    document.getElementById('scc-sidebar')?.classList.remove('is-open');
    document.getElementById('scc-drawer-backdrop')?.classList.remove('is-open');
  }

  function showBanner(elId, kind, html) {
    const el = document.getElementById(elId);
    if (!el) return;
    el.innerHTML = html ? `<div class="scc-alert scc-alert--${kind}">${html}</div>` : '';
  }

  function updateAdminGates() {
    const msg = !window.SupabaseClientFactory.isConfigured()
      ? 'Chưa cấu hình kết nối Supabase. Hãy vào tab <strong>Supabase Connection</strong> trước.'
      : !state.isAdmin
      ? 'Chức năng này yêu cầu đăng nhập tài khoản quản trị trong tab <strong>Authentication</strong>.'
      : '';

    ['scc-db-gate', 'scc-storage-gate', 'scc-music-gate', 'scc-letter-gate', 'scc-replies-gate', 'scc-settings-gate'].forEach(
      (id) => showBanner(id, 'warn', msg)
    );

    const badge = document.getElementById('scc-sidebar-auth-badge');
    if (badge) {
      badge.className = `scc-badge scc-badge--${state.isAdmin ? 'connected' : 'not_configured'}`;
      badge.textContent = state.isAdmin ? `Admin: ${state.session?.user?.email || 'Verified'}` : 'Chưa đăng nhập Admin';
    }
  }

  async function runConnectionCheck(customUrl, customKey) {
    const url = (customUrl ?? document.getElementById('scc-inp-url')?.value ?? '').trim();
    const key = (customKey ?? document.getElementById('scc-inp-key')?.value ?? '').trim();
    const nowLabel = new Date().toLocaleTimeString('vi-VN');

    const urlCheck = window.SupabaseClientFactory.validateUrlFormat(url);
    const keyCheck = window.SupabaseClientFactory.validatePublishableKey(key);

    const tbody = document.getElementById('scc-conn-results-body');
    const feedback = document.getElementById('scc-conn-feedback');

    if (!urlCheck.ok || !keyCheck.ok) {
      state.testPassed = false;
      document.getElementById('scc-btn-save-conn').disabled = true;
      const errMsg = !urlCheck.ok ? urlCheck.error : keyCheck.error;
      showBanner('scc-conn-feedback', 'err', `<strong>Lỗi định dạng:</strong> ${escapeHtml(errMsg)}`);
      Object.keys(state.services).forEach((k) => {
        state.services[k] = { ...state.services[k], status: 'not_configured', detail: errMsg, checkedAt: nowLabel };
      });
      renderDashboardCards();
      return;
    }

    // Set Connecting state across cards
    Object.keys(state.services).forEach((k) => {
      state.services[k] = { ...state.services[k], status: 'connecting', detail: 'Đang kiểm tra kết nối...', checkedAt: nowLabel };
    });
    renderDashboardCards();
    showBanner('scc-conn-feedback', 'info', '<span class="scc-spinner"></span> Đang kiểm tra lần lượt API, Database, Storage, Edge Functions và Auth...');

    const cleanUrl = urlCheck.value;
    const cleanKey = keyCheck.value;
    const rows = [];

    // 1. Kiểm tra Supabase API bằng Auth Health endpoint (Publishable Key qua header apikey)
    let apiOk = false;
    let apiDetail = '';
    try {
      const res = await fetch(`${cleanUrl}/auth/v1/health`, {
        method: 'GET',
        headers: { apikey: cleanKey }
      });
      if (res.ok) {
        apiOk = true;
        apiDetail = `HTTP ${res.status}: Supabase API phản hồi bình thường.`;
      } else if (res.status === 401 || res.status === 403) {
        apiDetail = `HTTP ${res.status}: Publishable Key không hợp lệ hoặc bị từ chối.`;
      } else {
        apiDetail = `HTTP ${res.status}: Supabase API từ chối yêu cầu.`;
      }
    } catch {
      apiDetail = 'Lỗi mạng hoặc sai Project URL.';
    }
    rows.push({ name: 'Supabase API', ok: apiOk, status: apiOk ? 'connected' : 'error', detail: apiDetail });

    // 2. Database via health_check() RPC
    let dbOk = false;
    let dbDetail = '';
    let bucketReadyFromRpc = false;
    if (apiOk) {
      try {
        const tempClient = window.SupabaseClientFactory.createTempClient(cleanUrl, cleanKey);
        const { data: hc, error: hcErr } = await tempClient.rpc('health_check');
        if (hcErr) {
          if (hcErr.code === 'PGRST202' || String(hcErr.message).includes('health_check')) {
            dbDetail = 'Chưa chạy hàm health_check() trong SQL Editor (chạy file 001/002 SQL migration).';
          } else {
            dbDetail = `Lỗi Database (${hcErr.code || 'DB'}): ${hcErr.message}`;
          }
        } else if (hc?.ok) {
          dbOk = true;
          bucketReadyFromRpc = Boolean(hc.storage_bucket_ready);
          dbDetail = `4 bảng sẵn sàng • RLS bật trên ${hc.rls_enabled_tables}/4 bảng.`;
        } else {
          dbDetail = 'Một số bảng chưa được tạo trong Database. Hãy chạy lại 001_initial_schema.sql.';
        }
      } catch (err) {
        dbDetail = `Không kiểm tra được Database: ${err?.message || 'Lỗi mạng'}`;
      }
    } else {
      dbDetail = 'Bỏ qua vì Supabase API chưa kết nối.';
    }
    rows.push({ name: 'Database', ok: dbOk, status: dbOk ? 'connected' : 'error', detail: dbDetail });

    // 3. Storage bucket new-year-media + quyền truy cập
    let storageOk = false;
    let storageDetail = '';
    if (bucketReadyFromRpc) {
      if (state.isAdmin && state.supabase) {
        const { error: listErr } = await state.supabase.storage.from(BUCKET).list('music', { limit: 1 });
        if (!listErr) {
          storageOk = true;
          storageDetail = 'Bucket private new-year-media sẵn sàng (quyền Admin đã xác minh).';
        } else {
          storageDetail = `Bucket tồn tại nhưng lỗi truy cập Storage (${listErr.message}).`;
        }
      } else {
        storageOk = true;
        storageDetail = 'Bucket private new-year-media sẵn sàng (đăng nhập Admin để quản lý file).';
      }
    } else if (apiOk) {
      storageDetail = dbOk
        ? 'Chưa thấy bucket new-year-media trong Supabase Storage.'
        : 'Chưa xác minh được Storage do thiếu health_check() RPC.';
    } else {
      storageDetail = 'Chưa kết nối.';
    }
    rows.push({ name: 'Storage', ok: storageOk, status: storageOk ? 'connected' : 'error', detail: storageDetail });

    // 4. Edge Functions (kiểm tra server-health, unlock-letter, submit-reply)
    let fnOk = false;
    let fnDetail = '';
    if (apiOk) {
      try {
        const res = await fetch(`${cleanUrl}/functions/v1/server-health`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: cleanKey }
        });
        const fnData = await res.json().catch(() => null);
        if (res.ok && fnData?.edge_runtime === 'active') {
          const sr = fnData.secrets_ready || {};
          const missingSecrets = [];
          if (!sr.site_password) missingSecrets.push('SITE_PASSWORD');
          if (!sr.unlock_token_secret) missingSecrets.push('UNLOCK_TOKEN_SECRET');
          if (!sr.admin_access_code) missingSecrets.push('ADMIN_ACCESS_CODE');

          // Also verify unlock-letter and submit-reply are deployed & reachable without Gateway JWT block
          const [unlockProbe, replyProbe] = await Promise.allSettled([
            fetch(`${cleanUrl}/functions/v1/unlock-letter`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', apikey: cleanKey },
              body: '{}'
            }),
            fetch(`${cleanUrl}/functions/v1/submit-reply`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', apikey: cleanKey },
              body: '{}'
            })
          ]);

          const missingFns = [];
          if (unlockProbe.status !== 'fulfilled' || unlockProbe.value.status === 404 || (unlockProbe.value.status === 401 && !(await unlockProbe.value.clone().json().catch(() => null))?.code)) {
            missingFns.push('unlock-letter');
          }
          if (replyProbe.status !== 'fulfilled' || replyProbe.value.status === 404 || (replyProbe.value.status === 401 && !(await replyProbe.value.clone().json().catch(() => null))?.code)) {
            missingFns.push('submit-reply');
          }

          if (fnData.ok && missingSecrets.length === 0 && missingFns.length === 0) {
            fnOk = true;
            fnDetail = `Active (3/3 Functions) • DB: OK • Storage: OK • Đủ 3 Secrets (RLS ${fnData.rls_enabled_tables || 4}/4).`;
          } else if (missingFns.length > 0) {
            fnDetail = `server-health Active, nhưng chưa deploy hoặc chưa tắt Verify JWT cho: ${missingFns.join(', ')}.`;
          } else if (missingSecrets.length > 0) {
            fnDetail = `Active nhưng thiếu Function Secrets: ${missingSecrets.join(', ')}.`;
          } else {
            const diag = fnData.diagnostics || {};
            fnDetail = diag.db_error_message || diag.storage_error_message || 'Edge Function chạy nhưng kiểm tra DB/Storage thất bại.';
          }
        } else if (res.status === 401 || res.status === 403) {
          fnDetail = `HTTP ${res.status}: Edge Function đang bật Verify JWT. Cần tắt Verify JWT / deploy với --no-verify-jwt.`;
        } else if (res.status === 404) {
          fnDetail = 'HTTP 404: Edge Function server-health chưa được triển khai lên Supabase.';
        } else {
          fnDetail = `HTTP ${res.status}: Edge Function server-health phản hồi lỗi.`;
        }
      } catch {
        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        fnDetail = isOffline
          ? 'Thiết bị đang ngoại tuyến.'
          : 'Không gọi được Edge Functions (chưa deploy server-health/unlock-letter lên Supabase hoặc chưa tắt Verify JWT).';
      }
    } else {
      fnDetail = 'Chưa kết nối.';
    }
    rows.push({ name: 'Edge Functions', ok: fnOk, status: fnOk ? 'connected' : 'error', detail: fnDetail });

    // 5. Authentication
    let authOk = false;
    let authDetail = '';
    if (apiOk) {
      try {
        const authRes = await fetch(`${cleanUrl}/auth/v1/settings`, {
          headers: { apikey: cleanKey }
        });
        if (authRes.ok) {
          authOk = true;
          authDetail = state.isAdmin ? `Đã đăng nhập Admin (${state.session?.user?.email})` : 'Supabase Auth sẵn sàng (chưa đăng nhập Admin).';
        } else {
          authDetail = `HTTP ${authRes.status}: Không truy cập được Supabase Auth.`;
        }
      } catch {
        authDetail = 'Lỗi kiểm tra Supabase Auth.';
      }
    } else {
      authDetail = 'Chưa kết nối.';
    }
    rows.push({ name: 'Authentication', ok: authOk, status: authOk ? 'connected' : 'error', detail: authDetail });

    if (tbody) {
      tbody.innerHTML = rows
        .map(
          (r) => `
        <tr>
          <td><strong>${escapeHtml(r.name)}</strong></td>
          <td><span class="scc-badge scc-badge--${r.status}">${statusText(r.status)}</span></td>
          <td>${escapeHtml(r.detail)}</td>
        </tr>`
        )
        .join('');
    }

    // Update 6 Dashboard Status Cards honestly
    state.services.supabase = { label: 'SUPABASE STATUS', status: apiOk ? 'connected' : 'error', detail: apiDetail, checkedAt: nowLabel };
    state.services.database = { label: 'DATABASE STATUS', status: dbOk ? 'connected' : 'error', detail: dbDetail, checkedAt: nowLabel };
    state.services.storage = { label: 'STORAGE STATUS', status: storageOk ? 'connected' : 'error', detail: storageDetail, checkedAt: nowLabel };
    state.services.functions = { label: 'EDGE FUNCTIONS STATUS', status: fnOk ? 'connected' : 'error', detail: fnDetail, checkedAt: nowLabel };
    state.services.music = {
      label: 'MUSIC STATUS',
      status: state.currentContent ? 'connected' : storageOk ? 'connecting' : 'not_configured',
      detail: state.currentContent ? `Nguồn: ${state.currentContent.music_source} (${state.currentContent.music_path})` : 'Đăng nhập Admin để kiểm tra file nhạc',
      checkedAt: nowLabel
    };
    state.services.website = {
      label: 'WEBSITE STATUS',
      status: apiOk && dbOk && fnOk ? 'connected' : apiOk ? 'error' : 'disconnected',
      detail: state.currentContent ? (state.currentContent.is_published ? 'Đang xuất bản' : 'Đang tạm ẩn') : apiOk ? 'Sẵn sàng (chờ đăng nhập Admin để xem cấu hình)' : 'Chưa kết nối',
      checkedAt: nowLabel
    };
    renderDashboardCards();

    // Enable SAVE SERVER CONFIGURATION only when API & URL/Key verified
    state.testPassed = apiOk;
    state.testedUrl = cleanUrl;
    state.testedKey = cleanKey;
    document.getElementById('scc-btn-save-conn').disabled = !apiOk;

    if (apiOk && dbOk && storageOk && fnOk) {
      showBanner('scc-conn-feedback', 'ok', 'Tất cả dịch vụ Supabase Cloud đều hoạt động bình thường! Bạn có thể nhấn <strong>SAVE SERVER CONFIGURATION</strong> hoặc <strong>GENERATE config.js</strong>.');
      addLog('ok', 'Kiểm tra kết nối Supabase: tất cả 5 dịch vụ đạt.');
    } else if (apiOk) {
      showBanner('scc-conn-feedback', 'warn', 'Kết nối được tới Supabase API, nhưng một vài thành phần (Database / Storage / Edge Functions) chưa hoàn tất. Xem bảng chi tiết bên dưới.');
      addLog('warn', 'Supabase API kết nối thành công nhưng còn thành phần chưa sẵn sàng.');
    } else {
      showBanner('scc-conn-feedback', 'err', 'Không kết nối được tới Supabase API. Kiểm tra lại Project URL, Publishable Key hoặc mạng Internet.');
      addLog('error', `Kiểm tra kết nối thất bại: ${apiDetail}`);
    }
  }

  async function refreshAuthSession() {
    state.supabase = window.SupabaseClientFactory.getClient();
    state.session = null;
    state.isAdmin = false;

    if (!state.supabase) {
      updateAdminGates();
      renderAuthBox();
      return;
    }

    const { data } = await state.supabase.auth.getSession();
    state.session = data?.session || null;
    if (state.session?.user) {
      const { data: adminRow, error } = await state.supabase
        .from('site_admins')
        .select('user_id')
        .eq('user_id', state.session.user.id)
        .maybeSingle();
      state.isAdmin = !error && Boolean(adminRow?.user_id);
    }

    updateAdminGates();
    renderAuthBox();

    if (state.isAdmin) {
      await Promise.all([loadAdminContent(), loadDatabaseOverview(), loadStorageFolder(state.storageFolder), loadReplies()]);
      subscribeRepliesRealtime();
    }
  }

  function renderAuthBox() {
    const box = document.getElementById('scc-auth-state-box');
    const loginBtn = document.getElementById('scc-btn-auth-login');
    const logoutBtn = document.getElementById('scc-btn-auth-logout');
    if (!box) return;

    if (!state.supabase) {
      box.innerHTML = '<div class="scc-alert scc-alert--warn">Chưa kết nối Supabase. Hãy thiết lập Project URL &amp; Publishable Key ở mục <strong>Supabase Connection</strong> trước.</div>';
      loginBtn.disabled = true;
      logoutBtn.style.display = 'none';
      return;
    }

    loginBtn.disabled = false;
    if (state.isAdmin && state.session?.user) {
      box.innerHTML = `<div class="scc-alert scc-alert--ok">Đã xác thực Admin: <strong>${escapeHtml(state.session.user.email)}</strong></div>`;
      logoutBtn.style.display = 'inline-flex';
    } else if (state.session?.user) {
      box.innerHTML = `<div class="scc-alert scc-alert--err">Tài khoản <strong>${escapeHtml(state.session.user.email)}</strong> chưa có quyền trong <code>site_admins</code>.</div>`;
      logoutBtn.style.display = 'inline-flex';
    } else {
      box.innerHTML = '';
      logoutBtn.style.display = 'none';
    }
  }

  async function loadDatabaseOverview() {
    if (!state.isAdmin || !state.supabase) return;
    const tbody = document.getElementById('scc-db-table-body');
    const { data, error } = await state.supabase.rpc('admin_db_overview');
    if (error || !data?.ok) {
      tbody.innerHTML = `<tr><td colspan="3" style="color:#FDA4AF;">Không lấy được thông tin Database: ${escapeHtml(error?.message || 'Chạy 002_health_and_admin_rpc.sql')}</td></tr>`;
      return;
    }
    const counts = data.counts || {};
    const rls = data.rls || {};
    const tables = ['site_content', 'guest_replies', 'site_admins', 'unlock_attempts'];
    tbody.innerHTML = tables
      .map(
        (t) => `
      <tr>
        <td><code>${t}</code></td>
        <td><span class="scc-badge scc-badge--${rls[t] ? 'connected' : 'error'}">${rls[t] ? 'RLS Enabled' : 'RLS Disabled'}</span></td>
        <td>${counts[t] ?? 0} bản ghi</td>
      </tr>`
      )
      .join('');
    addLog('ok', 'Đã kiểm tra 4 bảng Database & trạng thái RLS.');
  }

  async function loadStorageFolder(folder) {
    state.storageFolder = folder;
    state.hostEl.querySelectorAll('[data-folder]').forEach((b) => {
      b.style.borderColor = b.dataset.folder === folder ? '#38BDF8' : '';
    });
    const tbody = document.getElementById('scc-storage-list-body');
    if (!state.isAdmin || !state.supabase) {
      tbody.innerHTML = '<tr><td colspan="6" style="opacity:0.7;">Cần đăng nhập Admin để xem danh sách Storage.</td></tr>';
      return;
    }

    const { data, error } = await state.supabase.storage.from(BUCKET).list(folder, {
      limit: 100,
      sortBy: { column: 'updated_at', order: 'desc' }
    });
    if (error) {
      tbody.innerHTML = `<tr><td colspan="6" style="color:#FDA4AF;">Lỗi tải thư mục ${folder}/: ${escapeHtml(error.message)}</td></tr>`;
      return;
    }

    const files = (data || []).filter((f) => f.name && !f.name.startsWith('.'));
    if (!files.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="opacity:0.7;">Thư mục <code>${folder}/</code> hiện chưa có file nào.</td></tr>`;
      return;
    }

    tbody.innerHTML = '';
    files.forEach((f) => {
      const fullPath = `${folder}/${f.name}`;
      const tr = document.createElement('tr');
      const mime = f.metadata?.mimetype || (f.name.endsWith('.mp3') ? 'audio/mpeg' : 'file');
      const size = formatBytes(f.metadata?.size);
      const updated = formatTime(f.updated_at || f.created_at);

      tr.innerHTML = `
        <td><code>${escapeHtml(fullPath)}</code></td>
        <td>${escapeHtml(mime)}</td>
        <td>${escapeHtml(size)}</td>
        <td>${escapeHtml(updated)}</td>
        <td><span class="scc-badge scc-badge--connected">Private + Signed URL</span></td>
        <td style="display:flex;gap:0.4rem;flex-wrap:wrap;"></td>
      `;
      const actionCell = tr.lastElementChild;

      const btnSign = document.createElement('button');
      btnSign.type = 'button';
      btnSign.className = 'scc-btn-secondary';
      btnSign.textContent = mime.startsWith('audio') || f.name.endsWith('.mp3') ? 'Nghe thử' : 'Signed URL';
      btnSign.addEventListener('click', async () => {
        const { data: sData, error: sErr } = await state.supabase.storage.from(BUCKET).createSignedUrl(fullPath, 300);
        if (sErr || !sData?.signedUrl) {
          showBanner('scc-storage-msg', 'err', `Không tạo được Signed URL: ${escapeHtml(sErr?.message || '')}`);
          return;
        }
        if (mime.startsWith('audio') || f.name.endsWith('.mp3')) {
          const aud = document.getElementById('scc-storage-audio-preview');
          aud.src = sData.signedUrl;
          aud.play().catch(() => {});
          showBanner('scc-storage-msg', 'ok', `Signed URL hợp lệ 5 phút cho <code>${escapeHtml(fullPath)}</code>.`);
        } else {
          showBanner('scc-storage-msg', 'ok', `Signed URL hợp lệ: <a href="${escapeHtml(sData.signedUrl)}" target="_blank" rel="noopener" style="color:#67E8F9;">Mở xem file</a>`);
        }
      });

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'scc-btn-danger';
      btnDel.textContent = 'Xóa';
      btnDel.addEventListener('click', async () => {
        if (!window.confirm(`Xác nhận xóa vĩnh viễn ${fullPath} khỏi Storage?`)) return;
        const { error: rmErr } = await state.supabase.storage.from(BUCKET).remove([fullPath]);
        if (rmErr) {
          showBanner('scc-storage-msg', 'err', `Lỗi xóa file: ${escapeHtml(rmErr.message)}`);
          return;
        }
        showBanner('scc-storage-msg', 'ok', `Đã xóa <code>${escapeHtml(fullPath)}</code>.`);
        addLog('ok', `Đã xóa file Storage: ${fullPath}`);
        loadStorageFolder(folder);
      });

      actionCell.append(btnSign, btnDel);
      tbody.appendChild(tr);
    });
  }

  async function loadAdminContent() {
    if (!state.isAdmin || !state.supabase) return;
    const slug = window.SupabaseClientFactory.getConfig().SITE_SLUG || 'happy-new-year-2027';
    const { data, error } = await state.supabase.from('site_content').select('*').eq('slug', slug).maybeSingle();
    if (error || !data) {
      showBanner('scc-letter-msg', 'err', `Không tải được site_content: ${escapeHtml(error?.message || '')}`);
      return;
    }
    state.currentContent = data;

    document.getElementById('scc-let-recipient').value = data.recipient_name || '';
    document.getElementById('scc-let-sender').value = data.sender_name || '';
    document.getElementById('scc-let-title').value = data.event_title || '';
    document.getElementById('scc-let-date').value = data.event_date || '';
    document.getElementById('scc-let-subtitle').value = data.subtitle || '';
    document.getElementById('scc-let-greeting').value = data.greeting || '';
    document.getElementById('scc-let-body').value = data.letter_body || '';
    document.getElementById('scc-let-signature').value = data.signature || '';
    document.getElementById('scc-let-secret-title').value = data.secret_note_title || '';
    document.getElementById('scc-let-secret-body').value = data.secret_note_body || '';

    document.getElementById('scc-music-source').value = data.music_source || 'supabase';
    document.getElementById('scc-music-path').value = data.music_path || 'music/happy-new-year.mp3';
    document.getElementById('scc-music-loop').checked = Boolean(data.music_loop);
    document.getElementById('scc-set-published').value = data.is_published ? 'true' : 'false';

    updateLetterPreview();
    state.services.music.status = 'connected';
    state.services.music.detail = `${data.music_source}: ${data.music_path}`;
    state.services.website.status = 'connected';
    state.services.website.detail = data.is_published ? 'Đang xuất bản (01/01/2027)' : 'Đang tạm đóng bảo trì';
    renderDashboardCards();
  }

  function updateLetterPreview() {
    document.getElementById('scc-prev-greeting').textContent = document.getElementById('scc-let-greeting').value || 'Gửi Hà Phương,';
    document.getElementById('scc-prev-body').textContent = document.getElementById('scc-let-body').value || '';
    document.getElementById('scc-prev-sig').textContent = document.getElementById('scc-let-signature').value || 'From: Thanh Hưng';
  }

  async function loadReplies() {
    const list = document.getElementById('scc-replies-list');
    if (!state.isAdmin || !state.supabase) {
      list.innerHTML = '<p style="opacity:0.7;">Cần đăng nhập Admin để xem danh sách hồi đáp.</p>';
      return;
    }
    const slug = window.SupabaseClientFactory.getConfig().SITE_SLUG || 'happy-new-year-2027';
    const { data, error } = await state.supabase
      .from('guest_replies')
      .select('*')
      .eq('site_slug', slug)
      .order('created_at', { ascending: false });

    if (error) {
      list.innerHTML = `<p style="color:#FDA4AF;">Lỗi tải hồi đáp: ${escapeHtml(error.message)}</p>`;
      return;
    }
    state.replies = data || [];
    renderRepliesList();
  }

  function renderRepliesList() {
    const list = document.getElementById('scc-replies-list');
    if (!list) return;
    const filtered =
      state.replyFilter === 'all' ? state.replies : state.replies.filter((r) => r.status === state.replyFilter);

    state.hostEl.querySelectorAll('[data-filter]').forEach((b) => {
      b.style.borderColor = b.dataset.filter === state.replyFilter ? '#38BDF8' : '';
    });

    if (!filtered.length) {
      list.innerHTML = '<p style="opacity:0.72;">Không có lời hồi đáp nào trong mục này.</p>';
      return;
    }

    list.innerHTML = '';
    filtered.forEach((item) => {
      const card = document.createElement('article');
      card.className = `scc-reply-card ${item.status === 'new' ? 'scc-reply-card--new' : ''}`;
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.55rem;">
          <div>
            <strong style="color:#FFD6E7;">${escapeHtml(item.display_name || 'Hà Phương')}</strong>
            <span class="scc-badge scc-badge--${item.status === 'new' ? 'connecting' : item.status === 'read' ? 'connected' : 'not_configured'}" style="margin-left:0.45rem;">
              ${item.status === 'new' ? 'Chưa đọc' : item.status === 'read' ? 'Đã đọc' : 'Đã lưu trữ'}
            </span>
          </div>
          <span style="font-size:0.8rem;opacity:0.65;">${escapeHtml(formatTime(item.created_at))}</span>
        </div>
        <p style="white-space:pre-wrap;word-break:break-word;margin-bottom:0.8rem;">${escapeHtml(item.message)}</p>
        <div style="display:flex;flex-wrap:wrap;gap:0.5rem;"></div>
      `;
      const act = card.lastElementChild;

      const mkBtn = (label, cls, onClick) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = cls;
        b.textContent = label;
        b.addEventListener('click', onClick);
        return b;
      };

      act.append(
        mkBtn('Đánh dấu đã đọc', 'scc-btn-secondary', () => updateReplyStatus(item.id, 'read')),
        mkBtn('Lưu trữ', 'scc-btn-secondary', () => updateReplyStatus(item.id, 'archived')),
        mkBtn('Xóa', 'scc-btn-danger', () => deleteReply(item.id))
      );
      list.appendChild(card);
    });
  }

  async function updateReplyStatus(id, status) {
    if (!state.isAdmin || !state.supabase) return;
    const { error } = await state.supabase.from('guest_replies').update({ status }).eq('id', id);
    if (!error) loadReplies();
  }

  async function deleteReply(id) {
    if (!state.isAdmin || !state.supabase) return;
    if (!window.confirm('Xác nhận xóa lời hồi đáp này?')) return;
    const { error } = await state.supabase.from('guest_replies').delete().eq('id', id);
    if (!error) loadReplies();
  }

  function subscribeRepliesRealtime() {
    if (!state.supabase || state.repliesChannel || !state.isAdmin) return;
    state.repliesChannel = state.supabase
      .channel('scc-guest-replies')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'guest_replies' }, () => {
        document.getElementById('scc-realtime-status').textContent = `Đồng bộ realtime lúc ${new Date().toLocaleTimeString('vi-VN')}`;
        loadReplies();
      })
      .subscribe((st) => {
        const el = document.getElementById('scc-realtime-status');
        if (el && st === 'SUBSCRIBED') el.textContent = 'Realtime đang hoạt động — tự động cập nhật khi có hồi đáp mới';
      });
  }

  function unsubscribeRealtime() {
    if (state.repliesChannel && state.supabase) {
      state.supabase.removeChannel(state.repliesChannel);
      state.repliesChannel = null;
    }
  }

  function bindEvents() {
    // Sidebar navigation & jump buttons
    state.hostEl.querySelectorAll('[data-scc-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.sccTab));
    });
    state.hostEl.querySelectorAll('[data-jump-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.jumpTab));
    });

    // Mobile drawer toggle
    const sidebar = document.getElementById('scc-sidebar');
    const backdrop = document.getElementById('scc-drawer-backdrop');
    document.getElementById('scc-menu-btn').addEventListener('click', () => {
      sidebar.classList.toggle('is-open');
      backdrop.classList.toggle('is-open');
    });
    backdrop.addEventListener('click', () => {
      sidebar.classList.remove('is-open');
      backdrop.classList.remove('is-open');
    });

    document.getElementById('scc-btn-exit-guest').addEventListener('click', () => {
      unsubscribeRealtime();
      if (typeof state.onExitToEnvelope === 'function') state.onExitToEnvelope();
      else window.location.href = 'index.html';
    });

    document.getElementById('scc-btn-run-all-checks').addEventListener('click', () => runConnectionCheck());

    // Supabase Connection Controls
    const urlInput = document.getElementById('scc-inp-url');
    const keyInput = document.getElementById('scc-inp-key');
    const saveBtn = document.getElementById('scc-btn-save-conn');

    const invalidateTestOnEdit = () => {
      const changed = urlInput.value.trim() !== state.testedUrl || keyInput.value.trim() !== state.testedKey;
      if (changed) saveBtn.disabled = true;
    };
    urlInput.addEventListener('input', invalidateTestOnEdit);
    keyInput.addEventListener('input', invalidateTestOnEdit);

    document.getElementById('scc-btn-toggle-key').addEventListener('click', (e) => {
      const isPass = keyInput.type === 'password';
      keyInput.type = isPass ? 'text' : 'password';
      e.currentTarget.textContent = isPass ? 'Ẩn khóa' : 'Hiện khóa';
    });

    document.getElementById('scc-btn-copy-key').addEventListener('click', async () => {
      if (!keyInput.value.trim()) return;
      try {
        await navigator.clipboard.writeText(keyInput.value.trim());
        showBanner('scc-conn-feedback', 'ok', 'Đã sao chép Publishable Key.');
      } catch {
        keyInput.select();
      }
    });

    document.getElementById('scc-btn-clear-conn').addEventListener('click', () => {
      urlInput.value = '';
      keyInput.value = '';
      state.testPassed = false;
      saveBtn.disabled = true;
      showBanner('scc-conn-feedback', 'info', 'Đã xóa dữ liệu trong ô nhập.');
    });

    document.getElementById('scc-btn-test-conn').addEventListener('click', () => runConnectionCheck());

    saveBtn.addEventListener('click', async () => {
      if (!state.testPassed) return;
      const res = window.SupabaseClientFactory.setLocalConfig({
        SUPABASE_URL: urlInput.value,
        SUPABASE_PUBLISHABLE_KEY: keyInput.value
      });
      if (!res.ok) {
        showBanner('scc-conn-feedback', 'err', escapeHtml(res.error));
        return;
      }
      document.getElementById('scc-local-override-banner').style.display = 'block';
      document.getElementById('scc-config-origin-note').textContent = 'Đang dùng cấu hình cục bộ (localStorage)';
      showBanner(
        'scc-conn-feedback',
        'ok',
        'Đã lưu cấu hình vào bộ nhớ cục bộ của trình duyệt và khởi tạo lại Supabase Client. Lưu ý: để áp dụng cho tất cả người nhận trên GitHub Pages, hãy tải xuống <strong>config.js</strong> và cập nhật repository.'
      );
      addLog('ok', 'Đã lưu cấu hình Supabase cục bộ và khởi tạo lại Client.');
      await refreshAuthSession();
    });

    document.getElementById('scc-btn-gen-config').addEventListener('click', () => {
      const uCheck = window.SupabaseClientFactory.validateUrlFormat(urlInput.value);
      const kCheck = window.SupabaseClientFactory.validatePublishableKey(keyInput.value);
      if (!uCheck.ok || !kCheck.ok) {
        showBanner('scc-conn-feedback', 'err', escapeHtml(!uCheck.ok ? uCheck.error : kCheck.error));
        return;
      }
      const content = window.SupabaseClientFactory.generateConfigJsContent({
        SUPABASE_URL: uCheck.value,
        SUPABASE_PUBLISHABLE_KEY: kCheck.value
      });
      const blob = new Blob([content], { type: 'application/javascript;charset=utf-8' });
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = 'config.js';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(dlUrl);
      showBanner(
        'scc-conn-feedback',
        'ok',
        'Đã tạo và tải xuống file <code>config.js</code> (không chứa secret key). Hãy thay thế file <code>config.js</code> trong repository GitHub và deploy lại GitHub Pages.'
      );
      addLog('ok', 'Đã xuất file config.js để triển khai GitHub Pages.');
    });

    document.getElementById('scc-btn-disconnect').addEventListener('click', async () => {
      if (!window.confirm('Ngắt kết nối cục bộ và hủy phiên làm việc máy chủ hiện tại? (Dữ liệu trên Database và Storage không bị xóa.)')) {
        return;
      }
      unsubscribeRealtime();
      if (state.supabase) {
        await state.supabase.auth.signOut().catch(() => {});
      }
      window.SupabaseClientFactory.clearLocalConfig();
      state.supabase = null;
      state.session = null;
      state.isAdmin = false;
      state.testPassed = false;
      saveBtn.disabled = true;
      document.getElementById('scc-local-override-banner').style.display = 'none';
      Object.keys(state.services).forEach((k) => {
        state.services[k] = { ...state.services[k], status: 'disconnected', detail: 'Đã ngắt kết nối', checkedAt: new Date().toLocaleTimeString('vi-VN') };
      });
      renderDashboardCards();
      updateAdminGates();
      renderAuthBox();
      showBanner('scc-conn-feedback', 'warn', 'Đã ngắt kết nối máy chủ trong phiên trình duyệt này.');
      addLog('warn', 'Đã ngắt kết nối Server Control Center.');
    });

    // Database refresh
    document.getElementById('scc-btn-refresh-db').addEventListener('click', loadDatabaseOverview);

    // Storage folders & upload
    state.hostEl.querySelectorAll('[data-folder]').forEach((btn) => {
      btn.addEventListener('click', () => loadStorageFolder(btn.dataset.folder));
    });

    document.getElementById('scc-btn-storage-upload').addEventListener('click', async () => {
      if (!state.isAdmin || !state.supabase) {
        showBanner('scc-storage-msg', 'err', 'Cần đăng nhập Admin để tải file lên Storage.');
        return;
      }
      const file = document.getElementById('scc-storage-file-input').files?.[0];
      if (!file) {
        showBanner('scc-storage-msg', 'warn', 'Vui lòng chọn file trước khi tải lên.');
        return;
      }
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase();
      const targetPath = `${state.storageFolder}/${Date.now()}-${safeName}`;
      const btn = document.getElementById('scc-btn-storage-upload');
      btn.disabled = true;
      btn.textContent = 'Đang tải lên...';

      const { error } = await state.supabase.storage.from(BUCKET).upload(targetPath, file, {
        cacheControl: '3600',
        upsert: false,
        contentType: file.type || undefined
      });
      btn.disabled = false;
      btn.textContent = 'Tải file lên Storage';

      if (error) {
        showBanner('scc-storage-msg', 'err', `Upload thất bại: ${escapeHtml(error.message)}`);
        addLog('error', `Upload Storage thất bại: ${error.message}`);
        return;
      }
      showBanner('scc-storage-msg', 'ok', `Đã tải lên <code>${escapeHtml(targetPath)}</code> an toàn.`);
      addLog('ok', `Đã upload Storage: ${targetPath}`);
      loadStorageFolder(state.storageFolder);
    });

    // Music Manager
    document.getElementById('scc-btn-verify-music').addEventListener('click', async () => {
      const srcType = document.getElementById('scc-music-source').value;
      const path = document.getElementById('scc-music-path').value.trim();
      const aud = document.getElementById('scc-music-preview');
      if (srcType === 'github') {
        aud.src = window.SupabaseClientFactory.getConfig().FALLBACK_AUDIO_SRC || 'assets/happy-new-year.mp3';
        aud.play().catch(() => {});
        showBanner('scc-music-msg', 'info', 'Đang nghe thử file từ GitHub Assets.');
        return;
      }
      if (!state.isAdmin || !state.supabase) {
        showBanner('scc-music-msg', 'err', 'Cần đăng nhập Admin để kiểm tra Signed URL.');
        return;
      }
      const { data, error } = await state.supabase.storage.from(BUCKET).createSignedUrl(path, 300);
      if (error || !data?.signedUrl) {
        showBanner('scc-music-msg', 'err', `Không tìm thấy file tại <code>${escapeHtml(path)}</code>.`);
        return;
      }
      aud.src = data.signedUrl;
      aud.play().catch(() => {});
      showBanner('scc-music-msg', 'ok', `File hợp lệ tại <code>${escapeHtml(path)}</code>.`);
    });

    document.getElementById('scc-music-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.isAdmin || !state.supabase) return;
      const srcType = document.getElementById('scc-music-source').value;
      const path = document.getElementById('scc-music-path').value.trim() || 'music/happy-new-year.mp3';
      const loop = document.getElementById('scc-music-loop').checked;

      if (srcType === 'supabase') {
        const { data: checkData, error: checkErr } = await state.supabase.storage.from(BUCKET).createSignedUrl(path, 60);
        if (checkErr || !checkData?.signedUrl) {
          showBanner('scc-music-msg', 'err', `File <code>${escapeHtml(path)}</code> không tồn tại hoặc không truy cập được. Chưa chuyển cấu hình.`);
          return;
        }
      }

      const slug = window.SupabaseClientFactory.getConfig().SITE_SLUG || 'happy-new-year-2027';
      const { data, error } = await state.supabase
        .from('site_content')
        .update({ music_source: srcType, music_path: path, music_loop: loop })
        .eq('slug', slug)
        .select()
        .single();

      if (error || !data) {
        showBanner('scc-music-msg', 'err', `Lưu thất bại: ${escapeHtml(error?.message || '')}`);
        return;
      }
      state.currentContent = data;
      showBanner('scc-music-msg', 'ok', 'Đã lưu cấu hình nhạc lên Supabase.');
      addLog('ok', `Cập nhật cấu hình nhạc: ${srcType} (${path})`);
    });

    // Letter Management
    ['scc-let-greeting', 'scc-let-body', 'scc-let-signature'].forEach((id) => {
      document.getElementById(id).addEventListener('input', updateLetterPreview);
    });
    document.getElementById('scc-prev-desktop').addEventListener('click', () => {
      document.getElementById('scc-preview-paper').classList.remove('is-mobile-frame');
    });
    document.getElementById('scc-prev-mobile').addEventListener('click', () => {
      document.getElementById('scc-preview-paper').classList.add('is-mobile-frame');
    });

    document.getElementById('scc-letter-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.isAdmin || !state.supabase) return;
      const slug = window.SupabaseClientFactory.getConfig().SITE_SLUG || 'happy-new-year-2027';
      const payload = {
        recipient_name: document.getElementById('scc-let-recipient').value.trim(),
        sender_name: document.getElementById('scc-let-sender').value.trim(),
        event_title: document.getElementById('scc-let-title').value.trim(),
        event_date: document.getElementById('scc-let-date').value.trim(),
        subtitle: document.getElementById('scc-let-subtitle').value.trim(),
        greeting: document.getElementById('scc-let-greeting').value.trim(),
        letter_body: document.getElementById('scc-let-body').value.trim(),
        signature: document.getElementById('scc-let-signature').value.trim(),
        secret_note_title: document.getElementById('scc-let-secret-title').value.trim(),
        secret_note_body: document.getElementById('scc-let-secret-body').value.trim()
      };
      const { data, error } = await state.supabase
        .from('site_content')
        .update(payload)
        .eq('slug', slug)
        .select()
        .single();
      if (error || !data) {
        showBanner('scc-letter-msg', 'err', `Không thể lưu lời chúc: ${escapeHtml(error?.message || '')}`);
        return;
      }
      state.currentContent = data;
      showBanner('scc-letter-msg', 'ok', `Đã lưu lời chúc lên Supabase (cập nhật lúc ${formatTime(data.updated_at)}).`);
      addLog('ok', 'Đã lưu cập nhật nội dung thiệp lên Supabase.');
    });

    // Replies filters & refresh
    document.getElementById('scc-btn-refresh-replies').addEventListener('click', loadReplies);
    state.hostEl.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.replyFilter = btn.dataset.filter;
        renderRepliesList();
      });
    });

    // Authentication form
    document.getElementById('scc-auth-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.supabase) return;
      const email = document.getElementById('scc-auth-email').value.trim();
      const pass = document.getElementById('scc-auth-pass').value;
      const btn = document.getElementById('scc-btn-auth-login');
      btn.disabled = true;
      btn.textContent = 'Đang đăng nhập...';

      const { data, error } = await state.supabase.auth.signInWithPassword({ email, password: pass });
      btn.disabled = false;
      btn.textContent = 'Đăng nhập Supabase Auth';
      document.getElementById('scc-auth-pass').value = '';

      if (error || !data?.session) {
        showBanner('scc-auth-msg', 'err', 'Sai email hoặc mật khẩu đăng nhập.');
        addLog('error', 'Đăng nhập Supabase Auth thất bại.');
        return;
      }
      await refreshAuthSession();
      if (!state.isAdmin) {
        await state.supabase.auth.signOut();
        showBanner('scc-auth-msg', 'err', 'Tài khoản này chưa được thêm vào bảng site_admins.');
        addLog('error', 'Tài khoản đăng nhập không có quyền trong site_admins.');
        return;
      }
      showBanner('scc-auth-msg', 'ok', 'Đăng nhập quản trị thành công!');
      addLog('ok', 'Đăng nhập Supabase Auth quản trị thành công.');
    });

    document.getElementById('scc-btn-auth-logout').addEventListener('click', async () => {
      unsubscribeRealtime();
      if (state.supabase) await state.supabase.auth.signOut();
      await refreshAuthSession();
      showBanner('scc-auth-msg', 'info', 'Đã đăng xuất khỏi phiên quản trị.');
    });

    // System Settings
    document.getElementById('scc-btn-save-settings').addEventListener('click', async () => {
      if (!state.isAdmin || !state.supabase) return;
      const slug = window.SupabaseClientFactory.getConfig().SITE_SLUG || 'happy-new-year-2027';
      const isPub = document.getElementById('scc-set-published').value === 'true';
      const { data, error } = await state.supabase
        .from('site_content')
        .update({ is_published: isPub })
        .eq('slug', slug)
        .select()
        .single();
      if (error || !data) {
        showBanner('scc-settings-msg', 'err', `Lỗi lưu cài đặt: ${escapeHtml(error?.message || '')}`);
        return;
      }
      state.currentContent = data;
      showBanner('scc-settings-msg', 'ok', `Đã cập nhật trạng thái website: ${isPub ? 'Đang hoạt động' : 'Tạm đóng bảo trì'}.`);
    });
  }

  function mount(hostEl, options = {}) {
    state.hostEl = hostEl;
    state.onExitToEnvelope = options.onExitToEnvelope || null;
    hostEl.innerHTML = buildShellHTML();

    const cfg = window.SupabaseClientFactory.getConfig();
    const urlInput = document.getElementById('scc-inp-url');
    const keyInput = document.getElementById('scc-inp-key');
    if (cfg.SUPABASE_URL && !cfg.SUPABASE_URL.includes('YOUR_SUPABASE_PROJECT_URL')) {
      urlInput.value = cfg.SUPABASE_URL;
    }
    if (cfg.SUPABASE_PUBLISHABLE_KEY && !cfg.SUPABASE_PUBLISHABLE_KEY.includes('YOUR_SUPABASE_PUBLISHABLE_KEY')) {
      keyInput.value = cfg.SUPABASE_PUBLISHABLE_KEY;
    }

    const usingLocal = window.SupabaseClientFactory.isUsingLocalOverride();
    document.getElementById('scc-local-override-banner').style.display = usingLocal ? 'block' : 'none';
    document.getElementById('scc-config-origin-note').textContent = usingLocal
      ? 'Đang dùng cấu hình cục bộ (localStorage)'
      : 'Đang đọc cấu hình từ config.js';

    bindEvents();
    renderDashboardCards();
    renderLogs();
    refreshAuthSession();

    if (options.initialSetupMode || !window.SupabaseClientFactory.isConfigured()) {
      switchTab('connection');
      addLog('warn', 'Chế độ thiết lập ban đầu: vui lòng nhập Project URL & Publishable Key rồi kiểm tra kết nối.');
    } else {
      runConnectionCheck(urlInput.value, keyInput.value);
    }
  }

  return { mount };
})();
