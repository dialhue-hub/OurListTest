import * as S from './store.js';
import { TEMPLATES, COLORS, NOTE_COLORS, LIST_ICONS } from './templates.js';
import * as Music from './music.js';
import * as Geo from './places.js';
import { APP_VERSION } from './config.js';
import * as Rank from './rank.js';
import * as Sync from './sync.js';

/* ============ utilidades ============ */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => (/^https?:\/\//i.test(u || '') ? esc(u) : '#');
const listById = id => S.state.lists.find(l => l.id === id);
const T = l => TEMPLATES[l?.template] || TEMPLATES.generic;
const prof = id => S.state.profiles?.[id] || { name: '?', color: '#999' };
const parseTags = s => [...new Set(String(s || '').split(',').map(x => x.trim()).filter(Boolean))];
const av = id => `<span class="av" style="--c:${prof(id).color}" title="${esc(prof(id).name)}">${esc([...prof(id).name][0] || '?')}</span>`;
const rankIds = () => [S.me(), S.other()].filter(Boolean);
const otherName = () => (S.other() ? prof(S.other()).name : 'la otra persona');

function fmtDate(d) {
  if (!d) return '';
  return new Date(d + 'T12:00').toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' });
}
function ago(iso) {
  const m = (Date.now() - new Date(iso)) / 60000;
  if (m < 1) return 'ahora';
  if (m < 60) return `hace ${Math.floor(m)} min`;
  if (m < 1440) return `hace ${Math.floor(m / 60)} h`;
  if (m < 43200) return `hace ${Math.floor(m / 1440)} d`;
  return new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short' });
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600);
}
const swatches = (name, sel, taken = []) => `<div class="swatches">${COLORS.map(c => {
  const off = taken.includes(c);
  return `<label class="${off ? 'off' : ''}" title="${off ? 'Ya la usa la otra persona' : ''}"><input type="radio" name="${name}" value="${c}" ${c === sel ? 'checked' : ''} ${off ? 'disabled' : ''}><span style="--c:${c}"></span></label>`;
}).join('')}</div>`;

const ICON = {
  home: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/></svg>',
  gear: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>'
};

/* ============ estado de interfaz ============ */
const ui = { wiz: 'welcome', busy: false, codeInfo: null, tab: 'home', mode: {}, status: {}, tag: {}, sTag: '', pick: null, sList: null };
let map = null, after = null, sheet = null, draft = {};
const root = $('#app');

/* ============ render principal ============ */
function render() {
  if (map) { map.remove(); map = null; }
  after = null;
  if (!S.me()) { root.innerHTML = S.blocked() ? blockedView() : wizardView(); return; }

  const lists = S.state.lists;
  if (ui.tab !== 'home' && ui.tab !== 'settings' && !listById(ui.tab)) ui.tab = 'home';
  let body = '', fab = '';
  if (ui.tab === 'home') body = homeView();
  else if (ui.tab === 'settings') body = settingsView();
  else { const l = listById(ui.tab); body = listView(l); fab = `<button class="fab" data-act="add" data-list="${l.id}" aria-label="${esc(T(l).addLabel)}">+</button>`; }

  const tabs = [
    { id: 'home', ico: ICON.home, lbl: 'Inicio', raw: true },
    ...lists.map(l => ({ id: l.id, ico: l.icon, lbl: l.name })),
    { id: 'settings', ico: ICON.gear, lbl: 'Ajustes', raw: true }
  ];
  root.innerHTML = body + fab + `<nav class="tabs">${tabs.map(t =>
    `<button data-act="tab" data-tab="${t.id}" aria-current="${t.id === ui.tab}"><span class="ico" ${t.raw ? 'style="filter:none"' : ''}>${t.ico}</span><span class="lbl">${esc(t.lbl)}</span></button>`).join('')}</nav>`;
  if (after) after();
  hydrate();
  paintSync();
}

/* ============ asistente de inicio ============ */
const colorField = (sel) => { const taken = S.takenColors(); return `<div class="field"><label>Tu color</label>${swatches('color', sel && !taken.includes(sel) ? sel : COLORS.find(c => !taken.includes(c)), taken)}</div>`; };
const errMsg = e => e.offline ? 'Necesitas internet para conectar.'
  : e.data?.full ? 'Este cuaderno ya tiene dos personas.'
  : e.status === 404 ? 'Ese código no existe, ya se usó o venció.'
  : e.status === 429 ? 'Demasiados intentos. Espera unos minutos.'
  : (e.message || 'No pude conectar.');

function wizardView() {
  const w = ui.wiz || 'welcome', D = ui.draft || {};
  const back = `<button type="button" class="linkbtn" data-act="wiz" data-to="welcome">← Volver</button>`;
  const err = `<div class="formerr" id="wizerr" role="alert"></div>`;
  if (ui.busy) return `<div class="welcome"><div><div class="logo">Our List</div><h1>Conectando…</h1><p>Un momento.</p></div></div>`;
  if (w === 'welcome') return `<div class="welcome"><div><div class="logo">Our List</div><h1>Un cuaderno<br>para dos.</h1>
      <p>Planes, lugares y música para compartir de a dos.</p></div>
    <div class="stack">
      <button class="bigpick" data-act="wiz" data-to="create"><span>✨</span> Crear nuestro cuaderno</button>
      <button class="bigpick" data-act="wiz" data-to="join"><span>🔑</span> Me invitaron (tengo un código)</button>
      <button class="bigpick" data-act="wiz" data-to="recover"><span>📱</span> Recuperar mi cuenta en este teléfono</button>
    </div>
    <p class="hint center"><button class="linkbtn" data-act="wiz" data-to="local">Usar solo en este teléfono, sin conectar</button></p></div>`;
  if (w === 'recover') return `<form class="welcome" data-form="wiz-recover"><div>${back}<div class="logo" style="margin-top:14px">Our List</div><h1>Recuperar mi cuenta</h1>
      <p>Pídele a tu persona que abra <b>Ajustes → Sincronización → Recuperar o vincular otro teléfono</b> y te genere un código. Vale 15 minutos.</p></div>
    <div class="card stack"><div class="field"><label>Código de recuperación</label><input name="code" class="codein" required autocomplete="off" autocapitalize="characters" placeholder="XXXXX-XXXXX" value="${esc(D.code)}"></div></div>
    ${err}<button class="btn primary block">Recuperar</button></form>`;
  const titles = { create: ['Crear nuestro cuaderno', 'Tú empiezas y luego invitas a tu persona con un código.'], join: ['Me invitaron', 'Escribe el código que te dieron y cómo quieres que te vean.'], local: ['Solo en este teléfono', 'No se comparte con nadie. Podrás conectarlo después desde Inicio.'] };
  return `<form class="welcome" data-form="wiz-${w}"><div>${back}<div class="logo" style="margin-top:14px">Our List</div><h1>${titles[w][0]}</h1><p>${titles[w][1]}</p></div>
    <div class="card stack">
      ${w === 'join' ? `<div class="field"><label>Código de invitación</label><input name="code" class="codein" required autocomplete="off" autocapitalize="characters" placeholder="XXXXX-XXXXX" value="${esc(D.code)}"></div>` : ''}
      <div class="field"><label>Tu nombre</label><input name="name" required maxlength="24" autocomplete="given-name" value="${esc(D.name)}"></div>
      ${colorField(D.color)}
    </div>
    ${err}<button class="btn primary block">${w === 'create' ? 'Crear cuaderno' : w === 'join' ? 'Entrar' : 'Empezar'}</button>
    ${w !== 'local' ? '<p class="hint center">Se crea una llave secreta que se queda en este teléfono. No hay contraseñas ni cuentas.</p>' : ''}</form>`;
}

function blockedView() {
  return `<div class="welcome"><div><div class="logo">Our List</div><div class="lock">🔒</div><h1>Este cuaderno ya está completo</h1>
    <p>Our List es de dos personas y ya están registradas, así que no se puede entrar desde este teléfono.</p>
    <p>Si eres una de ellas y cambiaste de teléfono, podrás volver a entrar iniciando sesión con tu cuenta de Google cuando esté activa la sincronización.</p></div></div>`;
}

