import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, describe, it } from 'node:test'
import { dateLongue, indicationCalendrier, joursDuMois, moisVoisin, paiementDuLien, quandAffiche, titreAffiche, adresseRetour, attenteAccord, cleCommande, codeErreur, commandeAllumee, corpsFormules, dateCourte, dateDuLien, dateEvenement, datesAChoisir, encoreRetenue, geste, ipDuVisiteur, lienOuvrable, limiteur, lireCommandeGardee, montantMad, panneauApercu, panneauCommande, premiereDateLibre, quandPeriodique, raisonFermee, relayer, retourBanque, totalFormules } from '../../lib/site/commande.ts'

const ID = 'ab'.repeat(12)
const prestationEnCours = { etat: 'en_cours', service: { forme: 'prestation' }, serviceLu: { commandable: true } }

describe('panneau de commande : quand il apparaît', () => {
  it('landing en cours + prestation commandable + interrupteur allumé + hors aperçu', () => {
    assert.equal(panneauCommande(prestationEnCours, false, true), true)
  })
  it('éteint : jamais (le comportement d’avant est inchangé)', () => {
    assert.equal(panneauCommande(prestationEnCours, false, false), false)
  })
  it('aperçu : jamais (aucune commande depuis un brouillon)', () => {
    assert.equal(panneauCommande(prestationEnCours, true, true), false)
  })
  it('pas en cours (à venir, terminée), carte de restaurant, service non commandable (partenaire, Mews), sans service lu : jamais', () => {
    assert.equal(panneauCommande({ ...prestationEnCours, etat: 'a_venir' }, false, true), false)
    assert.equal(panneauCommande({ ...prestationEnCours, etat: 'terminee' }, false, true), false)
    assert.equal(panneauCommande({ ...prestationEnCours, service: { forme: 'carte' } }, false, true), false)
    assert.equal(panneauCommande({ ...prestationEnCours, serviceLu: { commandable: false } }, false, true), false)
    assert.equal(panneauCommande({ etat: 'en_cours', service: { forme: 'prestation' } }, false, true), false)
    assert.equal(panneauCommande(undefined, false, true), false)
  })
  it('l’interrupteur : exactement « 1 »', () => {
    assert.equal(commandeAllumee({ SITE_COMMANDE_LANDING: '1' }), true)
    for (const v of [undefined, '', '0', 'true', 'oui', ' ']) assert.equal(commandeAllumee({ SITE_COMMANDE_LANDING: v }), false, String(v))
    assert.equal(commandeAllumee({ SITE_COMMANDE_LANDING: ' 1 ' }), true)
  })
})

describe('gestes : liste fermée', () => {
  it('les trois gestes, avec le chemin srv-site', () => {
    assert.deepEqual(geste('GET', 'pm-test', 'page_1', ['creneaux']), { methode: 'GET', chemin: 'pm/pm-test/landings/page_1/commande/creneaux' })
    assert.deepEqual(geste('POST', 'pm-test', 'page_1', ['commande']), { methode: 'POST', chemin: 'pm/pm-test/landings/page_1/commande' })
    assert.deepEqual(geste('POST', 'pm-test', 'page_1', ['commande', ID.toUpperCase(), 'paiement']), { methode: 'POST', chemin: `pm/pm-test/landings/page_1/commande/${ID}/paiement` })
  })
  it('tout le reste est refusé : mauvaise méthode, geste inconnu, identifiant invalide, slug ou page forgés (../, espaces, trop longs)', () => {
    assert.equal(geste('POST', 'pm-test', 'p', ['creneaux']), null)
    assert.equal(geste('GET', 'pm-test', 'p', ['commande']), null)
    assert.equal(geste('GET', 'pm-test', 'p', ['commande', ID, 'paiement']), null)
    assert.equal(geste('POST', 'pm-test', 'p', ['commande', 'pas-un-id', 'paiement']), null)
    assert.equal(geste('POST', 'pm-test', 'p', ['commande', ID, 'paiement', 'x']), null)
    assert.equal(geste('DELETE', 'pm-test', 'p', ['commande']), null)
    assert.equal(geste('POST', '../admin', 'p', ['commande']), null)
    assert.equal(geste('POST', 'PM', 'p', ['commande']), null)
    assert.equal(geste('POST', 'pm-test', 'a/b', ['commande']), null)
    assert.equal(geste('POST', 'pm-test', 'x'.repeat(81), ['commande']), null)
    assert.equal(geste('POST', 'pm-test', '', ['commande']), null)
  })
})

