class CdpInput {
  constructor({ onSyntheticDepthChange } = {}) {
    this.syntheticDepth = 0;
    this.onSyntheticDepthChange = onSyntheticDepthChange || (() => {});
  }

  isSyntheticInput() {
    return this.syntheticDepth > 0;
  }

  async withSynthetic(callback) {
    this.syntheticDepth += 1;
    this.onSyntheticDepthChange(this.syntheticDepth);
    try {
      return await callback();
    } finally {
      setTimeout(() => {
        this.syntheticDepth = Math.max(0, this.syntheticDepth - 1);
        this.onSyntheticDepthChange(this.syntheticDepth);
      }, 50);
    }
  }

  async withDebugger(target, callback) {
    const dbg = target.debugger;
    let attachedHere = false;
    if (!dbg.isAttached()) {
      dbg.attach('1.3');
      attachedHere = true;
    }
    try {
      return await callback(dbg);
    } finally {
      if (attachedHere && dbg.isAttached()) {
        try {
          dbg.detach();
        } catch {
          // ignore detach cleanup failures
        }
      }
    }
  }

  async sendMouse(target, method, params) {
    return await this.withSynthetic(() => this.withDebugger(
      target,
      (dbg) => dbg.sendCommand('Input.dispatchMouseEvent', { type: method, ...params })
    ));
  }

  async sendKey(target, method, params) {
    return await this.withSynthetic(() => this.withDebugger(
      target,
      (dbg) => dbg.sendCommand('Input.dispatchKeyEvent', { type: method, ...params })
    ));
  }

  async insertText(target, text) {
    return await this.withSynthetic(() => this.withDebugger(
      target,
      (dbg) => dbg.sendCommand('Input.insertText', { text: String(text || '') })
    ));
  }

  async clickAt(target, x, y, clickCount = 1, moveCursor = async () => {}) {
    await moveCursor(x, y, false);
    await this.sendMouse(target, 'mouseMoved', { x, y, button: 'none', buttons: 0 });
    await moveCursor(x, y, true);
    await this.sendMouse(target, 'mousePressed', { x, y, button: 'left', buttons: 1, clickCount });
    await new Promise((resolve) => setTimeout(resolve, 70));
    await this.sendMouse(target, 'mouseReleased', { x, y, button: 'left', buttons: 0, clickCount });
    await moveCursor(x, y, false);
  }

  keyDescriptor(key) {
    const parts = String(key || '').split('+').map((part) => part.trim()).filter(Boolean);
    const main = parts.pop() || '';
    const modifiers = parts.map((part) => part.toLowerCase());
    const ctrl = modifiers.includes('control') || modifiers.includes('ctrl');
    const shift = modifiers.includes('shift');
    const alt = modifiers.includes('alt');
    const meta = modifiers.includes('meta') || modifiers.includes('command') || modifiers.includes('cmd');
    const special = {
      enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 },
      return: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 },
      tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
      escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
      esc: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
      backspace: { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 },
      delete: { key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 },
      arrowup: { key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 },
      arrowdown: { key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 },
      arrowleft: { key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 },
      arrowright: { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 },
      space: { key: ' ', code: 'Space', windowsVirtualKeyCode: 32 }
    };
    const base = special[main.toLowerCase()] || {
      key: main.length === 1 ? main : main,
      code: main.length === 1 ? `Key${main.toUpperCase()}` : main,
      windowsVirtualKeyCode: main.length === 1 ? main.toUpperCase().charCodeAt(0) : 0
    };
    let modifiersMask = 0;
    if (alt) modifiersMask |= 1;
    if (ctrl) modifiersMask |= 2;
    if (meta) modifiersMask |= 4;
    if (shift) modifiersMask |= 8;
    return { ...base, modifiers: modifiersMask };
  }

  async press(target, key, phase = 'press') {
    const desc = this.keyDescriptor(key);
    if (!desc.key) return { success: false, error: 'key is required' };
    const eventBase = {
      key: desc.key,
      code: desc.code,
      windowsVirtualKeyCode: desc.windowsVirtualKeyCode,
      nativeVirtualKeyCode: desc.windowsVirtualKeyCode,
      modifiers: desc.modifiers
    };
    if (phase === 'keydown' || phase === 'press') {
      await this.sendKey(target, desc.key.length === 1 ? 'keyDown' : 'rawKeyDown', eventBase);
    }
    if (phase === 'press' && desc.key.length === 1 && desc.modifiers === 0) {
      await this.sendKey(target, 'char', { ...eventBase, text: desc.key, unmodifiedText: desc.key });
    }
    if (phase === 'keyup' || phase === 'press') {
      await this.sendKey(target, 'keyUp', eventBase);
    }
    return { success: true, key };
  }
}

module.exports = { CdpInput };
