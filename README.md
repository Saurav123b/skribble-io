# Skribble Clone

A full-featured Skribbl.io-style drawing and guessing game built with Node.js, Express, and Socket.IO.

## What this includes

- Create room / join room flow
- Public and private room support
- Lobby with player list, avatar, and spectator mode
- Room settings:
  - max players: 2-20
  - rounds: 2-10
  - draw time: 15-240 seconds
  - words to choose from each round: 1-5
  - hint count: 0-5 or disable hints entirely
  - word mode: normal, hidden, combination
  - custom word list support
- Word selection for the drawer
- Real-time drawing and replay
- Guessing chat and correct guess scoring
- Game state sync over WebSockets
- Basic in-file word database (`data/words.json`)

## Tech stack

- Frontend: HTML5, CSS, JavaScript, Canvas
- Backend: Node.js, Express
- Real-time: Socket.IO WebSockets
- Database: local JSON-backed word database

## Architecture overview

- `server.js` manages room state, game rounds, word selection, drawing history, and chat.
- `public/index.html` contains the user interface for setup, lobby, game, and word selection.
- `public/client.js` handles socket events, canvas interaction, chat, replay, and room state updates.
- `public/style.css` styles the lobby, game board, and controls.
- `data/words.json` stores the default word database and supports custom word additions.

## Run locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the server:
   ```bash
   npm start
   ```
3. Open `http://localhost:3000` in your browser.

## Deployment

This app is ready to deploy to a full-stack host with WebSocket support, such as Render.

### Render deployment steps

1. Create a new Web Service on Render.
2. Connect your repository or upload your project.
3. Set the build command to:
   ```bash
   npm install
   ```
4. Set the start command to:
   ```bash
   npm start
   ```
5. Ensure the service exposes port `3000`. Render will provide a `PORT` env var at runtime — the app respects `process.env.PORT`.

### Optional: one-file Render manifest and Docker

This repo includes a `render.yaml` manifest (for one-click provisioning) and a `Dockerfile` if you prefer deploying via a container. If you use the `render.yaml`, Render can create the service automatically when you connect the repository.

Steps to deploy from this repo:

1. Push your local `main` branch to GitHub:
  ```bash
  git add .
  git commit -m "Add Render manifest and Dockerfile for deployment" || true
  git push origin main
  ```
2. In Render dashboard, click "New -> Web Service", select the repo `Saurav123b/skribble.io`, choose the `main` branch and let Render use the `render.yaml` or configure build/start commands as above.

If you run into GitHub push/auth issues, use a Personal Access Token (for HTTPS) or add your SSH public key to GitHub (Settings → SSH and GPG keys).

## Code walkthrough

- `server.js`
  - Loads a local word database from `data/words.json`.
  - Uses an object-oriented `GameRoom` class to manage room state.
  - Handles socket events for create/join room, word selection, drawing, guessing, and replay.
  - Broadcasts room updates and chat messages to connected players.

- `public/client.js`
  - Sends room creation and join requests over WebSockets.
  - Updates the UI from `room_update`, `round_started`, and chat events.
  - Draws strokes locally and transmits them in real time.
  - Supports replay of the last round's drawing history.

- `public/index.html`
  - Provides the room setup form, public room list, lobby view, game canvas, and word choice interface.

## Readiness checklist

- [x] Create room with configurable settings
- [x] Join room with code
- [x] Public and private rooms
- [x] Lobby player list and spectator status
- [x] Drawing canvas for the active drawer
- [x] Drawing tools: color, brush size, clear
- [x] Real-time chat and guessing
- [x] Word selection for drawer
- [x] Round timer and hint updates
- [x] End-of-round logic and final game over screen
- [x] Local word database and custom words
- [x] WebSocket-based room/lobby synchronization

## Bonus ideas implemented

- Spectator mode
- Custom wordlist input
- Drawer word option selection
- Replay button for drawing history
- Public rooms discovery panel
- OOOP `GameRoom` server implementation

## Notes

This app is designed as a working full-stack game demo. It can be extended with moderation tools, persistent database storage, authentication, and richer replay controls.
# skribble.io
# skribble.io
# skribble.io
# skribble-io
