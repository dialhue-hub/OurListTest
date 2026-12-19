// Our List · servidor de sincronización (Cloudflare Worker + D1).
// Un "cuaderno" lo comparten, como máximo, DOS personas. Cada teléfono guarda una llave secreta (token);
// aquí solo se guarda su hash. Se entra con un código de invitación de un solo uso.
// El servidor hace respetar las reglas: solo dos miembros, cada quien escribe solo su perfil, su nota
// y sus propias reacciones/calificaciones.

const MAX_MEMBERS = 2;
const KINDS = new Set(['item', 'note', 'profile', 'list']);
const MAX_DOC = 60_000, MAX_BATCH = 100, PAGE = 400;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const INVITE_TTL = 7 * 24 * 3600 * 1000, TRANSFER_TTL = 15 * 60 * 1000;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const te = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', te.encode(s)));
const rand = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const newCode = () => { const s = [...crypto.getRandomValues(new Uint8Array(10))].map(x => ALPHABET[x % ALPHABET.length]).join(''); return s.slice(0, 5) + '-' + s.slice(5); };
const normCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const nowIso = () => new Date().toISOString();

class HttpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const json = (obj, status, cors) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors } });

/* ---------- límites de intentos (por IP) ---------- */
async function tooMany(env, key, max, windowMs) {
  const r = await env.DB.prepare('SELECT COUNT(*) AS c FROM attempts WHERE ip = ? AND ts > ?').bind(key, Date.now() - windowMs).first();
  return (r?.c || 0) >= max;
}
async function noteAttempt(env, key) {
  await env.DB.prepare('INSERT INTO attempts (ip, ts) VALUES (?, ?)').bind(key, Date.now()).run();
  await env.DB.prepare('DELETE FROM attempts WHERE ts < ?').bind(Date.now() - 24 * 3600 * 1000).run();
}

/* ---------- autenticación ---------- */
async function auth(req, env) {
  const nb = req.headers.get('X-Notebook') || '', member = req.headers.get('X-Member') || '';
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!ID_RE.test(nb) || !ID_RE.test(member) || token.length < 32) throw new HttpError(401, 'sin credenciales');
  const row = await env.DB.prepare('SELECT token_hash FROM members WHERE notebook_id = ? AND member_id = ?').bind(nb, member).first();
  if (!row || row.token_hash !== await sha256(token)) throw new HttpError(401, 'credenciales inválidas');
  return { nb, member };
}

/* ---------- reglas de los documentos ---------- */
function validDoc(d, me) {
  if (!d || !KINDS.has(d.kind) || !ID_RE.test(String(d.id || '')) || !d.data || typeof d.data !== 'object') return false;
  if (JSON.stringify(d.data).length > MAX_DOC) return false;
  if (typeof d.data.updated !== 'string' || isNaN(Date.parse(d.data.updated))) return false;
  if ((d.kind === 'profile' || d.kind === 'note') && d.id !== me) return false; // cada quien escribe lo suyo
  return true;
}
const okReaction = v => v === null || (typeof v === 'string' && v.length <= 8);
const okRating = v => v === null || (Number.isInteger(v) && v >= 1 && v <= 5);

function mergeDoc(kind, ex, inc, writer) {
  const maxUpd = [ex?.updated || '', inc.updated || ''].sort().pop();
  if (kind !== 'item') {
    if (!ex) return inc;
    return (inc.updated || '') >= (ex.updated || '') ? inc : ex;
  }
  const winner = ex && (ex.updated || '') > (inc.updated || '') ? ex : inc;
  const out = { ...winner, updated: maxUpd };
  out.by = ex?.by || writer; // el autor no se puede falsificar ni cambiar
  for (const [f, ok] of [['reactions', okReaction], ['ratings', okRating]]) {
    const a = ex?.[f] || {}, b = inc[f] || {}, m = { ...a };
    if (writer in b && ok(b[writer])) m[writer] = b[writer]; // solo puedes cambiar lo TUYO
    out[f] = m;
  }
  return out;
}

