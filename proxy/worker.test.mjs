import test from 'node:test'
import assert from 'node:assert/strict'
import worker from './worker.js'

const call = url => worker.fetch(new Request('https://proxy.dev/?url=' + encodeURIComponent(url)), { ALLOWED_ORIGIN: 'https://app.dev' })
const stub = res => { globalThis.fetch = async () => res }

test('rejects hosts outside gov.br', async () => {
  for (const u of ['https://example.com/', 'https://evilgov.br/', 'https://user:p@x.sefaz.rs.gov.br/', 'file:///etc/passwd', 'nope'])
    assert.equal((await call(u)).status, 400, u)
})

test('preflight returns CORS', async () => {
  const r = await worker.fetch(new Request('https://proxy.dev/', { method: 'OPTIONS' }), {})
  assert.equal(r.status, 204)
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), '*')
})

test('passes page through as utf-8, decoding latin1', async () => {
  const res = new Response(new Uint8Array([0x46, 0x45, 0x49, 0x4a, 0xc3, 0x4f]), { headers: { 'Content-Type': 'text/html; charset=ISO-8859-1' } })
  stub(res)
  const r = await call('https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx?p=1|2')
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://app.dev')
  assert.equal(await r.text(), 'FEIJÃO')
})

test('blocks redirects that leave gov.br', async () => {
  const res = new Response('x'); Object.defineProperty(res, 'url', { value: 'https://evil.com/' })
  stub(res)
  assert.equal((await call('https://www.sefaz.rs.gov.br/')).status, 502)
})
