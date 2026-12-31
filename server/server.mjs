// Two Pockets on your own computer: serves the built app and keeps the data in a file.
// Listens on this computer only. No dependencies.
import { createServer } from 'node:http'
import { lookup } from 'node:dns'
import { get } from 'node:https'
import { BlockList, isIP } from 'node:net'
import { createBrotliDecompress, createGunzip } from 'node:zlib'
import { execFile } from 'node:child_process'
import { copyFile, mkdir, open, readFile, readdir, rename, unlink } from 'node:fs/promises'
import { dirname, extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const dataDir = process.env.TWO_POCKETS_DATA ?? join(root, 'data')
const file = join(dataDir, 'two-pockets.json')
const port = Number(process.env.TWO_POCKETS_PORT ?? 4747)
const BASE = '/two-pockets/'
const KEEP_DAYS = 30

const readJson = async (path) => {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch (e) { if (e.code === 'ENOENT') return null; throw e }
}
const config = async () => (await readJson(join(dataDir, 'config.json'))) ?? {}
const load = async () => (await readJson(file)) ?? { rev: 0, data: null, base: null }

const pad = (n) => String(n).padStart(2, '0')
const dailyCopy = async () => {
  const n = new Date(), dir = join(dataDir, 'backups')
  await mkdir(dir, { recursive: true })
  const names = (await readdir(dir)).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort()
  const name = `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}.json`
  if (names.includes(name)) return
  await copyFile(file, join(dir, name)).catch((e) => { if (e.code !== 'ENOENT') throw e })
  for (const old of names.slice(0, Math.max(0, names.length + 1 - KEEP_DAYS))) await unlink(join(dir, old))
}
/** Writes to a second file and swaps it in, so a crash can never leave half a file. */
const store = async (doc) => {
  await mkdir(dataDir, { recursive: true })
  await dailyCopy()
  const tmp = file + '.tmp', h = await open(tmp, 'w')
  try { await h.writeFile(JSON.stringify(doc, null, 1)); await h.sync() } finally { await h.close() }
  await rename(tmp, file)
}

/** Runs one GitHub request with the sign-in that the `gh` tool already has. */
const gh = (method, path, body) => new Promise((resolve) => {
  const args = ['api', '-i', '-X', method, path, ...(body ? ['--input', '-'] : [])]
  const child = execFile('gh', args, { timeout: 30000, maxBuffer: 64 * 2 ** 20 }, (err, stdout) => {
    const m = /^HTTP\/[\d.]+ (\d{3})/.exec(stdout)
    if (m) {
      const at = stdout.search(/\r?\n\r?\n/)
      let parsed = null
      try { parsed = JSON.parse(stdout.slice(at)) } catch {}
      return resolve(m[1] === '401' ? { error: 'gh' } : { status: Number(m[1]), body: parsed })
    }
    // Exit code 4: not signed in. ENOENT: gh is not installed. Anything else: no connection.
    resolve(err?.code === 4 || err?.code === 'ENOENT' ? { error: 'gh' } : { status: 503, body: null })
  })
  child.stdin.on('error', () => {})
  child.stdin.end(body ? JSON.stringify(body) : undefined)
})

/** Addresses inside this computer or the home network, which a web link has no business opening. */
const inside = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) inside.addSubnet(net, bits, 'ipv4')
const isPublic = (a) => (a.family === 4 ? !inside.check(a.address, 'ipv4') : /^[23]/.test(a.address) && !/^(2002|2001:0?:|64:)/i.test(a.address))
const publicLookup = (host, options, done) => lookup(host, { ...options, all: true }, (err, list) => {
  if (err) return done(err)
  const ok = list.filter(isPublic)
  if (!ok.length) return done(new Error('Not a public address'))
  return options.all ? done(null, ok) : done(null, ok[0].address, ok[0].family)
})
class ReadError extends Error {}
const MAX_PAGE = 15 * 2 ** 20

