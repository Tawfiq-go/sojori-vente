/**
 * Ce que le site de vente accepte de relayer depuis le bucket des photos.
 *
 * Ce bucket contient AUSSI des pièces d'identité, des contrats, des factures, des justificatifs et des captures
 * d'incident. Seuls les dossiers de la liste ci-dessous sortent par ce site ; tout le reste répond 404.
 * Un dossier n'entre dans la liste que s'il ne reçoit que des images faites pour être publiées
 * (`other` et `documents` n'y sont pas : photos d'équipiers, pièces de voyageurs…).
 * Sans dépendance : lu aussi par `next.config.ts`.
 */
export const SEAU = 'seraphic-vertex-474520-b8-listings-images';
const RACINE = `https://storage.googleapis.com/${SEAU}/`;

export const PREFIXES_PUBLICS = [
  'MS/images/listing/',
  'MS/images/cities/',
  'MS/images/city/',
  'MS/images/partner-services/',
  'MS/images/site/',
  'MS/images/blog/',
  'MS/images/slide/',
] as const;

/** Refusés même rangés dans un dossier public : les mêmes marques que celles que le stockage tient pour sensibles. */
const NOM_SENSIBLE = /invoice|passport|_id_front|_id_back/i;
const DOSSIER_SENSIBLE = /^(documents|incidents|invoicepdf|ledger|guestcontract.*)$/i;
const TYPE_IMAGE = /^image\/(jpeg|png|webp|gif|avif)\s*(;|$)/i;

export const CACHE_RELAIS = 'public, max-age=3600, s-maxage=3600';

/**
 * L'adresse à aller chercher, reconstruite morceau par morceau, ou `null`.
 * On ne suit jamais l'adresse reçue telle quelle : pas de paramètre (une ancienne version s'obtient par `generation`),
 * pas de `.` ni `..`, pas de barre encodée.
 */
export function adresseAutorisee(brut: string | null | undefined): string | null {
  if (!brut || !brut.startsWith(RACINE)) return null;
  const reste = brut.slice(RACINE.length);
  if (/[?#\\]/.test(reste)) return null;
  const morceaux: string[] = [];
  for (const m of reste.split('/')) {
    let clair: string;
    try {
      clair = decodeURIComponent(m);
    } catch {
      return null;
    }
    if (clair === '' || clair === '.' || clair === '..' || /[/\\%\u0000-\u001f\u007f]/.test(clair)) return null;
    morceaux.push(clair);
  }
  const objet = morceaux.join('/');
  if (!PREFIXES_PUBLICS.some((p) => objet.startsWith(p))) return null;
  if (morceaux.some((m) => DOSSIER_SENSIBLE.test(m)) || NOM_SENSIBLE.test(objet)) return null;
  return RACINE + morceaux.map(encodeURIComponent).join('/');
}

/** Un seul visage pour tous les refus : on ne dit pas si l'objet existe, et rien n'est gardé en cache. */
const introuvable = () => Response.json({ error: 'Not found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });

export async function relayer(brut: string | null | undefined, aller: typeof fetch = fetch): Promise<Response> {
  const adresse = adresseAutorisee(brut);
  if (!adresse) return introuvable();
  try {
    // Pas de redirection suivie : elle sortirait de la liste.
    const r = await aller(adresse, { redirect: 'error', cache: 'no-store', headers: { 'User-Agent': 'Sojori-Vente/1.0' } });
    const type = r.headers.get('content-type') ?? '';
    // Ni SVG ni HTML : servis depuis notre domaine, ils pourraient exécuter du script.
    if (!r.ok || !TYPE_IMAGE.test(type)) return introuvable();
    return new Response(await r.arrayBuffer(), {
      status: 200,
      headers: {
        'Content-Type': type,
        'Cache-Control': CACHE_RELAIS,
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('[image-proxy] échec :', error instanceof Error ? error.message : 'inconnu');
    return introuvable();
  }
}
