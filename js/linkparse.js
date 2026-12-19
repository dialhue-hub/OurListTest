// Lectura de enlaces y textos copiados desde Google Maps, Apple Maps, Waze, OpenStreetMap y geo:.
// Funciones puras (sin red) compartidas por la app y por el servicio que abre enlaces cortos (worker/).

const dec = s => { try { return decodeURIComponent(String(s).replace(/\+/g, ' ')); } catch { return String(s); } };
const validLL = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 && !(a === 0 && b === 0);
const NUM = '-?\\d{1,3}(?:\\.\\d+)?';
const PAIR = new RegExp(`^\\s*(${NUM})\\s*[,;\\s]\\s*(${NUM})\\s*$`);

export const hasCoords = p => !!p && p.lat != null && p.lng != null && validLL(+p.lat, +p.lng);

/** "19.43, -99.13" → {lat,lng} | null */
export function parseCoordsText(s) {
  const m = String(s || '').match(PAIR);
  if (!m) return null;
  const lat = +m[1], lng = +m[2];
  return validLL(lat, lng) ? { lat, lng } : null;
}

/** Saca la primera URL (o geo:) de un texto pegado. Lo que haya antes de ella se devuelve como `hint` (nombre). */
export function extractUrl(text) {
  const t = String(text || '');
  const m = t.match(/(?:https?:\/\/|geo:)[^\s<>"']+/i);
  if (!m) return null;
  const hint = t.slice(0, m.index).split(/\r?\n/).map(s => s.trim()).filter(Boolean)[0] || '';
  return { url: m[0].replace(/[).,;]+$/, ''), hint };
}

/** Texto que parece un enlace o unas coordenadas (y no una búsqueda por nombre) */
export const looksLikeLink = s => /https?:\/\/|^geo:/i.test(s) || !!parseCoordsText(s);

const pushLL = (o, lat, lng) => { if (validLL(+lat, +lng) && !hasCoords(o)) { o.lat = +lat; o.lng = +lng; } };

/**
 * Lee lo que se pueda de una URL sin usar la red.
 * Devuelve { provider, name?, address?, lat?, lng?, opaque } o null si no es un enlace de mapas.
 * `opaque: true` = enlace corto/ID que no trae el lugar y hay que abrirlo para saber cuál es.
 */
export function parseUrl(raw) {
  raw = String(raw || '').trim();
  const out = {};

  // geo:19.43,-99.13?q=Nombre
  const g = raw.match(/^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:[^?]*)(?:\?(.*))?$/i);
  if (g) {
    out.provider = 'geo'; pushLL(out, g[1], g[2]);
    const q = new URLSearchParams(g[3] || '').get('q');
    if (q && !parseCoordsText(q)) out.name = q.replace(/\(.*$/, '').trim() || undefined;
    out.opaque = !hasCoords(out);
    return out;
  }

  let u; try { u = new URL(raw); } catch { return null; }
  const h = u.hostname.toLowerCase().replace(/^www\./, '');
  const p = u.searchParams;
  const full = dec(raw);
  const path = u.pathname;

  /* ---------- Páginas intermedias de Google (anti-robots / consentimiento): el destino viaja en ?continue= ---------- */
  if (/(^|\.)google\.[a-z.]+$/.test(h) && (/^\/sorry\b/.test(path) || h.startsWith('consent.')) && p.get('continue')) {
    return parseUrl(p.get('continue'));
  }

  /* ---------- Google Maps ---------- */
  const googleShort = /^(maps\.app\.goo\.gl|goo\.gl|g\.co)$/.test(h);
  const googleHost = /(^|\.)google\.[a-z.]+$/.test(h);
  if (googleShort || (googleHost && (/^\/maps/.test(path) || h.startsWith('maps.')))) {
    out.provider = 'google';
    if (googleShort) { out.opaque = true; return out; }
    // El pin (!3d!4d) manda sobre el centro de la vista (@lat,lng)
    let m = full.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
    if (m) pushLL(out, m[1], m[2]);
    for (const k of ['q', 'query', 'destination', 'daddr', 'll', 'center', 'sll']) {
      const v = p.get(k), c = v && parseCoordsText(v);
      if (c) { pushLL(out, c.lat, c.lng); break; }
    }
    m = full.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (m) pushLL(out, m[1], m[2]);
    const pm = path.match(/\/(?:place|search)\/([^/@]+)/);
    if (pm) out.name = dec(pm[1]).trim();
    if (!out.name) for (const k of ['q', 'query', 'destination', 'daddr']) {
      const v = p.get(k); if (v && !parseCoordsText(v)) { out.name = v.trim(); break; }
    }
    // "Nombre, Calle 1, Ciudad" → nombre + dirección
    if (out.name && out.name.includes(',') && !out.address) {
      const [first, ...rest] = out.name.split(',');
      out.address = out.name; out.name = first.trim();
    }
    out.opaque = !hasCoords(out) && !out.name;
    return out;
  }

  /* ---------- Apple Maps ---------- */
  if (/^maps\.apple(\.com)?$/.test(h)) {
    out.provider = 'apple';
    for (const k of ['coordinate', 'll', 'sll', 'center', 'daddr', 'q']) {
      const v = p.get(k), c = v && parseCoordsText(v);
      if (c) { pushLL(out, c.lat, c.lng); break; }
    }
    const name = p.get('name') || (p.get('q') && !parseCoordsText(p.get('q')) ? p.get('q') : '');
    if (name) out.name = name.trim();
    const addr = p.get('address') || p.get('daddr');
    if (addr && !parseCoordsText(addr)) out.address = addr.trim();
    out.opaque = !hasCoords(out) && !out.name && !out.address; // /p/XXXX, ?auid=…, ?place-id=…
    return out;
  }

  /* ---------- Waze ---------- */
  if (/(^|\.)waze\.com$/.test(h)) {
    out.provider = 'waze';
    const c = parseCoordsText(p.get('ll') || '');
    if (c) pushLL(out, c.lat, c.lng);
    if (p.get('q')) out.name = p.get('q');
    out.opaque = !hasCoords(out) && !out.name;
    return out;
  }

  /* ---------- OpenStreetMap ---------- */
  if (/(^|\.)openstreetmap\.org$/.test(h)) {
    out.provider = 'osm';
    if (p.get('mlat')) pushLL(out, p.get('mlat'), p.get('mlon'));
    const m = (u.hash || '').match(/map=\d+\/(-?\d+\.\d+)\/(-?\d+\.\d+)/);
    if (m) pushLL(out, m[1], m[2]);
    out.opaque = !hasCoords(out);
    return out;
  }
  return null;
}