async function doSync(env, { nb, member }, body) {
  const cursor = Math.max(0, parseInt(body.cursor, 10) || 0);
  const now = nowIso(), future = new Date(Date.now() + 2 * 60 * 1000).toISOString();
  const incoming = (Array.isArray(body.docs) ? body.docs : []).slice(0, MAX_BATCH).filter(d => validDoc(d, member));

  if (incoming.length) {
    for (const d of incoming) if (d.data.updated > future) d.data.updated = now; // relojes adelantados
    const r = await env.DB.prepare('UPDATE notebooks SET seq = seq + ? WHERE id = ? RETURNING seq').bind(incoming.length, nb).first();
    const base = r.seq - incoming.length;
    const sel = await env.DB.batch(incoming.map(d => env.DB.prepare('SELECT json FROM docs WHERE notebook_id = ? AND kind = ? AND id = ?').bind(nb, d.kind, d.id)));
    await env.DB.batch(incoming.map((d, i) => {
      const ex = sel[i].results[0] ? JSON.parse(sel[i].results[0].json) : null;
      const merged = mergeDoc(d.kind, ex, d.data, member);
      return env.DB.prepare('INSERT INTO docs (notebook_id, kind, id, json, updated, seq) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(notebook_id, kind, id) DO UPDATE SET json = excluded.json, updated = excluded.updated, seq = excluded.seq')
        .bind(nb, d.kind, d.id, JSON.stringify(merged), merged.updated || '', base + i + 1);
    }));
  }

  const rows = (await env.DB.prepare('SELECT kind, id, json, seq FROM docs WHERE notebook_id = ? AND seq > ? ORDER BY seq LIMIT ?').bind(nb, cursor, PAGE + 1).all()).results;
  const more = rows.length > PAGE, page = rows.slice(0, PAGE);
  const members = (await env.DB.prepare('SELECT member_id, joined FROM members WHERE notebook_id = ?').bind(nb).all()).results.map(m => ({ id: m.member_id, joined: m.joined }));
  return {
    cursor: page.length ? page[page.length - 1].seq : cursor, more, members,
    docs: page.map(r => ({ kind: r.kind, id: r.id, data: JSON.parse(r.json) }))
  };
}

