

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;

app.get("/", (_, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.get("/style.css", (_, res) => {
  res.sendFile(path.join(__dirname, "style.css"));
});

app.get("/game.js", (_, res) => {
  res.sendFile(path.join(__dirname, "game.js"));
});

app.get("/health", (_, res) => {
  res.json({ ok: true });
});

const rooms = new Map();
const profiles = new Map();

const ITEM_CATALOG = [
  { id: "speed", name: "Speed Potion", price: 150, desc: "A quick burst of speed." },
  { id: "boots", name: "Rocket Boots", price: 250, desc: "Leap farther across the board." },
  { id: "teleport", name: "Teleport Scroll", price: 300, desc: "Blink to a nearby tile." },
  { id: "grapple", name: "Grappling Hook", price: 200, desc: "Pull yourself along a straight line." },
  { id: "beartrap", name: "Bear Trap", price: 200, desc: "Set a trap on an empty tile." },
  { id: "slime", name: "Slime Puddle", price: 100, desc: "Leave a slippery surprise." },
  { id: "mimic", name: "Mimic Chest", price: 250, desc: "A suspicious little surprise." },
  { id: "smoke", name: "Smoke Bomb", price: 150, desc: "Disguise your next move." },
  { id: "shield", name: "Shield", price: 200, desc: "Protect yourself from one trap." },
  { id: "breaker", name: "Wall Breaker", price: 250, desc: "Remove one wall from the board." },
  { id: "magnet", name: "Magnet", price: 175, desc: "Attract nearby bonus coins." },
  { id: "freeze", name: "Time Freeze", price: 300, desc: "Give yourself an extra turn." }
];

function getProfile(id) {
  if (!profiles.has(id)) {
    profiles.set(id, {
      coins: 100,
      owned: ["speed", "slime", "smoke"],
      equipped: ["speed", "slime", "smoke"],
      wins: 0,
      played: 0
    });
  }

  return profiles.get(id);
}

const SIZE = 9;
const STARTS = [
  { r: 8, c: 4 },
  { r: 0, c: 4 }
];

function freshState() {
  return {
    pawns: STARTS.map(p => ({ ...p })),
    wallsLeft: [10, 10],
    walls: [],
    turn: 0,
    winner: null,
    lastAction: "Game started. Player 1 moves first."
  };
}

function roomCode() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function wallBlocks(a, b, walls) {
  for (const w of walls) {
    if (w.o === "h") {
      if (
        a.c === b.c &&
        Math.abs(a.r - b.r) === 1 &&
        a.r === w.r &&
        (a.c === w.c || a.c === w.c + 1)
      ) return true;
    } else {
      if (
        a.r === b.r &&
        Math.abs(a.c - b.c) === 1 &&
        a.c === w.c &&
        (a.r === w.r || a.r === w.r + 1)
      ) return true;
    }
  }

  return false;
}

function edgeOpen(a, b, walls) {
  return inBounds(b.r, b.c) && !wallBlocks(a, b, walls);
}

function hasPath(start, goalRow, walls) {
  const q = [{ ...start }];
  const seen = new Set([`${start.r},${start.c}`]);

  while (q.length) {
    const p = q.shift();

    if (p.r === goalRow) return true;

    for (const [dr, dc] of [
      [1, 0], [-1, 0], [0, 1], [0, -1]
    ]) {
      const n = { r: p.r + dr, c: p.c + dc };
      const key = `${n.r},${n.c}`;

      if (edgeOpen(p, n, walls) && !seen.has(key)) {
        seen.add(key);
        q.push(n);
      }
    }
  }

  return false;
}

function legalMoves(state, player) {
  const me = state.pawns[player];
  const other = state.pawns[1 - player];
  const out = [];

  for (const [dr, dc] of [
    [1, 0], [-1, 0], [0, 1], [0, -1]
  ]) {
    const n = { r: me.r + dr, c: me.c + dc };

    if (!edgeOpen(me, n, state.walls)) continue;

    if (n.r === other.r && n.c === other.c) {
      const jump = {
        r: other.r + dr,
        c: other.c + dc
      };

      if (edgeOpen(other, jump, state.walls)) {
        out.push(jump);
      } else {
        for (const [sr, sc] of [
          [0, 1], [0, -1], [1, 0], [-1, 0]
        ]) {
          const side = { r: other.r + sr, c: other.c + sc };

          if (sr === dr && sc === dc) continue;
          if (sr === -dr && sc === -dc) continue;

          if (edgeOpen(other, side, state.walls)) {
            out.push(side);
          }
        }
      }
    } else {
      out.push(n);
    }
  }

  return out.filter((p, i, a) =>
    a.findIndex(x => x.r === p.r && x.c === p.c) === i
  );
}

function validWall(state, wall) {
  const { r, c, o } = wall;

  if (
    !Number.isInteger(r) ||
    !Number.isInteger(c) ||
    !["h", "v"].includes(o)
  ) return false;

  if (r < 0 || c < 0 || r > 7 || c > 7) return false;

  if (state.walls.some(w =>
    w.r === r && w.c === c && w.o === o
  )) return false;

  if (state.walls.some(w =>
    w.r === r && w.c === c && w.o !== o
  )) return false;

  for (const w of state.walls) {
    if (
      o === "h" && w.o === "h" &&
      w.r === r && Math.abs(w.c - c) === 1
    ) return false;

    if (
      o === "v" && w.o === "v" &&
      w.c === c && Math.abs(w.r - r) === 1
    ) return false;
  }

  const nextWalls = [...state.walls, wall];

  return (
    hasPath(state.pawns[0], 0, nextWalls) &&
    hasPath(state.pawns[1], 8, nextWalls)
  );
}

function publicRoom(room) {
  return {
    code: room.code,
    players: room.players.map(p =>
      p ? { name: p.name, connected: p.connected } : null
    ),
    state: room.state
  };
}

function emitRoom(room) {
  io.to(room.code).emit("room:update", publicRoom(room));
}

function errorTo(socket, message) {
  socket.emit("game:error", message);
}

function cleanName(name) {
  return String(name || "")
    .trim()
    .replace(/[<>]/g, "")
    .slice(0, 16) || "Player";
}

// Remove a socket from its previous room safely.
function leaveCurrentRoom(socket) {
  const code = socket.data.room;
  const player = socket.data.player;

  if (!code || player == null) return;

  const room = rooms.get(code);

  if (room && room.players[player]?.id === socket.id) {
    room.players[player].connected = false;
    emitRoom(room);
  }

  socket.leave(code);
  delete socket.data.room;
  delete socket.data.player;
}

io.on("connection", socket => {
  console.log("CONNECTED:", socket.id);

  socket.on("profile:get", ({ id } = {}) => {
    const safeId = String(id || "").slice(0, 80);
    if (!safeId) return;

    socket.data.profileId = safeId;

    socket.emit("profile:update", {
      profile: getProfile(safeId),
      catalog: ITEM_CATALOG
    });
  });

  socket.on("shop:buy", ({ id } = {}) => {
    if (!socket.data.profileId) {
      return errorTo(socket, "Your profile is still loading.");
    }

    const p = getProfile(socket.data.profileId);
    const item = ITEM_CATALOG.find(x => x.id === id);

    if (!item) return errorTo(socket, "That item doesn't exist.");
    if (p.owned.includes(id)) return errorTo(socket, "You already own that item!");
    if (p.coins < item.price) return errorTo(socket, "Not enough coins yet.");

    p.coins -= item.price;
    p.owned.push(id);

    socket.emit("profile:update", {
      profile: p,
      catalog: ITEM_CATALOG
    });
  });

  socket.on("loadout:set", ({ items } = {}) => {
    if (!socket.data.profileId) {
      return errorTo(socket, "Your profile is still loading.");
    }

    const p = getProfile(socket.data.profileId);

    if (
      !Array.isArray(items) ||
      items.length > 3 ||
      new Set(items).size !== items.length ||
      items.some(id => !p.owned.includes(id))
    ) {
      return errorTo(socket, "Choose up to 3 items you own.");
    }

    p.equipped = items;

    socket.emit("profile:update", {
      profile: p,
      catalog: ITEM_CATALOG
    });
  });

  socket.on("room:create", ({ name } = {}) => {
    if (socket.data.room) {
      return errorTo(socket, "You are already in a room. Leave it first.");
    }

    let code;
    do {
      code = roomCode();
    } while (rooms.has(code));

    const room = {
      code,
      players: [null, null],
      state: freshState()
    };

    room.players[0] = {
      id: socket.id,
      profileId: socket.data.profileId || null,
      name: cleanName(name),
      connected: true
    };

    rooms.set(code, room);
    socket.join(code);

    socket.data.room = code;
    socket.data.player = 0;

    console.log("ROOM CREATED:", code, "PLAYER:", socket.id);

    socket.emit("room:joined", { code, player: 0 });
    emitRoom(room);
  });

  socket.on("room:join", ({ code, name } = {}) => {
    code = String(code || "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 8);

    console.log(
      "JOIN ATTEMPT:",
      code,
      "SOCKET:",
      socket.id,
      "ROOM FOUND:",
      rooms.has(code)
    );

    if (socket.data.room) {
      if (socket.data.room === code) {
        const existing = rooms.get(code);
        const player = socket.data.player;

        if (existing?.players[player]?.id === socket.id) {
          socket.emit("room:joined", { code, player });
          emitRoom(existing);
          return;
        }
      }

      return errorTo(socket, "Leave your current room before joining another.");
    }

    const room = rooms.get(code);

    if (!room) {
      return errorTo(socket, "That room doesn't exist. Check the code and try again.");
    }

    let slot = room.players.findIndex(p =>
      p && p.id === socket.id
    );

    if (slot === -1) {
      slot = room.players.findIndex(p => !p);
    }

    if (slot === -1) {
      slot = room.players.findIndex(p => !p.connected);
    }

    if (slot === -1) {
      return errorTo(socket, "This room already has two players.");
    }

    room.players[slot] = {
      id: socket.id,
      profileId: socket.data.profileId || null,
      name: cleanName(name),
      connected: true
    };

    socket.join(code);
    socket.data.room = code;
    socket.data.player = slot;

    console.log("PLAYER JOINED:", code, "SLOT:", slot);

    socket.emit("room:joined", { code, player: slot });
    emitRoom(room);
  });

  socket.on("game:move", ({ r, c } = {}) => {
    const room = rooms.get(socket.data.room);
    const player = socket.data.player;

    if (!room || player == null) return;

    const s = room.state;

    if (room.players.filter(Boolean).length < 2) {
      return errorTo(socket, "Waiting for the second player.");
    }

    if (s.winner !== null) {
      return errorTo(socket, "The game is over. Start a rematch.");
    }

    if (s.turn !== player) {
      return errorTo(socket, "It's not your turn.");
    }

    if (!Number.isInteger(r) || !Number.isInteger(c)) return;

    if (!legalMoves(s, player).some(p => p.r === r && p.c === c)) {
      return errorTo(socket, "That square isn't a legal move.");
    }

    s.pawns[player] = { r, c };
    s.lastAction = `${room.players[player].name} moved.`;

    if (
      (player === 0 && r === 0) ||
      (player === 1 && r === 8)
    ) {
      s.winner = player;
      s.lastAction = `${room.players[player].name} wins!`;

      if (!s.rewardsPaid) {
        room.players.forEach((pl, i) => {
          if (!pl) return;

          const profile = pl.profileId
            ? getProfile(pl.profileId)
            : null;

          if (!profile) return;

          profile.played += 1;
          profile.coins += i === player ? 50 : 15;

          if (i === player) profile.wins += 1;

          const target = [...io.sockets.sockets.values()]
            .find(sock => sock.data.profileId === pl.profileId);

          if (target) {
            target.emit("profile:update", {
              profile,
              catalog: ITEM_CATALOG
            });
          }
        });

        s.rewardsPaid = true;
      }
    } else {
      s.turn = 1 - player;
    }

    emitRoom(room);
  });

  socket.on("game:wall", ({ r, c, o } = {}) => {
    const room = rooms.get(socket.data.room);
    const player = socket.data.player;

    if (!room || player == null) return;

    const s = room.state;

    if (room.players.filter(Boolean).length < 2) {
      return errorTo(socket, "Waiting for the second player.");
    }

    if (s.winner !== null) {
      return errorTo(socket, "The game is over. Start a rematch.");
    }

    if (s.turn !== player) {
      return errorTo(socket, "It's not your turn.");
    }

    if (s.wallsLeft[player] <= 0) {
      return errorTo(socket, "You have no walls left.");
    }

    const wall = { r, c, o };

    if (!validWall(s, wall)) {
      return errorTo(socket, "That wall placement is invalid or blocks every path.");
    }

    s.walls.push({ ...wall, player });
    s.wallsLeft[player]--;
    s.lastAction = `${room.players[player].name} placed a wall.`;
    s.turn = 1 - player;

    emitRoom(room);
  });

  socket.on("game:rematch", () => {
    const room = rooms.get(socket.data.room);

    if (!room || !room.players[0] || !room.players[1]) return;

    room.state = freshState();
    emitRoom(room);
  });

  socket.on("disconnect", () => {
    console.log("DISCONNECTED:", socket.id);

    const code = socket.data.room;
    const player = socket.data.player;
    const room = rooms.get(code);

    if (!room || player == null) return;

    // Don't mark a replacement connection as disconnected.
    if (room.players[player]?.id !== socket.id) return;

    room.players[player].connected = false;
    emitRoom(room);

    setTimeout(() => {
      const current = rooms.get(code);

      if (
        current &&
        current.players.every(p => !p || !p.connected)
      ) {
        rooms.delete(code);
        console.log("ROOM EXPIRED:", code);
      }
    }, 10 * 60 * 1000);
  });
});

server.listen(PORT, () => {
  console.log(`Blockade Online running on port ${PORT}`);
});
