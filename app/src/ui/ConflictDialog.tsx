import { useEffect, useState } from 'react'
import { useUI } from './uiStore'
import { Icon } from './Icon'
import { loadConflict, saveMerged, useOnline, type Conflict } from '../lib/online'
import { diff, merge, type Row, type Side } from '../lib/onlineMerge'

/** The published flat was saved from another computer after this one opened it: choose, part by part, what to keep. */
export function ConflictDialog() {
  const fid = useUI((u) => u.conflict)
  const close = () => useUI.getState().setConflict(null)
  const toast = useUI((u) => u.showToast)
  const busy = useOnline((s) => s.busy)
  const [c, setC] = useState<Conflict | null>(null), [rows, setRows] = useState<Row[]>([]), [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (!fid) return
    let live = true
    loadConflict(fid).then((r) => {
      if (!live) return
      if (typeof r === 'string') { setErr(r); return }
      setC(r); setRows(diff(r)); setErr(null)
    })
    return () => { live = false; setC(null); setRows([]); setErr(null) }
  }, [fid])
  if (!fid) return null
  const set = (key: string, choice: Side) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, choice } : r)))
  const all = (choice: Side) => setRows((rs) => rs.map((r) => ({ ...r, choice: r.layout && choice === 'theirs' && r.note.startsWith('only on this') ? r.choice : choice })))
  const apply = async () => {
    if (!c) return
    const m = merge(c, Object.fromEntries(rows.map((r) => [r.key, r.choice])))
    const e = await saveMerged(c, m.data, m.planChanged)
    if (e === 'conflict') { toast('The server changed again. Check the list once more.'); const r = await loadConflict(fid); if (typeof r !== 'string') { setC(r); setRows(diff(r)) } return }
    if (e) { toast(e); return }
    toast('Merged and saved to the server.'); close()
  }
  return (
    <div className="modal" onClick={close}>
      <div className="modal-card conflict" role="dialog" aria-label="Flat changed online" onClick={(e) => e.stopPropagation()}>
        <button className="ibtn modal-x" onClick={close} aria-label="Close"><Icon n="x" /></button>
        <h2>Changed on another computer</h2>
        <p className="lead">This flat was saved online after you opened it here{c ? ' (' + new Date(c.at).toLocaleString() + ')' : ''}. Choose what to keep.</p>
        {err && <p className="warn">{err}</p>}
        {!c && !err && <small className="muted">Loading the server version…</small>}
        {c && !rows.length && <p className="hint">Both versions are the same. Saving just updates the time stamp.</p>}
        {c && rows.length > 0 && (<>
          <div className="row2"><button className="btn sm" onClick={() => all('mine')}>Keep all mine</button><button className="btn sm" onClick={() => all('theirs')}>Take all from server</button></div>
          <div className="cf-list">
            {rows.map((r) => (
              <div key={r.key} className="cf-row">
                <div><b>{r.label}</b><small>{r.note}</small></div>
                <div className="seg">
                  <button className={r.choice === 'mine' ? 'on' : ''} onClick={() => set(r.key, 'mine')}>This computer</button>
                  <button className={r.choice === 'theirs' ? 'on' : ''} onClick={() => set(r.key, 'theirs')}>Server</button>
                </div>
              </div>
            ))}
          </div>
        </>)}
        <div className="modal-f">
          <small>The result is saved to the server and opened here.</small>
          <span style={{ display: 'flex', gap: 6 }}><button className="btn" onClick={close}>Cancel</button><button className="btn primary" disabled={!c || busy} onClick={apply}>{busy ? 'Saving…' : 'Apply and save'}</button></span>
        </div>
      </div>
    </div>
  )
}
