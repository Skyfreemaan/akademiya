'use strict';
// AI-тренажёр — фронтенд без сборки. Роли: менеджер, методист, руководитель.

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Статическая версия (без сервера): тот же API из core.js работает прямо в браузере,
// состояние демо хранится в localStorage этого посетителя.
let LOCAL = null;
if (window.DEMO_BUNDLE && window.DemoCore) {
  const mem = {};
  const lsStore = {
    get(k, d) { try { const v = localStorage.getItem('tolk.srv.' + k); return v ? JSON.parse(v) : (k in mem ? mem[k] : d); } catch { return k in mem ? mem[k] : d; } },
    set(k, v) { mem[k] = v; try { localStorage.setItem('tolk.srv.' + k, JSON.stringify(v)); } catch { /* приватный режим: только в памяти */ } },
  };
  LOCAL = window.DemoCore.createApi({ ...window.DEMO_BUNDLE, store: lsStore, static: true });
}
const api = async (url, body) => {
  if (LOCAL) {
    const r = await LOCAL.handle(body ? 'POST' : 'GET', url, body);
    if (r.status >= 400) throw new Error(r.body.error || 'Ошибка');
    return JSON.parse(JSON.stringify(r.body));
  }
  const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
};
const store = {
  get(k, d) { try { const v = localStorage.getItem('tolk.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tolk.' + k, JSON.stringify(v)); } catch { /* приватный режим */ } },
};

const S = {
  role: store.get('role', 'manager'),
  me: 'Вы (демо-новичок)',
  content: null, docs: [], status: null,
  progress: store.get('progress', {}),   // {programId: {lessons:[ids], test: score, cards: true}}
  chat: [],
};
const ROLES = {
  manager: { who: ['Вы (демо-новичок)', 'Менеджер · Екатеринбург'], nav: [['home', '⌂', 'Главная'], ['programs', '▤', 'Каталог курсов'], ['objects', '⌖', 'Объекты'], ['ask', '?', 'Спросить базу'], ['hints', '✦', 'Подсказки в диалоге'], ['trainer', '◎', 'Тренажёр'], ['cert', '✓', 'Аттестация'], ['kb', '▦', 'Документы'], ['me', '◔', 'Мои результаты']] },
  methodist: { who: ['Методист', 'Контент и база знаний'], nav: [['docs', '▦', 'База документов'], ['upload', '+', 'Загрузить документ'], ['drafts', '✎', 'Черновики на проверку'], ['materials', '▤', 'Курсы и статусы'], ['bank', '☷', 'Банк вопросов']] },
  leader: { who: ['Руководитель отдела', 'Сводка по команде'], nav: [['team', '▥', 'Сводка'], ['people', '☰', 'Сотрудники'], ['topics', '▧', 'Слабые темы']] },
};
const docTitle = id => S.docs.find(d => d.id === id)?.title || id;
const prog = id => S.content.programs.find(p => p.id === id);
const published = () => S.content.programs.filter(p => p.status === 'approved');
const objById = id => (S.content.objects || []).find(o => o.id === id);
const custom = () => (S.content.customQuestions || []).map(q => ({ ...q, program: 'custom' }));
const allQuestions = () => [...S.content.programs.flatMap(p => p.test.questions.map(q => ({ ...q, program: p.id }))), ...custom()];
const STATUS = { approved: ['good', '✓ Опубликован'], review: ['warn', '● На проверке'], draft: ['', '○ Черновик'] };
const allCases = () => S.content.programs.flatMap(p => (p.cases || []).map(c => ({ ...c, program: p.id })));
const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
const saveProgress = () => store.set('progress', S.progress);
const pp = id => (S.progress[id] ||= { lessons: [], test: null, cards: false });
function programDone(p) {
  const x = pp(p.id);
  const parts = p.lessons.length + 2;
  return pct(x.lessons.length + (x.cards ? 1 : 0) + (x.test != null ? 1 : 0), parts);
}

// ---------- роутинг ----------
function go(view, arg) { location.hash = arg ? `${view}/${encodeURIComponent(arg)}` : view; }
function route() {
  const [view, arg] = location.hash.slice(1).split('/');
  // ссылка на экран другой роли переключает роль
  const owner = Object.keys(ROLES).find(r => ROLES[r].nav.some(n => n[0] === view) || VIEWS[view]?.role === r);
  if (owner && owner !== S.role) {
    S.role = owner; store.set('role', owner);
    document.querySelectorAll('#roles button').forEach(b => b.classList.toggle('on', b.dataset.role === owner));
  }
  const nav = ROLES[S.role].nav;
  const v = view && (nav.some(n => n[0] === view) || VIEWS[view]?.role === S.role) ? view : nav[0][0];
  renderSide(VIEWS[v]?.parent || v);
  window.scrollTo(0, 0);
  VIEWS[v].render(arg ? decodeURIComponent(arg) : undefined);
}
function setRole(r) {
  S.role = r; store.set('role', r);
  document.querySelectorAll('#roles button').forEach(b => b.classList.toggle('on', b.dataset.role === r));
  go(ROLES[r].nav[0][0]);
  route();
}
function renderSide(active) {
  const R = ROLES[S.role];
  $('#side').innerHTML = `<div class="who"><b>${esc(R.who[0])}</b>${esc(R.who[1])}</div>` +
    R.nav.map(([id, ico, t]) => `<a href="#${id}" class="${id === active ? 'on' : ''}"><span class="ico">${ico}</span>${t}</a>`).join('') +
    `<div class="side-foot">Прототип для ГК ТОЛК, не официальный сервис компании. Факты — из открытых источников, сотрудники и результаты — демо-данные.<br>Автор: Павел</div>`;
}
const main = html => { const m = $('#main'); m.onclick = null; m.innerHTML = html; };

