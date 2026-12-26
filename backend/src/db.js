const { PrismaClient } = require('@prisma/client')
const db = new PrismaClient()

async function leaderboard(matchId) {
  const totals = await db.prediction.groupBy({
    by: ['userId'], where: { matchId }, _sum: { points: true }
  })
  const users = await db.user.findMany({
    where: { id: { in: totals.map(t => t.userId) } }, select: { id: true, name: true }
  })
  const names = new Map(users.map(u => [u.id, u.name]))
  return totals.map(t => ({ userId: t.userId, name: names.get(t.userId), points: t._sum.points || 0 }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
}
db.leaderboard = leaderboard
module.exports = db
