async function clickElement(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab?.id) {
    return { success: false, error: 'No active tab found' };
  }
  
  // 处理参数，确保可序列化（null -> -1 或 ''）
  const ref = params.ref || '';  // ref 参数（如 "e0", "e1"）
  const index = params.index ?? -1;
  const selector = params.selector || '';
  const x = params.x ?? -1;
  const y = params.y ?? -1;
  const showEffect = params.showEffect !== false;
  const inputMode = params.inputMode === 'touch' ? 'touch' : 'mouse';
  const useTrusted = params.trusted !== false;

  // 优先尝试可信点击（可触发更多站点的真实交互）
  const targetInfo = await resolveClickTarget(tab.id, { ref, index, selector, x, y });
  if (useTrusted && targetInfo.success && chrome.debugger) {
    const trustedResult = inputMode === 'touch'
      ? await performTrustedTouch(tab.id, targetInfo.x, targetInfo.y)
      : await performTrustedClick(tab.id, targetInfo.x, targetInfo.y);
    if (trustedResult.success) {
      return {
        success: true,
        tag: targetInfo.tag,
        text: targetInfo.text,
        method: inputMode === 'touch' ? 'trusted-touch' : 'trusted'
      };
    }
  }
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, idx, sel, coordX, coordY, clickIdAttr, showClickEffect, inputModeArg) => {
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
        function resolveTarget() {
          // 1. byRef: 通过 data-da-ref 属性（推荐）
          if (refId && refId.length > 0) {
            const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
            return findByRef(document, normalizedRef);
          }
          // 2. bySelector: 通过 CSS 选择器
          if (sel && sel.length > 0) {
            return querySelectorDeep(document, sel);
          }
          // 3. byIndex: 通过 get_elements 返回的索引
          if (idx >= 0) {
            return findByIndex(document, idx);
          }
          // 4. byCoordinates: 通过坐标
          if (coordX >= 0 && coordY >= 0) {
            return document.elementFromPoint(coordX, coordY);
          }
          return null;
        }
        
        // 点击效果动画（参考 InfiniSynapse 的 manus-action-click-effect）
        function showRippleEffect(element) {
          if (!showClickEffect) return;
          const rect = element.getBoundingClientRect();
          const ripple = document.createElement('div');
          ripple.style.cssText = `
            position: fixed;
            left: ${rect.left + rect.width/2 - 18}px;
            top: ${rect.top + rect.height/2 - 18}px;
            width: 36px; height: 36px;
            border-radius: 50%;
            background: rgba(59, 130, 246, 0.5);
            pointer-events: none;
            z-index: 2147483647;
            animation: deepagents-ripple 0.6s ease-out forwards;
          `;
          
          if (!document.getElementById('deepagents-click-style')) {
            const style = document.createElement('style');
            style.id = 'deepagents-click-style';
            style.textContent = `
              @keyframes deepagents-ripple {
                0% { transform: scale(0); opacity: 1; }
                100% { transform: scale(2); opacity: 0; }
              }
            `;
            document.head.appendChild(style);
          }
          
          document.body.appendChild(ripple);
          setTimeout(() => ripple.remove(), 600);
        }
        
        const element = resolveTarget();
        if (!element || !(element instanceof HTMLElement)) {
          return { success: false, error: 'Element not found' };
        }
        
        function dispatchPointerEvent(type, init) {
          if (typeof PointerEvent !== 'function') return;
          element.dispatchEvent(new PointerEvent(type, init));
        }

        function dispatchMouseEvent(type, init) {
          element.dispatchEvent(new MouseEvent(type, init));
        }

        function dispatchTouchEvent(type, clientX, clientY) {
          if (typeof TouchEvent !== 'function') return;
          try {
            const touch = typeof Touch === 'function'
              ? new Touch({
                identifier: Date.now(),
                target: element,
                clientX,
                clientY,
                screenX: window.screenX + clientX,
                screenY: window.screenY + clientY,
                pageX: window.scrollX + clientX,
                pageY: window.scrollY + clientY,
                radiusX: 1,
                radiusY: 1,
                force: 1
              })
              : {
                identifier: Date.now(),
                target: element,
                clientX,
                clientY,
                screenX: window.screenX + clientX,
                screenY: window.screenY + clientY,
                pageX: window.scrollX + clientX,
                pageY: window.scrollY + clientY
              };
            const activeTouches = type === 'touchend' || type === 'touchcancel' ? [] : [touch];
            element.dispatchEvent(new TouchEvent(type, {
              bubbles: true,
              cancelable: true,
              view: window,
              touches: activeTouches,
              targetTouches: activeTouches,
              changedTouches: [touch]
            }));
          } catch {
            // Some pages/browsers restrict synthetic Touch construction; pointer/mouse fallbacks still run.
          }
        }

        // 滚动到视图中心（避免 smooth 导致时序不稳定）
        element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'auto' });
        
        // 等待滚动完成后执行点击
        return new Promise(resolve => {
          setTimeout(() => {
            const rect = element.getBoundingClientRect();
            const clientX = Math.round(rect.left + rect.width / 2);
            const clientY = Math.round(rect.top + rect.height / 2);

            const hoverInit = {
              bubbles: true,
              cancelable: true,
              view: window,
              clientX,
              clientY
            };
            const pressInit = {
              ...hoverInit,
              button: 0,
              buttons: 1
            };
            const releaseInit = {
              ...hoverInit,
              button: 0,
              buttons: 0
            };

            // 显示点击效果
            showRippleEffect(element);

            // 先聚焦，确保键盘/表单状态一致
            try {
              element.focus({ preventScroll: true });
            } catch {
              element.focus();
            }

            if (inputModeArg === 'touch') {
              dispatchPointerEvent('pointerover', { ...hoverInit, pointerId: 1, pointerType: 'touch', isPrimary: true });
              dispatchPointerEvent('pointermove', { ...hoverInit, pointerId: 1, pointerType: 'touch', isPrimary: true });
              dispatchPointerEvent('pointerdown', { ...pressInit, pointerId: 1, pointerType: 'touch', isPrimary: true });
              dispatchTouchEvent('touchstart', clientX, clientY);
              dispatchPointerEvent('pointerup', { ...releaseInit, pointerId: 1, pointerType: 'touch', isPrimary: true });
              dispatchTouchEvent('touchend', clientX, clientY);
            } else {
              // 完整鼠标事件链，提升对 SPA 框架兼容性
              dispatchPointerEvent('pointerover', { ...hoverInit, pointerId: 1, pointerType: 'mouse', isPrimary: true });
              dispatchMouseEvent('mouseover', hoverInit);
              dispatchPointerEvent('pointermove', { ...hoverInit, pointerId: 1, pointerType: 'mouse', isPrimary: true });
              dispatchMouseEvent('mousemove', hoverInit);
              dispatchPointerEvent('pointerdown', { ...pressInit, pointerId: 1, pointerType: 'mouse', isPrimary: true });
              dispatchMouseEvent('mousedown', pressInit);
              dispatchPointerEvent('pointerup', { ...releaseInit, pointerId: 1, pointerType: 'mouse', isPrimary: true });
              dispatchMouseEvent('mouseup', releaseInit);
            }

            let nativeClicked = false;
            if (typeof element.click === 'function') {
              try {
                element.click();
                nativeClicked = true;
              } catch {
                nativeClicked = false;
              }
            }
            if (!nativeClicked) {
              dispatchMouseEvent('click', releaseInit);
            }
            
            resolve({
              success: true,
              tag: element.tagName.toLowerCase(),
              text: (element.innerText || element.value || '').slice(0, 50)
            });
          }, 180);
        });
      },
      args: [ref, index, selector, x, y, CLICK_ID_ATTR, showEffect, inputMode]
    });
    
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 填写元素（支持四种定位策略）
 */