describe('adresse du visiteur, limite, erreurs, lien', () => {
  it('la DERNIÈRE adresse de x-forwarded-for gagne (jamais l’entrée forgée à gauche), sinon x-real-ip', () => {
    assert.equal(ipDuVisiteur('6.6.6.6, 1.2.3.4', null), '1.2.3.4')
    assert.equal(ipDuVisiteur(null, '5.5.5.5'), '5.5.5.5')
    assert.equal(ipDuVisiteur('', ''), '')
    assert.equal(ipDuVisiteur('x'.repeat(200), null).length, 64)
  })
  it('limite par adresse et par fenêtre', () => {
    let t = 0
    const trop = limiteur(2, 1000, () => t)
    assert.deepEqual([trop('a'), trop('a'), trop('a')], [false, false, true])
    assert.equal(trop('b'), false)
    t = 1500
    assert.equal(trop('a'), false)
  })
  it('codes d’erreur connus ou « autre » ; lien de paiement https seulement', () => {
    assert.equal(codeErreur('CRENEAU_COMPLET'), 'CRENEAU_COMPLET')
    assert.equal(codeErreur('MongoError xyz'), 'autre')
    assert.equal(codeErreur(undefined), 'autre')
    assert.equal(lienOuvrable('https://pay.example/pay?t=1'), true)
    for (const v of ['http://x', 'javascript:alert(1)', 'https://', '', 5, null, 'https://a b']) assert.equal(lienOuvrable(v), false, String(v))
  })
  it('montant rendu par le serveur, sans décimales inutiles', () => {
    assert.match(montantMad(28000, 'MAD', 'fr'), /280/)
    assert.match(montantMad(28050, 'MAD', 'fr'), /280[,.]50/)
  })
})

