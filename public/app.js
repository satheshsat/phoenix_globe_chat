/**
 * Globe Chat — Real-Time 3D Global Chat Client
 * Socket.IO Client + Globe.gl + Web Audio API
 */

// ============================================================================
// State & Configuration
// ============================================================================
let socket;
let globe;
let myProfile = {
  id: null,
  username: 'Explorer',
  color: '#00f0ff',
  city: 'Tokyo',
  country: 'Japan',
  countryCode: 'JP',
  lat: 35.6762,
  lng: 139.6503
};

const activeUsers = new Map();
const activeRings = [];
const activeArcs = [];
const activeBubbles = new Map(); // userId -> { text, timeoutId }

let isAutoRotating = true;
let isAudioEnabled = true;
let isRelocateMode = false;
let currentSkinIndex = 0;
let typingTimeout = null;

// Globe skins with local textures
const GLOBE_SKINS = [
  {
    name: 'Night Lights',
    image: 'textures/earth-night.jpg',
    bump: 'textures/earth-topology.png',
    atmosphere: '#00f0ff'
  },
  {
    name: 'Blue Marble',
    image: 'textures/earth-blue-marble.jpg',
    bump: 'textures/earth-topology.png',
    atmosphere: '#38bdf8'
  },
  {
    name: 'Dark Cyber',
    image: 'textures/earth-dark.jpg',
    bump: 'textures/earth-topology.png',
    atmosphere: '#8b5cf6'
  }
];

const PRESET_COLORS = [
  '#00f0ff', '#ff007f', '#8b5cf6', '#00ff88', '#ffb703',
  '#ff4d4d', '#38bdf8', '#a855f7', '#10b981', '#f59e0b'
];

// Audio Context for synthesized sound FX
let audioCtx = null;
function getAudioContext() {
  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) audioCtx = new AudioContext();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

// Play synthesized sound effects
function playSound(type) {
  if (!isAudioEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;

    if (type === 'message') {
      // Pleasant dual chime
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now); // D5
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.12); // A5
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (type === 'send') {
      // High quick whoosh
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.1);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.2);
    } else if (type === 'join') {
      // Warm welcoming low-to-high blip
      osc.type = 'sine';
      osc.frequency.setValueAtTime(329.63, now); // E4
      osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.18); // E5
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.start(now);
      osc.stop(now + 0.36);
    }
  } catch (e) {
    // Audio context may be restricted before user gesture
  }
}

// ============================================================================
// Initialization & Globe.gl Setup
// ============================================================================
window.addEventListener('DOMContentLoaded', () => {
  initGlobe();
  initSocket();
  initUIEvents();
  initColorPicker();
});