// ---------- общие куски ----------
const srcLink = (doc, quote) => `<a data-doc="${esc(doc)}" data-quote="${esc(quote || '')}">${esc(docTitle(doc))}</a>`;
function mdToHtml(md, quote) {
  let h = esc(md)
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^\| (.+) \|$/gm, (_, r) => '<tr>' + r.split(' | ').map(c => `<td>${c}</td>`).join('') + '</tr>')
    .replace(/<tr><td>---.*<\/tr>\n?/g, '')
    .replace(/((?:<tr>.*<\/tr>\n?)+)/g, '<table>$1</table>')
    .replace(/^- (.+)$/gm, '<li>$1</li>')
    .replace(/^(\d+)\. (.+)$/gm, '<li>$2</li>')
    .replace(/((?:<li>.*<\/li>\n?)+)/g, '<ul class="points">$1</ul>')
    .replace(/\n{2,}/g, '<br>').replace(/\n(?!<)/g, '<br>');
  if (quote) {
    const q = esc(quote).trim();
    const i = h.indexOf(q);
    if (i >= 0) h = h.slice(0, i) + '<mark id="hl">' + q + '</mark>' + h.slice(i + q.length);
  }
  return h;
}
async function openDoc(id, quote) {
  const d = await api('/api/doc?id=' + encodeURIComponent(id));
  $('#drawer-body').innerHTML = `
    <div class="row"><span class="pill acc">${esc(d.type || 'Документ')}</span><span class="pill">${esc(d.city || '')}</span>${d.uploaded ? '<span class="pill warn">загружен в демо</span>' : ''}</div>
    <h1 style="margin-top:10px">${esc(d.title)}</h1>
    <p class="src">Версия от ${esc(d.updated || '—')} · источник: ${esc(d.source || '—')}</p>
    <div class="doc-body">${mdToHtml(d.body, quote)}</div>`;
  $('#drawer').hidden = false;
  setTimeout(() => $('#hl')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-doc]');
  if (a) { e.preventDefault(); openDoc(a.dataset.doc, a.dataset.quote); }
  if (e.target.closest('[data-close]')) $('#drawer').hidden = true;
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#drawer').hidden = true; });

// tooltip для графиков
document.addEventListener('mousemove', e => {
  const t = e.target.closest('[data-tip]');
  const tip = $('#tip');
  if (!t) { tip.hidden = true; return; }
  tip.textContent = t.dataset.tip; tip.hidden = false;
  tip.style.left = Math.min(e.clientX + 12, innerWidth - 270) + 'px';
  tip.style.top = (e.clientY + 14) + 'px';
});

// ---------- МЕНЕДЖЕР ----------
const VIEWS = {};
VIEWS.home = { render() {
  const ps = published();
  const certRes = store.get('cert', null);
  const total = ps.length ? Math.round(ps.reduce((s, p) => s + programDone(p), 0) / ps.length) : 0;
  const next = ps.find(p => programDone(p) < 100);
  const due = new Date(S.content.meta.certDue + 'T12:00:00');
  const days = Math.max(0, Math.ceil((due - new Date()) / 864e5));
  // слабые темы: из последней аттестации или тестов курсов
  const topicScores = {};
  for (const p of ps) { const x = pp(p.id); if (x.topics) Object.assign(topicScores, x.topics); }
  if (certRes?.topics) Object.assign(topicScores, certRes.topics);
  const weak = Object.entries(topicScores).sort((a, b) => a[1] - b[1]).slice(0, 3);
  main(`
    <div class="hero">
      <div><h1>Добрый день! Это ваш план адаптации</h1>
      <p class="muted">Все материалы собраны из утверждённых документов застройщика. У каждого факта есть ссылка на источник.</p></div>
      ${next ? `<a class="btn primary" href="#program/${next.id}">Продолжить: ${esc(next.title)} →</a>` : ''}
    </div>
    <div class="grid g4 kpis sec">
      <div class="card kpi"><div class="v">${total}%</div><div class="l">Программа пройдена</div></div>
      <div class="card kpi"><div class="v">${ps.filter(p => programDone(p) === 100).length} из ${ps.length}</div><div class="l">Курсов завершено</div></div>
      <div class="card kpi"><div class="v">${due.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '')}</div><div class="l">Аттестация · ${days ? `через ${days} дн.` : 'сегодня'}${certRes ? ` · последняя ${certRes.score}%` : ''}</div></div>
      <div class="card kpi"><div class="v">${certRes?.score >= S.content.certification.passScore ? '<span class="pill good">✓ Допущен</span>' : '<span class="pill warn">● Не допущен</span>'}</div><div class="l">К самостоятельным консультациям</div></div>
    </div>
    <div class="grid g2 sec" style="align-items:start">
      <div><h2>Мои курсы</h2><div class="stack">${ps.map(programCard).join('')}</div></div>
      <div class="stack"><h2>Что повторить</h2>
        <div class="card">${weak.length ? weak.map(([t, v]) => hbar(t, v, S.content.meta.passScore)).join('') + '<p class="small muted" style="margin-top:8px">Темы ниже проходного балла — повторите перед аттестацией.</p>' : '<p class="muted">Пройдите тест любого курса — здесь появятся темы, которые стоит повторить.</p>'}</div>
        <div class="card"><h3>Перед звонком клиенту</h3><p class="muted small">Вставьте реплику клиента — система подскажет факты, ответ и предупредит об ошибках.</p><a class="btn" href="#hints">Подсказки в диалоге →</a></div>
        <div class="card"><h3>Спросить базу знаний</h3><p class="muted small">Ответ со ссылками на документы. Нет в базе — система так и скажет.</p><a class="btn" href="#ask">Задать вопрос →</a></div>
      </div>
    </div>`);
} };
function progState(p) { const d = programDone(p); return d === 100 ? ['good', '✓ Завершён'] : d > 0 ? ['acc', '● В процессе'] : ['', '○ Не начат']; }
function programCard(p) {
  const d = programDone(p);
  const [c, t] = progState(p);
  return `<a class="card prog" href="#program/${p.id}" style="text-decoration:none;color:inherit">
    <div class="row between"><span class="pill ${c}">${t}</span><span class="small muted">${d}% пройдено</span></div>
    <h3 style="margin:0">${esc(p.title)}</h3>
    <div class="muted small">${esc(p.subtitle)}</div>
    <div class="small">⌖ ${esc(p.place || '')}</div>
    <div class="bar"><i style="width:${d}%"></i></div>
    <div class="row small muted"><span>${p.lessons.length} уроков</span>·<span>${p.cards.length} карточек</span>·<span>${p.test.questions.length} вопросов</span>·<span>~${p.minutes} мин</span></div>
  </a>`;
}
VIEWS.programs = { render() {
  const f = store.get('objFilter', 'all');
  const list = published().filter(p => f === 'all' || (f === 'common' ? !p.objects.length : p.objects.includes(f)));
  const hidden = S.content.programs.length - published().length;
  main(`<h1>Каталог курсов</h1><p class="muted">Программы, опубликованные методистом. Источник каждого факта — документы застройщика.</p>
    <div class="row sec" style="max-width:420px"><select id="of"><option value="all">Все объекты</option>${(S.content.objects || []).map(o => `<option value="${o.id}" ${f === o.id ? 'selected' : ''}>${esc(o.name)} · ${esc(o.city)}</option>`).join('')}<option value="common" ${f === 'common' ? 'selected' : ''}>Общие: регламенты и условия</option></select></div>
    <div class="grid g2 sec">${list.map(programCard).join('') || '<p class="muted">По этому объекту курсов пока нет.</p>'}</div>
    ${hidden ? `<p class="small muted sec">Ещё ${hidden} курс(а) готовятся методистом и появятся после публикации.</p>` : ''}`);
  $('#of').onchange = e => { store.set('objFilter', e.target.value); VIEWS.programs.render(); };
} };

// ---- справочник объектов ----
VIEWS.objects = { render() {
  const os = S.content.objects || [];
  main(`<h1>Объекты ТОЛК</h1><p class="muted">Короткая справка перед консультацией. Поля с пометкой «агрегатор» взяты не из документов застройщика — их нужно подтвердить.</p>
    <div class="grid gauto sec">${os.map(o => `
      <div class="card stack" style="--gap:8px">
        <div class="row between"><h3 style="margin:0">${esc(o.name)}</h3><span class="pill">${esc(o.city)}</span></div>
        ${o.place !== '—' ? `<div class="small">⌖ ${esc(o.place)}</div>` : ''}
        <table class="tbl small"><tbody>
          <tr><td class="muted">Цена</td><td>${esc(o.priceFrom)}</td></tr>
          <tr><td class="muted">Остаток</td><td>${esc(o.left)}</td></tr>
          <tr><td class="muted">Сдача</td><td>${esc(o.delivery)}</td></tr>
          ${o.class !== '—' ? `<tr><td class="muted">Класс</td><td>${esc(o.class)}</td></tr>` : ''}
        </tbody></table>
        <div class="tip small">${esc(o.highlight)}</div>
        <div class="src">Источники: ${o.docs.slice(0, 2).map(d => srcLink(d)).join(', ')}${o.docs.length > 2 ? ` и ещё ${o.docs.length - 2}` : ''}</div>
        <div class="row"><a class="btn" href="#hints/${o.id}">Подсказки по объекту</a></div>
      </div>`).join('')}</div>`);
} };

// ---- подсказки в диалоге ----
const SCRIPT = [
  'Здравствуйте! Смотрим двушку в Академическом, у нас ребёнок через год идёт в школу.',
  'А когда сдача? Не хочется ждать до бесконечности.',
  'Будет ремонт? Знакомым в сентябре дарили ремонт в подарок.',
  'Дороговато выходит, в соседнем ЖК дешевле.',
  'У нас машина, где парковаться?',
  'Хорошо, нам надо подумать и посоветоваться.',
];
S.dialog = { msgs: [], step: 0, object: 'akad' };
VIEWS.hints = { render(objId) {
  if (objId && objById(objId) && S.dialog.object !== objId) { S.dialog = { msgs: [], step: 0, object: objId }; }
  const D = S.dialog;
  const o = objById(D.object);
  main(`
    <div class="hero"><div><h1>Подсказки в диалоге <span class="pill acc" style="vertical-align:middle">бета</span></h1>
    <p class="muted">Менеджер вводит реплику клиента — система определяет вопрос или возражение и подсказывает факты по объекту, ответ и уточняющий вопрос. В продукте реплики могут приходить из чата или расшифровки звонка.</p></div></div>
    <div class="row sec" style="gap:10px">
      <label class="small muted" for="hobj">Объект разговора</label>
      <select id="hobj" style="max-width:320px">${(S.content.objects || []).map(x => `<option value="${x.id}" ${x.id === D.object ? 'selected' : ''}>${esc(x.name)} · ${esc(x.city)}</option>`).join('')}</select>
      <button class="btn" id="hreset">Начать заново</button>
    </div>
    <div class="grid g2 sec" style="align-items:start">
      <div class="card">
        <h3>Разговор с клиентом</h3>
        <div class="chat" id="hchat" style="min-height:120px;margin:12px 0">${D.msgs.length ? D.msgs.map((m, i) => `<div class="msg-client ${i === D.msgs.length - 1 ? 'cur' : ''}" data-i="${i}"><b>Клиент:</b> ${esc(m.text)}</div>`).join('') : '<p class="muted small">Нажмите «Следующая реплика» — сыграем типичный разговор по «Академическому». Или впишите свою фразу клиента.</p>'}</div>
        ${D.object === 'akad' && D.step < SCRIPT.length ? `<button class="btn primary" id="hnext">Следующая реплика клиента →</button>` : ''}
        <form class="row" id="hform" style="flex-wrap:nowrap;margin-top:12px"><input type="text" id="htext" placeholder="Клиент говорит: «…»" autocomplete="off"><button class="btn">Подсказать</button></form>
      </div>
      <div id="hpanel">${D.msgs.length ? '' : `<div class="card"><h3>Здесь появятся подсказки</h3><p class="muted small">Тип вопроса, что сказать, факты по ${esc(o?.name || 'объекту')} со ссылками на документы и предупреждения — например, об истёкших акциях.</p></div>`}</div>
    </div>`);
  if (D.msgs.length) drawHint(D.msgs[D.msgs.length - 1]);
  $('#hobj').onchange = e => { S.dialog = { msgs: [], step: 0, object: e.target.value }; VIEWS.hints.render(); };
  $('#hreset').onclick = () => { S.dialog = { msgs: [], step: 0, object: D.object }; VIEWS.hints.render(); };
  if ($('#hnext')) $('#hnext').onclick = () => { const t = SCRIPT[D.step++]; addClient(t); };
  $('#hform').onsubmit = e => { e.preventDefault(); const v = $('#htext').value.trim(); if (v) addClient(v); };
  $('#hchat').onclick = e => { const m = e.target.closest('[data-i]'); if (m) { document.querySelectorAll('.msg-client').forEach(x => x.classList.remove('cur')); m.classList.add('cur'); drawHint(D.msgs[+m.dataset.i]); } };
} };
async function addClient(text) {
  const D = S.dialog, o = objById(D.object);
  const m = { text, hint: null };
  D.msgs.push(m);
  VIEWS.hints.render();
  $('#hpanel').innerHTML = '<div class="card"><span class="typing"><i></i><i></i><i></i></span></div>';
  try { m.hint = await api('/api/hint', { text, object: o?.name, docs: o?.docs }); } catch (e) { m.hint = { error: e.message }; }
  if (S.dialog === D && D.msgs[D.msgs.length - 1] === m) drawHint(m);
}
function drawHint(m) {
  const el = $('#hpanel'); if (!el) return;
  const h = m.hint;
  if (!h) { el.innerHTML = '<div class="card"><span class="typing"><i></i><i></i><i></i></span></div>'; return; }
  if (h.error) { el.innerHTML = `<div class="card"><p style="color:var(--bad)">${esc(h.error)}</p></div>`; return; }
  el.innerHTML = `<div class="stack">
    ${h.warnings.map(w => `<div class="card warnbox"><b>⚠ Осторожно.</b> ${esc(w.text)}<div class="src" style="margin-top:6px">${srcLink(w.doc, w.quote)}</div></div>`).join('')}
    ${h.types.map(t => `<div class="card"><span class="pill acc">${esc(t.title)}</span><p style="margin-top:10px">${esc(t.say)}</p><div class="tip small"><b>Спросите:</b> ${esc(t.ask)}</div></div>`).join('')}
    ${h.fallback ? `<div class="card"><p class="muted">${esc(h.fallback)}</p></div>` : ''}
    ${h.reply ? `<div class="card"><h3>Вариант ответа (LLM)</h3><p>${esc(h.reply)}</p></div>` : ''}
    ${h.facts.length ? `<div class="card"><h3>Факты для ответа</h3>${h.facts.map(f => `<div class="fact"><p>${esc(f.text)}</p><div class="src">${srcLink(f.doc, f.text.split('. ')[0])} → ${esc(f.heading)}</div></div>`).join('')}</div>` : ''}
  </div>`;
}

VIEWS.program = { role: 'manager', parent: 'programs', render(id) {
  const p = prog(id); if (!p) return go('programs');
  const tab = store.get('tab.' + id, 'lessons');
  const x = pp(id);
  main(`
    <a href="#programs" class="btn ghost">← Все программы</a>
    <div class="hero" style="margin-top:6px"><div><h1>${esc(p.title)}</h1><p class="muted">${esc(p.subtitle)} · ${esc(p.audience)}</p></div>
    <span class="pill good">✓ Утверждено: ${esc(p.approvedBy)}</span></div>
    <div class="tabs" id="ptabs">
      ${[['lessons', `Уроки (${x.lessons.length}/${p.lessons.length})`], ['cards', 'Карточки'], ['test', 'Тест' + (x.test != null ? ` · ${x.test}%` : '')], ['cases', `Кейсы (${(p.cases || []).length})`]].map(([k, t]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${t}</button>`).join('')}
    </div>
    <div id="pbody"></div>`);
  $('#ptabs').onclick = e => { const b = e.target.closest('button'); if (b) { store.set('tab.' + id, b.dataset.t); VIEWS.program.render(id); } };
  ({ lessons: renderLessons, cards: renderCards, test: () => runQuiz($('#pbody'), p.test.questions, { program: p.id, kind: 'test', title: p.test.title }), cases: () => renderCaseList($('#pbody'), (p.cases || []).map(c => ({ ...c, program: p.id }))) })[tab](p);
} };
function renderLessons(p) {
  const x = pp(p.id);
  $('#pbody').innerHTML = `<div class="stack">${p.lessons.map((l, i) => `
    <div class="card lesson">
      <div class="row between"><h3><span class="num">${i + 1}</span>${esc(l.title)}</h3>
      ${x.lessons.includes(l.id) ? '<span class="pill good">✓ изучено</span>' : `<button class="btn" data-done="${l.id}">Отметить изученным</button>`}</div>
      <ul class="points">${l.points.map(pt => `<li>${esc(pt)}</li>`).join('')}</ul>
      <div class="tip"><b>Совет наставника.</b> ${esc(l.tip)}</div>
      <p class="src" style="margin-top:10px">Источник: ${srcLink(l.doc)}</p>
    </div>`).join('')}</div>`;
  $('#pbody').onclick = e => {
    const b = e.target.closest('[data-done]'); if (!b) return;
    x.lessons.push(b.dataset.done); saveProgress(); VIEWS.program.render(p.id);
  };
}
function renderCards(p) {
  let i = 0;
  const draw = () => {
    const c = p.cards[i];
    $('#pbody').innerHTML = `
      <div style="max-width:560px">
        <div class="row between small muted" style="margin-bottom:8px"><span>Карточка ${i + 1} из ${p.cards.length}</span><span>Нажмите, чтобы перевернуть</span></div>
        <div class="flash" id="flash"><div class="flash-in"><div class="flash-f">${esc(c.front)}</div><div class="flash-b">${esc(c.back)}</div></div></div>
        <p class="src" style="margin-top:8px">Источник: ${srcLink(c.doc)}</p>
        <div class="row between" style="margin-top:12px">
          <button class="btn" id="prev" ${i === 0 ? 'disabled' : ''}>← Назад</button>
          ${i < p.cards.length - 1 ? '<button class="btn primary" id="next">Дальше →</button>' : '<button class="btn primary" id="fin">Готово ✓</button>'}
        </div>
      </div>`;
    $('#flash').onclick = () => $('#flash').classList.toggle('flip');
    $('#prev').onclick = () => { i--; draw(); };
    if ($('#next')) $('#next').onclick = () => { i++; draw(); };
    if ($('#fin')) $('#fin').onclick = () => { pp(p.id).cards = true; saveProgress(); store.set('tab.' + p.id, 'test'); VIEWS.program.render(p.id); };
  };
  draw();
}

// Квиз: по одному вопросу, сразу разбор с цитатой из документа.
function runQuiz(el, questions, meta) {
  let i = 0; const answers = [];
  const draw = () => {
    const q = questions[i];
    el.innerHTML = `
      <div class="card" style="max-width:720px">
        <div class="row between"><span class="small muted">${esc(meta.title)} · вопрос ${i + 1} из ${questions.length}</span><span class="pill">${esc(q.topic)}</span></div>
        <div class="progress-dots" style="margin:10px 0 14px">${questions.map((_, k) => `<i class="${k < i ? (answers[k].ok ? 'ok' : 'no') : k === i ? 'cur' : ''}"></i>`).join('')}</div>
        <h2>${esc(q.q)}</h2>
        ${q.type === 'cloze' ? `<form id="clz" class="row" style="flex-wrap:nowrap;margin-top:12px"><input type="text" id="clzv" placeholder="Впишите пропущенное значение" autocomplete="off"><button class="btn primary">Ответить</button></form>` : `<div id="opts" style="margin-top:12px">${q.options.map((o, k) => `<button class="opt" data-k="${k}">${esc(o)}</button>`).join('')}</div>`}
        ${q.author || q.type === 'cloze' ? '<p class="src" style="margin-top:8px">Вопрос добавлен методистом</p>' : ''}
        <div id="fb"></div>
      </div>`;
    const feedback = ok => {
      $('#fb', el).innerHTML = `
        <p style="margin-top:6px"><b style="color:var(${ok ? '--good' : '--bad'})">${ok ? '✓ Верно.' : '✕ Неверно.'}</b> ${esc(q.type === 'cloze' ? 'Правильный ответ: ' + q.answer : q.explain)}</p>
        ${q.source.quote ? `<div class="quote"><b>Из документа «${esc(docTitle(q.source.doc))}»:</b> «${esc(q.source.quote)}» · ${srcLink(q.source.doc, q.source.quote)}</div>` : ''}
        <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn primary" id="nx">${i < questions.length - 1 ? 'Следующий вопрос →' : 'Показать результат'}</button></div>`;
      $('#nx', el).onclick = () => { i++; i < questions.length ? draw() : finish(); };
      $('#nx', el).focus();
    };
    if (q.type === 'cloze') {
      $('#clzv', el).focus();
      $('#clz', el).onsubmit = e => {
        e.preventDefault();
        const norm = s => String(s).toLowerCase().replace(/[\s ]/g, '').replace(',', '.');
        const want = norm(q.answer).match(/[\d.]+/)?.[0];
        const ok = want ? norm($('#clzv', el).value).includes(want) : norm($('#clzv', el).value) === norm(q.answer);
        answers.push({ id: q.id, topic: q.topic || 'Регламенты', ok, q: q.q });
        $('#clzv', el).disabled = true; e.submitter && (e.submitter.disabled = true);
        feedback(ok);
      };
      return;
    }
    $('#opts', el).onclick = e => {
      const b = e.target.closest('.opt'); if (!b || b.disabled) return;
      const k = +b.dataset.k, ok = k === q.correct;
      answers.push({ id: q.id, topic: q.topic, ok, q: q.q });
      el.querySelectorAll('.opt').forEach((o, j) => { o.disabled = true; if (j === q.correct) o.classList.add('ok'); else if (j === k) o.classList.add('no'); });
      feedback(ok);
    };
  };
  const finish = async () => {
    const score = pct(answers.filter(a => a.ok).length, answers.length);
    const topics = {};
    for (const a of answers) { const t = (topics[a.topic] ||= [0, 0]); t[1]++; if (a.ok) t[0]++; }
    const topicPct = Object.fromEntries(Object.entries(topics).map(([k, [a, b]]) => [k, pct(a, b)]));
    const mistakes = answers.filter(a => !a.ok);
    const pass = S.content.meta.passScore;
    if (meta.kind === 'test') { pp(meta.program).test = score; pp(meta.program).topics = topicPct; saveProgress(); }
    if (meta.kind === 'cert') store.set('cert', { score, at: Date.now(), topics: topicPct });
    api('/api/attempt', { user: S.me, program: meta.program, kind: meta.kind, score, topics: topicPct, mistakes: mistakes.map(m => m.id) }).catch(() => {});
    el.innerHTML = `
      <div class="card" style="max-width:720px">
        <div class="row between"><div><div class="score-big">${score}%</div><div class="muted">${answers.filter(a => a.ok).length} из ${answers.length} верно · проходной балл ${pass}%</div></div>
        ${score >= pass ? `<span class="pill good" style="font-size:14px">✓ ${meta.kind === 'cert' ? 'Допуск к консультациям получен' : 'Тест пройден'}</span>` : `<span class="pill bad" style="font-size:14px">✕ Не пройден — повторите темы ниже</span>`}</div>
        <h3 class="sec">По темам</h3>
        ${Object.entries(topicPct).map(([t, v]) => hbar(t, v, pass)).join('')}
        ${mistakes.length ? `<h3 class="sec">Ошибки — к чему вернуться</h3><ul class="points">${mistakes.map(m => { const q = questions.find(x => x.id === m.id); return `<li>${esc(m.q)}<br><span class="src">Источник: ${srcLink(q.source.doc, q.source.quote)}</span></li>`; }).join('')}</ul>` : ''}
        <div class="row" style="margin-top:14px"><button class="btn" id="again">Пройти ещё раз</button>${meta.kind === 'test' ? '<a class="btn primary" href="#programs">К программам</a>' : '<a class="btn primary" href="#me">Мои результаты</a>'}</div>
      </div>`;
    $('#again', el).onclick = () => runQuiz(el, questions, meta);
  };
  draw();
}
function hbar(label, v, thr, tip) {
  return `<div class="hbar" data-tip="${esc(tip || `${label}: ${v}% · проходной ${thr}%`)}"><span>${esc(label)}</span>
    <div class="track"><div class="fill" style="width:${v}%"></div>${thr ? `<div class="thr" style="left:${thr}%"></div>` : ''}</div><span class="val">${v}%</span></div>`;
}

