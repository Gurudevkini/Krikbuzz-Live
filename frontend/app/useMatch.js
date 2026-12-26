import { useEffect, useState } from 'react'

// Render export and API share the same host. Vercel has explicit public URLs.
const defaultApi = typeof window !== 'undefined' && process.env.NODE_ENV === 'production'
  ? window.location.origin : 'http://localhost:4000'
const api = (process.env.NEXT_PUBLIC_API_URL || defaultApi).replace(/\/$/, '')
const ws = (process.env.NEXT_PUBLIC_WS_URL || api.replace(/^http/, 'ws')).replace(/\/$/, '')
export const match = '/matches/demo'

export async function request(path, body) {
  const token = localStorage.getItem('token')
  const response = await fetch(api + '/api' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(15000), cache: 'no-store'
  })
  const data = await response.json()
  if (!response.ok) throw Error(data.error || 'Request failed')
  return data
}

export function useMatch(setError) {
  const [balls, setBalls] = useState([])
  const [status, setStatus] = useState('Loading')
  const [messages, setMessages] = useState([])
  const [picks, setPicks] = useState([])
  const [leaders, setLeaders] = useState([])
  const [summary, setSummary] = useState(null)

  useEffect(() => {
    let stopped = false
    let socket, timer
    let delay = 1000
    let ready = false
    let cursor = Number(localStorage.getItem('lastSeq')) || 0

    function remember(seq) {
      cursor = seq
      localStorage.setItem('lastSeq', String(seq))
    }

    async function refreshPanels() {
      const [chat, board, crowd] = await Promise.all(['chat', 'leaderboard', 'predictions'].map(p => request(match + '/' + p)))
      if (stopped) return
      setMessages(old => [...chat.messages, ...old.filter(m => m.id > (chat.messages.at(-1)?.id || 0))].slice(-40))
      setLeaders(board.leaderboard)
      setPicks(crowd.predictions)
    }

    function retry() {
      if (stopped) return
      setStatus('Reconnecting')
      timer = setTimeout(connect, delay)
      delay = Math.min(15000, delay * 2)
    }

    async function connect() {
      try {
        if (!ready) {
          // Rebuild the score after a reload. A cursor alone cannot recover the totals.
          const { matches } = await request('/matches')
          const end = matches.find(m => m.id === 'demo').lastSeq
          const { balls } = await request(match + '/balls?since=' + Math.max(0, end - 240))
          if (stopped) return
          setBalls(balls)
          remember(balls.at(-1)?.seq || 0)
          ready = true
        }
        socket = new WebSocket(ws + '/ws?matchId=demo&since=' + cursor)
        socket.onopen = () => {
          if (stopped) return
          setStatus('Live')
          delay = 1000
          refreshPanels().catch(e => setError(e.message))
        }
        socket.onclose = retry
        socket.onerror = () => socket.close()
        socket.onmessage = ({ data }) => {
          if (stopped) return
          const event = JSON.parse(data)
          if (event.type === 'ball' && event.seq > cursor) {
            if (event.seq !== cursor + 1) return socket.close()
            remember(event.seq)
            setBalls(old => [...old, event].slice(-240))
            if (event.innings === 1 && event.over === 0 && event.ballInOver === 1) {
              setPicks(old => old.filter(p => p.cycle === event.cycle))
            }
            if (event.isWicket && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              new Notification(`WICKET! ${event.bowler} dismisses ${event.batsman}`, { body: event.commentary })
            }
          }
          if (event.type === 'commentary') setBalls(old => old.map(b => b.seq === event.seq ? { ...b, commentary: event.commentary } : b))
          if (event.type === 'chat') setMessages(old => [...old.filter(m => m.id !== event.id), event].slice(-40))
          if (event.type === 'prediction') setPicks(old => [...old, event.prediction])
          if (event.type === 'leaderboard') setLeaders(event.leaderboard)
          if (event.type === 'summary') setSummary(event)
        }
      } catch (error) {
        if (!stopped) { setError(error.message); retry() }
      }
    }
    connect()
    return () => { stopped = true; clearTimeout(timer); socket?.close() }
  }, [setError])
  return { balls, status, picks, leaders, messages, summary }
}
