async function takeScreenshot(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };

  const fullPage = params?.fullPage === true || params?.scroll === true;
  const scaleValue = Number(params?.scale);
  const requestedScale = Number.isFinite(scaleValue) && scaleValue > 0 ? scaleValue : undefined;
  
  let debuggerError = '';
  const debuggerResult = await captureTabScreenshotWithDebugger(tab.id, {
    fullPage,
    scale: requestedScale
  });
  if (debuggerResult.success) {
    return debuggerResult;
  }
  debuggerError = debuggerResult.error || '';

  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId || null, { format: 'png' });
    return {
      success: true,
      dataUrl,
      format: 'png',
      method: 'captureVisibleTab',
      fullPage: false,
      scale: 1,
      warning: fullPage
        ? (debuggerError
          ? `Full-page screenshot fallback to viewport: ${debuggerError}`
          : 'Full-page screenshot fallback to viewport.')
        : (requestedScale && requestedScale > 1
          ? `Requested scale ${requestedScale} ignored in captureVisibleTab fallback. ${debuggerError || ''}`.trim()
          : (debuggerError || undefined))
    };
  } catch (error) {
    const fallbackError = error instanceof Error ? error.message : String(error);
    const mergedError = debuggerError
      ? `Debugger screenshot failed (${debuggerError}); captureVisibleTab failed (${fallbackError})`
      : fallbackError;
    return { success: false, error: mergedError };
  }
}

/**
 * 上传文件到 input[type=file] 元素
 * 注意：由于安全限制，无法直接设置文件路径。
 * 此函数触发文件选择对话框，需要用户手动选择文件。
 */
async function uploadFiles(params) {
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
        if (element.tagName !== 'INPUT' || element.type !== 'file') {
          return { success: false, error: 'Element is not a file input' };
        }
        
        // 触发点击打开文件选择对话框
        element.click();
        return { success: true, message: 'File dialog opened. Please select file(s) manually.' };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 保存页面为 PDF
 * 注意：需要 "printing" 权限
 */
async function savePdf(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  try {
    // 使用 Chrome printing API 保存为 PDF
    // 注意：这会打开打印预览对话框，用户需要选择"保存为 PDF"
    await chrome.tabs.sendMessage(tab.id, { action: 'triggerPrint' }).catch(() => {
      // 如果 content script 不存在，直接使用脚本执行
    });
    
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        window.print();
        return { success: true, message: 'Print dialog opened. Select "Save as PDF" to save.' };
      }
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 获取元素 HTML
 */
