/**
 * 等待
 */
async function waitFor(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const { selector, ms, text, timeout = 30000 } = params;
  
  // 等待毫秒数
  if (ms !== undefined) {
    await new Promise(resolve => setTimeout(resolve, ms));
    return { success: true, waited: ms };
  }
  
  // 等待选择器或文本
  const startTime = Date.now();
  const checkInterval = 100;
  
  try {
    while (Date.now() - startTime < timeout) {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (sel, txt) => {
          if (sel) {
            const el = document.querySelector(sel);
            if (el) {
              const rect = el.getBoundingClientRect();
              const style = window.getComputedStyle(el);
              if (rect.width > 0 && rect.height > 0 && style.display !== 'none') {
                return { found: true };
              }
            }
          }
          if (txt) {
            if (document.body.innerText.includes(txt)) {
              return { found: true };
            }
          }
          return { found: false };
        },
        args: [selector, text]
      });
      
      if (results[0]?.result?.found) {
        return { success: true, waited: Date.now() - startTime };
      }
      
      await new Promise(resolve => setTimeout(resolve, checkInterval));
    }
    
    return { success: false, error: 'Wait timeout' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 导航到 URL
 */
async function navigateTo(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const { url } = params;
  
  try {
    await chrome.tabs.update(tab.id, { url });
    return { success: true, url };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 后退
 */
async function goBack() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  try {
    await chrome.tabs.goBack(tab.id);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 前进
 */
async function goForward() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  try {
    await chrome.tabs.goForward(tab.id);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 刷新页面
 */
async function reloadPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  try {
    await chrome.tabs.reload(tab.id);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 新建标签页
 */
async function newTab(params) {
  const { url } = params;
  
  try {
    const tab = await chrome.tabs.create({ url: url || 'about:blank' });
    return { success: true, tabId: tab.id, index: tab.index };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 关闭标签页
 */
async function closeTab(params) {
  const { tabId, index } = params;
  
  try {
    if (tabId) {
      await chrome.tabs.remove(tabId);
    } else if (typeof index === 'number') {
      const tabs = await chrome.tabs.query({});
      if (tabs[index]) {
        await chrome.tabs.remove(tabs[index].id);
      } else {
        return { success: false, error: `Tab index ${index} not found` };
      }
    } else {
      // 关闭当前标签页
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab) await chrome.tabs.remove(tab.id);
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 高亮元素
 */
async function highlightElement(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  const duration = params.duration || 2000;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, dur, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: false, error: 'Element not found' };
        
        const originalOutline = element.style.outline;
        const originalOutlineOffset = element.style.outlineOffset;
        
        element.style.outline = '3px solid #3b82f6';
        element.style.outlineOffset = '2px';
        element.scrollIntoView({ block: 'center', behavior: 'smooth' });
        
        setTimeout(() => {
          element.style.outline = originalOutline;
          element.style.outlineOffset = originalOutlineOffset;
        }, dur);
        
        return { success: true };
      },
      args: [refId, sel, idx, duration, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// ==================== Service Worker 生命周期管理 ====================

// 保持连接的 alarm 名称
