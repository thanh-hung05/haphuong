/**
 * PasswordController — Single unified password input supporting Dual Access:
 * - Guest / Letter Access -> Guest celebration flow
 * - Server / Admin Access -> Server Control Center transition flow
 */
window.PasswordController = (() => {
  'use strict';

  let submitting = false;

  function init({
    stageEl,
    formEl,
    inputEl,
    dotsEls,
    errorEl,
    retryBtnEl,
    toggleBtnEl,
    eyeIconEl,
    submitBtnEl,
    lockIconEl,
    onGuestSuccess,
    onAdminSuccess
  }) {
    function setLoading(loading) {
      submitting = loading;
      submitBtnEl.disabled = loading;
      if (retryBtnEl) retryBtnEl.disabled = loading;
      submitBtnEl.innerHTML = loading
        ? '<span class="inline-spinner" aria-hidden="true"></span><span>Đang xác minh...</span>'
        : '<span>MỞ KHÓA ❤️</span>';
    }

    function showError(msg, retryable = false) {
      errorEl.textContent = msg;
      errorEl.classList.add('is-visible');
      if (retryBtnEl) retryBtnEl.style.display = retryable ? 'inline-flex' : 'none';
      inputEl.classList.add('is-error-border');
      inputEl.classList.remove('is-shaking');
      void inputEl.offsetWidth;
      inputEl.classList.add('is-shaking');
    }

    inputEl.addEventListener('input', () => {
      const len = inputEl.value.length;
      dotsEls.forEach((dot, idx) => dot.classList.toggle('is-filled', idx < len));
      errorEl.classList.remove('is-visible');
      if (retryBtnEl) retryBtnEl.style.display = 'none';
      inputEl.classList.remove('is-error-border');
    });

    toggleBtnEl.addEventListener('click', () => {
      const isPass = inputEl.type === 'password';
      inputEl.type = isPass ? 'text' : 'password';
      toggleBtnEl.setAttribute('aria-pressed', String(isPass));
      eyeIconEl.innerHTML = isPass
        ? '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line>'
        : '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle>';
    });

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => {
        if (!stageEl.classList.contains('is-active')) {
          stageEl.style.height = '';
          return;
        }
        const vv = window.visualViewport;
        stageEl.style.height = vv.height < window.innerHeight - 20 ? `${vv.height}px` : '';
        if (document.activeElement === inputEl) {
          setTimeout(() => submitBtnEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 80);
        }
      });
    }

    async function handleSubmit() {
      if (submitting) return;
      const password = inputEl.value.trim();
      if (!password) {
        showError('Vui lòng nhập mật khẩu trước nhé!');
        return;
      }

      if (retryBtnEl) retryBtnEl.style.display = 'none';
      setLoading(true);
      const result = await window.CloudService.unlockOrRoute(password);

      if (!result.ok) {
        setLoading(false);
        showError(result.error, Boolean(result.retryable));
        return;
      }

      inputEl.blur();
      inputEl.value = '';
      dotsEls.forEach((dot) => dot.classList.remove('is-filled'));
      stageEl.style.height = '';

      if (result.mode === 'admin') {
        setLoading(false);
        onAdminSuccess(result);
        return;
      }

      formEl.classList.add('is-unlocked');
      lockIconEl.innerHTML =
        '<path fill="#FFF9FC" stroke="none" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>';

      onGuestSuccess(result);
    }

    formEl.addEventListener('submit', (e) => {
      e.preventDefault();
      handleSubmit();
    });

    if (retryBtnEl) {
      retryBtnEl.addEventListener('click', handleSubmit);
    }
  }

  return { init };
})();
