const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const db = require('./db')

// Local sessions expire on restart unless a stable signing key is configured.
const key = process.env.JWT_SECRET || require('node:crypto').randomBytes(32)

function session({ id, email, name, role }) {
  const token = jwt.sign({ id, role }, key, { expiresIn: '7d' })
  return { token, user: { id, email, name, role } }
}

function requireUser(req, res, next) {
  const token = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  try {
    req.user = jwt.verify(token, key)
    next()
  } catch {
    res.status(401).json({ error: 'Sign in required' })
  }
}

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' })
  next()
}

function credentials(body) {
  const { email, password } = body || {}
  if (typeof email !== 'string' || typeof password !== 'string') return null
  if (!/^\S+@\S+\.\S+$/.test(email.trim()) || !password || Buffer.byteLength(password) > 72) return null
  return { email: email.trim().toLowerCase(), password }
}

async function signup(req, res) {
  const data = credentials(req.body)
  const name = req.body?.name
  if (!data || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Valid email, password and name required' })
  }
  const passwordHash = await bcrypt.hash(data.password, 10)
  // Never take a role from the signup form.
  const user = await db.user.create({ data: { email: data.email, name: name.trim(), passwordHash } })
  res.json(session(user))
}

async function login(req, res) {
  const data = credentials(req.body)
  const user = data && await db.user.findUnique({ where: { email: data.email } })
  if (!user || !await bcrypt.compare(data.password, user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid credentials' })
  }
  res.json(session(user))
}

async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase()
  const password = process.env.ADMIN_PASSWORD
  if (!email || !password) return
  const passwordHash = await bcrypt.hash(password, 10)
  await db.user.upsert({
    where: { email }, update: { role: 'admin', passwordHash },
    create: { name: 'Admin', email, passwordHash, role: 'admin' }
  })
}

module.exports = { signup, login, seedAdmin, requireUser, adminOnly }
