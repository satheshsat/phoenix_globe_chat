#!/usr/bin/env node

/**
 * Globe Chat — Interactive Terminal Socket.IO Client
 * Allows testing and interacting with Globe Chat directly from the command line!
 */

const { io } = require('socket.io-client');
const readline = require('readline');

const SERVER_URL = process.env.SERVER_URL || 'http://localhost:3000';

console.log('====================================================');
console.log('🌍 GLOBE CHAT — TERMINAL SOCKET.IO CLIENT');
console.log(`Connecting to: ${SERVER_URL}`);
console.log('====================================================\n');

const socket = io(SERVER_URL);

let myProfile = null;

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: '💬 > '
});

socket.on('connect', () => {
  console.log(`✅ Connected with Socket ID: ${socket.id}`);
});

socket.on('disconnect', () => {
  console.log('\n❌ Disconnected from server. Attempting reconnect...');
});

socket.on('init:profile', (data) => {
  myProfile = data.user;
  console.log(`👤 Logged in as: ${myProfile.username}`);
  console.log(`📍 Location: ${myProfile.city}, ${myProfile.country} (${myProfile.lat.toFixed(2)}°, ${myProfile.lng.toFixed(2)}°)`);
  console.log(`👥 Active Explorers Online: ${data.activeUsers.length}\n`);

  if (data.history && data.history.length > 0) {
    console.log('--- Recent Messages ---');
    data.history.slice(-5).forEach(m => {
      console.log(`[${m.city}] ${m.username}: ${m.text}`);
    });
    console.log('-----------------------\n');
  }

  console.log('Commands:');
  console.log('  /nick <name>              - Change your username');
  console.log('  /city <city> <lat> <lng>  - Move your location pin');
  console.log('  /ping                     - Shoot a beacon beam on the 3D globe');
  console.log('  /who                      - List online explorers');
  console.log('  /exit                     - Quit');
  console.log('Or type any message to broadcast globally!\n');

  rl.prompt();
});

socket.on('user:joined', (user) => {
  readline.cursorTo(process.stdout, 0);
  console.log(`\n👋 [JOIN] ${user.username} entered from ${user.city}, ${user.country}`);
  rl.prompt();
});

socket.on('user:left', (data) => {
  readline.cursorTo(process.stdout, 0);
  console.log(`\n🚪 [LEAVE] ${data.username} left the globe (${data.activeCount} online)`);
  rl.prompt();
});

socket.on('chat:new_message', (msg) => {
  if (myProfile && msg.senderId === myProfile.id) return; // already echoed
  readline.cursorTo(process.stdout, 0);
  console.log(`\n[${msg.city || 'Earth'}] ${msg.username}: ${msg.text}`);
  rl.prompt();
});

socket.on('chat:user_typing', (data) => {
  if (data.isTyping) {
    // subtle indicator if needed
  }
});

socket.on('globe:beacon', (data) => {
  // Beacon event on globe
});

// Handle command-line user input
rl.on('line', (line) => {
  const input = line.trim();
  if (!input) {
    rl.prompt();
    return;
  }

  if (input === '/exit' || input === '/quit') {
    console.log('Goodbye!');
    process.exit(0);
  } else if (input.startsWith('/nick ')) {
    const newName = input.replace('/nick ', '').trim();
    if (newName) {
      myProfile.username = newName;
      socket.emit('user:update_profile', { username: newName });
      console.log(`Name updated to: ${newName}`);
    }
  } else if (input.startsWith('/city ')) {
    const parts = input.replace('/city ', '').split(' ');
    const city = parts[0] || 'Unknown';
    const lat = parseFloat(parts[1]) || 0;
    const lng = parseFloat(parts[2]) || 0;
    socket.emit('user:update_location', { city, country: 'Earth', lat, lng });
    console.log(`Location moved to: ${city} (${lat}°, ${lng}°)`);
  } else if (input === '/ping') {
    socket.emit('globe:ping', null);
    console.log('⚡ Sent ping beam to 3D Globe!');
  } else if (input === '/who') {
    // Request stats from HTTP
    console.log(`You are: ${myProfile?.username} in ${myProfile?.city}`);
  } else {
    // Normal chat message
    socket.emit('chat:send_message', { text: input });
  }

  rl.prompt();
});

rl.on('close', () => {
  process.exit(0);
});

