const { ipcRenderer } = require('electron');

let userTakeoverActive = false;
let lastScrollAt = 0;

function textOf(element) {
  if (!element) return '';
  const aria = element.getAttribute?.('aria-label') || element.getAttribute?.('title') || '';
  const value = aria || element.innerText || element.textContent || '';
  return String(value).replace(/\s+/g, ' ').trim().slice(0, 80);
}

function describeElement(element) {
  if (!element || element === window || element === document) {
    return { tag: 'document', text: '' };
  }
  const tag = String(element.tagName || '').toLowerCase() || 'element';
  const type = element.getAttribute?.('type') || '';
  const role = element.getAttribute?.('role') || '';
  const name = element.getAttribute?.('name') || '';
  const id = element.id ? `#${String(element.id).slice(0, 60)}` : '';
  const classes = typeof element.className === 'string'
    ? element.className.split(/\s+/).filter(Boolean).slice(0, 3).map((item) => `.${item}`).join('')
    : '';
  return {
    tag,
    type,
    role,
    name,
    hint: `${tag}${id}${classes}`.slice(0, 120),
    text: textOf(element)
  };
}

function isSensitive(element) {
  const type = String(element?.getAttribute?.('type') || '').toLowerCase();
  const autocomplete = String(element?.getAttribute?.('autocomplete') || '').toLowerCase();
  const name = String(element?.getAttribute?.('name') || '').toLowerCase();
  return type === 'password' || autocomplete.includes('password') || name.includes('password');
}

function send(type, payload = {}) {
  if (!userTakeoverActive) return;
  ipcRenderer.send('why-browser:user-event', {
    type,
    url: location.href,
    title: document.title,
    at: new Date().toISOString(),
    ...payload
  });
}

ipcRenderer.on('why-browser:user-takeover-state', (_event, payload) => {
  userTakeoverActive = payload?.active === true;
});

window.addEventListener('click', (event) => {
  send('click', {
    target: describeElement(event.target),
    x: Math.round(Number(event.clientX) || 0),
    y: Math.round(Number(event.clientY) || 0)
  });
}, true);

window.addEventListener('input', (event) => {
  const target = event.target;
  const value = typeof target?.value === 'string' ? target.value : '';
  send('input', {
    target: describeElement(target),
    valueLength: value.length,
    redacted: isSensitive(target)
  });
}, true);

window.addEventListener('change', (event) => {
  const target = event.target;
  const value = typeof target?.value === 'string' ? target.value : '';
  send('change', {
    target: describeElement(target),
    valueLength: value.length,
    checked: typeof target?.checked === 'boolean' ? target.checked : undefined,
    redacted: isSensitive(target)
  });
}, true);

window.addEventListener('submit', (event) => {
  send('submit', {
    target: describeElement(event.target)
  });
}, true);

window.addEventListener('keydown', (event) => {
  const key = String(event.key || '');
  const printable = key.length === 1;
  send('key', {
    key: printable ? '字符输入' : key,
    meta: event.metaKey,
    ctrl: event.ctrlKey,
    alt: event.altKey,
    shift: event.shiftKey,
    target: describeElement(event.target)
  });
}, true);

window.addEventListener('scroll', () => {
  const now = Date.now();
  if (now - lastScrollAt < 700) return;
  lastScrollAt = now;
  send('scroll', {
    x: Math.round(window.scrollX || 0),
    y: Math.round(window.scrollY || 0)
  });
}, true);
