(() => {
  const WS_URL = 'ws://127.0.0.1:17375';
  let sock = null, retry = null;

  const safeClone = (val) => { try { return typeof val === 'undefined' ? undefined : JSON.parse(bigintJsonStringify(val)); } catch { return val; } };
  const wsSend = (obj) => { try { if (sock && sock.readyState === 1) sock.send(JSON.stringify(obj)); } catch {} };
  const send = (type, id, body) => wsSend({ type, id, body: safeClone(body) });
  window.__cetusWsSend = send;

  const findInstance = (fullId) => {
    try {
      if (typeof bgExtension === 'undefined') return null;
      const wins = bgExtension.windows || {};
      for (const k in wins) {
        const w = wins[k];
        const inst = w.getInstance(fullId);
        if (inst) return { w, inst };
      }
    } catch {}
    return null;
  };

  const onCmd = (cmd) => {
    const { type, id, body } = cmd || {};
    const tgt = findInstance(id);
    if (!tgt) return;
    const { w, inst } = tgt;

    switch (type) {
      case 'queryMemoryBytes':
      case 'search':
      case 'stringSearch':
      case 'restartSearch':
      case 'modifyMemory':
      case 'queryFunction':
      case 'shEnable':
        inst.sendContentMessage(type, body);
        if (type === 'search') w.pendingSearch = true;
        if (type === 'stringSearch') w.pendingStringSearch = true;
        if (type === 'queryFunction') w.pendingFunctionIndex = body.index;
        break;
      case 'updateWatchpoint':
        inst.updateWatchpoint(body.memAddr, body.memValue, body.flags);
        break;
      case 'memToggle':
        inst.instanceData.memoryViewer.enabled = !!body.enabled;
        inst.instanceData.memoryViewer.startAddress = body.startAddress|0;
        break;
      case 'instanceChange':
        w.instanceId = body.id;
        w.popupRestore();
        break;
    }
  };

  const connect = () => {
    try { if (retry) clearTimeout(retry); } catch {}
    try {
      sock = new WebSocket(WS_URL);
      sock.onmessage = (e) => { try { onCmd(JSON.parse(e.data)); } catch {} };
      sock.onclose = () => { retry = setTimeout(connect, 1500); };
      sock.onerror = () => {};
    } catch { retry = setTimeout(connect, 1500); }
  };
  connect();

  // Hook background -> popup messages so MCP sees updates
  try {
    if (typeof WindowInstance !== 'undefined') {
      if (!WindowInstance.prototype.__cetusWsHooked) {
        const _origSend = WindowInstance.prototype.sendPopupMessage;
        WindowInstance.prototype.sendPopupMessage = function(instanceId, type, msgBody) {
          try { send(type, instanceId, msgBody); } catch {}
          return _origSend.call(this, instanceId, type, msgBody);
        };

        const _origPass = WindowInstance.prototype.passthruPopupMessage;
        WindowInstance.prototype.passthruPopupMessage = function(msg) {
          try {
            const parsed = typeof msg === 'string' ? JSON.parse(msg) : msg;
            const { type, id, body } = parsed || {};
            send(type, id, body);
          } catch {}
          return _origPass.call(this, msg);
        };

        WindowInstance.prototype.__cetusWsHooked = true;
      }
    }
  } catch {}
})();
