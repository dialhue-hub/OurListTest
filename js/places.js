// Búsqueda de lugares y fotos.
//  - Con clave de Google (config.js o localStorage 'ourlist.gkey'): Google Places API (New) → mejor cobertura y fotos.
//  - Sin clave: OpenStreetMap (Nominatim + Photon), sin fotos.
import { GOOGLE_API_KEY, RESOLVER_URL } from './config.js';
import { extractUrl, parseUrl, parseCoordsText, hasCoords, looksLikeLink } from './linkparse.js';
export { hasCoords, looksLikeLink };
export const extractLink = t => extractUrl(t);

export const key = () => { try { return localStorage.getItem('ourlist.gkey') || GOOGLE_API_KEY || ''; } catch { return GOOGLE_API_KEY || ''; } };
export const hasGoogle = () => !!key();

const GP = 'https://places.googleapis.com/v1';
let lastWarn = '';
export const warning = () => lastWarn;

/* ---------- Enlaces pegados (Google Maps, Apple Maps, Waze, coordenadas…) ---------- */
export const resolverUrl = () => { try { return localStorage.getItem('ourlist.resolver') || RESOLVER_URL || ''; } catch { return RESOLVER_URL || ''; } };
export const hasResolver = () => !!resolverUrl();

const NEEDS_RESOLVER = 'Ese es un enlace corto: hay que abrirlo en internet para saber qué lugar es, y todavía no está activado el servicio que lo hace. Mientras tanto busca el lugar por nombre, o abre el enlace y copia la dirección larga de la barra del navegador.';

