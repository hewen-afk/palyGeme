const roomCodeLabel = document.getElementById("roomCodeLabel");
const roundLabel = document.getElementById("roundLabel");
const timerLabel = document.getElementById("timerLabel");
const scoreLabel = document.getElementById("scoreLabel");
const wordCard = document.getElementById("wordCard");
const messageBox = document.getElementById("messageBox");
const guessHistory = document.getElementById("guessHistory");
const playersList = document.getElementById("playersList");

const playerNameInput = document.getElementById("playerName");
const roomCodeInput = document.getElementById("roomCodeInput");
const roleSelect = document.getElementById("roleSelect");
const roundTimeSelect = document.getElementById("roundTime");
const guessInput = document.getElementById("guessInput");
const brushSizeInput = document.getElementById("brushSize");

const createRoomBtn = document.getElementById("createRoomBtn");
const joinRoomBtn = document.getElementById("joinRoomBtn");
const claimRoleBtn = document.getElementById("claimRoleBtn");
const syncNameBtn = document.getElementById("syncNameBtn");
const startRoundBtn = document.getElementById("startRoundBtn");
const nextWordBtn = document.getElementById("nextWordBtn");
const clearCanvasBtn = document.getElementById("clearCanvasBtn");
const endRoundBtn = document.getElementById("endRoundBtn");
const toggleWordBtn = document.getElementById("toggleWordBtn");
const submitGuessBtn = document.getElementById("submitGuessBtn");

const canvas = document.getElementById("drawingBoard");
const ctx = canvas.getContext("2d");

const clientId = loadClientId();
let state = null;
let pollTimer = null;
let isDrawing = false;
let wordVisible = false;
let lastStrokePoint = null;

function loadClientId() {
  const existing = window.localStorage.getItem("draw-guess-client-id");
  if (existing) {
    return existing;
  }

  const value = `player-${Math.random().toString(36).slice(2, 10)}`;
  window.localStorage.setItem("draw-guess-client-id", value);
  return value;
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    headers: {
      "Content-Type": "application/json"
    },
    ...options
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "请求失败");
  }

  return data;
}

function setMessage(text) {
  messageBox.textContent = text;
}

