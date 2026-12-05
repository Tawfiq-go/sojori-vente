import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { describe, it } from 'node:test'
import { PREFIXES_PUBLICS, SEAU, adresseAutorisee, relayer } from '../../lib/images/relais.ts'

const R = `https://storage.googleapis.com/${SEAU}/`
const { hasRemoteMatch } = createRequire(import.meta.url)('next/dist/shared/lib/match-remote-pattern')

/** Un faux stockage qui note ce qu'on lui demande : un refus ne doit JAMAIS l'appeler. */
function faux(type = 'image/jpeg', status = 200) {
  const vus: { url: string; init: RequestInit | undefined }[] = []
  const aller = (async (url: unknown, init?: RequestInit) => {
    vus.push({ url: String(url), init })
    return new Response('octets', { status, headers: { 'content-type': type } })
  }) as typeof fetch
  return { vus, aller }
}

describe('liste blanche du relais d’images', () => {
  it('laisse passer les photos publiques', () => {
    for (const p of ['MS/images/listing/a1.jpg', 'MS/images/listing/optimized/a1.webp', 'MS/images/cities/dest-fes.jpg', 'MS/images/partner-services/p.png', 'MS/images/site/site-1.webp']) {
      assert.equal(adresseAutorisee(R + p), R + p, p)
    }
    assert.equal(adresseAutorisee(R + 'MS/images/listing/vue%20mer.jpg'), R + 'MS/images/listing/vue%20mer.jpg')
  })

  it('refuse pièces, contrats, factures, justificatifs, incidents et dossiers mêlés', () => {
    for (const p of [
      'MS/images/documents/x.jpg', 'MS/pdfs/documents/x.pdf', 'MS/images/documents/ledger/o/x.jpg', 'MS/ledger/o/x.jpg',
      'MS/guestContract/c-v1-signed.pdf', 'MS/guestContractSignature/c.png', 'MS/images/invoicePdf/f.jpg', 'MS/incidents/c.png',
      'MS/images/incidents/c.png', 'MS/images/other/equipier.jpg', 'MS/images/autre/x.jpg', 'MS/images/listing', 'MS/images/listing/',
      'MS/images/listingX/x.jpg', 'MS/images/listing/documents/x.jpg', 'MS/images/listing/passport-1.jpg',
      'MS/images/listing/a_ID_FRONT.jpg', 'MS/images/listing/invoice.png', 'ms/images/listing/a.jpg', 'x.jpg',
    ]) assert.equal(adresseAutorisee(R + p), null, p)
  })

  it('refuse les détours : remontée, barre encodée, double encodage, paramètre', () => {
    for (const p of [
      'MS/images/listing/../documents/x.jpg', 'MS/images/listing/%2e%2e/documents/x.jpg', 'MS/images/listing/%2E./documents/x.jpg', 'MS/images/listing/../other/x.jpg', 'MS/images/listing/%2e%2e/other/x.jpg',
      'MS/images/listing/..%2Fdocuments%2Fx.jpg', 'MS/images/listing/%252e%252e/x.jpg', 'MS/images/listing/..\\documents\\x.jpg',
      'MS/images/listing/..%5cx.jpg', 'MS/images/listing/./a.jpg', 'MS/images/listing//a.jpg', 'MS/images/listing/a.jpg?generation=1',
      'MS/images/listing/a.jpg#x', 'MS/images/listing/%zz.jpg', 'MS/images/listing/a%00.jpg', 'MS/images/listing/.\t./a.jpg',
    ]) assert.equal(adresseAutorisee(R + p), null, p)
  })

  it('refuse tout autre hébergement, dont l’ancien S3', () => {
    for (const u of [
      'https://sojori.s3.eu-west-3.amazonaws.com/MS/images/listing/a.jpg',
      'https://sojori.s3.eu-west-3.amazonaws.com/MS/images/documents/a.jpg',
      `http://storage.googleapis.com/${SEAU}/MS/images/listing/a.jpg`,
      'https://storage.googleapis.com/autre-seau/MS/images/listing/a.jpg',
      `https://storage.googleapis.com.exemple.test/${SEAU}/MS/images/listing/a.jpg`,
      `https://storage.googleapis.com@exemple.test/${SEAU}/MS/images/listing/a.jpg`,
      'http://169.254.169.254/latest', '/etc/passwd', '', null, undefined,
    ]) assert.equal(adresseAutorisee(u), null, String(u))
  })
})

