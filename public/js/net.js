// WebSocket client for online rooms. Thin wrapper: JSON messages, one handler.

export class Net {
  /**
   * @param {(msg: object) => void} onMessage
   * @param {() => void} onClose
   */
  constructor(onMessage, onClose) {
    this.onMessage = onMessage;
    this.onClose = onClose;
    this.ws = null;
  }

  get open() {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  connect(name) {
    if (this.open) {
      this.send({ t: 'hello', name });
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${location.host}/ws`);
      this.ws = ws;
      let settled = false;
      ws.onopen = () => {
        settled = true;
        this.send({ t: 'hello', name });
        resolve();
      };
      ws.onerror = () => {
        if (!settled) reject(new Error('No se pudo conectar con el servidor.'));
      };
      ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        this.onMessage(msg);
      };
      ws.onclose = () => {
        if (this.ws === ws) this.ws = null;
        if (settled) this.onClose();
        else reject(new Error('No se pudo conectar con el servidor.'));
      };
    });
  }

  send(obj) {
    if (this.open) this.ws.send(JSON.stringify(obj));
  }

  close() {
    const ws = this.ws;
    this.ws = null;
    if (ws) ws.close();
  }
}
