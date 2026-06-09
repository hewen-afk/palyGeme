const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;

const words = [
  "太阳", "飞机", "恐龙", "冰淇淋", "机器人",
  "篮球", "雨伞", "长颈鹿", "城堡", "潜水艇",
  "蛋糕", "火山", "猫头鹰", "吉他", "宇航员",
  "西瓜", "电风扇", "自行车", "汉堡", "彩虹"
];

const rooms = new Map();

function createRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";

  do {
    code = "";
    for (let i = 0; i < 4; i += 1) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
  } while (rooms.has(code));

  return code;
}

function pickWord() {
  return words[Math.floor(Math.random() * words.length)];
}

function json(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(data));
}

function text(response, statusCode, value, contentType = "text/plain; charset=utf-8") {
  response.writeHead(statusCode, {
    "Content-Type": contentType
  });
  response.end(value);
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let raw = "";
    request.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) {
        reject(new Error("请求体过大"));
      }
    });
    request.on("end", () => {
      if (!raw) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(new Error("JSON 格式无效"));
      }
    });
    request.on("error", reject);
  });
}

function ensurePlayer(room, clientId, playerName) {
  let player = room.players.find((entry) => entry.id === clientId);
  if (!player) {
    player = {
      id: clientId,
      name: playerName || "玩家",
      role: null
    };
    room.players.push(player);
  } else if (playerName) {
    player.name = playerName;
  }
  return player;
}

function getRoom(code) {
  const room = rooms.get(code);
  if (!room) {
    throw new Error("房间不存在");
  }
  return room;
}

function requirePlayer(room, clientId) {
  const player = room.players.find((entry) => entry.id === clientId);
  if (!player) {
    throw new Error("你还不在这个房间里");
  }
  return player;
}

function sanitizeRoom(room, clientId) {
  return {
    code: room.code,
    round: room.round,
    score: room.score,
    timeLeft: room.timeLeft,
    isRoundActive: room.isRoundActive,
    players: room.players,
    strokes: room.strokes,
    guesses: room.guesses,
    message: room.message,
    word: room.drawerId === clientId ? room.word : ""
  };
}

function setMessage(room, message) {
  room.message = message;
}

function stopTimer(room) {
  if (room.timer) {
    clearInterval(room.timer);
    room.timer = null;
  }
}

function startTimer(room) {
  stopTimer(room);
  room.timer = setInterval(() => {
    room.timeLeft -= 1;
    if (room.timeLeft <= 0) {
      room.timeLeft = 0;
      room.isRoundActive = false;
      setMessage(room, `时间到，答案是“${room.word}”。`);
      stopTimer(room);
    }
  }, 1000);
}

function serveFile(response, filePath) {
  const absolutePath = path.join(ROOT, filePath);
  if (!absolutePath.startsWith(ROOT)) {
    text(response, 403, "Forbidden");
    return;
  }

  fs.readFile(absolutePath, (error, content) => {
    if (error) {
      text(response, 404, "Not Found");
      return;
    }

    const ext = path.extname(filePath);
    const typeMap = {
      ".html": "text/html; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".js": "application/javascript; charset=utf-8"
    };

    text(response, 200, content, typeMap[ext] || "application/octet-stream");
  });
}

