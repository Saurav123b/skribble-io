const fs = require('fs');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;
const WORDS_FILE = path.join(__dirname, 'data', 'words.json');

function loadWordDatabase() {
  try {
    return JSON.parse(fs.readFileSync(WORDS_FILE, 'utf8'));
  } catch {
    return [
      'apple', 'guitar', 'castle', 'rocket', 'sunflower', 'mountain',
      'pizza', 'zebra', 'computer', 'dragon', 'camera', 'bicycle', 'forest',
      'piano', 'coffee', 'spaceship', 'elephant', 'rainbow', 'balloon', 'bridge'
    ];
  }
}

function saveWordDatabase(words) {
  try {
    fs.writeFileSync(WORDS_FILE, JSON.stringify(words, null, 2), 'utf8');
  } catch (error) {
    console.error('Unable to save word database:', error);
  }
}

const wordDatabase = loadWordDatabase();
const rooms = {};

function pickRandomWords(pool, count) {
  const copy = [...pool];
  const result = [];
  while (result.length < count && copy.length > 0) {
    const index = Math.floor(Math.random() * copy.length);
    result.push(copy.splice(index, 1)[0]);
  }
  return result;
}

function sanitizeWords(input) {
  return Array.from(new Set(
    input
      .split(/[\n,;]+/)
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w.length > 1)
  ));
}

function generateRoomId() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 5; i += 1) {
    id += letters[Math.floor(Math.random() * letters.length)];
  }
  return id;
}

function getPublicRooms() {
  return Object.values(rooms)
    .filter((room) => !room.settings.isPrivate)
    .map((room) => ({
      id: room.id,
      players: room.players.length,
      maxPlayers: room.settings.maxPlayers,
      rounds: room.settings.maxRounds
    }));
}

class GameRoom {
  constructor(hostName, hostSocketId, settings) {
    this.id = generateRoomId();
    this.hostId = hostSocketId;
    this.hostName = hostName;
    this.players = [];
    this.drawerIndex = 0;
    this.round = 0;
    this.state = 'lobby';
    this.word = '';
    this.wordOptions = [];
    this.currentHint = '';
    this.revealedLetters = [];
    this.timeLeft = 0;
    this.drawingHistory = [];
    this.chat = [];
    this.tickTimer = null;
    this.hintTimer = null;
    this.settings = {
      maxPlayers: Math.min(Math.max(settings.maxPlayers || 8, 2), 20),
      maxRounds: Math.min(Math.max(settings.maxRounds || 3, 2), 10),
      roundTime: Math.min(Math.max(settings.roundTime || 60, 15), 240),
      wordCount: Math.min(Math.max(settings.wordCount || 1, 1), 5),
      hintCount: Math.min(Math.max(settings.hintCount || 1, 0), 5),
      hintsEnabled: settings.hintsEnabled !== false,
      wordMode: ['normal', 'hidden', 'combination'].includes(settings.wordMode) ? settings.wordMode : 'normal',
      isPrivate: settings.isPrivate === true,
      customWords: settings.customWords || []
    };
    this.addPlayer(hostName, hostSocketId, settings.avatar || '🎨', false);
  }

  addPlayer(name, socketId, avatar = '🙂', spectator = false) {
    if (this.players.length >= this.settings.maxPlayers && !spectator) {
      return null;
    }
    const player = {
      id: socketId,
      name,
      avatar,
      score: 0,
      isDrawer: false,
      isSpectator: spectator
    };
    this.players.push(player);
    return player;
  }

  removePlayer(socketId) {
    this.players = this.players.filter((player) => player.id !== socketId);
    if (this.drawerIndex >= this.players.length) {
      this.drawerIndex = 0;
    }
  }

