async function evalScript(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab?.id) {
    return { success: false, error: 'No active tab found' };
  }
  
  const { code } = params;
  if (typeof code !== 'string' || !code.trim()) {
    return { success: false, error: 'Missing JavaScript code' };
  }

  if (chrome.debugger) {
    const target = { tabId: tab.id };
    const protocolVersion = '1.3';

    try {
      await chrome.debugger.attach(target, protocolVersion);
    } catch (error) {
      return { success: false, error: `Attach debugger failed: ${error.message}` };
    }

    try {
      const result = await chrome.debugger.sendCommand(target, 'Runtime.evaluate', {
        expression: code,
        awaitPromise: true,
        returnByValue: true
      });

      if (result?.exceptionDetails) {
        const details = result.exceptionDetails;
        const text =
          details.exception?.description ||
          details.exception?.value ||
          details.text ||
          'Script evaluation failed';
        return { success: false, error: String(text) };
      }

      const remoteValue = result?.result || {};
      let evaluated;
      if (Object.prototype.hasOwnProperty.call(remoteValue, 'value')) {
        evaluated = remoteValue.value;
      } else if (Object.prototype.hasOwnProperty.call(remoteValue, 'unserializableValue')) {
        evaluated = remoteValue.unserializableValue;
      } else if (remoteValue.type === 'undefined') {
        evaluated = null;
      } else {
        evaluated = remoteValue.description || null;
      }

      return {
        success: true,
        result: evaluated,
        resultType: remoteValue.type
      };
    } catch (error) {
      return { success: false, error: error.message };
    } finally {
      try {
        await chrome.debugger.detach(target);
      } catch {
        // Ignore detach failures; the evaluation result is more important.
      }
    }
  }
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (jsCode) => {
        try {
          const result = eval(jsCode);
          return { success: true, result: result };
        } catch (e) {
          return { success: false, error: e.message };
        }
      },
      args: [code]
    });
    
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 获取所有标签页
 */