function initGlobe() {
  const container = document.getElementById('globeViz');
  const skin = GLOBE_SKINS[currentSkinIndex];

  // Check if Globe.gl is loaded
  if (typeof Globe === 'undefined') {
    container.innerHTML = `
      <div style="position: absolute; top: 40%; left: 50%; transform: translate(-50%, -50%); text-align: center; color: #fff;">
        <h2>Loading 3D Globe Engine...</h2>
        <p style="color: #94a3b8; margin-top: 10px;">Please check internet connection if Globe.gl CDN fails to load.</p>
      </div>`;
    return;
  }

  globe = Globe()(container)
    .globeImageUrl(skin.image)
    .bumpImageUrl(skin.bump)
    .backgroundImageUrl('textures/night-sky.png')
    .atmosphereColor(skin.atmosphere)
    .atmosphereAltitude(0.2)
    .showAtmosphere(true)
    // HTML Markers for users
    .htmlElementsData([])
    .htmlElement(d => createGlobeUserMarker(d))
    // Ripple Rings for messages and pings
    .ringsData([])
    .ringColor(d => d.color || '#00f0ff')
    .ringMaxRadius(d => d.maxRadius || 12)
    .ringPropagationSpeed(d => d.speed || 3)
    .ringRepeatPeriod(d => d.repeat || 700)
    // Dynamic Arcs between chatters
    .arcsData([])
    .arcColor(d => d.color || ['#00f0ff', '#ff007f'])
    .arcAltitude(d => d.altitude || 0.28)
    .arcStroke(0.6)
    .arcDashLength(0.6)
    .arcDashGap(0.2)
    .arcDashAnimateTime(1800);

  // Auto-rotation controls
  globe.controls().autoRotate = true;
  globe.controls().autoRotateSpeed = 0.5;
  globe.controls().enableDamping = true;
  globe.controls().dampingFactor = 0.05;

  // Initial camera position
  globe.pointOfView({ lat: 25, lng: 20, altitude: 2.2 }, 1500);

  // Handle click on Globe surface
  globe.onGlobeClick(({ lat, lng }) => {
    if (isRelocateMode) {
      applyNewLocation(lat, lng, 'Custom Pin', 'Globe');
      exitRelocateMode();
    } else {
      // Smoothly zoom in on clicked point
      globe.pointOfView({ lat, lng, altitude: 1.4 }, 1000);
    }
  });

  // Responsive resize
  window.addEventListener('resize', () => {
    if (globe) {
      globe.width(window.innerWidth);
      globe.height(window.innerHeight);
    }
  });
}

// Create custom HTML DOM marker for a user on the 3D globe
function createGlobeUserMarker(user) {
  const isMe = user.id === myProfile.id;
  const wrap = document.createElement('div');
  wrap.className = 'globe-marker-wrap';
  wrap.id = `marker-${user.id}`;

  const pin = document.createElement('div');
  pin.className = 'marker-pin';
  pin.style.color = user.color || '#00f0ff';
  pin.style.borderColor = isMe ? '#ffffff' : user.color;

  const label = document.createElement('div');
  label.className = 'marker-label';
  label.textContent = isMe ? `★ ${user.username} (You)` : user.username;
  if (isMe) {
    label.style.borderColor = '#00f0ff';
    label.style.boxShadow = '0 0 10px rgba(0, 240, 255, 0.6)';
  }

  wrap.appendChild(pin);
  wrap.appendChild(label);

  // Check if there is an active speech bubble for this user
  if (activeBubbles.has(user.id)) {
    const bubble = document.createElement('div');
    bubble.className = 'globe-speech-bubble';
    bubble.style.borderColor = user.color || '#00f0ff';
    bubble.textContent = activeBubbles.get(user.id).text;
    wrap.appendChild(bubble);
  }

  // Click on marker to focus camera and show info
  wrap.addEventListener('click', (e) => {
    e.stopPropagation();
    flyToCoordinates(user.lat, user.lng, 1.2);
    showToast(`📍 ${user.username} • ${user.city || 'Unknown'}, ${user.country || ''}`);
  });

  return wrap;
}

// Update globe markers dataset
function refreshGlobeMarkers() {
  if (!globe) return;
  const usersArray = Array.from(activeUsers.values());
  globe.htmlElementsData(usersArray);
}

