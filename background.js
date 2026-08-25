(() => {
  'use strict';

  const CHATGPT_URL = 'https://chatgpt.com/';
  const INTERVAL_MS = 300;
  const DELIVERY_TIMEOUT_MS = 60000;
  const STORAGE_KEY = 'bulkLaunchState';
  let state = { status: 'ready', total: 0, launched: 0, completed: 0, pending: 0, failed: 0, downloaded: 0, closed: 0, nextDownloadOrder: 0, jobs: {} };

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const pendingCount = () => Math.max(0, state.total - state.completed - state.failed);
  async function broadcast() {
    state.pending = pendingCount();
    await chrome.storage.local.set({ [STORAGE_KEY]: state });
    chrome.runtime.sendMessage({ type: 'PROGRESS_UPDATE', state }).catch(() => {});
  }
  async function update(patch = {}) { state = { ...state, ...patch }; await broadcast(); }

  async function tryDeliver(job) {
    if (!job || job.deliveryStarted) return;
    job.deliveryStarted = true;
    const deadline = Date.now() + DELIVERY_TIMEOUT_MS;
    while (Date.now() < deadline) {
      try {
        const response = await chrome.tabs.sendMessage(job.tabId, { type: 'LAUNCH_PROMPT', prompt: job.prompt });
        if (response?.accepted) {
          job.status = 'generating';
          state.completed++;
          await update({ jobs: state.jobs });
          return;
        }
      } catch (_) { /* Content script may still be loading. */ }
      await sleep(500);
    }
    job.status = 'failed';
    state.failed++;
    await update({ jobs: state.jobs });
  }

  function pumpDownloads() {
    const job = Object.values(state.jobs).find(item => item.order === state.nextDownloadOrder && item.imageUrl && !item.downloadStarted);
    if (!job) return;
    job.downloadStarted = true;
    job.status = 'downloading';
    const filename = `ChatGPT-Bulk/prompt-${String(job.order + 1).padStart(3, '0')}.png`;
    chrome.downloads.download({ url: job.imageUrl, filename, conflictAction: 'uniquify', saveAs: false }, downloadId => {
      if (chrome.runtime.lastError || downloadId == null) {
        job.status = 'failed';
        state.failed++;
        update({ jobs: state.jobs });
        return;
      }
      job.downloadId = downloadId;
      update({ jobs: state.jobs });
    });
  }

  chrome.downloads.onChanged.addListener(change => {
    const job = Object.values(state.jobs).find(item => item.downloadId === change.id);
    if (!job || !change.state) return;
    if (change.state.current === 'complete') {
      job.status = 'downloaded';
      state.downloaded++;
      state.nextDownloadOrder++;
      update({ jobs: state.jobs }).then(() => {
        chrome.tabs.remove(job.tabId).then(() => {
          job.status = 'closed';
          state.closed++;
          update({ jobs: state.jobs, status: (state.downloaded + state.failed >= state.total) ? 'completed' : 'waiting' });
        }).catch(() => update({ jobs: state.jobs }));
        pumpDownloads();
      });
    } else if (change.state.current === 'interrupted') {
      job.status = 'failed';
      state.failed++;
      update({ jobs: state.jobs });
    }
  });

  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === 'complete' && state.jobs[tabId]) tryDeliver(state.jobs[tabId]);
  });
  chrome.tabs.onRemoved.addListener(tabId => {
    const job = state.jobs[tabId];
    if (job && !['downloaded', 'closed', 'failed'].includes(job.status)) {
      job.status = 'failed';
      state.failed++;
      update({ jobs: state.jobs });
    }
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === 'GET_PROGRESS') {
      chrome.storage.local.get(STORAGE_KEY).then(result => {
        if (result[STORAGE_KEY]) state = result[STORAGE_KEY];
        sendResponse({ state });
      });
      return true;
    }
    if (message?.type === 'IMAGE_READY' && sender.tab?.id != null && typeof message.imageUrl === 'string') {
      const job = state.jobs[sender.tab.id];
      if (job && !job.imageUrl) {
        job.imageUrl = message.imageUrl;
        job.status = 'image-ready';
        update({ jobs: state.jobs }).then(pumpDownloads);
      }
      sendResponse({ accepted: true });
      return true;
    }
    if (message?.type !== 'START_LAUNCH' || !Array.isArray(message.prompts)) return;
    const prompts = message.prompts.filter(p => typeof p === 'string' && p.trim());
    state = { status: 'launching', total: prompts.length, launched: 0, completed: 0, pending: prompts.length, failed: 0, downloaded: 0, closed: 0, nextDownloadOrder: 0, jobs: {} };
    broadcast();
    (async () => {
      for (let order = 0; order < prompts.length; order++) {
        try {
          const tab = await chrome.tabs.create({ url: CHATGPT_URL, active: false });
          state.jobs[tab.id] = { tabId: tab.id, order, prompt: prompts[order], status: 'opened', deliveryStarted: false };
          state.launched++;
          await update({ jobs: state.jobs });
        } catch (error) {
          state.failed++;
          await update({ jobs: state.jobs });
          console.error('Could not create ChatGPT tab:', error);
        }
        await sleep(INTERVAL_MS);
      }
      await update({ status: state.total ? 'waiting' : 'completed' });
    })();
    sendResponse({ accepted: true });
    return true;
  });

  chrome.storage.local.get(STORAGE_KEY).then(result => {
    if (result[STORAGE_KEY]) state = result[STORAGE_KEY];
  });
})();
