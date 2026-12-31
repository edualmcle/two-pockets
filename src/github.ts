/** Reads and writes one JSON file in a private GitHub repository. */
export class SyncError extends Error {
  constructor(message: string, readonly kind: 'offline' | 'conflict' | 'auth' | 'other' = 'other') { super(message) }
}
export type Call = (method: 'GET' | 'PUT', path: string, body?: unknown) => Promise<{ status: number; body: any }>
export interface Remote {
  get: () => Promise<{ text: string; sha: string } | null>
  put: (text: string, sha: string | undefined) => Promise<void>
}

const decode = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)))
const encode = (s: string) => {
  let out = ''
  const bytes = new TextEncoder().encode(s)
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(out)
}

/** Direct access from the browser with a fine-grained key. */
export const directCall = (token: string): Call => async (method, path, body) => {
  const res = await fetch(`https://api.github.com/${path}`, {
    method, cache: 'no-store',
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => { throw new SyncError('You are offline.', 'offline') })
  return { status: res.status, body: await res.json().catch(() => null) }
}

const fail = (status: number): never => {
  if (status === 401) throw new SyncError('GitHub did not accept the access key. It may have expired: create a new one and connect again.', 'auth')
  if (status === 403) throw new SyncError('GitHub refused access. Check that the key has “Contents: Read and write” for this repository.', 'auth')
  if (status >= 500 || status === 429) throw new SyncError('GitHub is not responding right now. The app will try again.', 'offline')
  throw new SyncError(`GitHub answered with an unexpected error (${status}).`)
}

export const githubRemote = (call: Call, repo: string, file = 'data.json', device = 'a device'): Remote => {
  const path = `repos/${repo}/contents/${file}`
  return {
    async get() {
      const { status, body } = await call('GET', path)
      if (status === 404) { await checkRepo(call, repo); return null }
      if (status !== 200) fail(status)
      // Files over 1 MB come without content and have to be read as a blob.
      const content = body.content || (await call('GET', `repos/${repo}/git/blobs/${body.sha}`)).body?.content
      if (!content) throw new SyncError('The synced file could not be read.')
      return { text: decode(content), sha: body.sha }
    },
    async put(text, sha) {
      const { status } = await call('PUT', path, { message: `Update from ${device}`, content: encode(text), ...(sha ? { sha } : {}) })
      if (status === 409 || status === 422) throw new SyncError('Changed on another device.', 'conflict')
      if (status !== 200 && status !== 201) fail(status)
    },
  }
}

export const checkRepo = async (call: Call, repo: string) => {
  const { status, body } = await call('GET', `repos/${repo}`)
  if (status === 404) throw new SyncError(`The key cannot open ${repo}. Check the name, and that the key includes this repository.`, 'auth')
  if (status !== 200) fail(status)
  if (!body.private) throw new SyncError(`${repo} is public, so anyone could read your finances. Make it private first.`, 'auth')
}