// ============================================================================
// Socket.IO Connection & Events
// ============================================================================
function initSocket() {
  socket = io();

  const connDot = document.getElementById('connectionDot');
  const connText = document.getElementById('connectionText');

  socket.on('connect', () => {
    console.log('[Socket Connected] Connected with ID:', socket.id);
    if (connDot) connDot.className = 'status-dot connected';
    if (connText) connText.textContent = 'Connected';
  });

  socket.on('disconnect', () => {
    console.log('[Socket Disconnected]');
    if (connDot) connDot.className = 'status-dot';
    if (connText) connText.textContent = 'Reconnecting...';
  });

  // Initial profile and existing active users sent by server
  socket.on('init:profile', (data) => {
    console.log('[Init Profile]', data);
    myProfile = data.user;
    updateHeaderProfile();

    // Populate active users
    activeUsers.clear();
    data.activeUsers.forEach(u => activeUsers.set(u.id, u));
    updateActiveStats();
    refreshGlobeMarkers();
    populateExplorersList();

    // Populate cities dropdown
    if (data.cities) {
      populateCitiesDropdown(data.cities);
    }

    // Render message history
    if (data.history && data.history.length > 0) {
      data.history.forEach(msg => appendChatMessage(msg, false));
    }

    // Fly camera to user's assigned initial location
    setTimeout(() => {
      flyToCoordinates(myProfile.lat, myProfile.lng, 1.6);
    }, 800);
  });

  // A new user connected
  socket.on('user:joined', (user) => {
    activeUsers.set(user.id, user);
    updateActiveStats();
    refreshGlobeMarkers();
    populateExplorersList();

    // Trigger welcoming ripple on globe
    triggerGlobeRing(user.lat, user.lng, user.color, 15);
    playSound('join');
    showToast(`👋 ${user.username} joined from ${user.city}, ${user.country}`);
  });

  // User updated profile
  socket.on('user:updated', (user) => {
    activeUsers.set(user.id, user);
    if (user.id === myProfile.id) {
      myProfile = user;
      updateHeaderProfile();
    }
    refreshGlobeMarkers();
    populateExplorersList();
  });

  // User changed location
  socket.on('user:location_changed', (data) => {
    const user = activeUsers.get(data.id);
    if (user) {
      user.lat = data.lat;
      user.lng = data.lng;
      user.city = data.city;
      user.country = data.country;
      user.countryCode = data.countryCode;
      activeUsers.set(data.id, user);

      if (data.id === myProfile.id) {
        myProfile.lat = data.lat;
        myProfile.lng = data.lng;
        myProfile.city = data.city;
        myProfile.country = data.country;
        updateHeaderProfile();
      }

      refreshGlobeMarkers();
      populateExplorersList();
      triggerGlobeRing(data.lat, data.lng, user.color, 12);
    }
  });

  // User left
  socket.on('user:left', (data) => {
    activeUsers.delete(data.id);
    updateActiveStats();
    refreshGlobeMarkers();
    populateExplorersList();
    showToast(`Explorer ${data.username} departed`);
  });

  // Incoming new chat message
  socket.on('chat:new_message', (msg) => {
    appendChatMessage(msg, true);

    // 1. Trigger ripple ring at sender's location
    triggerGlobeRing(msg.lat, msg.lng, msg.color || '#00f0ff', 18);

    // 2. Trigger floating 3D speech bubble over the sender on the globe
    triggerGlobeSpeechBubble(msg.senderId, msg.text);

    // 3. Create arc beam towards other users or my user
    if (msg.senderId !== myProfile.id) {
      triggerGlobeArc(msg.lat, msg.lng, myProfile.lat, myProfile.lng, msg.color);
      playSound('message');
    }
  });

  // Typing indicator broadcast
  socket.on('chat:user_typing', (data) => {
    const indicator = document.getElementById('typingIndicator');
    const text = document.getElementById('typingText');
    if (!indicator || !text) return;

    if (data.isTyping) {
      text.textContent = `${data.username} is typing...`;
      indicator.classList.remove('hidden');
    } else {
      indicator.classList.add('hidden');
    }
  });

  // Custom beacon / ping
  socket.on('globe:beacon', (data) => {
    triggerGlobeRing(data.lat, data.lng, data.color, 22);
    if (data.targetLat !== null && data.targetLng !== null) {
      triggerGlobeArc(data.lat, data.lng, data.targetLat, data.targetLng, data.color);
    }
  });
}

// ============================================================================
// Globe Visual Effects (Rings, Arcs, Speech Bubbles)
// ============================================================================