/* ---------- rutas ---------- */
async function route(req, env, ip) {
  const path = new URL(req.url).pathname;
  if (path === '/v1/ping') return { ok: true, time: nowIso() };
  if (req.method !== 'POST') throw new HttpError(405, 'método no permitido');
  let body; try { body = await req.json(); } catch { throw new HttpError(400, 'JSON inválido'); }

  if (path === '/v1/create') {
    if (await tooMany(env, 'c:' + ip, 6, 3600 * 1000)) throw new HttpError(429, 'demasiados cuadernos nuevos; intenta más tarde');
    const { memberId, token } = body;
    if (!ID_RE.test(String(memberId || '')) || String(token || '').length < 32) throw new HttpError(400, 'datos inválidos');
    await noteAttempt(env, 'c:' + ip);
    const nb = rand(16), t = nowIso();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO notebooks (id, created, seq) VALUES (?, ?, 0)').bind(nb, t),
      env.DB.prepare('INSERT INTO members (notebook_id, member_id, token_hash, joined) VALUES (?, ?, ?, ?)').bind(nb, memberId, await sha256(token), t)
    ]);
    return { notebookId: nb };
  }

  if (path === '/v1/redeem') {
    const { code, memberId, token } = body;
    if (await tooMany(env, 'r:' + ip, 8, 15 * 60 * 1000)) throw new HttpError(429, 'demasiados intentos; espera unos minutos');
    if (String(token || '').length < 32) throw new HttpError(400, 'datos inválidos');
    const h = await sha256(normCode(code));
    const row = await env.DB.prepare('SELECT notebook_id, kind, member_id, expires FROM codes WHERE hash = ?').bind(h).first();
    if (!row || row.expires < Date.now()) { await noteAttempt(env, 'r:' + ip); throw new HttpError(404, 'código inválido o vencido'); }
    const th = await sha256(token);
    if (row.kind === 'invite') {
      if (!ID_RE.test(String(memberId || ''))) throw new HttpError(400, 'datos inválidos');
      const n = (await env.DB.prepare('SELECT COUNT(*) AS c FROM members WHERE notebook_id = ?').bind(row.notebook_id).first()).c;
      if (n >= MAX_MEMBERS) throw new HttpError(409, 'Este cuaderno ya tiene dos personas', { full: true });
      await env.DB.batch([
        env.DB.prepare('INSERT INTO members (notebook_id, member_id, token_hash, joined) VALUES (?, ?, ?, ?)').bind(row.notebook_id, memberId, th, nowIso()),
        env.DB.prepare('DELETE FROM codes WHERE hash = ?').bind(h)
      ]);
      return { kind: 'invite', notebookId: row.notebook_id, memberId };
    }
    // transfer: restaura la identidad de un miembro existente en un teléfono nuevo (el token anterior deja de servir)
    await env.DB.batch([
      env.DB.prepare('UPDATE members SET token_hash = ? WHERE notebook_id = ? AND member_id = ?').bind(th, row.notebook_id, row.member_id),
      env.DB.prepare('DELETE FROM codes WHERE hash = ?').bind(h)
    ]);
    return { kind: 'transfer', notebookId: row.notebook_id, memberId: row.member_id };
  }

  const a = await auth(req, env);

  if (path === '/v1/invite') {
    const n = (await env.DB.prepare('SELECT COUNT(*) AS c FROM members WHERE notebook_id = ?').bind(a.nb).first()).c;
    if (n >= MAX_MEMBERS) throw new HttpError(409, 'Este cuaderno ya tiene dos personas', { full: true });
    const code = newCode(), expires = Date.now() + INVITE_TTL;
    await env.DB.batch([
      env.DB.prepare("DELETE FROM codes WHERE notebook_id = ? AND kind = 'invite'").bind(a.nb),
      env.DB.prepare("INSERT INTO codes (hash, notebook_id, kind, member_id, expires) VALUES (?, ?, 'invite', NULL, ?)").bind(await sha256(normCode(code)), a.nb, expires)
    ]);
    return { code, expires };
  }

  if (path === '/v1/transfer') {
    const forMember = String(body.forMember || a.member);
    const m = await env.DB.prepare('SELECT 1 AS x FROM members WHERE notebook_id = ? AND member_id = ?').bind(a.nb, forMember).first();
    if (!m) throw new HttpError(404, 'esa persona no está en este cuaderno');
    const code = newCode(), expires = Date.now() + TRANSFER_TTL;
    await env.DB.batch([
      env.DB.prepare("DELETE FROM codes WHERE notebook_id = ? AND kind = 'transfer' AND member_id = ?").bind(a.nb, forMember),
      env.DB.prepare("INSERT INTO codes (hash, notebook_id, kind, member_id, expires) VALUES (?, ?, 'transfer', ?, ?)").bind(await sha256(normCode(code)), a.nb, forMember, expires)
    ]);
    return { code, expires };
  }

  if (path === '/v1/sync') return doSync(env, a, body);
  throw new HttpError(404, 'no existe');
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allowed = (env.ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : (allowed[0] || ''), Vary: 'Origin',
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Notebook, X-Member', 'Access-Control-Max-Age': '86400'
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (origin && !allowed.includes(origin)) return json({ error: 'origen no permitido' }, 403, cors);
    try {
      return json(await route(req, env, req.headers.get('CF-Connecting-IP') || 'local'), 200, cors);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, ...(e.extra || {}) }, e.status, cors);
      console.error(e);
      return json({ error: 'error interno' }, 500, cors);
    }
  }
};