describe('relais serveur vers srv-site (vrai faux serveur HTTP)', () => {
  let faux: http.Server
  let recus: Array<{ methode: string; url: string; entetes: http.IncomingHttpHeaders; corps: string }> = []
  let repondre: () => { statut: number; corps: string } = () => ({ statut: 200, corps: '{"success":true,"data":{}}' })
  let env: Record<string, string | undefined> = {}
  const demande = (extra: Record<string, unknown> = {}) => ({ methode: 'POST', slug: 'pm-test', pageId: 'page_1', suite: ['commande'], recherche: new URLSearchParams(), corps: '{"client":{"nom":"Y"}}', forwardedFor: '8.8.8.8', realIp: null, ...extra }) as Parameters<typeof relayer>[0]

  before(async () => {
    faux = http.createServer((req, res) => {
      const morceaux: Buffer[] = []
      req.on('data', (d) => morceaux.push(d))
      req.on('end', () => {
        recus.push({ methode: req.method ?? '', url: req.url ?? '', entetes: req.headers, corps: Buffer.concat(morceaux).toString() })
        const r = repondre()
        res.writeHead(r.statut, { 'content-type': 'application/json' })
        res.end(r.corps)
      })
    })
    await new Promise<void>((ok) => faux.listen(0, '127.0.0.1', ok))
  })
  after(() => faux.close())
  beforeEach(() => {
    recus = []
    repondre = () => ({ statut: 201, corps: '{"success":true,"data":{"commandeId":"x","totalCentimes":28000}}' })
    env = { SITE_COMMANDE_LANDING: '1', SITE_API_URL: `http://127.0.0.1:${(faux.address() as AddressInfo).port}/api/v1/public/sites` }
  })

  it('ÉTEINT : 404, aucun appel', async () => {
    const r = await relayer(demande(), { ...env, SITE_COMMANDE_LANDING: undefined })
    assert.equal(r.statut, 404)
    assert.equal(recus.length, 0)
  })
  it('un geste inconnu : 404 sans appel', async () => {
    assert.equal((await relayer(demande({ suite: ['admin'] }), env)).statut, 404)
    assert.equal((await relayer(demande({ slug: '../x' }), env)).statut, 404)
    assert.equal(recus.length, 0)
  })
  it('la commande part vers le bon chemin srv-site, avec l’adresse du visiteur, le corps tel quel ; la réponse revient telle quelle', async () => {
    const r = await relayer(demande(), env)
    assert.equal(r.statut, 201)
    assert.deepEqual(JSON.parse(r.corps), { success: true, data: { commandeId: 'x', totalCentimes: 28000 } })
    assert.equal(recus[0].methode, 'POST')
    assert.equal(recus[0].url, '/api/v1/public/sites/pm/pm-test/landings/page_1/commande')
    assert.equal(recus[0].entetes['x-forwarded-for'], '8.8.8.8')
    assert.equal(recus[0].corps, '{"client":{"nom":"Y"}}')
  })
  it('les créneaux : GET, seule la date est transmise', async () => {
    repondre = () => ({ statut: 200, corps: '{"success":true,"data":{"creneaux":[]}}' })
    await relayer(demande({ methode: 'GET', suite: ['creneaux'], corps: null, recherche: new URLSearchParams('date=2030-01-01&ownerId=evil&id=1') }), env)
    assert.equal(recus[0].methode, 'GET')
    assert.equal(recus[0].url, '/api/v1/public/sites/pm/pm-test/landings/page_1/commande/creneaux?date=2030-01-01')
  })
  it('événement : l’identifiant de la formule (24 hexadécimaux) suit la date, ramené en minuscules', async () => {
    await relayer(demande({ methode: 'GET', suite: ['creneaux'], corps: null, recherche: new URLSearchParams(`date=2030-01-01&formule=${'A'.repeat(24)}`) }), env)
    assert.equal(recus[0].url, `/api/v1/public/sites/pm/pm-test/landings/page_1/commande/creneaux?date=2030-01-01&formule=${'a'.repeat(24)}`)
  })
  it('soirée : l’indice de formule (un chiffre de 0 à 5) suit la date ; toute autre valeur est ignorée', async () => {
    await relayer(demande({ methode: 'GET', suite: ['creneaux'], corps: null, recherche: new URLSearchParams('date=2030-01-01&formule=2') }), env)
    assert.equal(recus[0].url, '/api/v1/public/sites/pm/pm-test/landings/page_1/commande/creneaux?date=2030-01-01&formule=2')
    for (const f of ['9', '01', '-1', 'x', '2&ownerId=evil']) {
      recus = []
      await relayer(demande({ methode: 'GET', suite: ['creneaux'], corps: null, recherche: new URLSearchParams(`date=2030-01-01&formule=${encodeURIComponent(f)}`) }), env)
      assert.equal(recus[0].url, '/api/v1/public/sites/pm/pm-test/landings/page_1/commande/creneaux?date=2030-01-01', f)
    }
  })
  it('une date trop longue ou piégée est coupée à 10 caractères avant d’être transmise', async () => {
    await relayer(demande({ methode: 'GET', suite: ['creneaux'], corps: null, recherche: new URLSearchParams('date=2030-01-01%26ownerId%3Devil') }), env)
    assert.equal(recus[0].url, '/api/v1/public/sites/pm/pm-test/landings/page_1/commande/creneaux?date=2030-01-01')
  })
  it('le lien de paiement : POST sur la commande du chemin', async () => {
    await relayer(demande({ suite: ['commande', ID, 'paiement'], corps: '{}' }), env)
    assert.equal(recus[0].url, `/api/v1/public/sites/pm/pm-test/landings/page_1/commande/${ID}/paiement`)
  })
  it('corps trop long (413), corps illisible ou qui n’est pas un objet (400) : refusés ICI, sans appel', async () => {
    assert.equal((await relayer(demande({ corps: `{"a":"${'x'.repeat(4100)}"}` }), env)).statut, 413)
    assert.equal((await relayer(demande({ corps: '{pas du json' }), env)).statut, 400)
    assert.equal((await relayer(demande({ corps: '[1]' }), env)).statut, 400)
    assert.equal((await relayer(demande({ corps: '"x"' }), env)).statut, 400)
    assert.equal(recus.length, 0)
  })
  it('limite par adresse : au-delà de 12 commandes par minute, 429 sans appel', async () => {
    const ip = '4.4.4.4'
    for (let i = 0; i < 12; i++) assert.equal((await relayer(demande({ forwardedFor: ip }), env)).statut, 201)
    const n = recus.length
    assert.equal((await relayer(demande({ forwardedFor: ip }), env)).statut, 429)
    assert.equal(recus.length, n)
    assert.equal((await relayer(demande({ forwardedFor: '4.4.4.5' }), env)).statut, 201)
  })
  it('les créneaux ont aussi une limite par adresse (60 par minute), séparée de celle des commandes', async () => {
    repondre = () => ({ statut: 200, corps: '{"success":true,"data":{"creneaux":[]}}' })
    const lecture = (ip: string) => relayer(demande({ methode: 'GET', suite: ['creneaux'], corps: null, forwardedFor: ip, recherche: new URLSearchParams('date=2030-01-01') }), env)
    for (let i = 0; i < 60; i++) assert.equal((await lecture('2.2.2.2')).statut, 200)
    const n = recus.length
    assert.equal((await lecture('2.2.2.2')).statut, 429)
    assert.equal(recus.length, n)
    assert.equal((await lecture('2.2.2.3')).statut, 200)
    // Les lectures ne consomment pas le budget des commandes de la même adresse.
    repondre = () => ({ statut: 201, corps: '{"success":true,"data":{}}' })
    assert.equal((await relayer(demande({ forwardedFor: '2.2.2.2' }), env)).statut, 201)
  })
  it('les erreurs de srv-site passent avec leur statut ; srv-site injoignable : 503 commande_indisponible', async () => {
    repondre = () => ({ statut: 409, corps: '{"success":false,"error":"CRENEAU_COMPLET"}' })
    const r = await relayer(demande({ forwardedFor: '3.3.3.3' }), env)
    assert.deepEqual([r.statut, JSON.parse(r.corps).error], [409, 'CRENEAU_COMPLET'])
    const mort = await relayer(demande({ forwardedFor: '3.3.3.4' }), { ...env, SITE_API_URL: 'http://127.0.0.1:1/api/v1/public/sites' })
    assert.deepEqual([mort.statut, JSON.parse(mort.corps).error], [503, 'commande_indisponible'])
  })
})

