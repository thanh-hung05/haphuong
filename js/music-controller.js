/**
 * MusicController — Single HTMLAudioElement supporting Mode A (Supabase Signed URL)
 * and Mode B (GitHub local assets/happy-new-year.mp3).
 * Never auto-plays before passcode unlock.
 */
window.MusicController = (() => {
  'use strict';

  let state = 'locked'; // 'locked' | 'unlocked' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'
  let unlocked = false;
  let collapsed = window.innerWidth < 480;
  let audio = null;
  let ui = null;

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function applyCollapseUI() {
    if (!ui) return;
    ui.player.classList.toggle('is-collapsed', collapsed);
    ui.btnCollapse.setAttribute('aria-expanded', String(!collapsed));
    ui.collapseSymbol.textContent = collapsed ? '♪' : '–';
  }

  function syncUI() {
    if (!ui || !audio) return;
    const isPlaying = state === 'playing';
    ui.player.classList.toggle('is-playing', isPlaying);
    ui.player.classList.toggle('has-retry', state === 'error' || (state === 'paused' && unlocked && audio.currentTime === 0));
    ui.iconPlay.style.display = isPlaying ? 'none' : 'block';
    ui.iconPause.style.display = isPlaying ? 'block' : 'none';
    ui.muteIcon.textContent = audio.muted || audio.volume === 0 ? '🔇' : '🔊';

    const statusLabels = {
      locked: 'Sẵn sàng phát sau khi mở khóa',
      unlocked: 'Đang chuẩn bị giai điệu...',
      loading: 'Đang tải giai điệu...',
      playing: 'Đang phát • Happy New Year',
      paused: 'Đã tạm dừng',
      ended: 'Bài nhạc đã phát xong',
      error: 'Không thể phát tự động — nhấn PHÁT NHẠC'
    };
    ui.stateText.textContent = statusLabels[state] || '';
  }

  async function playFromUnlock({ sourceUrl, fallbackUrl, loop = false }) {
    if (!audio) return;
    unlocked = true;

    const chosenUrl = sourceUrl || fallbackUrl || '';
    if (!chosenUrl) {
      state = 'error';
      syncUI();
      return;
    }

    // Only assign src if it hasn't been set yet or changed cleanly while stopped
    if (audio.src !== new URL(chosenUrl, window.location.href).href) {
      audio.src = chosenUrl;
      audio.dataset.fallback = fallbackUrl && fallbackUrl !== chosenUrl ? fallbackUrl : '';
    }
    audio.loop = Boolean(loop);

    if (!audio.paused) return; // Never restart if already playing
    state = 'loading';
    syncUI();
    try {
      await audio.play();
      state = 'playing';
    } catch {
      state = 'error';
      collapsed = false;
      applyCollapseUI();
    }
    syncUI();
  }

  async function togglePlayPause() {
    if (!audio) return;
    if (!unlocked) {
      if (collapsed) {
        collapsed = false;
        applyCollapseUI();
      }
      ui.stateText.textContent = 'Hãy mở khóa thiệp trước nhé 🔒';
      return;
    }

    if (audio.paused) {
      if (state === 'ended') audio.currentTime = 0;
      state = 'loading';
      syncUI();
      try {
        await audio.play();
        state = 'playing';
      } catch {
        state = 'error';
      }
    } else {
      audio.pause();
      state = 'paused';
    }
    syncUI();
  }

  function init(elements) {
    ui = elements;
    audio = elements.audio;
    audio.volume = 0.55;
    ui.volumeSlider.value = '0.55';

    audio.addEventListener('loadedmetadata', () => {
      ui.duration.textContent = formatTime(audio.duration);
    });

    audio.addEventListener('timeupdate', () => {
      if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
      ui.currentTime.textContent = formatTime(audio.currentTime);
      ui.progress.value = String((audio.currentTime / audio.duration) * 100);
    });

    audio.addEventListener('ended', () => {
      if (!audio.loop) {
        state = 'ended';
        syncUI();
      }
    });

    audio.addEventListener('error', () => {
      // Automatic fallback from Supabase Storage to GitHub assets if configured
      const fb = audio.dataset.fallback;
      if (unlocked && fb) {
        audio.dataset.fallback = '';
        audio.src = fb;
        audio.play().then(() => {
          state = 'playing';
          syncUI();
        }).catch(() => {
          state = 'error';
          syncUI();
        });
        return;
      }
      state = 'error';
      if (unlocked) {
        ui.stateText.textContent = 'Chưa tải được file nhạc — kiểm tra Storage / assets';
      }
      syncUI();
    });

    ui.btnToggle.addEventListener('click', togglePlayPause);
    ui.btnRetry.addEventListener('click', togglePlayPause);
    ui.btnCollapse.addEventListener('click', () => {
      collapsed = !collapsed;
      applyCollapseUI();
    });
    ui.btnMute.addEventListener('click', () => {
      audio.muted = !audio.muted;
      syncUI();
    });
    ui.volumeSlider.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      audio.volume = v;
      if (v > 0 && audio.muted) audio.muted = false;
      syncUI();
    });
    ui.progress.addEventListener('input', (e) => {
      if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
      audio.currentTime = (Number(e.target.value) / 100) * audio.duration;
    });

    applyCollapseUI();
    syncUI();
  }

  return {
    init,
    playFromUnlock
  };
})();
