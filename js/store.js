// Estado y persistencia. Hoy vive en localStorage (offline).
// La sincronización con Google Drive se enganchará a `subscribe` + `mergeRemote`.
import { DEFAULT_LISTS, COLORS } from './templates.js';

// Entorno: la versión de pruebas (ruta con "test" o localhost) usa claves propias,
// porque todas las páginas de *.github.io comparten el mismo almacenamiento del navegador.
export const IS_TEST = /test/i.test(location.pathname) || ['localhost', '127.0.0.1'].includes(location.hostname);
const KEY = IS_TEST ? 'ourlist.test.v1' : 'cuaderno.v1';
const ME_KEY = IS_TEST ? 'ourlist.test.me' : 'cuaderno.me';
const EXTRA_KEYS = ['ourlist.photos', 'ourlist.sync', 'ourlist.test.sync'];

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const now = () => new Date().toISOString();

const fresh = () => ({
  v: 1, profiles: {}, lists: structuredClone(DEFAULT_LISTS),
  items: {}, notes: {}, updated: now()
});

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.v) { s.profiles = s.profiles || {}; s.notes = s.notes || {}; s.items = s.items || {}; return s; }
  } catch {}
  return fresh();
}
export let state = load();

const subs = new Set();
export const subscribe = f => (subs.add(f), () => subs.delete(f));
const emit = () => subs.forEach(f => f());

const localSubs = new Set();
// Se avisa SOLO de cambios hechos en este teléfono (no de los que llegan de la nube), para poder enviarlos
export const onLocalChange = f => (localSubs.add(f), () => localSubs.delete(f));

function commit(local = true) {
  state.updated = now();
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('No se pudo guardar', e); }
  emit();
  if (local) localSubs.forEach(f => f());
}

/* ---------------- Identidad ----------------
   Cada persona se registra sola en su propio teléfono. Se le asigna un ID único que se
   guarda en el dispositivo y ya no cambia. Un cuaderno admite exactamente dos personas. */
export const profileIds = () =>
  Object.keys(state.profiles).sort((a, b) => (state.profiles[a].joined || '').localeCompare(state.profiles[b].joined || ''));
export const me = () => {
  const id = localStorage.getItem(ME_KEY);
  return id && state.profiles[id] ? id : null;
};
// Identidad guardada en este teléfono, aunque su perfil todavía no haya llegado de la nube (recuperación de cuenta)
export const myId = () => localStorage.getItem(ME_KEY);
export const other = () => profileIds().find(id => id !== me()) || null;
export const isFull = () => profileIds().length >= 2;
// Un teléfono sin identidad en un cuaderno que ya tiene dos personas NO puede entrar.
export const blocked = () => !me() && isFull();
export const takenColors = () => Object.entries(state.profiles).filter(([id]) => id !== me()).map(([, p]) => p.color);

export function register({ name, color }, forcedId) {
  if (me()) return me();
  if (isFull()) throw new Error('full');
  const id = forcedId || localStorage.getItem(ME_KEY) || uid();
  state.profiles[id] = { name, color, joined: now(), updated: now() };
  localStorage.setItem(ME_KEY, id);
  commit();
  return id;
}
// Teléfono nuevo: recupera la identidad de alguien que ya estaba en el cuaderno (su perfil llega con la sincronización)
export function adoptIdentity(id) { localStorage.setItem(ME_KEY, id); emit(); }
export function updateMe({ name, color }) {
  const p = state.profiles[me()];
  if (!p) return;
  Object.assign(p, { name, color, updated: now() });
  commit();
}

/* ---------------- Elementos ---------------- */
export function saveItem(fields) {
  const prev = state.items[fields.id];
  const it = { ...prev, ...fields, updated: now() };
  if (!prev) { it.created = it.updated; it.by = it.by || me(); it.reactions = it.reactions || {}; }
  state.items[it.id] = it;
  commit();
  return it;
}
export const newItem = (list, fields) => saveItem({ id: uid(), list, ...fields });
export function removeItem(id) {
  const it = state.items[id];
  if (it) { it.deleted = true; it.updated = now(); commit(); }
}
export const itemsOf = list => Object.values(state.items).filter(i => i.list === list && !i.deleted);

export function react(id, emoji) {
  const it = state.items[id];
  if (!it || !me()) return;
  const cur = it.reactions?.[me()];
  it.reactions = { ...it.reactions, [me()]: cur === emoji ? null : emoji };
  it.updated = now();
  commit();
}

// Calificación privada de 1 a 5 ("qué tantas ganas"); volver a tocar el mismo número la quita.
export function rate(id, n) {
  const it = state.items[id];
  if (!it || !me()) return;
  const cur = it.ratings?.[me()];
  it.ratings = { ...it.ratings, [me()]: cur === n ? null : n };
  it.updated = now();
  commit();
}

/* ---------------- Post-it: cada persona escribe el suyo; solo se ve el de la otra ---------------- */
export function setNote(text, color) { state.notes[me()] = { text, color, updated: now() }; commit(); }

/* ---------------- Listas ---------------- */
export function addList(l) { const list = { id: uid(), updated: now(), ...l }; state.lists.push(list); commit(); return list; }

