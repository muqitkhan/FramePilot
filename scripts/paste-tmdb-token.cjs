/* Paste the Mac clipboard into the TV's FramePilot Settings field. */
'use strict';
const { execFileSync } = require('node:child_process');

async function main() {
  const save = process.argv[3] === '--save';
  const address = new URL(process.argv[2]);
  const target = address.protocol === 'ws:' ? address :
    new URL('ws://' + address.searchParams.get('ws'));
  if (target.protocol !== 'ws:' || !['localhost', '127.0.0.1'].includes(target.hostname) ||
      !/^\/devtools\/page\/[a-zA-Z0-9-]+$/.test(target.pathname) ||
      target.username || target.password || target.search || target.hash) {
    throw new Error('Use the local Application Debugging URL from ares-inspect.');
  }

  const socket = new WebSocket(target.href);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let id = 0;
  function call(method, params) {
    return new Promise((resolve, reject) => {
      const callId = ++id;
      function receive(event) {
        const message = JSON.parse(event.data);
        if (message.id !== callId) return;
        socket.removeEventListener('message', receive);
        if (message.error || message.result.exceptionDetails) reject(new Error('TV debug command failed.'));
        else resolve(message.result.result);
      }
      socket.addEventListener('message', receive);
      socket.send(JSON.stringify({ id: callId, method, params }));
    });
  }
  try {
    const field = await call('Runtime.evaluate', {
      expression: `document.querySelector('main[data-screen="settings"] input[aria-label="TMDB API Read Access Token"]')`
    });
    if (!field.objectId) throw new Error('Open FramePilot Settings on the TV first.');
    const token = execFileSync('pbpaste', { encoding: 'utf8', maxBuffer: 8192 }).trim();
    if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token) || token.length > 2048) {
      throw new Error('Copy the TMDB API Read Access Token to the Mac clipboard first.');
    }
    const result = await call('Runtime.callFunctionOn', {
      objectId: field.objectId,
      functionDeclaration: `function (value, save) {
        if (!this.isConnected) return false;
        const form = this.closest('main[data-screen="settings"]');
        const button = save && form && Array.from(form.querySelectorAll('button'))
          .find(function (item) { return item.textContent === 'Save token'; });
        if (save && !button) return false;
        this.value = value;
        if (this.value !== value) return false;
        if (button) button.click();
        return true;
      }`,
      arguments: [{ value: token }, { value: save }],
      returnByValue: true
    });
    if (!result.value) throw new Error('The TV settings field closed. Open Settings and try again.');
    console.log(save ? 'Token submitted on the TV. Go Back to Home to check the TMDB result.' :
      'Token pasted into the TV field. Select Save token with the remote.');
  } finally {
    socket.close();
  }
}

const timeout = setTimeout(() => {
  console.error('Could not reach the local TV debugger in time.');
  process.exit(1);
}, 10000);
main().catch(error => {
  const safeMessages = new Set([
    'Use the local Application Debugging URL from ares-inspect.',
    'Open FramePilot Settings on the TV first.',
    'Copy the TMDB API Read Access Token to the Mac clipboard first.',
    'The TV settings field closed. Open Settings and try again.',
    'TV debug command failed.'
  ]);
  console.error(safeMessages.has(error.message) ? error.message : 'Paste failed. Check the local TV debug connection and clipboard.');
  process.exitCode = 1;
}).finally(() => clearTimeout(timeout));
