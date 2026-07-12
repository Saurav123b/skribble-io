const socket = io();

const setupPanel = document.getElementById('setup-panel');
const lobbyPanel = document.getElementById('lobby-panel');
const gamePanel = document.getElementById('game-panel');
const wordPickPanel = document.getElementById('word-pick-panel');
const nameInput = document.getElementById('name-input');
const avatarSelect = document.getElementById('avatar-select');
const roomVisibilitySelect = document.getElementById('room-visibility-select');
const maxPlayersInput = document.getElementById('max-players-input');
const roundsInput = document.getElementById('rounds-input');
const roundTimeInput = document.getElementById('round-time-input');
const wordCountInput = document.getElementById('word-count-input');
const hintCountInput = document.getElementById('hint-count-input');
const wordModeSelect = document.getElementById('word-mode-select');
const hintsEnabledInput = document.getElementById('hints-enabled-input');
const customWordsInput = document.getElementById('custom-words-input');
const spectatorCheckbox = document.getElementById('spectator-checkbox');
const roomIdInput = document.getElementById('room-id-input');
const createRoomBtn = document.getElementById('create-room-btn');
const joinRoomBtn = document.getElementById('join-room-btn');
const startGameBtn = document.getElementById('start-game-btn');
const leaveRoomBtn = document.getElementById('leave-room-btn');
const refreshPublicBtn = document.getElementById('refresh-public-btn');
const publicRoomList = document.getElementById('public-room-list');
const setupError = document.getElementById('setup-error');
const roomIdDisplay = document.getElementById('room-id-display');
const roomTypeDisplay = document.getElementById('room-type-display');
const roomStatus = document.getElementById('room-status');
const playerList = document.getElementById('player-list');
const roundDisplay = document.getElementById('round-display');
const drawerName = document.getElementById('drawer-name');
const wordHint = document.getElementById('word-hint');
const timerDisplay = document.getElementById('timer-display');
const modeDisplay = document.getElementById('mode-display');
const chatLog = document.getElementById('chat-log');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const canvas = document.getElementById('drawing-canvas');
const clearBtn = document.getElementById('clear-btn');
const replayBtn = document.getElementById('replay-btn');
const drawingModeLabel = document.getElementById('drawing-mode-label');
const brushColorInput = document.getElementById('brush-color');
const brushSizeInput = document.getElementById('brush-size');
const wordOptionsContainer = document.getElementById('word-options');
const gameOverPanel = document.getElementById('game-over-panel');
const gameOverList = document.getElementById('game-over-list');
const backToSetupBtn = document.getElementById('back-to-setup-btn');

let roomState = null;
let currentPlayerName = '';
let isDrawing = false;
let isDrawer = false;
let lastPoint = null;
let replaying = false;

const ctx = canvas.getContext('2d');
ctx.strokeStyle = '#222';
ctx.lineWidth = 4;
ctx.lineJoin = 'round';
ctx.lineCap = 'round';

function showPanel(panel) {
  [setupPanel, lobbyPanel, gamePanel, wordPickPanel].forEach((el) => el.classList.add('hidden'));
  panel.classList.remove('hidden');
}

function sanitizeRoomId(value) {
  return value.trim().toUpperCase();
}

function validateName(name) {
  return name.trim().length >= 2;
}

function getRoomSettings() {
  return {
    isPrivate: roomVisibilitySelect.value === 'private',
    maxPlayers: Number(maxPlayersInput.value) || 8,
    maxRounds: Number(roundsInput.value) || 3,
    roundTime: Number(roundTimeInput.value) || 60,
    wordCount: Number(wordCountInput.value) || 1,
    hintCount: Number(hintCountInput.value) || 0,
    wordMode: wordModeSelect.value,
    hintsEnabled: hintsEnabledInput.checked,
    customWords: customWordsInput.value
  };
}

