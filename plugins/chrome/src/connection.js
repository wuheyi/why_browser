function connectWebSocket() {
  if (ws && ws.readyState === WebSocket.OPEN) {
    return;
  }
  
  try {
    ws = new WebSocket(WS_URL);
    
    ws.onopen = () => {
      console.log('[DeepAgents] 已连接到服务器');
      if (reconnectTimer) {
        clearInterval(reconnectTimer);
        reconnectTimer = null;
      }
    };
    
    ws.onmessage = async (event) => {
      try {
        const message = JSON.parse(event.data);
        console.log('[DeepAgents] 收到命令:', message.action);
        await handleMessage(message);
      } catch (error) {
        console.error('[DeepAgents] 处理消息失败:', error);
      }
    };
    
    ws.onclose = () => {
      console.log('[DeepAgents] 连接已断开，将在 3 秒后重连...');
      ws = null;
      scheduleReconnect();
    };
    
    ws.onerror = (error) => {
      console.error('[DeepAgents] WebSocket 错误:', error);
    };
    
  } catch (error) {
    console.error('[DeepAgents] 连接失败:', error);
    scheduleReconnect();
  }
}

/**
 * 安排重连
 */
function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setInterval(() => {
    console.log('[DeepAgents] 尝试重连...');
    connectWebSocket();
  }, RECONNECT_INTERVAL);
}

/**
 * 发送响应到服务器
 */
function sendResponse(id, result) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ id, result }));
  }
}
