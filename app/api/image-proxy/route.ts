/**
 * Relais d'images publiques (en-têtes CORS). La liste blanche et toutes les règles sont dans `lib/images/relais.ts`.
 */
import type { NextRequest } from 'next/server';
import { relayer } from '@/lib/images/relais';

export async function GET(request: NextRequest) {
  return relayer(request.nextUrl.searchParams.get('url'));
}
