#!/usr/bin/env node
// Serve a small, explicitly allowlisted set of local documentation files.
// The scope is always the directory containing this folder. This makes the
// same service work from the kit root and after copying this folder to a
// repository root, without embedding a machine-specific path in the config.
import { createReadStream, readFileSync, realpathSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer, request as httpRequest } from 'node:http'
import { spawn } from 'node:child_process'
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptPath = fileURLToPath(import.meta.url)
const scriptDir = dirname(scriptPath)
const scopePath = resolve(scriptDir, '..')
const configPath = join(scriptDir, 'local-docs-service.json')
const MAX_FILE_BYTES = 15 * 1024 * 1024
const MIME_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.md', 'text/plain; charset=utf-8'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
])

const fail = (message) => { throw new Error(message) }
const inside = (parent, candidate) => {
  const part = relative(parent, candidate)
  return part === '' || (part !== '..' && !part.startsWith('..' + sep) && !isAbsolute(part))
}
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]))

function relativeConfigPath(value, label) {
  // Config paths use a deliberately small, portable syntax so the same JSON
  // can be copied between Windows and Unix without drive or separator tricks.
  if (typeof value !== 'string' || value.length === 0 || value.includes('\\') || value.includes('\0')) {
    fail(`${label} must be a non-empty relative path using forward slashes.`)
  }
  const parts = value.split('/')
  if (parts.some((part) => !part || part === '.' || part === '..')) {
    fail(`${label} must not contain empty, dot, or parent path segments.`)
  }
  if (isAbsolute(value) || /^[a-zA-Z]:/.test(value)) fail(`${label} must be relative to the service scope.`)
  return parts
}

function loadConfig() {
  let config
  try {
    config = JSON.parse(readFileSync(configPath))
  } catch (error) {
    if (error.code === 'ENOENT') fail(`Configuration file is missing: ${configPath}`)
    fail(`Cannot read valid JSON from ${configPath}: ${error.message}`)
  }
  if (!config || Array.isArray(config) || typeof config !== 'object') fail('Configuration must be a JSON object.')
  if (typeof config.serviceId !== 'string' || !/^[a-z0-9][a-z0-9._-]{2,63}$/.test(config.serviceId)) {
    fail('serviceId must be 3–64 lowercase letters, digits, dots, underscores, or hyphens.')
  }
  if (typeof config.title !== 'string' || !config.title.trim() || config.title.length > 120) {
    fail('title must contain 1–120 characters.')
  }
  if (!Number.isInteger(config.port) || config.port < 1024 || config.port > 65535) {
    fail('port must be an integer from 1024 through 65535.')
  }
  if (!Array.isArray(config.allowlist) || config.allowlist.length === 0) fail('allowlist must be a non-empty array.')
  if (!Array.isArray(config.links)) fail('links must be an array, even when it is empty.')

  // Canonicalize the scope once. Every allowlist entry and served file must
  // remain inside this physical directory, including through symlinks.
  const scopeReal = realpathSync(scopePath)
  const allowlist = config.allowlist.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) fail(`allowlist[${index}] must be an object.`)
    const parts = relativeConfigPath(entry.path, `allowlist[${index}].path`)
    if (!Array.isArray(entry.extensions) || entry.extensions.length === 0) {
      fail(`allowlist[${index}].extensions must list permitted file extensions.`)
    }
    const extensions = new Set(entry.extensions.map((extension) => {
      if (typeof extension !== 'string') fail(`allowlist[${index}] contains a non-string extension.`)
      const normalized = extension.toLowerCase()
      if (!MIME_TYPES.has(normalized)) fail(`Unsupported document extension ${extension} in allowlist[${index}].`)
      return normalized
    }))
    let realPath
    try { realPath = realpathSync(resolve(scopeReal, ...parts)) } catch (error) {
      fail(`allowlist[${index}].path cannot be resolved: ${entry.path} (${error.message})`)
    }
    if (!inside(scopeReal, realPath)) fail(`allowlist[${index}].path resolves outside the service scope.`)
    const info = statSync(realPath)
    if (!info.isFile() && !info.isDirectory()) fail(`allowlist[${index}].path must be a file or directory.`)
    return { path: entry.path, realPath, isDirectory: info.isDirectory(), extensions }
  })

  const links = config.links.map((link, index) => {
    if (!link || typeof link !== 'object' || Array.isArray(link)) fail(`links[${index}] must be an object.`)
    const parts = relativeConfigPath(link.path, `links[${index}].path`)
    for (const key of ['label', 'description']) {
      if (typeof link[key] !== 'string' || !link[key].trim() || link[key].length > 240) {
        fail(`links[${index}].${key} must contain 1–240 characters.`)
      }
    }
    if (link.section !== undefined && (typeof link.section !== 'string' || !link.section.trim() || link.section.length > 80)) {
      fail(`links[${index}].section must contain 1–80 characters when provided.`)
    }
    const relativePath = parts.join('/')
    const target = resolve(scopeReal, ...parts)
    const rule = allowlist.find((item) => item.isDirectory
      ? inside(item.realPath, target)
      : item.path === relativePath)
    if (!rule || !rule.extensions.has(extname(target).toLowerCase())) {
      fail(`links[${index}].path is not covered by the allowlist: ${link.path}`)
    }
    let realTarget
    try { realTarget = realpathSync(target) } catch (error) { fail(`links[${index}].path cannot be resolved: ${link.path} (${error.message})`) }
    if (!inside(scopeReal, realTarget) || !inside(rule.realPath, realTarget)) {
      fail(`links[${index}].path resolves outside its allowlisted scope.`)
    }
    if (!statSync(realTarget).isFile()) fail(`links[${index}].path must identify a file.`)
    return { ...link, path: relativePath }
  })

  return { ...config, title: config.title.trim(), scopeReal, allowlist, links }
}

