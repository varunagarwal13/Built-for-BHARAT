import "@fontsource/instrument-serif/400-italic.css"
import "@fontsource/plus-jakarta-sans/400.css"
import "@fontsource/plus-jakarta-sans/600.css"
import "@fontsource/plus-jakarta-sans/700.css"
import "@fontsource/jetbrains-mono/400.css"
import "@fontsource/jetbrains-mono/600.css"
import "./index.css"

import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import { ShellContinuityProvider } from "./frames/ShellContinuity"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ShellContinuityProvider>
      <App />
    </ShellContinuityProvider>
  </StrictMode>
)
