// Estado y persistencia. Hoy vive en localStorage (offline).
// La sincronización con Google Drive se enganchará a `subscribe` + `mergeRemote`.
import { DEFAULT_LISTS, COLORS } from './templates.js';

// Entorno: la versión de pruebas (ruta con "test" o localhost) usa claves propias,
// porque todas las páginas de *.github.io comparten el mismo almacenamiento del navegador.
export const IS_TEST = /test/i.test(location.pathname) || ['localhost', '127.0.0.1'].includes(location.hostname);
const KEY = IS_TEST ? 'ourlist.test.v1' : 'cuaderno.v1';
const ME_KEY = IS_TEST ? 'ourlist.test.me' : 'cuaderno.me';
const EXTRA_KEYS = ['ourlist.photos'];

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

function commit() {
  state.updated = now();
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('No se pudo guardar', e); }
  emit();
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
export const other = () => profileIds().find(id => id !== me()) || null;
export const isFull = () => profileIds().length >= 2;
// Un teléfono sin identidad en un cuaderno que ya tiene dos personas NO puede entrar.
export const blocked = () => !me() && isFull();
export const takenColors = () => Object.entries(state.profiles).filter(([id]) => id !== me()).map(([, p]) => p.color);

export function register({ name, color }) {
  if (me()) return me();
  if (isFull()) throw new Error('full');
  const id = localStorage.getItem(ME_KEY) || uid();
  state.profiles[id] = { name, color, joined: now(), updated: now() };
  localStorage.setItem(ME_KEY, id);
  commit();
  return id;
}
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
export function addList(l) { const list = { id: uid(), ...l }; state.lists.push(list); commit(); return list; }

/* ---------------- Fusión (importar / Drive): gana lo más reciente ---------------- */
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
