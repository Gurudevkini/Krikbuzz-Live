const WebSocket = require('ws')
const assert = require('node:assert/strict')
const { setTimeout: sleep } = require('node:timers/promises')
const origin = (process.env.BASE_URL || 'http://127.0.0.1:4000').replace(/\/$/, '')
const clients = []
const errors = []
const start = Date.now()
function join(since) {
  const socket = new WebSocket(origin.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + since, { handshakeTimeout: 18000 })
  const client = { socket, since, times: new Map(), seq: since }
  clients.push(client)
  socket.on('error', err => errors.push(err.message))
  socket.on('message', data => {
    const event = JSON.parse(data)
    if (event.type !== 'ball') return
    if (event.seq !== client.seq + 1) errors.push('Expected ' + (client.seq + 1) + ' got ' + event.seq)
    client.seq = event.seq
    client.times.set(event.seq, Date.now())
  })
  return client
}
async function until(ready) {
  while (!ready()) {
    if (errors.length || Date.now() - start > 80000) throw Error(errors[0] || 'Timeout')
    await sleep(80)
  }
}
async function main() {
  const response = await fetch(origin + '/api/matches', {cache:'no-store'})
  const {matches} = await response.json()
  const cursor = matches.find(m => m.id === 'demo').lastSeq
  assert.ok(cursor > 0)
  console.log('Cursor', cursor)
  const fans = []
  for (let i=0; i<50; i++) {
    fans.push(join(cursor))
    await sleep(100)
  }
  await until(() => fans.every(f=>f.times.size > 0))
  const first = Math.max(...fans.map(f=>f.seq)) + 1
  await until(() => fans.every(f=>f.seq >= first + 4))
  const spreads = []
  for (let seq=first;seq<first+5;seq++) {
    const times = fans.map(f=>f.times.get(seq))
    assert.ok(times.every(Number.isFinite))
    spreads.push(Math.max(...times)-Math.min(...times))
  }
  console.log('50 fans, five shared balls starting at', first, 'first-to-last arrival spreads (ms)', spreads)
  const one = [...fans[0].times.entries()].filter(([n])=>n>=first).map(([,t])=>t)
  console.log('One fan inter-arrival times (ms)',one.slice(1).map((v,i)=>v-one[i]))
  const last = fans[0].seq
  for (const f of fans.slice(0,49)) f.socket.terminate()
  await sleep(10000)
  const through = fans[49].seq
  assert.ok(through > last)
  const rejoined = join(last)
  await until(()=>rejoined.seq>=through+2)
  assert.deepEqual(errors,[])
  console.log('10s offline after',last,'reference through',through,'received', [...rejoined.times.keys()])
  console.log('PASS ordered delivery. Spread is not server-to-client latency.')
}
main().catch(e=>{console.error('FAIL',e.message,errors.length);process.exitCode=1}).finally(()=>clients.forEach(c=>c.socket.terminate()))
