const router = require('express').Router()
const db = require('./db')
const { signup, login, requireUser, adminOnly } = require('./auth')
const { simulate, buckets } = require('./simulator')
const hub = require('./wsHub')
const ai = require('./ai')
const path = '/matches/:id'

router.get('/health', (req, res) => res.json({ status: 'ok' }))
router.post('/auth/signup', signup)
router.post('/auth/login', login)
router.get('/matches', async (req, res) => {
  const rows = await db.match.findMany({
    include: { balls: { orderBy: { seq: 'desc' }, take: 1, select: { seq: true } } }
  })
  res.json({ matches: rows.map(({ balls, ...match }) => ({ ...match, lastSeq: balls[0]?.seq || 0 })) })
})

router.get('/matches/:id/balls', async (req, res) => {
  const since = Number(req.query.since ?? 0)
  if (!Number.isSafeInteger(since) || since < 0 || since > 2147483647) return res.status(400).json({ error: 'Invalid since' })
  const balls = await db.ball.findMany({
    where: { matchId: req.params.id, seq: { gt: since } }, orderBy: { seq: 'asc' }
  })
  res.json({ balls })
})

router.post('/matches/:id/simulate', requireUser, adminOnly, async (req, res) => {
  const ball = await simulate(req.params.id)
  if (!ball) return res.status(404).json({ error: 'Match not found' })
  res.json({ ball })
})


router.use(path, async (req, res, next) => {
  if (!await db.match.findUnique({ where: { id: req.params.id } })) {
    return res.status(404).json({ error: 'Match not found' })
  }
  next()
})

router.post(path + '/predictions', requireUser, async (req, res) => {
  const { innings, over, bucket } = req.body || {}
  if (![1, 2].includes(innings) || !Number.isInteger(over) || over < 0 || over > 19 || !buckets.includes(bucket)) {
    return res.status(400).json({ error: 'Invalid prediction' })
  }
  const matchId = req.params.id
  await hub.locked(matchId, async () => {
    const last = await db.ball.findFirst({ where: { matchId }, orderBy: { seq: 'desc' } })
    const cycle = last?.cycle || 1
    const key = { userId: req.user.id, matchId, cycle, innings, over }
    const existing = await db.prediction.findFirst({ where: key })
    if (existing) return res.status(409).json({ error: 'Already predicted' })
    if (last && (innings < last.innings || (innings === last.innings && (over <= last.over || last.wickets === 10)))) {
      return res.status(400).json({ error: 'Over locked' })
    }
    const prediction = await db.prediction.create({ data: { ...key, bucket } })
    hub.broadcast(matchId, { type: 'prediction', prediction })
    res.json({ prediction })
  })
})

router.get(path + '/predictions', async (req, res) => {
  const matchId = req.params.id
  const last = await db.ball.findFirst({ where: { matchId }, orderBy: { seq: 'desc' } })
  const predictions = await db.prediction.findMany({ where: { matchId, cycle: last?.cycle || 1 } })
  res.json({ predictions })
})

router.get(path + '/leaderboard', async (req, res) => {
  res.json({ leaderboard: await db.leaderboard(req.params.id) })
})

const recent = new Map()
router.post(path + '/chat', requireUser, async (req, res) => {
  const text = req.body?.text
  if (typeof text !== 'string' || !text.trim() || text.length > 300) return res.status(400).json({ error: 'Enter 1–300 characters' })
  const userId = req.user.id
  const now = Date.now()
  // Reserve a slot before moderation so parallel requests cannot exceed five.
  const times = recent.get(userId) || new Set()
  for (const item of times) if (now - item.time >= 10000) times.delete(item)
  if (times.size >= 5) return res.status(429).json({ error: 'Five messages per 10 seconds' })
  const slot = { time: now }
  times.add(slot)
  recent.set(userId, times)
  setTimeout(() => {
    times.delete(slot)
    if (!times.size) recent.delete(userId)
  }, 10000).unref()
  if (await ai.abusive(text)) {
    times.delete(slot)
    return res.status(422).json({ error: 'Please keep chat respectful' })
  }
  const { name } = await db.user.findUnique({ where: { id: userId } })
  const matchId = req.params.id
  const message = await db.chat.create({ data: { matchId, userId, name, text: text.trim() } })
  hub.broadcast(matchId, { type: 'chat', ...message })
  res.json({ message })
})

router.get(path + '/chat', async (req, res) => {
  const messages = await db.chat.findMany({ where: { matchId: req.params.id }, orderBy: { id: 'desc' }, take: 40 })
  res.json({ messages: messages.reverse() })
})

router.post(path + '/ask', async (req, res) => {
  const question = req.body?.question
  if (typeof question !== 'string' || !question.trim() || question.length > 300) {
    return res.status(400).json({ error: 'Enter a short question' })
  }
  res.json({ answer: await ai.ask(req.params.id, question) })
})
module.exports = router