// ---- спросить базу ----
VIEWS.ask = { render(preset) {
  if (preset && !S.chat.some(m => m.q === preset)) setTimeout(() => ask(preset), 0);
  const llm = S.status.llm;
  main(`
    <h1>Спросить базу знаний</h1>
    <p class="muted">Система ищет ответ только в документах застройщика (${S.status.docs} документов, ${S.status.chunks} фрагментов) и показывает, откуда взят каждый факт. Если ответа нет — так и скажет.</p>
    ${llm ? '' : '<div class="notice small">Режим без LLM: ответ собирается дословно из найденных фрагментов. Если подключить модель (YandexGPT, GigaChat или модель в контуре заказчика), ответ будет сформулирован связным текстом по тем же источникам.</div>'}
    <div class="chat sec" id="chat"></div>
    <div class="ask-bar">
      <div class="chips" id="chips" style="margin-bottom:10px">${['Можно ли маткапитал?', 'Какая отделка в Академическом?', 'Сколько стоит кладовая 4,3 м²?', 'Когда сдача второй очереди?', 'Где офис продаж в Тюмени?', 'Действует ли ремонт в подарок?', 'Самое маленькое коммерческое помещение?'].map(q => `<button class="chip">${q}</button>`).join('')}</div>
      <form class="row" id="askf" style="flex-wrap:nowrap"><input type="text" id="q" placeholder="Например: есть ли подземный паркинг в Ритме?" autocomplete="off"><button class="btn primary">Спросить</button></form>
    </div>`);
  drawChat();
  $('#chips').onclick = e => { const c = e.target.closest('.chip'); if (c) ask(c.textContent); };
  $('#askf').onsubmit = e => { e.preventDefault(); const v = $('#q').value.trim(); if (v) { $('#q').value = ''; ask(v); } };
  $('#q').focus();
} };
function drawChat() {
  const el = $('#chat'); if (!el) return;
  el.innerHTML = S.chat.map(m => m.q ? `<div class="msg-q">${esc(m.q)}</div>` : m.pending ? '<div class="msg-a"><div class="card"><span class="typing"><i></i><i></i><i></i></span></div></div>' : `
    <div class="msg-a"><div class="card">
      <div>${esc(m.answer).replace(/\[(\d)\]/g, '<sup><b>[$1]</b></sup>')}</div>
      ${m.warning ? `<p class="small" style="color:var(--bad)">LLM недоступна: ${esc(m.warning)}</p>` : ''}
      ${m.sources?.length ? `<div class="sources">${m.sources.map((s, i) => `<details class="source"><summary><b>[${i + 1}]</b> ${esc(s.docTitle)} → ${esc(s.heading)} <span class="muted">· релевантность ${s.score}</span></summary><pre>${esc(s.text)}</pre><div class="src" style="margin-top:6px">${srcLink(s.doc, s.text.split('\n')[0].slice(0, 80))}</div></details>`).join('')}</div>` : ''}
      <div class="src" style="margin-top:8px">${m.mode === 'llm' ? 'Ответ сформулирован LLM по найденным фрагментам' : 'Ответ собран из фрагментов документов, без генерации'}</div>
    </div></div>`).join('');
  el.lastElementChild?.scrollIntoView({ block: 'end', behavior: 'smooth' });
}
async function ask(q) {
  S.chat.push({ q }, { pending: true }); drawChat();
  try { const r = await api('/api/ask', { q }); S.chat[S.chat.length - 1] = r; }
  catch (e) { S.chat[S.chat.length - 1] = { answer: 'Ошибка: ' + e.message, sources: [] }; }
  drawChat();
}

