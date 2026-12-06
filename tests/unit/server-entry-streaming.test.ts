import { createElement, Suspense } from 'react'
import { Outlet, Scripts, createStaticHandler, type EntryContext } from 'react-router'
import { describe, expect, it } from 'vitest'
import handleRequest from '../../apps/web/app/entry.server'
import { useCspNonce } from '../../apps/web/app/csp-nonce'

// A minimal framework-mode document: the same pieces the real root layout
// uses (an inline nonce-bearing script, an outlet, the router's `<Scripts>`
// handoff) without any route loaders, API calls or browser APIs.
function RootDocument() {
  const nonce = useCspNonce()
  return createElement(
    'html',
    { lang: 'zh-TW' },
    createElement('head', null, createElement('title', null, 'Trade basic')),
    createElement(
      'body',
      null,
      createElement('script', { nonce, dangerouslySetInnerHTML: { __html: 'window.theme="system"' } }),
      createElement(Suspense, { fallback: null }, createElement(Outlet)),
      createElement(Scripts, null),
    ),
  )
}

function Home() {
  return createElement('p', null, 'home')
}

function entryRoute(id: string, overrides: Partial<EntryContext['manifest']['routes'][string]> = {}) {
  return {
    id,
    path: undefined,
    index: false,
    caseSensitive: false,
    parentId: undefined,
    hasAction: false,
    hasLoader: false,
    hasClientAction: false,
    hasClientLoader: false,
    hasClientMiddleware: false,
    hasErrorBoundary: false,
    clientActionModule: undefined,
    clientLoaderModule: undefined,
    clientMiddlewareModule: undefined,
    hydrateFallbackModule: undefined,
    module: `/${id}.tsx`,
    ...overrides,
  }
}

const routeConfig = [
  {
    id: 'root',
    path: '/',
    Component: RootDocument,
    children: [{ id: 'home', index: true, Component: Home }],
  },
]

async function documentContext(method = 'GET') {
  const handler = createStaticHandler(routeConfig)
  const staticHandlerContext = await handler.query(new Request('http://localhost/'))
  if (staticHandlerContext instanceof Response)
    throw new Error(`The document request unexpectedly returned ${staticHandlerContext.status}`)
  const context: EntryContext = {
    manifest: {
      entry: { module: '/entry.client.tsx', imports: [] },
      routes: {
        root: entryRoute('root', { path: '/' }),
        home: entryRoute('home', { index: true, parentId: 'root' }),
      },
      url: '/manifest.json',
      version: 'test',
    },
    routeModules: { root: { default: RootDocument }, home: { default: Home } },
    future: {},
    ssr: true,
    isSpaMode: false,
    routeDiscovery: { mode: 'initial', manifestPath: '/manifest.json' },
    serverHandoffString: JSON.stringify({ url: '/' }),
    branches: [],
    staticHandlerContext,
  }
  return { request: new Request('http://localhost/', { method }), context }
}

describe('server entry document response', () => {
  it('streams hydratable markup and stamps the CSP nonce on every inline script', async () => {
    const { request, context } = await documentContext()
    const pending = handleRequest(request, 200, new Headers(), context)
    // The shell is resolved from `onShellReady`, so the entry returns a promise.
    // A buffered `renderToString` entry answers synchronously, and the router's
    // streamed hydration handoff then never completes.
    expect(pending).toBeInstanceOf(Promise)
    const response = await pending
    expect(response).toBeInstanceOf(Response)
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8')
    expect(response.body).toBeInstanceOf(ReadableStream)

    const body = await response.text()
    expect(body).toContain('<!--$-->')
    expect(body).toContain('<!--/$-->')
    expect(body).toContain('__reactRouterContext')
    // The design direction comment is still inserted directly after `<body>`.
    expect(body).toMatch(/<body><!-- THESIS: /)

    const policy = response.headers.get('Content-Security-Policy')
    expect(policy).not.toBeNull()
    const nonce = /'nonce-([^']+)'/.exec(policy ?? '')?.[1]
    expect(nonce).toBeTruthy()

    const scripts = body.match(/<script\b[^>]*>/g) ?? []
    // The theme script and the router's context/module handoff scripts are all
    // present, so the nonce check is not vacuous.
    expect(scripts.length).toBeGreaterThanOrEqual(3)
    for (const script of scripts) expect(script).toContain(`nonce="${nonce}"`)
  })

  it('answers HEAD with the security headers and no document body', async () => {
    const { request, context } = await documentContext('HEAD')
    const response = await handleRequest(request, 200, new Headers(), context)
    expect(response.status).toBe(200)
    expect(response.body).toBeNull()
    expect(response.headers.get('Content-Security-Policy')).toContain("'nonce-")
  })
})