/* ============ inicio ============ */
function homeView() {
  const me = S.me(), ot = S.other();
  const h = new Date().getHours();
  const hello = h < 12 ? 'Buenos días' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
  const recent = Object.values(S.state.items).filter(i => !i.deleted)
    .sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 6);
  const canSurprise = S.state.lists.some(l => T(l).surprise);
  const mine = S.state.notes[me];

  let postit;
  if (!ot) {
    postit = Sync.connected()
      ? `<div class="card invite"><div class="big">💌</div><h3>Aún estás tú solo/a por aquí</h3>
        <p>Genera un código y compártelo con tu persona: con él entra desde su teléfono. Sus notas aparecerán aquí.</p>
        <button class="btn dark sm" data-act="sync-invite">Generar código de invitación</button></div>`
      : `<div class="card invite"><div class="big">☁️</div><h3>Conecta tu cuaderno</h3>
        <p>Para compartirlo con tu persona y no perder nada si cambias de teléfono.</p>
        <div class="row" style="justify-content:center"><button class="btn dark sm" data-act="sync-create">Crear cuaderno compartido</button><button class="btn sm" data-act="sync-join">Tengo un código</button></div></div>`;
  } else {
    const n = S.state.notes[ot];
    postit = `<div class="postit solo ${n?.text ? '' : 'empty'}" style="--pc:${n?.color || NOTE_COLORS[0]}">
      <span class="from">${av(ot)} De ${esc(prof(ot).name)}</span>
      <span class="txt">${n?.text ? esc(n.text) : 'Aún no hay nada por aquí.'}</span>
      ${n?.text ? `<span class="when">${ago(n.updated)}</span>` : ''}</div>`;
  }

  return `<div class="head"><div><h1>${hello}, ${esc(prof(me).name)}</h1>
      <div class="sub">${new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })} <span class="syncpill" data-syncstat="short"></span></div></div></div>
    ${postit}
    ${!Sync.connected() && ot ? `<div class="card invite" style="padding:16px"><p style="margin:0 0 10px">☁️ Este teléfono aún no está conectado a la nube.</p>
      <div class="row" style="justify-content:center"><button class="btn dark sm" data-act="sync-create">Crear cuaderno compartido</button><button class="btn sm" data-act="sync-join">Tengo un código</button></div></div>` : ''}
    <button class="notebtn" data-act="note-edit">✏️ <span>${mine?.text ? 'Cambiar mi nota para ' : 'Dejarle una nota a '}${esc(otherName())}</span>${mine?.text ? '<small>pegada ✓</small>' : ''}</button>
    ${canSurprise ? `<button class="bigpick surprise" data-act="surprise" data-list=""><span style="font-size:30px">🎲</span> Sorpréndeme</button>` : ''}
    <div class="section-title">Lo último</div>
    ${recent.length ? `<div class="list">${recent.map((i, n) => itemCard(i, n, true)).join('')}</div>`
      : `<div class="empty"><div class="big">🌱</div>Todo empieza con una primera idea.<br>Agrégala en una de tus listas.</div>`}`;
}

/* ============ tarjetas ============ */
const rxPills = it => {
  const r = Object.entries(it.reactions || {}).filter(([, e]) => e);
  return r.length ? `<span class="rx">${r.map(([id, e]) => `<span title="${esc(prof(id).name)}">${e}</span>`).join('')}</span>` : '';
};

function itemCard(it, n = 0, showList = false) {
  const list = listById(it.list), t = T(list), i = Math.min(n, 8);
  const heard = t.song && it.status === t.statuses[1];
  const foot = `<div class="foot">${av(it.by)}<span>${esc(prof(it.by).name)}${showList ? ' · ' + esc(list.icon + ' ' + list.name) : ''}</span>${heard ? '<span class="hd">✓ Escuchada</span>' : ''}${rxPills(it)}</div>`;
  if (t.song) {
    return `<button class="card c-song" data-act="open" data-id="${it.id}" style="--i:${i}">
      ${it.cover ? `<img class="cv" src="${esc(it.cover)}" alt="">` : `<div class="cv ph">🎵</div>`}
      <div class="body"><div class="t">${esc(it.title)}</div><div class="s">${esc(it.artist)}</div>
        ${it.notes ? `<div class="q">“${esc(it.notes)}”</div>` : ''}
        ${foot}</div></button>`;
  }
  const si = Math.max(0, t.statuses.indexOf(it.status));
  const aff = t.rank ? Rank.affinity(it, rankIds()) : null;
  const pid = it.place?.id ? `data-thumb="${esc(it.place.id)}"` : '';
  return `<button class="card c-place" data-act="open" data-id="${it.id}" style="--i:${i}">
    <div class="thumb" ${pid}><span>${t.place ? '📍' : esc(list.icon)}</span></div>
    <div class="body">
      <div class="line1"><span class="st s${si}">${esc(it.status)}</span>${aff?.complete ? `<span class="aff" title="Afinidad de los dos">★ ${aff.pct}%</span>` : ''}${it.date ? `<span class="dt">📅 ${fmtDate(it.date)}</span>` : ''}</div>
      <div class="t">${esc(it.title)}</div>
      ${it.place ? `<div class="s">${esc(it.place.name)}${it.place.address ? ' · ' + esc(it.place.address.split(',').slice(1, 3).join(',').trim()) : ''}</div>` : it.notes ? `<div class="s">${esc(it.notes)}</div>` : ''}
      ${(it.tags || []).length ? `<div class="tg">${it.tags.map(x => `<span>#${esc(x)}</span>`).join('')}</div>` : ''}
      ${foot}</div></button>`;
}

function listView(list) {
  const t = T(list), all = S.itemsOf(list.id);
  const st = ui.status[list.id] || '', tg = ui.tag[list.id] || '';
  let mode = ui.mode[list.id] || 'list';
  if ((mode === 'map' && !t.map) || (mode === 'rank' && !t.rank)) mode = 'list';
  const items = all.filter(i => (!st || i.status === st) && (!tg || (i.tags || []).includes(tg)))
    .sort((a, b) => b.created.localeCompare(a.created));
  const tags = [...new Set(all.flatMap(i => i.tags || []))].sort();
  const yt = t.song ? Music.youtubePlaylistUrl(items.filter(i => i.status !== t.statuses[1])) : null;

  let content;
  if (mode === 'map') {
    const pinned = items.filter(i => Geo.hasCoords(i.place));
    const missing = items.filter(i => i.place && !Geo.hasCoords(i.place));
    const noPlace = items.filter(i => !i.place).length;
    content = `<div id="map"></div>
      <p class="hint center" style="margin:10px 0 0">${pinned.length} ${pinned.length === 1 ? 'pin' : 'pines'} en el mapa${missing.length ? ` · ${missing.length} sin pin` : ''}</p>
      <div class="legend">${t.statuses.slice(0, 3).map((s, k) => `<span>${pinSvg(k, false, 17)} ${esc(s)}</span>`).join('')}<span>${pinSvg(1, true, 17)} aproximado</span></div>
      ${missing.length ? `<div class="card unpinned"><b>${missing.length === 1 ? '1 lugar sin pin' : missing.length + ' lugares sin pin'}</b>
        <div class="hint">Busco su ubicación automáticamente. Si no la encuentro, colócalo tú en el mapa.</div>
        ${missing.map(i => `<div class="row"><span class="grow">${esc(i.title)}</span><button class="btn sm" data-act="edit-pin" data-id="${i.id}">📍 Colocar pin</button></div>`).join('')}</div>` : ''}
      ${noPlace ? `<p class="hint center">${noPlace} sin lugar asignado (no aparecen en el mapa)</p>` : ''}`;
    after = () => { initMap(items); autoPin(items); };
  } else if (mode === 'rank') {
    content = rankView(list, t, all.filter(i => !tg || (i.tags || []).includes(tg)));
  } else if (items.length) {
    let n = 0;
    content = t.statuses.map(s => {
      const g = items.filter(i => i.status === s);
      if (!g.length) return '';
      return `<div class="group"><div class="group-title">${esc(s)} <span>${g.length}</span></div>
        <div class="list">${g.map(i => itemCard(i, n++)).join('')}</div></div>`;
    }).join('');
  } else {
    content = `<div class="empty"><div class="big">${esc(list.icon)}</div>${all.length ? 'Nada con estos filtros.' : 'Esta lista está vacía.<br>Toca + para agregar la primera.'}</div>`;
  }

  return `<div class="head"><div><h1>${esc(list.name)}</h1><div class="sub">${all.length} ${all.length === 1 ? 'elemento' : 'elementos'}</div></div>
      ${t.surprise ? `<button class="icon-btn" data-act="surprise" data-list="${list.id}" aria-label="Sorpréndeme">🎲</button>` : ''}</div>
    ${(t.map || t.rank) ? `<div class="toolbar"><div class="seg" role="group">
      <button data-act="mode" data-list="${list.id}" data-m="list" aria-pressed="${mode === 'list'}">Lista</button>
      ${t.map ? `<button data-act="mode" data-list="${list.id}" data-m="map" aria-pressed="${mode === 'map'}">Mapa</button>` : ''}
      ${t.rank ? `<button data-act="mode" data-list="${list.id}" data-m="rank" aria-pressed="${mode === 'rank'}">Ranking</button>` : ''}</div></div>` : ''}
    ${mode === 'rank' ? '' : `<div class="chips">
      <button class="chip" data-act="fstatus" data-list="${list.id}" data-v="" aria-pressed="${!st}">Todo</button>
      ${t.statuses.map(s => `<button class="chip" data-act="fstatus" data-list="${list.id}" data-v="${esc(s)}" aria-pressed="${st === s}">${esc(s)}</button>`).join('')}
    </div>`}
    ${tags.length ? `<div class="chips">${tags.map(x => `<button class="chip" data-act="ftag" data-list="${list.id}" data-v="${esc(x)}" aria-pressed="${tg === x}">#${esc(x)}</button>`).join('')}</div>` : ''}
    ${yt ? `<a class="btn dark sm" style="margin-bottom:14px;text-decoration:none" href="${esc(yt)}" target="_blank" rel="noopener">▶ Reproducir pendientes en YouTube</a>` : ''}
    ${content}`;
}

