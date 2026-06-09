const REF_ATTR = 'data-da-ref';

function getSnapshot(options) {
  const {
    interactive = true,
    compact = true,
    depth = 6,
    selector = '',
    maxRefs = 80,
    maxChars = 12000,
    cursor = false,
    inView
  } = options || {};

  const INTERACTIVE_ROLES = new Set([
    'button', 'link', 'textbox', 'checkbox', 'radio', 'combobox', 'listbox',
    'menuitem', 'option', 'searchbox', 'slider', 'spinbutton', 'switch', 'tab',
    'treeitem'
  ]);
  const CONTENT_ROLES = new Set([
    'heading', 'cell', 'gridcell', 'columnheader', 'rowheader', 'listitem',
    'article', 'region', 'main', 'navigation'
  ]);
  const STRUCTURAL_ROLES = new Set([
    'generic', 'group', 'list', 'table', 'row', 'rowgroup', 'grid', 'treegrid',
    'menu', 'menubar', 'toolbar', 'tablist', 'tree', 'directory', 'document',
    'application', 'presentation', 'none'
  ]);

  const maxDepth = Number.isFinite(depth) ? Math.max(0, depth) : 6;
  const refLimit = Number.isFinite(maxRefs) ? Math.max(1, maxRefs) : 80;
  const charLimit = Number.isFinite(maxChars) ? Math.max(200, maxChars) : 12000;
  const viewportOnly = typeof inView === 'boolean' ? inView : !selector;

  function normalizeText(text, maxLen = 80) {
    if (!text) return '';
    const normalized = String(text).replace(/\s+/g, ' ').trim();
    if (!normalized) return '';
    return normalized.length <= maxLen ? normalized : `${normalized.slice(0, maxLen)}...`;
  }

  function walkRoots(root, visitor) {
    visitor(root);
    const all = root.querySelectorAll ? root.querySelectorAll('*') : [];
    for (const el of all) {
      if (el.shadowRoot) walkRoots(el.shadowRoot, visitor);
    }
  }

  function querySelectorDeep(root, cssSelector) {
    if (!cssSelector) return null;
    try {
      const direct = root.querySelector(cssSelector);
      if (direct) return direct;
    } catch {
      return null;
    }
    const all = root.querySelectorAll('*');
    for (const el of all) {
      if (el.shadowRoot) {
        const found = querySelectorDeep(el.shadowRoot, cssSelector);
        if (found) return found;
      }
    }
    return null;
  }

  function getRole(el) {
    const explicitRole = (el.getAttribute('role') || '').trim().toLowerCase();
    if (explicitRole) return explicitRole;

    const tag = el.tagName.toUpperCase();
    if (tag === 'INPUT') {
      const type = (el.type || '').toLowerCase();
      if (type === 'checkbox') return 'checkbox';
      if (type === 'radio') return 'radio';
      if (type === 'submit' || type === 'button') return 'button';
      if (type === 'search') return 'searchbox';
      return 'textbox';
    }

    const tagRoles = {
      A: 'link', BUTTON: 'button', TEXTAREA: 'textbox', SELECT: 'combobox',
      IMG: 'img', H1: 'heading', H2: 'heading', H3: 'heading', H4: 'heading',
      H5: 'heading', H6: 'heading', NAV: 'navigation', MAIN: 'main',
      HEADER: 'banner', FOOTER: 'contentinfo', ASIDE: 'complementary',
      ARTICLE: 'article', SECTION: 'region', FORM: 'form', TABLE: 'table',
      TR: 'row', TH: 'columnheader', TD: 'cell', UL: 'list', OL: 'list',
      LI: 'listitem', DIALOG: 'dialog'
    };
    if (el.isContentEditable) return 'textbox';
    return tagRoles[tag] || 'generic';
  }

  function getOwnText(el) {
    let text = '';
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE && node.textContent) {
        text += ` ${node.textContent}`;
      }
    }
    return normalizeText(text, 60);
  }

  function getName(el, role, isInteractiveNode) {
    const ariaLabel = normalizeText(el.getAttribute('aria-label') || '', 80);
    if (ariaLabel) return ariaLabel;

    const labelledBy = (el.getAttribute('aria-labelledby') || '').trim();
    if (labelledBy) {
      const labels = labelledBy
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent || '')
        .map((text) => normalizeText(text, 60))
        .filter(Boolean);
      if (labels.length > 0) return normalizeText(labels.join(' '), 80);
    }

    if (el.id) {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (label?.textContent) {
        const text = normalizeText(label.textContent, 80);
        if (text) return text;
      }
    }

    const candidates = [
      el.placeholder,
      el.alt,
      el.title,
      el.getAttribute('aria-description'),
      el.getAttribute('name')
    ];
    for (const candidate of candidates) {
      const text = normalizeText(candidate || '', 80);
      if (text) return text;
    }

    if ((el.type === 'submit' || el.type === 'button') && el.value) {
      const text = normalizeText(el.value, 80);
      if (text) return text;
    }

    const ownText = getOwnText(el);
    if (ownText) return ownText;

    const text = normalizeText(el.innerText || el.textContent || '', 80);
    if (!text) return '';
    if (isInteractiveNode) return text;

    if (!interactive) {
      const childCount = (el.children?.length || 0) + (el.shadowRoot?.children?.length || 0);
      if (childCount === 0) return text;
      if (CONTENT_ROLES.has(role) && childCount <= 4) return text;
      if (!compact && childCount <= 2 && text.length <= 60) return text;
    }
    return '';
  }

  function isVisible(el, checkViewport = viewportOnly) {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    if (!checkViewport) return true;
    return rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
  }

  function isInteractive(el, role) {
    if (INTERACTIVE_ROLES.has(role)) return true;
    const tag = el.tagName.toUpperCase();
    if (['A', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return true;
    if (el.isContentEditable) return true;
    const tabindex = el.getAttribute('tabindex');
    if (tabindex !== null && Number.parseInt(tabindex, 10) >= 0) return true;
    if (typeof el.onclick === 'function' || el.hasAttribute('onclick')) return true;
    if (cursor && window.getComputedStyle(el).cursor === 'pointer') return true;
    return false;
  }

  function getChildren(el) {
    const children = [...el.children];
    if (el.shadowRoot) children.push(...el.shadowRoot.children);
    return children;
  }

  walkRoots(document, (root) => {
    root.querySelectorAll(`[${REF_ATTR}]`).forEach((el) => el.removeAttribute(REF_ATTR));
  });

  const refs = {};
  const snapshotVersion = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const roleNameCounts = new Map();
  const roleNameRefs = new Map();
  let refIndex = 0;
  let omitted = 0;

  function assignRef(el, role, name) {
    if (refIndex >= refLimit) {
      omitted += 1;
      return null;
    }
    const ref = `e${refIndex}`;
    const key = `${role}:${name || ''}`;
    const nth = roleNameCounts.get(key) || 0;
    roleNameCounts.set(key, nth + 1);
    const existingRefs = roleNameRefs.get(key) || [];
    existingRefs.push(ref);
    roleNameRefs.set(key, existingRefs);
    el.setAttribute(REF_ATTR, ref);
    el.setAttribute('data-da-ref-version', snapshotVersion);
    refs[ref] = {
      index: refIndex,
      role,
      name,
      tag: el.tagName.toLowerCase(),
      type: el.type || null,
      href: el.href || null,
      nth,
      version: snapshotVersion,
      url: window.location.href
    };
    refIndex += 1;
    return { ref, nth };
  }

  function buildNode(el, currentDepth = 0) {
    if (!el || el.nodeType !== 1 || currentDepth > maxDepth || !isVisible(el)) return null;
    const role = getRole(el);
    const interactiveNode = isInteractive(el, role);
    const name = getName(el, role, interactiveNode);
    const children = [];
    const depthFreeWrapper = compact && STRUCTURAL_ROLES.has(role) && !interactiveNode && !name;
    for (const child of getChildren(el)) {
      const childNode = buildNode(child, depthFreeWrapper ? currentDepth : currentDepth + 1);
      if (childNode) {
        if (Array.isArray(childNode)) children.push(...childNode);
        else children.push(childNode);
      }
    }

    const contentNode = CONTENT_ROLES.has(role) && !!name;
    if (interactive && !interactiveNode && !contentNode && children.length === 0) return null;
    if (compact && STRUCTURAL_ROLES.has(role) && !interactiveNode && !name) {
      if (children.length === 0) return null;
      if (children.length === 1) return children[0];
      return children;
    }

    const node = { role };
    if (name) node.name = name;
    if (interactiveNode) {
      const refInfo = assignRef(el, role, name);
      if (refInfo) {
        node.ref = refInfo.ref;
        if (refInfo.nth > 0) node.nth = refInfo.nth;
      }
    }
    if (role === 'heading') {
      const level = el.tagName.match(/^H([1-6])$/)?.[1];
      if (level) node.level = Number.parseInt(level, 10);
    }
    if (role === 'checkbox' || role === 'radio') node.checked = el.checked === true;
    if (el.disabled) node.disabled = true;
    if (el.href) node.href = normalizeText(el.href, 60);
    if (children.length > 0) node.children = children;
    return node;
  }

  function formatTree(node, indent = 0) {
    if (!node) return '';
    if (Array.isArray(node)) return node.map((child) => formatTree(child, indent)).filter(Boolean).join('\n');
    const prefix = '  '.repeat(indent);
    let line = `${prefix}- ${node.role}`;
    if (node.name) line += ` "${node.name}"`;
    if (node.ref) line += ` [ref=@${node.ref}]`;
    if (node.nth !== undefined) line += ` [nth=${node.nth}]`;
    if (node.level) line += ` [level=${node.level}]`;
    if (node.checked !== undefined) line += ` [checked=${node.checked}]`;
    if (node.disabled) line += ' [disabled]';
    if (node.href) line += ` [href=${node.href}]`;
    if (!node.children || node.children.length === 0) return line;
    const childLines = node.children.map((child) => formatTree(child, indent + 1)).filter(Boolean).join('\n');
    return childLines ? `${line}\n${childLines}` : line;
  }

  const root = selector ? querySelectorDeep(document, selector) : document.body;
  if (!root) return { success: false, error: selector ? `Root selector not found: ${selector}` : 'Root element not found' };
  const tree = buildNode(root, 0);
  let snapshot = formatTree(tree).trim();
  if (!snapshot) snapshot = interactive ? '(no interactive elements)' : '(empty snapshot)';

  for (const ids of roleNameRefs.values()) {
    if (ids.length <= 1 && refs[ids[0]]) delete refs[ids[0]].nth;
  }

  const rawChars = snapshot.length;
  let truncatedByChars = false;
  if (snapshot.length > charLimit) {
    const budget = Math.max(0, charLimit - 40);
    snapshot = `${snapshot.slice(0, budget).trimEnd()}\n... [truncated by maxChars=${charLimit}]`;
    truncatedByChars = true;
  }

  const refCount = Object.keys(refs).length;
  return {
    success: true,
    snapshot,
    refs,
    refCount,
    snapshotVersion,
    url: window.location.href,
    title: document.title,
    stats: {
      chars: snapshot.length,
      rawChars,
      tokens: Math.ceil(snapshot.length / 4),
      interactive: refCount,
      truncated: omitted > 0 || truncatedByChars,
      truncatedByChars,
      omitted
    }
  };
}

function resolveElement(params) {
  const ref = params?.ref || '';
  const selector = params?.selector || '';
  const x = Number.isFinite(params?.x) ? params.x : -1;
  const y = Number.isFinite(params?.y) ? params.y : -1;

  function querySelectorDeep(root, cssSelector) {
    if (!cssSelector) return null;
    try {
      const direct = root.querySelector(cssSelector);
      if (direct) return direct;
    } catch {
      return null;
    }
    const all = root.querySelectorAll('*');
    for (const el of all) {
      if (el.shadowRoot) {
        const found = querySelectorDeep(el.shadowRoot, cssSelector);
        if (found) return found;
      }
    }
    return null;
  }

  function findByRef(root, targetRef) {
    if (!targetRef) return null;
    const normalized = targetRef.startsWith('@') ? targetRef.slice(1) : targetRef;
    const direct = root.querySelector(`[${REF_ATTR}="${CSS.escape(normalized)}"]`);
    if (direct) return direct;
    const all = root.querySelectorAll('*');
    for (const el of all) {
      if (el.shadowRoot) {
        const found = findByRef(el.shadowRoot, normalized);
        if (found) return found;
      }
    }
    return null;
  }

  if (ref) return findByRef(document, ref);
  if (selector) return querySelectorDeep(document, selector);
  if (x >= 0 && y >= 0) return document.elementFromPoint(x, y);
  return null;
}

function getTargetBox(params) {
  const element = resolveElement(params);
  if (!element || !(element instanceof Element)) return { success: false, error: 'Element not found', code: 'REF_STALE' };
  element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'auto' });
  const rect = element.getBoundingClientRect();
  const style = window.getComputedStyle(element);
  if (rect.width <= 0 || rect.height <= 0) {
    return { success: false, error: 'Element has no clickable size', code: 'NOT_ACTIONABLE' };
  }
  if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none' || style.opacity === '0') {
    return { success: false, error: 'Element is not visible or cannot receive pointer events', code: 'NOT_ACTIONABLE' };
  }
  const x = Math.round(Math.min(Math.max(rect.left + rect.width / 2, 0), window.innerWidth - 1));
  const y = Math.round(Math.min(Math.max(rect.top + rect.height / 2, 0), window.innerHeight - 1));
  const topElement = document.elementFromPoint(x, y);
  const isCovered = topElement && topElement !== element && !element.contains(topElement) && !topElement.contains(element);
  if (isCovered) {
    return {
      success: false,
      error: 'Element is covered by another element',
      code: 'COVERED',
      coveredBy: topElement.tagName?.toLowerCase?.() || 'unknown'
    };
  }
  return {
    success: true,
    x,
    y,
    box: {
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight
    },
    tag: element.tagName.toLowerCase(),
    text: String(element.innerText || element.value || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    refVersion: element.getAttribute('data-da-ref-version') || null,
    url: window.location.href
  };
}

