export class Signal {
  constructor() {
    this._listeners = new Set();
  }

  Connect(fn) {
    this._listeners.add(fn);
    return { Disconnect: () => this._listeners.delete(fn) };
  }

  Once(fn) {
    const conn = this.Connect((...args) => {
      conn.Disconnect();
      fn(...args);
    });
    return conn;
  }

  Fire(...args) {
    for (const fn of [...this._listeners]) {   // copy: a listener may disconnect mid-fire
      try { fn(...args); } catch (e) { console.error(e); }
    }
  }

  DisconnectAll() {
    this._listeners.clear();
  }
}