/* ---- Ranking en pareja ---- */
const rateRow = (it, mine, t) => `<div class="rate" role="group" aria-label="${esc(t.rankQ)}" style="--pc:${prof(S.me()).color}">${Rank.SCALE.map(x =>
  `<button data-act="rate" data-id="${it.id}" data-n="${x.n}" aria-pressed="${mine === x.n}" title="${esc(x.label)}">${x.n}</button>`).join('')}</div>`;
const ratingsLine = (it, a) => a.votes === 2 ? rankIds().map(id => `<span class="rv">${av(id)} ${it.ratings[id]}</span>`).join('') : '';

function rankView(list, t, pool) {
  const done = t.statuses[t.statuses.length - 1], ids = rankIds(), me = S.me(), ot = S.other();
  const live = pool.filter(i => i.status !== done);
  const intro = `<p class="hint rk-intro">${ot ? `Cada quien califica en privado de 1 a 5. La calificación de ${esc(prof(ot).name)} se revela cuando tú votas, y el ranking premia que <b>los dos</b> tengan ganas.` : 'Califica de 1 a 5. Cuando la otra persona se una, el ranking tomará en cuenta a los dos.'}</p>`;
  if (!live.length) return intro + `<div class="empty"><div class="big">🏆</div>No hay nada pendiente por rankear.<br>Agrega ideas con +.</div>`;
  const { ranked, pending } = Rank.split(live, ids);
  let k = 0;
  const top = ranked[0];
  const topHtml = top ? `<div class="card rk-top">
      <div class="rk-tag">Siguiente plan sugerido</div>
      <h2>${esc(top.it.title)}</h2>
      ${top.it.place ? `<div class="s">📍 ${esc(top.it.place.name)}</div>` : ''}
      <div class="rk-bar"><i style="width:${Math.max(4, top.a.pct)}%"></i></div>
      <div class="rk-meta"><b>${top.a.pct}%</b> de afinidad · ${esc(Rank.agreementLabel(top.a) || (ids.length === 1 ? 'Tu favorito' : ''))} ${ratingsLine(top.it, top.a)}</div>
      <div class="row"><button class="btn primary grow" data-act="rank-go" data-id="${top.it.id}">¡Vamos!</button><button class="btn grow" data-act="open" data-id="${top.it.id}">Ver</button></div></div>` : '';
  const rest = ranked.slice(1).map((x, i) => `<button class="card rk-row" data-act="open" data-id="${x.it.id}" style="--i:${Math.min(i, 8)}">
      <span class="rk-pos">${i + 2}</span>
      <span class="rk-main"><span class="t">${esc(x.it.title)}</span>
        <span class="rk-bar sm"><i style="width:${Math.max(4, x.a.pct)}%"></i></span>
        <span class="rk-meta"><b>${x.a.pct}%</b> ${esc(Rank.agreementLabel(x.a))} ${ratingsLine(x.it, x.a)}</span></span></button>`).join('');
  const pend = pending.map(x => {
    const mine = x.it.ratings?.[me], theirs = ot ? x.it.ratings?.[ot] : null;
    return `<div class="card rk-pend"><button class="rk-title" data-act="open" data-id="${x.it.id}"><span class="t">${esc(x.it.title)}</span>
        ${x.it.place ? `<span class="s">${esc(x.it.place.name)}</span>` : ''}</button>
      ${mine == null ? `<div class="hint">${ot && theirs != null ? `${esc(prof(ot).name)} ya votó 👀 · ` : ''}${esc(t.rankQ)}</div>${rateRow(x.it, mine, t)}`
        : `<div class="hint">Tu voto: <b>${mine}</b> · esperando a ${esc(otherName())}</div>${rateRow(x.it, mine, t)}`}</div>`;
  }).join('');
  return `${intro}${topHtml}${rest ? `<div class="group"><div class="group-title">Ranking <span>${ranked.length}</span></div><div class="list">${rest}</div></div>` : ''}
    ${pend ? `<div class="group"><div class="group-title">Faltan votos <span>${pending.length}</span></div><div class="list">${pend}</div></div>` : ''}`;
}

/* ---- Pines: uno distinto por estado (Propuesto ? · Vamos → · Hecho ✓); punteado = ubicación aproximada ---- */
const PIN_C = ['#D4A03C', '#4F7CAC', '#5E9C76'], PIN_G = ['?', '→', '✓'];
function pinSvg(si, approx = false, w = 34) {
  const c = PIN_C[si] || PIN_C[0], g = PIN_G[si] || '•';
  return `<svg class="pinsvg${approx ? ' approx' : ''}" width="${w}" height="${Math.round(w * 44 / 34)}" viewBox="0 0 34 44" aria-hidden="true"><path d="M17 42C17 42 3 27 3 16a14 14 0 0 1 28 0c0 11-14 26-14 26z" fill="${c}" stroke="#fff" stroke-width="2.5"${approx ? ' stroke-dasharray="3 2.5"' : ''}/><circle cx="17" cy="16" r="8.6" fill="#fff"/><text x="17" y="21.2" text-anchor="middle" font-size="13" font-weight="800" font-family="system-ui,sans-serif" fill="${c}">${g}</text></svg>`;
}
const pinIcon = (si, approx) => L.divIcon({ className: 'pinwrap', html: pinSvg(si, approx), iconSize: [34, 44], iconAnchor: [17, 42], popupAnchor: [0, -38] });
const statusIdx = it => { const t = T(listById(it.list)); return Math.min(2, Math.max(0, t.statuses.indexOf(it.status))); };

function initMap(items) {
  const el = $('#map'); if (!el) return;
  if (typeof L === 'undefined') { el.innerHTML = '<div class="empty">No se pudo cargar el mapa. Revisa tu conexión y vuelve a abrir la app.</div>'; return; }
  map = L.map(el, { zoomControl: false }).setView([19.43, -99.13], 5);
  L.control.zoom({ position: 'topright' }).addTo(map);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
  const pts = [];
  for (const i of items.filter(x => Geo.hasCoords(x.place))) {
    const approx = !!i.place.approx;
    L.marker([+i.place.lat, +i.place.lng], { icon: pinIcon(statusIdx(i), approx), riseOnHover: true })
      .addTo(map)
      .bindPopup(`<strong>${esc(i.title)}</strong><br><span style="color:#8A7D75">${esc(i.status)}${approx ? ' · ubicación aproximada' : ''}</span><br>
        <button class="btn sm dark" data-act="open" data-id="${i.id}">Ver</button>${approx ? ` <button class="btn sm" data-act="edit-pin" data-id="${i.id}">Ajustar</button>` : ''}`);
    pts.push([+i.place.lat, +i.place.lng]);
  }
  if (pts.length) map.fitBounds(pts, { padding: [50, 50], maxZoom: 15 });
  setTimeout(() => map && map.invalidateSize(), 60);
}

// Busca coordenadas (una sola vez por lugar) para los que no tienen pin
let autoPinning = false;
async function autoPin(items) {
  if (autoPinning) return;
  autoPinning = true;
  try {
    for (const i of items) {
      const cur = S.state.items[i.id], p = cur?.place;
      if (!p || Geo.hasCoords(p) || p.geoTried) continue;
      const hit = await Geo.geocodeLadder(p);
      if (S.state.items[i.id]) S.saveItem({ id: i.id, place: { ...p, ...(hit ? { lat: hit.lat, lng: hit.lng, approx: hit.approx } : {}), geoTried: true } });
    }
  } finally { autoPinning = false; }
}

