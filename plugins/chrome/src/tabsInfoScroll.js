async function getTabs() {
  try {
    const tabs = await chrome.tabs.query({});
    return {
      success: true,
      tabs: tabs.map((tab, idx) => ({
        index: idx,
        id: tab.id,
        title: tab.title || '',
        url: tab.url || '',
        active: tab.active
      }))
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 切换标签页
 */
async function switchTab(params) {
  const { tabId, index } = params;
  
  try {
    if (tabId) {
      await chrome.tabs.update(tabId, { active: true });
    } else if (typeof index === 'number') {
      const tabs = await chrome.tabs.query({});
      if (tabs[index]) {
        await chrome.tabs.update(tabs[index].id, { active: true });
      } else {
        return { success: false, error: `Tab index ${index} not found` };
      }
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 获取当前页面信息
 */
async function getPageInfo(params = {}) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab) {
    return { success: false, error: 'No active tab found' };
  }

  const info = {
    success: true,
    title: tab.title || '',
    url: tab.url || '',
    id: tab.id
  };

  if (params.type === 'title') {
    return { success: true, title: info.title };
  }
  if (params.type === 'url') {
    return { success: true, url: info.url };
  }

  return info;
}

/**
 * 滚动页面
 */
async function scrollPage(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab?.id) {
    return { success: false, error: 'No active tab found' };
  }
  
  const { direction = 'down', amount = 500 } = params;
  
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (dir, amt) => {
        const amount = Number(amt) || 500;
        let top = 0;
        let left = 0;

        if (dir === 'up') top = -amount;
        else if (dir === 'down') top = amount;
        else if (dir === 'left') left = -amount;
        else if (dir === 'right') left = amount;
        else top = amount;

        window.scrollBy({ top, left, behavior: 'smooth' });
      },
      args: [direction, amount]
    });
    
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// ============================================================================
// Snapshot - 获取带 refs 的可访问性树（参考 agent-browser）
// ============================================================================

/**
 * 获取页面快照（可访问性树 + refs）
 * 这是 AI 最推荐的工作流：先 snapshot 获取 refs，再用 refs 操作元素
 */
