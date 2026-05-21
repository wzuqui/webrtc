import { readFileSync } from "fs";
import { join, dirname } from "path";
import { networkInterfaces } from "os";
import type { ServerWebSocket } from "bun";

const PORT = 5500;

interface WsData {
  room: string | null;
  role: "sender" | "receiver" | null;
}

type Room = {
  sender: ServerWebSocket<WsData> | null;
  receiver: ServerWebSocket<WsData> | null;
};

const rooms = new Map<string, Room>();

function getPeer(room: Room, role: string): ServerWebSocket<WsData> | null {
  return role === "sender" ? room.receiver : room.sender;
}

const nets = networkInterfaces();
let localIp = "localhost";
for (const iface of Object.values(nets)) {
  if (!iface) continue;
  for (const cfg of iface) {
    if (cfg.family === "IPv4" && !cfg.internal) {
      localIp = cfg.address;
      break;
    }
  }
}

const networkUrl = `http://${localIp}:${PORT}`;

const server = Bun.serve<WsData>({
  port: PORT,
  hostname: "0.0.0.0",

  fetch(req, server) {
    const url = new URL(req.url);

    if (url.pathname === "/ws") {
      const upgraded = server.upgrade(req, { data: { room: null, role: null } });
      if (!upgraded) return new Response("WebSocket upgrade failed", { status: 400 });
      return;
    }

    if (url.pathname === "/" || url.pathname === "/index.html") {
      const html = readFileSync(join(dirname(Bun.main), "index.html"), "utf-8");
      return new Response(html, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    return new Response("Not Found", { status: 404 });
  },

  websocket: {
    open(ws) {
      ws.data = { room: null, role: null };
    },

    message(ws, raw) {
      const msg = JSON.parse(String(raw));

      if (msg.type === "join") {
        ws.data.room = msg.room;
        ws.data.role = msg.role;

        if (!rooms.has(msg.room)) {
          rooms.set(msg.room, { sender: null, receiver: null });
        }
        const room = rooms.get(msg.room)!;
        room[msg.role as "sender" | "receiver"] = ws;

        const peer = getPeer(room, msg.role);
        if (peer) {
          ws.send(JSON.stringify({ type: "peer-joined" }));
          peer.send(JSON.stringify({ type: "peer-joined" }));
        }
        return;
      }

      const { room: roomId, role } = ws.data;
      if (!roomId || !role || !rooms.has(roomId)) return;

      const room = rooms.get(roomId)!;
      const peer = getPeer(room, role);
      if (peer) peer.send(JSON.stringify(msg));
    },

    close(ws) {
      const { room: roomId, role } = ws.data;
      if (!roomId || !role || !rooms.has(roomId)) return;

      const room = rooms.get(roomId)!;
      if (room[role] === ws) room[role] = null;

      const peer = getPeer(room, role);
      if (peer) peer.send(JSON.stringify({ type: "peer-left" }));

      if (!room.sender && !room.receiver) rooms.delete(roomId);
    },
  },
});

console.log("Servidor rodando em:");
console.log(`  Local:  http://localhost:${PORT}`);
console.log(`  Rede:   ${networkUrl}`);
