// CORS proxy: lets the static app download the public SEFAZ NFC-e page named in the receipt QR code.
const MAX = 2 * 1024 * 1024
const gov = u => (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password && u.hostname.endsWith('.gov.br')

export default {
  async fetch(request, env = {}) {
    const cors = { 'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', Vary: 'Origin' }
    const fail = (status, error) => Response.json({ error }, { status, headers: cors })
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (request.method !== 'GET') return fail(405, 'Método não permitido')
    let target
    try { target = new URL(new URL(request.url).searchParams.get('url')) } catch { return fail(400, 'URL inválida') }
    // SSRF guard: only public SEFAZ portals, all under gov.br.
    if (!gov(target)) return fail(400, 'Somente portais da SEFAZ (.gov.br)')
    let res
    try {
      res = await fetch(target, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; despensa-nfce)', Accept: 'text/html' } })
    } catch { return fail(502, 'SEFAZ indisponível') }
    if (res.url && !gov(new URL(res.url))) return fail(502, 'Redirecionamento fora da SEFAZ')
    const body = await res.arrayBuffer()
    if (body.byteLength > MAX) return fail(502, 'Página grande demais')
    const charset = /charset=([\w-]+)/i.exec(res.headers.get('Content-Type') || '')?.[1] || 'utf-8'
    let text
    try { text = new TextDecoder(charset).decode(body) } catch { text = new TextDecoder().decode(body) }
    return new Response(text, { status: res.status, headers: { ...cors, 'Content-Type': 'text/html; charset=utf-8' } })
  }
}