  getState() {
    return {
      id: this.id,
      hostName: this.hostName,
      players: this.players.map((player) => ({
        name: player.name,
        avatar: player.avatar,
        score: player.score,
        isDrawer: player.isDrawer,
        isSpectator: player.isSpectator
      })),
      round: this.round,
      maxRounds: this.settings.maxRounds,
      state: this.state,
      wordHint: this.currentHint,
      drawerName: this.players.find((player) => player.isDrawer)?.name || '',
      drawerAvatar: this.players.find((player) => player.isDrawer)?.avatar || '',
      settings: this.settings,
      timeLeft: this.timeLeft,
      publicRoom: !this.settings.isPrivate
    };
  }

  getPublicSummary() {
    return {
      id: this.id,
      players: this.players.length,
      maxPlayers: this.settings.maxPlayers,
      rounds: this.settings.maxRounds
    };
  }

  resetRoundState() {
    this.word = '';
    this.wordOptions = [];
    this.currentHint = '';
    this.revealedLetters = [];
    this.timeLeft = 0;
    this.drawingHistory = [];
    this.stopTimers();
  }

  chooseDrawer() {
    this.players.forEach((player) => (player.isDrawer = false));
    const drawer = this.players[this.drawerIndex];
    if (drawer) {
      drawer.isDrawer = true;
      this.drawerIndex = (this.drawerIndex + 1) % this.players.length;
      return drawer;
    }
    return null;
  }

  prepareWordOptions() {
    const pool = [...wordDatabase, ...this.settings.customWords];
    this.wordOptions = pickRandomWords(pool, this.settings.wordCount);
    if (this.wordOptions.length === 0) {
      this.wordOptions = ['mystery'];
    }
  }

  setSelectedWord(word) {
    this.word = word;
    this.currentHint = '';
    this.revealedLetters = this.word.split('').map((char) => char === ' ');
    this.revealInitialLetters();
    this.currentHint = this.buildHint();
  }

  revealInitialLetters() {
    if (!this.settings.hintsEnabled || this.settings.hintCount === 0) {
      return;
    }

    const indexes = this.word
      .split('')
      .map((char, index) => ({ char, index }))
      .filter((entry) => entry.char !== ' ');

    if (this.settings.wordMode === 'normal') {
      const boundaryIndexes = indexes.filter((entry) => {
        const prev = this.word[entry.index - 1];
        const next = this.word[entry.index + 1];
        return entry.index === 0 || entry.index === this.word.length - 1 || prev === ' ' || next === ' ';
      }).map((entry) => entry.index);
      boundaryIndexes.slice(0, this.settings.hintCount).forEach((index) => {
        this.revealedLetters[index] = true;
      });
    }

    if (['combination', 'hidden'].includes(this.settings.wordMode)) {
      const entries = indexes.map((entry) => entry.index);
      const shuffled = entries.sort(() => Math.random() - 0.5);
      shuffled.slice(0, this.settings.hintCount).forEach((index) => {
        this.revealedLetters[index] = true;
      });
    }
  }

  buildHint() {
    return this.word
      .split('')
      .map((char, index) => {
        if (char === ' ') return ' ';
        if (this.revealedLetters[index]) return char;
        return '_';
      })
      .join('');
  }

  revealNextLetter() {
    const candidates = this.word
      .split('')
      .map((char, index) => ({ char, index }))
      .filter((entry) => entry.char !== ' ' && !this.revealedLetters[entry.index]);
    if (candidates.length === 0) return;
    const next = candidates[Math.floor(Math.random() * candidates.length)];
    this.revealedLetters[next.index] = true;
    this.currentHint = this.buildHint();
  }