// Trigger expanding ripple ring on the globe
function triggerGlobeRing(lat, lng, color, maxRadius = 14) {
  if (!globe) return;
  const ringItem = {
    lat,
    lng,
    color: color || '#00f0ff',
    maxRadius,
    speed: 3.5,
    repeat: 800
  };
  activeRings.push(ringItem);
  globe.ringsData([...activeRings]);

  // Remove ring after 2.8 seconds
  setTimeout(() => {
    const idx = activeRings.indexOf(ringItem);
    if (idx !== -1) activeRings.splice(idx, 1);
    globe.ringsData([...activeRings]);
  }, 2800);
}

// Trigger shooting arc of light across globe coordinates
function triggerGlobeArc(startLat, startLng, endLat, endLng, color) {
  if (!globe) return;
  const arcItem = {
    startLat,
    startLng,
    endLat,
    endLng,
    color: [color || '#00f0ff', '#ff007f'],
    altitude: 0.3
  };
  activeArcs.push(arcItem);
  globe.arcsData([...activeArcs]);

  // Remove arc after animation
  setTimeout(() => {
    const idx = activeArcs.indexOf(arcItem);
    if (idx !== -1) activeArcs.splice(idx, 1);
    globe.arcsData([...activeArcs]);
  }, 2500);
}

// Trigger 3D speech bubble over a user's pin on the globe
function triggerGlobeSpeechBubble(userId, messageText) {
  if (activeBubbles.has(userId)) {
    clearTimeout(activeBubbles.get(userId).timeoutId);
  }

  // Truncate text if too long for globe bubble
  const truncated = messageText.length > 55 ? messageText.substring(0, 52) + '...' : messageText;

  const timeoutId = setTimeout(() => {
    activeBubbles.delete(userId);
    refreshGlobeMarkers();
  }, 5000);

  activeBubbles.set(userId, { text: truncated, timeoutId });
  refreshGlobeMarkers();
}

// Smoothly animate globe camera to target coordinates
function flyToCoordinates(lat, lng, altitude = 1.4) {
  if (!globe) return;
  globe.pointOfView({ lat, lng, altitude }, 1200);
}