// ---- тренажёр кейсов ----
VIEWS.trainer = { render(id) {
  if (id) return renderCase($('#main'), allCases().find(c => c.id === id));
  main(`<h1>Тренажёр клиентских ситуаций</h1><p class="muted">Прочитайте ситуацию и ответьте клиенту так, как ответили бы вживую. Система проверит, какие ключевые пункты вы назвали, и покажет эталонный ответ.</p><div id="cl" class="sec"></div>`);
  renderCaseList($('#cl'), allCases());
} };
function renderCaseList(el, cases) {
  const done = store.get('cases', {});
  el.innerHTML = cases.length ? `<div class="grid g2">${cases.map(c => `
    <a class="card prog" href="#case/${c.id}" style="text-decoration:none;color:inherit">
      <div class="row between"><span class="pill">${esc(c.topic)}</span>${done[c.id] != null ? `<span class="pill ${done[c.id] >= 75 ? 'good' : 'warn'}">${done[c.id]}%</span>` : ''}</div>
      <h3 style="margin:0">${esc(c.title)}</h3><div class="muted small">${esc(c.situation)}</div></a>`).join('')}</div>` : '<p class="muted">В этой программе кейсов пока нет.</p>';
}
VIEWS.case = { role: 'manager', parent: 'trainer', render(id) { renderCase($('#main'), allCases().find(c => c.id === id)); } };
function renderCase(el, c) {
  if (!c) return go('trainer');
  el.innerHTML = `
    <a href="#trainer" class="btn ghost">← Все кейсы</a>
    <h1 style="margin-top:6px">${esc(c.title)}</h1>
    <div class="grid g2 sec" style="align-items:start">
      <div class="stack">
        <div class="card"><p class="muted small" style="margin:0 0 4px">Ситуация</p><p>${esc(c.situation)}</p>
          <div class="client"><b>Клиент:</b> «${esc(c.client)}»</div></div>
        <div class="card"><label class="f" for="rep">Ваш ответ клиенту</label><textarea id="rep" placeholder="Ответьте своими словами…"></textarea>
          <div class="row" style="margin-top:10px"><button class="btn primary" id="grade">Проверить ответ</button><button class="btn" id="hint">Подсказка</button></div><div id="hintb"></div></div>
      </div>
      <div id="res"></div>
    </div>`;
  $('#hint').onclick = () => { $('#hintb').innerHTML = `<p class="small muted" style="margin-top:10px">Изучите документ: ${srcLink(c.source.doc)}. Ответ должен закрыть ${c.keyPoints.length} ключевых пункта.</p>`; };
  $('#grade').onclick = async () => {
    const reply = $('#rep').value.trim();
    if (reply.length < 20) { $('#res').innerHTML = '<div class="card"><p class="muted">Напишите развёрнутый ответ — хотя бы пару предложений.</p></div>'; return; }
    $('#grade').disabled = true;
    const r = await api('/api/grade-case', { caseId: c.id, reply });
    $('#grade').disabled = false;
    const done = store.get('cases', {}); done[c.id] = r.score; store.set('cases', done);
    api('/api/attempt', { user: S.me, program: c.program, kind: 'case', score: r.score, topics: { [c.topic]: r.score } }).catch(() => {});
    $('#res').innerHTML = `<div class="card">
      <div class="row between"><div class="score-big">${r.score}%</div><span class="pill ${r.score >= 75 ? 'good' : 'warn'}">${r.score >= 75 ? '✓ Хороший ответ' : '● Есть что добавить'}</span></div>
      <h3 class="sec">Ключевые пункты</h3>
      ${r.points.map(p => `<div class="check"><span class="m ${p.ok ? 'ok' : 'no'}">${p.ok ? '✓' : '✕'}</span><span>${esc(p.point)}</span></div>`).join('')}
      ${r.feedback ? `<h3 class="sec">Комментарий наставника (LLM)</h3><p>${esc(r.feedback)}</p>` : ''}
      <h3 class="sec">Эталонный ответ</h3><div class="tip">${esc(c.model)}</div>
      <p class="src" style="margin-top:10px">Источник: ${srcLink(c.source.doc)}${S.status.llm ? '' : ' · проверка по ключевым словам; с LLM добавится разбор формулировок'}</p></div>`;
  };
}

