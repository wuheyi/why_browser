async function fillElement(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab?.id) {
    return { success: false, error: 'No active tab found' };
  }
  
  // 处理参数，确保可序列化
  const ref = params.ref || '';  // ref 参数（如 "e0", "e1"）
  const index = params.index ?? -1;
  const selector = params.selector || '';
  const text = params.text || '';
  const clear = params.clear !== false;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, idx, sel, value, shouldClear, clickIdAttr) => {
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

        // 四种定位策略（按优先级）
        let element;
        if (refId && refId.length > 0) {
          const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
          element = findByRef(document, normalizedRef);  // byRef
        } else if (sel && sel.length > 0) {
          element = querySelectorDeep(document, sel);  // bySelector
        } else if (idx >= 0) {
          element = findByIndex(document, idx);  // byIndex
        }
        
        if (!element) {
          return { success: false, error: 'Element not found' };
        }
        
        // 滚动到视图
        element.scrollIntoView({ block: 'center', behavior: 'smooth' });
        
        return new Promise(resolve => {
          setTimeout(() => {
            // 聚焦元素
            element.focus();
            
            // 清空并填写
            if (shouldClear) {
              if (element.contentEditable === 'true') {
                element.innerText = '';
              } else {
                element.value = '';
              }
            }
            
            // 支持 contenteditable 元素
            if (element.contentEditable === 'true') {
              element.innerText = value;
            } else {
              element.value = value;
            }
            
            // 触发输入事件
            element.dispatchEvent(new Event('input', { bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
            
            resolve({ success: true, tag: element.tagName.toLowerCase() });
          }, 300);
        });
      },
      args: [ref, index, selector, text, clear, CLICK_ID_ATTR]
    });
    
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 获取元素文本
 */
async function getElementText(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab?.id) {
    return { success: false, error: 'No active tab found' };
  }
  
  // 处理参数，确保可序列化
  const ref = params.ref || '';  // ref 参数（如 "e0", "e1"）
  const selector = params.selector || '';
  const index = params.index ?? -1;
  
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

        // 四种定位策略（按优先级）
        let element;
        if (refId && refId.length > 0) {
          const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
          element = findByRef(document, normalizedRef);  // byRef
        } else if (sel && sel.length > 0) {
          element = querySelectorDeep(document, sel);  // bySelector
        } else if (idx >= 0) {
          element = findByIndex(document, idx);  // byIndex
        }
        
        if (!element) {
          return { success: false, error: 'Element not found' };
        }
        
        return { 
          success: true, 
          text: element.innerText || element.value || element.textContent || '' 
        };
      },
      args: [ref, selector, index, CLICK_ID_ATTR]
    });
    
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 执行 JavaScript
 */