/* ---------------- Sincronización con la nube ---------------- */
// Documentos propios cambiados desde `iso` (lo que hay que enviar). El servidor solo admite lo tuyo en perfil/nota.
export function docsSince(iso) {
  const docs = [], mine = me();
  for (const it of Object.values(state.items)) if ((it.updated || '') > iso) docs.push({ kind: 'item', id: it.id, data: it });
  if (mine && state.notes[mine] && (state.notes[mine].updated || '') > iso) docs.push({ kind: 'note', id: mine, data: state.notes[mine] });
  if (mine && state.profiles[mine] && (state.profiles[mine].updated || '') > iso) docs.push({ kind: 'profile', id: mine, data: state.profiles[mine] });
  for (const l of state.lists) if ((l.updated || '') > iso) docs.push({ kind: 'list', id: l.id, data: l });
  return docs;
}

// Gana lo más reciente; las reacciones y calificaciones se combinan por persona
// (lo tuyo manda desde este teléfono, lo de la otra persona manda lo que viene de la nube).
function mergeItem(local, remote) {
  if (!local) return remote;
  const rNewer = (remote.updated || '') > (local.updated || '');
  const out = { ...(rNewer ? remote : local) };
  const mine = me();
  for (const f of ['reactions', 'ratings']) {
    const L = local[f] || {}, R = remote[f] || {}, m = {};
    for (const k of new Set([...Object.keys(L), ...Object.keys(R)])) m[k] = k === mine ? (k in L ? L[k] : R[k]) : (k in R ? R[k] : L[k]);
    out[f] = m;
  }
  return out;
}

export function applyDocs(docs) {
  let changed = false;
  for (const { kind, id, data } of docs || []) {
    if (kind === 'item') {
      const m = mergeItem(state.items[id], data);
      if (JSON.stringify(m) !== JSON.stringify(state.items[id])) { state.items[id] = m; changed = true; }
    } else if (kind === 'note') {
      const cur = state.notes[id];
      if (!cur || (data.updated || '') > (cur.updated || '')) { state.notes[id] = data; changed = true; }
    } else if (kind === 'profile') {
      const cur = state.profiles[id];
      if (!cur || (data.updated || '') > (cur.updated || '')) { state.profiles[id] = data; changed = true; }
    } else if (kind === 'list') {
      const i = state.lists.findIndex(l => l.id === id);
      if (i < 0) { state.lists.push(data); changed = true; }
      else if ((data.updated || '') > (state.lists[i].updated || '')) { state.lists[i] = data; changed = true; }
    }
  }
  if (changed) { fixColors(); commit(false); }
  return changed;
}

/* ---------------- Fusión (importar un respaldo): gana lo más reciente ---------------- */
function fixColors() {
  const ids = profileIds();
  if (ids.length < 2) return;
  const [a, b] = ids.map(i => state.profiles[i]);
  if (a.color === b.color) b.color = COLORS.find(c => c !== a.color) || b.color;
}

export function mergeRemote(remote) {
  if (!remote || !remote.v) return;
  for (const [id, p] of Object.entries(remote.profiles || {})) {
    const mine = state.profiles[id];
    if (!mine) { if (profileIds().length < 2) state.profiles[id] = p; }
    else if ((p.updated || '') > (mine.updated || '')) state.profiles[id] = p;
  }
  fixColors();
  for (const [id, it] of Object.entries(remote.items || {})) {
    const mine = state.items[id];
    if (!mine || (it.updated || '') > (mine.updated || '')) state.items[id] = it;
  }
  for (const [id, n] of Object.entries(remote.notes || {})) {
    const m = state.notes[id];
    if (!m || (n.updated || '') > (m.updated || '')) state.notes[id] = n;
  }
  for (const l of remote.lists || []) if (!state.lists.some(x => x.id === l.id)) state.lists.push(l);
  commit();
}

// Borra todo lo de este teléfono (para empezar de cero)
export function resetDevice() {
  [KEY, ME_KEY, ...EXTRA_KEYS].forEach(k => localStorage.removeItem(k));
  location.reload();
}

/* ---------------- Exportar ---------------- */
export function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const exportJSON = () => JSON.stringify(state, null, 2);

function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj || {})) {
    const key = prefix ? `${prefix}_${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
    else out[key] = Array.isArray(v) ? v.join('; ') : v ?? '';
  }
  return out;
}

export function exportCSV(listId) {
  const list = state.lists.find(l => l.id === listId);
  const rows = itemsOf(listId).map(i => {
    const reactions = Object.fromEntries(Object.entries(i.reactions || {}).map(([id, e]) => [state.profiles[id]?.name || id, e]));
    const f = flatten({ ...i, by: state.profiles?.[i.by]?.name || i.by, reactions });
    delete f.id; delete f.list; delete f.deleted;
    return f;
  });
  const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.map(q).join(','), ...rows.map(r => cols.map(c => q(r[c])).join(','))].join('\r\n');
  return { name: `${list?.name || 'lista'}.csv`, csv: '﻿' + csv };
}