// ---- аттестация ----
VIEWS.cert = { async render() {
  const C = S.content.certification;
  const drafts = (await api('/api/drafts').catch(() => [])).filter(d => d.status === 'approved').map(d => ({ ...d, topic: d.topic || 'Регламенты' }));
  const added = [...custom(), ...drafts];
  const qs = [...C.questionIds.map(id => allQuestions().find(q => q.id === id)), ...added];
  const last = store.get('cert', null);
  main(`<h1>${esc(C.title)}</h1>
    <p class="muted">${qs.length} вопросов по всем программам${added.length ? `, из них ${added.length} добавил методист` : ''}. Проходной балл — ${C.passScore}%. По результату руководитель принимает решение о допуске к самостоятельным консультациям.</p>
    ${last ? `<div class="notice small">Последняя попытка: ${last.score}% — ${last.score >= C.passScore ? 'допуск получен' : 'не пройдено'}.</div>` : ''}
    <div id="cq" class="sec"><button class="btn primary" id="start">Начать аттестацию</button></div>`);
  $('#start').onclick = () => runQuiz($('#cq'), qs, { program: 'final', kind: 'cert', title: 'Аттестация' });
} };

VIEWS.me = { render() {
  const ps = S.content.programs;
  const cert = store.get('cert', null);
  const cases = store.get('cases', {});
  main(`<h1>Мои результаты</h1>
    <div class="grid g2 sec">
      <div class="card"><h2>Программы</h2>${ps.map(p => { const x = pp(p.id); return `<div style="margin:10px 0"><div class="row between small"><span>${esc(p.title)}</span><span class="muted">тест: ${x.test != null ? x.test + '%' : '—'}</span></div><div class="bar"><i style="width:${programDone(p)}%"></i></div></div>`; }).join('')}</div>
      <div class="card"><h2>Аттестация</h2>${cert ? `<div class="score-big">${cert.score}%</div>${Object.entries(cert.topics).map(([t, v]) => hbar(t, v, S.content.certification.passScore)).join('')}` : '<p class="muted">Ещё не проходили.</p><a class="btn primary" href="#cert">Пройти</a>'}</div>
    </div>
    <div class="card sec"><h2>Кейсы</h2>${Object.keys(cases).length ? allCases().filter(c => cases[c.id] != null).map(c => hbar(c.title, cases[c.id], 75)).join('') : '<p class="muted">Ещё не решали. <a href="#trainer">К тренажёру</a></p>'}</div>
    <p class="sec"><button class="btn" id="reset">Сбросить мой прогресс (для повторного показа)</button></p>`);
  $('#reset').onclick = async () => { ['progress', 'cert', 'cases'].forEach(k => store.set(k, k === 'progress' ? {} : null)); S.progress = {}; await api('/api/reset', {}); S.content = await api('/api/content'); S.dialog = { msgs: [], step: 0, object: 'akad' }; S.chat = []; S.docs = await api('/api/docs'); S.status = await api('/api/status'); route(); };
} };