function updateRoomInfo(state) {
  roomState = state;
  roomIdDisplay.textContent = state.id || '-';
  document.getElementById('host-name').textContent = state.hostName || '-';
  roomTypeDisplay.textContent = state.publicRoom ? 'Public' : 'Private';
  roomStatus.textContent = state.state === 'playing' ? 'Playing' : state.state === 'finished' ? 'Finished' : state.state === 'choosing' ? 'Choosing' : 'Lobby';
  roundDisplay.textContent = `${state.round} / ${state.maxRounds}`;
  drawerName.textContent = state.drawerName || '-';
  wordHint.textContent = state.wordHint || '-';
  timerDisplay.textContent = state.timeLeft || 0;
  modeDisplay.textContent = state.settings?.wordMode || 'normal';
  startGameBtn.disabled = state.hostName !== currentPlayerName || state.state !== 'lobby';

  playerList.innerHTML = '';
  state.players.forEach((player) => {
    const li = document.createElement('li');
    li.innerHTML = `<span>${player.avatar} ${player.name}${player.isSpectator ? ' (spectator)' : ''}${player.isDrawer ? ' 🎯' : ''}</span><span>${player.score} pts</span>`;
    playerList.appendChild(li);
  });
}

function addChatMessage(sender, text) {
  const message = document.createElement('div');
  message.className = 'chat-message';
  message.innerHTML = `<strong>${sender}</strong><span>${text}</span>`;
  chatLog.appendChild(message);
  chatLog.scrollTop = chatLog.scrollHeight;
}

function setDrawingEnabled(enabled) {
  isDrawer = enabled;
  drawingModeLabel.textContent = enabled ? 'Drawing mode' : 'Viewer mode';
  canvas.style.pointerEvents = enabled ? 'auto' : 'none';
  clearBtn.disabled = !enabled;
}

function resetCanvas() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

function getCanvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height
  };
}

function drawLine(from, to, color = brushColorInput.value, width = brushSizeInput.value) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
}

canvas.addEventListener('pointerdown', (event) => {
  if (!isDrawer || replaying) return;
  isDrawing = true;
  lastPoint = getCanvasPoint(event);
});

canvas.addEventListener('pointermove', (event) => {
  if (!isDrawing || !isDrawer || replaying) return;
  const point = getCanvasPoint(event);
  drawLine(lastPoint, point, brushColorInput.value, brushSizeInput.value);
  socket.emit('canvas_data', { from: lastPoint, to: point, color: brushColorInput.value, width: brushSizeInput.value });
  lastPoint = point;
});

canvas.addEventListener('pointerup', () => {
  isDrawing = false;
  lastPoint = null;
});

canvas.addEventListener('pointerleave', () => {
  isDrawing = false;
  lastPoint = null;
});

clearBtn.addEventListener('click', () => {
  if (!isDrawer) return;
  resetCanvas();
  socket.emit('clear_canvas');
});

createRoomBtn.addEventListener('click', () => {
  const name = nameInput.value.trim();
  if (!validateName(name)) {
    setupError.textContent = 'Please enter a valid name.';
    return;
  }
  setupError.textContent = '';
  currentPlayerName = name;
  socket.emit('create_room', {
    name,
    avatar: avatarSelect.value,
    settings: getRoomSettings()
  });
});

joinRoomBtn.addEventListener('click', () => {
  const name = nameInput.value.trim();
  const roomId = sanitizeRoomId(roomIdInput.value);
  if (!validateName(name)) {
    setupError.textContent = 'Please enter a valid name.';
    return;
  }
  if (!roomId) {
    setupError.textContent = 'Please enter a room code.';
    return;
  }
  setupError.textContent = '';
  currentPlayerName = name;
  socket.emit('join_room', {
    roomId,
    name,
    avatar: avatarSelect.value,
    spectator: spectatorCheckbox.checked
  });
});

startGameBtn.addEventListener('click', () => {
  socket.emit('start_game');
});

leaveRoomBtn.addEventListener('click', () => {
  window.location.reload();
});

refreshPublicBtn.addEventListener('click', () => {
  requestPublicRooms();
});

chatForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = chatInput.value.trim();
  if (!text) return;
  socket.emit('guess_word', { text });
  chatInput.value = '';
});