describe('événement : le panneau de réservation', () => {
  it('une landing d’événement en vente a son panneau ; fermé, en aperçu ou éteint : non', () => {
    const evt = { etat: 'en_cours', service: { forme: 'evenement' }, serviceLu: { commandable: true } }
    assert.equal(panneauCommande(evt, false, true), true)
    assert.equal(panneauCommande({ ...evt, serviceLu: { commandable: false } }, false, true), false)
    assert.equal(panneauCommande(evt, true, true), false)
    assert.equal(panneauCommande(evt, false, false), false)
    assert.equal(panneauCommande({ ...evt, service: { forme: 'carte' } }, false, true), false)
  })
})

describe('événement : les refus se disent', () => {
  it('EVENEMENT_FERME, EVENEMENT_PASSE et EVENEMENT_SEUL sont des codes connus du panneau', () => {
    for (const c of ['EVENEMENT_FERME', 'EVENEMENT_PASSE', 'EVENEMENT_SEUL', 'MODE_PAIEMENT_REFUSE', 'SUR_PLACE_PLAFOND', 'DATE_EVENEMENT_INVALIDE', 'EVENEMENT_UNE_DATE']) assert.equal(codeErreur(c), c)
  })
})


describe('dateEvenement : la date d\'un événement, heure du LIEU, jamais convertie', () => {
  it('lit AAAA-MM-JJThh:mm telle quelle, et rend vide sinon', () => {
    const fr = dateEvenement('2026-12-31T21:00', 'fr')
    assert.match(fr, /31/)
    assert.match(fr, /décembre/)
    assert.match(fr, /21:00|21 h 00/)
    assert.equal(dateEvenement('2026-12-31', 'fr'), '')
    assert.equal(dateEvenement('n’importe quoi', 'en'), '')
    assert.equal(dateEvenement('2026-02-30T10:00x', 'fr'), '')
  })
})