  stopTimers() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.hintTimer) {
      clearInterval(this.hintTimer);
      this.hintTimer = null;
    }
  }

  startHintTimer(io) {
    if (!this.settings.hintsEnabled || this.settings.wordMode === 'normal') return;
    this.hintTimer = setInterval(() => {
      this.revealNextLetter();
      io.to(this.id).emit('hint_update', { wordHint: this.currentHint });
      if (this.word.split('').every((char, idx) => char === ' ' || this.revealedLetters[idx])) {
        clearInterval(this.hintTimer);
        this.hintTimer = null;
      }
    }, 8000);
  }

  startTimer(io) {
    this.timeLeft = this.settings.roundTime;
    io.to(this.id).emit('timer_update', { timeLeft: this.timeLeft });
    this.tickTimer = setInterval(() => {
      this.timeLeft -= 1;
      io.to(this.id).emit('timer_update', { timeLeft: this.timeLeft });
      if (this.timeLeft <= 0) {
        clearInterval(this.tickTimer);
        this.tickTimer = null;
        this.endRound(io, 'time');
      }
    }, 1000);
  }

  addChat(message) {
    this.chat.push(message);
    if (this.chat.length > 100) {
      this.chat.shift();
    }
  }

  recordStroke(stroke) {
    this.drawingHistory.push(stroke);
  }

  startRound(io) {
    if (this.players.filter((player) => !player.isSpectator).length < 2) return;
    this.resetRoundState();
    this.round += 1;
    this.prepareWordOptions();
    this.state = 'choosing';
    const drawer = this.chooseDrawer();
    io.to(this.id).emit('room_update', this.getState());
    if (drawer) {
      const candidates = this.wordOptions.map((word) => ({ label: word, length: word.length }));
      io.to(drawer.id).emit('pick_word', {
        options: candidates,
        wordMode: this.settings.wordMode,
        hintCount: this.settings.hintCount,
        round: this.round,
        maxRounds: this.settings.maxRounds
      });
    }
  }

  chooseWord(io, socketId, chosenWord) {
    const drawer = this.players.find((player) => player.id === socketId && player.isDrawer);
    if (!drawer || !this.wordOptions.includes(chosenWord)) return;
    this.setSelectedWord(chosenWord);
    this.state = 'playing';
    this.startTimer(io);
    this.startHintTimer(io);
    io.to(this.id).emit('round_started', {
      wordHint: this.currentHint,
      drawerName: drawer.name,
      drawerAvatar: drawer.avatar,
      round: this.round,
      maxRounds: this.settings.maxRounds,
      timeLeft: this.timeLeft,
      wordMode: this.settings.wordMode
    });
    io.to(drawer.id).emit('you_are_drawing', { word: this.word });
  }

  endRound(io, reason) {
    this.stopTimers();
    io.to(this.id).emit('round_ended', {
      reason,
      word: this.word,
      scores: this.players.map((player) => ({ name: player.name, avatar: player.avatar, score: player.score }))
    });
    if (this.round >= this.settings.maxRounds) {
      this.endGame(io);
      return;
    }
    setTimeout(() => this.startRound(io), 3000);
  }

  endGame(io) {
    this.state = 'finished';
    io.to(this.id).emit('game_over', {
      players: this.players.map((player) => ({ name: player.name, avatar: player.avatar, score: player.score }))
    });
    io.to(this.id).emit('room_update', this.getState());
  }
}

app.use(express.static(path.join(__dirname, 'public')));