replayBtn.addEventListener('click', () => {
  socket.emit('request_replay');
});

backToSetupBtn.addEventListener('click', () => {
  window.location.reload();
});

function requestPublicRooms() {
  socket.emit('list_public_rooms');
}

function renderPublicRooms(rooms) {
  if (!rooms.length) {
    publicRoomList.innerHTML = '<div>No public rooms available.</div>';
    return;
  }
  publicRoomList.innerHTML = rooms
    .map((room) => `
      <button type="button" class="public-room-item" data-room-id="${room.id}">
        <span>${room.id}</span>
        <span>${room.players}/${room.maxPlayers} players</span>
      </button>
    `)
    .join('');
}

publicRoomList.addEventListener('click', (event) => {
  const button = event.target.closest('.public-room-item');
  if (!button) return;
  roomIdInput.value = button.dataset.roomId;
  roomIdInput.focus();
});

function showWordChoices(options) {
  wordOptionsContainer.innerHTML = '';
  options.forEach((option) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'word-option';
    button.textContent = option.label;
    button.addEventListener('click', () => {
      socket.emit('choose_word', { word: option.label });
      showPanel(gamePanel);
    });
    wordOptionsContainer.appendChild(button);
  });
  showPanel(wordPickPanel);
}

socket.on('room_update', (state) => {
  updateRoomInfo(state);
  showPanel(lobbyPanel);
  if (state.state === 'playing' || state.state === 'finished') {
    showPanel(gamePanel);
  }
});

socket.on('public_rooms', (rooms) => {
  renderPublicRooms(rooms);
});

socket.on('join_error', ({ message }) => {
  setupError.textContent = message;
});

socket.on('start_failed', ({ message }) => {
  addChatMessage('System', message);
});

socket.on('pick_word', ({ options }) => {
  showWordChoices(options);
});

socket.on('round_started', ({ wordHint: hint, drawerName: drawer, timeLeft, wordMode }) => {
  wordHint.textContent = hint;
  drawerName.textContent = drawer;
  timerDisplay.textContent = timeLeft || timerDisplay.textContent;
  modeDisplay.textContent = wordMode || modeDisplay.textContent;
  setDrawingEnabled(false);
  resetCanvas();
  showPanel(gamePanel);
});

socket.on('you_are_drawing', ({ word }) => {
  setDrawingEnabled(true);
  addChatMessage('System', `You are drawing the chosen word.`);
});

socket.on('chat_message', ({ sender, text }) => {
  addChatMessage(sender, text);
});

socket.on('correct_guess', ({ guesser, word }) => {
  addChatMessage('System', `${guesser} guessed the word “${word}”.`);
  setDrawingEnabled(false);
});

socket.on('hint_update', ({ wordHint: hint }) => {
  wordHint.textContent = hint;
});

socket.on('timer_update', ({ timeLeft }) => {
  timerDisplay.textContent = timeLeft;
});

socket.on('round_ended', ({ reason, word }) => {
  addChatMessage('System', `Round ended (${reason}). Word was “${word}”.`);
  setDrawingEnabled(false);
});

socket.on('game_over', ({ players }) => {
  gameOverList.innerHTML = players
    .sort((a, b) => b.score - a.score)
    .map((player) => `<li>${player.name}: ${player.score} pts</li>`)
    .join('');
  showPanel(gameOverPanel);
});

socket.on('canvas_data', ({ from, to, color, width }) => {
  drawLine(from, to, color, width);
});

socket.on('clear_canvas', () => {
  resetCanvas();
});

socket.on('drawing_replay', ({ history }) => {
  replaying = true;
  resetCanvas();
  let index = 0;
  const replayInterval = setInterval(() => {
    if (index >= history.length) {
      clearInterval(replayInterval);
      replaying = false;
      return;
    }
    const stroke = history[index++];
    drawLine(stroke.from, stroke.to, stroke.color, stroke.width);
  }, 20);
});

requestPublicRooms();
