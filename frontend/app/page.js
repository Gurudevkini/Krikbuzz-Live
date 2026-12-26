'use client'

import { useEffect, useRef, useState } from 'react'
import { useMatch, match, request } from './useMatch'
import Score, { Dot } from './Score'

function Auth({ close, signedIn }) {
  const dialog = useRef(null)
  const [signup, setSignup] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { dialog.current.showModal() }, [])
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    try {
      const form = Object.fromEntries(new FormData(event.currentTarget))
      const data = await request(signup ? '/auth/signup' : '/auth/login', form)
      localStorage.setItem('token', data.token)
      localStorage.setItem('user', JSON.stringify(data.user))
      signedIn(data.user)
      close()
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }
  return <dialog ref={dialog} onCancel={close} aria-label="Fan account">
    <div className="flex justify-between items-center"><h2>{signup ? 'Create account' : 'Log in'}</h2>
      <button onClick={close} aria-label="Close">✕</button></div>
    <form onSubmit={submit} className="grid gap-3 mt-5">
      {signup && <input aria-label="Name" name="name" placeholder="Name" required maxLength={40}/>}
      <input type="email" name="email" aria-label="Email" placeholder="Email" required/>
      <input type="password" name="password" aria-label="Password" placeholder="Password" required/>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{signup ? 'Sign up' : 'Log in'}</button>
    </form>
    <button className="mt-4 underline" onClick={() => { setSignup(!signup); setError('') }}>
      {signup ? 'Already a fan? Log in' : 'New here? Sign up'}
    </button>
  </dialog>
}

function Predict({ last, picks, user, login, setError, live }) {
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(null)
  const change = last.over === 19 || last.wickets === 10
  const innings = change ? last.innings + 1 : last.innings
  const over = change ? 0 : last.over + 1
  const pool = picks.filter(p => p.cycle === last.cycle && p.innings === innings && p.over === over)
  const mine = pool.find(p => p.userId === user?.id) ||
    (saved?.userId === user?.id && saved?.cycle === last.cycle && saved?.innings === innings && saved?.over === over ? saved : null)
  async function vote(bucket) {
    if (!user) return login()
    setBusy(true)
    try { setSaved((await request(match + '/predictions', { innings, over, bucket })).prediction) }
    catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }
  return <section className="panel predict">
    <div className="flex items-center justify-between">
      <h2>Predict the over</h2><span className="tag">{innings > 2 ? 'Locked' : 'Over ' + (over + 1)}</span>
    </div>
    <p>{innings > 2 ? 'Picks reopen next match.' : 'How many runs will ' + (innings === 1 ? 'India' : 'Australia') + ' score?'}</p>
    <div className="grid grid-cols-3 gap-2 my-3">
      {['0-5','6-10','11+'].map(bucket => {
        const percent = Math.round(100 * pool.filter(p => p.bucket === bucket).length / (pool.length || 1))
        return <button key={bucket} aria-label={'Predict ' + bucket} aria-pressed={mine?.bucket === bucket}
          disabled={!live || !!mine || busy || innings > 2} onClick={() => vote(bucket)}>
          {bucket}<small>{percent}%</small><i style={{ width: percent + '%' }}/>
        </button>
      })}
    </div>
    <p>{mine ? 'Locked · Your pick: ' + mine.bucket : pool.length + ' picks · Exact +10 · Adjacent +3'}</p>
  </section>
}

function Composer({ chat, user, login, setError }) {
  const [value, setValue] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  async function askText(q) {
    setBusy(true)
    try {
      const result = await request(match + '/ask', { question: q })
      setAnswer(result.answer)
      setValue('')
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }
  function voiceAsk() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) return setError('Voice input not supported in this browser')
    const rec = new SR()
    rec.lang = 'en-US'
    setListening(true)
    rec.onresult = e => {
      const text = e.results[0][0].transcript
      setValue(text)
      askText(text)
    }
    rec.onerror = () => setListening(false)
    rec.onend = () => setListening(false)
    rec.start()
  }
  async function submit(event) {
    event.preventDefault()
    if (chat && !user) return login()
    if (!chat) return askText(value)
    setBusy(true)
    try {
      await request(match + '/chat', { text: value })
      setValue('')
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }
  return <>
    <form className="flex gap-2 mt-3" onSubmit={submit}>
      <input placeholder={chat ? 'Join the conversation' : 'Who is the top scorer?'} aria-label={chat ? 'Message' : 'Question'}
        required maxLength={300} value={value} onChange={e => setValue(e.target.value)}/>
      {!chat && <button type="button" onClick={voiceAsk} aria-label="Voice ask" title="Voice ask" disabled={busy || listening}>
        {listening ? '🎙️…' : '🎙️'}
      </button>}
      <button className="primary" disabled={busy}>{busy ? '…' : chat ? 'Send' : 'Ask'}</button>
    </form>
    {answer && <p className="answer" aria-live="polite">{answer}</p>}
  </>
}

