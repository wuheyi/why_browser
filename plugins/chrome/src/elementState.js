async function getElementHtml(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  const outer = params.outer || false;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, outer, clickIdAttr) => {
        function querySelectorDeep(root, selector) {
          if (!selector) return null;
          let found = null;
          try {
            found = root.querySelector(selector);
          } catch {
            return null;
          }
          if (found) return found;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              found = querySelectorDeep(el.shadowRoot, selector);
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

        let element;
        if (refId) {
          const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
          element = findByRef(document, normalizedRef);
        } else if (sel) {
          element = querySelectorDeep(document, sel);
        } else if (idx >= 0) {
          element = findByIndex(document, idx);
        }
        
        if (!element) return { success: false, error: 'Element not found' };
        
        return { success: true, html: outer ? element.outerHTML : element.innerHTML };
      },
      args: [refId, sel, idx, outer, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 获取元素值
 */
async function getElementValue(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, clickIdAttr) => {
        function querySelectorDeep(root, selector) {
          if (!selector) return null;
          let found = null;
          try {
            found = root.querySelector(selector);
          } catch {
            return null;
          }
          if (found) return found;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              found = querySelectorDeep(el.shadowRoot, selector);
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

        let element;
        if (refId) {
          const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
          element = findByRef(document, normalizedRef);
        } else if (sel) {
          element = querySelectorDeep(document, sel);
        } else if (idx >= 0) {
          element = findByIndex(document, idx);
        }
        
        if (!element) return { success: false, error: 'Element not found' };
        
        return { success: true, value: element.value ?? '' };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 获取元素属性
 */
async function getElementAttr(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  const attr = params.attr || '';
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, attrName, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: false, error: 'Element not found' };
        
        return { success: true, value: element.getAttribute(attrName) };
      },
      args: [refId, sel, idx, attr, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 获取元素数量
 */
async function getElementCount(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const { selector } = params;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (sel) => {
        const elements = document.querySelectorAll(sel);
        return { success: true, count: elements.length };
      },
      args: [selector]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 获取元素边界框
 */
async function getElementBox(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: false, error: 'Element not found' };
        
        const rect = element.getBoundingClientRect();
        return { 
          success: true, 
          box: { 
            x: Math.round(rect.x), 
            y: Math.round(rect.y), 
            width: Math.round(rect.width), 
            height: Math.round(rect.height) 
          }
        };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 检查元素是否可见
 */
async function isElementVisible(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: true, visible: false };
        
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        const visible = rect.width > 0 && rect.height > 0 &&
                       style.display !== 'none' && style.visibility !== 'hidden';
        
        return { success: true, visible };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 检查元素是否启用
 */
async function isElementEnabled(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: true, enabled: false };
        
        return { success: true, enabled: !element.disabled };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 检查元素是否勾选
 */
async function isElementChecked(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: true, checked: false };
        
        return { success: true, checked: !!element.checked };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 下载页面中的图片（通过 Chrome downloads API）
 */
/**
 * 等待下载完成并获取实际文件名
 */
