const test = require('node:test')
const assert = require('node:assert/strict')
const { points, buckets, nextBall } = require('../src/simulator')
const { facts } = require('../src/ai')

test('bucket boundaries and distance', () => {
  for (const [total, expected] of [[5,[10,3,0]],[6,[3,10,3]],[10,[3,10,3]],[11,[0,3,10]]]) {
    assert.deepEqual(buckets.map(b => points(total, b)), expected)
  }
})

test('facts count the last completed over, not the partial one', () => {
  const balls = []
  for (const n of [.4,.4,.99,.95,.9,.4,.8]) balls.push(nextBall(balls.at(-1), n))
  assert.deepEqual(facts(balls), { score:13, wickets:2, overs:'1.1', lastOverRuns:9, topScorer:'Kohli (11)', topBowler:'Hazlewood (2)' })
})
