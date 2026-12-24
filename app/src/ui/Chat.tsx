// The chat with the local AI, always at hand in the bottom right corner of the screen.
import { useEffect, useRef, useState } from 'react'
import { useAssist } from '../ai/assist'
import { aiKnown, chosenModels, useAI } from '../ai/aiStore'
import { useLocked } from '../lib/online'
import { useStore } from '../store'
import { Icon } from './Icon'
import { Call } from './Call'
import { unlockAudio } from '../lib/piper'
import { aiAllowed } from './uiStore'

/** Speech to text by the browser itself (Chrome, Edge, Safari). Not local: the browser may send the sound to its maker's service. */
export type Recognition = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; abort: () => void; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: (e: { error: string }) => void; onend: () => void }
const SpeechAPI = (window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition })
const Speech = SpeechAPI.SpeechRecognition ?? SpeechAPI.webkitSpeechRecognition
const VOICE_LANGS = [['uk-UA', 'Українська'], ['en-US', 'English'], ['ru-RU', 'Русский'], ['pl-PL', 'Polski'], ['de-DE', 'Deutsch']]
const VOICE_NOTE = 'Speech is recognised by your browser, which may send the audio to its online service.'
const SUGGESTIONS = ['How big is each room?', 'Turn the sofa around', 'Paint the bedroom walls light green']

/** Ukrainian when the browser lists it at all (an English system is common with Ukrainian speakers), else the browser's language. */
const defaultLang = () => {
  const wanted = [...navigator.languages].some((l) => l.startsWith('uk')) ? 'uk' : navigator.language.slice(0, 2)
  return VOICE_LANGS.find(([id]) => id.startsWith(wanted))?.[0] ?? 'en-US'
}

/** The message box with voice input and send, as in a chat app. */
function Composer({ onCall }: { onCall: (lang: string) => void }) {
  const a = useAssist()
  const busy = useAI((s) => !!s.busy) || !!a.busy
  const flatId = useStore((s) => s.flatId)
  const [text, setText] = useState('')
  const [on, setOn] = useState(false)
  const [voiceError, setVoiceError] = useState('')
  const [lang, setLang] = useState(() => localStorage.getItem('planner-voice-lang') ?? defaultLang())
  const rec = useRef<Recognition | null>(null)
  const hush = () => { rec.current?.abort(); rec.current = null; setOn(false) }
  useEffect(() => () => rec.current?.abort(), [])

  const speak = () => {
    if (on) { rec.current?.stop(); return }
    const r = new Speech!(), before = text.trim()
    r.lang = lang; r.interimResults = true; r.continuous = true
    r.onresult = (e) => { if (rec.current === r) setText([before, Array.from(e.results, (q) => q[0].transcript).join('').trim()].filter(Boolean).join(' ')) }
    r.onerror = (e) => { if (e.error !== 'aborted') setVoiceError(e.error === 'not-allowed' ? 'The microphone is blocked for this page.' : e.error === 'no-speech' ? 'Nothing was heard.' : 'Voice input failed: ' + e.error) }
    r.onend = () => { if (rec.current === r) setOn(false) }
    rec.current = r; setVoiceError('')
    try { r.start(); setOn(true) } catch { setVoiceError('Voice input could not start.') }
  }
  const send = async () => {
    const q = text.trim()
    if (!q || busy) return
    const count = () => { const c = useAssist.getState().chat; return c?.flatId === flatId ? c.messages.length : 0 }
    const before = count()
    hush(); setText('')
    await useAssist.getState().send(q)
    if (count() <= before) setText((t) => t || q) // nothing was answered: the question comes back
  }
  return (<>
    {a.error && <div className="warn">⚠ {a.error}</div>}
    {voiceError && <div className="warn">⚠ {voiceError}</div>}
    <div className="composer">
      <textarea rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder={on ? 'Listening…' : 'Ask or tell me what to change…'} aria-label="Message"
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
      <div className="composer-row">
        {Speech && (<>
          <button className={'ibtn' + (on ? ' on' : '')} onClick={speak} aria-pressed={on} title={(on ? 'Stop listening. ' : 'Speak. ') + VOICE_NOTE} aria-label="Voice input"><Icon n="mic" size={16} /></button>
          <select value={lang} disabled={on} title={VOICE_NOTE} aria-label="Voice language" onChange={(e) => { setLang(e.target.value); localStorage.setItem('planner-voice-lang', e.target.value) }}>{VOICE_LANGS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
        </>)}
        <span className="grow" />
        {Speech && <button className="ibtn" onClick={() => { hush(); onCall(lang) }} disabled={busy} title={'Voice call: speak, and the answer is read aloud. ' + VOICE_NOTE} aria-label="Start a voice call"><Icon n="phone" size={16} /></button>}
        {a.busy === 'chat'
          ? <button className="ibtn send" onClick={a.cancel} title="Stop" aria-label="Stop"><Icon n="stop" size={16} /></button>
          : <button className="ibtn send" onClick={send} disabled={busy || !text.trim()} title="Send (Enter)" aria-label="Send"><Icon n="up" size={16} /></button>}
      </div>
    </div>
    {on && <small className="muted">{VOICE_NOTE}</small>}
  </>)
}

function useMessages() {
  const flatId = useStore((s) => s.flatId)
  const chat = useAssist((s) => s.chat)
  return chat?.flatId === flatId ? chat.messages : []
}

function Messages() {
  const busy = useAssist((s) => s.busy)
  const messages = useMessages()
  const last = messages[messages.length - 1]
  const undo = useStore((s) => s.undo)
  const latest = useStore((s) => s.past[s.past.length - 1])
  const log = useRef<HTMLDivElement>(null)
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }) }, [messages.length, last?.content, last?.done?.length])
  return (
    <div className="ai-chat" ref={log} role="log">
      {messages.map((m, i) => (
        <div key={i} className={m.role}>
          {(m.content || !m.done) && <p>{m.content || '…'}</p>}
          {m.done?.map((d, k) => <small key={k}>✓ {d}</small>)}
          {m.undo && m.undo === latest && !busy && <button className="btn sm" onClick={undo}><Icon n="undo" size={13} /> Undo</button>}
        </div>
      ))}
      {busy === 'chat' && last?.role === 'user' && <div className="assistant"><p>…</p></div>}
    </div>
  )
}

