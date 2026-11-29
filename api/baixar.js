/**
 * Invite link: safe4talk.com/baixar?c=<channel>.
 *
 * One address the social channels can hand out to anyone, whatever their phone.
 * Android gets a short page whose main button is the Play Store with the channel in
 * the install referrer (the format the app reads on first launch), plus a way out to
 * the web app for phones where the Play Store says the app is incompatible or isn't
 * there at all. iPhone/iPad go to the App Store with the App Store Connect campaign
 * token, and everything else to the home page, which already shows both store buttons
 * and the web version.
 *
 * This is a server response on purpose: the link is opened inside the WhatsApp and
 * Instagram in-app browsers, and a client-side page would depend on them downloading
 * and running the whole SPA bundle first. The Android page has no script and no
 * external asset for the same reason.
 *
 * Destinations are constants. The channel only ever enters as a query value built
 * with URLSearchParams, and nothing else from the request is forwarded — that is
 * what keeps this from becoming an open redirector.
 */

const PLAY_STORE = 'https://play.google.com/store/apps/details'
const APP_STORE = 'https://apps.apple.com/us/app/safe-4-talk/id6778502736'
// The web app stores the channel when it arrives as ?utm_source= (first touch).
const WEB_APP = 'https://safe-for-talk-web.diginfrastructures.com/'

// Same rule the backend applies to POST /acquisition: a channel this link accepts
// must be one the database accepts too.
const CANAL_VALIDO = /^[a-z0-9_]{1,32}$/
const CANAL_PADRAO = 'site'

// Apple only attributes with both pt and ct; pt is the account's provider token.
const PROVIDER_TOKEN_VALIDO = /^[0-9]{1,20}$/

const canalDoConvite = (c) => {
  const canal = String(c ?? '').trim().toLowerCase()
  return CANAL_VALIDO.test(canal) ? canal : CANAL_PADRAO
}

/**
 * Where an invite click should land, for a given User-Agent and raw `c` value.
 * Exported so the routing can be exercised without a deployment.
 */
export function destinoDoConvite(userAgent, c, env) {
  const ua = String(userAgent ?? '')
  const canal = canalDoConvite(c)

  if (/android/i.test(ua)) {
    const params = new URLSearchParams({
      id: 'br.com.safefortalk.android',
      utm_source: canal,
      utm_campaign: 'social',
      referrer: new URLSearchParams({ utm_source: canal }).toString(),
    })
    return `${PLAY_STORE}?${params}`
  }

  if (/iphone|ipad|ipod/i.test(ua)) {
    const params = new URLSearchParams({ l: 'pt-BR', ct: canal, mt: '8' })
    const providerToken = env?.APPSTORE_PROVIDER_TOKEN
    if (providerToken && PROVIDER_TOKEN_VALIDO.test(providerToken)) {
      params.set('pt', providerToken)
    }
    return `${APP_STORE}?${params}`
  }

  const params = new URLSearchParams({ utm_source: canal, utm_medium: 'convite', utm_campaign: 'social' })
  return `/?${params}`
}

const TEXTOS = {
  pt: {
    titulo: 'Baixar o Safe 4 Talk',
    chamada: 'Seu convite para praticar inglês',
    texto: 'Vocabulário com IA e salas ao vivo para conversar em inglês, tudo no mesmo app.',
    play: 'Baixar na Google Play',
    web: 'Não consegue instalar? Use pelo navegador',
    rodape: 'Grátis · Sem cartão',
  },
  en: {
    titulo: 'Get Safe 4 Talk',
    chamada: 'Your invite to practice English',
    texto: 'AI vocabulary practice and live rooms to speak English, all in one app.',
    play: 'Get it on Google Play',
    web: "Can't install it? Use it in your browser",
    rodape: 'Free · No credit card',
  },
}

const escapeHtml = (valor) =>
  String(valor)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')

const linguaDoConvite = (acceptLanguage) =>
  /^\s*en\b/i.test(String(acceptLanguage ?? '')) ? 'en' : 'pt'

// Both links open in the same tab: a new tab fails or confuses inside in-app
// browsers, and a same-tab Play Store link is what Android hands to the store app.
function paginaAndroid(playStore, webApp, lingua) {
  const t = TEXTOS[lingua]
  return `<!doctype html>
<html lang="${lingua}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(t.titulo)}</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#0a0f1e;color:#fff;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:center}
main{max-width:360px;min-height:100vh;margin:0 auto;padding:32px 24px;display:flex;flex-direction:column;justify-content:center}
.marca{margin:0;font-size:18px;font-weight:700}
h1{margin:24px 0 0;font-size:24px;font-weight:700}
.texto{margin:8px 0 0;font-size:16px;line-height:1.5;color:#94a3b8}
.play{display:flex;align-items:center;justify-content:center;width:100%;min-height:56px;margin-top:32px;padding:12px 16px;border-radius:12px;background:#fff;color:#111827;font-size:17px;font-weight:700;text-decoration:none}
.play:hover,.play:active{background:#f1f5f9}
.web{display:block;margin-top:16px;padding:12px;min-height:44px;font-size:15px;color:#cbd5e1;text-decoration:underline}
a:focus-visible{outline:3px solid #818cf8;outline-offset:3px}
.rodape{margin:32px 0 0;font-size:13px;color:#94a3b8}
</style>
</head>
<body>
<main>
<p class="marca">Safe 4 Talk</p>
<h1>${escapeHtml(t.chamada)}</h1>
<p class="texto">${escapeHtml(t.texto)}</p>
<a class="play" href="${escapeHtml(playStore)}">${escapeHtml(t.play)}</a>
<a class="web" href="${escapeHtml(webApp)}">${escapeHtml(t.web)}</a>
<p class="rodape">${escapeHtml(t.rodape)}</p>
</main>
</body>
</html>
`
}

/**
 * What the invite endpoint answers: a 302 to `destinoDoConvite` for iPhone, desktop
 * and unknown agents (unchanged), and a 200 page for Android. Exported for the tests.
 */
export function respostaDoConvite(userAgent, c, env, acceptLanguage) {
  const destino = destinoDoConvite(userAgent, c, env)
  if (!/android/i.test(String(userAgent ?? ''))) {
    return { status: 302, location: destino }
  }

  const params = new URLSearchParams({ utm_source: canalDoConvite(c), utm_medium: 'convite', utm_campaign: 'social' })
  return { status: 200, html: paginaAndroid(destino, `${WEB_APP}?${params}`, linguaDoConvite(acceptLanguage)) }
}

export default function handler(request, response) {
  const url = new URL(request.url, `https://${request.headers.host}`)
  const resposta = respostaDoConvite(
    request.headers['user-agent'],
    url.searchParams.get('c'),
    process.env,
    request.headers['accept-language'],
  )

  // The response depends on the User-Agent: an edge-cached answer would send the
  // next iPhone to the Play Store.
  response.setHeader('Cache-Control', 'no-store')

  if (resposta.status === 200) {
    response.setHeader('Content-Type', 'text/html; charset=utf-8')
    response.status(200).send(resposta.html)
    return
  }

  response.setHeader('Location', resposta.location)
  response.status(302).end()
}
