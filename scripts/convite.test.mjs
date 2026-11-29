/**
 * Tests for the invite redirect behind safe4talk.com/baixar (api/baixar.js).
 *
 * Lives outside api/ on purpose: every file under api/ becomes an endpoint on Vercel.
 * Run with `node --test scripts/convite.test.mjs` — node:test is built in, no dependency.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { destinoDoConvite } from '../api/baixar.js'
import { respostaDoConvite } from '../api/baixar.js'

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'

const parse = (destino) => new URL(destino, 'https://safe4talk.com')

test('android goes to the Play Store with the channel in utm_source and referrer', () => {
  const destino = destinoDoConvite(ANDROID, 'whatsapp_dm_intl1', {})
  assert.ok(destino.startsWith('https://play.google.com/store/apps/details?id=br.com.safefortalk.android&'), destino)
  assert.ok(destino.includes('utm_source=whatsapp_dm_intl1'), destino)
  assert.ok(destino.includes('utm_campaign=social'), destino)
  assert.ok(destino.includes('referrer=utm_source%3Dwhatsapp_dm_intl1'), destino)
})

test('iphone goes to the App Store with ct and no pt when the token is not configured', () => {
  const destino = destinoDoConvite(IPHONE, 'whatsapp_dm_intl1', {})
  assert.ok(destino.startsWith('https://apps.apple.com/us/app/safe-4-talk/id6778502736'), destino)
  assert.ok(destino.includes('ct=whatsapp_dm_intl1'), destino)
  assert.ok(!destino.includes('pt='), destino)
})

test('iphone carries pt only when the provider token is numeric', () => {
  const comToken = destinoDoConvite(IPHONE, 'whatsapp_dm_intl1', { APPSTORE_PROVIDER_TOKEN: '123456' })
  assert.ok(comToken.includes('pt=123456'), comToken)
  assert.ok(comToken.includes('ct=whatsapp_dm_intl1'), comToken)

  const tokenInvalido = destinoDoConvite(IPHONE, 'whatsapp_dm_intl1', { APPSTORE_PROVIDER_TOKEN: '12ab' })
  assert.ok(!tokenInvalido.includes('pt='), tokenInvalido)
})

test('ipad and ipod are treated as iOS', () => {
  for (const ua of ['Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X)', 'Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X)']) {
    assert.equal(parse(destinoDoConvite(ua, 'x', {})).host, 'apps.apple.com', ua)
  }
})

test('desktop lands on the home page keeping the channel', () => {
  assert.equal(
    destinoDoConvite(DESKTOP, 'ig_comenta', {}),
    '/?utm_source=ig_comenta&utm_medium=convite&utm_campaign=social',
  )
})

test('missing or empty user agent is treated as desktop', () => {
  assert.equal(parse(destinoDoConvite(undefined, 'ig_comenta', {})).host, 'safe4talk.com')
  assert.equal(parse(destinoDoConvite('', 'ig_comenta', {})).host, 'safe4talk.com')
})

test('hostile channels become "site" and never leave the two stores or the site', () => {
  const hostis = [
    'https://evil.com',
    '//evil.com',
    'a%26referrer%3Dx',
    'abc&utm_source=x',
    '<script>',
    'a'.repeat(33),
    '',
    undefined,
  ]
  const permitidos = { 'play.google.com': 'utm_source', 'apps.apple.com': 'ct', 'safe4talk.com': 'utm_source' }

  for (const c of hostis) {
    for (const ua of [ANDROID, IPHONE, DESKTOP]) {
      const url = parse(destinoDoConvite(ua, c, {}))
      assert.ok(url.host in permitidos, `${JSON.stringify(c)} / ${ua} -> ${url.href}`)
      assert.equal(url.searchParams.get(permitidos[url.host]), 'site', `${JSON.stringify(c)} -> ${url.href}`)
      assert.equal(url.searchParams.getAll(permitidos[url.host]).length, 1, url.href)
    }
  }
})

test('32 characters is still a valid channel', () => {
  const c = 'a'.repeat(32)
  assert.ok(destinoDoConvite(DESKTOP, c, {}).includes(`utm_source=${c}&`))
})

test('channel is lowercased and trimmed before validation', () => {
  assert.ok(destinoDoConvite(DESKTOP, 'WhatsApp_DM', {}).includes('utm_source=whatsapp_dm&'))
  assert.ok(destinoDoConvite(ANDROID, '  WhatsApp_DM ', {}).includes('referrer=utm_source%3Dwhatsapp_dm'))
})

// ─── respostaDoConvite: Android gets a page with a way out to the web ───

const WEB_APP_HOST = 'safe-for-talk-web.diginfrastructures.com'

const hrefsDe = (html) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replaceAll('&amp;', '&'))

test('android gets a 200 page with the Play Store link and the web app link, both carrying the channel', () => {
  const resposta = respostaDoConvite(ANDROID, 'whatsapp_speak4brazil_en', {}, 'pt-BR')
  assert.equal(resposta.status, 200)
  assert.ok(
    resposta.html.includes('href="https://play.google.com/store/apps/details?id=br.com.safefortalk.android&amp;utm_source=whatsapp_speak4brazil_en'),
    resposta.html,
  )
  assert.ok(
    resposta.html.includes(`href="https://${WEB_APP_HOST}/?utm_source=whatsapp_speak4brazil_en&amp;utm_medium=convite&amp;utm_campaign=social"`),
    resposta.html,
  )
  assert.ok(!resposta.html.includes('<script'), resposta.html)
})

test('the Play Store link on the android page is exactly the redirect it replaces', () => {
  const { html } = respostaDoConvite(ANDROID, 'whatsapp_dm_intl1', {}, 'pt-BR')
  assert.ok(hrefsDe(html).includes(destinoDoConvite(ANDROID, 'whatsapp_dm_intl1', {})), html)
})

test('iphone and desktop keep the same 302 as before', () => {
  for (const ua of [IPHONE, DESKTOP, undefined]) {
    const resposta = respostaDoConvite(ua, 'x', {})
    assert.equal(resposta.status, 302, String(ua))
    assert.equal(resposta.location, destinoDoConvite(ua, 'x', {}), String(ua))
    assert.equal(resposta.html, undefined, String(ua))
  }
})

test('hostile channels on the android page only reach the Play Store or the web app, as "site"', () => {
  const hostis = ['https://evil.com', '//evil.com', 'a%26referrer%3Dx', 'abc&utm_source=x', '<script>', 'a'.repeat(33), '', undefined]
  const permitidos = new Set(['play.google.com', WEB_APP_HOST])

  for (const c of hostis) {
    const { status, html } = respostaDoConvite(ANDROID, c, {}, 'pt-BR')
    assert.equal(status, 200)
    assert.ok(!html.includes('evil.com') && !html.includes('<script'), `${JSON.stringify(c)} -> ${html}`)
    const hrefs = hrefsDe(html)
    assert.equal(hrefs.length, 2, html)
    for (const href of hrefs) {
      const url = new URL(href)
      assert.ok(permitidos.has(url.host), `${JSON.stringify(c)} -> ${href}`)
      assert.equal(url.searchParams.get('utm_source'), 'site', `${JSON.stringify(c)} -> ${href}`)
      assert.equal(url.searchParams.getAll('utm_source').length, 1, href)
    }
  }
})

test('android page is in English only when Accept-Language starts with en', () => {
  const en = respostaDoConvite(ANDROID, 'x', {}, 'en-US,en;q=0.9').html
  assert.ok(en.includes('<html lang="en">'), en)
  assert.ok(en.includes('Get it on Google Play') && en.includes("Can&#39;t install it? Use it in your browser"), en)

  for (const lingua of ['pt-BR', undefined, 'es']) {
    const pt = respostaDoConvite(ANDROID, 'x', {}, lingua).html
    assert.ok(pt.includes('<html lang="pt">'), `${lingua} -> ${pt}`)
    assert.ok(pt.includes('Baixar na Google Play') && pt.includes('Não consegue instalar? Use pelo navegador'), pt)
  }

  for (const lingua of ['en-US', 'pt-BR']) {
    const hosts = hrefsDe(respostaDoConvite(ANDROID, 'x', {}, lingua).html).map((h) => new URL(h).host)
    assert.deepEqual(hosts, ['play.google.com', WEB_APP_HOST], lingua)
  }
})

test('android page is a phone page that search engines skip and that never opens a new tab', () => {
  const { html } = respostaDoConvite(ANDROID, 'x', {}, 'pt-BR')
  assert.ok(html.includes('<meta name="viewport" content="width=device-width, initial-scale=1">'), html)
  assert.ok(html.includes('<meta name="robots" content="noindex">'), html)
  assert.ok(!html.includes('target='), html)
  assert.ok(!html.includes('#64748b'), html)
})