/** The assistant: a permanent block of the interface in the bottom right corner, which can be folded down to its title. */
export function ChatDock() {
  const [hidden, setHidden] = useState(() => localStorage.getItem('planner-chat-hidden') === '1')
  const hide = (v: boolean) => { setCall(null); setHidden(v); localStorage.setItem('planner-chat-hidden', v ? '1' : '0') }
  const stage = useStore((s) => s.stage)
  const locked = useLocked()
  const ai = useAI()
  const working = useAssist((s) => !!s.busy)
  const busy = !!ai.busy || working
  const messages = useMessages()
  const ready = !!ai.diag?.ready
  const [call, setCall] = useState<string | null>(null) // language of the voice call that is on
  const shown = aiAllowed && (ready || aiKnown()) && !locked && stage !== 'setup' // the AI tab is where it is set up; nothing to edit in somebody else's flat or before the flat is set up
  useEffect(() => { if (shown && !hidden && useAI.getState().diag === null) useAI.getState().refreshModels() }, [shown, hidden])
  if (!shown) return null
  return (
    <section className={'chat-dock' + (hidden ? ' min' : messages.length || call ? ' full' : '')} aria-label="Assistant">
      <header className="chat-h">
        <Icon n="sparkles" size={16} />
        <div><b>Assistant</b><small>{ready ? chosenModels(ai.settings, ai.models)[0] + ' · on this computer' : ai.diag ? 'Not connected' : ''}</small></div>
        {!hidden && messages.length > 0 && <button className="ibtn" onClick={() => useAssist.getState().clearChat()} title="New chat" aria-label="New chat"><Icon n="plus" size={15} /></button>}
        <button className="ibtn" onClick={() => hide(!hidden)} aria-expanded={!hidden} title={hidden ? 'Show the chat' : 'Hide the chat'} aria-label={hidden ? 'Show the chat' : 'Hide the chat'}><Icon n={hidden ? 'up' : 'down'} size={15} /></button>
      </header>
      {!hidden && (
        <div className="chat-b">
          {!ready ? (
            <div className="chat-off">
              <span>{ai.diag ? 'The chat needs Ollama on your computer.' : 'Checking Ollama…'}</span>
              {ai.diag && <button className="btn sm" onClick={() => useStore.getState().setMode('ai')}>Set it up</button>}
            </div>
          ) : (<>
            {messages.length ? <Messages /> : <div className="chat-ideas">{SUGGESTIONS.map((q) => <button key={q} className="btn sm" disabled={busy} onClick={() => useAssist.getState().send(q)}>{q}</button>)}</div>}
            {call && Speech ? <Call Speech={Speech} lang={call} onEnd={() => setCall(null)} /> : (
              <Composer onCall={(lang) => { speechSynthesis.speak(new SpeechSynthesisUtterance('')); unlockAudio(); setCall(lang) /* speaking must start from a click in Safari */ }} />
            )}
          </>)}
        </div>
      )}
    </section>
  )
}
