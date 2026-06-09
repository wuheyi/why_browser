async function waitForDownloadFilename(downloadId, timeout = 30000) {
  const startTime = Date.now();
  return new Promise((resolve, reject) => {
    const checkDownload = async () => {
      if (Date.now() - startTime > timeout) {
        reject(new Error('Download timeout'));
        return;
      }
      const [item] = await chrome.downloads.search({ id: downloadId });
      if (!item) {
        reject(new Error('Download item not found'));
        return;
      }
      if (item.state === 'complete') {
        // 从完整路径提取文件名
        const filename = item.filename.split('/').pop().split('\\').pop();
        resolve(filename);
      } else if (item.state === 'interrupted') {
        reject(new Error('Download interrupted: ' + (item.error || 'unknown error')));
      } else {
        // 仍在下载中，继续等待
        setTimeout(checkDownload, 100);
      }
    };
    checkDownload();
  });
}

async function downloadImageFromPage(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const { url, filename, largest } = params;
  
  try {
    // 如果指定了 URL，直接下载
    if (url) {
      const suggestedFilename = filename || `image_${Date.now()}.png`;
      const downloadId = await chrome.downloads.download({
        url: url,
        filename: suggestedFilename,
        saveAs: false
      });
      const actualFilename = await waitForDownloadFilename(downloadId);
      return { success: true, downloadId, url, filename: actualFilename };
    }
    
    // 否则先获取页面中的图片
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        function findImages(root, results) {
          results = results || [];
          const images = root.querySelectorAll('img');
          for (const img of images) {
            if (img.src && img.src.startsWith('http') && img.width > 50) {
              results.push({ 
                src: img.src, 
                width: img.width, 
                height: img.height
              });
            }
          }
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) findImages(el.shadowRoot, results);
          }
          return results;
        }
        return findImages(document);
      }
    });
    
    const images = results[0]?.result || [];
    if (images.length === 0) {
      return { success: false, error: 'No images found on page' };
    }
    
    // 找到最大的图片
    const targetImage = images.reduce((a, b) => 
      (a.width * a.height > b.width * b.height) ? a : b
    );
    
    // 使用 Chrome downloads API 下载
    const suggestedFilename = filename || `gemini_image_${Date.now()}.png`;
    const downloadId = await chrome.downloads.download({
      url: targetImage.src,
      filename: suggestedFilename,
      saveAs: false
    });
    
    const actualFilename = await waitForDownloadFilename(downloadId);
    
    return { 
      success: true, 
      downloadId,
      url: targetImage.src,
      filename: actualFilename,
      size: { width: targetImage.width, height: targetImage.height }
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}
