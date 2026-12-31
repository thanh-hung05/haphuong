/**
 * Admin Dashboard Controller (admin.html)
 * Uses Supabase Auth + RLS + Storage + Realtime.
 * Never embeds admin credentials or private server keys.
 */
(() => {
  'use strict';

  const BUCKET_NAME = 'new-year-media';
  const cfg = window.SupabaseClientFactory.getConfig();
  const siteSlug = cfg.SITE_SLUG || 'happy-new-year-2027';
  const supabase = window.SupabaseClientFactory.getClient();

  let currentContent = null;
  let repliesChannel = null;

  const DOM = {
    loginSection: document.getElementById('admin-login-section'),
    loginForm: document.getElementById('admin-login-form'),
    loginEmail: document.getElementById('login-email'),
    loginPassword: document.getElementById('login-password'),
    loginBtn: document.getElementById('btn-login'),
    loginMessage: document.getElementById('login-message'),

    shell: document.getElementById('admin-shell'),
    cloudBadge: document.getElementById('cloud-status-badge'),
    btnLogout: document.getElementById('btn-logout'),

    metricSiteTitle: document.getElementById('metric-site-title'),
    metricPublishStatus: document.getElementById('metric-publish-status'),
    metricUpdatedAt: document.getElementById('metric-updated-at'),
    metricReplyCount: document.getElementById('metric-reply-count'),
    metricMusicState: document.getElementById('metric-music-state'),

    tabs: document.querySelectorAll('.admin-tab'),
    panels: document.querySelectorAll('.admin-panel'),

    contentForm: document.getElementById('content-editor-form'),
    inpRecipient: document.getElementById('inp-recipient'),
    inpSender: document.getElementById('inp-sender'),
    inpEventTitle: document.getElementById('inp-event-title'),
    inpEventDate: document.getElementById('inp-event-date'),
    inpSubtitle: document.getElementById('inp-subtitle'),
    inpGreeting: document.getElementById('inp-greeting'),
    inpLetterBody: document.getElementById('inp-letter-body'),
    inpSignature: document.getElementById('inp-signature'),
    inpSecretTitle: document.getElementById('inp-secret-title'),
    inpSecretBody: document.getElementById('inp-secret-body'),
    inpPublished: document.getElementById('inp-published'),
    btnSaveContent: document.getElementById('btn-save-content'),
    contentSaveMsg: document.getElementById('content-save-msg'),

    previewGreeting: document.getElementById('preview-greeting'),
    previewBody: document.getElementById('preview-body'),
    previewSignature: document.getElementById('preview-signature'),

    musicConfigForm: document.getElementById('music-config-form'),
    inpMusicSource: document.getElementById('inp-music-source'),
    inpMusicPath: document.getElementById('inp-music-path'),
    inpMusicLoop: document.getElementById('inp-music-loop'),
    btnSaveMusic: document.getElementById('btn-save-music'),
    musicSaveMsg: document.getElementById('music-save-msg'),

    inpMusicFile: document.getElementById('inp-music-file'),
    btnUploadMusic: document.getElementById('btn-upload-music'),
    btnPreviewAudio: document.getElementById('btn-preview-audio'),
    adminAudioPreview: document.getElementById('admin-audio-preview'),
    storageFilesList: document.getElementById('storage-files-list'),
    storageStatusMsg: document.getElementById('storage-status-msg'),

    repliesList: document.getElementById('replies-list'),
    btnRefreshReplies: document.getElementById('btn-refresh-replies'),
    realtimeNote: document.getElementById('realtime-note')
  };

  function setCloudBadge(kind, label) {
    DOM.cloudBadge.className = `status-badge status-badge--${kind}`;
    DOM.cloudBadge.textContent = label;
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    try {
      return new Intl.DateTimeFormat('vi-VN', {
        dateStyle: 'short',
        timeStyle: 'short'
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  }

  function showMsg(el, text, isError = false) {
    el.textContent = text;
    el.className = `form-message ${isError ? 'form-message--error' : 'form-message--success'}`;
  }

  function updateLivePreview() {
    DOM.previewGreeting.textContent = DOM.inpGreeting.value || 'Gửi Hà Phương,';
    DOM.previewBody.textContent = DOM.inpLetterBody.value || '';
    DOM.previewSignature.textContent = DOM.inpSignature.value || 'From: Thanh Hưng';
  }

  function switchTab(targetId) {
    DOM.tabs.forEach((t) => t.classList.toggle('is-active', t.dataset.panel === targetId));
    DOM.panels.forEach((p) => p.classList.toggle('is-active', p.id === targetId));
  }

  async function verifyAdminAccess(session) {
    if (!supabase || !session?.user) return false;
    const { data, error } = await supabase
      .from('site_admins')
      .select('user_id')
      .eq('user_id', session.user.id)
      .maybeSingle();
    return !error && Boolean(data?.user_id);
  }

  async function loadSiteContent() {
    setCloudBadge('warning', 'Đang đồng bộ');
    const { data, error } = await supabase
      .from('site_content')
      .select('*')
      .eq('slug', siteSlug)
      .maybeSingle();

    if (error || !data) {
      setCloudBadge('danger', 'Mất kết nối');
      showMsg(DOM.contentSaveMsg, 'Không thể tải dữ liệu thiệp từ Supabase.', true);
      return;
    }

    currentContent = data;
    DOM.metricSiteTitle.textContent = data.event_title;
    DOM.metricPublishStatus.textContent = data.is_published ? 'Đang xuất bản' : 'Đang tạm ẩn';
    DOM.metricUpdatedAt.textContent = formatDateTime(data.updated_at);
    DOM.metricMusicState.textContent =
      data.music_source === 'supabase' ? `Storage: ${data.music_path}` : 'GitHub assets/happy-new-year.mp3';

    DOM.inpRecipient.value = data.recipient_name || '';
    DOM.inpSender.value = data.sender_name || '';
    DOM.inpEventTitle.value = data.event_title || '';
    DOM.inpEventDate.value = data.event_date || '';
    DOM.inpSubtitle.value = data.subtitle || '';
    DOM.inpGreeting.value = data.greeting || '';
    DOM.inpLetterBody.value = data.letter_body || '';
    DOM.inpSignature.value = data.signature || '';
    DOM.inpSecretTitle.value = data.secret_note_title || '';
    DOM.inpSecretBody.value = data.secret_note_body || '';
    DOM.inpPublished.value = data.is_published ? 'true' : 'false';

    DOM.inpMusicSource.value = data.music_source || 'supabase';
    DOM.inpMusicPath.value = data.music_path || 'music/happy-new-year.mp3';
    DOM.inpMusicLoop.checked = Boolean(data.music_loop);

    updateLivePreview();
    setCloudBadge('success', 'Đã kết nối');
  }

  async function loadStorageFiles() {
    DOM.storageFilesList.innerHTML = '<p style="opacity:0.7;font-size:0.9rem;">Đang kiểm tra kho nhạc...</p>';
    const { data, error } = await supabase.storage.from(BUCKET_NAME).list('music', {
      limit: 50,
      sortBy: { column: 'created_at', order: 'desc' }
    });

    if (error) {
      DOM.storageFilesList.innerHTML = '';
      showMsg(DOM.storageStatusMsg, `Không đọc được bucket ${BUCKET_NAME}: ${error.message}`, true);
      return;
    }

    const files = (data || []).filter((f) => f.name && !f.name.startsWith('.'));
    if (!files.length) {
      DOM.storageFilesList.innerHTML = '<p style="opacity:0.72;font-size:0.9rem;">Chưa có file nào trong thư mục music/. Hãy upload file MP3 bên trên.</p>';
      return;
    }

    DOM.storageFilesList.innerHTML = '';
    files.forEach((file) => {
      const fullPath = `music/${file.name}`;
      const row = document.createElement('div');
      row.className = 'storage-item';

      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = fullPath;
      const meta = document.createElement('div');
      meta.style.fontSize = '0.8rem';
      meta.style.opacity = '0.72';
      meta.textContent = currentContent?.music_path === fullPath ? 'Đang được chọn phát' : 'File dự phòng trên Storage';
      info.append(title, meta);

      const actions = document.createElement('div');
      actions.style.display = 'flex';
      actions.style.gap = '0.5rem';

      const useBtn = document.createElement('button');
      useBtn.type = 'button';
      useBtn.className = 'admin-btn-secondary';
      useBtn.textContent = 'Chọn làm nhạc chính';
      useBtn.addEventListener('click', () => {
        DOM.inpMusicPath.value = fullPath;
        DOM.inpMusicSource.value = 'supabase';
        showMsg(DOM.musicSaveMsg, `Đã điền đường dẫn ${fullPath}. Nhấn "Lưu cấu hình nhạc" để áp dụng.`);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'admin-btn-danger';
      delBtn.textContent = 'Xóa file';
      delBtn.addEventListener('click', async () => {
        if (!window.confirm(`Xác nhận xóa file ${fullPath} khỏi Storage?`)) return;
        const { error: rmErr } = await supabase.storage.from(BUCKET_NAME).remove([fullPath]);
        if (rmErr) {
          showMsg(DOM.storageStatusMsg, `Lỗi xóa file: ${rmErr.message}`, true);
          return;
        }
        showMsg(DOM.storageStatusMsg, `Đã xóa ${fullPath}.`);
        loadStorageFiles();
      });

      actions.append(useBtn, delBtn);
      row.append(info, actions);
      DOM.storageFilesList.appendChild(row);
    });
  }

  async function loadReplies() {
    const { data, error } = await supabase
      .from('guest_replies')
      .select('*')
      .eq('site_slug', siteSlug)
      .order('created_at', { ascending: false });

    if (error) {
      setCloudBadge('danger', 'Mất kết nối');
      DOM.repliesList.innerHTML = '<p style="color:#FDA4AF;">Không thể tải danh sách hồi đáp.</p>';
      return;
    }

    const items = data || [];
    DOM.metricReplyCount.textContent = `${items.length} lời nhắn`;

    if (!items.length) {
      DOM.repliesList.innerHTML = '<p style="opacity:0.75;">Chưa có lời hồi đáp nào từ người nhận.</p>';
      return;
    }

    DOM.repliesList.innerHTML = '';
    items.forEach((item) => {
      const card = document.createElement('article');
      card.className = `reply-card ${item.status === 'new' ? 'reply-card--new' : ''}`;

      const head = document.createElement('div');
      head.className = 'reply-card__head';

      const left = document.createElement('div');
      const author = document.createElement('span');
      author.className = 'reply-card__author';
      author.textContent = item.display_name || 'Hà Phương';

      const badge = document.createElement('span');
      badge.className = `status-badge ${
        item.status === 'new' ? 'status-badge--warning' : item.status === 'read' ? 'status-badge--success' : 'status-badge--danger'
      }`;
      badge.style.marginLeft = '0.5rem';
      badge.textContent = item.status === 'new' ? 'Mới' : item.status === 'read' ? 'Đã đọc' : 'Lưu trữ';
      left.append(author, badge);

      const time = document.createElement('span');
      time.className = 'reply-card__time';
      time.textContent = formatDateTime(item.created_at);
      head.append(left, time);

      const msg = document.createElement('p');
      msg.className = 'reply-card__msg';
      msg.textContent = item.message;

      const actions = document.createElement('div');
      actions.className = 'reply-card__actions';

      const btnRead = document.createElement('button');
      btnRead.type = 'button';
      btnRead.className = 'admin-btn-secondary';
      btnRead.textContent = 'Đánh dấu đã đọc';
      btnRead.addEventListener('click', () => updateReplyStatus(item.id, 'read'));

      const btnArchive = document.createElement('button');
      btnArchive.type = 'button';
      btnArchive.className = 'admin-btn-secondary';
      btnArchive.textContent = 'Lưu trữ';
      btnArchive.addEventListener('click', () => updateReplyStatus(item.id, 'archived'));

      const btnDelete = document.createElement('button');
      btnDelete.type = 'button';
      btnDelete.className = 'admin-btn-danger';
      btnDelete.textContent = 'Xóa';
      btnDelete.addEventListener('click', () => deleteReply(item.id));

      actions.append(btnRead, btnArchive, btnDelete);
      card.append(head, msg, actions);
      DOM.repliesList.appendChild(card);
    });
  }

  async function updateReplyStatus(id, status) {
    setCloudBadge('warning', 'Đang đồng bộ');
    const { error } = await supabase.from('guest_replies').update({ status }).eq('id', id);
    if (error) {
      setCloudBadge('danger', 'Mất kết nối');
      return;
    }
    setCloudBadge('success', 'Đã kết nối');
    loadReplies();
  }

  async function deleteReply(id) {
    if (!window.confirm('Bạn có chắc muốn xóa lời hồi đáp này không?')) return;
    setCloudBadge('warning', 'Đang đồng bộ');
    const { error } = await supabase.from('guest_replies').delete().eq('id', id);
    if (error) {
      setCloudBadge('danger', 'Mất kết nối');
      return;
    }
    setCloudBadge('success', 'Đã kết nối');
    loadReplies();
  }

  function subscribeRepliesRealtime() {
    if (repliesChannel) return;
    repliesChannel = supabase
      .channel('admin-guest-replies')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'guest_replies' },
        () => {
          DOM.realtimeNote.textContent = `Cập nhật realtime lúc ${formatDateTime(new Date().toISOString())}`;
          loadReplies();
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          DOM.realtimeNote.textContent = 'Realtime đang bật — tự động hiện lời nhắn mới';
        }
      });
  }

  function unsubscribeRealtime() {
    if (repliesChannel && supabase) {
      supabase.removeChannel(repliesChannel);
      repliesChannel = null;
    }
  }

  async function enterDashboard() {
    DOM.loginSection.style.display = 'none';
    DOM.shell.classList.add('is-active');
    await Promise.all([loadSiteContent(), loadReplies(), loadStorageFiles()]);
    subscribeRepliesRealtime();
  }

  function exitDashboard(reason = '') {
    unsubscribeRealtime();
    DOM.shell.classList.remove('is-active');
    DOM.loginSection.style.display = 'flex';
    if (reason) showMsg(DOM.loginMessage, reason, true);
  }

  /* ========================================================================
     EVENT HANDLERS
     ======================================================================== */
  if (!supabase) {
    showMsg(
      DOM.loginMessage,
      'Chưa cấu hình SUPABASE_URL và SUPABASE_PUBLISHABLE_KEY trong file config.js.',
      true
    );
    DOM.loginBtn.disabled = true;
    return;
  }

  DOM.tabs.forEach((tab) => {
    tab.addEventListener('click', () => switchTab(tab.dataset.panel));
  });

  [DOM.inpGreeting, DOM.inpLetterBody, DOM.inpSignature].forEach((el) => {
    el.addEventListener('input', updateLivePreview);
  });

  DOM.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = DOM.loginEmail.value.trim();
    const password = DOM.loginPassword.value;
    if (!email || !password) return;

    DOM.loginBtn.disabled = true;
    DOM.loginBtn.textContent = 'Đang đăng nhập...';
    showMsg(DOM.loginMessage, '');

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    DOM.loginBtn.disabled = false;
    DOM.loginBtn.textContent = 'Đăng nhập quản trị';

    if (error || !data?.session) {
      showMsg(DOM.loginMessage, 'Email hoặc mật khẩu đăng nhập chưa đúng.', true);
      return;
    }

    const isAdmin = await verifyAdminAccess(data.session);
    if (!isAdmin) {
      await supabase.auth.signOut();
      showMsg(DOM.loginMessage, 'Tài khoản này chưa được cấp quyền trong bảng site_admins.', true);
      return;
    }

    DOM.loginPassword.value = '';
    enterDashboard();
  });

  DOM.btnLogout.addEventListener('click', async () => {
    await supabase.auth.signOut();
    exitDashboard('Đã đăng xuất an toàn.');
  });

  DOM.contentForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentContent) return;

    DOM.btnSaveContent.disabled = true;
    DOM.btnSaveContent.textContent = 'Đang lưu...';
    setCloudBadge('warning', 'Đang đồng bộ');

    const payload = {
      recipient_name: DOM.inpRecipient.value.trim(),
      sender_name: DOM.inpSender.value.trim(),
      event_title: DOM.inpEventTitle.value.trim(),
      event_date: DOM.inpEventDate.value.trim(),
      subtitle: DOM.inpSubtitle.value.trim(),
      greeting: DOM.inpGreeting.value.trim(),
      letter_body: DOM.inpLetterBody.value.trim(),
      signature: DOM.inpSignature.value.trim(),
      secret_note_title: DOM.inpSecretTitle.value.trim(),
      secret_note_body: DOM.inpSecretBody.value.trim(),
      is_published: DOM.inpPublished.value === 'true'
    };

    const { data, error } = await supabase
      .from('site_content')
      .update(payload)
      .eq('slug', siteSlug)
      .select()
      .single();

    DOM.btnSaveContent.disabled = false;
    DOM.btnSaveContent.textContent = 'Lưu thay đổi lên Supabase';

    if (error || !data) {
      setCloudBadge('danger', 'Mất kết nối');
      showMsg(DOM.contentSaveMsg, `Không thể lưu: ${error?.message || 'Lỗi máy chủ'}`, true);
      return;
    }

    currentContent = data;
    DOM.metricSiteTitle.textContent = data.event_title;
    DOM.metricPublishStatus.textContent = data.is_published ? 'Đang xuất bản' : 'Đang tạm ẩn';
    DOM.metricUpdatedAt.textContent = formatDateTime(data.updated_at);
    setCloudBadge('success', 'Đã kết nối');
    showMsg(DOM.contentSaveMsg, 'Đã lưu lời chúc lên Supabase thành công!');
  });

  DOM.musicConfigForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    DOM.btnSaveMusic.disabled = true;
    setCloudBadge('warning', 'Đang đồng bộ');

    const payload = {
      music_source: DOM.inpMusicSource.value,
      music_path: DOM.inpMusicPath.value.trim() || 'music/happy-new-year.mp3',
      music_loop: DOM.inpMusicLoop.checked
    };

    const { data, error } = await supabase
      .from('site_content')
      .update(payload)
      .eq('slug', siteSlug)
      .select()
      .single();

    DOM.btnSaveMusic.disabled = false;
    if (error || !data) {
      setCloudBadge('danger', 'Mất kết nối');
      showMsg(DOM.musicSaveMsg, `Lỗi lưu cấu hình nhạc: ${error?.message || 'Lỗi'}`, true);
      return;
    }

    currentContent = data;
    DOM.metricMusicState.textContent =
      data.music_source === 'supabase' ? `Storage: ${data.music_path}` : 'GitHub assets/happy-new-year.mp3';
    setCloudBadge('success', 'Đã kết nối');
    showMsg(DOM.musicSaveMsg, 'Đã cập nhật cấu hình nhạc thành công!');
    loadStorageFiles();
  });

  // Safe Upload: stores new file without deleting existing file until admin explicitly confirms
  DOM.btnUploadMusic.addEventListener('click', async () => {
    const file = DOM.inpMusicFile.files?.[0];
    if (!file) {
      showMsg(DOM.storageStatusMsg, 'Vui lòng chọn file MP3 trước khi tải lên.', true);
      return;
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase();
    const targetPath = `music/${Date.now()}-${safeName}`;

    DOM.btnUploadMusic.disabled = true;
    DOM.btnUploadMusic.textContent = 'Đang tải lên...';
    setCloudBadge('warning', 'Đang đồng bộ');

    const { error } = await supabase.storage.from(BUCKET_NAME).upload(targetPath, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || 'audio/mpeg'
    });

    DOM.btnUploadMusic.disabled = false;
    DOM.btnUploadMusic.textContent = 'Tải file MP3 lên Storage';

    if (error) {
      setCloudBadge('danger', 'Mất kết nối');
      showMsg(DOM.storageStatusMsg, `Upload thất bại: ${error.message}`, true);
      return;
    }

    DOM.inpMusicPath.value = targetPath;
    DOM.inpMusicSource.value = 'supabase';
    setCloudBadge('success', 'Đã kết nối');
    showMsg(
      DOM.storageStatusMsg,
      `Đã tải lên ${targetPath} (file cũ vẫn được giữ an toàn). Nhấn "Lưu cấu hình nhạc" để kích hoạt!`
    );
    loadStorageFiles();
  });

  DOM.btnPreviewAudio.addEventListener('click', async () => {
    const path = DOM.inpMusicPath.value.trim();
    if (!path) return;
    if (DOM.inpMusicSource.value === 'github') {
      DOM.adminAudioPreview.src = cfg.FALLBACK_AUDIO_SRC || 'assets/happy-new-year.mp3';
      DOM.adminAudioPreview.play().catch(() => {});
      return;
    }
    const { data, error } = await supabase.storage.from(BUCKET_NAME).createSignedUrl(path, 300);
    if (error || !data?.signedUrl) {
      showMsg(DOM.musicSaveMsg, `Không tạo được link nghe thử: ${error?.message || 'Kiểm tra đường dẫn'}`, true);
      return;
    }
    DOM.adminAudioPreview.src = data.signedUrl;
    DOM.adminAudioPreview.play().catch(() => {});
  });

  DOM.btnRefreshReplies.addEventListener('click', loadReplies);
  window.addEventListener('beforeunload', unsubscribeRealtime);

  // Restore existing valid admin session on load
  supabase.auth.getSession().then(async ({ data }) => {
    const session = data?.session;
    if (!session) return;
    const ok = await verifyAdminAccess(session);
    if (ok) enterDashboard();
    else await supabase.auth.signOut();
  });
})();
