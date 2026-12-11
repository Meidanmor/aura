/**
 * Reads a store's / the platform's JSON answer: { ok, status, data } (status 0: no connection).
 *
 * When the server itself is in trouble (the database refuses a connection for a moment, a crash), WordPress
 * answers with its own page or code as the "message": the visitor never sees that. The message is emptied, so
 * each screen shows its own plain text, and the call is made once more after a moment. What saves something
 * (anything but GET) is only repeated when the database wasn't reached at all, so nothing can happen twice.
 */
const WAIT = 1200

const pause = () => new Promise((resolve) => setTimeout(resolve, WAIT))

/** The server's own failure, not a message written for the visitor. */
const isServerText = (data) => /^(wp_die|internal_server_error)$/.test(String(data?.code || '')) || /<\/?[a-z][^>]*>/i.test(String(data?.message || ''))

const noDatabase = (data) => /establishing a database connection/i.test(String(data?.message || ''))

async function once(send) {
  let res
  try {
    res = await send()
  } catch {
    return { ok: false, status: 0, data: null }
  }
  const data = await res.json().catch(() => null)
  return { ok: res.ok, status: res.status, data }
}

/** send: () => fetch(…); method: the call's method. */
export async function askJson(send, method = 'GET') {
  let a = await once(send)
  if (!a.ok && (noDatabase(a.data) || (method === 'GET' && (a.status === 0 || a.status >= 500)))) {
    await pause()
    a = await once(send)
  }
  if (!a.ok && a.data && isServerText(a.data)) a.data = { ...a.data, message: '' }
  return a
}
