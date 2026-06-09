async function focusElement(params) {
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
        
        element.scrollIntoView({ block: 'center', behavior: 'smooth' });
        element.focus();
        return { success: true, tag: element.tagName.toLowerCase() };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 悬停元素
 */
async function hoverElement(params) {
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
        
        element.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return new Promise(resolve => {
          setTimeout(() => {
            const rect = element.getBoundingClientRect();
            const x = rect.left + rect.width / 2;
            const y = rect.top + rect.height / 2;
            
            element.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true, clientX: x, clientY: y }));
            element.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: x, clientY: y }));
            element.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: x, clientY: y }));
            
            resolve({ success: true, tag: element.tagName.toLowerCase() });
          }, 300);
        });
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 选择下拉选项
 */
async function selectOption(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  const { value, label } = params;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, val, lbl, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element || element.tagName !== 'SELECT') {
          return { success: false, error: 'Select element not found' };
        }
        
        // 通过 value 或 label 查找选项
        let option;
        if (val !== undefined) {
          option = Array.from(element.options).find(o => o.value === val);
        } else if (lbl !== undefined) {
          option = Array.from(element.options).find(o => o.text === lbl || o.text.includes(lbl));
        }
        
        if (!option) return { success: false, error: 'Option not found' };
        
        element.value = option.value;
        element.dispatchEvent(new Event('change', { bubbles: true }));
        return { success: true, value: option.value, text: option.text };
      },
      args: [refId, sel, idx, value, label, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 勾选复选框
 */
async function checkElement(params) {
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
        
        if (!element.checked) {
          element.checked = true;
          element.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return { success: true, checked: true };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 取消勾选复选框
 */
async function uncheckElement(params) {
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
        
        if (element.checked) {
          element.checked = false;
          element.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return { success: true, checked: false };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 按键 - 增强版，对 Enter/Tab/Escape 等键有实际效果
 */