// ============================================================================
// UI Event Handlers & Chat Logic
// ============================================================================
function initUIEvents() {
  // Chat form submit
  const chatForm = document.getElementById('chatForm');
  const chatInput = document.getElementById('chatInput');

  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = chatInput.value.trim();
    if (!text) return;

    // Send message via socket
    socket.emit('chat:send_message', { text });
    chatInput.value = '';

    // Clear typing indicator
    socket.emit('chat:typing', false);
    playSound('send');
  });

  // Typing detection on input
  chatInput.addEventListener('input', () => {
    socket.emit('chat:typing', true);
    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(() => {
      socket.emit('chat:typing', false);
    }, 1500);
  });

  // Quick emoji buttons
  document.querySelectorAll('.emoji-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const emoji = btn.getAttribute('data-emoji');
      if (emoji) {
        socket.emit('chat:send_message', { text: emoji });
        playSound('send');
      }
    });
  });

  // Minimize/expand chat drawer
  const minimizeBtn = document.getElementById('minimizeChatBtn');
  const chatDrawer = document.getElementById('chatDrawer');
  const minimizeIcon = document.getElementById('minimizeIcon');

  minimizeBtn.addEventListener('click', () => {
    chatDrawer.classList.toggle('minimized');
    minimizeIcon.textContent = chatDrawer.classList.contains('minimized') ? '➕' : '➖';
  });

  // Clear chat screen
  document.getElementById('clearChatBtn').addEventListener('click', () => {
    const messages = document.getElementById('chatMessages');
    messages.innerHTML = '';
    showToast('🧹 Chat cleared');
  });

  // Fly to my location button
  document.getElementById('flyToMeBtn').addEventListener('click', () => {
    flyToCoordinates(myProfile.lat, myProfile.lng, 1.4);
    triggerGlobeRing(myProfile.lat, myProfile.lng, myProfile.color, 16);
  });

  // Auto-rotate toggle
  const toggleRotateBtn = document.getElementById('toggleRotateBtn');
  toggleRotateBtn.addEventListener('click', () => {
    isAutoRotating = !isAutoRotating;
    if (globe) globe.controls().autoRotate = isAutoRotating;
    toggleRotateBtn.classList.toggle('active', isAutoRotating);
    showToast(isAutoRotating ? '🔄 Auto-rotation ON' : '⏸️ Auto-rotation OFF');
  });

  // Toggle globe skin / theme
  const toggleThemeBtn = document.getElementById('toggleThemeBtn');
  toggleThemeBtn.addEventListener('click', () => {
    currentSkinIndex = (currentSkinIndex + 1) % GLOBE_SKINS.length;
    const skin = GLOBE_SKINS[currentSkinIndex];
    if (globe) {
      globe.globeImageUrl(skin.image)
           .atmosphereColor(skin.atmosphere);
    }
    showToast(`🌌 Globe Skin: ${skin.name}`);
  });

  // Sound FX toggle
  const toggleSoundBtn = document.getElementById('toggleSoundBtn');
  const soundIcon = document.getElementById('soundIcon');
  toggleSoundBtn.addEventListener('click', () => {
    isAudioEnabled = !isAudioEnabled;
    toggleSoundBtn.classList.toggle('active', isAudioEnabled);
    soundIcon.textContent = isAudioEnabled ? '🔊' : '🔇';
    showToast(isAudioEnabled ? '🔊 Sound FX Enabled' : '🔇 Sound FX Muted');
  });

  // Profile modal open/close
  const openProfileBtn = document.getElementById('openProfileBtn');
  const profileModal = document.getElementById('profileModal');
  const closeProfileModalBtn = document.getElementById('closeProfileModalBtn');
  const cancelProfileBtn = document.getElementById('cancelProfileBtn');
  const profileForm = document.getElementById('profileForm');

  openProfileBtn.addEventListener('click', () => {
    openProfileModal();
  });

  [closeProfileModalBtn, cancelProfileBtn].forEach(b => {
    b.addEventListener('click', () => profileModal.classList.add('hidden'));
  });

  profileForm.addEventListener('submit', (e) => {
    e.preventDefault();
    saveProfileChanges();
  });

  // Active explorers modal open/close
  const openUsersModalBtn = document.getElementById('openUsersModalBtn');
  const usersModal = document.getElementById('usersModal');
  const closeUsersModalBtn = document.getElementById('closeUsersModalBtn');

  openUsersModalBtn.addEventListener('click', () => {
    populateExplorersList();
    usersModal.classList.remove('hidden');
  });

  closeUsersModalBtn.addEventListener('click', () => {
    usersModal.classList.add('hidden');
  });

  // HTML5 Geolocation detect
  document.getElementById('detectLocationBtn').addEventListener('click', () => {
    if (!navigator.geolocation) {
      showToast('⚠️ Geolocation not supported by your browser');
      return;
    }
    showToast('🛰️ Requesting location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        applyNewLocation(latitude, longitude, 'Local Device', 'GPS');
        showToast(`📍 Located at ${latitude.toFixed(2)}°, ${longitude.toFixed(2)}°`);
      },
      (err) => {
        showToast('⚠️ Location access denied or unavailable');
        console.warn('Geolocation error:', err);
      },
      { timeout: 8000 }
    );
  });

  // Pick location on 3D globe mode
  document.getElementById('pickOnGlobeBtn').addEventListener('click', () => {
    profileModal.classList.add('hidden');
    enterRelocateMode();
  });

  // Cancel relocate banner
  document.getElementById('cancelRelocateBtn').addEventListener('click', () => {
    exitRelocateMode();
  });

  // City selection change
  document.getElementById('citySelect').addEventListener('change', (e) => {
    const val = e.target.value;
    if (!val) return;
    const [city, country, lat, lng] = val.split('|');
    applyNewLocation(parseFloat(lat), parseFloat(lng), city, country);
  });
}

