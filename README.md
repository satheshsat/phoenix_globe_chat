# 🌍 Globe Chat

A real-time, interactive 3D global chat application built with **Socket.IO**, **Socket.IO Client**, and **Express.js**.

Every connected user is pinned on an interactive 3D rotating globe according to their geographic coordinates. Messages broadcast in real-time, generating animated glowing light arcs across the planet, ripple beacon waves, and 3D speech bubbles over markers!

![Globe Chat](https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1200&q=80)

---

## ✨ Features

- **Interactive 3D Globe Visualization**:
  - Powered by Globe.gl and Three.js with realistic night lights, blue marble, and dark cyber skins.
  - Atmosphere halo, starry sky background, and smooth auto-rotation.
  - Orbit controls: rotate, pan, and zoom anywhere on Earth.
- **Real-Time Global Socket.IO Networking**:
  - Real-time bidirectional communication via `socket.io` (backend) and `socket.io-client` (frontend & terminal CLI).
  - Multi-user presence tracking with live active count and unique country metrics.
  - Connection lifecycle events (`user:joined`, `user:left`, `user:updated`).
- **Dynamic 3D Visual Effects**:
  - **Ripple Beacons**: Expanding rings pulse on the globe whenever a message or ping is sent.
  - **Light Arcs**: Glowing curved beams shoot between talkers across continents.
  - **3D Speech Bubbles**: Floating message cards appear directly over user markers on the globe.
  - **Camera Fly-To**: Click any message or user in the explorer list to smoothly glide the camera to their exact location!
- **Location & Profile Customization**:
  - Choose from 20+ curated world capitals / cities.
  - **HTML5 Geolocation**: Detect actual coordinates with one click.
  - **Interactive Globe Relocation**: Click anywhere on the 3D globe to place your pin.
  - Neon beacon color customization and custom display names.
- **Audio Sound Effects**:
  - Synthesized sci-fi chimes, whooshes, and arrival blips using the Web Audio API (no external audio files required, with mute/unmute toggle).
- **Dual Clients Included**:
  - **3D Web Client**: Rich browser interface with glassmorphic cyberpunk theme.
  - **Terminal CLI Client**: Interactive command-line client (`npm run client`) to chat and test from the terminal.
- **100% Offline Capable**:
  - Bundled vendor scripts (`globe.gl.min.js`, `socket.io.min.js`) and local planet textures included in the repository.

---

## 🚀 Quick Start

### 1. Installation

Ensure you have [Node.js](https://nodejs.org/) installed (v18+ recommended):

```bash
git clone <repository-url>
cd globe_chat
npm install
```

### 2. Start the Server

```bash
npm start
```

The server will launch at:
👉 **[http://localhost:3000](http://localhost:3000)**

Open this URL in one or more browser tabs (or on different devices on your network) to see users connect and interact on the globe!

### 3. (Optional) Run the Terminal CLI Client

You can also run an interactive terminal client:

```bash
npm run client
```

### 4. Run the Automated Test Suite

```bash
npm test
```

---

## 📡 Socket.IO Architecture & Events

| Event Name | Direction | Payload | Description |
|---|---|---|---|
| `init:profile` | Server ➔ Client | `{ user, activeUsers, history, cities }` | Initial state sent upon connection |
| `user:joined` | Server ➔ Client | `{ id, username, color, city, lat, lng }` | Broadcast when a new explorer joins |
| `user:update_profile` | Client ➔ Server | `{ username, color, city, lat, lng }` | Updates user handle or marker color |
| `user:updated` | Server ➔ Client | `{ id, username, color, ... }` | Broadcast when user modifies profile |
| `user:update_location` | Client ➔ Server | `{ lat, lng, city, country }` | Relocate marker on the globe |
| `user:location_changed`| Server ➔ Client | `{ id, lat, lng, city, country }` | Broadcast new coordinates to all clients |
| `chat:send_message` | Client ➔ Server | `{ text }` | Send a chat message |
| `chat:new_message` | Server ➔ Client | `{ id, senderId, username, text, lat, lng, ... }` | Broadcast message to all explorers |
| `chat:typing` | Client ➔ Server | `boolean` | Typing status notification |
| `chat:user_typing` | Server ➔ Client | `{ id, username, isTyping }` | Broadcast typing status |
| `globe:ping` | Client ➔ Server | `{ lat, lng } \| null` | Send a visual ping beam on the globe |
| `user:left` | Server ➔ Client | `{ id, username, activeCount }` | Broadcast when an explorer disconnects |

---

## 🛠️ REST API Endpoints

- `GET /api/cities`: Returns array of 20+ preset world cities with latitude and longitude.
- `GET /api/stats`: Returns current live stats (`onlineCount`, `countriesCount`, `totalMessages`).

---

## 📂 Project Structure

```
globe_chat/
├── server.js               # Express.js HTTP & Socket.IO server
├── client.js               # Interactive terminal Socket.IO client
├── package.json            # Project manifest & scripts
├── public/
│   ├── index.html          # Main application page layout & UI
│   ├── style.css           # Glassmorphism dark cyberpunk styling
│   ├── app.js              # Frontend controller (Globe.gl + Socket.io client)
│   ├── vendor/             # Local offline copies of globe.gl and socket.io
│   │   ├── globe.gl.min.js
│   │   └── socket.io.min.js
│   └── textures/           # High-resolution Earth & sky maps
│       ├── earth-night.jpg
│       ├── earth-blue-marble.jpg
│       ├── earth-dark.jpg
│       ├── earth-topology.png
│       └── night-sky.png
└── test/
    └── test_app.js         # Automated end-to-end integration test suite
```

---

## 📜 License

ISC

