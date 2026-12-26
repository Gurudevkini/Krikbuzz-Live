require('dotenv').config({ quiet: true })
const express = require('express')
const db = require('./db')
const { seedAdmin } = require('./auth')
const { simulate } = require('./simulator')

const app = express()
app.use(require('cors')())
app.use(express.json())
app.use('/api', require('./routes'))
// Only expose Next's public export. The source tree and .env stay private.
app.use(express.static(require('node:path').join(__dirname, '../../frontend/out')))
app.use((req, res) => res.status(404).json({ error: 'Not found' }))
app.use((err, req, res, next) => {
  if (err.code === 'P2002') return res.status(409).json({ error: 'Already exists' })
  if (err.status === 400) return res.status(400).json({ error: 'Invalid JSON' })
  res.status(err.status || 500).json({ error: 'Request failed' })
})

async function start() {
  if (!process.env.DATABASE_URL) throw Error('Set DATABASE_URL in backend/.env')
  if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
    throw Error('Set JWT_SECRET in production')
  }
  await db.match.upsert({
    where: { id: 'demo' }, update: {},
    create: { id: 'demo', teamA: 'India', teamB: 'Australia' }
  })
  await seedAdmin()
  const server = app.listen(process.env.PORT || 4000, '0.0.0.0')
  require('./wsHub').attach(server)
  async function tick() {
    try { await simulate('demo') }
    catch (err) { console.error('Simulator failed', err.code) }
    finally { setTimeout(tick, 2500) }
  }
  tick()
}

if (require.main === module) start().catch(err => {
  console.error(err.code || err.message)
  process.exit(1)
})
module.exports = app
