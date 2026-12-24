import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './ui/ErrorBoundary.tsx'
import { FEEDBACK_URL } from './lib/feedback.ts'

/** three.js draws with WebGL 2: without it there would only be an empty page. */
function hasWebGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext() // browsers allow only a few contexts at a time
    return !!gl
  } catch { return false }
}

window.__feedbackUrl = FEEDBACK_URL
if (hasWebGL()) {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  )
} else {
  window.__appFail?.('3D is not available', 'This browser cannot draw 3D (WebGL 2). Update the browser or switch on hardware acceleration in its settings, then reload.')
}
