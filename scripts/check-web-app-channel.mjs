/**
 * Check do canal no link da versão web — o canal que a home recebeu chega ao app web.
 *
 * O defeito que ele prende: o /baixar manda o desktop para `/?utm_source=<canal>`, e o link
 * "versão web" do hero apontava para a raiz do app web sem repassar nada. O app web só guarda
 * o canal quando ele vem em `?utm_source=`, então o cadastro entrava como direct.
 *
 * São três conferências:
 *
 * 1. Home com canal válido: o link leva `?utm_source=<canal>`.
 * 2. Home sem canal: o link continua sendo a raiz do app web, como antes.
 * 3. Home com canal hostil: o link é a raiz, e nada do valor recebido aparece no HTML. A regra
 *    de canal é a mesma do api/baixar.js e do backend (`^[a-z0-9_]{1,32}$`).
 *
 * Roda sobre o bundle SSR (dist-ssr/entry-server.js), que é o mesmo App.tsx do navegador.
 * Pré-requisito: `pnpm build:ssr`. O script `check:web-channel` do package.json faz os dois.
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ssrDist = path.resolve(__dirname, '../dist-ssr')

const WEB_APP = 'https://safe-for-talk-web.diginfrastructures.com'

const casos = [
  {
    url: '/?utm_source=whatsapp_speak4brazil_en',
    contem: `href="${WEB_APP}/?utm_source=whatsapp_speak4brazil_en"`,
  },
  {
    url: '/',
    contem: `href="${WEB_APP}/"`,
  },
  {
    url: '/?utm_source=https%3A%2F%2Fevil.com',
    contem: `href="${WEB_APP}/"`,
    naoContem: 'evil.com',
  },
]

async function check() {
  const { render } = await import(path.join(ssrDist, 'entry-server.js'))
  const violacoes = []

  for (const { url, contem, naoContem } of casos) {
    const { html } = render(url)
    const achou = html.includes(contem)
    const vazou = naoContem ? html.includes(naoContem) : false
    console.log(`${url} contem=${achou}${naoContem ? ` vazou=${vazou}` : ''}`)
    if (!achou) violacoes.push(`${url} não renderizou ${contem}`)
    if (vazou) violacoes.push(`${url} renderizou "${naoContem}" no HTML`)
  }

  if (violacoes.length > 0) {
    for (const v of violacoes) console.error(`❌ ${v}`)
    process.exit(1)
  }

  console.log(`\n✅ ${casos.length} casos: o link da versão web repassa só canal válido`)
}

check().catch((err) => {
  console.error('❌ Erro no check do canal da versão web:', err)
  process.exit(1)
})
