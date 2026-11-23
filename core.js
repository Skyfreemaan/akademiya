// Ядро демо: база знаний, поиск, ответы, подсказки, проверка кейсов, черновики вопросов и API.
// Один и тот же код работает в Node (server.js) и в браузере (статическая версия без сервера).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DemoCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- документы ----------
  function parseDoc(name, text) {
    const meta = {};
    let body = text;
    const fm = text.match(/^---\n([\s\S]*?)\n---\n?/);
    if (fm) {
      body = text.slice(fm[0].length);
      for (const l of fm[1].split('\n')) {
        const i = l.indexOf(':');
        if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim();
      }
    }
    meta.id = meta.id || String(name).replace(/\.md$/, '');
    meta.title = meta.title || meta.id;
    return { ...meta, body };
  }
  function chunkDocs(docs) {
    const chunks = [];
    for (const d of docs) {
      for (const p of d.body.split(/\n(?=## )/)) {
        const heading = (p.match(/^## (.+)/) || [])[1] || d.title;
        const text = p.replace(/^## .+\n?/, '').trim();
        if (!text) continue;
        const paras = text.split(/\n(?=- |\d+\. |\| )|\n\n/);
        let buf = '';
        const flush = () => { if (buf.trim()) chunks.push({ id: chunks.length, doc: d.id, docTitle: d.title, heading, text: buf.trim(), source: d.source || '' }); buf = ''; };
        for (const para of paras) { if ((buf + para).length > 900) flush(); buf += (buf ? '\n' : '') + para; }
        flush();
      }
    }
    return chunks;
  }

  // ---------- поиск: BM25 + лёгкий русский стеммер + синонимы ----------
  const ENDINGS = ['ированиями', 'ованиями', 'ениями', 'ировать', 'ования', 'ование', 'остями', 'иями', 'ями', 'ами', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими', 'ией', 'иях', 'ах', 'ях', 'ов', 'ев', 'ей', 'ий', 'ый', 'ой', 'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ом', 'ем', 'ам', 'ям', 'ую', 'юю', 'ть', 'ся', 'сь', 'а', 'я', 'о', 'е', 'ы', 'и', 'у', 'ю', 'ь', 'й'];
  const STOP = new Set('и в во на не что с со как а то все она так его но да ты к у же вы за бы по только ее мне было вот от меня еще нет о из ему теперь когда даже ну вдруг ли если уже или ни быть был него до вас нибудь опять уж вам ведь там потом себя ничего ей может они тут где есть надо ней для мы тебя их чем была сам чтобы без будто чего раз тоже себе под будет ж тогда кто этот того потому этого какой совсем ним здесь этом один почти мой тем нее сейчас были куда зачем всех никогда можно при наконец два об другой хоть после над больше тот через эти нас про всего них какая много разве три эту моя впрочем хорошо свою этой перед иногда лучше чуть том нельзя такой им более всегда конечно всю между это какие каких какое сколько'.split(' '));
  const SYN = [
    [/маткапитал\S*|мск(?![а-я])/g, 'материнский капитал'], [/(?<![а-я])пв(?![а-я])/g, 'первый взнос'], [/(?<![а-я])ддк?у(?![а-я])/g, 'договор участия долевом строительстве'],
    [/машино-?мест\S*|парковк\S*/g, 'паркинг машиномест'], [/кладовк\S*/g, 'кладовая'], [/ремонт\S*/g, 'ремонт отделка'],
    [/(?<![а-я])жк(?![а-я])/g, ''], [/потолк\S*/g, 'потолки'], [/коммерц\S*|нежил\S*/g, 'коммерческие помещения'], [/сдач\S*|сдается|ввод\S*/g, 'сдача'],
    [/рассрочк\S*/g, 'рассрочка'], [/маленьк\S*|минимальн\S*|небольш\S*/g, 'компактное'], [/дорог\S*|крупн\S*/g, 'большое'], [/брон\S*/g, 'бронирование забронировать'], [/акци\S*|скидк\S*/g, 'акции скидки'],
  ];
  function stem(w) {
    if (/^\d/.test(w)) return w;
    for (const e of ENDINGS) if (w.length - e.length >= 3 && w.endsWith(e)) return w.slice(0, -e.length);
    return w;
  }
  function expand(s) { let x = s.toLowerCase().replace(/ё/g, 'е'); for (const [re, rep] of SYN) x = x.replace(re, m => m + ' ' + rep); return x; }
  function tokens(s) {
    return (String(s).toLowerCase().replace(/ё/g, 'е').match(/[a-zа-я0-9]+(?:[.,]\d+)?/g) || [])
      .filter(t => !STOP.has(t) && (t.length > 1 || /\d/.test(t)))
      .map(t => stem(t.replace(',', '.')));
  }
  function buildIndex(chunks) {
    const df = new Map();
    const docs = chunks.map(c => {
      const toks = tokens(c.docTitle + ' ' + c.heading + ' ' + c.text);
      const tf = new Map();
      for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
      for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
      return { tf, len: toks.length };
    });
    const avg = docs.reduce((s, d) => s + d.len, 0) / Math.max(1, docs.length);
    return { df, docs, avg, n: docs.length };
  }
  function createKb(docs) {
    const chunks = chunkDocs(docs);
    const index = buildIndex(chunks);
    function search(q, k = 5) {
      const qt = [...new Set(tokens(expand(q)))];
      const { df, docs: idx, avg, n } = index;
      const res = [];
      idx.forEach((d, i) => {
        let s = 0;
        for (const t of qt) {
          const f = d.tf.get(t);
          if (!f) continue;
          const idf = Math.log(1 + (n - df.get(t) + 0.5) / (df.get(t) + 0.5));
          s += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.len / avg));
        }
        if (s > 0) res.push({ ...chunks[i], score: +s.toFixed(3) });
      });
      return res.sort((a, b) => b.score - a.score).slice(0, k);
    }
    return { docs, chunks, search };
  }

  // ---------- ответ без LLM: лучшие предложения из найденных фрагментов ----------
  function splitSentences(text) {
    return text
      .replace(/(?<![а-яёa-z])(ул|д|г|им|пр|м|руб|тыс|млн|кв)\.\s/gi, '$1\u0001')
      .split(/(?<=[.!?])\s+(?=[А-ЯЁA-Z«\d])|\n/)
      .map(s => s.replace(/^(?:[-|*]\s*|\d+\.\s+)/, '').replace(/\u0001/g, '. ').trim())
      .filter(s => s.length > 12 && !/^\|?\s*-{3}/.test(s));
  }
  const NO_ANSWER = 'В утверждённых документах ответа не нашлось. Уточните вопрос у руководителя или методиста — система не придумывает факты.';
  function extractiveAnswer(q, hits) {
    const qt = new Set(tokens(expand(q)));
    const top = hits[0] ? hits[0].score : 0;
    const cands = [];
    hits.slice(0, 3).filter(h => h.score >= top * 0.6).forEach((h, hi) => {
      const ht = new Set(tokens(h.heading + ' ' + h.docTitle));
      splitSentences(h.text).forEach((s, si) => {
        const st = tokens(s);
        const overlap = st.filter(t => qt.has(t)).length;
        const ctx = [...qt].filter(t => ht.has(t) && !st.includes(t)).length * 0.5;
        if (overlap + ctx) cands.push({ s, ref: hi + 1, score: (overlap + ctx) / Math.sqrt(st.length + 3) + (2 - hi) * 0.25 - si * 0.03 });
      });
    });
    cands.sort((a, b) => b.score - a.score);
    const picked = [];
    for (const c of cands) { if (picked.length >= 3) break; if (!picked.some(p => p.s === c.s)) picked.push(c); }
    if (!picked.length) return NO_ANSWER;
    return picked.map(p => `${p.s.replace(/[.;]?$/, '.')} [${p.ref}]`).join(' ');
  }

  // ---------- кейсы: проверка по ключевым пунктам ----------
  function gradeKeypoints(c, reply) {
    const rt = new Set(tokens(reply));
    const points = c.keyPoints.map(p => {
      const hit = p.keywords.some(kw => {
        const kt = tokens(kw);
        return kt.length && kt.every(t => rt.has(t) || [...rt].some(r => r.startsWith(t) || (t.startsWith(r) && r.length >= 4)));
      });
      return { point: p.text, ok: hit };
    });
    return { score: Math.round(100 * points.filter(p => p.ok).length / points.length), points };
  }

  // ---------- черновики вопросов без LLM: факты с числами → вопросы-пропуски ----------
  function draftFromText(doc) {
    const out = [];
    const sents = doc.body.split(/(?<=[.!?])\s+|\n/).map(s => s.replace(/^[-|*#\d.\s]+(?=\D)/, '').trim()).filter(s => s.length > 25 && s.length < 260);
    for (const s of sents) {
      const m = s.match(/(\d[\d\s]*(?:[.,]\d+)?)\s*(м²|м2|₽|руб|%|мест|машиномест|квартир|этаж|лет|год|детей|учеников|метр|минут|дн[ейя]+|день|недел[ьиюя]+|месяц|раз)/i);
      if (!m) continue;
      out.push({ id: `d${Date.now().toString(36)}${out.length}`, type: 'cloze', q: s.replace(m[1].trim(), '____'), answer: `${m[1].trim()} ${m[2]}`, source: { doc: doc.id, quote: s }, status: 'draft' });
      if (out.length >= 8) break;
    }
    return out;
  }

  // ---------- подсказки в диалоге ----------
  const HINTS = [
    { id: 'price', re: /дорог|дешевл|цен[аеуы]|стоим|бюджет|скидк|не потян/, title: 'Возражение о цене', say: 'Не спорьте с ценой — переведите разговор в ежемесячный платёж и выгоды, которые есть только у нас.', ask: 'Какой ежемесячный платёж для вас комфортен? Посчитаю ипотеку и рассрочку.', query: 'ипотека рассрочка первый взнос платёж цена от' },
    { id: 'terms', re: /сда[чюё]|сдадите|когда засел|заехать|долгостро|достро|срок|переезд/, title: 'Сроки и надёжность', say: 'Назовите срок по очереди и покажите факты стройки: онлайн-камеры, фотоотчёт месяца, проектную декларацию.', ask: 'К какому сроку вам важно заехать?', query: 'сдача очередь ход строительства каркас онлайн-камеры' },
    { id: 'finish', re: /ремонт|отделк|чистов|голые стены|заехать сразу/, title: 'Отделка и ремонт', say: 'Скажите точно, какая отделка в этом объекте. Квартиры с ремонтом есть только в «Доме на ММС».', ask: 'Вы планируете делать ремонт сами или хотите заехать сразу?', query: 'отделка предчистовая ремонт чистовая' },
    { id: 'mortgage', re: /ипотек|ставк|одобр|кредит|банк|первый взнос|маткап|материнск/, title: 'Ипотека и способы оплаты', say: 'Предложите консультацию ипотечного брокера: оформление за 1 день, одобрение выше на 90%. Маткапитал можно использовать.', ask: 'Есть ли у вас первоначальный взнос или материнский капитал?', query: 'ипотека брокер одобрение рассрочка материнский капитал' },
    { id: 'kids', re: /ребен|дет[еий]|школ|сад|садик/, title: 'Семья с детьми', say: 'Начните со школы и детского сада рядом — это главный аргумент района. Дальше — безопасный двор без машин.', ask: 'Сколько лет детям? В какую школу планируете?', query: 'школа детский сад дворы без машин площадки' },
    { id: 'parking', re: /машин|авто|парков|паркинг|машиномест/, title: 'Паркинг', say: 'Предложите машиноместо сразу: формат, цену и приоритет для жителей дома.', ask: 'Нужно одно место или два? Подземный или наземный?', query: 'паркинг машиноместа подземный наземный цена' },
    { id: 'storage', re: /кладов|хранен|велосипед|коляск|шины/, title: 'Кладовая', say: 'Расскажите про кладовые и акцию «Дарим кладовую» — уточните условия по текущему приказу.', ask: 'Что планируете хранить — сезонные вещи, велосипеды?', query: 'кладовые площадь цена дарим кладовую' },
    { id: 'competitor', re: /конкурент|сосед\S* жк|другом жк|другой жк|сравнива|у других|в соседнем/, title: 'Сравнение с конкурентом', say: 'Не критикуйте конкурента. Спросите, что клиенту важно, и покажите 2–3 отличия объекта по фактам.', ask: 'Что для вас главное при выборе — цена, срок, район, планировка?', query: 'преимущества планировки мастер-спальня двор без машин инфраструктура' },
    { id: 'think', re: /подума|посовет|не готов|позже|потом решим|муж|жена|супруг/, title: '«Надо подумать»', say: 'Не дожимайте. Предложите бронь, чтобы закрепить вариант, и договоритесь о следующем шаге с датой.', ask: 'Что вам нужно, чтобы принять решение? Могу отправить подборку и расчёт.', query: 'бронирование забронировать срок предоплата' },
    { id: 'commercial', re: /бизнес|коммерч|аренд|магазин|помещени|инвест/, title: 'Коммерческие помещения', say: 'Уточните формат бизнеса и метраж, назовите подходящие лоты и цену за м².', ask: 'Какой бизнес планируете и какая площадь нужна?', query: 'коммерческие помещения площадь цена отдельный вход' },
  ];
  const WARN = [
    { re: /ремонт в подарок|подар\S* ремонт|ремонт.*подар/, text: 'Акция «Ремонт в подарок» действовала до 31 октября. Не обещайте её клиенту без подтверждения руководителя.', doc: 'faq', quote: 'Ремонт в подарок при покупке квартиры — акция действовала до 31 октября.' },
    { re: /гарантир|точно одобр|100%/, text: 'Не обещайте гарантированное одобрение ипотеки — в регламенте «одобрение выше на 90%».', doc: 'faq', quote: 'одобрение выше на 90%' },
    { re: /ремонт|отделк/, text: 'В «Академическом» отделка предчистовая. Не говорите «с ремонтом».', doc: 'akad-apartments', quote: 'Важно: в «Академическом» отделка предчистовая, а не «с ремонтом».' },
  ];
  function hintCore(kb, text, object, docs) {
    const t = text.toLowerCase().replace(/ё/g, 'е');
    const types = HINTS.filter(h => h.re.test(t)).slice(0, 2);
    const q = [text, object || '', ...types.map(x => x.query)].join(' ');
    const allow = docs && docs.length ? new Set([...docs, 'faq', 'company']) : null;
    const facts = kb.search(q, 30).filter(h => !allow || allow.has(h.doc)).filter((h, i, a) => a.findIndex(x => x.doc === h.doc && x.heading === h.heading) === i).slice(0, 3);
    const factLines = facts.map((h, i) => ({ text: extractiveAnswer(text + ' ' + (types[0] ? types[0].query : ''), [h]).replace(/\s*\[\d\]/g, ''), doc: h.doc, docTitle: h.docTitle, heading: h.heading, ref: i + 1 }))
      .filter(f => f.text !== NO_ANSWER);
    return {
      types: types.map(({ id, title, say, ask }) => ({ id, title, say, ask })),
      facts: factLines, factsRaw: facts,
      warnings: WARN.filter(w => w.re.test(t)).slice(0, 2),
      reply: null,
      fallback: types.length ? null : 'Тип вопроса не распознан. Уточните потребность клиента и посмотрите факты ниже.',
    };
  }

  function slug(s) {
    const map = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя'.split('');
    const lat = ['a', 'b', 'v', 'g', 'd', 'e', 'e', 'zh', 'z', 'i', 'y', 'k', 'l', 'm', 'n', 'o', 'p', 'r', 's', 't', 'u', 'f', 'h', 'c', 'ch', 'sh', 'sch', '', 'y', '', 'e', 'yu', 'ya'];
    return s.toLowerCase().split('').map(ch => { const i = map.indexOf(ch); return i >= 0 ? lat[i] : ch; }).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'doc';
  }

  // ---------- API ----------
  // opts: { baseDocs: [{name, text}], content, seedTeam, store: {get(k, d), set(k, v)}, llm?: {on, chat(messages, maxTokens)} }
  function createApi(opts) {
    const { store } = opts;
    const llm = opts.llm || { on: false };
    let kb;
    function load() {
      const uploaded = store.get('uploaded', []);
      const docs = [
        ...opts.baseDocs.map(d => parseDoc(d.name, d.text)),
        ...uploaded.map(u => ({ ...parseDoc(u.id, u.md), uploaded: true })),
      ];
      kb = createKb(docs);
      return kb;
    }
    load();
    const err = (code, msg) => { const e = new Error(msg); e.status = code; throw e; };

    async function answer(q) {
      const ctx = kb.search(q, 4);
      if (!ctx.length) return { mode: llm.on ? 'llm' : 'extractive', answer: 'В базе знаний нет документов по этому вопросу. Система отвечает только по утверждённым материалам застройщика.', sources: [] };
      if (llm.on) {
        try {
          const fr = ctx.map((h, i) => `[${i + 1}] ${h.docTitle} — ${h.heading}\n${h.text}`).join('\n\n');
          const text = await llm.chat([
            { role: 'system', content: 'Ты помощник менеджера по продажам застройщика. Отвечай кратко и только по фрагментам документов ниже, ставь ссылки [n]. Если ответа во фрагментах нет — так и скажи, ничего не придумывай.' },
            { role: 'user', content: `Фрагменты:\n${fr}\n\nВопрос менеджера: ${q}` },
          ]);
          return { mode: 'llm', answer: text, sources: ctx };
        } catch (e) {
          return { mode: 'extractive', warning: String(e.message || e), answer: extractiveAnswer(q, ctx), sources: ctx };
        }
      }
      return { mode: 'extractive', answer: extractiveAnswer(q, ctx), sources: ctx };
    }
    const contentNow = () => {
      const c = JSON.parse(JSON.stringify(opts.content));
      const st = store.get('courseStatus', {});
      for (const p of c.programs) p.status = st[p.id] || p.status;
      c.customQuestions = store.get('questions', []);
      return c;
    };

    const routes = {
      'GET /api/status': () => ({ llm: llm.on ? { model: llm.model } : null, docs: kb.docs.length, chunks: kb.chunks.length, static: !!opts.static }),
      'GET /api/docs': () => kb.docs.map(({ body, ...m }) => ({ ...m, size: body.length, chunks: kb.chunks.filter(c => c.doc === m.id).length })),
      'GET /api/doc': q => kb.docs.find(x => x.id === q.get('id')) || err(404, 'нет документа'),
      'GET /api/search': q => kb.search(q.get('q') || '', 8),
      'POST /api/ask': (_, b) => answer(String(b.q || '').slice(0, 500)),
      'GET /api/content': () => contentNow(),
      'POST /api/hint': async (_, b) => {
        const h = hintCore(kb, String(b.text || '').slice(0, 600), String(b.object || '').slice(0, 60), Array.isArray(b.docs) ? b.docs.map(String).slice(0, 20) : null);
        if (llm.on && h.factsRaw.length) {
          try {
            h.reply = await llm.chat([
              { role: 'system', content: 'Ты подсказываешь менеджеру по продажам застройщика во время разговора. Предложи 2–3 предложения ответа клиенту, только по фактам ниже, без обещаний сверх них.' },
              { role: 'user', content: `Факты:\n${h.factsRaw.map(f => f.text).join('\n')}\n\nКлиент сказал: ${b.text}` },
            ], 300);
          } catch { /* без LLM */ }
        }
        delete h.factsRaw;
        return h;
      },
      'POST /api/course-status': (_, b) => {
        if (!['approved', 'review', 'draft'].includes(b.status)) err(400, 'неизвестный статус');
        const st = store.get('courseStatus', {});
        st[String(b.id)] = b.status;
        store.set('courseStatus', st);
        return st;
      },
      'POST /api/questions': (_, b) => {
        const q = String(b.q || '').trim();
        const options = (b.options || []).map(o => String(o).trim()).filter(Boolean);
        if (q.length < 10 || options.length < 2 || !(b.correct >= 0 && b.correct < options.length)) err(400, 'Нужны вопрос, минимум 2 варианта и правильный ответ');
        const rec = { id: 'm' + Date.now().toString(36), type: 'mcq', topic: String(b.topic || 'Условия покупки'), q, options, correct: +b.correct, explain: String(b.explain || 'Вопрос добавлен методистом.'), source: { doc: String(b.doc || 'faq'), quote: String(b.quote || '') }, author: 'Методист', createdAt: new Date().toISOString() };
        store.set('questions', [...store.get('questions', []), rec]);
        return rec;
      },
      'POST /api/grade-case': async (_, b) => {
        const c = opts.content.programs.flatMap(p => p.cases || []).find(x => x.id === b.caseId) || err(404, 'нет кейса');
        const reply = String(b.reply || '');
        const r = gradeKeypoints(c, reply);
        r.feedback = null;
        if (llm.on) {
          try {
            r.feedback = await llm.chat([
              { role: 'system', content: 'Ты наставник отдела продаж застройщика. Оцени ответ менеджера клиенту: что хорошо, что упущено, как сказать лучше. 3–5 предложений, по делу. Опирайся только на эталон и ключевые пункты.' },
              { role: 'user', content: `Ситуация: ${c.situation}\nВопрос клиента: ${c.client}\nКлючевые пункты: ${c.keyPoints.map(p => p.text).join('; ')}\nЭталон: ${c.model}\n\nОтвет менеджера: ${reply}` },
            ], 400);
          } catch { /* без комментария */ }
        }
        return r;
      },
      'POST /api/attempt': (_, b) => {
        const rec = { user: String(b.user || 'Гость'), program: b.program, kind: b.kind, score: b.score, topics: b.topics || {}, mistakes: b.mistakes || [], at: new Date().toISOString() };
        store.set('results', [...store.get('results', []), rec]);
        return rec;
      },
      'GET /api/team': () => ({ ...opts.seedTeam, live: store.get('results', []) }),
      'GET /api/drafts': () => store.get('drafts', []),
      'POST /api/drafts/status': (_, b) => {
        const all = store.get('drafts', []);
        const d = all.find(x => x.id === b.id) || err(404, 'нет черновика');
        d.status = b.status === 'approved' ? 'approved' : 'rejected';
        if (b.q) d.q = String(b.q);
        store.set('drafts', all);
        return d;
      },
      'POST /api/docs': async (_, b) => {
        const title = String(b.title || '').trim().slice(0, 120);
        const text = String(b.text || '').trim();
        if (!title || text.length < 50) err(400, 'Нужны название и текст документа (от 50 символов)');
        const id = 'up-' + slug(title) + '-' + Date.now().toString(36).slice(-4);
        const md = `---\nid: ${id}\ntitle: ${title}\nproject: ${String(b.project || 'Не указан').slice(0, 60)}\ntype: ${String(b.type || 'Загружен методистом').slice(0, 60)}\nsource: загружен в демо\nupdated: ${new Date().toISOString().slice(0, 10)}\nversion: v1.0\naccess: Менеджеры\n---\n${/^## /m.test(text) ? text : '## ' + title + '\n' + text}\n`;
        store.set('uploaded', [...store.get('uploaded', []), { id, md }]);
        load();
        const doc = kb.docs.find(d => d.id === id);
        let drafts = [], mode = 'rules';
        if (llm.on && llm.draft) { try { drafts = await llm.draft(doc); mode = 'llm'; } catch { drafts = draftFromText(doc); } } else drafts = draftFromText(doc);
        drafts.forEach(d => { d.docTitle = title; d.createdAt = new Date().toISOString(); });
        store.set('drafts', [...drafts, ...store.get('drafts', [])]);
        return { id, chunks: kb.chunks.filter(c => c.doc === id).length, drafts: drafts.length, mode };
      },
      'POST /api/docs/delete': (_, b) => {
        const up = store.get('uploaded', []);
        if (!up.some(u => u.id === b.id)) err(404, 'Удалять можно только загруженные в демо документы');
        store.set('uploaded', up.filter(u => u.id !== b.id));
        load();
        return { ok: true };
      },
      'POST /api/reset': () => { for (const k of ['results', 'drafts', 'questions', 'courseStatus', 'uploaded']) store.set(k, k === 'courseStatus' ? {} : []); load(); return { ok: true }; },
    };

    // handle('GET', '/api/x?y=1', body) → { status, body }
    async function handle(method, url, body) {
      const u = new URL(url, 'http://local');
      const fn = routes[`${method} ${u.pathname}`];
      if (!fn) return { status: 404, body: { error: 'not found' } };
      try { return { status: 200, body: await fn(u.searchParams, body || {}) }; }
      catch (e) { return { status: e.status || 500, body: { error: String(e.message || e) } }; }
    }
    return { handle, routes, kb: () => kb };
  }

  return { parseDoc, createKb, tokens, expand, search: null, extractiveAnswer, gradeKeypoints, draftFromText, hintCore, createApi, HINTS, WARN };
});
