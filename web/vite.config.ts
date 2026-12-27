import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, loadEnv, type Plugin } from "vite"

const PAGES = ["/api", "/fontes"]

/** `/vazou` is its own HTML entry and the other addresses belong to Vigia. */
function pages(): Plugin {
  const rewrite = (url = "") => {
    const [pathname, query] = url.split("?", 2)
    const suffix = query === undefined ? "" : `?${query}`
    if (pathname === "/vazou" || pathname === "/vazou/")
      return `/vazou/index.html${suffix}`
    if (PAGES.includes(pathname)) return `/index.html${suffix}`
    return url
  }
  return {
    name: "pages",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        req.url = rewrite(req.url)
        next()
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, _res, next) => {
        req.url = rewrite(req.url)
        next()
      })
    },
  }
}

/**
 * The content security policy goes into each built page. The development server
 * needs inline scripts for hot reload, so it only exists in the build.
 */
function contentSecurityPolicy(apiUrl: string): Plugin {
  const api = apiUrl ? ` ${new URL(apiUrl).origin}` : ""
  const shared = [
    "default-src 'none'",
    "script-src 'self'",
    "font-src 'self'",
    "img-src 'self' data:",
    "base-uri 'none'",
    "form-action 'none'",
  ]
  const policies = {
    // The toast library adds its own style element.
    vigia: [
      ...shared,
      "style-src 'self' 'unsafe-inline'",
      `connect-src 'self' https://tiles.openfreemap.org${api}`,
      // The map draws in a worker served from here.
      "worker-src 'self'",
    ],
    vazou: [
      ...shared,
      "style-src 'self'",
      // Our API only ever gets a code of the e-mail, never the address.
      `connect-src 'self'${api} https://api.xposedornot.com https://api.pwnedpasswords.com`,
    ],
  }
  return {
    name: "content-security-policy",
    apply: "build",
    transformIndexHtml(_html, ctx) {
      const policy = ctx.path.startsWith("/vazou")
        ? policies.vazou
        : policies.vigia
      return [
        {
          tag: "meta",
          attrs: {
            "http-equiv": "Content-Security-Policy",
            content: policy.join("; "),
          },
          injectTo: "head-prepend",
        },
      ]
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "")
  // Where the API is in development and in `vite preview`.
  const target = env.API_PROXY_TARGET || "http://127.0.0.1:5310"
  const proxy = { "/v1": target, "/mcp": target, "/openapi.json": target }
  return {
    plugins: [
      react(),
      tailwindcss(),
      pages(),
      contentSecurityPolicy(env.VITE_API_URL ?? ""),
    ],
    resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
    server: { port: 5311, strictPort: true, proxy },
    preview: { port: 5311, strictPort: true, proxy },
    build: {
      rollupOptions: {
        input: {
          vigia: path.resolve(import.meta.dirname, "index.html"),
          vazou: path.resolve(import.meta.dirname, "vazou/index.html"),
        },
      },
    },
  }
})