describe('réponses du relais', () => {
  it('une photo publique : cache court, aucune redirection suivie', async () => {
    const s = faux()
    const r = await relayer(R + 'MS/images/listing/a.jpg', s.aller)
    assert.equal(r.status, 200)
    assert.equal(r.headers.get('cache-control'), 'public, max-age=3600, s-maxage=3600')
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(s.vus[0].init?.redirect, 'error')
    assert.equal(await r.text(), 'octets')
  })

  it('un refus : 404 sans cache, et le stockage n’est pas appelé', async () => {
    for (const u of [R + 'MS/images/documents/x.jpg', 'https://sojori.s3.eu-west-3.amazonaws.com/MS/images/listing/a.jpg', null]) {
      const s = faux()
      const r = await relayer(u, s.aller)
      assert.equal(r.status, 404)
      assert.equal(r.headers.get('cache-control'), 'no-store')
      assert.equal(s.vus.length, 0, String(u))
    }
  })

  it('ni autre chose qu’une image, ni le détail d’une erreur du stockage', async () => {
    for (const [type, status] of [['image/svg+xml', 200], ['text/html', 200], ['application/pdf', 200], ['image/jpeg', 403], ['image/jpeg', 500]] as const) {
      const r = await relayer(R + 'MS/images/listing/a.jpg', faux(type, status).aller)
      assert.equal(r.status, 404, `${type} ${status}`)
      assert.equal(r.headers.get('cache-control'), 'no-store')
    }
    const panne = (async () => { throw new Error('redirection') }) as typeof fetch
    assert.equal((await relayer(R + 'MS/images/listing/a.jpg', panne)).status, 404)
  })

  it('la liste ne contient aucun dossier mêlé', () => {
    for (const p of PREFIXES_PUBLICS) {
      assert.ok(/^MS\/images\/[a-z-]+\/$/.test(p), p)
      assert.ok(!/documents|other|incidents|invoice|ledger|contract/i.test(p), p)
    }
  })
})

describe('l’optimiseur d’images, second relais', () => {
  const config = readFileSync(new URL('../../next.config.ts', import.meta.url), 'utf8')

  it('ne prend que la même liste, sans paramètre ni redirection', () => {
    assert.match(config, /remotePatterns: PREFIXES_PUBLICS\.map\(/)
    assert.match(config, /search: ''/)
    assert.match(config, /maximumRedirects: 0/)
    assert.doesNotMatch(config, /amazonaws/)
    assert.doesNotMatch(config, /listings-images\/\*\*/)
    assert.doesNotMatch(config, /localPatterns/)
  })

  it('selon la règle de Next elle-même, une pièce est refusée et une photo passe', () => {
    const motifs = PREFIXES_PUBLICS.map((p) => ({ protocol: 'https' as const, hostname: 'storage.googleapis.com', pathname: `/${SEAU}/${p}**`, search: '' }))
    const passe = (u: string) => hasRemoteMatch([], motifs, new URL(u))
    assert.equal(passe(R + 'MS/images/listing/a.jpg'), true)
    for (const p of ['MS/images/documents/x.jpg', 'MS/guestContract/x.png', 'MS/images/listing/../documents/x.jpg', 'MS/images/listing/%2e%2e/documents/x.jpg', 'MS/images/listing/a.jpg?generation=1']) {
      assert.equal(passe(R + p), false, p)
    }
    assert.equal(passe('https://sojori.s3.eu-west-3.amazonaws.com/MS/images/listing/a.jpg'), false)
  })
})