/* ---- Herramienta para colocar / ajustar el pin a mano (dentro del formulario) ---- */
let pinMap = null, pinMarker = null;
function destroyPinMap() { if (pinMap) { pinMap.remove(); pinMap = null; pinMarker = null; } }
async function startPinMap() {
  const box = $('#pinmap'); if (!box) return;
  box.hidden = false;
  if (typeof L === 'undefined') { toast('El mapa no está disponible'); return; }
  destroyPinMap();
  const p = draft.place, title = ($('input[name=title]')?.value || '').trim();
  let c = null, zoom = 17;
  if (Geo.hasCoords(p)) c = [+p.lat, +p.lng];
  else if (p || title) {
    toast('Buscando la zona…');
    const hit = await Geo.geocodeLadder(p || { name: title, address: '' });
    if (hit) { c = [hit.lat, hit.lng]; zoom = hit.approx ? 15 : 17; }
  }
  if (!c) {
    const any = Object.values(S.state.items).find(i => Geo.hasCoords(i.place));
    c = any ? [+any.place.lat, +any.place.lng] : [19.43, -99.13]; zoom = any ? 12 : 5;
  }
  pinMap = L.map($('.pinmap-box', box)).setView(c, zoom);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(pinMap);
  const setPin = ll => {
    const base = draft.place || { name: ($('input[name=title]')?.value || '').trim() || 'Lugar', address: '', source: 'manual' };
    draft.place = { ...base, lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6), approx: false, geoTried: true };
    if (!pinMarker) {
      pinMarker = L.marker(ll, { draggable: true, icon: pinIcon(1, false) }).addTo(pinMap);
      pinMarker.on('dragend', () => setPin(pinMarker.getLatLng()));
    } else pinMarker.setLatLng(ll);
    $('#pchip').innerHTML = placeChipHTML();
  };
  if (Geo.hasCoords(p)) {
    pinMarker = L.marker(c, { draggable: true, icon: pinIcon(1, !!p.approx) }).addTo(pinMap);
    pinMarker.on('dragend', () => setPin(pinMarker.getLatLng()));
  }
  pinMap.on('click', e => setPin(e.latlng));
  setTimeout(() => pinMap && pinMap.invalidateSize(), 80);
  box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/* ---- Fotos de lugares (Google Places): miniaturas y galería ---- */
function hydrate() {
  if (!Geo.hasGoogle()) return;
  document.querySelectorAll('[data-thumb]:not([data-done])').forEach(el => {
    el.dataset.done = 1;
    Geo.placePhotos(el.dataset.thumb).then(ph => {
      if (ph[0]) { el.style.backgroundImage = `url("${Geo.photoUrl(ph[0].n, 320)}")`; el.classList.add('has'); }
    });
  });
  document.querySelectorAll('[data-gallery]:not([data-done])').forEach(el => {
    el.dataset.done = 1;
    Geo.placePhotos(el.dataset.gallery).then(ph => {
      if (!ph.length) { el.remove(); return; }
      el.innerHTML = `<div class="strip">${ph.map(p => `<img src="${esc(Geo.photoUrl(p.n, 800))}" alt="" loading="lazy">`).join('')}</div>
        <div class="attr">Fotos de Google Maps${ph[0].by ? ' · ' + esc(ph[0].by) : ''}</div>`;
    });
  });
}

/* ============ hojas modales ============ */
function openSheet(fn, live = false) { destroyPinMap(); sheet = { fn, live }; paintSheet(); }
function closeSheet() { destroyPinMap(); sheet = null; $('#sheet-root').innerHTML = ''; }
function paintSheet() {
  const r = $('#sheet-root'), prev = $('.sheet', r)?.scrollTop || 0;
  if (!sheet) { r.innerHTML = ''; return; }
  r.innerHTML = `<div class="overlay"><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${sheet.fn()}</div></div>`;
  $('.sheet', r).scrollTop = prev;
  hydrate();
}

/* ---- detalle ---- */
function detailHTML(id) {
  const it = S.state.items[id];
  if (!it || it.deleted) return '<p class="empty">Este elemento ya no existe.</p>';
  const list = listById(it.list), t = T(list), me = S.me();
  const top = t.song
    ? `${it.cover ? `<img class="hero-cover" src="${esc(it.cover)}" alt="">` : ''}<div class="center" style="margin-bottom:14px"><h2 style="margin-bottom:2px">${esc(it.title)}</h2><div style="color:var(--mute)">${esc(it.artist)}</div></div>`
    : `${it.place?.id ? `<div class="gallery" data-gallery="${esc(it.place.id)}"></div>` : ''}<h2 style="margin-bottom:6px">${esc(it.title)}</h2>${it.place ? `<div style="color:var(--mute);margin-bottom:14px">📍 ${esc(it.place.name)}${it.place.address ? '<br><span style="font-size:13px">' + esc(it.place.address) + '</span>' : ''}${it.place.approx ? '<br><span style="font-size:12px">Ubicación aproximada en el mapa</span>' : ''}</div>` : ''}`;
  const links = [];
  if (t.song) links.push(...Music.linksFor(it).map(l => `<a class="btn sm" href="${esc(l.url)}" target="_blank" rel="noopener">${l.name}${l.exact ? '' : ' 🔎'}</a>`));
  if (it.place) {
    if (!Geo.hasCoords(it.place) || it.place.approx) links.push(`<button class="btn sm" data-act="edit-pin" data-id="${id}">📍 ${Geo.hasCoords(it.place) ? 'Ajustar pin' : 'Colocar pin'}</button>`);
    links.push(`<a class="btn sm" href="${esc(Geo.directionsUrl(it.place))}" target="_blank" rel="noopener">🧭 Cómo llegar</a>`);
    links.push(`<a class="btn sm" href="${esc(Geo.viewUrl(it.place))}" target="_blank" rel="noopener">🗺️ Ver en Google Maps</a>`);
  }
  if (it.link) links.push(`<a class="btn sm" href="${safeUrl(it.link)}" target="_blank" rel="noopener">🔗 Abrir enlace</a>`);
  const reacted = S.profileIds().filter(s => it.reactions?.[s]).map(s => `<span>${av(s)} ${esc(prof(s).name)} ${it.reactions[s]}</span>`).join('');

  return `${top}
    <div class="stack">
      <div class="seg" style="align-self:center">${t.statuses.map(s => `<button data-act="status" data-id="${id}" data-v="${esc(s)}" aria-pressed="${it.status === s}">${esc(s)}</button>`).join('')}</div>
      ${it.notes ? `<div class="quote">${esc(it.notes)}<small>${av(it.by)} ${esc(prof(it.by).name)} · ${ago(it.created)}</small></div>`
        : `<div class="by">${av(it.by)} Agregado por ${esc(prof(it.by).name)} · ${ago(it.created)}</div>`}
      ${(it.tags || []).length ? `<div class="meta" style="margin:0">${it.tags.map(x => `<span class="pill tag">#${esc(x)}</span>`).join('')}</div>` : ''}
      ${t.date ? `<div class="field"><label>${esc(t.dateLabel)}</label><input type="date" value="${esc(it.date || '')}" data-change="date" data-id="${id}"></div>` : ''}
      ${t.rank ? ratingBlock(it, t) : ''}
      <div class="field"><label>Tu reacción</label>
        <div class="reactions" style="--pc:${prof(me).color}">${t.emojis.map(e => `<button data-act="react" data-id="${id}" data-e="${e}" aria-pressed="${it.reactions?.[me] === e}">${e}</button>`).join('')}</div>
        ${reacted ? `<div class="reacted">${reacted}</div>` : ''}</div>
      ${links.length ? `<div class="linkrow">${links.join('')}</div>` : ''}
      ${t.song && Music.linksFor(it).some(l => !l.exact) ? '<div class="hint">🔎 = abre una búsqueda; aún no tengo el enlace exacto.</div>' : ''}
      <div class="row" style="margin-top:6px"><button class="btn grow" data-act="edit" data-id="${id}">Editar</button>
        <button class="btn danger" data-act="delete" data-id="${id}">Eliminar</button></div>
    </div>`;
}

function ratingBlock(it, t) {
  const me = S.me(), ot = S.other(), mine = it.ratings?.[me], theirs = ot ? it.ratings?.[ot] : null;
  const a = Rank.affinity(it, rankIds());
  const label = mine != null ? Rank.SCALE[mine - 1].label : '1 = paso · 5 = ¡muero de ganas!';
  let reveal = '';
  if (ot && mine != null && theirs != null) reveal = `<div class="reveal">${av(me)} Tú <b>${mine}</b> · ${av(ot)} ${esc(prof(ot).name)} <b>${theirs}</b><span class="rsub">${a.pct}% de afinidad · ${esc(Rank.agreementLabel(a))}</span></div>`;
  else if (ot && theirs != null) reveal = `<div class="reveal soft">${esc(prof(ot).name)} ya votó 👀 Vota tú y se revela.</div>`;
  else if (ot && mine != null) reveal = `<div class="reveal soft">Esperando el voto de ${esc(prof(ot).name)}…</div>`;
  return `<div class="field"><label>${esc(t.rankQ)} <small>(solo tú lo ves hasta que los dos voten)</small></label>${rateRow(it, mine, t)}<div class="hint">${esc(label)}</div>${reveal}</div>`;
}

