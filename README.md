# Bulk Multi-Prompt Launcher for ChatGPT

This Manifest V3 extension opens one `https://chatgpt.com/` tab per non-empty line and sends each prompt when that tab's ChatGPT composer is ready. The launcher now uses a background service worker, so the popup can close without stopping the job.

## What changed in version 1.1.0

The extension no longer waits for one ChatGPT page to finish loading before opening the next tab. It creates tabs on a 300 ms cadence, while delivery to each tab happens independently after its page reaches a usable state. The dashboard displays total prompts, opened tabs, sent prompts, failed prompts, pending prompts, a percentage bar, and a live status message.

## Install or update locally

Open `chrome://extensions`, enable **Developer mode**, select **Load unpacked**, and choose this folder. If an older copy is already installed, use **Reload** after replacing the files. Keep ChatGPT signed in, open the extension popup, paste one prompt per line, and select **Launch All Prompts**.

## Files

| File | Purpose |
|---|---|
| `manifest.json` | Manifest V3 metadata, permissions, popup, service worker, and content-script registration |
| `popup.html` | Dark-mode dashboard with progress counters and progress bar |
| `popup.js` | Dashboard rendering, prompt parsing, and start/status messaging |
| `background.js` | Non-blocking tab spawning, per-tab delivery retries, state persistence, and progress events |
| `content.js` | Polling-based composer detection, React-compatible value updates, and submission |
| `README.md` | Installation and operational notes |

## Important behavior

The **Opened** counter represents tabs created. The **Sent** counter represents tabs where the content script accepted the prompt and triggered the Send button or keyboard fallback. **Pending** means prompts not yet marked sent or failed. ChatGPT is a dynamic application and may change its selectors or event handling; the extension supports common textarea and contenteditable composer variants.

This extension does not bypass authentication, rate limits, CAPTCHAs, or service safeguards. Large bursts of tabs may still be constrained by Chrome or by ChatGPT itself.
