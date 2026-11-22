const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const PORT = process.env.PORT || 3000;

// Curated list of world cities with coordinates for default locations or quick selection
const WORLD_CITIES = [
  { city: "Tokyo", country: "Japan", countryCode: "JP", lat: 35.6762, lng: 139.6503 },
  { city: "New York", country: "United States", countryCode: "US", lat: 40.7128, lng: -74.0060 },
  { city: "London", country: "United Kingdom", countryCode: "GB", lat: 51.5074, lng: -0.1278 },
  { city: "Paris", country: "France", countryCode: "FR", lat: 48.8566, lng: 2.3522 },
  { city: "Sydney", country: "Australia", countryCode: "AU", lat: -33.8688, lng: 151.2093 },
  { city: "São Paulo", country: "Brazil", countryCode: "BR", lat: -23.5505, lng: -46.6333 },
  { city: "Cairo", country: "Egypt", countryCode: "EG", lat: 30.0444, lng: 31.2357 },
  { city: "Mumbai", country: "India", countryCode: "IN", lat: 19.0760, lng: 72.8777 },
  { city: "Singapore", country: "Singapore", countryCode: "SG", lat: 1.3521, lng: 103.8198 },
  { city: "Berlin", country: "Germany", countryCode: "DE", lat: 52.5200, lng: 13.4050 },
  { city: "Seoul", country: "South Korea", countryCode: "KR", lat: 37.5665, lng: 126.9780 },
  { city: "Toronto", country: "Canada", countryCode: "CA", lat: 43.6532, lng: -79.3832 },
  { city: "Cape Town", country: "South Africa", countryCode: "ZA", lat: -33.9249, lng: 18.4241 },
  { city: "Dubai", country: "United Arab Emirates", countryCode: "AE", lat: 25.2048, lng: 55.2708 },
  { city: "Buenos Aires", country: "Argentina", countryCode: "AR", lat: -34.6037, lng: -58.3816 },
  { city: "San Francisco", country: "United States", countryCode: "US", lat: 37.7749, lng: -122.4194 },
  { city: "Reykjavik", country: "Iceland", countryCode: "IS", lat: 64.1466, lng: -21.9426 },
  { city: "Bangkok", country: "Thailand", countryCode: "TH", lat: 13.7563, lng: 100.5018 },
  { city: "Nairobi", country: "Kenya", countryCode: "KE", lat: -1.2921, lng: 36.8219 },
  { city: "Auckland", country: "New Zealand", countryCode: "NZ", lat: -36.8485, lng: 174.7633 }
];

const AVATAR_COLORS = [
  '#00f0ff', '#ff007f', '#7928ca', '#00ff88', '#ffb703',
  '#ff4d4d', '#38bdf8', '#a855f7', '#10b981', '#f59e0b'
];

// In-memory state
const connectedUsers = new Map();
const messageHistory = [];
const MAX_HISTORY = 100;
let totalMessagesCounter = 0;

// Serve static frontend files
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// API endpoints
app.get('/api/cities', (req, res) => {
  res.json(WORLD_CITIES);
});

app.get('/api/stats', (req, res) => {
  const users = Array.from(connectedUsers.values());
  const uniqueCountries = new Set(users.map(u => u.country)).size;
  res.json({
    onlineCount: users.length,
    countriesCount: uniqueCountries,
    totalMessages: totalMessagesCounter
  });
});

// Socket.io connection handling
io.on('connection', (socket) => {
  console.log(`[Socket Connected] ID: ${socket.id}`);

  // Pick random city and color for default profile
  const randomCity = WORLD_CITIES[Math.floor(Math.random() * WORLD_CITIES.length)];
  const randomColor = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];

  // Initial user state (until they join / customize)
  const defaultUser = {
    id: socket.id,
    username: `Explorer_${socket.id.substring(0, 4)}`,
    color: randomColor,
    city: randomCity.city,
    country: randomCity.country,
    countryCode: randomCity.countryCode,
    lat: randomCity.lat + (Math.random() - 0.5) * 1.5, // slight jitter to avoid exact overlap
    lng: randomCity.lng + (Math.random() - 0.5) * 1.5,
    joinedAt: Date.now()
  };

  connectedUsers.set(socket.id, defaultUser);

  // Send initial welcome payload to the connecting user
  socket.emit('init:profile', {
    user: defaultUser,
    activeUsers: Array.from(connectedUsers.values()),
    history: messageHistory.slice(-50),
    cities: WORLD_CITIES
  });

  // Notify all others about this user
  socket.broadcast.emit('user:joined', defaultUser);

  // Handle user updating their profile (name, color, location)
  socket.on('user:update_profile', (profileData) => {
    const existing = connectedUsers.get(socket.id) || {};
    const updated = {
      ...existing,
      ...profileData,
      id: socket.id
    };
    connectedUsers.set(socket.id, updated);

    // Broadcast updated user profile to everyone
    io.emit('user:updated', updated);
  });

  // Handle user moving location (e.g. clicking on globe or picking city)
  socket.on('user:update_location', (locData) => {
    const user = connectedUsers.get(socket.id);
    if (!user) return;

    user.lat = locData.lat;
    user.lng = locData.lng;
    if (locData.city) user.city = locData.city;
    if (locData.country) user.country = locData.country;
    if (locData.countryCode) user.countryCode = locData.countryCode;

    connectedUsers.set(socket.id, user);
    io.emit('user:location_changed', {
      id: socket.id,
      lat: user.lat,
      lng: user.lng,
      city: user.city,
      country: user.country,
      countryCode: user.countryCode
    });
  });

  // Handle incoming chat messages
  socket.on('chat:send_message', (payload) => {
    const user = connectedUsers.get(socket.id);
    if (!user) return;

    const messageText = (payload.text || '').trim();
    if (!messageText) return;

    totalMessagesCounter++;
    const message = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      senderId: socket.id,
      username: user.username,
      color: user.color,
      city: user.city,
      country: user.country,
      countryCode: user.countryCode,
      lat: user.lat,
      lng: user.lng,
      text: messageText,
      timestamp: Date.now()
    };

    // Store in history
    messageHistory.push(message);
    if (messageHistory.length > MAX_HISTORY) {
      messageHistory.shift();
    }

    // Broadcast message to everyone
    io.emit('chat:new_message', message);
  });

  // Handle typing indicator
  socket.on('chat:typing', (isTyping) => {
    const user = connectedUsers.get(socket.id);
    if (user) {
      socket.broadcast.emit('chat:user_typing', {
        id: socket.id,
        username: user.username,
        isTyping: !!isTyping
      });
    }
  });

  // Handle quick reaction beam / ping to another user or global
  socket.on('globe:ping', (target) => {
    const user = connectedUsers.get(socket.id);
    if (!user) return;

    io.emit('globe:beacon', {
      senderId: socket.id,
      lat: user.lat,
      lng: user.lng,
      color: user.color,
      targetLat: target ? target.lat : null,
      targetLng: target ? target.lng : null
    });
  });

  // Handle disconnection
  socket.on('disconnect', () => {
    console.log(`[Socket Disconnected] ID: ${socket.id}`);
    const user = connectedUsers.get(socket.id);
    connectedUsers.delete(socket.id);

    if (user) {
      io.emit('user:left', {
        id: socket.id,
        username: user.username,
        activeCount: connectedUsers.size
      });
    }
  });
});

server.listen(PORT, () => {
  console.log(`===============================================`);
  console.log(`🌍 Globe Chat Server running on http://localhost:${PORT}`);
  console.log(`===============================================`);
});