// Keep config parsing isolated from service startup so all commands fail with
// a short actionable message when configuration is malformed.
let config
try { config = loadConfig() } catch (error) {
  console.error(`Local docs service configuration error: ${error.message}`)
  process.exit(1)
}

const port = config.port
const serviceId = config.serviceId
const baseUrl = `http://127.0.0.1:${port}/`

function identityMatches(value) {
  // A familiar port or serviceId alone is not enough to reuse a server from
  // another copied project; its canonical scope must match as well.
  return value?.serviceId === serviceId && value?.port === port && value?.scope === config.scopeReal
}

const PROBE_TIMEOUT_MS = 700
const MAX_IDENTITY_BYTES = 8192

function fetchIdentity() {
  return new Promise((resolveProbe) => {
    let settled = false
    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolveProbe(result)
    }
    const req = httpRequest({ host: '127.0.0.1', port, path: '/__docs/identity', method: 'GET' }, (res) => {
      let body = ''
      let bytes = 0
      res.setEncoding('utf8')
      res.on('data', (chunk) => {
        bytes += Buffer.byteLength(chunk)
        if (bytes > MAX_IDENTITY_BYTES) {
          res.destroy()
          finish({ state: 'unknown', reason: 'identity-response-too-large' })
          return
        }
        body += chunk
      })
      res.on('end', () => {
        if (res.statusCode === 401 || res.statusCode === 403 || res.statusCode === 407 || res.statusCode === 408 || res.statusCode === 425 || res.statusCode === 429 || res.statusCode >= 500) {
          finish({ state: 'unknown', reason: `http-${res.statusCode}` })
          return
        }
        try {
          const value = JSON.parse(body)
          finish(res.statusCode === 200 && identityMatches(value)
            ? { state: 'running', identity: value }
            : { state: 'occupied', reason: 'identity-mismatch' })
        } catch {
          finish({ state: 'occupied', reason: 'invalid-identity-response' })
        }
      })
      res.on('aborted', () => finish({ state: 'unknown', reason: 'identity-response-aborted' }))
      res.on('error', () => finish({ state: 'unknown', reason: 'identity-response-error' }))
    })
    const timer = setTimeout(() => {
      req.destroy()
      finish({ state: 'unknown', reason: 'timeout' })
    }, PROBE_TIMEOUT_MS)
    req.on('error', (error) => finish(error.code === 'ECONNREFUSED'
      ? { state: 'stopped', reason: 'connection-refused' }
      : { state: 'unknown', reason: error.code || error.message }))
    req.end()
  })
}

