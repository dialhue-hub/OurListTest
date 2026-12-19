// Sincronización con el servidor propio (Cloudflare). Primero sin conexión: todo se guarda en el teléfono y se
// envía/recibe cuando hay internet. Cada teléfono tiene una llave secreta (token) que nunca sale de él.
import * as S from './store.js';
import { SYNC_URLS } from './config.js';

const BASE = S.IS_TEST ? SYNC_URLS.test : SYNC_URLS.prod;
const KEY = S.IS_TEST ? 'ourlist.test.sync' : 'ourlist.sync';

const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
let meta = load(); // { nb, token, member, cursor, pushedAt, lastOk }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(meta)); } catch {} };

export const connected = () => !!(meta && meta.nb && meta.token && meta.member && meta.member === S.myId());
export const hasLink = () => !!(meta && meta.nb);

/* ---------- estado visible ---------- */
let st = { state: connected() ? 'idle' : 'off', lastOk: meta?.lastOk || 0, error: '' };
const listeners = new Set();
export const status = () => st;
export const onStatus = f => (listeners.add(f), () => listeners.delete(f));
const setStatus = (state, error = '') => { st = { state, lastOk: meta?.lastOk || st.lastOk, error }; listeners.forEach(f => f(st)); };

/* ---------- llamadas al servidor ---------- */
async function api(path, body, auth = true) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) Object.assign(headers, { 'X-Notebook': meta.nb, 'X-Member': meta.member, Authorization: 'Bearer ' + meta.token });
  let r;
  try { r = await fetch(BASE + path, { method: 'POST', headers, body: JSON.stringify(body || {}) }); }
  catch { throw Object.assign(new Error('Sin conexión'), { offline: true }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Error ' + r.status), { status: r.status, data: j });
  return j;
}

/* ---------- vincular ---------- */
/** Crea un cuaderno nuevo con esta identidad (memberId). Devuelve el código para invitar a la otra persona. */
export async function create(memberId) {
  const token = hex(32);
  const { notebookId } = await api('/v1/create', { memberId, token }, false);
  meta = { nb: notebookId, token, member: memberId, cursor: 0, pushedAt: '', lastOk: 0 };
  save();
  return meta;
}

/** Usa un código de invitación (entrar como `memberId`) o de recuperación (recuperar la identidad de otra persona). */
export async function redeem(code, memberId) {
  const token = hex(32);
  const res = await api('/v1/redeem', { code, memberId, token }, false);
  meta = { nb: res.notebookId, token, member: res.memberId, cursor: 0, pushedAt: '', lastOk: 0 };
  save();
  return res; // { kind: 'invite' | 'transfer', notebookId, memberId }
}

export const invite = () => api('/v1/invite', {});
export const transfer = forMember => api('/v1/transfer', { forMember });

export function disconnect() { meta = null; try { localStorage.removeItem(KEY); } catch {} setStatus('off'); }

/* ---------- sincronizar ---------- */
let running = false, queued = false, timer = null;

export async function syncNow() {
  if (!connected()) { setStatus('off'); return false; }
  if (running) { queued = true; return false; }
  running = true; setStatus('syncing');
  let ok = false;
  try {
    const started = new Date(Date.now() - 1).toISOString();
    const docs = S.docsSince(meta.pushedAt || '');
    let more = true, guard = 0;
    while ((more || docs.length) && guard++ < 60) {
      const res = await api('/v1/sync', { cursor: meta.cursor || 0, docs: docs.splice(0, 100) });
      S.applyDocs(res.docs);
      meta.cursor = res.cursor; more = res.more;
    }
    meta.pushedAt = started; meta.lastOk = Date.now(); save();
    setStatus('ok'); ok = true;
  } catch (e) {
    if (e.status === 401) setStatus('revoked', e.message);
    else if (e.offline) setStatus('offline');
    else setStatus('error', e.message);
  } finally {
    running = false;
    if (queued) { queued = false; schedule(300); }
  }
  return ok;
}

export function schedule(ms = 1200) {
  if (!connected()) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, ms);
}

/** Arranca la sincronización automática: al cambiar algo, al volver a la app, al recuperar internet y cada 15 s */
export function start() {
  S.onLocalChange(() => schedule(1200));
  window.addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  setInterval(() => { if (!document.hidden) syncNow(); }, 15000);
  if (connected()) syncNow();
}
