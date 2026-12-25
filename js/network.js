// PeerJS WebRTC P2P co-op networking (Host-Authoritative, 4-digit room code)
// Includes STUN + free public TURN relays for mobile 4G/5G Symmetric NAT traversal
// and automatic signaling reconnect when Host switches to LINE to share invite link.
import { MAX_PLAYERS } from './config.js';

const ROOM_PREFIX = 'vd-coop-2026-';

const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    {
      urls: 'turn:openrelay.metered.ca:80',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443?transport=tcp',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ],
  iceCandidatePoolSize: 6,
};

export class CoopNetwork {
  constructor(callbacks) {
    this.cb = callbacks;
    this.peer = null;
    this.mode = 'solo'; // 'solo' | 'host' | 'client'
    this.roomCode = '';
    this.myPeerId = 'local';
    this.connections = new Map(); // peerId -> DataConnection (used by host)
    this.hostConn = null; // used by client

    // Auto-reconnect PeerJS signaling when mobile user returns from LINE/Messenger after sharing link!
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.peer && !this.peer.destroyed && this.peer.disconnected) {
          try {
            this.peer.reconnect();
          } catch {}
        }
      });
    }
  }

  _requirePeerLib() {
    if (typeof window.Peer === 'undefined') {
      throw new Error('連線模組（PeerJS）尚未載入，請檢查網路或重新整理');
    }
    return window.Peer;
  }

  _generateCode() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  isOnline() {
    return this.mode === 'host' || this.mode === 'client';
  }

  isHost() {
    return this.mode === 'host' || this.mode === 'solo';
  }

  getConnectedCount() {
    if (this.mode === 'host') return 1 + this.connections.size;
    if (this.mode === 'client') return this.hostConn?.open ? 2 : 1;
    return 1;
  }

  async hostRoom(profile, customCode = null) {
    this.disconnect(false);
    const Peer = this._requirePeerLib();
    const code = customCode || this._generateCode();
    const fullId = `${ROOM_PREFIX}${code}`;

    return new Promise((resolve, reject) => {
      let settled = false;
      const peer = new Peer(fullId, {
        debug: 1,
        config: ICE_CONFIG,
      });

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          peer.destroy();
          reject(new Error('連線信令伺服器逾時，請稍後再試'));
        }
      }, 14000);

      peer.on('open', (id) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.peer = peer;
        this.mode = 'host';
        this.roomCode = code;
        this.myPeerId = id;
        this.cb.onStatusChange?.('host', code);
        resolve(code);
      });

      // Keep Host room alive if mobile OS briefly suspends the WebSocket when switching to LINE!
      peer.on('disconnected', () => {
        if (this.mode === 'host' && !peer.destroyed) {
          setTimeout(() => {
            if (!peer.destroyed && peer.disconnected) {
              try {
                peer.reconnect();
              } catch {}
            }
          }, 1200);
        }
      });

      peer.on('connection', (conn) => {
        if (this.connections.size >= MAX_PLAYERS - 1) {
          conn.on('open', () => {
            conn.send({ type: 'room_full' });
            setTimeout(() => conn.close(), 200);
          });
          return;
        }

        conn.on('open', () => {
          this.connections.set(conn.peer, conn);
          this.cb.onPeerConnected?.(conn.peer);
        });

        conn.on('data', (msg) => {
          this.cb.onClientMessage?.(conn.peer, msg);
        });

        conn.on('close', () => {
          this.connections.delete(conn.peer);
          this.cb.onPeerDisconnected?.(conn.peer);
        });

        conn.on('error', () => {
          this.connections.delete(conn.peer);
          this.cb.onPeerDisconnected?.(conn.peer);
        });
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          if (err.type === 'unavailable-id' && !customCode) {
            this.hostRoom(profile, this._generateCode()).then(resolve).catch(reject);
            return;
          }
          reject(new Error(`開房失敗：${err.type || err.message}`));
        } else if (err.type !== 'network') {
          this.cb.onError?.(`連線異常：${err.type || err.message}`);
        }
      });
    });
  }

  async joinRoom(rawCode, profile) {
    const code = String(rawCode || '').replace(/\D/g, '').slice(0, 4);
    if (code.length !== 4) {
      throw new Error('請輸入 4 位數字房號');
    }

    this.disconnect(false);
    const Peer = this._requirePeerLib();
    const targetId = `${ROOM_PREFIX}${code}`;

    return new Promise((resolve, reject) => {
      let settled = false;
      const peer = new Peer({
        debug: 1,
        config: ICE_CONFIG,
      });

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          peer.destroy();
          reject(new Error(`連線房間 #${code} 逾時：請確認房主畫面保持在前景，或改用 Chrome/Safari 開啟`));
        }
      }, 18000);

      peer.on('open', (id) => {
        this.peer = peer;
        this.myPeerId = id;
        const conn = peer.connect(targetId, { reliable: true, serialization: 'json' });
        this.hostConn = conn;

        conn.on('open', () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          this.mode = 'client';
          this.roomCode = code;
          this.cb.onStatusChange?.('client', code);
          conn.send({ type: 'hello', profile });
          resolve(code);
        });

        conn.on('data', (msg) => {
          if (msg?.type === 'room_full') {
            this.cb.onError?.('房間已滿（最多 4 人）');
            this.disconnect(true);
            return;
          }
          this.cb.onHostMessage?.(msg);
        });

        conn.on('close', () => {
          if (this.mode === 'client') {
            this.cb.onHostDisconnected?.();
            this.disconnect(false);
          }
        });

        conn.on('error', (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(new Error(`無法連線到房主 #${code}（${err?.type || '通道中斷'}）`));
          }
        });
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          if (err.type === 'peer-unavailable') {
            reject(new Error(`找不到房間 #${code}！請房主切回遊戲畫面並確認房號正確`));
          } else {
            reject(new Error(`加入失敗：${err.type || err.message}`));
          }
        } else {
          this.cb.onError?.(`連線中斷：${err.type || err.message}`);
        }
      });
    });
  }

  sendToHost(msg) {
    if (this.mode === 'client' && this.hostConn?.open) {
      this.hostConn.send(msg);
    }
  }

  sendToPeer(peerId, msg) {
    const conn = this.connections.get(peerId);
    if (conn?.open) conn.send(msg);
  }

  broadcast(msg, excludePeerId = null) {
    if (this.mode !== 'host') return;
    for (const [peerId, conn] of this.connections.entries()) {
      if (peerId !== excludePeerId && conn.open) {
        conn.send(msg);
      }
    }
  }

  disconnect(notify = true) {
    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {}
      this.hostConn = null;
    }
    for (const conn of this.connections.values()) {
      try {
        conn.close();
      } catch {}
    }
    this.connections.clear();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {}
      this.peer = null;
    }
    this.mode = 'solo';
    this.roomCode = '';
    this.myPeerId = 'local';
    if (notify) this.cb.onStatusChange?.('solo', '');
  }
}