async function statusCommand() {
  const probe = await fetchIdentity()
  if (probe.state === 'running') {
    console.log(JSON.stringify({ state: 'running', url: baseUrl, identity: probe.identity }, null, 2))
    return
  }
  const state = probe.state === 'occupied' ? 'occupied-by-unrecognized-service' : probe.state
  console.log(JSON.stringify({ state, url: baseUrl, serviceId, port, ...(probe.reason ? { reason: probe.reason } : {}) }, null, 2))
  if (probe.state === 'occupied') process.exitCode = 2
  if (probe.state === 'unknown') process.exitCode = 1
}

async function ensureCommand() {
  const probe = await fetchIdentity()
  if (probe.state === 'running') {
    console.log(JSON.stringify({ state: 'already-running', url: baseUrl, identity: probe.identity }, null, 2))
    return
  }
  if (probe.state === 'occupied') {
    console.error(`Port ${port} is occupied by a service without identity ${serviceId}; it was left untouched.`)
    process.exitCode = 2
    return
  }
  if (probe.state === 'unknown') {
    console.error(`Cannot determine whether port ${port} is available (${probe.reason}); no service was started.`)
    process.exitCode = 1
    return
  }
  // Spawn a detached Node process, hide its Windows console, and ignore stdio.
  // No process on an occupied port is ever terminated or replaced.
  const child = spawn(process.execPath, [scriptPath, '--serve'], {
    cwd: scopePath, detached: true, stdio: 'ignore', windowsHide: true,
  })
  await new Promise((done, reject) => {
    child.once('error', reject)
    child.once('spawn', done)
  })
  child.unref()
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const started = await fetchIdentity()
    if (started.state === 'running') {
      console.log(JSON.stringify({ state: 'started', url: baseUrl, identity: started.identity }, null, 2))
      return
    }
    await new Promise((done) => setTimeout(done, 200))
  }
  console.error(`Service did not report identity ${serviceId} on ${baseUrl}.`)
  process.exitCode = 1
}

function responseHeaders(type = 'text/plain; charset=utf-8') {
  return {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
  }
}

function send(request, response, status, body, type) {
  const value = Buffer.from(body)
  response.writeHead(status, { ...responseHeaders(type), 'Content-Length': value.length })
  response.end(request.method === 'HEAD' ? undefined : value)
}

