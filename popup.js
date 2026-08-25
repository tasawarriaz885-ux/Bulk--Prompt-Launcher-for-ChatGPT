(() => {
  'use strict';

  const input = document.getElementById('prompts');
  const launch = document.getElementById('launch');
  const count = document.getElementById('count');
  const status = document.getElementById('status');
  const statusText = document.getElementById('statusText');
  const progressBar = document.getElementById('progressBar');
  const progressLabel = document.getElementById('progressLabel');
  const remainingLabel = document.getElementById('remainingLabel');
  const totalValue = document.getElementById('totalValue');
  const launchedValue = document.getElementById('launchedValue');
  const completedValue = document.getElementById('completedValue');
  const failedValue = document.getElementById('failedValue');
  const downloadedValue = document.getElementById('downloadedValue');
  const closedValue = document.getElementById('closedValue');

  const getPrompts = () => input.value.split(/\r?\n/).map(p => p.trim()).filter(Boolean);
  const setInputCount = () => {
    const n = getPrompts().length;
    count.textContent = `${n} prompt${n === 1 ? '' : 's'}`;
  };

  function render(state = {}) {
    const total = Number(state.total) || 0;
    const launched = Number(state.launched) || 0;
    const completed = Number(state.completed) || 0;
    const pending = Math.max(0, Number(state.pending) || 0);
    const failed = Number(state.failed) || 0;
    const downloaded = Number(state.downloaded) || 0;
    const closed = Number(state.closed) || 0;
    const percent = total ? Math.min(100, Math.round(((completed + failed) / total) * 100)) : 0;

    totalValue.textContent = total;
    launchedValue.textContent = launched;
    completedValue.textContent = completed;
    failedValue.textContent = failed;
    downloadedValue.textContent = downloaded;
    closedValue.textContent = closed;
    progressBar.style.width = `${percent}%`;
    progressLabel.textContent = `${percent}% complete`;
    remainingLabel.textContent = `${pending} pending`;

    const isRunning = state.status === 'launching' || state.status === 'waiting';
    launch.disabled = isRunning;
    let text = 'Ready';
    let kind = '';
    if (state.status === 'launching' || state.status === 'waiting') {
      text = `Tabs: ${launched}/${total} opened • ${completed}/${total} sent • ${downloaded}/${total} downloaded`;
      kind = 'loading';
    } else if (state.status === 'completed') {
      text = failed ? `Completed: ${completed} sent, ${failed} failed.` : `Completed: ${completed} prompts sent.`;
      kind = failed ? 'error' : 'success';
    }
    statusText.textContent = text;
    status.className = `status ${kind}`.trim();
  }

  input.addEventListener('input', setInputCount);
  launch.addEventListener('click', () => {
    const prompts = getPrompts();
    if (!prompts.length) {
      statusText.textContent = 'Add at least one non-empty prompt.';
      status.className = 'status error';
      input.focus();
      return;
    }
    launch.disabled = true;
    chrome.runtime.sendMessage({ type: 'START_LAUNCH', prompts }, response => {
      if (chrome.runtime.lastError || !response?.accepted) {
        launch.disabled = false;
        statusText.textContent = 'Could not start the launch.';
        status.className = 'status error';
      }
    });
  });

  chrome.runtime.onMessage.addListener(message => {
    if (message?.type === 'PROGRESS_UPDATE') render(message.state);
  });

  chrome.runtime.sendMessage({ type: 'GET_PROGRESS' }, response => {
    if (!chrome.runtime.lastError && response?.state) render(response.state);
    else render();
  });
  setInputCount();
})();
