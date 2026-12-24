import { useUI } from './uiStore'
import { exportProject } from '../lib/libraryActions'
import { Icon } from './Icon'

/** Stays on the screen while the browser refuses to save: otherwise the work is lost on closing the tab without a word. */
export function StorageAlert() {
  const failed = useUI((s) => s.saveFailed)
  if (!failed) return null
  return (
    <div className="storage-alert" role="alert">
      <div><b>Your changes are not being saved</b><small>The storage of this browser is full or switched off. Download a backup, then delete flats you do not need.</small></div>
      <button className="btn primary" onClick={exportProject}><Icon n="download" size={15} /> Download backup</button>
    </div>
  )
}
