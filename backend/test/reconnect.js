const WebSocket = require('ws')
const assert = require('node:assert/strict')
const { setTimeout: sleep } = require('node:timers/promises')
const base = (process.env.BASE_URL || 'http://localhost:4000').replace(/\/$/, '')

async function latest() {
  const { matches } = await (await fetch(base + '/api/matches')).json()
  return matches.find(m => m.id === 'demo').lastSeq
}

function collect(since, through) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(base.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + since)
    const seqs = []
    const timer = setTimeout(() => ws.terminate(), 18000)
    ws.on('error', reject)
    ws.on('message', raw => {
      const event = JSON.parse(raw)
      if (event.type !== 'ball') return
      seqs.push(event.seq)
      if (event.seq >= through) ws.close()
    })
    ws.on('close', () => {
      clearTimeout(timer)
      if (seqs.at(-1) < through || !seqs.length) return reject(Error('Closed early'))
      resolve(seqs)
    })
  })
}

async function testReconnect() {
  const start = await latest()
  const first = await collect(start, start + 1)
  const since = first.at(-1)
  await sleep(10000)
  const missedThrough = await latest()
  assert.ok(missedThrough > since, 'No balls while disconnected')
  const received = await collect(since, missedThrough + 2)
  assert.deepEqual(received, Array.from({ length: missedThrough + 2 - since }, (_, i) => since + i + 1))
  console.log('PASS 10s disconnect, since', since, 'DB through', missedThrough, 'replay + live', received)
}
if (require.main === module) testReconnect().catch(e => { console.error('FAIL', e.message); process.exitCode = 1 })
module.exports = testReconnect
