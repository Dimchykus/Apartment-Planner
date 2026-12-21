// A voice call with the assistant: listen, send, read the answer aloud, listen again.
// Listening stops while the answer is read, so the assistant does not hear itself.
import { useEffect, useRef, useState } from 'react'
import { useAssist } from '../ai/assist'
import { Icon } from './Icon'
import type { Recognition } from './Chat'
import { play, ukVoice } from '../lib/piper'

type Phase = 'listening' | 'thinking' | 'speaking'
const DONE: Record<string, string> = { uk: 'Готово.', ru: 'Готово.', pl: 'Gotowe.', de: 'Erledigt.', en: 'Done.' }

/** The language the answer is written in: that decides the voice, whatever the microphone is set to. */
const langOf = (text: string, mic: string) =>
  /[іїєґ]/i.test(text) ? 'uk-UA' : /[ыэъё]/i.test(text) ? 'ru-RU' : /[а-я]/i.test(text) ? (mic.startsWith('ru') ? 'ru-RU' : 'uk-UA') : /^(uk|ru)/.test(mic) ? 'en-US' : mic

export function Call({ Speech, lang, onEnd }: { Speech: new () => Recognition; lang: string; onEnd: () => void }) {
  const [phase, setPhase] = useState<Phase>('listening')
  const [heard, setHeard] = useState('')
  const [problem, setProblem] = useState('')
  const [mute, setMute] = useState('') // language there is no voice for
  const [loading, setLoading] = useState<number | null>(null) // per cent of the voice download, -1 = it failed
  const skip = useRef<() => void>(() => {}) // stops the reading aloud

  useEffect(() => {
    let alive = true
    let rec: Recognition | null = null
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    const fail = (t: string) => { alive = false; setProblem(t) }

    /** One phrase: resolves when the speaker pauses, with '' when nothing was said. */
    const listen = () => new Promise<string>((done) => {
      let said = ''
      const r = (rec = new Speech())
      r.lang = lang; r.interimResults = true; r.continuous = false
      r.onresult = (e) => { said = Array.from(e.results, (q) => q[0].transcript).join('').trim(); if (alive) setHeard(said) }
      r.onerror = (e) => { if (e.error === 'not-allowed') fail('The microphone is blocked for this page.'); else if (e.error !== 'no-speech' && e.error !== 'aborted') fail('Voice input failed: ' + e.error) }
      r.onend = () => done(said)
      try { r.start() } catch { fail('Voice input could not start.'); done('') }
    })

    /** The browser loads its voices late: wait for them once, but not for ever. */
    const voices = async () => {
      if (!speechSynthesis.getVoices().length) await Promise.race([new Promise((r) => speechSynthesis.addEventListener('voiceschanged', r, { once: true })), wait(1500)])
      return speechSynthesis.getVoices()
    }

    /** Ukrainian is read by the voice on this computer; false = it is not ready, the browser's voice has to do. */
    const speakLocal = async (text: string) => {
      const { voice } = ukVoice()
      if (!voice) return false
      try {
        const sound = await voice.say(text)
        if (!alive) return true
        const p = play(sound)
        skip.current = p.stop
        await p.done
        return true
      } catch { return false }
    }

    const speak = async (text: string) => {
      if (langOf(text, lang) === 'uk-UA' && await speakLocal(text)) return
      if (!alive) return
      const all = await voices()
      if (!alive) return
      const want = langOf(text, lang)
      const voice = all.find((v) => v.lang.replace('_', '-') === want) ?? all.find((v) => v.lang.startsWith(want.slice(0, 2)))
      // never read it with a voice of another language (the default one is English): show that there is none
      setMute(!voice && all.length ? want : '')
      if (!voice && all.length) { await wait(2500); return }
      await new Promise<void>((done) => {
      const u = new SpeechSynthesisUtterance(text)
      u.lang = want
      if (voice) u.voice = voice
      // some browsers never report the end of a long or failed utterance
      const timer = setTimeout(() => end(), 5000 + text.length * 120)
      const end = () => { clearTimeout(timer); done() }
      u.onend = end; u.onerror = end
      skip.current = () => { speechSynthesis.cancel(); end() }
      speechSynthesis.speak(u)
      })
    }

    // fetch the Ukrainian voice as soon as a call starts, and show how far it is
    let meter = 0
    if (lang.startsWith('uk')) {
      const v = ukVoice()
      if (!v.voice) {
        meter = window.setInterval(() => setLoading(ukVoice().percent), 500)
        v.loading.then(() => { clearInterval(meter); if (alive) setLoading(null) }, () => { clearInterval(meter); if (alive) setLoading(-1) })
      }
    }

    void (async () => {
      await wait(50) // a call that was closed at once never opens the microphone
      while (alive) {
        setPhase('listening'); setHeard('')
        const said = await listen()
        if (!alive) break
        if (!said) { await wait(300); continue }
        setPhase('thinking')
        const before = useAssist.getState().chat?.messages.length ?? 0
        await useAssist.getState().send(said, lang)
        if (!alive) break
        const { chat, error } = useAssist.getState(), last = chat?.messages[chat.messages.length - 1]
        if (error) { fail(error); break }
        if (!chat || chat.messages.length <= before || last?.role !== 'assistant') { fail('The AI is busy with another task. Call again when it is done.'); break }
        setPhase('speaking'); setHeard(last.content)
        await speak(last.content.replace(/#[0-9a-f]{6}/gi, '') || DONE[lang.slice(0, 2)] || DONE.en)
      }
    })()
    return () => { alive = false; clearInterval(meter); skip.current(); rec?.abort(); speechSynthesis.cancel(); if (useAssist.getState().busy === 'chat') useAssist.getState().cancel() }
  }, [Speech, lang])

  return (
    <div className="call">
      <div className={'call-orb ' + (problem ? 'thinking' : phase)}><Icon n="phone" size={19} /></div>
      <b aria-live="polite">{problem ? 'Call stopped' : phase === 'listening' ? 'Listening…' : phase === 'thinking' ? 'Thinking…' : 'Speaking…'}</b>
      <small>{problem || heard || 'Say what you want to know or change.'}</small>
      {loading !== null && <small>{loading < 0 ? 'The voice could not be downloaded: the browser’s voice reads instead.' : `Downloading the Ukrainian voice (77 MB, once): ${loading}%. Until then the browser’s voice reads.`}</small>}
      {mute && <small>This browser has no voice for {mute}: read the answer in the chat.</small>}
      <div className="row2">
        {phase === 'speaking' && !problem && <button className="btn sm" onClick={() => skip.current()}>Interrupt</button>}
        <button className="btn sm end" onClick={onEnd}>End call</button>
      </div>
    </div>
  )
}
