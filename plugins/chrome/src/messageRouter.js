function normalizePotentialRef(value) {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (/^@e\d+$/i.test(trimmed)) return trimmed.slice(1).toLowerCase();
  if (/^ref=e\d+$/i.test(trimmed)) return trimmed.slice(4).toLowerCase();
  if (/^e\d+$/i.test(trimmed)) return trimmed.toLowerCase();
  return value;
}

function normalizeMessageParams(rawParams) {
  if (!rawParams || typeof rawParams !== 'object') return {};
  const normalized = {};
  for (const [key, value] of Object.entries(rawParams)) {
    if (typeof value === 'string' && /(ref|source|target)/i.test(key)) {
      normalized[key] = normalizePotentialRef(value);
    } else {
      normalized[key] = value;
    }
  }
  return normalized;
}

async function handleMessage(message) {
  const { id, action, params } = message;
  const normalizedParams = normalizeMessageParams(params);
  let result;
  
  try {
    switch (action) {
      // ==================== Core Commands ====================
      case 'getElements':
        result = await getInteractiveElements(normalizedParams);
        break;
      case 'snapshot':
        result = await getSnapshot(normalizedParams);
        break;
      case 'click':
        result = await clickElement(normalizedParams);
        break;
      case 'dblclick':
        result = await dblclickElement(normalizedParams);
        break;
      case 'fill':
        result = await fillElement(normalizedParams);
        break;
      case 'type':
        result = await typeElement(normalizedParams);
        break;
      case 'inputText':
        result = await inputTextAdvanced(normalizedParams);
        break;
      case 'shadowInput':
        result = await shadowDOMInput(normalizedParams);
        break;
      case 'focus':
        result = await focusElement(normalizedParams);
        break;
      case 'hover':
        result = await hoverElement(normalizedParams);
        break;
      case 'select':
        result = await selectOption(normalizedParams);
        break;
      case 'check':
        result = await checkElement(normalizedParams);
        break;
      case 'uncheck':
        result = await uncheckElement(normalizedParams);
        break;
      case 'press':
        result = await pressKey(normalizedParams);
        break;
      case 'keydown':
        result = await keyDown(normalizedParams);
        break;
      case 'keyup':
        result = await keyUp(normalizedParams);
        break;
      case 'scrollIntoView':
        result = await scrollIntoView(normalizedParams);
        break;
      case 'drag':
        result = await dragElement(normalizedParams);
        break;
      case 'screenshot':
        result = await takeScreenshot(normalizedParams);
        break;
      case 'upload':
        result = await uploadFiles(normalizedParams);
        break;
      case 'pdf':
        result = await savePdf(normalizedParams);
        break;
        
      // ==================== Get Info ====================
      case 'getText':
        result = await getElementText(normalizedParams);
        break;
      case 'getHtml':
        result = await getElementHtml(normalizedParams);
        break;
      case 'getValue':
        result = await getElementValue(normalizedParams);
        break;
      case 'getAttr':
        result = await getElementAttr(normalizedParams);
        break;
      case 'getCount':
        result = await getElementCount(normalizedParams);
        break;
      case 'getBox':
        result = await getElementBox(normalizedParams);
        break;
        
      // ==================== Check State ====================
      case 'isVisible':
        result = await isElementVisible(normalizedParams);
        break;
      case 'isEnabled':
        result = await isElementEnabled(normalizedParams);
        break;
      case 'isChecked':
        result = await isElementChecked(normalizedParams);
        break;
      
      // ==================== Eval JavaScript ====================
      case 'eval':
        result = await evalScript(normalizedParams);
        break;
      
      // ==================== Download ====================
      case 'downloadImage':
        result = await downloadImageFromPage(normalizedParams);
        break;
        
      // ==================== Wait ====================
      case 'wait':
        result = await waitFor(normalizedParams);
        break;
        
      // ==================== Tabs & Navigation ====================
      case 'navigate':
        result = await navigateTo(normalizedParams);
        break;
      case 'back':
        result = await goBack();
        break;
      case 'forward':
        result = await goForward();
        break;
      case 'reload':
        result = await reloadPage();
        break;
      case 'getTabs':
        result = await getTabs();
        break;
      case 'switchTab':
        result = await switchTab(normalizedParams);
        break;
      case 'newTab':
        result = await newTab(normalizedParams);
        break;
      case 'closeTab':
        result = await closeTab(normalizedParams);
        break;
      case 'getPageInfo':
        result = await getPageInfo(normalizedParams);
        break;
        
      // ==================== Other ====================
      case 'scroll':
        result = await scrollPage(normalizedParams);
        break;
      case 'highlight':
        result = await highlightElement(normalizedParams);
        break;
      case 'ping':
        result = { success: true, message: 'pong' };
        break;
      default:
        result = { success: false, error: `Unknown action: ${action}` };
    }
  } catch (error) {
    result = { success: false, error: error.message };
  }
  
  // 发送响应
  sendResponse(id, result);
}