function landingPage() {
  // The landing page is generated only from config metadata. It never scans
  // the disk for documents, so hidden or unlisted files cannot appear here.
  const groups = new Map()
  for (const link of config.links) {
    const section = link.section || 'Documents'
    if (!groups.has(section)) groups.set(section, [])
    groups.get(section).push(link)
  }
  const sections = [...groups].map(([section, links], index) => {
    const items = links.map((link) => {
      const href = '/docs/' + link.path.split('/').map(encodeURIComponent).join('/')
      return `<li><a href="${href}">${escapeHtml(link.label)}</a><p>${escapeHtml(link.description)}</p></li>`
    }).join('')
    return `<section aria-labelledby="section-${index}"><h2 id="section-${index}">${escapeHtml(section)}</h2><ul>${items}</ul></section>`
  }).join('')
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>' + escapeHtml(config.title) + '</title><style>:root{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#17233b;background:#f4f6fa;font-synthesis:none;text-rendering:optimizeLegibility}*{box-sizing:border-box}body{margin:0;min-height:100vh;padding:clamp(1.25rem,5vw,4rem) 1rem;line-height:1.6}main{max-width:860px;margin:0 auto}.intro{margin:0 0 2rem;color:#36445e}h1{margin:0 0 .65rem;font-size:clamp(1.8rem,4vw,2.5rem);line-height:1.2;letter-spacing:-.025em}section{margin:1.25rem 0;padding:clamp(1rem,3vw,1.5rem);background:#fff;border:1px solid #d5dce8;border-radius:12px;box-shadow:0 4px 16px #17233b0a}h2{margin:0 0 .5rem;font-size:1.25rem}ul{list-style:none;padding:0;margin:.25rem 0 0}li{padding:.75rem 0;border-top:1px solid #e4e8ef}li:first-child{border-top:0}a{color:#174f91;font-weight:650;text-decoration-thickness:1px;text-underline-offset:.18em}a:hover{color:#10396a}a:focus-visible{outline:3px solid #087e8b;outline-offset:3px;border-radius:2px}li p{margin:.25rem 0 0;color:#46536a}footer{margin-top:2rem;color:#46536a;font-size:.9rem}@media(min-width:700px){li{padding:.85rem 0}}</style></head><body><main><h1>' + escapeHtml(config.title) + '</h1><p class="intro">Documents autorisés pour cette installation.</p>' + sections + '<footer>Service limité à cette machine · Port ' + port + '</footer></main></body></html>'
}

function resolveAllowed(pathname) {
  // Decode before segment checks, then canonicalize the candidate. This blocks
  // encoded traversal and symlinks that point outside either allowed boundary.
  if (!pathname.startsWith('/docs/') || pathname.includes('\\') || pathname.includes('\0')) return null
  const decoded = decodeURIComponent(pathname)
  if (decoded.includes('\\') || decoded.includes('\0')) return null
  const parts = decoded.slice('/docs/'.length).split('/')
  if (parts.some((part) => !part || part === '.' || part === '..')) return null
  const relativePath = parts.join('/')
  const candidate = resolve(config.scopeReal, ...parts)
  if (!inside(config.scopeReal, candidate)) return null
  const extension = extname(candidate).toLowerCase()
  for (const item of config.allowlist) {
    if (item.isDirectory ? !inside(item.realPath, candidate) : item.path !== relativePath) continue
    if (!item.extensions.has(extension)) return null
    try {
      const actual = realpathSync(candidate)
      if (!inside(config.scopeReal, actual) || !inside(item.realPath, actual)) return null
      const info = statSync(actual)
      if (!info.isFile() || info.size > MAX_FILE_BYTES) return null
      return { path: actual, size: info.size, type: MIME_TYPES.get(extension) }
    } catch { return null }
  }
  return null
}

function startServer() {
  // Bind explicitly to IPv4 loopback; the request checks below also validate
  // the peer and Host header so this endpoint is local and purpose-specific.
  const server = createServer((request, response) => {
    if (request.socket.remoteAddress !== '127.0.0.1' && request.socket.remoteAddress !== '::ffff:127.0.0.1') {
      send(request, response, 403, 'Loopback access only.')
      return
    }
    const host = (request.headers.host || '').toLowerCase()
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
      send(request, response, 403, 'Local host header required.')
      return
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD')
      send(request, response, 405, 'Method not allowed.')
      return
    }
    let pathname
    try { pathname = new URL(request.url, baseUrl).pathname } catch {
      send(request, response, 400, 'Invalid request path.')
      return
    }
    if (pathname === '/__docs/identity') {
      send(request, response, 200, JSON.stringify({
        serviceId, title: config.title, scope: config.scopeReal, port, pid: process.pid, address: baseUrl,
      }), 'application/json; charset=utf-8')
      return
    }
    if (pathname === '/') {
      send(request, response, 200, landingPage(), 'text/html; charset=utf-8')
      return
    }
    let file
    try { file = resolveAllowed(pathname) } catch { file = null }
    if (!file) {
      send(request, response, 404, 'Document not found.')
      return
    }
    response.writeHead(200, { ...responseHeaders(file.type), 'Content-Length': file.size })
    if (request.method === 'HEAD') response.end()
    else createReadStream(file.path).pipe(response)
  })
  server.on('error', (error) => {
    console.error(`Local docs server error: ${error.message}`)
    process.exit(1)
  })
  server.listen(port, '127.0.0.1')
}

const command = process.argv[2]
try {
  if (command === '--serve') startServer()
  else if (command === 'ensure') await ensureCommand()
  else if (command === 'status') await statusCommand()
  else {
    console.error('Usage: node serveur-docs/local-docs-service.mjs <ensure|status|--serve>')
    process.exitCode = 2
  }
} catch (error) {
  console.error(`Local docs service error: ${error.message}`)
  process.exitCode = 1
}
