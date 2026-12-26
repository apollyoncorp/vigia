import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import { App } from "@/vazou/app"

import "@/index.css"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