describe('événement périodique : les dates à choisir', () => {
  it('seulement si la répétition est lue ; dates servies, jamais calculées ; la première libre est proposée', () => {
    assert.equal(datesAChoisir(undefined), undefined)
    assert.equal(datesAChoisir({ prochaines: [{ date: '2026-12-31', restantes: 4 }] }), undefined, 'date unique')
    const dates = datesAChoisir({ repetition: { heure: '12:00' }, prochaines: [{ date: '2026-12-06', restantes: 0 }, { date: '2026-12-13', restantes: 3 }, { date: 'x', restantes: 9 }] })
    assert.deepEqual(dates, [
      { date: '2026-12-06', debut: '2026-12-06T12:00', restantes: 0 },
      { date: '2026-12-13', debut: '2026-12-13T12:00', restantes: 3 },
    ])
    assert.equal(premiereDateLibre(dates), '2026-12-13', 'jamais une date complète')
    assert.equal(premiereDateLibre([{ date: '2026-12-06', restantes: 0 }]), '')
    assert.equal(premiereDateLibre(undefined), '')
    assert.deepEqual(datesAChoisir({ repetition: { heure: '12:00' } }), [])
  })
})

describe('événement : fermé, aperçu, plusieurs formules', () => {
  const e = { statut: 'en_vente', reservable: false, restantes: 80, prochaines: [{}] }
  it('la raison se dit au public : désactivé, plus de date, complet ; réservable, non lu ou en aperçu : rien', () => {
    assert.equal(raisonFermee({ ...e, statut: 'suspendu' }, false), 'evtFerme')
    assert.equal(raisonFermee({ ...e, statut: 'termine' }, false), 'evtTermine')
    assert.equal(raisonFermee({ ...e, prochaines: [] }, false), 'evtTermine')
    assert.equal(raisonFermee(e, false), 'soireeComplet')
    assert.equal(raisonFermee({ ...e, reservable: true }, false), null)
    assert.equal(raisonFermee({ ...e, statut: 'suspendu' }, true), null)
    assert.equal(raisonFermee(undefined, false), null)
  })
  it('aperçu : le panneau d’un événement se montre, brouillon compris ; jamais au public, ni pour une prestation, ni terminé, ni sans événement lu', () => {
    const o = { service: { forme: 'evenement' }, evenementLu: { statut: 'brouillon' } }
    assert.equal(panneauApercu(o, true), true)
    assert.equal(panneauApercu(o, false), false)
    assert.equal(panneauApercu({ ...o, service: { forme: 'prestation' } }, true), false)
    assert.equal(panneauApercu({ ...o, evenementLu: { statut: 'termine' } }, true), false)
    assert.equal(panneauApercu({ service: o.service }, true), false)
  })
  it('une formule : l’écriture d’avant ; plusieurs : `formules` ; aucune : rien ne part ; total = prix du catalogue × places', () => {
    const A = 'a'.repeat(24)
    const B = 'b'.repeat(24)
    assert.deepEqual(corpsFormules({ [A]: 2, [B]: 0 }), { formule: A, quantite: 2 })
    assert.deepEqual(corpsFormules({ [A]: 2, [B]: 1 }), { formules: [{ id: A, quantite: 2 }, { id: B, quantite: 1 }] })
    assert.equal(corpsFormules({ [A]: 0 }), null)
    assert.equal(corpsFormules({}), null)
    const f = [{ id: A, prixCentimes: 69_000 }, { id: B, prixCentimes: 39_000 }]
    assert.equal(totalFormules(f, { [A]: 2, [B]: 1 }), 177_000)
    assert.equal(totalFormules([{ id: A }], { [A]: 1 }), null)
    assert.equal(totalFormules(f, {}), 0)
  })
  it('une date choisie par lien doit être proposée et avoir de la place ; la répétition se dit en clair', () => {
    const dates = [{ date: '2026-12-06', restantes: 3 }, { date: '2026-12-13', restantes: 0 }]
    assert.equal(dateDuLien('#reserver-d2026-12-06', dates), '2026-12-06')
    for (const h of ['#reserver-d2026-12-13', '#reserver-d2026-12-20', '#reserver-f0', '']) assert.equal(dateDuLien(h, dates), '', h)
    assert.equal(dateDuLien('#reserver-d2026-12-06', undefined), '')
    const mots = { chaque: 'Chaque {jours}', tous: 'Tous les jours' }
    assert.equal(quandPeriodique({ jours: [0], heure: '12:00', heureFin: '16:00' }, 'fr', mots), 'Chaque dimanche · 12:00 - 16:00')
    assert.equal(quandPeriodique({ jours: [0, 1, 2, 3, 4, 5, 6], heure: '10:00', heureFin: null }, 'fr', mots), 'Tous les jours · 10:00')
    assert.equal(quandPeriodique(undefined, 'fr', mots), '')
    assert.match(dateCourte('2026-11-29', 'fr'), /dim.*29.*nov/)
    assert.equal(dateCourte('x', 'fr'), '')
  })
})