// Append chat message card to messages feed
function appendChatMessage(msg, autoScroll = true) {
  const container = document.getElementById('chatMessages');
  if (!container) return;

  const isMe = msg.senderId === myProfile.id;

  const card = document.createElement('div');
  card.className = 'message-card';
  card.style.borderLeftColor = msg.color || '#00f0ff';

  const date = new Date(msg.timestamp);
  const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  card.innerHTML = `
    <div class="message-meta">
      <div class="message-sender">
        <span class="sender-color-dot" style="background-color: ${msg.color || '#00f0ff'};"></span>
        <span style="color: ${msg.color || '#00f0ff'};">${escapeHtml(msg.username)}${isMe ? ' (You)' : ''}</span>
        <span class="message-location">📍 ${escapeHtml(msg.city || 'Earth')}</span>
      </div>
      <div>
        <span class="fly-hint">Fly ✈️</span>
        <span style="color: var(--text-dim); margin-left: 6px;">${timeStr}</span>
      </div>
    </div>
    <div class="message-text">${escapeHtml(msg.text)}</div>
  `;

  // Clicking on message flies camera to the sender's location!
  card.addEventListener('click', () => {
    flyToCoordinates(msg.lat, msg.lng, 1.3);
    triggerGlobeRing(msg.lat, msg.lng, msg.color, 16);
  });

  container.appendChild(card);

  if (autoScroll) {
    container.scrollTop = container.scrollHeight;
  }
}

// ============================================================================
// Profile & Location Management
// ============================================================================
function initColorPicker() {
  const grid = document.getElementById('colorPickerGrid');
  if (!grid) return;
  grid.innerHTML = '';

  PRESET_COLORS.forEach(color => {
    const btn = document.createElement('div');
    btn.className = 'color-option';
    btn.style.backgroundColor = color;
    btn.setAttribute('data-color', color);

    btn.addEventListener('click', () => {
      document.querySelectorAll('.color-option').forEach(c => c.classList.remove('selected'));
      btn.classList.add('selected');
      myProfile.color = color;
    });

    grid.appendChild(btn);
  });
}

function openProfileModal() {
  const modal = document.getElementById('profileModal');
  const nameInput = document.getElementById('profileUsernameInput');
  nameInput.value = myProfile.username;

  // Highlight active color
  document.querySelectorAll('.color-option').forEach(c => {
    if (c.getAttribute('data-color') === myProfile.color) {
      c.classList.add('selected');
    } else {
      c.classList.remove('selected');
    }
  });

  updateCoordinatesDisplay(myProfile.lat, myProfile.lng, myProfile.city);
  modal.classList.remove('hidden');
}

function saveProfileChanges() {
  const nameInput = document.getElementById('profileUsernameInput');
  const newName = nameInput.value.trim() || myProfile.username;

  myProfile.username = newName;
  updateHeaderProfile();

  // Emit update to server
  socket.emit('user:update_profile', {
    username: myProfile.username,
    color: myProfile.color,
    city: myProfile.city,
    country: myProfile.country,
    lat: myProfile.lat,
    lng: myProfile.lng
  });

  document.getElementById('profileModal').classList.add('hidden');
  refreshGlobeMarkers();
  showToast('✅ Profile saved');
}

function applyNewLocation(lat, lng, city, country) {
  myProfile.lat = lat;
  myProfile.lng = lng;
  if (city) myProfile.city = city;
  if (country) myProfile.country = country;

  updateCoordinatesDisplay(lat, lng, myProfile.city);

  socket.emit('user:update_location', {
    lat: myProfile.lat,
    lng: myProfile.lng,
    city: myProfile.city,
    country: myProfile.country
  });

  flyToCoordinates(lat, lng, 1.4);
  triggerGlobeRing(lat, lng, myProfile.color, 18);
  refreshGlobeMarkers();
}

