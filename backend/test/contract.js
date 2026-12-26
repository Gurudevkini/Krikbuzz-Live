require('dotenv').config({ quiet: true })
const assert = require('node:assert/strict')
const reconnect = require('./reconnect')
const base = (process.env.BASE_URL || 'http://localhost:4000').replace(/\/$/, '')
const path = '/matches/demo'
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function call(route, body, status = 200, token) {
  const res = await fetch(base + '/api' + route, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(60000),
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: JSON.stringify(body)
  })
  assert.equal(res.status, status, route + ' expected ' + status + ', received ' + res.status)
  const data = await res.json()
  if (status >= 400) assert.equal(typeof data.error, 'string')
  return data
}

async function current() {
  const { matches } = await call('/matches')
  const { lastSeq } = matches.find(m => m.id === 'demo')
  assert.ok(Number.isInteger(lastSeq))
  const since = Math.max(0, lastSeq - 10)
  const { balls } = await call(path + '/balls?since=' + since)
  assert.ok(balls.length && balls.every((b, i) => b.seq === since + i + 1))
  for (const key of ['innings','over','ballInOver','runs','isWicket','batsman','bowler','commentary','cycle']) {
    assert.ok(key in balls[0], key)
  }
  assert.equal(balls[0].isExtra, false)
  return balls.at(-1)
}

async function main() {
  assert.deepEqual(await call('/health'), { status: 'ok' })
  console.log('PASS health')
  // Disposable test account. Never print its password or token.
  const fan = { email: crypto.randomUUID() + '@example.org', password: crypto.randomUUID(), name: 'Contract fan' }
  const signup = await call('/auth/signup', { ...fan, role: 'admin' })
  assert.equal(signup.user.role, 'fan')
  assert.ok(signup.token && !signup.user.passwordHash)
  const { token, user } = await call('/auth/login', fan)
  assert.ok(token && user.id === signup.user.id)
  await call(path + '/simulate', {}, 401)
  await call(path + '/simulate', {}, 403, token)
  await call(path + '/chat', {}, 401)
  await call(path + '/predictions', {}, 401)
  console.log('PASS signup, login, 401, 403')
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const admin = await call('/auth/login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })
    assert.equal(admin.user.role, 'admin')
    const before = await current()
    const { ball } = await call(path + '/simulate', {}, 200, admin.token)
    assert.ok(ball.seq > before.seq)
    console.log('PASS seeded admin simulation')
  } else console.log('NOT VERIFIED seeded admin credentials absent')

  let last = await current()
  console.log('PASS match cursor, ordered REST balls and fields')
  // Avoid a cycle boundary during the two requests.
  for (let i = 0; i < 25 && last.innings === 2 && (last.over >= 18 || last.wickets === 10); i++) {
    await sleep(2000)
    last = await current()
  }
  const pick = { innings: 2, over: 19, bucket: '6-10' }
  await call(path + '/predictions', { ...pick, innings: last.innings, over: 0 }, 400, token)
  const { prediction } = await call(path + '/predictions', pick, 200, token)
  assert.equal(prediction.cycle, last.cycle)
  await call(path + '/predictions', pick, 409, token)
  const { leaderboard } = await call(path + '/leaderboard')
  assert.ok(leaderboard.some(row => row.userId === user.id))
  console.log('PASS locked over, valid pick, duplicate, leaderboard')

  await call(path + '/chat', { text: 'idiot' }, 422, token)
  await Promise.all(Array.from({ length: 5 }, (_, i) => call(path + '/chat', { text: 'Nice play ' + i }, 200, token)))
  await call(path + '/chat', { text: 'Sixth' }, 429, token)
  console.log('PASS moderation 422, five accepted, sixth 429')
  const ask = async question => (await call(path + '/ask', { question }, 200, token)).answer
  assert.match(await ask('What is the score?'), /\d+\/\d+/)
  assert.equal(await ask('What is the weather?'), "I don't have that data from this match yet.")
  console.log('PASS grounded score and unknown answer')
  await reconnect()
}

main().catch(error => {
  console.error('FAIL', error.message)
  process.exitCode = 1
})