async function viaResolver(url) {
  const r = await fetch(`${resolverUrl()}?url=${encodeURIComponent(url)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'error ' + r.status);
  return j;
}

// "Nombre, Dirección" sin repetir el nombre cuando la dirección ya empieza con él
const flat = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const textQuery = p => (p.address && flat(p.address).startsWith(flat(p.name)) ? p.address : [p.name, p.address].filter(Boolean).join(', '));

// Empareja un lugar leído de un enlace con el lugar real de Google (para tener sus fotos)
async function googleMatch(place) {
  const q = textQuery(place);
  if (!q) return null;
  const body = { textQuery: q, languageCode: 'es', pageSize: 5 };
  if (hasCoords(place)) body.locationBias = { circle: { center: { latitude: place.lat, longitude: place.lng }, radius: 250 } };
  const r = await fetch(`${GP}/places:searchText`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key(), 'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location' },
    body: JSON.stringify(body)
  });
  if (!r.ok) return null;
  const list = ((await r.json()).places || []).map(p => ({
    id: p.id, name: p.displayName?.text || place.name, address: p.formattedAddress || '',
    lat: p.location?.latitude ?? null, lng: p.location?.longitude ?? null, source: 'google'
  }));
  if (!hasCoords(place)) return list[0] || null;
  const dist = p => Math.hypot((p.lat - place.lat) * 111000, (p.lng - place.lng) * 111000 * Math.cos(place.lat * Math.PI / 180));
  const best = list.filter(hasCoords).sort((a, b) => dist(a) - dist(b))[0];
  return best && dist(best) < 400 ? best : null;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * Intenta SIEMPRE conseguir coordenadas para un lugar que no las tiene (sin necesitar clave de Google):
 *   1) por nombre + dirección (si el nombre coincide, el pin es exacto)
 *   2) por dirección, y luego por colonia / ciudad (pin APROXIMADO: approx = true)
 * Devuelve { lat, lng, approx } o null.
 */
export async function geocodeLadder(place) {
  // Un nombre suelto (sin dirección) puede coincidir con cualquier país: no se adivina, se deja para colocarlo a mano.
  if (!(place.address || '').trim()) return null;
  const parts = (place.address || '').split(',').map(x => x.trim()).filter(Boolean);
  const rest = parts.length && flat(parts[0]) === flat(place.name) ? parts.slice(1) : parts; // dirección sin el nombre
  const tries = [];
  if (place.name) tries.push({ q: textQuery(place), exact: true });
  if (rest.length) tries.push({ q: rest.join(', '), exact: false });
  if (rest.length > 2) tries.push({ q: rest.slice(1).join(', '), exact: false });
  if (rest.length > 3) tries.push({ q: rest.slice(-3).join(', '), exact: false });
  if (rest.length > 2) tries.push({ q: rest.slice(-2).join(', '), exact: false });
  if (!tries.length && place.name) tries.push({ q: place.name, exact: false });
  const seen = new Set();
  for (const t of tries) {
    if (seen.has(t.q)) continue; seen.add(t.q);
    try {
      const res = await osmSearch(t.q);
      const pick = t.exact ? res.find(o => { const a = flat(o.name), b = flat(place.name); return a && b && (a.includes(b) || b.includes(a)); }) : res[0];
      if (pick && hasCoords(pick)) return { lat: pick.lat, lng: pick.lng, approx: !t.exact };
    } catch {}
    await sleep(1100); // respeto al límite de Nominatim (1 consulta por segundo)
  }
  return null;
}

/** Texto pegado → { place } | { error } . Acepta enlaces de Google Maps / Apple Maps / Waze / OSM / geo: y coordenadas. */
export async function resolveLink(text) {
  text = String(text || '').trim();
  const c = parseCoordsText(text);
  if (c) return { place: { name: 'Ubicación', address: `${c.lat}, ${c.lng}`, ...c, source: 'link' } };
  const ex = extractUrl(text);
  if (!ex) return { error: 'No encontré un enlace en ese texto.' };
  let r = parseUrl(ex.url);
  if (!r) return { error: 'No reconocí ese enlace. Funciona con Google Maps, Apple Maps y Waze.' };

  if (r.opaque) {
    if (!hasResolver()) return { error: NEEDS_RESOLVER, code: 'resolver' };
    try {
      const j = await viaResolver(ex.url);
      const fin = j.final ? parseUrl(j.final) || {} : {};
      r = { ...r, ...fin, name: j.name || fin.name || r.name, address: j.address || fin.address || r.address,
        lat: j.lat ?? fin.lat ?? r.lat, lng: j.lng ?? fin.lng ?? r.lng };
    } catch (e) { return { error: `No pude abrir ese enlace (${e.message}). Prueba de nuevo o busca el lugar por nombre.` }; }
  }

  let place = {
    name: r.name || ex.hint || (r.address ? r.address.split(',')[0] : '') || 'Lugar',
    address: r.address || '', lat: r.lat ?? null, lng: r.lng ?? null, source: 'link'
  };
  if (hasGoogle()) { try { const g = await googleMatch(place); if (g) place = g; } catch {} }
  if (!hasCoords(place)) {
    const hit = await geocodeLadder(place);
    if (hit) place = { ...place, lat: hit.lat, lng: hit.lng, approx: hit.approx };
  }
  if (!hasCoords(place) && !place.name) return { error: 'Ese enlace no trae un lugar que pueda leer.' };
  return { place };
}

/* ---------- Búsqueda ---------- */
async function googleSearch(q) {
  const r = await fetch(`${GP}/places:searchText`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', 'X-Goog-Api-Key': key(),
      'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location'
    },
    body: JSON.stringify({ textQuery: q, languageCode: 'es', pageSize: 6 })
  });
  if (!r.ok) throw new Error('google ' + r.status);
  const j = await r.json();
  return (j.places || []).map(p => ({
    id: p.id, name: p.displayName?.text || q, address: p.formattedAddress || '',
    lat: p.location?.latitude ?? null, lng: p.location?.longitude ?? null, source: 'google'
  }));
}

async function nominatim(q) {
  const p = new URLSearchParams({ q, format: 'jsonv2', limit: '6', 'accept-language': 'es' });
  const r = await fetch('https://nominatim.openstreetmap.org/search?' + p);
  if (!r.ok) throw new Error(r.status);
  return (await r.json()).map(x => ({
    name: x.name || x.display_name.split(',')[0], address: x.display_name, lat: +x.lat, lng: +x.lon, source: 'osm'
  }));
}
async function photon(q) {
  const r = await fetch('https://photon.komoot.io/api/?limit=6&lang=es&q=' + encodeURIComponent(q));
  if (!r.ok) throw new Error(r.status);
  return ((await r.json()).features || []).map(f => {
    const p = f.properties, [lng, lat] = f.geometry.coordinates;
    const addr = [p.street && (p.street + (p.housenumber ? ' ' + p.housenumber : '')), p.district || p.suburb, p.city || p.county, p.state, p.country].filter(Boolean).join(', ');
    return { name: p.name || p.street || addr.split(',')[0], address: addr, lat, lng, source: 'osm' };
  });
}
async function osmSearch(q) {
  const res = await Promise.allSettled([nominatim(q), photon(q)]);
  const all = res.flatMap(r => (r.status === 'fulfilled' ? r.value : []));
  if (!all.length && res.every(r => r.status === 'rejected')) throw new Error('offline');
  const seen = [];
  return all.filter(p => {
    if (seen.some(s => Math.abs(s.lat - p.lat) < 0.0007 && Math.abs(s.lng - p.lng) < 0.0007)) return false;
    seen.push(p); return true;
  }).slice(0, 8);
}

export async function searchPlaces(q) {
  lastWarn = '';
  if (hasGoogle()) {
    try { return await googleSearch(q); }
    catch (e) { lastWarn = 'Google Maps no respondió (' + e.message + '); usé la búsqueda básica.'; }
  }
  return osmSearch(q);
}

/* ---------- Fotos (Google Places) ---------- */
const PHOTO_TTL = 24 * 3600 * 1000;
const mem = new Map();
let queue = Promise.resolve();
const readCache = () => { try { return JSON.parse(localStorage.getItem('ourlist.photos') || '{}'); } catch { return {}; } };
const writeCache = c => { try { localStorage.setItem('ourlist.photos', JSON.stringify(c)); } catch {} };

export function placePhotos(placeId) {
  if (!placeId || !hasGoogle()) return Promise.resolve([]);
  if (mem.has(placeId)) return mem.get(placeId);
  const c = readCache()[placeId];
  if (c && Date.now() - c.t < PHOTO_TTL) { const p = Promise.resolve(c.photos); mem.set(placeId, p); return p; }
  const p = (queue = queue.then(async () => {
    try {
      const r = await fetch(`${GP}/places/${encodeURIComponent(placeId)}`, { headers: { 'X-Goog-Api-Key': key(), 'X-Goog-FieldMask': 'photos' } });
      if (!r.ok) throw new Error(r.status);
      const photos = ((await r.json()).photos || []).slice(0, 6).map(x => ({
        n: x.name, by: x.authorAttributions?.[0]?.displayName || '', uri: x.authorAttributions?.[0]?.uri || ''
      }));
      const cache = readCache(); cache[placeId] = { t: Date.now(), photos }; writeCache(cache);
      return photos;
    } catch { mem.delete(placeId); return []; }
  }));
  mem.set(placeId, p);
  return p;
}
export const photoUrl = (name, w = 600) => `${GP}/${name}/media?maxWidthPx=${w}&key=${encodeURIComponent(key())}`;

/* ---------- Enlaces a Google Maps ---------- */
const enc = encodeURIComponent;
export function directionsUrl(p) {
  if (p.id) return `https://www.google.com/maps/dir/?api=1&destination=${enc(p.name)}&destination_place_id=${p.id}`;
  if (hasCoords(p)) return `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${enc(textQuery(p))}`;
}
export function viewUrl(p) {
  if (p.id) return `https://www.google.com/maps/search/?api=1&query=${enc(p.name)}&query_place_id=${p.id}`;
  if (hasCoords(p)) return `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
  return `https://www.google.com/maps/search/?api=1&query=${enc(textQuery(p))}`;
}
export const searchOnMapsUrl = q => `https://www.google.com/maps/search/?api=1&query=${enc(q)}`;
