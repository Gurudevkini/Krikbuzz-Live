const { WebSocketServer, WebSocket } = require('ws')
const db = require('./db')
const rooms = new Map()
const queues = new Map()
let pub = null

// One promise chain per match. A failed job must not block later deliveries.
function locked(id, job) {
  const previous = queues.get(id) || Promise.resolve()
  const result = previous.then(job)
  const tail = result.catch(() => {})
  queues.set(id, tail)
  tail.then(() => {
    if (queues.get(id) === tail) queues.delete(id)
  })
  return result
}

function watching(id) {
  return Boolean(rooms.get(id)?.size)
}

function localBroadcast(id, event) {
  const message = JSON.stringify(event)
  for (const socket of rooms.get(id) || []) {
    if (socket.readyState !== WebSocket.OPEN) continue
    // Redis can deliver a ball after replay already sent it to this fan.
    // Commentary uses the same seq, so deduplicate only ball events.
    if (event.type === 'ball') {
      if (event.seq <= socket.lastBallSeq) continue
      socket.lastBallSeq = event.seq
    }
    if (socket.bufferedAmount > 1024 * 1024) socket.terminate()
    else socket.send(message)
  }
}

function broadcast(id, event) {
  if (pub?.isReady) {
    pub.publish('match:' + id, JSON.stringify(event)).catch(() => localBroadcast(id, event))
    return
  }
  localBroadcast(id, event)
}

async function initRedis() {
  if (!process.env.REDIS_URL || pub) return
  const { createClient } = require('redis')
  pub = createClient({ url: process.env.REDIS_URL })
  const sub = pub.duplicate()
  pub.on('error', err => console.warn('Redis pub error:', err.message))
  sub.on('error', err => console.warn('Redis sub error:', err.message))
  await Promise.all([pub.connect(), sub.connect()])
  await sub.pSubscribe('match:*', (message, channel) => {
    localBroadcast(channel.slice(6), JSON.parse(message))
  })
}

function attach(server) {
  initRedis().catch(err => console.warn('Redis init failed, using local rooms:', err.message))
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 })
  wss.on('connection', (socket, req) => {
    const query = new URL(req.url, 'http://localhost').searchParams
    const matchId = query.get('matchId')
    let since = Number(query.get('since'))
    if (!matchId || !Number.isInteger(since) || since < 0 || since > 2147483647) {
      return socket.close(1008, 'Invalid match or cursor')
    }
    socket.alive = true
    socket.on('pong', () => { socket.alive = true })
    socket.on('error', () => socket.terminate())
    socket.on('close', () => rooms.get(matchId)?.delete(socket))

    // Replay FIRST. The same lock covers insert + broadcast, so nothing can
    // slip between the last DB read and adding this socket to the live room.
    locked(matchId, async () => {
      if (!await db.match.findUnique({ where: { id: matchId } })) return socket.close(1008, 'Unknown match')
      while (socket.readyState === WebSocket.OPEN) {
        const page = await db.ball.findMany({
          where: { matchId, seq: { gt: since } }, orderBy: { seq: 'asc' }, take: 500
        })
        if (socket.readyState !== WebSocket.OPEN) return
        for (const ball of page) {
          socket.send(JSON.stringify({ type: 'ball', ...ball }))
          since = ball.seq
        }
        if (page.length < 500) break
      }
      if (socket.readyState !== WebSocket.OPEN) return
      socket.lastBallSeq = since
      if (!rooms.has(matchId)) rooms.set(matchId, new Set())
      rooms.get(matchId).add(socket)
    }).catch(() => socket.close(1011, 'Replay failed'))
  })

  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!socket.alive) socket.terminate()
      else {
        socket.alive = false
        socket.ping()
      }
    }
  }, 30000)
  heartbeat.unref()
  wss.on('close', () => clearInterval(heartbeat))
}

module.exports = { attach, locked, broadcast, watching }
