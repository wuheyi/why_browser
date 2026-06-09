const KEEP_ALIVE_ALARM = 'deepagents-keep-alive';

/**
 * 初始化连接和保活机制
 */
function initializeConnection() {
  console.log('[DeepAgents] 初始化连接...');
  connectWebSocket();
  
  // 创建定时器保持 Service Worker 活跃（每 25 秒触发一次）
  chrome.alarms.create(KEEP_ALIVE_ALARM, { periodInMinutes: 0.4 });
}

// Chrome 浏览器启动时
chrome.runtime.onStartup.addListener(() => {
  console.log('[DeepAgents] Chrome 启动，初始化连接');
  initializeConnection();
});

// 扩展安装或更新时
chrome.runtime.onInstalled.addListener((details) => {
  console.log('[DeepAgents] 扩展已安装/更新:', details.reason);
  initializeConnection();
});

// 定时器触发时检查连接
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === KEEP_ALIVE_ALARM) {
    // 检查 WebSocket 连接状态，如果断开则重连
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      console.log('[DeepAgents] 保活检查：连接已断开，尝试重连');
      connectWebSocket();
    }
  }
});

// 标签页激活时确保连接（用户切换标签页）
chrome.tabs.onActivated.addListener(() => {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    console.log('[DeepAgents] 标签页激活，检查连接');
    connectWebSocket();
  }
});

// 启动时连接 WebSocket（Service Worker 首次加载）
initializeConnection();

// 监听来自 popup 或其他组件的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'status') {
    sendResponse({ 
      connected: ws && ws.readyState === WebSocket.OPEN 
    });
  } else if (message.action === 'reconnect') {
    // 支持手动重连
    connectWebSocket();
    sendResponse({ success: true });
  }
  return true;
});

console.log('[DeepAgents] Browser Control 已加载 (v1.0.1)');
