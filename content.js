(() => {
  'use strict';

  let activeRun = false;
  let imageObserver = null;
  const POLL_MS = 150;
  const MAX_WAIT_MS = 90000;
  const MIN_GENERATION_MS = 3000;
  const STABLE_IMAGE_MS = 1800;
  const INPUT_SELECTORS = ['#prompt-textarea', 'textarea[placeholder*="Message"]', 'textarea[data-id="root"]', '[contenteditable="true"][role="textbox"]', '[contenteditable="true"]'];
  const SEND_SELECTORS = ['button[data-testid="send-button"]', 'button[aria-label*="Send" i]', 'button[title*="Send" i]', 'form button[type="submit"]'];
  const STOP_SELECTORS = ['button[data-testid="stop-button"]', 'button[aria-label*="Stop generating" i]', 'button[aria-label*="Stop" i]', 'button[title*="Stop" i]'];
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const find = selectors => selectors.map(s => document.querySelector(s)).find(Boolean);
  const validImages = () => [...document.images].filter(img => {
    const src = img.currentSrc || img.src;
    return /^https?:\/\//i.test(src) && img.complete && img.naturalWidth > 100 && img.naturalHeight > 100;
  });

  function setValue(element, value) {
    element.focus();
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
      const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(element, value); else element.value = value;
    } else element.textContent = value;
    element.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    element.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    try { element.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: value })); } catch (_) {}
  }

  async function waitForFinalImage(beforeElements, beforeSources, sentAt) {
    let candidate = null;
    let candidateSource = '';
    let candidateSince = 0;
    let sawGeneratingState = false;
    const deadline = Date.now() + MAX_WAIT_MS;

    while (Date.now() < deadline) {
      const stopButton = find(STOP_SELECTORS);
      if (stopButton && !stopButton.disabled && stopButton.getAttribute('aria-disabled') !== 'true') sawGeneratingState = true;

      const now = Date.now();
      if (now - sentAt >= MIN_GENERATION_MS && (!sawGeneratingState || !stopButton)) {
        const possible = validImages().find(img => {
          const src = img.currentSrc || img.src;
          // Accept only an image element added after sending or whose URL changed after sending.
          return !beforeElements.has(img) && !beforeSources.has(src);
        });
        if (possible) {
          const src = possible.currentSrc || possible.src;
          if (candidate !== possible || candidateSource !== src) {
            candidate = possible;
            candidateSource = src;
            candidateSince = now;
          } else if (now - candidateSince >= STABLE_IMAGE_MS) {
            return src;
          }
        }
      }
      await sleep(250);
    }
    return null;
  }

  async function automate(prompt) {
    if (activeRun) return false;
    activeRun = true;
    try {
      const beforeElements = new Set(document.images);
      const beforeSources = new Set(validImages().map(img => img.currentSrc || img.src));
      const deadline = Date.now() + MAX_WAIT_MS;
      let input = null;
      while (Date.now() < deadline && !(input = find(INPUT_SELECTORS))) await sleep(POLL_MS);
      if (!input) return false;
      setValue(input, prompt);
      await sleep(250);

      let send = null;
      while (Date.now() < deadline) {
        send = find(SEND_SELECTORS);
        if (send && !send.disabled && send.getAttribute('aria-disabled') !== 'true') break;
        await sleep(POLL_MS);
      }
      const sentAt = Date.now();
      if (send && !send.disabled && send.getAttribute('aria-disabled') !== 'true') send.click();
      else {
        input.focus();
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true }));
      }

      const imageUrl = await waitForFinalImage(beforeElements, beforeSources, sentAt);
      if (!imageUrl) return true;
      chrome.runtime.sendMessage({ type: 'IMAGE_READY', imageUrl }).catch(() => {});
      return true;
    } finally { activeRun = false; }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== 'LAUNCH_PROMPT' || typeof message.prompt !== 'string') return;
    automate(message.prompt).then(accepted => sendResponse({ accepted })).catch(() => sendResponse({ accepted: false }));
    return true;
  });
})();