/** Downloads one public web page or document. Sends nothing but the address. */
const readPage = async (address, hops = 0) => {
  let url
  try { url = new URL(address) } catch { throw new ReadError('This is not a complete web address.') }
  if (url.protocol !== 'https:' || url.port || url.username || isIP(url.hostname.replace(/^\[|\]$/g, ''))) throw new ReadError('Only normal web addresses that start with https:// can be read.')
  const res = await new Promise((resolve, reject) => {
    const req = get(url, { lookup: publicLookup, signal: AbortSignal.timeout(25000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TwoPockets)', Accept: 'text/html,application/pdf,text/csv,*/*;q=0.5', 'Accept-Language': 'en', 'Accept-Encoding': 'gzip, br' } }, resolve)
    req.on('error', () => reject(new ReadError('The website could not be reached. Check the link and your connection.')))
  })
  if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
    res.destroy()
    if (hops > 5) throw new ReadError('The website keeps redirecting.')
    return readPage(new URL(res.headers.location, url).href, hops + 1)
  }
  if (res.statusCode !== 200) { res.destroy(); throw new ReadError(res.statusCode === 404 || res.statusCode === 410 ? 'This page does not exist any more. Look for its new address.' : `The website did not give out the page (code ${res.statusCode}).`) }
  const unzip = { gzip: createGunzip, br: createBrotliDecompress }[res.headers['content-encoding']]
  const chunks = []
  let size = 0
  try {
    for await (const c of unzip ? res.on('error', () => {}).pipe(unzip()) : res) {
      size += c.length
      if (size > MAX_PAGE) throw new ReadError('This page is too large to read.')
      chunks.push(c)
    }
  } catch (e) { throw e instanceof ReadError ? e : new ReadError('The website stopped answering. Try again later.') } finally { res.destroy() }
  return { url: url.href, type: res.headers['content-type'] ?? '', content: Buffer.concat(chunks).toString('base64') }
}

let queue = Promise.resolve()
const inTurn = (fn) => (queue = queue.then(fn, fn))

const api = async (name, body) => {
  if (name === 'ping') return [200, { app: 'two-pockets', repo: (await config()).repo }]
  if (name === 'data' && !body) return [200, await load()]
  if (name === 'data') return inTurn(async () => {
    const now = await load()
    if (body.rev !== now.rev) return [409, { rev: now.rev }]
    const doc = { rev: now.rev + 1, data: body.data ?? null, base: body.base ?? null }
    await store(doc)
    return [200, { rev: doc.rev }]
  })
  if (name === 'github' && body) {
    const { repo } = await config()
    const prefix = `repos/${repo}`
    const ok = repo && ((body.method === 'GET' && (body.path === prefix || body.path === `${prefix}/contents/data.json` || (body.path.startsWith(`${prefix}/git/blobs/`) && /^[0-9a-f]{40,64}$/.test(body.path.slice(prefix.length + 11)))))
      || (body.method === 'PUT' && body.path === `${prefix}/contents/data.json`))
    return ok ? [200, await gh(body.method, body.path, body.body)] : [403, { error: 'Not allowed' }]
  }
  if (name === 'read' && body) {
    try { return [200, await readPage(String(body.url))] } catch (e) { if (e instanceof ReadError) return [422, { error: e.message }]; throw e }
  }
  if (name === 'quit' && body) { setTimeout(() => process.exit(0), 100); return [200, {}] }
  return [404, { error: 'Not found' }]
}

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }
const send = (res, code, type, content) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' }); res.end(content) }

createServer(async (req, res) => {
  const json = (code, v) => send(res, code, 'application/json', JSON.stringify(v))
  try {
    // Refuse other host names, so a website cannot reach this server through a DNS trick.
    if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(req.headers.host)) return json(403, { error: 'Not allowed' })
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    if (path.startsWith(BASE + 'api/')) {
      // Other websites cannot send this header without permission, which is never given.
      if (req.headers['x-two-pockets'] !== '1') return json(403, { error: 'Not allowed' })
      let body = null
      if (req.method === 'POST') {
        const chunks = []
        for await (const c of req) chunks.push(c)
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      }
      return json(...(await api(path.slice(BASE.length + 4), body)))
    }
    if (path === '/' || path === BASE.slice(0, -1)) { res.writeHead(302, { Location: BASE }); return res.end() }
    if (!path.startsWith(BASE)) return send(res, 404, 'text/plain', 'Not found')
    // No offline copy here: a page without the server could not save anything.
    if (path === BASE + 'registerSW.js') return send(res, 200, types['.js'], '')
    const target = normalize(join(dist, path.slice(BASE.length) || 'index.html'))
    if (!target.startsWith(dist + sep) || path.endsWith('sw.js')) return send(res, 404, 'text/plain', 'Not found')
    send(res, 200, types[extname(target)] ?? 'application/octet-stream', await readFile(target))
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'EISDIR') return send(res, 404, 'text/plain', 'Not found')
    console.error(new Date().toISOString(), e)
    json(500, { error: e instanceof SyntaxError ? `The file ${file} is damaged. There are daily copies in the backups folder next to it.` : String(e.message) })
  }
}).listen(port, '127.0.0.1', () => console.log(`Two Pockets is running at http://localhost:${port}${BASE}`))
