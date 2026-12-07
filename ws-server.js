/**
 * @file ws-server.js
 * Hand-rolled WebSocket server (RFC 6455 partial). No external deps.
 * Supports text frames, ping/pong (basic), and close.
 *
 * NOT a full WebSocket implementation — designed for LAN use with
 * a known client (this project's own browser code).
 */

const crypto = require('crypto');

/** @type {Map<string, import('net').Socket>} socketId → raw TCP socket */
const rawSockets = new Map();

/** @type {((client: Object, msg: Object) => void)|null} */
let messageHandler = null;

/**
 * Attach a WebSocket upgrade handler to an existing HTTP server.
 * @param {import('http').Server} server
 * @param {(client: {socketId: string, socket: import('net').Socket}, msg: Object) => void} handler
 *   Called for every parsed text frame + for 'disconnect' events.
 */
function setupWebSocket(server, handler) {
  messageHandler = handler;

  server.on('upgrade', (req, socket, head) => {
    if (!req.headers.upgrade || req.headers.upgrade.toLowerCase() !== 'websocket') {
      socket.destroy();
      return;
    }

    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }

    try {
      const acceptKey = crypto.createHash('sha1')
        .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
        .digest('base64');

      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        'Sec-WebSocket-Accept: ' + acceptKey + '\r\n\r\n'
      );
    } catch (e) {
      socket.destroy();
      return;
    }

    const socketId = 'sock_' + Date.now() + Math.random().toString(36).substr(2, 4);
    rawSockets.set(socketId, socket);
    socket.setNoDelay(true);

    const client = { socket, socketId, buffer: Buffer.alloc(0) };

    socket.on('data', (chunk) => {
      try {
        client.buffer = Buffer.concat([client.buffer, chunk]);

        while (client.buffer.length >= 2) {
          const opcode = client.buffer[0] & 0x0f;
          const isMasked = (client.buffer[1] & 0x80) === 0x80;
          let payloadLength = client.buffer[1] & 0x7f;
          let offset = 2;

          if (payloadLength === 126) {
            if (client.buffer.length < 4) break;
            payloadLength = client.buffer.readUInt16BE(2);
            offset += 2;
          } else if (payloadLength === 127) {
            if (client.buffer.length < 10) break;
            const len = Number(client.buffer.readBigUInt64BE(2));
            offset += 8;
            payloadLength = len;
          }

          if (isMasked) {
            const totalLen = offset + 4 + payloadLength;
            if (client.buffer.length < totalLen) break;

            const mask = client.buffer.subarray(offset, offset + 4);
            offset += 4;
            const payload = client.buffer.subarray(offset, offset + payloadLength);

            for (let i = 0; i < payload.length; i++) {
              payload[i] ^= mask[i % 4];
            }

            if (opcode === 0x1 && messageHandler) { // Text frame
              try {
                const jsonMsg = JSON.parse(payload.toString('utf8'));
                messageHandler(client, jsonMsg);
              } catch (e) { /* ignore invalid JSON */ }
            }

            client.buffer = client.buffer.subarray(totalLen);
          } else {
            client.buffer = client.buffer.subarray(offset + payloadLength);
          }

          if (opcode === 0x8) {
            handleDisconnect(client);
            return;
          }
        }
      } catch (e) { /* buffer parse error — ignore */ }
    });

    socket.on('close', () => {
      rawSockets.delete(socketId);
      if (messageHandler) messageHandler(client, { type: 'disconnect' });
    });

    socket.on('error', () => {
      rawSockets.delete(socketId);
      if (messageHandler) messageHandler(client, { type: 'disconnect' });
    });
  });
}

/**
 * @param {Object} client
 */
function handleDisconnect(client) {
  if (!client) return;
  const sock = client.socket;
  if (sock && !sock.destroyed) sock.destroy();
  if (client.socketId) rawSockets.delete(client.socketId);
  if (messageHandler) messageHandler(client, { type: 'disconnect' });
}

/**
 * Encode a string payload as a WebSocket text frame.
 * @param {string} data
 * @returns {Buffer}
 */
function createFrame(data) {
  const payload = Buffer.from(data);
  const len = payload.length;
  let header;

  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

/**
 * Broadcast a string message to every connected socket.
 * @param {string} message
 */
function broadcast(message) {
  const frame = createFrame(message);
  for (const sock of rawSockets.values()) {
    if (sock && !sock.destroyed) {
      try { sock.write(frame); } catch (e) {}
    }
  }
}

/**
 * Send a JSON message to a specific socket.
 * @param {string} socketId
 * @param {Object} message
 */
function sendToSocket(socketId, message) {
  const sock = rawSockets.get(socketId);
  if (sock && !sock.destroyed) {
    try { sock.write(createFrame(JSON.stringify(message))); } catch (e) {}
  }
}

module.exports = {
  setupWebSocket,
  broadcast,
  sendToSocket,
  rawSockets
};