io.on('connection', (socket) => {
  let activeRoomId = null;
  let activeName = '';
  let activeAvatar = '🙂';
  let activeSpectator = false;

  const emitRoomUpdate = (room) => {
    io.to(room.id).emit('room_update', room.getState());
  };

  socket.on('list_public_rooms', () => {
    socket.emit('public_rooms', getPublicRooms());
  });

  socket.on('create_room', ({ name, avatar, settings }) => {
    activeName = name;
    activeAvatar = avatar || '🎨';
    const room = new GameRoom(name, socket.id, settings || {});
    if (settings?.customWords) {
      const customWords = sanitizeWords(settings.customWords);
      room.settings.customWords = customWords;
      customWords.forEach((word) => {
        if (!wordDatabase.includes(word)) {
          wordDatabase.push(word);
        }
      });
      saveWordDatabase(wordDatabase);
    }
    rooms[room.id] = room;
    activeRoomId = room.id;
    socket.join(room.id);
    emitRoomUpdate(room);
  });

  socket.on('join_room', ({ roomId, name, avatar, spectator }) => {
    const room = rooms[roomId];
    if (!room) {
      socket.emit('join_error', { message: 'Room not found.' });
      return;
    }
    activeName = name;
    activeAvatar = avatar || '🙂';
    activeSpectator = Boolean(spectator);
    const player = room.addPlayer(name, socket.id, activeAvatar, activeSpectator);
    if (!player) {
      socket.emit('join_error', { message: 'Room is full or you cannot join as a player.' });
      return;
    }
    activeRoomId = room.id;
    socket.join(room.id);
    emitRoomUpdate(room);
    room.addChat({ sender: 'System', text: `${name} joined the room.` });
    io.to(room.id).emit('chat_message', { sender: 'System', text: `${name} joined the room.` });
  });

  socket.on('start_game', () => {
    const room = rooms[activeRoomId];
    if (!room) return;
    if (room.players.filter((player) => !player.isSpectator).length < 2) {
      socket.emit('start_failed', { message: 'At least two players are required to start.' });
      return;
    }
    if (room.state === 'playing' || room.state === 'choosing') return;
    room.startRound(io);
  });

  socket.on('choose_word', ({ word }) => {
    const room = rooms[activeRoomId];
    if (!room) return;
    room.chooseWord(io, socket.id, word);
  });

  socket.on('guess_word', ({ text }) => {
    const room = rooms[activeRoomId];
    if (!room || room.state !== 'playing') return;
    const player = room.players.find((p) => p.id === socket.id);
    if (!player || player.isDrawer || player.isSpectator) return;
    const guess = text.trim();
    room.addChat({ sender: player.name, text: guess });
    io.to(room.id).emit('chat_message', { sender: player.name, text: guess });
    if (guess.toLowerCase() === room.word.toLowerCase()) {
      player.score += 20;
      const drawer = room.players.find((p) => p.isDrawer);
      if (drawer) drawer.score += 10;
      io.to(room.id).emit('correct_guess', {
        guesser: player.name,
        word: room.word,
        scores: room.players.map((player) => ({ name: player.name, avatar: player.avatar, score: player.score }))
      });
      room.endRound(io, 'guess');
    }
  });

  socket.on('canvas_data', (stroke) => {
    const room = rooms[activeRoomId];
    if (!room || room.state !== 'playing') return;
    const player = room.players.find((p) => p.id === socket.id);
    if (!player || !player.isDrawer) return;
    room.recordStroke(stroke);
    io.to(room.id).emit('canvas_data', stroke);
  });

  socket.on('clear_canvas', () => {
    const room = rooms[activeRoomId];
    if (!room) return;
    const player = room.players.find((p) => p.id === socket.id);
    if (!player || !player.isDrawer) return;
    room.drawingHistory = [];
    io.to(room.id).emit('clear_canvas');
  });

  socket.on('request_replay', () => {
    const room = rooms[activeRoomId];
    if (!room) return;
    socket.emit('drawing_replay', { history: room.drawingHistory });
  });

  socket.on('disconnect', () => {
    if (!activeRoomId) return;
    const room = rooms[activeRoomId];
    if (!room) return;
    const leaving = room.players.find((p) => p.id === socket.id);
    room.removePlayer(socket.id);
    if (leaving) {
      room.addChat({ sender: 'System', text: `${leaving.name} left the room.` });
      io.to(room.id).emit('chat_message', { sender: 'System', text: `${leaving.name} left the room.` });
    }
    if (room.players.length === 0) {
      room.stopTimers();
      delete rooms[room.id];
      return;
    }
    emitRoomUpdate(room);
  });
});

server.listen(PORT, () => {
  console.log(`Skribble clone running on http://localhost:${PORT}`);
});