/* ---- formulario de elementos ---- */
function itemFormHTML(listId, id) {
  const list = listById(listId), t = T(list), it = id ? S.state.items[id] : {};
  draft = { cover: it.cover || '', links: it.links || {}, place: it.place || null };
  const tagsAll = [...new Set(S.itemsOf(listId).flatMap(i => i.tags || []))].sort();
  const tagsField = t.tags ? `<div class="field"><label>Etiquetas (separadas por coma)</label>
      <input name="tags" value="${esc((it.tags || []).join(', '))}" placeholder="café, domingo, barato">
      ${tagsAll.length ? `<div class="chips" style="margin:0;padding:0">${tagsAll.map(x => `<button type="button" class="chip" data-act="tag-suggest" data-tag="${esc(x)}">#${esc(x)}</button>`).join('')}</div>` : ''}</div>` : '';

  if (t.song) {
    return `<h2>${id ? 'Editar canción' : 'Nueva canción'}</h2><div class="stack">
      <div class="field"><label>Busca por nombre y artista, o pega un enlace</label>
        <div class="row"><input id="q" type="search" placeholder="Ej. Ojalá Silvio Rodríguez" autocomplete="off" enterkeyhint="search" data-enter="song-search">
        <button class="btn dark sm" type="button" data-act="song-search">Buscar</button></div></div>
      <div id="results" class="results"></div>
      <form data-form="item" data-list="${listId}" data-id="${id || ''}" class="stack">
        <div id="preview">${previewHTML()}</div>
        <div class="field"><label>Canción</label><input name="title" required value="${esc(it.title)}"></div>
        <div class="field"><label>Artista</label><input name="artist" value="${esc(it.artist)}"></div>
        <div class="field"><label>${esc(t.notesLabel)}</label><textarea name="notes" placeholder="La escuché en…, me recordó a…">${esc(it.notes)}</textarea></div>
        ${tagsField}
        <button class="btn primary block" type="submit">Guardar</button>
      </form></div>`;
  }
  return `<h2>${id ? 'Editar' : esc(t.addLabel)}</h2>
    <form data-form="item" data-list="${listId}" data-id="${id || ''}" class="stack">
      <div class="field"><label>Título</label><input name="title" required value="${esc(it.title)}" placeholder="${t.place ? 'Ej. Desayuno en el mercado' : ''}"></div>
      ${t.place ? `<div class="field"><label>Lugar ${Geo.hasGoogle() ? '· Google Maps' : ''}</label>
        <div class="row"><input id="pq" type="search" placeholder="Busca por nombre o pega un enlace de Maps" autocomplete="off" enterkeyhint="search" data-enter="place-search">
        <button class="btn dark sm" type="button" data-act="place-search">Buscar</button></div>
        <button class="btn sm" type="button" data-act="place-paste" style="align-self:flex-start">📋 Pegar enlace de Google Maps o Apple Maps</button>
        <div id="presults" class="results"></div><div id="pchip">${placeChipHTML()}</div>
        <button type="button" class="btn sm" data-act="pin-toggle" style="align-self:flex-start">📍 Colocar o ajustar el pin en el mapa</button>
        <div id="pinmap" hidden><div class="pinmap-box"></div><div class="hint">Toca el mapa o arrastra el pin hasta el lugar exacto.</div></div></div>` : ''}
      ${t.link ? `<div class="field"><label>Enlace (opcional)</label><input name="link" type="url" value="${esc(it.link)}" placeholder="https://"></div>` : ''}
      ${t.date ? `<div class="field"><label>${esc(t.dateLabel)} (opcional)</label><input name="date" type="date" value="${esc(it.date)}"></div>` : ''}
      ${tagsField}
      <div class="field"><label>${esc(t.notesLabel)}</label><textarea name="notes">${esc(it.notes)}</textarea></div>
      <button class="btn primary block" type="submit">Guardar</button>
    </form>`;
}
const previewHTML = () => draft.cover ? `<div class="preview"><img src="${esc(draft.cover)}" alt=""><div class="hint">Portada asignada ✓<br>Si no eliges una, la busco al guardar.</div></div>` : '';
const placeChipHTML = () => draft.place ? `<div class="preview"><span style="font-size:22px">📍</span><div><b>${esc(draft.place.name)}</b><div class="hint">${esc((draft.place.address || '').slice(0, 90))}${Geo.hasCoords(draft.place) ? (draft.place.approx ? '<br>Ubicación aproximada: ajústala con el pin' : '<br>Pin colocado ✓') : '<br>Aún sin pin: lo buscaré al guardar o colócalo tú'}</div></div><button type="button" class="btn sm" data-act="place-clear" style="margin-left:auto">Quitar</button></div>` : '';

