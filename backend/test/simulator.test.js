const test = require('node:test')
const assert = require('node:assert/strict')
const { outcome, nextBall } = require('../src/simulator')

test('100 equal intervals give the six required weights', () => {
  const counts = {}
  for (let i = 0; i < 100; i++) {
    const result = outcome((i + .5) / 100)
    counts[result] = (counts[result] || 0) + 1
  }
  assert.deepEqual(counts, { 0: 30, 1: 35, 2: 15, 4: 10, 6: 5, W: 5 })
})

test('20 overs per innings, seq continues into the next match cycle', () => {
  let ball
  for (let i = 0; i < 241; i++) {
    ball = nextBall(ball, .4)
    assert.equal(ball.seq, i + 1)
    assert.equal(ball.innings, Math.floor(i / 120) % 2 + 1)
    assert.equal(ball.over, Math.floor(i / 6) % 20)
    assert.equal(ball.ballInOver, i % 6 + 1)
  }
  assert.equal(ball.cycle, 2)
})

test('ten wickets end an innings early', () => {
  let ball
  for (let i = 0; i < 10; i++) ball = nextBall(ball, .99)
  assert.equal(ball.wickets, 10)
  ball = nextBall(ball, .1)
  assert.deepEqual([ball.seq, ball.innings, ball.wickets, ball.ballInOver], [11, 2, 0, 1])
})