function activateElement(params) {
  const element = resolveElement(params);
  if (!element || typeof element.click !== 'function') return { success: false, error: 'Element not found or not clickable' };
  element.click();
  return {
    success: true,
    tag: element.tagName.toLowerCase(),
    text: String(element.innerText || element.value || '').replace(/\s+/g, ' ').trim().slice(0, 80)
  };
}

function fillElement(params) {
  const element = resolveElement(params);
  if (!element) return { success: false, error: 'Element not found' };
  const text = String(params?.text ?? '');
  const append = params?.append === true;
  element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'auto' });
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    element.focus();
    element.value = append ? `${element.value || ''}${text}` : text;
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return { success: true, tag: element.tagName.toLowerCase(), value: element.value };
  }
  if (element.isContentEditable) {
    element.focus();
    if (!append) element.textContent = '';
    document.execCommand('insertText', false, text);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    return { success: true, tag: element.tagName.toLowerCase(), text: element.textContent || '' };
  }
  return { success: false, error: 'Element is not editable' };
}

function focusElement(params) {
  const element = resolveElement(params);
  if (!element || typeof element.focus !== 'function') return { success: false, error: 'Element not found or not focusable' };
  element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'auto' });
  element.focus();
  return { success: true, tag: element.tagName.toLowerCase() };
}

