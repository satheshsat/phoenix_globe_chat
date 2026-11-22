const assert = require('assert');
const http = require('http');
const { io: ioClient } = require('socket.io-client');

// Start server on a test port
process.env.PORT = 3456;
const server = require('../server.js');

const SERVER_URL = 'http://localhost:3456';

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function httpGet(path) {
  return new Promise((resolve, reject) => {
    http.get(`${SERVER_URL}${path}`, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ status: res.statusCode, data }));
    }).on('error', reject);
  });
}

async function runTests() {
  console.log('🚀 Starting Globe Chat automated test suite...');

  // 1. Wait for server to start
  await delay(500);

  // 2. Test HTTP GET /
  console.log('Testing GET / ...');
  const indexRes = await httpGet('/');
  assert.strictEqual(indexRes.status, 200, 'GET / should return 200');
  assert(indexRes.data.includes('GLOBE'), 'GET / should return HTML with GLOBE');
  console.log('✅ GET / passed');

  // 3. Test HTTP GET /api/cities
  console.log('Testing GET /api/cities ...');
  const citiesRes = await httpGet('/api/cities');
  assert.strictEqual(citiesRes.status, 200, 'GET /api/cities should return 200');
  const cities = JSON.parse(citiesRes.data);
  assert(Array.isArray(cities) && cities.length > 10, 'Cities should be an array with > 10 items');
  console.log(`✅ GET /api/cities passed (${cities.length} cities loaded)`);

  // 4. Test Socket.IO Client 1 Connection
  console.log('Testing Socket.IO Client 1 Connection...');
  const client1 = ioClient(SERVER_URL);
  
  let client1Profile = null;
  const initPromise1 = new Promise((resolve) => {
    client1.on('init:profile', (data) => {
      client1Profile = data.user;
      resolve(data);
    });
  });

  const initData1 = await initPromise1;
  assert(client1Profile && client1Profile.id, 'Client 1 should receive user profile');
  assert(typeof client1Profile.lat === 'number', 'Profile should have lat coordinate');
  assert(typeof client1Profile.lng === 'number', 'Profile should have lng coordinate');
  console.log(`✅ Client 1 connected: ${client1Profile.username} (${client1Profile.city})`);

  // 5. Test Socket.IO Client 2 Connection and Join Event
  console.log('Testing Socket.IO Client 2 Connection...');

  const client1JoinPromise = new Promise((resolve) => {
    client1.on('user:joined', (user) => {
      resolve(user);
    });
  });

  const client2 = ioClient(SERVER_URL);
  await new Promise(resolve => client2.on('connect', resolve));
  const joinedUser = await client1JoinPromise;
  assert(joinedUser && joinedUser.id === client2.id, `Client 1 should receive join notification for Client 2 (got ${joinedUser?.id}, expected ${client2.id})`);
  console.log(`✅ Client 2 joined and Client 1 was notified: ${joinedUser.username}`);

  // 6. Test Client 1 Updating Profile & Location
  console.log('Testing Profile & Location update...');
  const locationChangePromise = new Promise((resolve) => {
    client2.on('user:location_changed', (loc) => {
      resolve(loc);
    });
  });

  client1.emit('user:update_location', {
    lat: 35.6895,
    lng: 139.6917,
    city: 'Tokyo Central',
    country: 'Japan'
  });

  const changedLoc = await locationChangePromise;
  assert.strictEqual(changedLoc.city, 'Tokyo Central');
  assert.strictEqual(changedLoc.lat, 35.6895);
  console.log('✅ Location update broadcast verified');

  // 7. Test Chat Messaging
  console.log('Testing Chat Message broadcast...');
  const messagePromise = new Promise((resolve) => {
    client2.on('chat:new_message', (msg) => {
      resolve(msg);
    });
  });

  client1.emit('chat:send_message', { text: 'Hello from Tokyo to the entire globe! 🌍' });

  const receivedMsg = await messagePromise;
  assert.strictEqual(receivedMsg.text, 'Hello from Tokyo to the entire globe! 🌍');
  assert.strictEqual(receivedMsg.senderId, client1.id);
  assert.strictEqual(receivedMsg.city, 'Tokyo Central');
  console.log(`✅ Chat message broadcast verified: "${receivedMsg.text}"`);

  // 8. Test Typing Indicator
  console.log('Testing Typing indicator...');
  const typingPromise = new Promise((resolve) => {
    client2.on('chat:user_typing', (data) => {
      resolve(data);
    });
  });

  client1.emit('chat:typing', true);
  const typingData = await typingPromise;
  assert.strictEqual(typingData.isTyping, true);
  console.log('✅ Typing indicator broadcast verified');

  // 9. Test Disconnect
  console.log('Testing Disconnect broadcast...');
  const leavePromise = new Promise((resolve) => {
    client2.on('user:left', (data) => {
      resolve(data);
    });
  });

  client1.disconnect();
  const leaveData = await leavePromise;
  assert(leaveData && leaveData.id, 'Client 2 should receive user:left');
  console.log('✅ Disconnection broadcast verified');

  client2.disconnect();

  console.log('\n🎉 ALL TESTS PASSED SUCCESSFULLY! 🎉\n');
  process.exit(0);
}

runTests().catch(err => {
  console.error('❌ Test failed with error:', err);
  process.exit(1);
});
