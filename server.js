const WebSocket = require("ws");
const http = require("http");

// Railway та інші хостинги дають порт через змінну середовища
const PORT = process.env.PORT || 8080;

const httpServer = http.createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Content-Type", "application/json");

    if (req.method === "OPTIONS") { res.writeHead(200); res.end(); return; }

    const url = new URL(req.url, `http://localhost`);

    if (url.pathname === "/ping") {
        res.writeHead(200); res.end('"pong"'); return;
    }

    if (url.pathname === "/status") {
        const roomId = url.searchParams.get("server");
        const room = rooms[roomId];
        if (room && room.clients.size > 0) {
            res.writeHead(200);
            res.end(JSON.stringify({
                active: true,
                owner: room.owner,
                users: [...room.users.values()]
            }));
        } else {
            res.writeHead(200);
            res.end(JSON.stringify({ active: false }));
        }
        return;
    }

    res.writeHead(404); res.end("{}");
});

const wss = new WebSocket.Server({ server: httpServer });
const rooms = {}; // rooms[id] = { owner, clients: Set<ws>, users: Map<ws,nick> }

wss.on("connection", (ws, req) => {
    const url = new URL(req.url, "http://localhost");
    const room = url.searchParams.get("server");
    const nick = url.searchParams.get("nick") || "Unknown";

    if (!rooms[room])
        rooms[room] = { owner: nick, clients: new Set(), users: new Map() };

    rooms[room].clients.add(ws);
    rooms[room].users.set(ws, nick);
    ws._room = room;
    ws._nick = nick;

    broadcast(room, `SYS|${nick} joined`);
    broadcastUsers(room);
    broadcastOwner(room);

    ws.on("message", raw => broadcastExcept(room, ws, raw.toString()));

    ws.on("close", () => {
        const r = rooms[room];
        if (!r) return;

        const wasOwner = r.owner === nick;
        r.clients.delete(ws);
        r.users.delete(ws);

        if (r.clients.size === 0) {
            delete rooms[room];
            return;
        }

        if (wasOwner) {
            const nextWs = [...r.clients][0];
            const nextNick = r.users.get(nextWs) || "Unknown";
            r.owner = nextNick;
            broadcast(room, `SYS|Crown passed to ${nextNick}`);
            broadcastOwner(room);
        }

        broadcast(room, `SYS|${nick} left`);
        broadcastUsers(room);
    });
});

function broadcast(room, msg) {
    rooms[room]?.clients.forEach(c => {
        if (c.readyState === WebSocket.OPEN) c.send(msg);
    });
}
function broadcastExcept(room, sender, msg) {
    rooms[room]?.clients.forEach(c => {
        if (c !== sender && c.readyState === WebSocket.OPEN) c.send(msg);
    });
}
function broadcastUsers(room) {
    if (!rooms[room]) return;
    broadcast(room, `USERS|${[...rooms[room].users.values()].join(",")}`);
}
function broadcastOwner(room) {
    if (!rooms[room]) return;
    broadcast(room, `OWNER|${rooms[room].owner}`);
}

httpServer.listen(PORT, () => {
    console.log(`RBXChat server running on port ${PORT}`);
});