async function handleApi(request, response, pathname, searchParams) {
  try {
    if (request.method === "POST" && pathname === "/api/rooms") {
      const body = await readBody(request);
      const code = createRoomCode();
      const room = {
        code,
        round: 1,
        score: 0,
        timeLeft: 60,
        isRoundActive: false,
        players: [],
        strokes: [],
        guesses: [],
        drawerId: null,
        word: "",
        timer: null,
        message: "房间已创建，先分配角色再开始。"
      };

      ensurePlayer(room, body.clientId, body.playerName);
      rooms.set(code, room);
      json(response, 200, { room: sanitizeRoom(room, body.clientId) });
      return;
    }

    const roomMatch = pathname.match(/^\/api\/rooms\/([A-Z0-9]{4})(?:\/([a-z]+))?$/);
    if (!roomMatch) {
      json(response, 404, { error: "接口不存在" });
      return;
    }

    const code = roomMatch[1];
    const action = roomMatch[2] || "";
    const room = getRoom(code);

    if (request.method === "GET" && !action) {
      const clientId = searchParams.get("clientId") || "";
      json(response, 200, { room: sanitizeRoom(room, clientId) });
      return;
    }

    const body = await readBody(request);

    if (request.method === "POST" && action === "join") {
      ensurePlayer(room, body.clientId, body.playerName);
      setMessage(room, `${body.playerName || "玩家"} 已加入房间。`);
      json(response, 200, { room: sanitizeRoom(room, body.clientId) });
      return;
    }

    if (request.method === "POST" && action === "profile") {
      ensurePlayer(room, body.clientId, body.playerName);
      setMessage(room, "昵称已同步。");
      json(response, 200, { room: sanitizeRoom(room, body.clientId) });
      return;
    }

    const player = requirePlayer(room, body.clientId);

    if (request.method === "POST" && action === "role") {
      if (!["drawer", "guesser"].includes(body.role)) {
        throw new Error("角色无效");
      }

      if (body.role === "drawer") {
        room.players.forEach((entry) => {
          if (entry.role === "drawer") {
            entry.role = null;
          }
        });
        room.drawerId = player.id;
      }

      if (body.role === "guesser") {
        room.players.forEach((entry) => {
          if (entry.role === "guesser" && entry.id !== player.id) {
            entry.role = null;
          }
        });
      }

      player.role = body.role;
      setMessage(room, `${player.name} 现在是${body.role === "drawer" ? "作画者" : "猜词者"}。`);
      json(response, 200, { room: sanitizeRoom(room, body.clientId) });
      return;
    }

    if (request.method === "POST" && action === "start") {
      if (player.role !== "drawer") {
        throw new Error("只有作画者可以开始回合");
      }

      room.round += room.word ? 1 : 0;
      room.timeLeft = Number(body.roundTime) || 60;
      room.isRoundActive = true;
      room.word = pickWord();
      room.strokes = [];
      room.guesses = [];
      room.drawerId = player.id;
      setMessage(room, `${player.name} 开始了第 ${room.round} 回合。`);
      startTimer(room);
      json(response, 200, { room: sanitizeRoom(room, body.clientId) });
      return;
    }

    if (request.method === "POST" && action === "end") {
      if (player.role !== "drawer") {
        throw new Error("只有作画者可以结束回合");
      }

      room.isRoundActive = false;
      stopTimer(room);
      setMessage(room, `回合结束，答案是“${room.word}”。`);
      json(response, 200, { room: sanitizeRoom(room, body.clientId) });
      return;
    }

    if (request.method === "POST" && action === "word") {
      if (player.role !== "drawer") {
        throw new Error("只有作画者可以换词");
      }

      room.word = pickWord();
      setMessage(room, `${player.name} 换了一个新词。`);
      json(response, 200, { room: sanitizeRoom(room, body.clientId) });
      return;
    }

    if (request.method === "POST" && action === "clear") {
      if (player.role !== "drawer") {
        throw new Error("只有作画者可以清空画布");
      }

      room.strokes = [];
      setMessage(room, `${player.name} 清空了画布。`);
      json(response, 200, { room: sanitizeRoom(room, body.clientId) });
      return;
    }

    if (request.method === "POST" && action === "stroke") {
      if (player.role !== "drawer") {
        throw new Error("只有作画者可以作画");
      }

      if (!room.isRoundActive) {
        throw new Error("当前回合还没有开始");
      }

      const stroke = {
        from: body.stroke.from,
        to: body.stroke.to,
        size: body.stroke.size,
        color: body.stroke.color
      };

      room.strokes.push(stroke);
      json(response, 200, {
        room: sanitizeRoom(room, body.clientId),
        stroke
      });
      return;
    }

    if (request.method === "POST" && action === "guess") {
      if (!room.isRoundActive) {
        throw new Error("当前没有进行中的回合");
      }

      const textValue = String(body.text || "").trim();
      if (!textValue) {
        throw new Error("猜测不能为空");
      }

      room.guesses.push({
        playerId: player.id,
        playerName: player.name,
        text: textValue
      });

      if (normalizeText(textValue) === normalizeText(room.word)) {
        room.score += 1;
        room.isRoundActive = false;
        stopTimer(room);
        setMessage(room, `${player.name} 猜对了，答案就是“${room.word}”。`);
      } else {
        setMessage(room, `${player.name} 提交了新猜测。`);
      }

      json(response, 200, { room: sanitizeRoom(room, body.clientId) });
      return;
    }

    json(response, 404, { error: "接口不存在" });
  } catch (error) {
    json(response, 400, { error: error.message || "请求失败" });
  }
}

function normalizeText(value) {
  return String(value).trim().replace(/\s+/g, "").toLowerCase();
}

const server = http.createServer((request, response) => {
  const parsed = new URL(request.url, `http://${request.headers.host}`);
  const pathname = parsed.pathname;

  if (pathname.startsWith("/api/")) {
    handleApi(request, response, pathname, parsed.searchParams);
    return;
  }

  if (pathname === "/" || pathname === "/index.html") {
    serveFile(response, "index.html");
    return;
  }

  if (pathname === "/styles.css") {
    serveFile(response, "styles.css");
    return;
  }

  if (pathname === "/script.js") {
    serveFile(response, "script.js");
    return;
  }

  text(response, 404, "Not Found");
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
