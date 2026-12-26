// Each interval's width is its probability. A wicket scores zero.
function outcome(n) {
  if (n < .30) return 0
  if (n < .65) return 1
  if (n < .80) return 2
  if (n < .90) return 4
  if (n < .95) return 6
  return 'W'
}

const india = ['Rohit', 'Gill', 'Kohli', 'Iyer', 'Rahul', 'Hardik', 'Jadeja', 'Axar', 'Shami', 'Bumrah', 'Siraj']
const australia = ['Head', 'Marsh', 'Smith', 'Inglis', 'Maxwell', 'Green', 'Carey', 'Cummins', 'Starc', 'Zampa', 'Hazlewood']

function nextBall(last, random = Math.random()) {
  const ended = last && (last.wickets === 10 || (last.over === 19 && last.ballInOver === 6))
  const innings = ended ? 3 - last.innings : (last?.innings ?? 1)
  const cycle = (last?.cycle ?? 1) + (ended && innings === 1 ? 1 : 0)
  // All balls are legal. Only the innings counters restart.
  const count = !last || ended ? 0 : last.over * 6 + last.ballInOver
  const over = Math.floor(count / 6)
  const fallen = !last || ended ? 0 : last.wickets
  const batting = innings === 1 ? india : australia
  const fielding = innings === 1 ? australia : india
  const batsman = batting[fallen]
  const bowler = fielding[10 - over % 5]
  const result = outcome(random)
  const isWicket = result === 'W'
  const runs = isWicket ? 0 : result
  const commentary = isWicket ? `${bowler} dismisses ${batsman}.` :
    `${bowler} to ${batsman}, ${runs} run${runs === 1 ? '' : 's'}.`
  return {
    seq: (last?.seq ?? 0) + 1, cycle, innings, over, ballInOver: count % 6 + 1,
    runs, isWicket, isExtra: false, batsman, bowler, commentary,
    wickets: fallen + Number(isWicket)
  }
}

const buckets = ['0-5', '6-10', '11+']

function points(total, bucket) {
  const actual = total <= 5 ? 0 : total <= 10 ? 1 : 2
  return [10, 3, 0][Math.abs(actual - buckets.indexOf(bucket))]
}

function overEnded(ball) {
  return ball.ballInOver === 6 || ball.wickets === 10
}

// Save points in the same transaction as the closing ball. Null means unscored.
async function settle(tx, { matchId, cycle, innings, over }) {
  const where = { matchId, cycle, innings, over }
  const result = await tx.ball.aggregate({ where, _sum: { runs: true } })
  for (const bucket of buckets) {
    await tx.prediction.updateMany({
      where: { ...where, bucket, points: null },
      data: { points: points(result._sum.runs, bucket) }
    })
  }
}

async function insertBall(matchId) {
  const db = require('./db')
  return db.$transaction(async tx => {
    // Serialize the timer and admin clicks before reading the latest sequence.
    const rows = await tx.$queryRaw`SELECT id FROM "Match" WHERE id = ${matchId} FOR UPDATE`
    if (!rows.length) return null
    const last = await tx.ball.findFirst({ where: { matchId }, orderBy: { seq: 'desc' } })
    const ball = await tx.ball.create({ data: { matchId, ...nextBall(last) } })
    if (overEnded(ball)) await settle(tx, ball)
    return ball
  })
}

function simulate(matchId) {
  const hub = require('./wsHub')
  return hub.locked(matchId, async () => {
    const ball = await insertBall(matchId)
    if (!ball) return null
    hub.broadcast(matchId, { type: 'ball', ...ball })
    // Never wait for a model before delivering this ball or starting the next.
    require('./ai').commentary(ball).catch(() => console.warn('Commentary update failed'))
    if (overEnded(ball)) {
      const leaderboard = await require('./db').leaderboard(matchId)
      hub.broadcast(matchId, { type: 'leaderboard', leaderboard })
    }
    if (ball.wickets === 10 || (ball.over === 19 && ball.ballInOver === 6)) {
      require('./ai').inningsSummary(matchId, ball.cycle, ball.innings).catch(() => console.warn('Summary failed'))
    }
    return ball
  })
}

module.exports = { simulate, nextBall, outcome, points, buckets }
