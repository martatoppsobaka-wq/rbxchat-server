const WebSocket = require("ws");
const wss = new WebSocket.Server({ port: 8080 });

// rooms[serverId] = [ { ws, nick } ]
const rooms = {};

function broadcast(room, msg) {
    (rooms[room] || []).forEach(c => {
        if (c.ws.readyState === WebSocket.OPEN)
            c.ws.send(msg);
    });
}

function sendUserList(room) {
    const users = (rooms[room] || []).map(c => c.nick);
    // Перший у списку = власник (корона)
    const msg = "USERS|" + users.join(",");
    broadcast(room, msg);
}

wss.on("connection", (ws, req) => {
    const url  = new URL(req.url, "http://localhost");
    const room = url.searchParams.get("server") || "default";
    const nick = url.searchParams.get("nick")   || "Player";

    if (!rooms[room]) rooms[room] = [];

    const isFirstOwner = rooms[room].length === 0;
    rooms[room].push({ ws, nick });

    console.log(`[+] ${nick} joined room ${room.slice(0,8)} (${rooms[room].length} total)`);

    // Повідомляємо всіх хто є
    sendUserList(room);

    if (isFirstOwner) {
        broadcast(room, `SYS|${nick} створив чат і є власником 👑`);
    } else {
        broadcast(room, `SYS|${nick} приєднався до чату`);
    }

    ws.on("message", raw => {
        const msg = raw.toString();
        if (msg.startsWith("CHAT|")) {
            // Пересилаємо всім крім відправника
            (rooms[room] || []).forEach(c => {
                if (c.ws !== ws && c.ws.readyState === WebSocket.OPEN)
                    c.ws.send(msg);
            });
        }
    });

    ws.on("close", () => {
        const idx = rooms[room]?.findIndex(c => c.ws === ws);
        if (idx === undefined || idx < 0) return;

        const wasOwner = idx === 0;
        rooms[room].splice(idx, 1);

        console.log(`[-] ${nick} left room ${room.slice(0,8)} (${rooms[room].length} left)`);

        if (rooms[room].length === 0) {
            // Нікого не залишилось — видаляємо кімнату
            delete rooms[room];
            console.log(`[x] Room ${room.slice(0,8)} deleted (empty)`);
        } else {
            sendUserList(room);
            if (wasOwner) {
                // Передаємо корону наступному
                const newOwner = rooms[room][0].nick;
                broadcast(room, `SYS|${nick} вийшов. Корона передана → ${newOwner} 👑`);
            } else {
                broadcast(room, `SYS|${nick} вийшов з чату`);
            }
        }
    });

    ws.on("error", () => {});
});

console.log("RBXChat server running on ws://localhost:8080");