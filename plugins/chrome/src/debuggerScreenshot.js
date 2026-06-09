async function captureTabScreenshotWithDebugger(tabId, options = {}) {
  if (!chrome.debugger) {
    return { success: false, error: 'Chrome debugger API unavailable' };
  }

  const fullPage = options.fullPage === true;
  const requestedScaleValue = Number(options.scale);
  const requestedScale =
    Number.isFinite(requestedScaleValue) && requestedScaleValue > 0 ? requestedScaleValue : null;
  const target = { tabId };
  const protocolVersion = '1.3';

  try {
    await chrome.debugger.attach(target, protocolVersion);
  } catch (error) {
    return { success: false, error: `Attach debugger failed: ${error.message}` };
  }

  try {
    // 部分页面在未启用 Page 域时会拒绝截图，忽略 enable 失败并继续尝试截图。
    try {
      await chrome.debugger.sendCommand(target, 'Page.enable');
    } catch {
      // no-op
    }

    const metrics = await chrome.debugger.sendCommand(target, 'Page.getLayoutMetrics');
    const cssContentSize = metrics?.cssContentSize || metrics?.contentSize || {};
    const cssVisualViewport = metrics?.cssVisualViewport || metrics?.visualViewport || {};
    const cssLayoutViewport = metrics?.cssLayoutViewport || metrics?.layoutViewport || {};

    const contentWidth = Math.max(1, Math.ceil(cssContentSize.width || 0));
    const contentHeight = Math.max(1, Math.ceil(cssContentSize.height || 0));
    const viewportWidth = Math.max(1, Math.ceil(cssVisualViewport.clientWidth || cssLayoutViewport.clientWidth || 0));
    const viewportHeight = Math.max(1, Math.ceil(cssVisualViewport.clientHeight || cssLayoutViewport.clientHeight || 0));
    const viewportX = Math.max(0, Number(cssVisualViewport.pageX || 0));
    const viewportY = Math.max(0, Number(cssVisualViewport.pageY || 0));

    let devicePixelRatio = 1;
    try {
      const dprResult = await chrome.debugger.sendCommand(target, 'Runtime.evaluate', {
        expression: 'window.devicePixelRatio || 1',
        returnByValue: true
      });
      const dprValue = Number(dprResult?.result?.value);
      if (Number.isFinite(dprValue) && dprValue > 0) {
        devicePixelRatio = dprValue;
      }
    } catch {
      // Ignore Runtime.evaluate failures and fallback to 1x scale.
    }

    const clipWidth = fullPage ? contentWidth : viewportWidth;
    const clipHeight = fullPage ? contentHeight : viewportHeight;
    const clipX = fullPage ? 0 : viewportX;
    const clipY = fullPage ? 0 : viewportY;

    // Keep screenshot crisp on HiDPI displays while preventing oversized captures.
    const MAX_CAPTURE_DIMENSION = 16384;
    const MAX_SCALE = 3;
    const maxScaleByWidth = MAX_CAPTURE_DIMENSION / Math.max(1, clipWidth);
    const maxScaleByHeight = MAX_CAPTURE_DIMENSION / Math.max(1, clipHeight);
    const defaultScale = Math.max(devicePixelRatio, 2);
    const desiredScale = requestedScale || defaultScale;
    const clipScale = Math.max(1, Math.min(desiredScale, MAX_SCALE, maxScaleByWidth, maxScaleByHeight));
    const scale = Math.round(clipScale * 100) / 100;

    let captureOptions = {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: fullPage,
      clip: {
        x: clipX,
        y: clipY,
        width: clipWidth,
        height: clipHeight,
        scale
      }
    };
    let contentSize = null;
    if (fullPage) {
      contentSize = { width: contentWidth, height: contentHeight };
    }

    const result = await chrome.debugger.sendCommand(target, 'Page.captureScreenshot', captureOptions);

    const base64 = result && typeof result.data === 'string' ? result.data : '';
    if (!base64) {
      return { success: false, error: 'Page.captureScreenshot returned empty data' };
    }

    return {
      success: true,
      dataUrl: `data:image/png;base64,${base64}`,
      format: 'png',
      method: fullPage ? 'debugger-fullpage' : 'debugger',
      fullPage,
      contentSize,
      scale,
      requestedScale: requestedScale || undefined,
      devicePixelRatio
    };
  } catch (error) {
    return { success: false, error: `Debugger screenshot failed: ${error.message}` };
  } finally {
    try {
      await chrome.debugger.detach(target);
    } catch {
      // Ignore detach errors to avoid masking screenshot result.
    }
  }
}

/**
 * 点击元素（参考 InfiniSynapse 的三种定位策略 + 视觉反馈）
 */
