class PolicyManager {
  constructor() {
    this.blockedExternalProtocols = new Set([
      'file:',
      'mailto:',
      'tel:',
      'facetime:',
      'sms:'
    ]);
  }

  validateNavigation(url) {
    const value = String(url || '').trim();
    if (!value || value === 'about:blank' || value.startsWith('about:')) {
      return { allowed: true };
    }
    let parsed;
    try {
      parsed = new URL(value);
    } catch {
      return { allowed: false, reason: `Invalid URL: ${value}` };
    }
    if (this.blockedExternalProtocols.has(parsed.protocol)) {
      return { allowed: false, reason: `${parsed.protocol} navigation is blocked by Why Browser policy` };
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { allowed: false, reason: `${parsed.protocol} navigation is not supported in Why Browser V2` };
    }
    return { allowed: true };
  }

  validateDownload(url) {
    const navigation = this.validateNavigation(url);
    if (!navigation.allowed) return navigation;
    return { allowed: false, reason: 'Downloads require an explicit Why Browser policy in this version' };
  }
}

module.exports = { PolicyManager };