function selectOption(params) {
  const element = resolveElement(params);
  if (!(element instanceof HTMLSelectElement)) return { success: false, error: 'Element is not a select' };
  element.value = String(params?.value ?? '');
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
  return { success: true, value: element.value };
}

function setChecked(params, checked) {
  const element = resolveElement(params);
  if (!(element instanceof HTMLInputElement) || !['checkbox', 'radio'].includes(element.type)) {
    return { success: false, error: 'Element is not checkable' };
  }
  element.checked = checked;
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
  return { success: true, checked: element.checked };
}

function scrollPage(params) {
  const direction = String(params?.direction || 'down').toLowerCase();
  const amount = Number.isFinite(params?.amount) ? Math.max(1, params.amount) : 500;
  const dx = direction === 'left' ? -amount : direction === 'right' ? amount : 0;
  const dy = direction === 'up' ? -amount : direction === 'down' ? amount : 0;
  window.scrollBy({ left: dx, top: dy, behavior: 'auto' });
  return { success: true, x: window.scrollX, y: window.scrollY };
}

function scrollIntoView(params) {
  const element = resolveElement(params);
  if (!element) return { success: false, error: 'Element not found' };
  element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'auto' });
  return { success: true };
}

function getElementData(params) {
  const mode = params?.mode || 'text';
  if (mode === 'count') {
    try {
      return { success: true, count: document.querySelectorAll(String(params?.selector || '')).length };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
  const element = resolveElement(params);
  if (!element) return { success: false, error: 'Element not found' };
  if (mode === 'text') return { success: true, text: element.innerText || element.textContent || '' };
  if (mode === 'value') return { success: true, value: element.value ?? '' };
  if (mode === 'html') return { success: true, html: params?.outer ? element.outerHTML : element.innerHTML };
  if (mode === 'attr') return { success: true, value: element.getAttribute(String(params?.attr || '')) };
  if (mode === 'box') {
    const rect = element.getBoundingClientRect();
    return {
      success: true,
      box: { x: rect.x, y: rect.y, width: rect.width, height: rect.height, top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left }
    };
  }
  if (mode === 'visible') {
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    return { success: true, visible: rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden' };
  }
  return { success: false, error: `Unknown data mode: ${mode}` };
}

function waitFor(params) {
  const selector = params?.selector || '';
  const text = params?.text || '';
  const timeout = Number.isFinite(params?.timeout) ? params.timeout : 30000;
  const start = Date.now();
  return new Promise((resolve) => {
    const check = () => {
      if (selector) {
        try {
          const el = document.querySelector(selector);
          if (el) {
            const rect = el.getBoundingClientRect();
            const style = window.getComputedStyle(el);
            if (rect.width > 0 && rect.height > 0 && style.display !== 'none') {
              resolve({ success: true, waited: Date.now() - start });
              return;
            }
          }
        } catch (error) {
          resolve({ success: false, error: error.message });
          return;
        }
      }
      if (text && document.body?.innerText?.includes(text)) {
        resolve({ success: true, waited: Date.now() - start });
        return;
      }
      if (Date.now() - start >= timeout) {
        resolve({ success: false, error: 'Wait timeout' });
        return;
      }
      setTimeout(check, 100);
    };
    check();
  });
}

module.exports = {
  getSnapshot,
  resolveElement,
  getTargetBox,
  activateElement,
  fillElement,
  focusElement,
  selectOption,
  setChecked,
  scrollPage,
  scrollIntoView,
  getElementData,
  waitFor
};
