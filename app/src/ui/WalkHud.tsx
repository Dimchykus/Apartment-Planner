import { useWalkHud } from './walkStore'
import { isTouch } from './uiStore'

/** Crosshair, "E" prompt and, while the mouse is free, how to start playing. */
export function WalkHud() {
  const locked = useWalkHud((s) => s.locked)
  const action = useWalkHud((s) => s.action)
  return (
    <div className="walk-hud">
      <div className="walk-vignette" />
      {(locked || isTouch) && <div className={action ? 'cross on' : 'cross'} />}
      {locked && action && <div className="walk-action"><kbd>E</kbd>{action}</div>}
      {!locked && !isTouch && <div className="walk-start">
        <b>Click to play</b>
        <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>move<i>·</i><kbd>Shift</kbd>run<i>·</i><kbd>Space</kbd>jump<i>·</i><kbd>C</kbd>crouch<i>·</i><kbd>E</kbd>use<i>·</i><kbd>Esc</kbd>menu</span>
      </div>}
    </div>
  )
}
