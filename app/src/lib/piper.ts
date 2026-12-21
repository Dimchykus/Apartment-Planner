// A male Ukrainian voice that runs on this computer: the Piper model "ukrainian_tts" (speaker mykyta, CC0 data) through ONNX Runtime.
// The model (77 MB) is downloaded from Hugging Face the first time and kept in the browser's cache. It takes letters, not phonemes.
import { speakable } from './ukSpeech'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url'

const BASE = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/uk/uk_UA/ukrainian_tts/medium/uk_UA-ukrainian_tts-medium.onnx'
const SPEAKER = 'mykyta'
const CACHE = 'piper-voices-v1'

type Config = { audio: { sample_rate: number }; inference: { noise_scale: number; length_scale: number; noise_w: number }; phoneme_id_map: Record<string, number[]>; speaker_id_map: Record<string, number> }
type Voice = { say: (text: string) => Promise<{ samples: Float32Array; rate: number }> }

/** Bytes of a file, from the cache or the net; `onPart` gets 0..1 while it downloads. */
async function file(url: string, onPart?: (p: number) => void): Promise<ArrayBuffer> {
  const cache = typeof caches === 'undefined' ? null : await caches.open(CACHE)
  const hit = await cache?.match(url)
  if (hit) return hit.arrayBuffer()
  const r = await fetch(url)
  if (!r.ok || !r.body) throw new Error('Could not download the voice: ' + r.status)
  const total = Number(r.headers.get('Content-Length')) || 0, rd = r.body.getReader(), parts: Uint8Array<ArrayBuffer>[] = []
  let got = 0
  for (;;) {
    const { done, value } = await rd.read()
    if (done) break
    parts.push(value); got += value.length
    if (total) onPart?.(got / total)
  }
  if (total && got < total) throw new Error('The voice download was cut off.')
  const blob = new Blob(parts)
  await cache?.put(url, new Response(blob)).catch(() => {}) // a full disk only means downloading again next time
  return blob.arrayBuffer()
}

async function load(onPart: (p: number) => void): Promise<Voice> {
  const ort = await import('onnxruntime-web/wasm')
  ort.env.wasm.wasmPaths = { wasm: wasmUrl, mjs: mjsUrl }
  ort.env.wasm.numThreads = 1
  const cfg = JSON.parse(new TextDecoder().decode(await file(BASE + '.json'))) as Config
  const session = await ort.InferenceSession.create(await file(BASE, onPart))
  const map = cfg.phoneme_id_map, pad = map['_'], speaker = cfg.speaker_id_map[SPEAKER] ?? 0

  const sentence = async (s: string) => {
    const ids = [...map['^'], ...pad]
    for (const ch of s.toLowerCase().normalize('NFD')) if (map[ch]) ids.push(...map[ch], ...pad)
    ids.push(...map['$'])
    const out = await session.run({
      input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
      scales: new ort.Tensor('float32', Float32Array.from([cfg.inference.noise_scale, cfg.inference.length_scale * 1.05, cfg.inference.noise_w]), [3]),
      sid: new ort.Tensor('int64', BigInt64Array.from([BigInt(speaker)]), [1]),
    })
    return out.output.data as Float32Array
  }
  return {
    say: async (text) => {
      const rate = cfg.audio.sample_rate, parts: Float32Array[] = []
      for (const s of speakable(text).split(/(?<=[.!?])\s+/).filter(Boolean)) parts.push(await sentence(s), new Float32Array(Math.round(rate * 0.15)))
      const samples = new Float32Array(parts.reduce((n, p) => n + p.length, 0))
      parts.reduce((at, p) => { samples.set(p, at); return at + p.length }, 0)
      return { samples, rate }
    },
  }
}

let voice: Promise<Voice> | null = null
let ready: Voice | null = null
let progress = 0
/** The voice if it is loaded, else null while it loads in the background; `percent` says how far the download is. */
export function ukVoice(): { voice: Voice | null; percent: number; loading: Promise<Voice> } {
  voice ??= load((p) => { progress = p }).then((v) => (ready = v)).catch((e) => { voice = null; progress = 0; throw e })
  return { voice: ready, percent: Math.round(progress * 100), loading: voice }
}

let audio: AudioContext | null = null
/** Must be called from a click once, or the browser keeps the page silent. */
export function unlockAudio() { audio ??= new AudioContext(); void audio.resume() }
/** Plays the samples; returns the promise of their end and a way to cut them off. */
export function play({ samples, rate }: { samples: Float32Array; rate: number }) {
  unlockAudio()
  const buf = audio!.createBuffer(1, samples.length || 1, rate)
  buf.getChannelData(0).set(samples)
  const src = audio!.createBufferSource()
  src.buffer = buf; src.connect(audio!.destination)
  const done = new Promise<void>((r) => { src.onended = () => r() })
  src.start()
  return { done, stop: () => src.stop() }
}
