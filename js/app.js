/**
 * Main Application Orchestrator for index.html
 * Supports Dual Access Routing:
 * 1) Guest / Letter Access -> Heart Explosion -> Fireworks -> Music -> Letter
 * 2) Server / Admin Access -> Cloud Server Transition -> Server Control Center
 */
(() => {
  'use strict';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const supportsFineHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const STATE = {
    currentStage: 'envelope',
    giftOpened: false,
    letterRevealedOnce: false,
    stageTimers: [],
    letterTimers: [],
    transitionLock: false,
    adminAssetsLoaded: false
  };

  const DOM = {
    nebulaLayer: document.getElementById('nebula-layer'),
    canvas: document.getElementById('universe-canvas'),
    cursorAura: document.getElementById('cursor-aura'),
    lightFlash: document.getElementById('light-flash'),

    stageEnvelope: document.getElementById('stage-envelope'),
    stagePasscode: document.getElementById('stage-passcode'),
    stageServerTransition: document.getElementById('stage-server-transition'),
    serverControlHost: document.getElementById('server-control-host'),
    stageHearts: document.getElementById('stage-hearts'),
    stageFireworks: document.getElementById('stage-fireworks'),
    storyMain: document.getElementById('story-main'),

    envelopeScene: document.getElementById('envelope-scene'),
    envelopeStage: document.getElementById('envelope-stage'),
    btnOpenEnvelope: document.getElementById('btn-open-envelope'),

    btnEnterStory: document.getElementById('btn-enter-story'),
    btnReplayFireworks: document.getElementById('btn-replay-fireworks'),
    btnFinaleFireworks: document.getElementById('btn-finale-fireworks'),

    letterLinesBox: document.getElementById('letter-lines'),
    btnReplayLetter: document.getElementById('btn-replay-letter'),
    btnShowAllLetter: document.getElementById('btn-show-all-letter'),

    btnGiftBox: document.getElementById('btn-gift-box'),
    giftSecretNote: document.getElementById('gift-secret-note'),
    giftTapHint: document.getElementById('gift-tap-hint'),

    btnReread: document.getElementById('btn-reread'),
    floatingLeftTools: document.getElementById('floating-left-tools'),
    btnFloatHeart: document.getElementById('btn-float-heart'),
    btnScrollTop: document.getElementById('btn-scroll-top')
  };

  function clearStageTimers() {
    STATE.stageTimers.forEach((id) => clearTimeout(id));
    STATE.stageTimers = [];
  }

  function flashLight() {
    if (prefersReducedMotion) return;
    DOM.lightFlash.classList.add('is-flashing');
    setTimeout(() => DOM.lightFlash.classList.remove('is-flashing'), 380);
  }

  function switchOverlayStage(fromEl, toEl, nextStage) {
    STATE.currentStage = nextStage;
    if (fromEl) {
      fromEl.classList.add('is-leaving');
      fromEl.classList.remove('is-active');
      fromEl.setAttribute('aria-hidden', 'true');
      setTimeout(() => fromEl.classList.remove('is-leaving'), 720);
    }
    if (toEl) {
      toEl.classList.add('is-active');
      toEl.setAttribute('aria-hidden', 'false');
    }
  }

  function loadStylesheetOnce(href) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`link[href="${href}"]`)) {
        resolve();
        return;
      }
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.onload = resolve;
      link.onerror = reject;
      document.head.appendChild(link);
    });
  }

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) {
        resolve();
        return;
      }
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.body.appendChild(s);
    });
  }

  async function enterServerControlCenter(adminResult) {
    clearStageTimers();
    STATE.transitionLock = true;
    document.body.classList.add('is-server-mode');
    switchOverlayStage(DOM.stagePasscode, DOM.stageServerTransition, 'server-transition');

    try {
      if (!STATE.adminAssetsLoaded) {
        await Promise.all([
          loadStylesheetOnce('css/admin.css'),
          loadScriptOnce('js/control-center.js')
        ]);
        STATE.adminAssetsLoaded = true;
      }

      setTimeout(() => {
        switchOverlayStage(DOM.stageServerTransition, null, 'server-control-center');
        DOM.serverControlHost.classList.add('is-active');
        DOM.serverControlHost.setAttribute('aria-hidden', 'false');
        STATE.transitionLock = false;

        if (window.ServerControlCenter) {
          window.ServerControlCenter.mount(DOM.serverControlHost, {
            initialSetupMode: Boolean(adminResult?.setupMode),
            onExitToEnvelope: () => {
              DOM.serverControlHost.classList.remove('is-active');
              DOM.serverControlHost.setAttribute('aria-hidden', 'true');
              DOM.serverControlHost.innerHTML = '';
              document.body.classList.remove('is-server-mode');
              DOM.stageEnvelope.classList.add('is-active');
              DOM.stageEnvelope.setAttribute('aria-hidden', 'false');
              document.getElementById('envelope-stage').classList.remove('is-opening');
              STATE.currentStage = 'envelope';
            }
          });
        }
      }, prefersReducedMotion ? 200 : 1450);
    } catch {
      document.getElementById('server-transition-sub').textContent =
        'Không thể tải module quản trị. Vui lòng thử mở trực tiếp trang admin.html.';
      STATE.transitionLock = false;
    }
  }

  function hydrateUnlockedContent(content) {
    if (!content) return;
    const recipient = content.recipient_name || 'Hà Phương';
    const sender = content.sender_name || 'Thanh Hưng';

    document.getElementById('fw-title').textContent = (content.event_title || 'HAPPY NEW YEAR').replace(/\s*2027$/, '');
    document.getElementById('fw-greeting').textContent = `Chào năm mới nhé, ${recipient}! ❤️`;
    document.getElementById('hero-date-text').textContent = content.event_date || '01 JANUARY 2027';
    document.getElementById('hero-recipient-line').textContent = `Gửi ${recipient} ❤️`;
    document.getElementById('hero-lead').textContent = `“${content.subtitle || 'Một vũ trụ nhỏ được tạo nên chỉ để gửi đến một người đặc biệt.'}”`;
    document.getElementById('letter-salutation').textContent = content.greeting || `Gửi ${recipient},`;
    document.getElementById('letter-signature').textContent = content.signature || `From: ${sender}`;
    document.getElementById('finale-from').textContent = content.signature || `From: ${sender}`;
    document.getElementById('reply-sender-name').textContent = sender;
    document.getElementById('secret-note-title').textContent = content.secret_note_title || 'Điều mình muốn nói nhất...';
    document.getElementById('secret-note-body').textContent = content.secret_note_body || '';

    const paragraphs = String(content.letter_body || '')
      .split(/\n\s*\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    DOM.letterLinesBox.innerHTML = '';
    paragraphs.forEach((text, index) => {
      const p = document.createElement('p');
      p.className = 'letter-line';
      if (index === paragraphs.length - 2 && paragraphs.length >= 2) {
        p.classList.add('letter-highlight');
      } else if (index === paragraphs.length - 1) {
        p.classList.add('letter-italic-wish');
      }
      p.textContent = text;
      DOM.letterLinesBox.appendChild(p);
    });
  }

  function handleOpenEnvelope() {
    if (STATE.transitionLock || STATE.currentStage !== 'envelope') return;
    STATE.transitionLock = true;
    DOM.envelopeStage.classList.add('is-opening');

    const rect = DOM.envelopeStage.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height * 0.45;
    for (let i = 0; i < 10; i++) {
      setTimeout(() => window.ParticleEngine.spawnHeart(cx + (Math.random() - 0.5) * 40, cy, false, 0), 320 + i * 45);
    }

    const t = setTimeout(() => {
      flashLight();
      switchOverlayStage(DOM.stageEnvelope, DOM.stagePasscode, 'passcode');
      STATE.transitionLock = false;
      setTimeout(() => document.getElementById('passcode-input').focus({ preventScroll: true }), 420);
    }, 1000);
    STATE.stageTimers.push(t);
  }

  function clearLetterTimers() {
    STATE.letterTimers.forEach((id) => clearTimeout(id));
    STATE.letterTimers = [];
  }

  function revealLetterLines(instant = false) {
    clearLetterTimers();
    const lines = DOM.letterLinesBox.querySelectorAll('.letter-line');
    if (instant || prefersReducedMotion) {
      lines.forEach((l) => l.classList.add('is-shown'));
      return;
    }
    lines.forEach((l) => l.classList.remove('is-shown'));
    lines.forEach((line, idx) => {
      STATE.letterTimers.push(setTimeout(() => line.classList.add('is-shown'), 200 + idx * 480));
    });
  }

  function setupScrollObserver() {
    const elements = document.querySelectorAll('.reveal-on-scroll');
    if (prefersReducedMotion || !('IntersectionObserver' in window)) {
      elements.forEach((el) => el.classList.add('is-in-view'));
      revealLetterLines(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-in-view');
          if (entry.target.classList.contains('letter-card-wrap') && !STATE.letterRevealedOnce) {
            STATE.letterRevealedOnce = true;
            revealLetterLines(false);
          }
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.06 }
    );

    elements.forEach((el) => observer.observe(el));
  }

  function enterMainStory() {
    if (STATE.currentStage === 'story') return;
    switchOverlayStage(DOM.stageFireworks, null, 'story');
    DOM.stageEnvelope.classList.remove('is-active');
    DOM.stagePasscode.classList.remove('is-active');
    DOM.stageHearts.classList.remove('is-active');

    DOM.storyMain.classList.add('is-visible');
    DOM.floatingLeftTools.style.display = 'flex';
    requestAnimationFrame(() => {
      DOM.storyMain.classList.add('is-entered');
      window.scrollTo({ top: 0, behavior: 'auto' });
      setupScrollObserver();
    });
  }

  function triggerStoryFireworks() {
    window.ParticleEngine.startFireworkShow(3800);
    window.ParticleEngine.launchRocket(window.innerWidth * 0.5, window.innerHeight * 0.2, true);
  }

  /* ========================================================================
     BOOTSTRAP
     ======================================================================== */
  window.ParticleEngine.init(DOM.canvas);

  window.MusicController.init({
    audio: document.getElementById('bg-audio'),
    player: document.getElementById('music-player'),
    btnToggle: document.getElementById('btn-music-toggle'),
    iconPlay: document.getElementById('icon-play'),
    iconPause: document.getElementById('icon-pause'),
    stateText: document.getElementById('music-state-text'),
    btnCollapse: document.getElementById('btn-music-collapse'),
    collapseSymbol: document.getElementById('collapse-symbol'),
    progress: document.getElementById('music-progress'),
    currentTime: document.getElementById('music-current-time'),
    duration: document.getElementById('music-duration'),
    btnMute: document.getElementById('btn-music-mute'),
    muteIcon: document.getElementById('mute-icon'),
    volumeSlider: document.getElementById('volume-slider'),
    btnRetry: document.getElementById('btn-music-retry')
  });

  window.PasswordController.init({
    stageEl: DOM.stagePasscode,
    formEl: document.getElementById('passcode-form'),
    inputEl: document.getElementById('passcode-input'),
    dotsEls: document.querySelectorAll('#passcode-dots .passcode-dot'),
    errorEl: document.getElementById('passcode-error'),
    retryBtnEl: document.getElementById('btn-retry-unlock'),
    toggleBtnEl: document.getElementById('btn-toggle-pass'),
    eyeIconEl: document.getElementById('eye-icon'),
    submitBtnEl: document.getElementById('btn-unlock'),
    lockIconEl: document.getElementById('lock-icon-svg'),
    onGuestSuccess: (result) => {
      hydrateUnlockedContent(result.content);
      window.MusicController.playFromUnlock(result.musicConfig);

      clearStageTimers();
      STATE.transitionLock = true;

      STATE.stageTimers.push(setTimeout(() => {
        flashLight();
        switchOverlayStage(DOM.stagePasscode, DOM.stageHearts, 'hearts');
        window.ParticleEngine.triggerHeartCelebration();
      }, 380));

      STATE.stageTimers.push(setTimeout(() => {
        switchOverlayStage(DOM.stageHearts, DOM.stageFireworks, 'fireworks');
        window.ParticleEngine.startFireworkShow(5600);
      }, 2900));

      STATE.stageTimers.push(setTimeout(() => {
        STATE.transitionLock = false;
        if (STATE.currentStage === 'fireworks') {
          enterMainStory();
        }
      }, 8700));
    },
    onAdminSuccess: (result) => {
      enterServerControlCenter(result);
    }
  });

  window.ReplyService.init({
    openBtnEl: document.getElementById('btn-open-reply'),
    modalEl: document.getElementById('reply-modal'),
    closeBtnEl: document.getElementById('btn-close-modal'),
    nameInputEl: document.getElementById('reply-name-input'),
    textareaEl: document.getElementById('reply-textarea'),
    charCountEl: document.getElementById('reply-char-count'),
    feedbackEl: document.getElementById('reply-feedback'),
    submitBtnEl: document.getElementById('btn-share-reply'),
    copyBtnEl: document.getElementById('btn-copy-reply')
  });

  DOM.btnOpenEnvelope.addEventListener('click', handleOpenEnvelope);
  DOM.envelopeStage.addEventListener('click', handleOpenEnvelope);
  DOM.envelopeStage.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleOpenEnvelope();
    }
  });

  DOM.btnEnterStory.addEventListener('click', () => {
    clearStageTimers();
    STATE.transitionLock = false;
    enterMainStory();
  });

  DOM.btnReplayLetter.addEventListener('click', () => revealLetterLines(false));
  DOM.btnShowAllLetter.addEventListener('click', () => revealLetterLines(true));
  DOM.btnReplayFireworks.addEventListener('click', triggerStoryFireworks);
  DOM.btnFinaleFireworks.addEventListener('click', triggerStoryFireworks);

  DOM.btnReread.addEventListener('click', () => {
    document.getElementById('letter-section').scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => revealLetterLines(false), 520);
  });

  DOM.btnGiftBox.addEventListener('click', () => {
    STATE.giftOpened = !STATE.giftOpened;
    DOM.btnGiftBox.classList.toggle('is-opened', STATE.giftOpened);
    DOM.btnGiftBox.setAttribute('aria-expanded', String(STATE.giftOpened));
    DOM.giftSecretNote.classList.toggle('is-revealed', STATE.giftOpened);
    DOM.giftSecretNote.setAttribute('aria-hidden', String(!STATE.giftOpened));
    DOM.giftTapHint.textContent = STATE.giftOpened ? 'Món quà nhỏ đã được mở ✨' : 'Chạm để mở quà 🎁';

    if (STATE.giftOpened) {
      const rect = DOM.btnGiftBox.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      for (let i = 0; i < 16; i++) {
        window.ParticleEngine.spawnHeart(cx + (Math.random() - 0.5) * 24, cy, true, i % 3);
      }
    }
  });

  DOM.btnFloatHeart.addEventListener('click', () => {
    const cx = window.innerWidth * (0.35 + Math.random() * 0.3);
    const cy = window.innerHeight * 0.65;
    for (let i = 0; i < 10; i++) {
      window.ParticleEngine.spawnHeart(cx, cy, true, i % 3);
    }
    window.ParticleEngine.launchRocket(cx, window.innerHeight * 0.24, false);
  });

  window.addEventListener('scroll', () => {
    DOM.btnScrollTop.classList.toggle('is-shown', window.scrollY > 340);
  }, { passive: true });

  DOM.btnScrollTop.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  document.addEventListener('click', (e) => {
    if (STATE.currentStage !== 'story') return;
    if (e.target.closest('button, a, input, textarea, aside, .modal-card')) return;
    for (let i = 0; i < 4; i++) {
      window.ParticleEngine.spawnHeart(e.clientX, e.clientY, false, 1);
    }
  });

  if (!prefersReducedMotion && supportsFineHover) {
    let rafMouse = false;
    let mx = 0;
    let my = 0;

    document.addEventListener('mousemove', (e) => {
      mx = e.clientX;
      my = e.clientY;
      if (rafMouse) return;
      rafMouse = true;
      requestAnimationFrame(() => {
        rafMouse = false;
        DOM.cursorAura.style.opacity = '1';
        DOM.cursorAura.style.setProperty('--cx', `${mx}px`);
        DOM.cursorAura.style.setProperty('--cy', `${my}px`);

        const nx = (mx / window.innerWidth - 0.5) * 16;
        const ny = (my / window.innerHeight - 0.5) * 12;
        DOM.nebulaLayer.style.setProperty('--px', `${-nx.toFixed(1)}px`);
        DOM.nebulaLayer.style.setProperty('--py', `${-ny.toFixed(1)}px`);
        if (STATE.currentStage === 'envelope') {
          DOM.envelopeScene.style.setProperty('--px', `${nx.toFixed(1)}px`);
          DOM.envelopeScene.style.setProperty('--py', `${ny.toFixed(1)}px`);
        }
      });
    }, { passive: true });

    document.addEventListener('mouseleave', () => {
      DOM.cursorAura.style.opacity = '0';
    });
  }
})();