describe('retour de la banque', () => {
  const c = { commandeId: ID, numero: 'C-1', totalCentimes: 108000, devise: 'MAD', retenueJusquA: '2026-11-29T12:15:00.000Z', jeton: 'j' }
  it('seuls ok et fail sont lus', () => {
    assert.equal(retourBanque('?paiementId=x&retour=fail'), 'fail')
    assert.equal(retourBanque('?retour=ok'), 'ok')
    for (const r of ['', '?retour=', '?retour=paye', '?autre=ok']) assert.equal(retourBanque(r), null, r)
  })
  it('l’adresse de retour : cette page, sans paramètre ni ancre, en https seulement', () => {
    assert.equal(adresseRetour(new URL('https://nommos.sites.sojori.com/en/brunch?a=1#reserver')), 'https://nommos.sites.sojori.com/en/brunch')
    assert.equal(adresseRetour(new URL('http://localhost:3009/brunch')), undefined)
  })
  it('la commande gardée : relue si elle a sa forme, rien d’autre n’est repris', () => {
    assert.deepEqual(lireCommandeGardee(JSON.stringify({ ...c, email: 'a@b.c' })), c)
    assert.equal(lireCommandeGardee(JSON.stringify({ ...c, retenueJusquA: 'demain' }))?.retenueJusquA, null)
    for (const v of [null, '', '{', '[]', '42', JSON.stringify({ ...c, commandeId: 'x' }), JSON.stringify({ ...c, jeton: 1 }), JSON.stringify({ ...c, totalCentimes: 'x' })]) assert.equal(lireCommandeGardee(v), null, String(v))
  })
  it('on ne réessaie que tant que les places sont retenues', () => {
    assert.equal(encoreRetenue(c, Date.parse('2026-11-29T12:14:59Z')), true)
    assert.equal(encoreRetenue(c, Date.parse('2026-11-29T12:15:00Z')), false)
    assert.equal(encoreRetenue({ ...c, retenueJusquA: null }), false)
  })
  it('une clé par site et par page', () => assert.notEqual(cleCommande('a', 'p1'), cleCommande('a', 'p2')))
})