/* ---- sorpréndeme ---- */
function surpriseHTML() {
  const lists = ui.sList ? [listById(ui.sList)] : S.state.lists.filter(l => T(l).surprise);
  const pool = lists.flatMap(l => S.itemsOf(l.id).filter(i => i.status === T(l).statuses[0]));
  const tags = [...new Set(pool.flatMap(i => i.tags || []))].sort();
  const cand = pool.filter(i => !ui.sTag || (i.tags || []).includes(ui.sTag));
  if (!cand.length) return `<h2>Sorpréndeme</h2><div class="empty"><div class="big">🎲</div>No hay nada pendiente${ui.sTag ? ' con esa etiqueta' : ''}.<br>Agrega más ideas primero.</div>`;
  const pick = cand.find(i => i.id === ui.pick) || Rank.weightedPick(cand, rankIds());
  ui.pick = pick.id;
  const t = T(listById(pick.list));
  return `<h2>¿Qué tal esto?</h2><div class="stack">
    ${tags.length ? `<div class="chips" style="margin-top:0"><button class="chip" data-act="stag" data-v="" aria-pressed="${!ui.sTag}">Cualquiera</button>${tags.map(x => `<button class="chip" data-act="stag" data-v="${esc(x)}" aria-pressed="${ui.sTag === x}">#${esc(x)}</button>`).join('')}</div>` : ''}
    <div class="card" style="text-align:center;padding:26px 18px">
      ${pick.place?.id ? `<div class="gallery" data-gallery="${esc(pick.place.id)}"></div>` : `<div style="font-size:44px">${t.place ? '📍' : esc(listById(pick.list).icon)}</div>`}
      <h2 style="margin:8px 0 4px">${esc(pick.title)}</h2>${pick.place ? `<div style="color:var(--mute)">${esc(pick.place.name)}</div>` : ''}
      ${pick.notes ? `<div class="hint" style="margin-top:8px">${esc(pick.notes)}</div>` : ''}
      <div class="meta" style="justify-content:center">${(pick.tags || []).map(x => `<span class="pill tag">#${esc(x)}</span>`).join('')}</div></div>
    <div class="row"><button class="btn grow" data-act="surprise-again">🎲 Otra</button>
      <button class="btn primary grow" data-act="surprise-go" data-id="${pick.id}">¡Vamos!</button></div>
    <button class="btn block" data-act="open" data-id="${pick.id}">Ver detalle</button></div>`;
}

/* ---- post-it ---- */
function noteFormHTML() {
  const n = S.state.notes[S.me()] || {};
  return `<h2>Nota para ${esc(otherName())}</h2>
    <form data-form="note" class="stack">
      <div class="field"><label>Lo que quieras decirle. ${esc(otherName())} verá solo esta nota y puedes cambiarla cuando quieras.</label><textarea name="text" maxlength="200" autofocus>${esc(n.text)}</textarea></div>
      <div class="swatches">${NOTE_COLORS.map(c => `<label><input type="radio" name="color" value="${c}" ${c === (n.color || NOTE_COLORS[1]) ? 'checked' : ''}><span style="--c:${c}"></span></label>`).join('')}</div>
      <div class="row"><button class="btn primary grow" type="submit">Pegar nota</button>${n.text ? '<button class="btn danger" type="button" data-act="note-clear">Quitar</button>' : ''}</div>
    </form>`;
}

/* ---- códigos (invitación / recuperación) ---- */
function codeSheetHTML() {
  const c = ui.codeInfo; if (!c) return '';
  return `<h2>${esc(c.title)}</h2><div class="stack">
    <div class="codebox">${esc(c.code)}</div>
    <div class="hint center">${esc(c.note)}</div>
    <div class="row"><button class="btn grow" data-act="copy-code">Copiar</button><button class="btn primary grow" data-act="share-code">Compartir</button></div></div>`;
}
const joinSheetHTML = () => `<h2>Tengo un código</h2><form class="stack" data-form="sync-join">
  <div class="field"><label>Código de invitación</label><input name="code" class="codein" required autocomplete="off" autocapitalize="characters" placeholder="XXXXX-XXXXX"></div>
  <div class="hint">Se unirá este teléfono, con tu perfil actual, al cuaderno de la otra persona.</div>
  <div class="formerr" id="wizerr" role="alert"></div><button class="btn primary block">Conectar</button></form>`;
const transferSheetHTML = () => `<h2>Recuperar o vincular</h2><div class="stack">
  <p class="hint" style="margin:0">Genera un código de un solo uso (vale 15 minutos). Quien lo escriba en un teléfono nuevo, desde "Recuperar mi cuenta", tomará esa identidad y <b>el teléfono anterior dejará de sincronizar</b>.</p>
  <button class="btn block" data-act="sync-transfer-go" data-for="${S.me()}">Código para mí (cambio de teléfono)</button>
  ${S.other() ? `<button class="btn block" data-act="sync-transfer-go" data-for="${S.other()}">Código para ${esc(otherName())} (perdió su teléfono)</button>` : ''}</div>`;

/* ---- estado de la sincronización ---- */
function syncLabel(short) {
  const s = Sync.status();
  if (!Sync.connected()) return short ? '' : 'No conectado';
  switch (s.state) {
    case 'syncing': return short ? '☁️ sincronizando…' : 'Sincronizando…';
    case 'ok': return short ? '☁️ al día' : `Sincronizado ${ago(new Date(s.lastOk || Date.now()).toISOString())}`;
    case 'offline': return short ? '☁️ sin conexión' : 'Sin conexión: se enviará al volver';
    case 'revoked': return short ? '⚠️ desvinculado' : 'Este teléfono ya no está vinculado (se usó un código de recuperación en otro). Desconéctalo y vuelve a vincularlo con un código.';
    case 'error': return short ? '⚠️ sin sincronizar' : 'No pude sincronizar: ' + (s.error || '');
    default: return short ? '☁️' : 'Conectado';
  }
}
function paintSync() { document.querySelectorAll('[data-syncstat]').forEach(el => { el.textContent = syncLabel(el.dataset.syncstat === 'short'); }); }

/* ============ ajustes ============ */
function settingsView() {
  const me = S.me(), ot = S.other();
  return `<div class="head"><div><h1>Ajustes</h1></div></div>
    <div class="section-title" style="margin-top:0">Tu perfil</div>
    <form class="card stack" data-form="profile">
      <div class="field"><label>Tu nombre</label><input name="name" value="${esc(prof(me).name)}" maxlength="24" required></div>
      <div class="field"><label>Tu color</label>${swatches('color', prof(me).color, S.takenColors())}</div>
      <button class="btn dark sm" style="align-self:flex-start">Guardar cambios</button>
    </form>
    <div class="card" style="margin-top:12px"><div class="setting">
      <div>${ot ? `${av(ot)} Compartes con ${esc(prof(ot).name)}` : 'Todavía no se ha unido nadie'}
        <small>${ot ? 'Cada quien tiene su propio perfil en su teléfono.' : 'Invita a la otra persona con el enlace.'}</small></div>
      ${ot ? '' : '<button class="btn sm" data-act="invite">Invitar</button>'}</div></div>

    <div class="section-title">Lugares</div>
    <div class="card">
      <div class="setting"><div>${Geo.hasGoogle() ? '🗺️ Búsqueda y fotos de Google Maps' : '🗺️ Búsqueda básica (OpenStreetMap)'}
        <small>${Geo.hasGoogle() ? 'Activo.' : 'Sin fotos y con menos lugares. Con una clave de Google Maps se activan las fotos.'}</small></div></div>
      <div class="setting"><div>${Geo.hasResolver() ? '🔗 Enlaces cortos de Maps activos' : '🔗 Enlaces cortos de Maps: sin activar'}
        <small>${Geo.hasResolver() ? 'Pega lo que copies desde Google Maps o Apple Maps.' : 'Los enlaces largos, las coordenadas y los nombres sí funcionan.'}</small></div></div>
    </div>

    <div class="section-title">Sincronización</div>
    <div class="card">${Sync.connected() ? `
      <div class="setting"><div>☁️ Conectado<small data-syncstat="long"></small></div><button class="btn sm" data-act="sync-now">Sincronizar</button></div>
      ${ot ? '' : `<div class="setting"><div>Invitar a tu persona<small>Un código de un solo uso, válido 7 días.</small></div><button class="btn sm" data-act="sync-invite">Código</button></div>`}
      <div class="setting"><div>Recuperar o vincular otro teléfono<small>Para cambiar de teléfono o ayudar a tu persona a entrar de nuevo.</small></div><button class="btn sm" data-act="sync-transfer">Código</button></div>
      <div class="setting"><div>Desconectar este teléfono<small>Tus datos se quedan aquí; dejan de sincronizarse.</small></div><button class="btn sm danger" data-act="sync-disconnect">Desconectar</button></div>`
      : `<div class="setting"><div>☁️ Sin conectar<small>Tus datos solo están en este teléfono. Conéctalo para compartir con tu persona y tener respaldo.</small></div></div>
      <div class="setting"><button class="btn sm dark" data-act="sync-create">Crear cuaderno compartido</button><button class="btn sm" data-act="sync-join">Tengo un código</button></div>`}
    </div>

    <div class="section-title">Listas</div>
    <div class="card">${S.state.lists.map(l => `<div class="setting"><div>${esc(l.icon)} ${esc(l.name)}<small>${esc(T(l).label)} · ${S.itemsOf(l.id).length} elementos</small></div>
      <button class="btn sm" data-act="export-csv" data-list="${l.id}">CSV</button></div>`).join('')}
      <div class="setting"><button class="btn sm" data-act="new-list">+ Nueva lista</button></div></div>

    <div class="section-title">Respaldo</div>
    <div class="card"><div class="setting"><div>Exportar todo<small>Archivo JSON con todo el cuaderno</small></div><button class="btn sm" data-act="export-json">JSON</button></div>
      <div class="setting"><div>Importar<small>Une un respaldo con lo que ya tienes</small></div>
      <label class="btn sm" style="cursor:pointer">Elegir<input type="file" accept="application/json,.json" data-change="import" hidden></label></div></div>

    <div class="section-title">Aplicación</div>
    <div class="card"><div class="setting"><div>Versión ${APP_VERSION}${S.IS_TEST ? ' · pruebas' : ''}<small>Si algo no se ve como debería, actualiza para bajar lo más nuevo. No borra tus datos.</small></div>
      <button class="btn sm" data-act="update-app">Actualizar</button></div></div>

    <div class="section-title">Zona delicada</div>
    <div class="card"><div class="setting"><div>Borrar los datos de este teléfono<small>Empieza de cero aquí. Lo que ya esté en Drive no se borra.</small></div>
      <button class="btn sm danger" data-act="reset">Borrar</button></div></div>
    <p class="hint center" style="margin-top:16px">Our List v${APP_VERSION}${S.IS_TEST ? ' · versión de pruebas' : ''}</p>`;
}

function newListHTML() {
  return `<h2>Nueva lista</h2><form class="stack" data-form="newlist">
    <div class="field"><label>Nombre</label><input name="name" required maxlength="24" placeholder="Películas, Recetas, Libros…"></div>
    <div class="field"><label>Ícono</label><div class="swatches">${LIST_ICONS.map((ic, i) => `<label><input type="radio" name="icon" value="${ic}" ${i === 0 ? 'checked' : ''}><span style="--c:var(--soft);display:grid;place-items:center;font-size:18px">${ic}</span></label>`).join('')}</div></div>
    <div class="hint">Tendrá estado, etiquetas, fecha, enlace, notas y reacciones.</div>
    <button class="btn primary block">Crear lista</button></form>`;
}

/* ============ acciones (clics) ============ */
const placeResultsHTML = (res, q, note = '') => `
  ${res.map((r, i) => `<button type="button" class="result" data-act="place-pick" data-i="${i}"><div class="ph" style="display:grid;place-items:center">📍</div>
    <div><div class="t">${esc(r.name)}</div><div class="s">${esc((r.address || '').slice(0, 90))}</div></div>
    <span class="src">${r.source === 'google' ? 'Google' : r.source === 'osm' ? 'OSM' : ''}</span></button>`).join('')}
  ${note ? `<div class="hint center">${esc(note)}</div>` : ''}
  <div class="notfound">${res.length ? '¿No es el que buscas?' : 'No encontré ese lugar.'}
    <a href="${esc(Geo.searchOnMapsUrl(q))}" target="_blank" rel="noopener">Buscarlo en Google Maps ↗</a> y pega aquí su enlace largo,
    o <button type="button" data-act="place-textonly">usar solo el nombre</button>.</div>`;

const acts = {
  tab: el => { ui.tab = el.dataset.tab; render(); scrollTo(0, 0); },
  mode: el => { ui.mode[el.dataset.list] = el.dataset.m; render(); },
  fstatus: el => { ui.status[el.dataset.list] = el.dataset.v; render(); },
  ftag: el => { const l = el.dataset.list; ui.tag[l] = ui.tag[l] === el.dataset.v ? '' : el.dataset.v; render(); },
  open: el => openSheet(() => detailHTML(el.dataset.id), true),
  add: el => openSheet(() => itemFormHTML(el.dataset.list)),
  edit: el => { const it = S.state.items[el.dataset.id]; openSheet(() => itemFormHTML(it.list, it.id)); },
  delete: el => { if (confirm('¿Eliminar este elemento?')) { S.removeItem(el.dataset.id); closeSheet(); toast('Eliminado'); } },
  status: el => S.saveItem({ id: el.dataset.id, status: el.dataset.v }),
  rate: el => S.rate(el.dataset.id, +el.dataset.n),
  'rank-go': el => { const it = S.state.items[el.dataset.id], t = T(listById(it.list)); S.saveItem({ id: it.id, status: t.statuses[1] || it.status }); toast('¡A planearlo! 🎉'); },
  wiz: el => { ui.wiz = el.dataset.to; ui.draft = null; render(); },
  'sync-now': () => Sync.syncNow().then(ok => toast(ok ? 'Sincronizado ✓' : 'No pude sincronizar')),
  'sync-create': async () => {
    try { toast('Creando cuaderno…'); await Sync.create(S.me()); await Sync.syncNow(); const inv = await Sync.invite();
      ui.codeInfo = { title: 'Invita a tu persona', code: inv.code, kind: 'invite', note: 'Un solo uso · vale 7 días. Con este código entra desde su teléfono.' }; openSheet(codeSheetHTML); render(); }
    catch (e) { toast(errMsg(e)); }
  },
  'sync-invite': async () => {
    try { const inv = await Sync.invite(); ui.codeInfo = { title: 'Invita a tu persona', code: inv.code, kind: 'invite', note: 'Un solo uso · vale 7 días. Con este código entra desde su teléfono.' }; openSheet(codeSheetHTML); }
    catch (e) { toast(errMsg(e)); }
  },
  'sync-join': () => openSheet(joinSheetHTML),
  'sync-transfer': () => openSheet(transferSheetHTML),
  'sync-transfer-go': async el => {
    try { const t = await Sync.transfer(el.dataset.for); const mine = el.dataset.for === S.me();
      ui.codeInfo = { title: mine ? 'Código para tu teléfono nuevo' : `Código para ${otherName()}`, code: t.code, kind: 'transfer', note: 'Un solo uso · vale 15 minutos. Se escribe en "Recuperar mi cuenta" del teléfono nuevo.' }; openSheet(codeSheetHTML); }
    catch (e) { toast(errMsg(e)); }
  },
  'sync-disconnect': () => { if (confirm('Este teléfono dejará de sincronizar. Tus datos se quedan aquí. ¿Desconectar?')) { Sync.disconnect(); render(); toast('Desconectado'); } },
  'copy-code': async () => { try { await navigator.clipboard.writeText(ui.codeInfo.code); toast('Código copiado'); } catch { toast('Mantén presionado el código para copiarlo'); } },
  'share-code': async () => {
    const url = location.origin + location.pathname, c = ui.codeInfo;
    const text = c.kind === 'invite' ? `Entra a nuestra lista en Our List: ${url}\nTu código: ${c.code}` : `Código de recuperación de Our List: ${c.code}`;
    if (navigator.share) { try { await navigator.share({ text }); return; } catch { return; } }
    try { await navigator.clipboard.writeText(text); toast('Mensaje copiado'); } catch { prompt('Copia este mensaje:', text); }
  },
  'update-app': async () => {
    toast('Actualizando…');
    try { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map(r => r.unregister())); } catch {}
    try { const ks = await caches.keys(); await Promise.all(ks.filter(k => k.startsWith('ourlist:')).map(k => caches.delete(k))); } catch {}
    location.reload();
  },
  react: el => S.react(el.dataset.id, el.dataset.e),
  invite: async () => {
    const url = location.origin + location.pathname;
    if (navigator.share) { try { await navigator.share({ title: 'Our List', text: 'Entra a nuestra lista:', url }); return; } catch { return; } }
    try { await navigator.clipboard.writeText(url); toast('Enlace copiado'); } catch { prompt('Copia este enlace:', url); }
  },
  reset: () => {
    if (confirm('Se borrarán todos los datos de ESTE teléfono (perfil, listas, notas). ¿Continuar?') && confirm('Última confirmación: ¿borrar y empezar de cero?')) S.resetDevice();
  },
  'tag-suggest': el => {
    const inp = $('input[name=tags]'), cur = parseTags(inp.value), t = el.dataset.tag;
    inp.value = (cur.includes(t) ? cur.filter(x => x !== t) : [...cur, t]).join(', ');
  },
  'song-search': async () => {
    const q = $('#q').value.trim(), box = $('#results'); if (!q) return;
    box.innerHTML = '<div class="hint center"><span class="spin">⏳</span> Buscando…</div>';
    try {
      let res;
      if (/^https?:\/\//i.test(q)) {
        const r = await Music.resolveLink(q);
        if (r.pick) {
          const found = (await Music.searchSongs(r.query)).map(x => ({ ...x, links: { ...x.links, ...r.links } }));
          res = [{ ...r, album: 'Usar tal cual (sin artista)' }, ...found];
        } else res = [r];
      } else res = await Music.searchSongs(q);
      draft.results = res;
      box.innerHTML = res.length ? res.map((r, i) => `<button type="button" class="result" data-act="song-pick" data-i="${i}">
        ${r.cover ? `<img src="${esc(r.cover)}" alt="">` : '<div class="ph"></div>'}
        <div><div class="t">${esc(r.title)}</div><div class="s">${[r.artist, r.album].filter(Boolean).map(esc).join(' · ')}</div></div></button>`).join('')
        : '<div class="hint center">Sin resultados. Puedes escribirla a mano abajo.</div>';
    } catch (err) { box.innerHTML = `<div class="hint center">${esc(err.message && err.message.length > 4 && isNaN(err.message) ? err.message : 'No pude buscar (¿sin conexión?).')} Puedes escribirla a mano abajo.</div>`; }
  },
  'song-pick': el => {
    const r = draft.results[+el.dataset.i], f = $('form[data-form=item]');
    Object.assign(draft, { cover: r.cover, links: r.links });
    f.title.value = r.title; f.artist.value = r.artist;
    $('#preview').innerHTML = previewHTML(); $('#results').innerHTML = '';
  },
  'place-search': async () => {
    const q = $('#pq').value.trim(), box = $('#presults'); if (!q) return;
    box.innerHTML = '<div class="hint center"><span class="spin">⏳</span> Buscando…</div>';
    if (Geo.looksLikeLink(q) || Geo.extractLink(q)) {
      const r = await Geo.resolveLink(q);
      if (r.error) { draft.q = ''; box.innerHTML = `<div class="hint center">${esc(r.error)}</div>` + (r.code === 'resolver' ? '' : ''); return; }
      draft.results = [r.place]; acts['place-pick']({ dataset: { i: 0 } }); toast('Lugar leído del enlace ✓'); return;
    }
    try {
      const res = await Geo.searchPlaces(q); draft.results = res; draft.q = q;
      box.innerHTML = placeResultsHTML(res, q, Geo.warning());
    } catch { draft.results = []; draft.q = q; box.innerHTML = placeResultsHTML([], q, 'No pude buscar (¿sin conexión?).'); }
  },
  'place-paste': async () => {
    try {
      const t = (await navigator.clipboard.readText()).trim();
      if (!t) return toast('No hay nada copiado');
      $('#pq').value = t; acts['place-search']();
    } catch { toast('Mantén presionado en el cuadro y elige "Pegar"'); $('#pq').focus(); }
  },
  'place-pick': el => {
    draft.place = draft.results[+el.dataset.i];
    $('#presults').innerHTML = ''; $('#pchip').innerHTML = placeChipHTML();
    const f = $('form[data-form=item]'); if (!f.title.value.trim()) f.title.value = draft.place.name;
  },
  'place-textonly': () => {
    draft.place = { name: draft.q || $('#pq').value.trim(), address: '', lat: null, lng: null, source: 'manual' };
    $('#presults').innerHTML = ''; $('#pchip').innerHTML = placeChipHTML();
    const f = $('form[data-form=item]'); if (!f.title.value.trim()) f.title.value = draft.place.name;
  },
  'place-clear': () => { draft.place = null; $('#pchip').innerHTML = ''; },
  'pin-toggle': () => { const b = $('#pinmap'); if (!b) return; if (!b.hidden) { b.hidden = true; destroyPinMap(); } else startPinMap(); },
  'edit-pin': el => { const it = S.state.items[el.dataset.id]; openSheet(() => itemFormHTML(it.list, it.id)); setTimeout(() => acts['pin-toggle'](), 120); },
  surprise: el => { ui.sList = el.dataset.list || null; ui.sTag = ''; ui.pick = null; openSheet(surpriseHTML, true); },
  'surprise-again': () => { ui.pick = null; paintSheet(); },
  stag: el => { ui.sTag = el.dataset.v; ui.pick = null; paintSheet(); },
  'surprise-go': el => {
    const it = S.state.items[el.dataset.id], t = T(listById(it.list));
    S.saveItem({ id: it.id, status: t.statuses[1] || it.status }); closeSheet(); toast('¡A planearlo! 🎉');
  },
  'note-edit': () => openSheet(noteFormHTML),
  'note-clear': () => { S.setNote('', NOTE_COLORS[1]); closeSheet(); },
  'new-list': () => openSheet(newListHTML),
  'export-json': () => { S.download(`our-list-${new Date().toISOString().slice(0, 10)}.json`, S.exportJSON(), 'application/json'); toast('Respaldo descargado'); },
  'export-csv': el => { const { name, csv } = S.exportCSV(el.dataset.list); S.download(name, csv, 'text/csv;charset=utf-8'); toast('CSV descargado'); }
};

document.addEventListener('click', e => {
  if (e.target.classList?.contains('overlay')) return closeSheet();
  const el = e.target.closest('[data-act]');
  if (el && acts[el.dataset.act]) { e.preventDefault(); acts[el.dataset.act](el, e); }
});
document.addEventListener('error', e => {
  const img = e.target;
  if (img.tagName === 'IMG' && img.classList.contains('cv')) {
    const ph = Object.assign(document.createElement('div'), { className: 'cv ph', textContent: '🎵' });
    img.replaceWith(ph);
  }
}, true);
document.addEventListener('paste', e => {
  const el = e.target;
  if (el.id === 'pq') setTimeout(() => { if (Geo.looksLikeLink(el.value) || Geo.extractLink(el.value)) acts['place-search'](); }, 60);
  if (el.id === 'q') setTimeout(() => { if (/^https?:\/\//i.test(el.value.trim())) acts['song-search'](); }, 60);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && sheet) closeSheet();
  if (e.key === 'Enter' && e.target.dataset?.enter) { e.preventDefault(); acts[e.target.dataset.enter](e.target); }
});

document.addEventListener('change', async e => {
  const el = e.target, k = el.dataset?.change; if (!k) return;
  if (k === 'date') S.saveItem({ id: el.dataset.id, date: el.value });
  if (k === 'import') {
    try {
      const data = JSON.parse(await el.files[0].text());
      if (!data.v) throw 0;
      S.mergeRemote(data); toast('Respaldo importado ✓');
    } catch { toast('Ese archivo no es un respaldo válido'); }
  }
});

/* ============ formularios ============ */
async function wizRun(f, fn) {
  const err = $('#wizerr'); if (err) err.textContent = '';
  const d = Object.fromEntries(new FormData(f)); ui.draft = d;
  try { await fn(d); ui.draft = null; }
  catch (e) { ui.busy = false; render(); const e2 = $('#wizerr'); if (e2) e2.textContent = errMsg(e); else toast(errMsg(e)); }
}
const forms = {
  'wiz-local': f => forms.setup(f),
  'wiz-create': f => wizRun(f, async d => {
    const id = S.uid(); ui.busy = true; render();
    await Sync.create(id);
    S.register({ name: d.name.trim(), color: d.color }, id);
    ui.busy = false; ui.tab = 'home'; ui.wiz = 'welcome';
    await Sync.syncNow();
    const inv = await Sync.invite();
    ui.codeInfo = { title: 'Invita a tu persona', code: inv.code, kind: 'invite', note: 'Un solo uso · vale 7 días. Con este código entra desde su teléfono.' };
    render(); openSheet(codeSheetHTML);
  }),
  'wiz-join': f => wizRun(f, async d => {
    const id = S.uid(); ui.busy = true; render();
    const res = await Sync.redeem(d.code, id);
    if (res.kind === 'invite') S.register({ name: d.name.trim(), color: d.color }, res.memberId); else S.adoptIdentity(res.memberId);
    await Sync.syncNow();
    ui.busy = false; ui.tab = 'home'; ui.wiz = 'welcome'; render();
  }),
  'wiz-recover': f => wizRun(f, async d => {
    ui.busy = true; render();
    const res = await Sync.redeem(d.code, S.uid());
    if (res.kind !== 'transfer') { Sync.disconnect(); throw new Error('Ese es un código de invitación: usa "Me invitaron".'); }
    S.adoptIdentity(res.memberId);
    await Sync.syncNow();
    ui.busy = false; ui.tab = 'home'; ui.wiz = 'welcome'; render();
  }),
  'sync-join': f => wizRun(f, async d => {
    const res = await Sync.redeem(d.code, S.me());
    if (res.kind !== 'invite') { Sync.disconnect(); throw new Error('Ese es un código de recuperación, no de invitación.'); }
    closeSheet(); toast('Conectado ✓'); await Sync.syncNow(); render();
  }),
  setup: f => {
    const d = Object.fromEntries(new FormData(f));
    try { S.register({ name: d.name.trim(), color: d.color }); ui.tab = 'home'; }
    catch { toast('Este cuaderno ya tiene dos personas'); render(); }
  },
  profile: f => {
    const d = Object.fromEntries(new FormData(f));
    S.updateMe({ name: d.name.trim(), color: d.color }); toast('Guardado ✓');
  },
  note: f => {
    const d = Object.fromEntries(new FormData(f));
    S.setNote(d.text.trim(), d.color); closeSheet(); toast('Nota pegada 📌');
  },
  newlist: f => {
    const d = Object.fromEntries(new FormData(f));
    const l = S.addList({ name: d.name.trim(), icon: d.icon, template: 'generic' });
    closeSheet(); ui.tab = l.id; render(); toast('Lista creada');
  },
  item: async f => {
    const d = Object.fromEntries(new FormData(f));
    const listId = f.dataset.list, id = f.dataset.id || null, t = T(listById(listId));
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    const base = { title: d.title.trim(), notes: (d.notes || '').trim(), tags: parseTags(d.tags) };
    if (t.song) {
      let { cover, links } = draft;
      Object.assign(base, { artist: (d.artist || '').trim() });
      if (!cover) {
        btn.textContent = 'Buscando portada…';
        const c = await Music.findCover(base.title, base.artist);
        if (c) { cover = c.cover; links = { ...links, apple: links.apple || c.apple }; }
      }
      Object.assign(base, { cover, links });
    }
    if (t.place && !draft.place) {
      const q = ($('#pq')?.value || '').trim();
      if (q) {
        btn.textContent = 'Buscando lugar…';
        const r = (Geo.looksLikeLink(q) || Geo.extractLink(q)) ? await Geo.resolveLink(q) : null;
        draft.place = r?.place || { name: q, address: '', lat: null, lng: null, source: 'manual' };
      }
    }
    if (t.place) base.place = draft.place || null;
    if (t.date) base.date = d.date || '';
    if (t.link) base.link = (d.link || '').trim();
    const saved = id ? S.saveItem({ id, ...base }) : S.newItem(listId, { ...base, status: t.statuses[0] });
    closeSheet(); toast('Guardado ✓');
    if (t.place && saved.place && !Geo.hasCoords(saved.place)) autoPin([saved]);
  }
};
document.addEventListener('submit', e => {
  const f = e.target.closest('[data-form]'); if (!f) return;
  e.preventDefault(); forms[f.dataset.form]?.(f);
});

/* ============ versión de pruebas ============ */
async function applyTestEnv() {
  if (!S.IS_TEST) return;
  document.title = 'Our List · pruebas';
  document.body.classList.add('is-test');
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', 'OL pruebas');
  const abs = p => new URL(p, location.href).href;
  document.querySelector('link[rel=icon]')?.setAttribute('href', abs('icons/test-192.png'));
  document.querySelector('link[rel=apple-touch-icon]')?.setAttribute('href', abs('icons/test-apple.png'));
  try {
    const m = await (await fetch('manifest.webmanifest')).json();
    Object.assign(m, { name: 'Our List (pruebas)', short_name: 'OL pruebas', start_url: abs('./'), scope: abs('./'), theme_color: '#3D5A80',
      icons: [{ src: abs('icons/test-192.png'), sizes: '192x192', type: 'image/png' }, { src: abs('icons/test-512.png'), sizes: '512x512', type: 'image/png' }] });
    document.querySelector('link[rel=manifest]').href = URL.createObjectURL(new Blob([JSON.stringify(m)], { type: 'application/manifest+json' }));
  } catch {}
}

/* ============ arranque ============ */
S.subscribe(() => {
  render();
  if (sheet?.live) paintSheet();
});
window.addEventListener('offline', () => toast('Sin conexión: todo se guarda en tu teléfono'));
window.addEventListener('online', () => toast('De vuelta en línea'));
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; }
    if (sheet) toast('Hay una versión nueva: se aplicará al cerrar esta ventana'); else location.reload();
  });
}
async function checkUpdate() {
  try {
    const m = (await (await fetch('js/config.js', { cache: 'no-store' })).text()).match(/APP_VERSION\s*=\s*'([^']+)'/);
    if (!m || m[1] === APP_VERSION) return;
    if (sheet) return toast('Hay una versión nueva: cierra esta ventana para actualizar');
    if (sessionStorage.getItem('ol.reloaded') === m[1]) return; // evita bucles
    sessionStorage.setItem('ol.reloaded', m[1]);
    location.reload();
  } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {});
  checkUpdate();
});
setInterval(checkUpdate, 10 * 60 * 1000);
checkUpdate();

Sync.onStatus(paintSync);
setInterval(paintSync, 30000);
applyTestEnv();
render();
paintSync();
Sync.start();
