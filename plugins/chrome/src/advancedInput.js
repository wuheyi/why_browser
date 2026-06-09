async function dblclickElement(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const idx = params.index ?? -1;
  const sel = params.selector || '';
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, idx, sel, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: false, error: 'Element not found' };
        
        element.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return new Promise(resolve => {
          setTimeout(() => {
            element.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window }));
            resolve({ success: true, tag: element.tagName.toLowerCase() });
          }, 300);
        });
      },
      args: [refId, idx, sel, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 输入文本（不清空，追加）
 */
async function typeElement(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  const text = params.text || '';
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, value, clickIdAttr) => {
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
        
        element.focus();
        // 追加输入
        if (element.contentEditable === 'true') {
          element.innerText += value;
        } else {
          element.value += value;
        }
        element.dispatchEvent(new Event('input', { bubbles: true }));
        return { success: true };
      },
      args: [refId, sel, idx, text, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 高级文本输入 - 支持富文本编辑器
 * 使用模拟真实键盘输入和 execCommand/InputEvent 来处理各种编辑器
 */
async function inputTextAdvanced(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  const text = params.text || '';
  const clear = params.clear === true;
  const delay = params.delay || 10; // 每个字符之间的延迟（毫秒）
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: async (refId, sel, idx, value, shouldClear, charDelay, clickIdAttr) => {
        // 查找元素
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: false, error: 'Element not found' };
        
        // 查找实际的可编辑元素（可能是子元素）
        function findEditableElement(el) {
          // 如果元素本身是可编辑的
          if (el.contentEditable === 'true' || el.isContentEditable) {
            return el;
          }
          if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
            return el;
          }
          // 查找子元素中的可编辑区域
          const editableChild = el.querySelector('[contenteditable="true"]');
          if (editableChild) return editableChild;
          // 查找 input 或 textarea
          const inputChild = el.querySelector('input, textarea');
          if (inputChild) return inputChild;
          // 查找带有特定 role 的元素
          const textboxChild = el.querySelector('[role="textbox"]');
          if (textboxChild) return textboxChild;
          // 返回原元素
          return el;
        }
        
        const editableEl = findEditableElement(element);
        
        // 滚动到视图
        editableEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
        
        // 等待滚动完成
        await new Promise(resolve => setTimeout(resolve, 200));
        
        // 点击元素获取焦点
        editableEl.click();
        editableEl.focus();
        
        // 等待焦点获取
        await new Promise(resolve => setTimeout(resolve, 100));
        
        // 判断是否是 contentEditable 元素
        const isContentEditable = editableEl.contentEditable === 'true' || editableEl.isContentEditable;
        const isInputOrTextarea = editableEl.tagName === 'INPUT' || editableEl.tagName === 'TEXTAREA';
        
        // 清空内容（如果需要）
        if (shouldClear) {
          if (isContentEditable) {
            // 全选并删除
            document.execCommand('selectAll', false, null);
            document.execCommand('delete', false, null);
          } else if (isInputOrTextarea) {
            editableEl.value = '';
            editableEl.dispatchEvent(new Event('input', { bubbles: true }));
          }
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        
        // 模拟键盘输入
        async function simulateKeyboardInput(text) {
          for (const char of text) {
            // 创建并触发 keydown 事件
            const keydownEvent = new KeyboardEvent('keydown', {
              key: char,
              code: `Key${char.toUpperCase()}`,
              charCode: char.charCodeAt(0),
              keyCode: char.charCodeAt(0),
              which: char.charCodeAt(0),
              bubbles: true,
              cancelable: true
            });
            editableEl.dispatchEvent(keydownEvent);
            
            // 创建并触发 keypress 事件
            const keypressEvent = new KeyboardEvent('keypress', {
              key: char,
              code: `Key${char.toUpperCase()}`,
              charCode: char.charCodeAt(0),
              keyCode: char.charCodeAt(0),
              which: char.charCodeAt(0),
              bubbles: true,
              cancelable: true
            });
            editableEl.dispatchEvent(keypressEvent);
            
            // 使用 execCommand 或直接插入字符
            if (isContentEditable) {
              // 尝试使用 execCommand 插入文本
              const inserted = document.execCommand('insertText', false, char);
              if (!inserted) {
                // 如果 execCommand 失败，使用 InputEvent
                const inputEvent = new InputEvent('beforeinput', {
                  inputType: 'insertText',
                  data: char,
                  bubbles: true,
                  cancelable: true
                });
                editableEl.dispatchEvent(inputEvent);
                
                // 手动插入文本到选区
                const selection = window.getSelection();
                if (selection.rangeCount > 0) {
                  const range = selection.getRangeAt(0);
                  range.deleteContents();
                  const textNode = document.createTextNode(char);
                  range.insertNode(textNode);
                  range.setStartAfter(textNode);
                  range.setEndAfter(textNode);
                  selection.removeAllRanges();
                  selection.addRange(range);
                }
              }
            } else if (isInputOrTextarea) {
              // 对于 input/textarea，直接追加值
              const start = editableEl.selectionStart;
              const end = editableEl.selectionEnd;
              const currentValue = editableEl.value;
              editableEl.value = currentValue.substring(0, start) + char + currentValue.substring(end);
              editableEl.selectionStart = editableEl.selectionEnd = start + 1;
            }
            
            // 触发 input 事件
            const inputEvent = new InputEvent('input', {
              inputType: 'insertText',
              data: char,
              bubbles: true,
              cancelable: true
            });
            editableEl.dispatchEvent(inputEvent);
            
            // 创建并触发 keyup 事件
            const keyupEvent = new KeyboardEvent('keyup', {
              key: char,
              code: `Key${char.toUpperCase()}`,
              charCode: char.charCodeAt(0),
              keyCode: char.charCodeAt(0),
              which: char.charCodeAt(0),
              bubbles: true,
              cancelable: true
            });
            editableEl.dispatchEvent(keyupEvent);
            
            // 字符间延迟
            if (charDelay > 0) {
              await new Promise(resolve => setTimeout(resolve, charDelay));
            }
          }
        }
        
        await simulateKeyboardInput(value);
        
        // 触发最终的 change 事件
        editableEl.dispatchEvent(new Event('change', { bubbles: true }));
        
        return { 
          success: true, 
          tag: editableEl.tagName.toLowerCase(),
          isContentEditable,
          textLength: value.length
        };
      },
      args: [refId, sel, idx, text, clear, delay, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * Shadow DOM 输入 - 专门处理 Shadow DOM 中的输入元素（如 Gemini、Notion 等）
 * 通过递归遍历 Shadow DOM 来查找可编辑元素
 */
async function shadowDOMInput(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const text = params.text || '';
  const clear = params.clear === true;
  const selector = params.selector || '';
  const submit = params.submit === true;
  const submitMode = params.submitMode || 'auto';
  const retry = Number.isFinite(params.retry) ? Math.max(0, params.retry) : 2;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: async (inputText, shouldClear, customSelector, shouldSubmit, requestedMode, maxRetry) => {
        const mode = ['auto', 'enter', 'ctrl-enter'].includes(requestedMode) ? requestedMode : 'auto';
        const retries = Number.isFinite(maxRetry) ? Math.max(0, maxRetry) : 2;

        function sleep(ms) {
          return new Promise(resolve => setTimeout(resolve, ms));
        }

        function isVisible(el) {
          if (!el) return false;
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return false;
          const style = window.getComputedStyle(el);
          return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
        }

        function querySelectorDeep(root, selector) {
          if (!selector) return null;
          let result = null;
          try {
            result = root.querySelector(selector);
          } catch {
            return null;
          }
          if (result) return result;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              result = querySelectorDeep(el.shadowRoot, selector);
              if (result) return result;
            }
          }
          return null;
        }

        function querySelectorAllDeep(root, selector, results = []) {
          let found = [];
          try {
            found = [...root.querySelectorAll(selector)];
          } catch {
            return results;
          }
          results.push(...found);

          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              querySelectorAllDeep(el.shadowRoot, selector, results);
            }
          }
          return results;
        }

        function getDeepActiveElement() {
          let active = document.activeElement;
          while (active && active.shadowRoot && active.shadowRoot.activeElement) {
            active = active.shadowRoot.activeElement;
          }
          return active;
        }

        function isEditable(el) {
          if (!el) return false;
          if (el.isContentEditable || el.contentEditable === 'plaintext-only') return true;
          if (el.tagName === 'TEXTAREA') return true;
          if (el.tagName === 'INPUT') return !['checkbox', 'radio', 'file', 'button', 'submit'].includes((el.type || '').toLowerCase());
          if ((el.getAttribute('role') || '').toLowerCase() === 'textbox') return true;
          return false;
        }

        function scoreEditable(el, deepActive) {
          let score = 0;
          if (!isVisible(el)) score -= 100;
          if (el === deepActive) score += 120;
          if (el.isContentEditable) score += 40;
          if (el.tagName === 'TEXTAREA') score += 30;
          if (el.tagName === 'INPUT') score += 20;
          if ((el.getAttribute('role') || '').toLowerCase() === 'textbox') score += 20;
          if (el.getRootNode() instanceof ShadowRoot) score += 10;

          const hint = `${el.getAttribute('aria-label') || ''} ${el.getAttribute('placeholder') || ''}`.toLowerCase();
          if (hint.includes('message') || hint.includes('send') || hint.includes('输入') || hint.includes('消息')) {
            score += 30;
          }

          if (el.readOnly || el.disabled) score -= 60;
          return score;
        }

        function resolveEditableCandidate() {
          if (customSelector) {
            const custom = querySelectorDeep(document, customSelector);
            if (custom) return { element: custom, foundBy: 'custom-selector', candidateCount: 1 };
          }

          const deepActive = getDeepActiveElement();
          if (isEditable(deepActive)) {
            return { element: deepActive, foundBy: 'deep-active', candidateCount: 1 };
          }

          const selectors = [
            '[contenteditable="true"]',
            '[contenteditable="plaintext-only"]',
            'textarea',
            'input[type="text"]',
            'input:not([type])',
            '[role="textbox"]',
            '.ql-editor',
            '.ProseMirror',
            '[data-placeholder]',
            'rich-textarea',
            'div[aria-label*="message" i]',
            'div[aria-label*="输入" i]',
            'textarea[placeholder*="message" i]',
            'textarea[placeholder*="输入" i]'
          ];

          const seen = new Set();
          const candidates = [];
          for (const selector of selectors) {
            for (const el of querySelectorAllDeep(document, selector)) {
              if (seen.has(el)) continue;
              seen.add(el);
              if (!isEditable(el)) continue;
              candidates.push(el);
            }
          }

          candidates.sort((a, b) => scoreEditable(b, deepActive) - scoreEditable(a, deepActive));
          return {
            element: candidates[0] || null,
            foundBy: candidates[0] ? 'candidate-ranked' : 'none',
            candidateCount: candidates.length
          };
        }

        function insertText(element, value, clearFirst) {
          const isContentEditable = element.isContentEditable || element.contentEditable === 'plaintext-only';
          const isInputOrTextarea = element.tagName === 'TEXTAREA' || element.tagName === 'INPUT';

          if (clearFirst) {
            if (isInputOrTextarea) {
              element.value = '';
              element.dispatchEvent(new Event('input', { bubbles: true }));
            } else if (isContentEditable) {
              const sel = window.getSelection();
              const range = document.createRange();
              range.selectNodeContents(element);
              sel.removeAllRanges();
              sel.addRange(range);
              if (document.execCommand) {
                document.execCommand('delete', false, null);
              } else {
                element.textContent = '';
              }
            }
          }

          if (isInputOrTextarea) {
            if (typeof element.setRangeText === 'function' && !clearFirst) {
              const start = element.selectionStart ?? element.value.length;
              const end = element.selectionEnd ?? element.value.length;
              element.setRangeText(value, start, end, 'end');
            } else {
              element.value = clearFirst ? value : `${element.value || ''}${value}`;
            }
            element.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: value, bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
            return { isContentEditable: false };
          }

          if (isContentEditable) {
            let inserted = false;
            if (document.execCommand) {
              inserted = document.execCommand('insertText', false, value);
            }
            if (!inserted) {
              element.dispatchEvent(new InputEvent('beforeinput', {
                inputType: 'insertText',
                data: value,
                bubbles: true,
                cancelable: true
              }));
              const selection = window.getSelection();
              if (selection && selection.rangeCount > 0) {
                const range = selection.getRangeAt(0);
                range.deleteContents();
                const textNode = document.createTextNode(value);
                range.insertNode(textNode);
                range.setStartAfter(textNode);
                range.collapse(true);
                selection.removeAllRanges();
                selection.addRange(range);
              } else {
                element.textContent = `${element.textContent || ''}${value}`;
              }
            }
            element.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: value, bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
            return { isContentEditable: true };
          }

          return null;
        }

        function triggerEnter(element, withCtrl = false) {
          const eventInit = {
            key: 'Enter',
            code: 'Enter',
            keyCode: 13,
            which: 13,
            bubbles: true,
            cancelable: true,
            ctrlKey: withCtrl,
            metaKey: false,
            shiftKey: false,
            altKey: false
          };
          element.dispatchEvent(new KeyboardEvent('keydown', eventInit));
          element.dispatchEvent(new KeyboardEvent('keypress', eventInit));
          element.dispatchEvent(new KeyboardEvent('keyup', eventInit));
        }

        function findSubmitButtonNear(element) {
          const candidates = [];
          const selectors = [
            'button[type="submit"]',
            'button[aria-label*="send" i]',
            'button[aria-label*="发送" i]',
            '[role="button"][aria-label*="send" i]',
            '[role="button"][aria-label*="发送" i]',
            '[data-testid*="send" i]',
            '[data-testid*="submit" i]'
          ];

          for (const selector of selectors) {
            const found = querySelectorAllDeep(document, selector);
            for (const el of found) {
              if (!isVisible(el) || el.disabled) continue;
              candidates.push(el);
            }
          }

          if (candidates.length === 0) return null;
          const baseRect = element.getBoundingClientRect();
          candidates.sort((a, b) => {
            const ar = a.getBoundingClientRect();
            const br = b.getBoundingClientRect();
            const ad = Math.abs(ar.top - baseRect.top) + Math.abs(ar.left - baseRect.left);
            const bd = Math.abs(br.top - baseRect.top) + Math.abs(br.left - baseRect.left);
            return ad - bd;
          });
          return candidates[0];
        }

        let lastError = 'No editable element found in page or Shadow DOM';
        let lastMeta = { foundBy: 'none', candidateCount: 0 };

        for (let attempt = 0; attempt <= retries; attempt++) {
          const candidate = resolveEditableCandidate();
          const editableElement = candidate.element;
          lastMeta = candidate;

          if (!editableElement) {
            lastError = 'No editable element found in page or Shadow DOM';
            await sleep(120);
            continue;
          }

          if (!isVisible(editableElement)) {
            editableElement.scrollIntoView({ block: 'center', behavior: 'smooth' });
            await sleep(180);
          }

          editableElement.focus();
          if (typeof editableElement.click === 'function') {
            editableElement.click();
          }
          await sleep(80);

          const writeResult = insertText(editableElement, inputText, shouldClear);
          if (!writeResult) {
            lastError = 'Target element is not editable';
            await sleep(100);
            continue;
          }

          let submitted = false;
          let submitStrategy = 'none';
          if (shouldSubmit) {
            await sleep(80);
            if (mode === 'ctrl-enter') {
              triggerEnter(editableElement, true);
              submitted = true;
              submitStrategy = 'ctrl-enter';
            } else if (mode === 'enter') {
              triggerEnter(editableElement, false);
              submitted = true;
              submitStrategy = 'enter';
            } else {
              const sendButton = findSubmitButtonNear(editableElement);
              if (sendButton && typeof sendButton.click === 'function') {
                sendButton.click();
                submitted = true;
                submitStrategy = 'button';
              } else {
                triggerEnter(editableElement, false);
                submitted = true;
                submitStrategy = 'enter-fallback';
              }
            }
          }

          return {
            success: true,
            tag: editableElement.tagName.toLowerCase(),
            isContentEditable: writeResult.isContentEditable,
            isShadowDOM: editableElement.getRootNode() instanceof ShadowRoot,
            textLength: inputText.length,
            submitted,
            submitStrategy,
            foundBy: candidate.foundBy,
            candidateCount: candidate.candidateCount || 0,
            attempts: attempt + 1
          };
        }

        return {
          success: false,
          error: lastError,
          foundBy: lastMeta.foundBy,
          candidateCount: lastMeta.candidateCount || 0,
          attempts: retries + 1,
          hint: 'Try clicking on the input area first, or provide --selector for a stable target'
        };
      },
      args: [text, clear, selector, submit, submitMode, retry]
    });
    
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 聚焦元素
 */