describe('mise en page bohème : textes et calendrier', () => {
  const mots = { des: 'Dès le {date}', tous: 'Tous les {jours} dès {heure}', tousLesJours: 'Tous les jours' }
  it('la ligne de date vient de l’événement ; le début ne se dit que s’il est à venir', () => {
    const r = { jours: [0], heure: '12:00' }
    assert.equal(quandAffiche(r, '2026-11-29T12:00', '2026-11-24', 'fr', mots), 'Dès le 29 novembre 2026 • Tous les dimanches dès 12h')
    assert.equal(quandAffiche(r, '2026-11-29T12:00', '2026-12-01', 'fr', mots), 'Tous les dimanches dès 12h')
    assert.equal(quandAffiche({ jours: [5, 6], heure: '12:30' }, '2026-01-01T12:30', '2026-12-01', 'fr', mots), 'Tous les vendredis et samedis dès 12h30')
    assert.equal(quandAffiche({ jours: [0, 1, 2, 3, 4, 5, 6], heure: '10:00' }, '2026-01-01T10:00', '2026-12-01', 'fr', mots), 'Tous les jours · 10h')
    assert.equal(quandAffiche(r, '2026-11-29T12:00', '2026-12-01', 'en', { ...mots, tous: 'Every {jours} from {heure}' }), 'Every Sunday from 12:00')
    assert.equal(quandAffiche(undefined, '2026-11-29T12:00', '2026-11-24', 'fr', mots), '')
  })
  it('l’indication du calendrier', () => {
    const m = { uniquement: 'Uniquement le {jours}', jusquau: 'jusqu’au {date}' }
    assert.equal(indicationCalendrier({ jours: [0], au: '2027-05-30' }, 'fr', m), 'Uniquement le dimanche, jusqu’au 30 mai 2027')
    assert.equal(indicationCalendrier({ jours: [0, 1, 2, 3, 4, 5, 6], au: '2027-05-30' }, 'fr', m), 'Jusqu’au 30 mai 2027')
    assert.equal(indicationCalendrier({ jours: [0, 1, 2, 3, 4, 5, 6], au: null }, 'fr', m), '')
  })
  it('les jours d’un mois commencent le lundi ; mois voisins à cheval sur l’année ; valeur mal formée : rien', () => {
    const n = joursDuMois('2026-11')
    assert.equal(n.findIndex((x) => x !== null), 6)
    assert.equal(n.at(-1), '2026-11-30')
    assert.equal(joursDuMois('2028-02').at(-1), '2028-02-29')
    assert.deepEqual([joursDuMois('2026-13'), joursDuMois('x')], [[], []])
    assert.deepEqual([moisVoisin('2026-12', 1), moisVoisin('2027-01', -1)], ['2027-01', '2026-12'])
  })
  it('le mode de paiement d’un lien, le titre, une date longue', () => {
    assert.deepEqual(['#reserver-sur-place', '#reserver-carte', '#reserver', ''].map(paiementDuLien), ['sur_place', 'carte', null, null])
    assert.deepEqual(titreAffiche(' BOHO  Sunday Brunch '), { grand: 'BOHO', ecriture: 'Sunday Brunch' })
    assert.deepEqual(titreAffiche('Brunch'), { grand: 'Brunch', ecriture: '' })
    assert.equal(dateLongue('2026-13-99', 'fr'), '')
  })
})

describe('N4 : une demande qui attend l’accord du prestataire', () => {
  it('se reconnaît au statut « a_valider » ou au drapeau du serveur ; le refus du lien a son propre texte', () => {
    assert.equal(attenteAccord({ statut: 'a_valider' }), true)
    assert.equal(attenteAccord({ statut: 'en_attente_paiement', attenteAccord: true }), true)
    assert.equal(attenteAccord({ statut: 'en_attente_paiement', attenteAccord: false }), false)
    assert.equal(attenteAccord({ statut: 'validee' }), false)
    assert.equal(attenteAccord(null), false)
    assert.equal(codeErreur('COMMANDE_A_VALIDER'), 'COMMANDE_A_VALIDER')
  })
})