export default function Page() {
  const [user, setUser] = useState(null)
  const [modal, setModal] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('Feed')
  const [alerts, setAlerts] = useState('default')
  const { status, balls, leaders, picks, messages, summary } = useMatch(setError)
  const last = balls.at(-1)
  const actions = { user, login: () => setModal(true), setError }
  useEffect(() => {
    setUser(JSON.parse(localStorage.getItem('user') || 'null'))
    if (typeof Notification !== 'undefined') setAlerts(Notification.permission)
  }, [])
  async function enableAlerts() {
    if (typeof Notification === 'undefined') return setError('Notifications not supported')
    setAlerts(await Notification.requestPermission())
  }
  useEffect(() => {
    if (!error) return
    const timer = setTimeout(() => setError(''), 5000)
    return () => clearTimeout(timer)
  }, [error])

  function logout() {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    setUser(null)
  }
  return <main>
    <header className="flex items-center gap-2">
      <span className="logo"/><h1>Krikbuzz <em>Live</em></h1>
      <span className="ml-auto truncate">{user?.name}</span>
      <button onClick={enableAlerts} aria-label="Wicket alerts" title="Wicket notifications">
        {alerts === 'granted' ? '🔔 On' : '🔔 Alerts'}
      </button>
      <button className="primary" onClick={user ? logout : actions.login}>{user ? 'Log out' : 'Log in'}</button>
    </header>
    <Score balls={balls} status={status}/>
    <nav aria-label="Match sections">
      {['Feed','Predict','Chat','Ask','Ranks'].map(name =>
        <button key={name} aria-pressed={tab === name} onClick={() => { setTab(name); window.scrollTo(0,0) }}>{name}</button>)}
    </nav>
    {status === 'Loading' ? <div className="panel animate-pulse h-60" role="status">Loading match…</div> :
    <div className="content">
      <div className={'feed panel ' + (tab === 'Feed' ? 'show' : '')}>
        <div className="flex justify-between items-center"><h2>Ball by ball</h2><span className="tag">Newest first</span></div>
        {summary && <div className="answer" aria-live="polite">
          <strong>Innings {summary.innings} Summary</strong>
          <ul className="list-disc pl-5 mt-1">{summary.highlights.map((h, i) => <li key={i}>{h}</li>)}</ul>
        </div>}
        {!last && <p>Waiting for the first delivery…</p>}
        {balls.slice(-40).reverse().map(ball =>
          <article key={ball.seq} data-seq={ball.seq}>
            <time>{ball.over}.{ball.ballInOver}</time><Dot ball={ball}/>
            <div><strong>{ball.bowler} to {ball.batsman}</strong><p>{ball.commentary}</p></div>
          </article>)}
      </div>
      <aside>
        <div className={tab === 'Predict' ? 'show' : ''}>
          {last ? <Predict last={last} picks={picks} live={status === 'Live'} {...actions}/> : <p>Waiting for play…</p>}
        </div>
        <section className={'panel ask ' + (tab === 'Ask' ? 'show' : '')}>
          <h2><span aria-hidden="true">✦ </span>Ask the Match</h2>
          <Composer {...actions}/>
        </section>
        <section className={'panel ' + (tab === 'Chat' ? 'show' : '')}>
          <h2>Fan chat</h2>
          <div className="chat">
            {!messages.length && <p>Start the conversation.</p>}
            {[...messages].reverse().map(m => <p key={m.id}><strong>{m.name}</strong> {m.text}</p>)}
          </div>
          <Composer chat {...actions}/>
        </section>
        <section className={'panel ' + (tab === 'Ranks' ? 'show' : '')}>
          <h2>Leaderboard</h2>
          {!leaders.length && <p>Make a prediction to join the board.</p>}
          {leaders.slice(0, 20).map((row, i) => <div key={row.userId} className="rank flex gap-3">
            <span>{i+1}</span><strong className="truncate">{row.name}</strong><b className="ml-auto">{row.points} pts</b>
          </div>)}
        </section>
      </aside>
    </div>}
    {modal && <Auth signedIn={setUser} close={() => setModal(false)}/>}
    {error && <div role="alert" className="toast">{error}</div>}
  </main>
}