function clearBoard() {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function normalize(text) {
  return text.trim().replace(/\s+/g, "").toLowerCase();
}

function drawStrokeSegment(stroke) {
  ctx.beginPath();
  ctx.lineWidth = stroke.size;
  ctx.lineCap = "round";
  ctx.strokeStyle = stroke.color || "#111827";
  ctx.moveTo(stroke.from.x, stroke.from.y);
  ctx.lineTo(stroke.to.x, stroke.to.y);
  ctx.stroke();
  ctx.closePath();
}

function redrawBoard(strokes = []) {
  clearBoard();
  strokes.forEach(drawStrokeSegment);
}

function renderWord() {
  if (!state) {
    wordCard.textContent = "加入房间后等待作画者开局";
    wordCard.classList.add("hidden-word");
    return;
  }

  const me = state.players.find((player) => player.id === clientId);
  const amDrawer = me && me.role === "drawer";
  const canSeeWord = amDrawer && wordVisible;
  const text = amDrawer ? (state.word || "等待开始回合") : "这是保密词语，只有作画者可见";

  wordCard.textContent = text;
  wordCard.classList.toggle("hidden-word", !canSeeWord);
  toggleWordBtn.textContent = canSeeWord ? "隐藏词语" : "显示词语";
}

function renderPlayers() {
  playersList.innerHTML = "";

  if (!state || state.players.length === 0) {
    const item = document.createElement("li");
    item.textContent = "房间里还没有玩家";
    playersList.appendChild(item);
    return;
  }

  state.players.forEach((player) => {
    const item = document.createElement("li");
    const roleText = player.role === "drawer" ? "作画者" : player.role === "guesser" ? "猜词者" : "未分配";
    const suffix = player.id === clientId ? "（你）" : "";
    item.textContent = `${player.name}${suffix} - ${roleText}`;
    playersList.appendChild(item);
  });
}

function renderGuesses() {
  guessHistory.innerHTML = "";

  if (!state) {
    return;
  }

  [...state.guesses].reverse().forEach((entry) => {
    const item = document.createElement("li");
    item.textContent = `${entry.playerName}：${entry.text}`;
    guessHistory.appendChild(item);
  });
}

function renderStatus() {
  roomCodeLabel.textContent = state ? state.code : "未加入";
  roundLabel.textContent = `第 ${state ? state.round : 1} 回合`;
  timerLabel.textContent = `${state ? state.timeLeft : 60}s`;
  scoreLabel.textContent = String(state ? state.score : 0);
}

function renderAll() {
  renderStatus();
  renderPlayers();
  renderGuesses();
  renderWord();

  if (state) {
    redrawBoard(state.strokes);
    setMessage(state.message || "房间已同步。");
  }
}

async function refreshState() {
  if (!state) {
    return;
  }

  try {
    const data = await request(`/api/rooms/${state.code}?clientId=${encodeURIComponent(clientId)}`);
    state = data.room;
    renderAll();
  } catch (error) {
    setMessage(error.message);
  }
}

function startPolling() {
  if (pollTimer) {
    window.clearInterval(pollTimer);
  }

  pollTimer = window.setInterval(refreshState, 1000);
}

async function createRoom() {
  try {
    const data = await request("/api/rooms", {
      method: "POST",
      body: JSON.stringify({
        clientId,
        playerName: playerNameInput.value.trim() || "玩家"
      })
    });

    state = data.room;
    roomCodeInput.value = state.code;
    wordVisible = false;
    startPolling();
    renderAll();
  } catch (error) {
    setMessage(error.message);
  }
}

async function joinRoom() {
  const code = roomCodeInput.value.trim().toUpperCase();
  if (!code) {
    setMessage("先输入房间号。");
    return;
  }

  try {
    const data = await request(`/api/rooms/${code}/join`, {
      method: "POST",
      body: JSON.stringify({
        clientId,
        playerName: playerNameInput.value.trim() || "玩家"
      })
    });

    state = data.room;
    wordVisible = false;
    startPolling();
    renderAll();
  } catch (error) {
    setMessage(error.message);
  }
}

async function syncProfile() {
  if (!state) {
    setMessage("先加入房间。");
    return;
  }

  try {
    const data = await request(`/api/rooms/${state.code}/profile`, {
      method: "POST",
      body: JSON.stringify({
        clientId,
        playerName: playerNameInput.value.trim() || "玩家"
      })
    });

    state = data.room;
    renderAll();
  } catch (error) {
    setMessage(error.message);
  }
}

async function claimRole() {
  if (!state) {
    setMessage("先加入房间。");
    return;
  }

  try {
    const data = await request(`/api/rooms/${state.code}/role`, {
      method: "POST",
      body: JSON.stringify({
        clientId,
        role: roleSelect.value
      })
    });

    state = data.room;
    renderAll();
  } catch (error) {
    setMessage(error.message);
  }
}

async function startRound() {
  if (!state) {
    setMessage("先加入房间。");
    return;
  }

  try {
    const data = await request(`/api/rooms/${state.code}/start`, {
      method: "POST",
      body: JSON.stringify({
        clientId,
        roundTime: Number(roundTimeSelect.value)
      })
    });

    state = data.room;
    wordVisible = false;
    renderAll();
  } catch (error) {
    setMessage(error.message);
  }
}

async function endRound() {
  if (!state) {
    setMessage("先加入房间。");
    return;
  }

  try {
    const data = await request(`/api/rooms/${state.code}/end`, {
      method: "POST",
      body: JSON.stringify({ clientId })
    });

    state = data.room;
    renderAll();
  } catch (error) {
    setMessage(error.message);
  }
}

async function nextWord() {
  if (!state) {
    setMessage("先加入房间。");
    return;
  }

  try {
    const data = await request(`/api/rooms/${state.code}/word`, {
      method: "POST",
      body: JSON.stringify({ clientId })
    });

    state = data.room;
    renderAll();
  } catch (error) {
    setMessage(error.message);
  }
}

async function clearCanvasRemote() {
  if (!state) {
    setMessage("先加入房间。");
    return;
  }

  try {
    const data = await request(`/api/rooms/${state.code}/clear`, {
      method: "POST",
      body: JSON.stringify({ clientId })
    });

    state = data.room;
    renderAll();
  } catch (error) {
    setMessage(error.message);
  }
}

async function submitGuess() {
  if (!state) {
    setMessage("先加入房间。");
    return;
  }

  const text = guessInput.value.trim();
  if (!text) {
    setMessage("先输入你的猜测。");
    return;
  }

  try {
    const data = await request(`/api/rooms/${state.code}/guess`, {
      method: "POST",
      body: JSON.stringify({
        clientId,
        text
      })
    });

    guessInput.value = "";
    state = data.room;
    renderAll();
  } catch (error) {
    setMessage(error.message);
  }
}

function getPoint(event) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const clientX = event.touches ? event.touches[0].clientX : event.clientX;
  const clientY = event.touches ? event.touches[0].clientY : event.clientY;

  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY
  };
}