function updateCoordinatesDisplay(lat, lng, city) {
  const latEl = document.getElementById('currentLatText');
  const lngEl = document.getElementById('currentLngText');
  const cityEl = document.getElementById('currentCityText');
  if (latEl) latEl.textContent = `${Number(lat).toFixed(4)}°`;
  if (lngEl) lngEl.textContent = `${Number(lng).toFixed(4)}°`;
  if (cityEl) cityEl.textContent = city || 'Custom Location';
}

function enterRelocateMode() {
  isRelocateMode = true;
  document.getElementById('relocateBanner').classList.remove('hidden');
  showToast('🎯 Relocate Mode: Click any point on the globe');
}

function exitRelocateMode() {
  isRelocateMode = false;
  document.getElementById('relocateBanner').classList.add('hidden');
}

function populateCitiesDropdown(cities) {
  const select = document.getElementById('citySelect');
  if (!select) return;

  select.innerHTML = '<option value="">-- Select World City --</option>';
  cities.forEach(c => {
    const opt = document.createElement('option');
    opt.value = `${c.city}|${c.country}|${c.lat}|${c.lng}`;
    opt.textContent = `${c.city}, ${c.country}`;
    select.appendChild(opt);
  });
}

function updateHeaderProfile() {
  const dot = document.getElementById('headerUserDot');
  const name = document.getElementById('headerUsername');
  if (dot) dot.style.backgroundColor = myProfile.color;
  if (name) name.textContent = myProfile.username;
}

function updateActiveStats() {
  const users = Array.from(activeUsers.values());
  const onlineCount = users.length;
  const uniqueCountries = new Set(users.map(u => u.country || 'Unknown')).size;

  const countEl = document.getElementById('onlineUsersCount');
  const countryEl = document.getElementById('activeCountriesCount');
  const modalCountEl = document.getElementById('modalUsersCount');

  if (countEl) countEl.textContent = onlineCount;
  if (countryEl) countryEl.textContent = uniqueCountries;
  if (modalCountEl) modalCountEl.textContent = onlineCount;
}

function populateExplorersList() {
  const list = document.getElementById('explorersList');
  if (!list) return;

  list.innerHTML = '';
  activeUsers.forEach(user => {
    const isMe = user.id === myProfile.id;
    const row = document.createElement('div');
    row.className = 'explorer-row';

    row.innerHTML = `
      <div class="explorer-info">
        <span class="explorer-avatar-dot" style="background-color: ${user.color || '#00f0ff'};"></span>
        <div>
          <div class="explorer-name">${escapeHtml(user.username)} ${isMe ? '<small style="color:var(--accent-cyan);">(You)</small>' : ''}</div>
          <div class="explorer-loc">📍 ${escapeHtml(user.city || 'Unknown')}, ${escapeHtml(user.country || '')}</div>
        </div>
      </div>
      <div style="display: flex; gap: 6px;">
        <button class="secondary-btn btn-sm fly-btn" title="Focus camera">Fly ✈️</button>
        ${!isMe ? '<button class="secondary-btn btn-sm ping-btn" title="Send beam">Beam ⚡</button>' : ''}
      </div>
    `;

    row.querySelector('.fly-btn').addEventListener('click', () => {
      flyToCoordinates(user.lat, user.lng, 1.3);
      triggerGlobeRing(user.lat, user.lng, user.color, 16);
      document.getElementById('usersModal').classList.add('hidden');
    });

    const pingBtn = row.querySelector('.ping-btn');
    if (pingBtn) {
      pingBtn.addEventListener('click', () => {
        socket.emit('globe:ping', { lat: user.lat, lng: user.lng });
        showToast(`⚡ Ping beam sent to ${user.username}!`);
      });
    }

    list.appendChild(row);
  });
}

// ============================================================================
// Utilities & Toasts
// ============================================================================
function showToast(message, duration = 3000) {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/[&<>"']/g, (m) => {
    switch (m) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      case "'": return '&#39;';
      default: return m;
    }
  });
}
