/**
 * ReplyService — Handles recipient reply modal & persists replies via `submit-reply` Edge Function.
 * Never fakes success; preserves user input on network/server failure.
 */
window.ReplyService = (() => {
  'use strict';

  const MAX_MESSAGE = 1000;
  let sending = false;

  function init({
    openBtnEl,
    modalEl,
    closeBtnEl,
    nameInputEl,
    textareaEl,
    charCountEl,
    feedbackEl,
    submitBtnEl,
    copyBtnEl
  }) {
    function setFeedback(text, kind = '') {
      feedbackEl.textContent = text;
      feedbackEl.classList.remove('is-error', 'is-success');
      if (kind) feedbackEl.classList.add(`is-${kind}`);
    }

    function updateCounter() {
      charCountEl.textContent = `${textareaEl.value.length}/${MAX_MESSAGE}`;
    }

    function openModal() {
      const content = window.CloudService.getCachedContent();
      if (content?.recipient_name && !nameInputEl.value.trim()) {
        nameInputEl.placeholder = `${content.recipient_name} (tùy chọn)`;
      }
      setFeedback('');
      updateCounter();
      modalEl.classList.add('is-open');
      setTimeout(() => textareaEl.focus(), 180);
    }

    function closeModal() {
      modalEl.classList.remove('is-open');
    }

    openBtnEl.addEventListener('click', openModal);
    closeBtnEl.addEventListener('click', closeModal);
    modalEl.addEventListener('click', (e) => {
      if (e.target === modalEl) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modalEl.classList.contains('is-open')) {
        closeModal();
      }
    });

    textareaEl.addEventListener('input', updateCounter);

    copyBtnEl.addEventListener('click', async () => {
      const msg = textareaEl.value.trim();
      if (!msg) {
        setFeedback('Hãy viết vài chữ trước khi sao chép nhé!', 'error');
        return;
      }
      try {
        await navigator.clipboard.writeText(msg);
        setFeedback('Đã sao chép lời nhắn vào bộ nhớ tạm.', 'success');
      } catch {
        textareaEl.select();
        setFeedback('Hãy bôi đen và sao chép nội dung ở ô phía trên nhé!');
      }
    });

    submitBtnEl.addEventListener('click', async () => {
      if (sending) return;
      const msg = textareaEl.value.trim();
      const displayName = nameInputEl.value.trim();

      if (!msg) {
        setFeedback('Hãy viết vài chữ trước khi gửi hồi đáp nhé!', 'error');
        return;
      }
      if (msg.length > MAX_MESSAGE) {
        setFeedback(`Lời nhắn tối đa ${MAX_MESSAGE} ký tự.`, 'error');
        return;
      }

      sending = true;
      submitBtnEl.disabled = true;
      submitBtnEl.innerHTML = '<span class="inline-spinner" aria-hidden="true"></span><span>Đang gửi...</span>';
      setFeedback('');

      const res = await window.CloudService.submitReply({
        displayName,
        message: msg
      });

      sending = false;
      submitBtnEl.disabled = false;
      submitBtnEl.innerHTML = '<span>Gửi hồi đáp 💌</span>';

      if (!res.ok) {
        setFeedback(res.error, 'error');
        return;
      }

      textareaEl.value = '';
      updateCounter();
      setFeedback(res.message, 'success');
    });
  }

  return { init };
})();
