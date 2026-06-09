async function pressKey(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const { key } = params;
  if (!key) return { success: false, error: 'key is required' };
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (key) => {
        // 解析按键组合（如 Control+a, Shift+Enter）
        const parts = key.split('+');
        const mainKey = parts.pop();
        const modifiers = parts.map(m => m.toLowerCase());
        
        const hasCtrl = modifiers.includes('control') || modifiers.includes('ctrl');
        const hasShift = modifiers.includes('shift');
        const hasAlt = modifiers.includes('alt');
        const hasMeta = modifiers.includes('meta') || modifiers.includes('command') || modifiers.includes('cmd');
        
        // 特殊键映射
        const specialKeys = {
          'enter': 'Enter', 'return': 'Enter',
          'tab': 'Tab', 
          'escape': 'Escape', 'esc': 'Escape',
          'space': ' ', 
          'backspace': 'Backspace', 
          'delete': 'Delete',
          'arrowup': 'ArrowUp', 'arrowdown': 'ArrowDown',
          'arrowleft': 'ArrowLeft', 'arrowright': 'ArrowRight',
          'home': 'Home', 'end': 'End', 
          'pageup': 'PageUp', 'pagedown': 'PageDown',
        };
        
        const normalizedKey = specialKeys[mainKey.toLowerCase()] || mainKey;
        const target = document.activeElement || document.body;
        
        // 构建事件初始化参数
        const eventInit = {
          key: normalizedKey,
          code: normalizedKey.length === 1 ? `Key${normalizedKey.toUpperCase()}` : normalizedKey,
          bubbles: true,
          cancelable: true,
          ctrlKey: hasCtrl,
          shiftKey: hasShift,
          altKey: hasAlt,
          metaKey: hasMeta,
        };
        
        // 设置正确的 keyCode/which（兼容旧代码）
        const keyCodes = {
          'Enter': 13, 'Tab': 9, 'Escape': 27, ' ': 32,
          'Backspace': 8, 'Delete': 46,
          'ArrowUp': 38, 'ArrowDown': 40, 'ArrowLeft': 37, 'ArrowRight': 39,
        };
        if (keyCodes[normalizedKey]) {
          eventInit.keyCode = keyCodes[normalizedKey];
          eventInit.which = keyCodes[normalizedKey];
        }
        
        let actionTaken = 'keyEvent';
        
        // ========== Enter 键特殊处理 ==========
        if (normalizedKey === 'Enter' && !hasCtrl && !hasAlt && !hasMeta) {
          const tagName = target.tagName.toLowerCase();
          
          // 如果是输入框，尝试提交表单或触发搜索
          if (tagName === 'input' || tagName === 'textarea') {
            const inputType = target.type?.toLowerCase() || 'text';
            const form = target.form;
            
            // 搜索框 - 触发 search 事件
            if (inputType === 'search') {
              target.dispatchEvent(new Event('search', { bubbles: true }));
              actionTaken = 'searchEvent';
            }
            
            // 先发送键盘事件（很多网站监听 keydown 来触发搜索）
            const keydownEvent = new KeyboardEvent('keydown', eventInit);
            const keypressEvent = new KeyboardEvent('keypress', eventInit);
            target.dispatchEvent(keydownEvent);
            target.dispatchEvent(keypressEvent);
            
            // 有表单 - 尝试提交
            if (form) {
              // 检查是否有提交按钮
              const submitBtn = form.querySelector('button[type="submit"], input[type="submit"]');
              if (submitBtn) {
                submitBtn.click();
                actionTaken = 'submitButtonClick';
              } else {
                // 尝试找表单内任何可点击的按钮
                const anyBtn = form.querySelector('button:not([type="button"]):not([type="reset"])');
                if (anyBtn) {
                  anyBtn.click();
                  actionTaken = 'formButtonClick';
                } else {
                  // 尝试直接提交
                  const submitEvent = new Event('submit', { bubbles: true, cancelable: true });
                  form.dispatchEvent(submitEvent);
                  actionTaken = 'formSubmitEvent';
                }
              }
              
              target.dispatchEvent(new KeyboardEvent('keyup', eventInit));
              return { success: true, key, action: actionTaken };
            }
            
            // 没有表单 - 尝试找附近的搜索/提交按钮（AJAX 搜索场景）
            // 查找策略：从输入框向上遍历，找到包含输入框和按钮的容器
            let container = target.parentElement;
            let searchBtn = null;
            const maxLevels = 5; // 最多向上查找 5 层
            
            for (let i = 0; i < maxLevels && container && !searchBtn; i++) {
              // 按优先级查找按钮
              searchBtn = container.querySelector([
                // 提交类型的按钮
                'button[type="submit"]',
                'input[type="submit"]',
                // 搜索相关的按钮（aria-label 或 title）
                'button[aria-label*="搜索" i]',
                'button[aria-label*="search" i]',
                'button[title*="搜索" i]',
                'button[title*="search" i]',
                // class 包含 search/submit 的按钮
                'button[class*="search" i]',
                'button[class*="submit" i]',
                // SVG 图标按钮（常见于搜索按钮）
                'button svg[class*="search" i]',
                // 通用按钮（最后手段）
                'button:not([type="button"]):not([type="reset"])'
              ].join(','));
              
              // 如果找到的是 SVG，获取其父按钮
              if (searchBtn && searchBtn.tagName.toLowerCase() === 'svg') {
                searchBtn = searchBtn.closest('button');
              }
              
              container = container.parentElement;
            }
            
            if (searchBtn) {
              searchBtn.click();
              actionTaken = 'searchButtonClick';
              target.dispatchEvent(new KeyboardEvent('keyup', eventInit));
              return { success: true, key, action: actionTaken };
            }
            
            // 如果还是没找到，检查是否有 Enter 键的事件监听器会处理
            // 某些网站（如 Google）会在 keydown/keypress 阶段处理搜索
            // 这种情况下键盘事件已经发送了，直接返回成功
            target.dispatchEvent(new KeyboardEvent('keyup', eventInit));
            return { success: true, key, action: 'keyboardEvent' };
          }
          
          // 如果是按钮，直接点击
          if (tagName === 'button' || (tagName === 'input' && ['button', 'submit'].includes(target.type))) {
            target.click();
            actionTaken = 'buttonClick';
            return { success: true, key, action: actionTaken };
          }
          
          // 如果是链接，触发点击
          if (tagName === 'a') {
            target.click();
            actionTaken = 'linkClick';
            return { success: true, key, action: actionTaken };
          }
        }
        
        // ========== Tab 键特殊处理 ==========
        if (normalizedKey === 'Tab' && !hasCtrl && !hasAlt && !hasMeta) {
          // 获取所有可聚焦元素
          const focusableSelectors = [
            'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
            'select:not([disabled])', 'textarea:not([disabled])',
            '[tabindex]:not([tabindex="-1"])', '[contenteditable="true"]'
          ];
          const focusables = Array.from(document.querySelectorAll(focusableSelectors.join(',')))
            .filter(el => el.offsetParent !== null); // 只保留可见元素
          
          const currentIndex = focusables.indexOf(target);
          if (currentIndex !== -1) {
            const nextIndex = hasShift 
              ? (currentIndex - 1 + focusables.length) % focusables.length
              : (currentIndex + 1) % focusables.length;
            focusables[nextIndex]?.focus();
            actionTaken = 'focusNext';
          }
          return { success: true, key, action: actionTaken };
        }
        
        // ========== Escape 键特殊处理 ==========
        if (normalizedKey === 'Escape') {
          // 尝试关闭模态框
          const modals = document.querySelectorAll('[role="dialog"], [aria-modal="true"], .modal, .popup, .overlay');
          for (const modal of modals) {
            if (modal.offsetParent !== null) { // 可见
              // 找关闭按钮
              const closeBtn = modal.querySelector('[aria-label*="close" i], [aria-label*="关闭"], .close, .close-btn, button[class*="close"]');
              if (closeBtn) {
                closeBtn.click();
                actionTaken = 'closeModal';
                return { success: true, key, action: actionTaken };
              }
            }
          }
          // 如果有 blur，移除焦点
          if (target !== document.body) {
            target.blur();
            actionTaken = 'blur';
          }
        }
        
        // ========== Backspace 键特殊处理 ==========
        if (normalizedKey === 'Backspace' && !hasCtrl && !hasMeta) {
          const tagName = target.tagName.toLowerCase();
          if ((tagName === 'input' || tagName === 'textarea') && !target.readOnly) {
            const start = target.selectionStart || 0;
            const end = target.selectionEnd || 0;
            const value = target.value || '';
            
            if (start === end && start > 0) {
              // 没有选中，删除光标前一个字符
              target.value = value.slice(0, start - 1) + value.slice(end);
              target.selectionStart = target.selectionEnd = start - 1;
            } else if (start !== end) {
              // 有选中，删除选中内容
              target.value = value.slice(0, start) + value.slice(end);
              target.selectionStart = target.selectionEnd = start;
            }
            target.dispatchEvent(new Event('input', { bubbles: true }));
            actionTaken = 'deleteChar';
            return { success: true, key, action: actionTaken };
          }
        }
        
        // ========== 全选 (Ctrl/Cmd+A) ==========
        if (normalizedKey.toLowerCase() === 'a' && (hasCtrl || hasMeta)) {
          const tagName = target.tagName.toLowerCase();
          if (tagName === 'input' || tagName === 'textarea') {
            target.select();
            actionTaken = 'selectAll';
            return { success: true, key, action: actionTaken };
          }
        }
        
        // ========== 通用键盘事件 ==========
        // 发送完整的键盘事件序列
        target.dispatchEvent(new KeyboardEvent('keydown', eventInit));
        target.dispatchEvent(new KeyboardEvent('keypress', eventInit));
        target.dispatchEvent(new KeyboardEvent('keyup', eventInit));
        
        return { success: true, key, action: actionTaken };
      },
      args: [key]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 按住键（不释放）
 */
async function keyDown(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const { key } = params;
  if (!key) return { success: false, error: 'key is required' };
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (key) => {
        const parts = key.split('+');
        const mainKey = parts.pop();
        const modifiers = parts.map(p => p.toLowerCase());
        
        const eventInit = {
          bubbles: true,
          cancelable: true,
          ctrlKey: modifiers.includes('control') || modifiers.includes('ctrl'),
          shiftKey: modifiers.includes('shift'),
          altKey: modifiers.includes('alt'),
          metaKey: modifiers.includes('meta') || modifiers.includes('command') || modifiers.includes('cmd'),
        };
        
        const specialKeys = {
          'enter': 'Enter', 'tab': 'Tab', 'escape': 'Escape', 'esc': 'Escape',
          'space': ' ', 'backspace': 'Backspace', 'delete': 'Delete',
          'arrowup': 'ArrowUp', 'arrowdown': 'ArrowDown',
          'arrowleft': 'ArrowLeft', 'arrowright': 'ArrowRight',
          'home': 'Home', 'end': 'End', 'pageup': 'PageUp', 'pagedown': 'PageDown',
        };
        eventInit.key = specialKeys[mainKey.toLowerCase()] || mainKey;
        
        const target = document.activeElement || document.body;
        target.dispatchEvent(new KeyboardEvent('keydown', eventInit));
        
        return { success: true, key };
      },
      args: [key]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 释放键
 */
async function keyUp(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const { key } = params;
  if (!key) return { success: false, error: 'key is required' };
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (key) => {
        const parts = key.split('+');
        const mainKey = parts.pop();
        const modifiers = parts.map(p => p.toLowerCase());
        
        const eventInit = {
          bubbles: true,
          cancelable: true,
          ctrlKey: modifiers.includes('control') || modifiers.includes('ctrl'),
          shiftKey: modifiers.includes('shift'),
          altKey: modifiers.includes('alt'),
          metaKey: modifiers.includes('meta') || modifiers.includes('command') || modifiers.includes('cmd'),
        };
        
        const specialKeys = {
          'enter': 'Enter', 'tab': 'Tab', 'escape': 'Escape', 'esc': 'Escape',
          'space': ' ', 'backspace': 'Backspace', 'delete': 'Delete',
          'arrowup': 'ArrowUp', 'arrowdown': 'ArrowDown',
          'arrowleft': 'ArrowLeft', 'arrowright': 'ArrowRight',
          'home': 'Home', 'end': 'End', 'pageup': 'PageUp', 'pagedown': 'PageDown',
        };
        eventInit.key = specialKeys[mainKey.toLowerCase()] || mainKey;
        
        const target = document.activeElement || document.body;
        target.dispatchEvent(new KeyboardEvent('keyup', eventInit));
        
        return { success: true, key };
      },
      args: [key]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 滚动元素到视图
 */
async function scrollIntoView(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  const block = params.block || 'center';
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, blk, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: false, error: 'Element not found' };
        
        element.scrollIntoView({ block: blk, behavior: 'smooth' });
        return { success: true };
      },
      args: [refId, sel, idx, block, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 拖拽元素
 */
async function dragElement(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const { sourceRef, sourceSelector, targetRef, targetSelector } = params;
  const srcIdx = sourceRef ? parseInt(sourceRef.replace(/\D/g, '')) : -1;
  const tgtIdx = targetRef ? parseInt(targetRef.replace(/\D/g, '')) : -1;
  const srcSel = sourceSelector || '';
  const tgtSel = targetSelector || '';
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (srcIdx, srcSel, tgtIdx, tgtSel, clickIdAttr) => {
        let source, target;
        if (srcSel) source = document.querySelector(srcSel);
        else if (srcIdx >= 0) source = document.querySelector(`[${clickIdAttr}="${srcIdx}"]`);
        if (tgtSel) target = document.querySelector(tgtSel);
        else if (tgtIdx >= 0) target = document.querySelector(`[${clickIdAttr}="${tgtIdx}"]`);
        
        if (!source) return { success: false, error: 'Source element not found' };
        if (!target) return { success: false, error: 'Target element not found' };
        
        const srcRect = source.getBoundingClientRect();
        const tgtRect = target.getBoundingClientRect();
        
        const dataTransfer = new DataTransfer();
        
        source.dispatchEvent(new DragEvent('dragstart', { 
          bubbles: true, clientX: srcRect.left, clientY: srcRect.top, dataTransfer 
        }));
        target.dispatchEvent(new DragEvent('dragenter', { 
          bubbles: true, clientX: tgtRect.left, clientY: tgtRect.top, dataTransfer 
        }));
        target.dispatchEvent(new DragEvent('dragover', { 
          bubbles: true, clientX: tgtRect.left, clientY: tgtRect.top, dataTransfer 
        }));
        target.dispatchEvent(new DragEvent('drop', { 
          bubbles: true, clientX: tgtRect.left, clientY: tgtRect.top, dataTransfer 
        }));
        source.dispatchEvent(new DragEvent('dragend', { 
          bubbles: true, clientX: tgtRect.left, clientY: tgtRect.top, dataTransfer 
        }));
        
        return { success: true };
      },
      args: [srcIdx, srcSel, tgtIdx, tgtSel, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 截图
 */
