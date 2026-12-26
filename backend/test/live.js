// Local integration test. It runs a separate match inside a temporary HTTP
// server and deletes only its own fixtures. Run against a test database.
require('dotenv').config({ quiet: true })
const assert = require('node:assert/strict')
const { once } = require('node:events')
const WebSocket = require('ws')
const app = require('../src/index')
const db = require('../src/db')
const { attach, broadcast } = require('../src/wsHub')
const { points, simulate } = require('../src/simulator')
const id = crypto.randomUUID()

async function run() {
  const server = app.listen(0, '127.0.0.1')
  attach(server)
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  let socket, userId
  try {
    await db.match.create({ data: { id, teamA: 'India', teamB: 'Australia' } })
    const signup = await fetch(base + '/api/auth/signup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: id + '@example.org', name: 'Fan', password: crypto.randomUUID() })
    })
    const { token, user } = await signup.json()
    userId = user.id
    async function post(route, body) {
      const response = await fetch(base + '/api/matches/' + id + route, {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      assert.equal(response.status, 200)
    }
    const events = []
    socket = new WebSocket(base.replace('http', 'ws') + '/ws?matchId=' + id + '&since=0')
    socket.on('message', data => events.push(JSON.parse(data)))
    await once(socket, 'open')
    await post('/predictions', { innings: 1, over: 0, bucket: '6-10' })
    await post('/chat', { text: 'Good game' })
    await Promise.all(Array.from({ length: 6 }, () => simulate(id)))
    for (let i = 0; i < 80 && (!events.some(e => e.type === 'leaderboard') || !events.some(e => e.type === 'commentary' && e.seq === 6)); i++) {
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    const balls = events.filter(e => e.type === 'ball')
    assert.deepEqual(balls.map(b => b.seq), [1,2,3,4,5,6])
    const total = balls.reduce((n, b) => n + b.runs, 0)
    const expected = points(total, '6-10')
    assert.equal(events.find(e => e.type === 'leaderboard').leaderboard[0].points, expected)
    assert.equal(events.find(e => e.type === 'chat').text, 'Good game')
    assert.ok(events.findIndex(e => e.type === 'commentary' && e.seq === 6) > events.findIndex(e => e.type === 'ball' && e.seq === 6))
    // Reconnect after ball 5. Replay sends 6, then mimic a late Redis echo.
    socket.close()
    await once(socket, 'close')
    const replay = []
    socket = new WebSocket(base.replace('http', 'ws') + '/ws?matchId=' + id + '&since=5')
    socket.on('message', data => replay.push(JSON.parse(data)))
    await once(socket, 'message')
    const next = once(socket, 'message')
    broadcast(id, balls[5])
    broadcast(id, { type: 'commentary', seq: 6, commentary: 'Updated line' })
    await next
    assert.deepEqual(replay.map(e => [e.type, e.seq]), [['ball', 6], ['commentary', 6]])
    console.log('PASS replay suppresses a delayed ball but keeps commentary')
    console.log('PASS six concurrent deliveries, chat, commentary, leaderboard. Runs', total, 'points', expected)
  } finally {
    socket?.terminate()
    server.close()
    server.closeAllConnections()
    const where = { matchId: id }
    await db.chat.deleteMany({ where })
    await db.prediction.deleteMany({ where })
    await db.ball.deleteMany({ where })
    await db.match.deleteMany({ where: { id } })
    if (userId) await db.user.delete({ where: { id: userId } })
    await db.$disconnect()
  }
}

run().catch(e => { console.error('FAIL', e.message); process.exitCode = 1 })