function canDraw() {
  if (!state) {
    return false;
  }

  const me = state.players.find((player) => player.id === clientId);
  return Boolean(me && me.role === "drawer" && state.isRoundActive);
}

function startDrawing(event) {
  if (!canDraw()) {
    return;
  }

  isDrawing = true;
  lastStrokePoint = getPoint(event);
}

async function sendStroke(from, to) {
  if (!state) {
    return;
  }

  try {
    const data = await request(`/api/rooms/${state.code}/stroke`, {
      method: "POST",
      body: JSON.stringify({
        clientId,
        stroke: {
          from,
          to,
          size: Number(brushSizeInput.value),
          color: "#111827"
        }
      })
    });

    state = data.room;
    drawStrokeSegment(data.stroke);
  } catch (error) {
    setMessage(error.message);
  }
}

function draw(event) {
  if (!isDrawing || !lastStrokePoint) {
    return;
  }

  const point = getPoint(event);
  const stroke = {
    from: lastStrokePoint,
    to: point,
    size: Number(brushSizeInput.value),
    color: "#111827"
  };

  drawStrokeSegment(stroke);
  sendStroke(lastStrokePoint, point);
  lastStrokePoint = point;
}

function stopDrawing() {
  isDrawing = false;
  lastStrokePoint = null;
}

createRoomBtn.addEventListener("click", createRoom);
joinRoomBtn.addEventListener("click", joinRoom);
claimRoleBtn.addEventListener("click", claimRole);
syncNameBtn.addEventListener("click", syncProfile);
startRoundBtn.addEventListener("click", startRound);
endRoundBtn.addEventListener("click", endRound);
nextWordBtn.addEventListener("click", nextWord);
clearCanvasBtn.addEventListener("click", clearCanvasRemote);
toggleWordBtn.addEventListener("click", () => {
  wordVisible = !wordVisible;
  renderWord();
});
submitGuessBtn.addEventListener("click", submitGuess);
guessInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    submitGuess();
  }
});

canvas.addEventListener("mousedown", startDrawing);
canvas.addEventListener("mousemove", draw);
canvas.addEventListener("mouseup", stopDrawing);
canvas.addEventListener("mouseleave", stopDrawing);
canvas.addEventListener("touchstart", (event) => {
  event.preventDefault();
  startDrawing(event);
}, { passive: false });
canvas.addEventListener("touchmove", (event) => {
  event.preventDefault();
  draw(event);
}, { passive: false });
canvas.addEventListener("touchend", stopDrawing);

clearBoard();
renderWord();
renderPlayers();