// ---------- МЕТОДИСТ ----------
function renderDocs(readOnly) {
  const F = store.get('docF', { city: 'all', type: 'all', q: '' });
  const cities = [...new Set(S.docs.map(d => d.city).filter(Boolean))];
  const types = [...new Set(S.docs.map(d => d.type).filter(Boolean))];
  main(`<div class="hero"><div><h1>${readOnly ? 'Документы' : 'База документов'}</h1><p class="muted">${S.docs.length} документов · ${S.status.chunks} фрагментов в поисковом индексе. Версии, доступы и надёжность источника видны по каждому документу.</p></div>${readOnly ? '<a class="btn primary" href="#ask">Спросить базу →</a>' : '<a class="btn primary" href="#upload">+ Загрузить документ</a>'}</div>
    <div class="row sec" style="gap:8px">
      <input type="text" id="dq" placeholder="Поиск по тексту документов" value="${esc(F.q)}" style="max-width:340px">
      <select id="dc" style="max-width:220px"><option value="all">Все города</option>${cities.map(c => `<option ${F.city === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <select id="dt" style="max-width:240px"><option value="all">Все типы</option>${types.map(c => `<option ${F.type === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    </div>
    <div class="card sec scroll-x" id="dtable"></div>
    ${readOnly ? '' : `<div class="card sec"><h2>Проверка поиска</h2><p class="muted small">Какие фрагменты система найдёт по запросу. Тот же поиск работает в «Спросить базу», в подсказках и при генерации материалов.</p>
    <form class="row" id="sf" style="flex-wrap:nowrap"><input type="text" id="sq" placeholder="например: подземный паркинг"><button class="btn">Найти</button></form><div id="sr" class="sources"></div></div>`}`);
  const draw = async () => {
    let hitDocs = null, snippets = {};
    if (F.q.trim()) {
      const r = await api('/api/search?q=' + encodeURIComponent(F.q));
      hitDocs = new Set(r.map(x => x.doc));
      for (const x of r) if (!snippets[x.doc]) snippets[x.doc] = x;
    }
    const list = S.docs.filter(d => (F.city === 'all' || d.city === F.city) && (F.type === 'all' || d.type === F.type) && (!hitDocs || hitDocs.has(d.id)));
    $('#dtable').innerHTML = list.length ? `<table class="tbl"><thead><tr><th style="min-width:260px">Документ</th><th>Тип · город</th><th>Версия</th><th>Доступ</th><th>Источник</th>${readOnly ? '' : '<th></th>'}</tr></thead><tbody>
    ${list.map(d => { const tr = d.trust || 'сайт застройщика'; const ok = !/подтвержд/.test(tr); return `<tr><td><a data-doc="${esc(d.id)}" data-quote="${esc(snippets[d.id]?.text.split('\n')[0].slice(0, 60) || '')}" href="#">${esc(d.title)}</a>${snippets[d.id] ? `<div class="small muted">…${esc(snippets[d.id].heading)}</div>` : ''}</td><td><span class="pill">${esc(d.type || '—')}</span><div class="small muted" style="margin-top:4px">${esc(d.city || '—')}</div></td><td class="small">${esc(d.version || 'v1.0')}<div class="muted">${esc(d.updated || '')}</div></td><td class="small">${esc(d.access || 'Менеджеры')}</td>
    <td><span class="pill ${d.uploaded ? 'acc' : ok ? 'good' : 'warn'}">${d.uploaded ? '● загружен методистом' : ok ? '✓ ' + esc(tr) : '● ' + esc(tr)}</span></td>
    ${readOnly ? '' : `<td>${d.uploaded ? `<button class="btn ghost" data-del="${esc(d.id)}">Удалить</button>` : ''}</td>`}</tr>`; }).join('')}</tbody></table>` : '<p class="muted">Ничего не найдено. Измените фильтры или запрос.</p>';
  };
  let t;
  $('#dq').oninput = e => { F.q = e.target.value; store.set('docF', F); clearTimeout(t); t = setTimeout(draw, 250); };
  $('#dc').onchange = e => { F.city = e.target.value; store.set('docF', F); draw(); };
  $('#dt').onchange = e => { F.type = e.target.value; store.set('docF', F); draw(); };
  draw();
  if (readOnly) return;
  $('#sf').onsubmit = async e => { e.preventDefault(); const r = await api('/api/search?q=' + encodeURIComponent($('#sq').value)); $('#sr').innerHTML = r.length ? r.map(s => `<details class="source"><summary>${esc(s.docTitle)} → ${esc(s.heading)} <span class="muted">· ${s.score}</span></summary><pre>${esc(s.text)}</pre></details>`).join('') : '<p class="muted small">Ничего не найдено.</p>'; };
  $('#main').onclick = async e => { const b = e.target.closest('[data-del]'); if (!b) return; await api('/api/docs/delete', { id: b.dataset.del }); await refresh(); route(); };
}
VIEWS.docs = { render() { renderDocs(false); } };
VIEWS.kb = { render() { renderDocs(true); } };
VIEWS.upload = { render() {
  main(`<h1>Загрузить документ</h1><p class="muted">Документ сразу попадает в поиск, а система готовит из него черновики вопросов. Черновики проверяет методист — без утверждения они не публикуются.</p>
    <div class="grid g2 sec" style="align-items:start">
      <form class="card stack" id="uf">
        <div><label class="f">Название</label><input type="text" id="ut" required placeholder="Регламент бронирования, ред. 11.2026"></div>
        <div class="grid g2"><div><label class="f">Объект</label><select id="up"><option>Академический</option><option>Медный</option><option>Дом на ММС</option><option>Ритм</option><option>Пятнашка</option><option>19/01</option><option>Все проекты</option></select></div>
        <div><label class="f">Тип</label><select id="uy"><option>Регламент</option><option>Паспорт объекта</option><option>Спецификация</option><option>FAQ</option><option>Скрипт</option><option>Нормативка</option></select></div></div>
        <div><label class="f">Текст документа или файл .txt/.md</label><textarea id="ux" style="min-height:200px" placeholder="Вставьте текст…"></textarea>
          <div class="row" style="margin-top:6px"><input type="file" id="uf2" accept=".txt,.md" class="small"><button type="button" class="btn ghost" id="sample">Вставить пример регламента</button></div></div>
        <button class="btn primary" id="ub">Загрузить и проиндексировать</button>
      </form>
      <div id="ur"></div>
    </div>`);
  $('#uf2').onchange = async e => { const f = e.target.files[0]; if (f) { $('#ux').value = await f.text(); if (!$('#ut').value) $('#ut').value = f.name.replace(/\.\w+$/, ''); } };
  $('#sample').onclick = () => {
    $('#ut').value = 'Регламент бронирования квартир, ред. 11.2026'; $('#up').value = 'Все проекты'; $('#uy').value = 'Регламент';
    $('#ux').value = `## Срок брони\nПлатная бронь квартиры действует 14 дней. Бесплатная бронь — 3 дня, только по согласованию с руководителем отдела.\n\n## Стоимость брони\nСтоимость платной брони — 30 000 ₽. Сумма засчитывается в первоначальный взнос при подписании ДДУ.\n\n## Продление\nПродлить бронь можно один раз, не более чем на 7 дней, по заявке менеджера в CRM.\n\n## Отмена\nПри отказе клиента от покупки в течение 3 дней с момента оплаты брони возвращается 100% суммы. После 3 дней возврат не производится.`;
  };
  $('#uf').onsubmit = async e => {
    e.preventDefault(); $('#ub').disabled = true; $('#ur').innerHTML = '<div class="card"><span class="typing"><i></i><i></i><i></i></span> Индексирую и готовлю черновики…</div>';
    try {
      const r = await api('/api/docs', { title: $('#ut').value, project: $('#up').value, type: $('#uy').value, text: $('#ux').value });
      await refresh();
      $('#ur').innerHTML = `<div class="card"><h2>✓ Документ в базе</h2><p>Нарезан на фрагменты (${r.chunks}) и уже доступен в поиске и в «Спросить базу».</p>
        <p>Черновики вопросов: <b>${r.drafts}</b> ${r.mode === 'llm' ? '(сгенерированы LLM)' : '(правила, без LLM: вопросы-пропуски по фактам с числами)'}.</p>
        <div class="row"><a class="btn primary" href="#drafts">Проверить черновики →</a><button class="btn" data-doc="${esc(r.id)}">Открыть документ</button></div></div>`;
    } catch (err) { $('#ur').innerHTML = `<div class="card"><p style="color:var(--bad)">${esc(err.message)}</p></div>`; }
    $('#ub').disabled = false;
  };
} };
VIEWS.drafts = { render() {
  api('/api/drafts').then(ds => {
    main(`<h1>Черновики на проверку</h1><p class="muted">Каждый вопрос привязан к цитате из документа. Методист правит формулировку, утверждает или отклоняет. Публикуются только утверждённые.</p>
      ${ds.length ? `<div class="stack sec">${ds.map(d => `
        <div class="card"><div class="row between"><span class="pill">${esc(d.docTitle)}</span><span class="pill ${d.status === 'approved' ? 'good' : d.status === 'rejected' ? 'bad' : 'warn'}">${{ approved: '✓ утверждён', rejected: '✕ отклонён', draft: '● черновик' }[d.status]}</span></div>
          <label class="f" style="margin-top:10px">Вопрос</label><input type="text" value="${esc(d.q)}" data-q="${d.id}" ${d.status !== 'draft' ? 'disabled' : ''}>
          ${d.type === 'mcq' ? `<ul class="points" style="margin-top:8px">${d.options.map((o, i) => `<li ${i === d.correct ? 'style="color:var(--good);font-weight:600"' : ''}>${esc(o)}</li>`).join('')}</ul>` : `<p class="small" style="margin-top:8px">Правильный ответ: <b>${esc(d.answer)}</b></p>`}
          <div class="quote">«${esc(d.source.quote)}» · ${srcLink(d.source.doc, d.source.quote)}</div>
          ${d.status === 'draft' ? `<div class="row" style="margin-top:10px"><button class="btn primary" data-ap="${d.id}">Утвердить</button><button class="btn" data-rj="${d.id}">Отклонить</button></div>` : ''}
        </div>`).join('')}</div>` : '<div class="card sec"><p class="muted">Черновиков нет. Загрузите документ — система подготовит вопросы.</p><a class="btn primary" href="#upload">Загрузить документ</a></div>'}`);
    $('#main').onclick = async e => {
      const ap = e.target.closest('[data-ap]'), rj = e.target.closest('[data-rj]');
      if (!ap && !rj) return;
      const id = (ap || rj).dataset.ap || (ap || rj).dataset.rj;
      await api('/api/drafts/status', { id, status: ap ? 'approved' : 'rejected', q: $(`[data-q="${id}"]`).value });
      VIEWS.drafts.render();
    };
  });
} };
VIEWS.materials = { render() {
  const ps = S.content.programs;
  const qn = allQuestions().length;
  const NEXT = { draft: ['review', 'Отправить на проверку'], review: ['approved', 'Опубликовать'], approved: ['draft', 'Снять с публикации'] };
  main(`<h1>Курсы и статусы</h1><p class="muted">${ps.length} курса · ${qn} вопросов в банке · ${allCases().length} кейса. Менеджеры видят только опубликованные курсы.</p>
    <div class="card sec scroll-x"><table class="tbl"><thead><tr><th>Курс</th><th>Объект</th><th>Состав</th><th>Статус</th><th>Действие</th><th>Источники</th></tr></thead><tbody>
    ${ps.map(p => { const [c, t] = STATUS[p.status] || STATUS.draft; const [ns, nt] = NEXT[p.status] || NEXT.draft; return `<tr><td><b>${esc(p.title)}</b><div class="small muted">${esc(p.audience)}</div></td><td class="small">${esc(p.place || '')}</td>
    <td class="small">${p.lessons.length} уроков · ${p.cards.length} карточек · ${p.test.questions.length} вопросов · ${(p.cases || []).length} кейсов</td>
    <td><span class="pill ${c}">${t}</span></td><td><button class="btn ${ns === 'approved' ? 'primary' : ''}" data-st="${p.id}" data-to="${ns}">${nt}</button></td>
    <td class="small">${[...new Set(p.lessons.map(l => l.doc))].map(d => srcLink(d)).join('<br>')}</td></tr>`; }).join('')}</tbody></table></div>
    <div class="card sec"><div class="row between"><h2>Банк вопросов по темам</h2><a class="btn" href="#bank">Открыть банк →</a></div>${S.content.topics.map(t => { const n = allQuestions().filter(q => q.topic === t).length; return `<div class="hbar" data-tip="${esc(t)}: ${n} вопросов"><span>${esc(t)}</span><div class="track"><div class="fill" style="width:${Math.min(100, n * 8)}%"></div></div><span class="val">${n}</span></div>`; }).join('')}</div>`);
  $('#main').onclick = async e => {
    const b = e.target.closest('[data-st]'); if (!b) return;
    b.disabled = true;
    await api('/api/course-status', { id: b.dataset.st, status: b.dataset.to });
    S.content = await api('/api/content');
    VIEWS.materials.render();
  };
} };
VIEWS.bank = { render() {
  const F = store.get('bankF', { topic: 'all', q: '' });
  const qs = allQuestions().filter(q => (F.topic === 'all' || q.topic === F.topic) && (!F.q || (q.q + ' ' + q.options.join(' ')).toLowerCase().includes(F.q.toLowerCase())));
  main(`<div class="hero"><div><h1>Банк вопросов</h1><p class="muted">${allQuestions().length} вопросов. У каждого — тема, правильный ответ и цитата из документа. Новые вопросы попадают в итоговую аттестацию.</p></div><button class="btn primary" id="addq">+ Добавить вопрос</button></div>
    <div id="qform"></div>
    <div class="row sec" style="gap:8px"><input type="text" id="bq" placeholder="Поиск по вопросам" value="${esc(F.q)}" style="max-width:340px">
      <select id="bt" style="max-width:260px"><option value="all">Все темы</option>${S.content.topics.map(t => `<option ${F.topic === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
    <div class="stack sec">${qs.map((q, i) => `<div class="card"><div class="row between"><span class="pill">${esc(q.topic)}</span>${q.author ? '<span class="pill acc">● добавлен методистом</span>' : `<span class="small muted">${esc(prog(q.program)?.title || '')}</span>`}</div>
      <h3 style="margin-top:10px">${i + 1}. ${esc(q.q)}</h3>
      <p class="small">Правильный ответ: <b>${esc(q.options[q.correct])}</b> <span class="muted">· варианты: ${q.options.map(esc).join(' / ')}</span></p>
      ${q.source.quote ? `<div class="quote">«${esc(q.source.quote)}» · ${srcLink(q.source.doc, q.source.quote)}</div>` : ''}</div>`).join('') || '<p class="muted">Ничего не найдено.</p>'}</div>`);
  $('#bq').onchange = e => { F.q = e.target.value; store.set('bankF', F); VIEWS.bank.render(); };
  $('#bt').onchange = e => { F.topic = e.target.value; store.set('bankF', F); VIEWS.bank.render(); };
  $('#addq').onclick = () => {
    $('#qform').innerHTML = `<form class="card stack sec" id="nq">
      <div><label class="f">Вопрос</label><input type="text" id="nq-q" required placeholder="Например: сколько машиномест в подземном паркинге ЖК «Ритм»?"></div>
      <div class="grid g2">${[0, 1, 2, 3].map(k => `<div><label class="f"><input type="radio" name="nq-c" value="${k}" ${k === 0 ? 'checked' : ''}> Вариант ${k + 1}${k === 0 ? ' (отметьте правильный)' : ''}</label><input type="text" class="nq-o" ${k < 2 ? 'required' : ''}></div>`).join('')}</div>
      <div class="grid g2"><div><label class="f">Тема</label><select id="nq-t">${S.content.topics.map(t => `<option>${esc(t)}</option>`).join('')}</select></div>
      <div><label class="f">Документ-источник</label><select id="nq-d">${S.docs.map(d => `<option value="${esc(d.id)}">${esc(d.title)}</option>`).join('')}</select></div></div>
      <div><label class="f">Цитата из документа (подтверждает ответ)</label><input type="text" id="nq-quote" placeholder="Скопируйте фразу из документа"></div>
      <div class="row"><button class="btn primary">Сохранить в банк</button><button type="button" class="btn" id="nq-x">Отмена</button><span id="nq-err" class="small" style="color:var(--bad)"></span></div></form>`;
    $('#nq-x').onclick = () => { $('#qform').innerHTML = ''; };
    $('#nq').onsubmit = async e => {
      e.preventDefault();
      const opts = [...document.querySelectorAll('.nq-o')].map(x => x.value.trim());
      const correct = +document.querySelector('[name=nq-c]:checked').value;
      const keep = opts.map((o, k) => [o, k]).filter(([o]) => o);
      try {
        await api('/api/questions', { q: $('#nq-q').value, options: keep.map(x => x[0]), correct: keep.findIndex(x => x[1] === correct), topic: $('#nq-t').value, doc: $('#nq-d').value, quote: $('#nq-quote').value });
        S.content = await api('/api/content');
        VIEWS.bank.render();
      } catch (err) { $('#nq-err').textContent = err.message; }
    };
  };
} };

// ---------- РУКОВОДИТЕЛЬ ----------
async function teamData() {
  const t = await api('/api/team');
  const people = t.people.map(p => ({ ...p }));
  // живой пользователь демо
  const mine = t.live.filter(r => r.user === S.me);
  if (mine.length) {
    const topics = {};
    for (const r of mine) for (const [k, v] of Object.entries(r.topics || {})) topics[k] = v;
    const cert = [...mine].reverse().find(r => r.kind === 'cert');
    const progress = Object.fromEntries(S.content.programs.map(p => [p.id, programDone(p)]));
    people.unshift({ name: S.me, city: 'Екатеринбург', role: 'Новичок', topics, progress, certification: cert ? cert.score : null, attempts: mine.filter(r => r.kind === 'cert').length, lastActive: 'сегодня', me: true });
  }
  return people;
}
const PASS = () => S.content.certification.passScore;
const avg = a => a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length) : 0;
const status = p => p.certification == null ? ['warn', '● Обучается'] : p.certification >= PASS() ? ['good', '✓ Допущен'] : ['bad', '✕ Не сдал'];
function topicAverages(people) {
  return S.content.topics.map(t => ({ t, v: avg(people.map(p => p.topics[t]).filter(v => v != null)) })).sort((a, b) => a.v - b.v);
}
VIEWS.team = { render() {
  teamData().then(people => {
    const certified = people.filter(p => p.certification != null);
    const passed = certified.filter(p => p.certification >= PASS());
    const failed = certified.filter(p => p.certification < PASS());
    const ta = topicAverages(people);
    main(`<h1>Сводка по команде</h1><p class="muted">Отдел продаж · ${people.length} сотрудников · Екатеринбург, Тюмень, Тобольск, Омск</p>
      <div class="grid g4 kpis sec">
        <div class="card kpi"><div class="v">${passed.length}/${people.length}</div><div class="l">Допущены к консультациям</div></div>
        <div class="card kpi"><div class="v">${avg(certified.map(p => p.certification))}%</div><div class="l">Средний балл аттестации</div></div>
        <div class="card kpi"><div class="v">${failed.length}</div><div class="l">Не сдали аттестацию</div></div>
        <div class="card kpi"><div class="v">${people.length - certified.length}</div><div class="l">Ещё обучаются</div></div>
      </div>
      <div class="grid g2 sec" style="align-items:start">
        <div class="card"><div class="row between"><h2>Средний балл по темам</h2><div class="legend"><span><span class="sw" style="background:var(--series)"></span>Средний балл</span><span><span class="sw" style="border-left:2px dashed var(--text-2);border-radius:0;width:2px"></span> Проходной ${PASS()}%</span></div></div>
          <p class="small muted">Отсортировано от слабых тем к сильным</p>
          ${ta.map(x => hbar(x.t, x.v, PASS(), `${x.t}: средний балл команды ${x.v}%. Ниже проходного у ${people.filter(p => p.topics[x.t] < PASS()).length} чел.`)).join('')}
          <div class="notice small sec"><b>Где доучивать:</b> «${esc(ta[0].t)}» (${ta[0].v}%) и «${esc(ta[1].t)}» (${ta[1].v}%). Можно назначить программу всем, кто ниже ${PASS()}%.</div></div>
        <div class="card"><h2>Не прошли и требуют внимания</h2>
          ${failed.length ? `<table class="tbl"><tbody>${failed.map(p => { const w = Object.entries(p.topics).sort((a, b) => a[1] - b[1]).slice(0, 2); return `<tr class="${p.me ? 'me' : ''}"><td><b>${esc(p.name)}</b><div class="small muted">${esc(p.city)} · попыток: ${p.attempts}</div></td><td>${p.certification}%</td><td class="small">слабые темы: ${w.map(x => `${esc(x[0])} (${x[1]}%)`).join(', ')}</td></tr>`; }).join('')}</tbody></table>` : '<p class="muted">Все, кто сдавал, прошли.</p>'}
          <h3 class="sec">Новички в процессе</h3>
          ${people.filter(p => p.certification == null).map(p => { const pr = avg(Object.values(p.progress)); return `<div style="margin:8px 0"><div class="row between small"><span>${esc(p.name)} <span class="muted">· ${esc(p.city)}</span></span><span>${pr}%</span></div><div class="bar"><i style="width:${pr}%"></i></div></div>`; }).join('')}
        </div>
      </div>
      <div class="card sec"><div class="row between"><h2>Карта знаний: сотрудник × тема</h2><a href="#people" class="btn ghost">Таблица →</a></div>${heatmap(people)}</div>`);
  });
} };
function heatColor(v) {
  const ramp = ['#cde2fb', '#b7d3f6', '#9ec5f4', '#86b6ef', '#6da7ec', '#5598e7', '#3987e5', '#2a78d6', '#256abf', '#1c5cab'];
  const i = Math.max(0, Math.min(ramp.length - 1, Math.floor((v - 25) / 7.5)));
  return [ramp[i], i >= 6 ? '#fff' : '#0b0b0b'];
}
function heatmap(people) {
  const T = S.content.topics;
  return `<div class="legend" style="margin-bottom:8px"><span>Балл:</span>${[30, 50, 70, 90].map(v => `<span><span class="sw" style="background:${heatColor(v)[0]}"></span>${v}%</span>`).join('')}<span><span class="sw" style="outline:2px solid var(--bad);outline-offset:-2px;background:#fff"></span>ниже 60% — зона риска</span></div>
  <div class="scroll-x"><table class="heat"><thead><tr><th class="n">Сотрудник</th>${T.map(t => `<th>${esc(t)}</th>`).join('')}</tr></thead><tbody>
  ${people.map(p => `<tr><th class="n" style="${p.me ? 'color:var(--accent);font-weight:700' : ''}">${esc(p.name)}</th>${T.map(t => { const v = p.topics[t]; if (v == null) return '<td style="background:var(--bg);color:var(--muted)">—</td>'; const [bg, fg] = heatColor(v); return `<td class="${v < 60 ? 'low' : ''}" style="background:${bg};color:${fg}" data-tip="${esc(p.name)} · ${esc(t)}: ${v}%">${v}</td>`; }).join('')}</tr>`).join('')}
  </tbody></table></div>`;
}
VIEWS.people = { render() {
  teamData().then(people => {
    const SO = store.get('sort', { k: 'cert', d: -1 });
    const avgProg = p => avg(Object.values(p.progress));
    const KEY = { name: p => p.name, city: p => p.city, prog: avgProg, cert: p => p.certification ?? -1, status: p => status(p)[1] };
    people.sort((a, b) => { const x = KEY[SO.k](a), y = KEY[SO.k](b); return (x > y ? 1 : x < y ? -1 : 0) * SO.d; });
    const th = (k, t) => `<th><button class="sortb ${SO.k === k ? 'on' : ''}" data-sort="${k}">${t} ${SO.k === k ? (SO.d > 0 ? '↑' : '↓') : '↕'}</button></th>`;
    main(`<h1>Сотрудники</h1><p class="muted">Прогресс по программам и статус допуска. Нажмите на заголовок, чтобы отсортировать. Строка «Вы (демо-новичок)» появится после прохождения теста в роли менеджера.</p>
      <div class="card sec scroll-x"><table class="tbl"><thead><tr>${th('name', 'Сотрудник')}${th('city', 'Город')}${S.content.programs.map(p => `<th>${esc(p.title.replace(/^Адаптация: /, ''))}</th>`).join('')}${th('cert', 'Аттестация')}${th('status', 'Статус')}<th>Активность</th></tr></thead><tbody>
      ${people.map(p => { const [c, t] = status(p); return `<tr class="${p.me ? 'me' : ''}"><td><b>${esc(p.name)}</b><div class="small muted">${esc(p.role)}</div></td><td>${esc(p.city)}</td>
        ${S.content.programs.map(pr => `<td style="min-width:90px"><div class="bar" data-tip="${esc(pr.title)}: ${p.progress[pr.id] ?? 0}%"><i style="width:${p.progress[pr.id] ?? 0}%"></i></div><span class="small muted">${p.progress[pr.id] ?? 0}%</span></td>`).join('')}
        <td>${p.certification != null ? p.certification + '%' : '—'}</td><td><span class="pill ${c}">${t}</span></td><td class="small muted">${esc(p.lastActive)}</td></tr>`; }).join('')}
      </tbody></table></div>
      <p class="sec"><button class="btn" id="csv">Выгрузить в CSV</button></p>`);
    $('#csv').onclick = () => {
      const rows = [['Сотрудник', 'Город', 'Роль', ...S.content.programs.map(p => p.title), 'Аттестация', 'Статус'], ...people.map(p => [p.name, p.city, p.role, ...S.content.programs.map(pr => p.progress[pr.id] ?? 0), p.certification ?? '', status(p)[1].slice(2)])];
      const blob = new Blob(['﻿' + rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(';')).join('\n')], { type: 'text/csv' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'otchet-komandy.csv'; a.click();
    };
    $('#main').onclick = e => { const b = e.target.closest('[data-sort]'); if (!b) return; const k = b.dataset.sort; store.set('sort', { k, d: SO.k === k ? -SO.d : (k === 'name' || k === 'city' ? 1 : -1) }); VIEWS.people.render(); };
  });
} };
VIEWS.topics = { render() {
  teamData().then(people => {
    const ta = topicAverages(people);
    const qs = allQuestions();
    main(`<h1>Слабые темы</h1><p class="muted">Какие темы команда знает хуже всего и кто ниже проходного балла.</p>
      <div class="stack sec">${ta.map(x => { const low = people.filter(p => p.topics[x.t] < PASS()); const prg = S.content.programs.filter(p => p.test.questions.some(q => q.topic === x.t)); return `
        <div class="card"><div class="row between"><h2 style="margin:0">${esc(x.t)}</h2><span class="pill ${x.v >= PASS() ? 'good' : 'bad'}">${x.v >= PASS() ? '✓' : '✕'} средний ${x.v}%</span></div>
        ${hbar('Команда', x.v, PASS())}
        <p class="small">${low.length ? `Ниже ${PASS()}%: ${low.map(p => `${esc(p.name)} (${p.topics[x.t]}%)`).join(', ')}` : 'Все выше проходного.'}</p>
        <p class="small muted">Вопросов в банке: ${qs.filter(q => q.topic === x.t).length} · программы: ${prg.map(p => esc(p.title)).join(', ') || '—'}</p>
        ${low.length ? `<button class="btn" data-assign="${esc(x.t)}">Назначить повторное обучение (${low.length})</button>` : ''}</div>`; }).join('')}</div>`);
    $('#main').onclick = e => { const b = e.target.closest('[data-assign]'); if (b) { b.outerHTML = '<span class="pill good">✓ Программа назначена — сотрудники увидят её в кабинете</span>'; } };
  });
} };

// ---------- старт ----------
async function refresh() { [S.docs, S.status] = await Promise.all([api('/api/docs'), api('/api/status')]); renderLlm(); }
function renderLlm() {
  const el = $('#llm');
  el.className = 'llm' + (S.status.llm ? ' on' : '');
  el.textContent = S.status.llm ? `LLM: ${S.status.llm.model}` : 'Без LLM · ответы из документов';
}
(async () => {
  S.content = await api('/api/content');
  await refresh();
  $('#roles').onclick = e => { const b = e.target.closest('button'); if (b) setRole(b.dataset.role); };
  document.querySelectorAll('#roles button').forEach(b => b.classList.toggle('on', b.dataset.role === S.role));
  addEventListener('hashchange', route);
  route();
})();
