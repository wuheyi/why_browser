async function getInteractiveElements(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab?.id) {
    return { success: false, error: 'No active tab found' };
  }
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (selector, clickIdAttr) => {
        // 清除旧的索引
        document.querySelectorAll(`[${clickIdAttr}]`).forEach(el => {
          el.removeAttribute(clickIdAttr);
        });
        
        const defaultSelector = 'button, a, input, textarea, select, [onclick], [role="button"], [role="link"], [tabindex]:not([tabindex="-1"])';
        const elements = document.querySelectorAll(selector || defaultSelector);
        
        let index = 0;
        const result = [];
        
        for (const el of elements) {
          const rect = el.getBoundingClientRect();
          const visible = rect.width > 0 && rect.height > 0 && 
                         rect.top < window.innerHeight && rect.bottom > 0 &&
                         rect.left < window.innerWidth && rect.right > 0;
          
          if (!visible) continue;
          
          // 检查是否被遮挡
          const centerX = rect.left + rect.width / 2;
          const centerY = rect.top + rect.height / 2;
          const topElement = document.elementFromPoint(centerX, centerY);
          const isAccessible = topElement === el || el.contains(topElement) || topElement?.contains(el);
          
          if (!isAccessible) continue;
          
          // 给可见元素添加索引属性（InfiniSynapse 风格）
          el.setAttribute(clickIdAttr, index);
          
          result.push({
            index: index++,
            tag: el.tagName.toLowerCase(),
            type: el.type || null,
            id: el.id || null,
            className: typeof el.className === 'string' ? el.className.slice(0, 100) : '',
            text: (el.innerText || el.value || el.placeholder || el.getAttribute('aria-label') || '').slice(0, 100).trim(),
            name: el.name || null,
            href: el.href || null,
            rect: { 
              x: Math.round(rect.x), 
              y: Math.round(rect.y), 
              width: Math.round(rect.width), 
              height: Math.round(rect.height) 
            }
          });
        }
        
        return result;
      },
      args: [params.selector || null, CLICK_ID_ATTR]
    });
    
    return { success: true, elements: results[0]?.result || [] };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 解析点击目标并返回中心坐标（用于可信点击）
 */
async function resolveClickTarget(tabId, params) {
  const ref = params.ref || '';
  const index = params.index ?? -1;
  const selector = params.selector || '';
  const x = params.x ?? -1;
  const y = params.y ?? -1;

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: (refId, idx, sel, coordX, coordY, clickIdAttr) => {
        function querySelectorDeep(root, query) {
          if (!query) return null;
          let found = null;
          try {
            found = root.querySelector(query);
          } catch {
            return null;
          }
          if (found) return found;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              found = querySelectorDeep(el.shadowRoot, query);
              if (found) return found;
            }
          }
          return null;
        }

        function findByRef(root, targetRef) {
          if (!targetRef) return null;
          const direct = root.querySelector(`[data-da-ref="${targetRef}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByRef(el.shadowRoot, targetRef);
              if (found) return found;
            }
          }
          return null;
        }

        function findByIndex(root, targetIndex) {
          if (targetIndex < 0) return null;
          const direct = root.querySelector(`[${clickIdAttr}="${targetIndex}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByIndex(el.shadowRoot, targetIndex);
              if (found) return found;
            }
          }
          return null;
        }

        function resolveTarget() {
          if (refId && refId.length > 0) {
            const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
            return findByRef(document, normalizedRef);
          }
          if (sel && sel.length > 0) {
            return querySelectorDeep(document, sel);
          }
          if (idx >= 0) {
            return findByIndex(document, idx);
          }
          if (coordX >= 0 && coordY >= 0) {
            return document.elementFromPoint(coordX, coordY);
          }
          return null;
        }

        const element = resolveTarget();
        if (!element || !(element instanceof HTMLElement)) {
          return { success: false, error: 'Element not found' };
        }

        element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'auto' });
        try {
          element.focus({ preventScroll: true });
        } catch {
          element.focus();
        }

        const rect = element.getBoundingClientRect();
        if (!rect || (rect.width === 0 && rect.height === 0)) {
          return { success: false, error: 'Element has no visible bounding box' };
        }

        return {
          success: true,
          x: Math.round(rect.left + rect.width / 2),
          y: Math.round(rect.top + rect.height / 2),
          tag: element.tagName.toLowerCase(),
          text: (element.innerText || element.value || '').slice(0, 50)
        };
      },
      args: [ref, index, selector, x, y, CLICK_ID_ATTR]
    });

    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 使用 Chrome DevTools 协议发送可信鼠标点击
 */
async function performTrustedClick(tabId, x, y) {
  const target = { tabId };
  const protocolVersion = '1.3';

  try {
    await chrome.debugger.attach(target, protocolVersion);
  } catch (error) {
    return { success: false, error: `Attach debugger failed: ${error.message}` };
  }

  try {
    await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y,
      button: 'none',
      buttons: 0
    });
    await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button: 'left',
      buttons: 1,
      clickCount: 1
    });
    await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button: 'left',
      buttons: 0,
      clickCount: 1
    });

    return { success: true };
  } catch (error) {
    return { success: false, error: `Trusted click failed: ${error.message}` };
  } finally {
    try {
      await chrome.debugger.detach(target);
    } catch {
      // 忽略 detach 异常，避免覆盖业务结果
    }
  }
}

/**
 * 使用 Chrome DevTools 协议发送可信触摸点击。
 * 移动站点的 React Native Web / gesture handler 有时只响应 touch 输入。
 */
async function performTrustedTouch(tabId, x, y) {
  const target = { tabId };
  const protocolVersion = '1.3';

  try {
    await chrome.debugger.attach(target, protocolVersion);
  } catch (error) {
    return { success: false, error: `Attach debugger failed: ${error.message}` };
  }

  const touchPoint = {
    x,
    y,
    radiusX: 1,
    radiusY: 1,
    force: 1,
    id: 1
  };

  try {
    await chrome.debugger.sendCommand(target, 'Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [touchPoint]
    });
    await chrome.debugger.sendCommand(target, 'Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: []
    });

    return { success: true };
  } catch (error) {
    return { success: false, error: `Trusted touch failed: ${error.message}` };
  } finally {
    try {
      await chrome.debugger.detach(target);
    } catch {
      // 忽略 detach 异常，避免覆盖业务结果
    }
  }
}

/**
 * 使用 Chrome DevTools 协议按指定 tab 截图（避免依赖当前可见页切换）
 */
