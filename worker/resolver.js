// Servicio gratuito (Cloudflare Worker) que abre enlaces CORTOS de mapas
// (maps.app.goo.gl, goo.gl/maps, maps.apple.com/p/…) y devuelve el lugar: nombre, dirección y coordenadas.
// El navegador no puede hacerlo solo por la política CORS. Solo acepta peticiones de Our List
// y solo abre enlaces de Google, Apple y Waze (no es un proxy abierto).
import { parseUrl, hasCoords } from '../js/linkparse.js';

const ORIGINS = ['https://dialhue-hub.github.io', 'http://localhost:8765'];
const HOST_OK = /(^|\.)(google\.[a-z.]+|goo\.gl|g\.co|apple\.com|apple|waze\.com)$/i;
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const ent = s => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const meta = (html, prop) => {
  const re = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${prop}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name|itemprop)=["']${prop}["']`, 'i');
  const m = html.match(re);
  return m ? ent(m[1] ?? m[2]) : '';
};

/** Extrae nombre / dirección / coordenadas del HTML de la página final. Exportada para pruebas. */
export function fromHtml(html) {
  const out = {};
  const title = meta(html, 'og:title') || ent((html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '');
  out.name = /^https?:\/\//i.test(title) ? '' : title.replace(/\s*[-–—·|]\s*(Google\s*Maps|Apple\s*Maps|Maps)\s*$/i, '').trim();
  out.description = meta(html, 'og:description') || meta(html, 'description');
  const num = s => (s == null ? NaN : +s);
  const tries = [
    () => [meta(html, 'place:location:latitude'), meta(html, 'place:location:longitude')],
    () => [meta(html, 'og:latitude'), meta(html, 'og:longitude')],
    () => [meta(html, 'latitude'), meta(html, 'longitude')],
    () => { const a = html.match(/"latitude"\s*:\s*"?(-?\d+\.\d+)/), b = html.match(/"longitude"\s*:\s*"?(-?\d+\.\d+)/); return [a?.[1], b?.[1]]; },
    () => { const m = html.match(/center=(-?\d+\.\d+)(?:%2C|,)(-?\d+\.\d+)/i); return [m?.[1], m?.[2]]; },
    () => { const m = html.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/); return [m?.[1], m?.[2]]; },
    () => { const m = html.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/); return [m?.[1], m?.[2]]; }
  ];
  for (const t of tries) {
    const [a, b] = t();
    if (hasCoords({ lat: num(a), lng: num(b) })) { out.lat = +a; out.lng = +b; break; }
  }
  const street = html.match(/"streetAddress"\s*:\s*"([^"]+)"/);
  if (street) out.address = ent(street[1]);
  return out;
}

const json = (obj, status, cors) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600', ...cors } });

export default {
  async fetch(req, env = {}) {
    const origin = req.headers.get('Origin') || '';
    const okOrigin = !origin || ORIGINS.includes(origin) || env.ALLOW_ANY;
    const cors = { 'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0], Vary: 'Origin', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': '*' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!okOrigin) return json({ error: 'origen no permitido' }, 403, cors);

    let target;
    try { target = new URL(new URL(req.url).searchParams.get('url')); } catch { return json({ error: 'falta ?url=' }, 400, cors); }
    const allowed = u => (u.protocol === 'https:' || (env.ALLOW_ANY && u.protocol === 'http:')) && (env.ALLOW_ANY || HOST_OK.test(u.hostname));
    if (!allowed(target)) return json({ error: 'enlace no permitido' }, 400, cors);

    let url = target.href, html = '', status = 0;
    try {
      for (let hop = 0; hop < 8; hop++) {
        const r = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': UA, 'Accept-Language': 'es-MX,es;q=0.9', Accept: 'text/html,*/*' } });
        status = r.status;
        const loc = r.headers.get('location');
        if (r.status >= 300 && r.status < 400 && loc) {
          const next = new URL(loc, url);
          if (!allowed(next)) break;
          url = next.href;
          continue;
        }
        html = (await r.text()).slice(0, 1_500_000);
        break;
      }
    } catch (e) { return json({ error: 'no pude abrir el enlace', detail: String(e).slice(0, 120) }, 502, cors); }

    // 1) lo que diga la URL final; 2) lo que diga la página
    const fromUrl = parseUrl(url) || {};
    // si Google nos dejó en una página intermedia, el lugar viaja en ?continue=
    try { const c = new URL(url); if (c.searchParams.get('continue') && /sorry|consent/.test(c.hostname + c.pathname)) url = c.searchParams.get('continue'); } catch {}
    const page = html ? fromHtml(html) : {};
    const res = {
      final: url,
      name: fromUrl.name || page.name || '',
      address: fromUrl.address || page.address || '',
      lat: fromUrl.lat ?? page.lat ?? null,
      lng: fromUrl.lng ?? page.lng ?? null,
      description: page.description || ''
    };
    if (!res.name && !hasCoords(res)) return json({ error: 'no encontré el lugar en ese enlace', final: url, status }, 422, cors);
    return json(res, 200, cors);
  }
};
