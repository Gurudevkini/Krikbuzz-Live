function total(balls) {
  return balls.reduce((n, ball) => n + ball.runs, 0)
}

export function Dot({ ball }) {
  const value = ball.isWicket ? 'W' : ball.runs
  return <span className={'dot run' + value}>{value}</span>
}

export default function Score({ balls, status }) {
  const last = balls.at(-1)
  const second = last?.innings === 2
  const innings = balls.filter(b => b.cycle === last.cycle && b.innings === last.innings)
  const score = total(innings)
  const target = total(balls.filter(b => b.cycle === last.cycle && b.innings === 1)) + 1
  const rate = score * 6 / (innings.length || 1)
  const recent = innings.slice(-12)
  const momentum = total(recent) - recent.filter(b => b.isWicket).length * 4
  const wickets = last?.wickets || 0
  // Illustrative estimate based on scoring pace and wickets, not betting odds.
  const par = second ? (target - 1) / 20 : 8
  const confidence = Math.min(1, innings.length / 36)
  const estimate = 50 + (rate - par) * 5 * confidence - wickets * 2
  const chance = Math.round(Math.max(1, Math.min(99, estimate)))
  const win = !last ? 50 : second && score >= target ? 100 : second && (wickets === 10 || innings.length === 120) ? 0 : chance
  const team = second ? 'AUS' : 'IND'
  return <section className="board" aria-label="Live scoreboard">
    <div className="teams flex items-center gap-3">
      <span className="flag india"/>India <small>vs</small> <span className="flag aus"/>Australia
      <span className="live ml-auto"><i className={status === 'Live' ? 'on' : ''}/>{status}</span>
    </div>
    <div className="stats">
      <div>
        <div className="eyebrow">{team} batting · Innings {second ? 2 : 1}</div>
        <div className="score" data-testid="score">{score}/{wickets} <span>{Math.floor(innings.length / 6)}.{innings.length % 6} ov</span></div>
      </div>
      <div><div className="eyebrow">Run rate</div><b>{rate.toFixed(2)}</b></div>
      <div><div className="eyebrow">{team} win est.</div><b>{win}%</b>
        <div className="bar"><div style={{ width: win + '%' }}/></div>
      </div>
      <div className="momentum">
        <div className="eyebrow">Momentum · last 12</div>
        <div className="flex gap-1 items-end h-8" aria-label={'Momentum ' + momentum}>
          {Array.from({ length: 12 }, (_, i) => {
            const ball = recent[i - 12 + recent.length]
            return <i key={i} style={{ height: ball ? (ball.isWicket ? 24 : 6 + ball.runs * 4) : 4,
              background: !ball ? '#ffffff30' : ball.isWicket ? '#ff8274' : ball.runs >= 4 ? '#bdf878' : '#9ad3bf' }}/>
          })}
        </div>
      </div>
    </div>
    <div className="strip flex items-center gap-2">
      <span className="eyebrow">This over</span>
      {innings.filter(b => b.over === last.over).map(ball => <Dot ball={ball} key={ball.seq}/>)}
      <span className="ml-auto">{second ? 'Target ' + target : 'T20 · 20 overs'}</span>
    </div>
  </section>
}
