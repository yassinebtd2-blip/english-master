/* EN master — application d'apprentissage de l'anglais (PWA, sans dépendances) */
(function () {
  'use strict';

  // ---------- Catégories ----------
  const CATS = {
    'words':     { title: '3000 mots', icon: '🔤', file: 'data/words.txt', kind: 'word', desc: 'Les mots anglais les plus utilisés, classés par fréquence, avec traduction et phrase.' },
    'idioms-us': { title: 'Idioms américains', icon: '🗽', file: 'data/idioms-us.txt', kind: 'expr', accent: 'US', desc: 'Les idioms les plus courants aux États-Unis.' },
    'idioms-uk': { title: 'Idioms britanniques', icon: '💂', file: 'data/idioms-uk.txt', kind: 'expr', accent: 'UK', desc: 'Les idioms les plus courants au Royaume-Uni.' },
    'movies-us': { title: 'Expressions US des films', icon: '🎬', file: 'data/movies-us.txt', kind: 'expr', accent: 'US', desc: 'Les expressions américaines qu’on entend sans cesse dans les films américains.' },
    'movies-uk': { title: 'Expressions UK dans les films', icon: '🎞️', file: 'data/movies-uk.txt', kind: 'expr', accent: 'UK', desc: 'Les expressions britanniques qu’on entend dans les films américains (personnages britanniques, etc.).' }
  };
  const LEVEL_SIZE = 500;
  const INTERVALS_DAYS = [0, 0, 1, 3, 7, 16, 35, 90]; // par boîte (Leitner)
  const LEARNED_BOX = 4; // boîte à partir de laquelle un élément est « appris »
  const DAY = 86400000;

  const DATA = {};
  const $app = document.getElementById('app');

  // ---------- Stockage ----------
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { toast('Impossible d’enregistrer la progression sur cet appareil.'); }
    }
  };
  let progress = store.get('enm-progress', {}); // { cat: { id: [box, due] } }
  let stats = store.get('enm-stats', { days: {} }); // { days: { 'YYYY-MM-DD': n } }
  let settings = Object.assign({ accent: 'US', rate: 0.9, session: 20, autoSpeak: true, voiceUS: '', voiceUK: '', speakWhat: 'term', listenFr: true, listenEx: true, listenRepeat: false, listenGap: 2, listenWhich: 'todo' }, store.get('enm-settings', {}));
  const saveProgress = () => store.set('enm-progress', progress);
  const saveStats = () => store.set('enm-stats', stats);
  const saveSettings = () => store.set('enm-settings', settings);

  const todayKey = (d = new Date()) => {
    const z = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate());
  };

  function getRec(cat, id) { return (progress[cat] && progress[cat][id]) || [0, 0]; }
  function setRec(cat, id, box, due) {
    if (!progress[cat]) progress[cat] = {};
    if (box <= 0) delete progress[cat][id]; else progress[cat][id] = [box, due];
    saveProgress();
  }
  function statusOf(cat, id) {
    const b = getRec(cat, id)[0];
    return b === 0 ? 0 : (b >= LEARNED_BOX ? 2 : 1);
  }
  const STATUS_LABEL = ['À apprendre', 'En cours', 'Appris'];

  function grade(cat, id, result) {
    // result: 'again' | 'hard' | 'good' | 'known'
    let box = getRec(cat, id)[0];
    if (result === 'again') box = 1;
    else if (result === 'hard') box = Math.max(1, box);
    else if (result === 'good') box = Math.min(box + 1, INTERVALS_DAYS.length - 1);
    else if (result === 'known') box = 6;
    const wait = result === 'again' ? 60 * 1000 : Math.max(INTERVALS_DAYS[box] * DAY, 10 * 60 * 1000);
    setRec(cat, id, box, Date.now() + wait);
    const k = todayKey();
    stats.days[k] = (stats.days[k] || 0) + 1;
    saveStats();
  }

  function streak() {
    let n = 0;
    const d = new Date();
    if (!stats.days[todayKey(d)]) d.setDate(d.getDate() - 1);
    while (stats.days[todayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  // ---------- Données ----------
  function parse(cat, text) {
    const kind = CATS[cat].kind;
    const out = [];
    const seen = new Set();
    text.split('\n').forEach((line) => {
      line = line.trim();
      if (!line || line.startsWith('#')) return;
      const p = line.split('|').map((s) => s.trim());
      let it;
      if (kind === 'word') it = { term: p[0], pos: p[1] || '', fr: p[2] || '', ex: p[3] || '', exfr: p[4] || '' };
      else it = { term: p[0], fr: p[1] || '', ex: p[2] || '', exfr: p[3] || '' };
      let id = it.term.toLowerCase();
      if (kind === 'word' && it.pos) id += '#' + it.pos;
      if (seen.has(id)) return;
      seen.add(id);
      it.id = id;
      it.rank = out.length + 1;
      it.level = kind === 'word' ? Math.floor(out.length / LEVEL_SIZE) + 1 : 1;
      out.push(it);
    });
    return out;
  }
  async function load(cat) {
    if (DATA[cat]) return DATA[cat];
    const res = await fetch(CATS[cat].file);
    if (!res.ok) throw new Error('Fichier introuvable : ' + CATS[cat].file);
    DATA[cat] = parse(cat, await res.text());
    return DATA[cat];
  }
  const loadAll = () => Promise.all(Object.keys(CATS).map(load));

  function countsFor(cat, items) {
    const c = [0, 0, 0];
    let due = 0;
    const now = Date.now();
    items.forEach((it) => {
      const r = getRec(cat, it.id);
      c[r[0] === 0 ? 0 : (r[0] >= LEARNED_BOX ? 2 : 1)]++;
      if (r[0] > 0 && r[1] <= now) due++;
    });
    return { todo: c[0], learning: c[1], learned: c[2], due, total: items.length };
  }

  // ---------- Voix ----------
  const synth = window.speechSynthesis;
  let voices = [];
  function refreshVoices() { voices = synth ? synth.getVoices().filter((v) => /^en[-_]/i.test(v.lang)) : []; }
  if (synth) { refreshVoices(); synth.onvoiceschanged = refreshVoices; }
  function voicesFor(accent) {
    const want = accent === 'UK' ? /en[-_]GB/i : /en[-_]US/i;
    return voices.filter((v) => want.test(v.lang));
  }
  function pickVoice(accent) {
    const name = accent === 'UK' ? settings.voiceUK : settings.voiceUS;
    const list = voicesFor(accent);
    return list.find((v) => v.name === name)
      || list.find((v) => /natural|neural|premium|enhanced|google/i.test(v.name))
      || list[0] || voices[0] || null;
  }
  function speak(text, accent) {
    if (!synth) { toast('La synthèse vocale n’est pas disponible sur ce navigateur.'); return; }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const acc = accent || settings.accent;
    const v = pickVoice(acc);
    if (v) u.voice = v;
    u.lang = v ? v.lang : (acc === 'UK' ? 'en-GB' : 'en-US');
    u.rate = settings.rate;
    synth.speak(u);
  }
  // L'accent d'une catégorie UK/US prime pour les idioms ; le choix global sert aux mots.
  const accentFor = (cat) => CATS[cat].accent || settings.accent;

  // Lecture avec promesse (pour enchaîner les phrases en mode Écoute)
  function frVoice() {
    const all = synth ? synth.getVoices() : [];
    const fr = all.filter((v) => /^fr[-_]/i.test(v.lang));
    return fr.find((v) => /CA/i.test(v.lang)) || fr.find((v) => /google|natural|neural|premium/i.test(v.name)) || fr[0] || null;
  }
  function speakAsync(text, lang, accent) {
    return new Promise((resolve) => {
      if (!synth) return resolve();
      const u = new SpeechSynthesisUtterance(text);
      if (lang === 'fr') {
        const v = frVoice();
        if (v) u.voice = v;
        u.lang = v ? v.lang : 'fr-CA';
        u.rate = Math.min(1.1, settings.rate + 0.1);
      } else {
        const v = pickVoice(accent || settings.accent);
        if (v) u.voice = v;
        u.lang = v ? v.lang : (accent === 'UK' ? 'en-GB' : 'en-US');
        u.rate = settings.rate;
      }
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      u.onend = finish;
      u.onerror = finish;
      // Sécurité : certains navigateurs n'envoient pas toujours « onend »
      setTimeout(finish, 2000 + text.length * 180 / (u.rate || 1));
      synth.speak(u);
    });
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- Reconnaissance vocale (micro) ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const micSupported = !!SR;
  let activeRec = null;
  function listenOnce(accent) {
    return new Promise((resolve, reject) => {
      if (!SR) return reject(new Error('unsupported'));
      if (activeRec) { try { activeRec.abort(); } catch (e) {} }
      if (synth) synth.cancel();
      const rec = new SR();
      activeRec = rec;
      rec.lang = accent === 'UK' ? 'en-GB' : 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 5;
      rec.continuous = false;
      let got = false;
      rec.onresult = (e) => {
        got = true;
        const alts = [];
        for (let i = 0; i < e.results[0].length; i++) alts.push(e.results[0][i].transcript);
        resolve(alts);
      };
      rec.onerror = (e) => { got = true; reject(new Error(e.error || 'error')); };
      rec.onend = () => { activeRec = null; if (!got) reject(new Error('no-speech')); };
      try { rec.start(); } catch (e) { reject(e); }
    });
  }
  function stopMic() { if (activeRec) { try { activeRec.abort(); } catch (e) {} activeRec = null; } }

  const CONTRACTIONS = { "n't": ' not', "'re": ' are', "'m": ' am', "'ll": ' will', "'ve": ' have', "'d": ' would' };
  function norm(s) {
    s = String(s).toLowerCase().replace(/[’‘`]/g, "'");
    s = s.replace(/\b(can)'t\b/g, 'cannot').replace(/\bwon't\b/g, 'will not');
    s = s.replace(/(n't|'re|'m|'ll|'ve|'d)\b/g, (m) => CONTRACTIONS[m]);
    s = s.replace(/'s\b/g, 's');
    s = s.replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    return s;
  }
  function lev(a, b) {
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }
  // Homophones : la reconnaissance vocale ne peut pas les distinguer, ils comptent comme justes.
  const HOMOPHONES = ('be bee b|to too two 2|for four fore 4|i eye|know no|right write|there their theyre|hear here|see sea c|son sun|by buy bye|one won 1|' +
    'would wood|our hour|new knew|eight ate 8|way weigh|week weak|meet meat|peace piece|sale sail|wait weight|whole hole|road rode|made maid|' +
    'plain plane|tail tale|mail male|flour flower|wear where|which witch|whether weather|steal steel|stair stare|pair pear|night knight|' +
    'break brake|cell sell|die dye|fair fare|heal heel|its its|not knot|pain pane|some sum|tea tee t|threw through|waste waist|your youre|' +
    'you u|are r|why y|why y|oh o|okay ok|ok okay|mr mister|mrs missus|dr doctor|three 3|five 5|six 6|seven 7|nine 9|ten 10|zero 0|' +
    'hundred 100|thousand 1000|million 1000000|dear deer|bear bare|flu flew|sweet suite|board bored|ball bawl|allowed aloud|aunt ant|' +
    'blue blew|cent scent sent|course coarse|hair hare|higher hire|hi high|in inn|knot not|lead led|male mail|morning mourning|role roll|' +
    'rose rows|seen scene|so sew|stationary stationery|weather whether|wood would|whose whos|warn worn|wine whine')
    .split('|').map((g) => g.split(' '));
  function sameSound(a, b) { return HOMOPHONES.some((g) => g.includes(a) && g.includes(b)); }
  function similarity(target, heard) {
    const a = norm(target), b = norm(heard);
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (!a.includes(' ') && !b.includes(' ') && sameSound(a, b)) return 1;
    // un mot seul prononcé dans une courte phrase (« the cat » pour « cat ») compte comme juste
    if (b.split(' ').includes(a) && b.split(' ').length <= 3) return 0.95;
    return 1 - lev(a, b) / Math.max(a.length, b.length);
  }
  function scoreSpeech(target, alts) {
    let best = { score: 0, heard: alts[0] || '' };
    alts.forEach((h) => { const s = similarity(target, h); if (s > best.score) best = { score: s, heard: h }; });
    best.level = best.score >= 0.85 ? 2 : (best.score >= 0.6 ? 1 : 0);
    return best;
  }
  const MIC_ERR = {
    'not-allowed': 'Accès au micro refusé. Autorise le micro pour EN master dans les réglages du navigateur ou du téléphone.',
    'service-not-allowed': 'La reconnaissance vocale n’est pas autorisée sur cet appareil.',
    'no-speech': 'Je n’ai rien entendu. Appuie sur 🎤 et parle juste après.',
    'audio-capture': 'Aucun micro détecté.',
    'network': 'La reconnaissance vocale a besoin d’une connexion internet.',
    'unsupported': 'Ton navigateur ne gère pas la reconnaissance vocale. Utilise Chrome, Edge ou Safari.'
  };
  const micErrMsg = (err) => MIC_ERR[err.message] || 'Le micro n’a pas fonctionné, réessaie.';
  const LEVEL_UI = [
    { cls: 'bad', label: '❌ À refaire' },
    { cls: 'warn', label: '🟡 Presque !' },
    { cls: 'ok', label: '✅ Correct !' }
  ];

  // ---------- Utilitaires d'interface ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const speakBtn = (text, accent, label) =>
    `<button class="speak" type="button" data-say="${esc(text)}" data-accent="${accent || ''}" aria-label="${esc(label || 'Écouter')}">🔊</button>`;

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-say]');
    if (b) { e.stopPropagation(); speak(b.dataset.say, b.dataset.accent || null); }
  });

  // ---------- Thème et accent ----------
  const THEMES = ['auto', 'light', 'dark'];
  const THEME_LABEL = { auto: '🌓 Auto', light: '☀️ Clair', dark: '🌙 Sombre' };
  const themeBtn = document.getElementById('themeBtn');
  const accentBtn = document.getElementById('accentBtn');
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    themeBtn.textContent = THEME_LABEL[t];
    themeBtn.setAttribute('aria-label', 'Thème : ' + THEME_LABEL[t].slice(2) + '. Cliquer pour changer.');
    const dark = t === 'dark' || (t === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelector('meta[name="theme-color"]').setAttribute('content', dark ? '#141012' : '#7F1D1D');
  }
  let theme = store.get('enm-theme', 'auto');
  if (!THEMES.includes(theme)) theme = 'auto';
  applyTheme(theme);
  themeBtn.addEventListener('click', () => {
    theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
    store.set('enm-theme', theme);
    try { localStorage.setItem('enm-theme', theme); } catch (e) {}
    applyTheme(theme);
    toast('Thème : ' + THEME_LABEL[theme].slice(2));
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(theme));

  function applyAccent() {
    accentBtn.textContent = settings.accent === 'UK' ? '🇬🇧 UK' : '🇺🇸 US';
    accentBtn.setAttribute('aria-label', 'Accent de la voix : ' + (settings.accent === 'UK' ? 'britannique' : 'américain') + '. Cliquer pour changer.');
  }
  applyAccent();
  accentBtn.addEventListener('click', () => {
    settings.accent = settings.accent === 'UK' ? 'US' : 'UK';
    saveSettings();
    applyAccent();
    toast(settings.accent === 'UK' ? 'Accent britannique 🇬🇧' : 'Accent américain 🇺🇸');
    speak(settings.accent === 'UK' ? 'Hello, lovely to meet you.' : 'Hi, nice to meet you.');
  });

  // ---------- Installation PWA ----------
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    document.querySelectorAll('.install').forEach((el) => el.classList.add('show'));
  });

  // ---------- Routeur ----------
  const view = { cat: null, mode: 'list', level: 0, filter: 'all', q: '', shown: 60 };
  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '');
    const [path, query] = h.split('?');
    const parts = path.split('/').filter(Boolean);
    const params = new URLSearchParams(query || '');
    return { route: parts[0] || 'dashboard', mode: parts[1] || '', params };
  }
  async function router() {
    const { route, mode, params } = parseHash();
    document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('active', a.dataset.route === route));
    if (synth) synth.cancel();
    stopMic();
    stopListen();
    try {
      if (route === 'dashboard' || !CATS[route]) {
        await loadAll();
        renderDashboard();
      } else {
        await load(route);
        if (view.cat !== route) Object.assign(view, { cat: route, level: 0, filter: 'all', q: '', shown: 60 });
        view.mode = ['list', 'cards', 'quiz', 'speak', 'listen'].includes(mode) ? mode : 'list';
        if (params.has('filter')) view.filter = params.get('filter');
        if (params.has('level')) view.level = parseInt(params.get('level'), 10) || 0;
        renderCategory();
      }
    } catch (err) {
      $app.innerHTML = `<div class="card empty">Erreur de chargement : ${esc(err.message)}<br><br><button class="btn" onclick="location.reload()">Réessayer</button></div>`;
    }
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', router);

  // ---------- Tableau de bord ----------
  function ring(pct) {
    const r = 54, c = 2 * Math.PI * r;
    return `<svg class="ring" viewBox="0 0 130 130" role="img" aria-label="${pct}% appris">
      <circle class="track" cx="65" cy="65" r="${r}" fill="none" stroke-width="12"/>
      <circle class="bar" cx="65" cy="65" r="${r}" fill="none" stroke-width="12" stroke-linecap="round"
        stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct / 100)}" transform="rotate(-90 65 65)"/>
      <text x="65" y="72" text-anchor="middle" font-size="24">${pct}%</text></svg>`;
  }
  function stackBar(c) {
    const p = (n) => c.total ? (n / c.total * 100).toFixed(2) : 0;
    return `<div class="stack" role="img" aria-label="${c.learned} appris, ${c.learning} en cours, ${c.todo} à apprendre">
      <span class="s-ok" style="width:${p(c.learned)}%"></span><span class="s-learn" style="width:${p(c.learning)}%"></span></div>`;
  }
  function activityChart() {
    const days = [];
    const d = new Date();
    d.setDate(d.getDate() - 13);
    for (let i = 0; i < 14; i++) { days.push({ k: todayKey(d), lbl: d.toLocaleDateString('fr-CA', { weekday: 'narrow' }), n: stats.days[todayKey(d)] || 0 }); d.setDate(d.getDate() + 1); }
    const max = Math.max(10, ...days.map((x) => x.n));
    const w = 22, gap = 8, H = 80;
    const bars = days.map((x, i) => {
      const h = Math.round(x.n / max * H);
      return `<rect x="${i * (w + gap)}" y="${H - h}" width="${w}" height="${Math.max(h, 2)}" rx="4" fill="${x.n ? 'var(--gold)' : 'var(--surface-2)'}"><title>${x.k} : ${x.n} révision(s)</title></rect>
        <text x="${i * (w + gap) + w / 2}" y="${H + 16}" text-anchor="middle" font-size="11" fill="var(--muted)">${x.lbl}</text>`;
    }).join('');
    return `<svg viewBox="0 0 ${14 * (w + gap) - gap} ${H + 20}" width="100%" style="max-width:420px" role="img" aria-label="Révisions des 14 derniers jours">${bars}</svg>`;
  }

  function renderDashboard() {
    let total = 0, learned = 0, learning = 0, due = 0;
    const rows = Object.keys(CATS).map((cat) => {
      const c = countsFor(cat, DATA[cat]);
      total += c.total; learned += c.learned; learning += c.learning; due += c.due;
      return { cat, c };
    });
    const pct = total ? Math.round(learned / total * 100) : 0;
    const today = stats.days[todayKey()] || 0;

    const wordLevels = (() => {
      const items = DATA['words'];
      const n = Math.ceil(items.length / LEVEL_SIZE);
      let html = '';
      for (let l = 1; l <= n; l++) {
        const c = countsFor('words', items.filter((it) => it.level === l));
        const p = c.total ? Math.round(c.learned / c.total * 100) : 0;
        html += `<div class="cat-row"><div class="cat-head"><a href="#/words/list?level=${l}">Niveau ${l} · mots ${(l - 1) * LEVEL_SIZE + 1}–${(l - 1) * LEVEL_SIZE + c.total}</a><span class="n">${c.learned}/${c.total} · ${p}%</span></div>${stackBar(c)}</div>`;
      }
      return html;
    })();

    $app.innerHTML = `
      <h1>Bonjour 👋</h1>
      <p class="sub">${today ? `Aujourd’hui : ${today} révision(s). Continue comme ça !` : 'Prêt pour ta séance du jour ?'}</p>

      <div class="card hero">
        ${ring(pct)}
        <div class="hero-text">
          <div style="font-size:20px;font-weight:700">${learned} / ${total} appris</div>
          <div class="sub" style="margin:4px 0 12px">${total - learned - learning} restent à apprendre, ${learning} en cours.</div>
          <div class="cat-actions">
            ${due ? `<a class="btn primary" href="#/${rows.find((r) => r.c.due).cat}/cards">Réviser (${due} à revoir)</a>` : `<a class="btn primary" href="#/words/cards">Commencer une séance</a>`}
            <button class="btn install" type="button" id="installBtn">📲 Installer l’app</button>
          </div>
        </div>
      </div>

      <div class="grid kpis" style="margin-top:12px">
        <div class="card kpi"><div class="v">${learned}</div><div class="l">✅ Appris</div></div>
        <div class="card kpi"><div class="v">${learning}</div><div class="l">⏳ En cours</div></div>
        <div class="card kpi"><div class="v">${due}</div><div class="l">🔁 À réviser maintenant</div></div>
        <div class="card kpi"><div class="v">${streak()} 🔥</div><div class="l">Jours d’affilée</div></div>
      </div>

      <h2>Avancement par catégorie</h2>
      <div class="card">
        <div class="legend"><span><i style="background:var(--ok)"></i>Appris</span><span><i style="background:var(--gold)"></i>En cours</span><span><i style="background:var(--new-bg);border:1px solid var(--border)"></i>À apprendre</span></div>
        ${rows.map(({ cat, c }) => `
          <div class="cat-row">
            <div class="cat-head"><a href="#/${cat}">${CATS[cat].icon} ${CATS[cat].title}</a>
              <span class="n">${c.learned}/${c.total} appris · ${c.total ? Math.round(c.learned / c.total * 100) : 0}%</span></div>
            ${stackBar(c)}
            <div class="cat-actions">
              <a class="btn small primary" href="#/${cat}/cards">Étudier</a>
              <a class="btn small" href="#/${cat}/quiz">Quiz</a>
              <a class="btn small" href="#/${cat}/speak">🎤 Parler</a>
              <a class="btn small" href="#/${cat}/listen">🎧 Écoute</a>
              <a class="btn small" href="#/${cat}/list?filter=todo">Reste à apprendre (${c.todo})</a>
              ${c.due ? `<a class="btn small warn" href="#/${cat}/cards">${c.due} à revoir</a>` : ''}
            </div>
          </div>`).join('')}
      </div>

      <h2>3000 mots par niveau</h2>
      <div class="card">${wordLevels}</div>

      <h2>Activité des 14 derniers jours</h2>
      <div class="card">${activityChart()}</div>

      <h2>Réglages</h2>
      <div class="card settings">
        <div class="setting"><label for="sRate">Vitesse de la voix<span class="desc">Plus lent pour bien entendre chaque son.</span></label>
          <span><input id="sRate" type="range" min="0.5" max="1.3" step="0.1" value="${settings.rate}"> <b id="sRateV">${settings.rate}×</b></span></div>
        <div class="setting"><label for="sVoiceUS">Voix américaine 🇺🇸</label><select id="sVoiceUS"></select></div>
        <div class="setting"><label for="sVoiceUK">Voix britannique 🇬🇧</label><select id="sVoiceUK"></select></div>
        <div class="setting"><label for="sAuto">Prononcer automatiquement<span class="desc">Lit le mot quand une carte s’affiche.</span></label>
          <input id="sAuto" type="checkbox" ${settings.autoSpeak ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--brand)"></div>
        <div class="setting"><label for="sSession">Taille d’une séance</label>
          <select id="sSession">${[10, 20, 30, 50].map((n) => `<option ${n === settings.session ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <div class="setting"><label>Sauvegarde de la progression<span class="desc">La progression est stockée sur cet appareil. Exporte-la pour la transférer.</span></label>
          <span class="cat-actions"><button class="btn small" id="exportBtn">⬇️ Exporter</button><button class="btn small" id="importBtn">⬆️ Importer</button><button class="btn small bad" id="resetBtn">Réinitialiser</button></span></div>
        <input type="file" id="importFile" accept="application/json" hidden>
      </div>
    `;
    if (deferredPrompt) document.getElementById('installBtn').classList.add('show');
    bindSettings();
  }

  function fillVoiceSelect(sel, accent) {
    const list = voicesFor(accent);
    const current = pickVoice(accent);
    sel.innerHTML = list.length
      ? list.map((v) => `<option ${current && v.name === current.name ? 'selected' : ''}>${esc(v.name)}</option>`).join('')
      : '<option value="">Voix par défaut</option>';
  }
  function bindSettings() {
    const rate = document.getElementById('sRate');
    rate.addEventListener('input', () => { settings.rate = parseFloat(rate.value); document.getElementById('sRateV').textContent = settings.rate + '×'; saveSettings(); });
    rate.addEventListener('change', () => speak('This is how fast I speak.'));
    const vUS = document.getElementById('sVoiceUS'), vUK = document.getElementById('sVoiceUK');
    const fill = () => { fillVoiceSelect(vUS, 'US'); fillVoiceSelect(vUK, 'UK'); };
    fill();
    if (synth) synth.addEventListener && synth.addEventListener('voiceschanged', fill);
    vUS.addEventListener('change', () => { settings.voiceUS = vUS.value; saveSettings(); speak('Hello! This is my American voice.', 'US'); });
    vUK.addEventListener('change', () => { settings.voiceUK = vUK.value; saveSettings(); speak('Hello! This is my British voice.', 'UK'); });
    document.getElementById('sAuto').addEventListener('change', (e) => { settings.autoSpeak = e.target.checked; saveSettings(); });
    document.getElementById('sSession').addEventListener('change', (e) => { settings.session = parseInt(e.target.value, 10); saveSettings(); });
    document.getElementById('exportBtn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ app: 'en-master', version: 1, date: new Date().toISOString(), progress, stats, settings }, null, 1)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'en-master-progression-' + todayKey() + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    const file = document.getElementById('importFile');
    document.getElementById('importBtn').addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      try {
        const data = JSON.parse(await file.files[0].text());
        if (data.app !== 'en-master' || typeof data.progress !== 'object') throw new Error();
        if (!confirm('Remplacer la progression de cet appareil par celle du fichier ?')) return;
        progress = data.progress; stats = data.stats || { days: {} };
        saveProgress(); saveStats();
        toast('Progression importée ✅');
        renderDashboard();
      } catch (e) { toast('Fichier non reconnu.'); }
    });
    document.getElementById('resetBtn').addEventListener('click', () => {
      if (!confirm('Effacer toute ta progression ? Cette action est définitive.')) return;
      progress = {}; stats = { days: {} };
      saveProgress(); saveStats();
      renderDashboard();
      toast('Progression réinitialisée.');
    });
    const ib = document.getElementById('installBtn');
    ib.addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      ib.classList.remove('show');
    });
  }

  // ---------- Vue catégorie ----------
  function scopedItems() {
    let items = DATA[view.cat];
    if (view.level) items = items.filter((it) => it.level === view.level);
    return items;
  }
  function filteredItems() {
    let items = scopedItems();
    const f = { todo: 0, learning: 1, learned: 2 }[view.filter];
    if (f !== undefined) items = items.filter((it) => statusOf(view.cat, it.id) === f);
    if (view.q) {
      const q = view.q.toLowerCase();
      items = items.filter((it) => (it.term + ' ' + it.fr + ' ' + it.ex).toLowerCase().includes(q));
    }
    return items;
  }

  function renderCategory() {
    const cat = view.cat, def = CATS[cat];
    const all = DATA[cat];
    const c = countsFor(cat, scopedItems());
    let levelsHtml = '';
    if (def.kind === 'word') {
      const n = Math.ceil(all.length / LEVEL_SIZE);
      levelsHtml = `<div class="levels" role="group" aria-label="Niveau"><button data-level="0" class="${view.level === 0 ? 'on' : ''}">Tous</button>`;
      for (let l = 1; l <= n; l++) {
        const lc = countsFor(cat, all.filter((it) => it.level === l));
        levelsHtml += `<button data-level="${l}" class="${view.level === l ? 'on' : ''}">Niveau ${l}<span class="pct">${Math.round(lc.learned / lc.total * 100)}%</span></button>`;
      }
      levelsHtml += '</div>';
    }
    $app.innerHTML = `
      <h1>${def.icon} ${def.title}</h1>
      <p class="sub">${def.desc} ${def.accent ? `Voix : ${def.accent === 'UK' ? '🇬🇧 britannique' : '🇺🇸 américaine'}.` : ''}</p>
      ${levelsHtml}
      <div class="toolbar">
        <div class="seg modes" role="tablist" aria-label="Mode">
          <button data-mode="list" class="${view.mode === 'list' ? 'on' : ''}">📋 Liste</button>
          <button data-mode="cards" class="${view.mode === 'cards' ? 'on' : ''}">🃏 Cartes</button>
          <button data-mode="quiz" class="${view.mode === 'quiz' ? 'on' : ''}">✅ Quiz</button>
          <button data-mode="speak" class="${view.mode === 'speak' ? 'on' : ''}">🎤 Parler</button>
          <button data-mode="listen" class="${view.mode === 'listen' ? 'on' : ''}">🎧 Écoute</button>
        </div>
        <span class="sub" style="margin:0">${c.learned} appris · ${c.learning} en cours · ${c.todo} à apprendre${c.due ? ` · <b>${c.due} à revoir</b>` : ''}</span>
      </div>
      <div id="pane"></div>`;
    $app.querySelectorAll('[data-level]').forEach((b) => b.addEventListener('click', () => {
      view.level = parseInt(b.dataset.level, 10); view.shown = 60; renderCategory();
    }));
    $app.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
      location.hash = '#/' + cat + '/' + b.dataset.mode;
    }));
    const pane = document.getElementById('pane');
    if (view.mode === 'list') renderList(pane);
    else if (view.mode === 'cards') startSession(pane, 'cards');
    else if (view.mode === 'quiz') startSession(pane, 'quiz');
    else if (view.mode === 'speak') startSession(pane, 'speak');
    else renderListen(pane);
  }

  // ----- Liste -----
  function itemHtml(it) {
    const cat = view.cat, acc = accentFor(cat), st = statusOf(cat, it.id);
    return `<div class="card item">
      ${speakBtn(it.term, acc, 'Écouter ' + it.term)}
      <div class="main">
        <div class="term">${CATS[cat].kind === 'word' ? `<span class="pos">#${it.rank}</span> ` : ''}${esc(it.term)}${it.pos ? `<span class="pos">${esc(it.pos)}</span>` : ''}</div>
        <div class="fr">${esc(it.fr)}</div>
        ${it.ex ? `<div class="ex">${esc(it.ex)} ${speakBtn(it.ex, acc, 'Écouter la phrase').replace('class="speak"', 'class="speak" style="width:26px;height:26px;font-size:12px;vertical-align:middle"')}</div><div class="exfr">${esc(it.exfr)}</div>` : ''}
      </div>
      <div class="item-side"><button class="badge b${st}" data-toggle="${esc(it.id)}" title="Changer le statut">${STATUS_LABEL[st]}</button></div>
    </div>`;
  }
  function renderList(pane) {
    const items = filteredItems();
    pane.innerHTML = `
      <div class="toolbar">
        <input type="search" id="q" placeholder="Rechercher (anglais ou français)…" value="${esc(view.q)}" aria-label="Rechercher">
        <select id="filter" aria-label="Filtrer par statut">
          <option value="all">Tous (${scopedItems().length})</option>
          <option value="todo">À apprendre</option>
          <option value="learning">En cours</option>
          <option value="learned">Appris</option>
        </select>
      </div>
      <div class="list" id="list">${items.length ? items.slice(0, view.shown).map(itemHtml).join('') : '<div class="empty">Aucun élément ici. 🎉</div>'}</div>
      ${items.length > view.shown ? `<div class="more"><button class="btn" id="moreBtn">Afficher plus (${items.length - view.shown} restants)</button></div>` : ''}
      <p class="sub" style="margin-top:14px;font-size:13px">Astuce : touche l’étiquette de statut pour marquer un élément comme « Appris » si tu le connais déjà.</p>`;
    pane.querySelector('#filter').value = view.filter;
    pane.querySelector('#filter').addEventListener('change', (e) => { view.filter = e.target.value; view.shown = 60; renderList(pane); });
    const q = pane.querySelector('#q');
    q.addEventListener('input', () => {
      clearTimeout(renderList._t);
      renderList._t = setTimeout(() => { view.q = q.value.trim(); view.shown = 60; renderList(pane); const nq = pane.querySelector('#q'); nq.focus(); nq.setSelectionRange(nq.value.length, nq.value.length); }, 250);
    });
    const more = pane.querySelector('#moreBtn');
    if (more) more.addEventListener('click', () => { view.shown += 120; renderList(pane); });
    pane.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.toggle, st = statusOf(view.cat, id);
      if (st === 2) setRec(view.cat, id, 0, 0);
      else grade(view.cat, id, 'known');
      const ns = statusOf(view.cat, id);
      b.className = 'badge b' + ns;
      b.textContent = STATUS_LABEL[ns];
      toast(ns === 2 ? 'Marqué comme appris ✅' : 'Remis à apprendre');
    }));
  }

  // ----- Séance (cartes ou quiz) -----
  function buildSession() {
    const cat = view.cat, now = Date.now();
    const items = scopedItems();
    const due = items.filter((it) => { const r = getRec(cat, it.id); return r[0] > 0 && r[1] <= now; })
      .sort((a, b) => getRec(cat, a.id)[1] - getRec(cat, b.id)[1]);
    const fresh = items.filter((it) => getRec(cat, it.id)[0] === 0);
    const n = settings.session;
    let queue = due.slice(0, n);
    if (queue.length < n) queue = queue.concat(fresh.slice(0, n - queue.length));
    if (!queue.length) {
      // Tout est appris ou planifié : on propose les éléments en cours les plus proches de leur échéance.
      queue = items.filter((it) => statusOf(cat, it.id) === 1).sort((a, b) => getRec(cat, a.id)[1] - getRec(cat, b.id)[1]).slice(0, n);
    }
    return { queue: CATS[cat].kind === 'word' ? queue : shuffle(queue), i: 0, ok: 0, again: [] };
  }

  function startSession(pane, mode) {
    const s = buildSession();
    if (!s.queue.length) {
      pane.innerHTML = `<div class="card done"><div class="big">🏆</div><h2>Tout est appris ici !</h2><p class="sub">Choisis un autre niveau ou une autre catégorie.</p><a class="btn primary" href="#/dashboard">Tableau de bord</a></div>`;
      return;
    }
    ({ cards: showCard, quiz: showQuiz, speak: showSpeak })[mode](pane, s);
  }

  function meta(s) {
    const total = s.queue.length;
    return `<div class="study-meta"><span>${Math.min(s.i + 1, total)} / ${total}</span><span>✅ ${s.ok}</span></div>
      <div class="progress-line"><span style="width:${s.i / total * 100}%"></span></div>`;
  }
  function finish(pane, s, mode) {
    const total = s.queue.length;
    pane.innerHTML = `<div class="study"><div class="card done">
      <div class="big">${s.ok / total >= .8 ? '🎉' : '💪'}</div>
      <h2>Séance terminée</h2>
      <p class="sub">${s.ok} / ${total} réussis. Les éléments ratés reviendront plus souvent.</p>
      <div class="cat-actions" style="justify-content:center">
        <button class="btn primary" id="againBtn">Nouvelle séance</button>
        <a class="btn" href="#/dashboard">Tableau de bord</a>
      </div></div></div>`;
    pane.querySelector('#againBtn').addEventListener('click', () => startSession(pane, mode));
  }

  function showCard(pane, s) {
    if (s.i >= s.queue.length) return finish(pane, s, 'cards');
    const it = s.queue[s.i], cat = view.cat, acc = accentFor(cat);
    const st = statusOf(cat, it.id);
    pane.innerHTML = `<div class="study">${meta(s)}
      <div class="card flash" id="flash" tabindex="0" role="button" aria-label="Retourner la carte">
        <span class="badge b${st}">${st === 0 ? 'Nouveau' : STATUS_LABEL[st]}</span>
        <div class="row"><div class="big">${esc(it.term)}</div>${speakBtn(it.term, acc)}${micSupported ? '<button class="speak mic" type="button" id="cardMic" aria-label="Prononcer au micro">🎤</button>' : ''}</div>
        ${it.pos ? `<div class="hint">${esc(it.pos)}</div>` : ''}
        <div class="mic-res" id="micRes"></div>
        <div class="hint" id="tap">Touche la carte (ou Espace) pour voir la réponse</div>
        <div class="answer" id="ans" hidden>
          <div class="fr">${esc(it.fr)}</div>
          ${it.ex ? `<div class="ex row">${esc(it.ex)} ${speakBtn(it.ex, acc, 'Écouter la phrase')}</div><div class="exfr">${esc(it.exfr)}</div>` : ''}
        </div>
      </div>
      <div class="grade" id="grade" hidden>
        <button class="btn bad" data-g="again">À revoir<small>raté</small></button>
        <button class="btn warn" data-g="hard">Difficile<small>bientôt</small></button>
        <button class="btn ok" data-g="good">Je sais<small>plus tard</small></button>
      </div>
      <div style="text-align:center;margin-top:10px"><button class="btn small" id="knownBtn">Je le connais déjà → Appris</button></div>
    </div>`;
    if (settings.autoSpeak) setTimeout(() => speak(it.term, acc), 150);
    const flash = pane.querySelector('#flash');
    const reveal = () => {
      if (!pane.querySelector('#ans').hidden) return;
      pane.querySelector('#ans').hidden = false;
      pane.querySelector('#grade').hidden = false;
      pane.querySelector('#tap').hidden = true;
      if (settings.autoSpeak && it.ex) setTimeout(() => speak(it.ex, acc), 200);
    };
    flash.addEventListener('click', reveal);
    const cardMic = pane.querySelector('#cardMic');
    if (cardMic) cardMic.addEventListener('click', (e) => { e.stopPropagation(); micTry(it.term, acc, cardMic, pane.querySelector('#micRes')); });
    const next = (g) => {
      grade(cat, it.id, g);
      if (g === 'good' || g === 'known') s.ok++;
      else if (g === 'again' && !s.again.includes(it.id)) { s.again.push(it.id); s.queue.push(it); }
      s.i++;
      showCard(pane, s);
    };
    pane.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => next(b.dataset.g)));
    pane.querySelector('#knownBtn').addEventListener('click', () => next('known'));
    keyHandler = (e) => {
      if (e.target.matches('input, select, textarea')) return;
      if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); reveal(); }
      else if (!pane.querySelector('#grade').hidden && ['1', '2', '3'].includes(e.key)) next(['again', 'hard', 'good'][+e.key - 1]);
    };
  }

  function showQuiz(pane, s) {
    if (s.i >= s.queue.length) return finish(pane, s, 'quiz');
    const it = s.queue[s.i], cat = view.cat, acc = accentFor(cat);
    const pool = scopedItems().length >= 4 ? scopedItems() : DATA[cat];
    const others = shuffle(pool.filter((x) => x.id !== it.id && x.fr !== it.fr)).slice(0, 3);
    const choices = shuffle([it, ...others]);
    pane.innerHTML = `<div class="study">${meta(s)}
      <div class="card quiz-q">
        <div class="sub" style="margin:0 0 6px">Quelle est la traduction ?</div>
        <div class="row" style="display:flex;gap:8px;justify-content:center;align-items:center"><div class="big">${esc(it.term)}</div>${speakBtn(it.term, acc)}</div>
        ${it.pos ? `<div class="sub" style="margin:4px 0 0">${esc(it.pos)}</div>` : ''}
      </div>
      <div class="choices">${choices.map((c, i) => `<button class="choice" data-id="${esc(c.id)}">${i + 1}. ${esc(c.fr)}</button>`).join('')}</div>
      <div class="feedback" id="fb"></div>
    </div>`;
    if (settings.autoSpeak) setTimeout(() => speak(it.term, acc), 150);
    let answered = false;
    const answer = (btn) => {
      if (answered) return;
      answered = true;
      const ok = btn.dataset.id === it.id;
      pane.querySelectorAll('.choice').forEach((b) => { if (b.dataset.id === it.id) b.classList.add('right'); });
      if (!ok) btn.classList.add('wrong');
      grade(cat, it.id, ok ? 'good' : 'again');
      if (ok) s.ok++;
      pane.querySelector('#fb').innerHTML = `<div class="card">
        <div><b>${ok ? '✅ Bravo !' : '❌ Pas tout à fait.'}</b> ${esc(it.term)} = <b>${esc(it.fr)}</b></div>
        ${it.ex ? `<div class="ex" style="margin-top:6px">${esc(it.ex)} ${speakBtn(it.ex, acc, 'Écouter la phrase')}</div><div class="exfr" style="color:var(--muted);font-style:italic;font-size:14px">${esc(it.exfr)}</div>` : ''}
        <div style="text-align:right;margin-top:10px"><button class="btn primary" id="nextBtn">Suivant →</button></div></div>`;
      const nb = pane.querySelector('#nextBtn');
      nb.focus();
      nb.addEventListener('click', () => { s.i++; showQuiz(pane, s); });
    };
    pane.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => answer(b)));
    keyHandler = (e) => {
      if (e.target.matches('input, select, textarea')) return;
      if (!answered && ['1', '2', '3', '4'].includes(e.key)) { const b = pane.querySelectorAll('.choice')[+e.key - 1]; if (b) answer(b); }
    };
  }

  // ----- Micro : un essai de prononciation -----
  async function micTry(target, acc, btn, resEl) {
    if (!micSupported) { resEl.innerHTML = `<span class="mic-msg">${esc(MIC_ERR.unsupported)}</span>`; return null; }
    if (btn.classList.contains('rec')) { stopMic(); return null; }
    btn.classList.add('rec');
    resEl.innerHTML = '<span class="mic-msg listening">🎙️ Parle maintenant…</span>';
    try {
      const alts = await listenOnce(acc);
      const r = scoreSpeech(target, alts);
      const ui = LEVEL_UI[r.level];
      resEl.innerHTML = `<span class="pill ${ui.cls}">${ui.label}</span> <span class="heard">J’ai entendu : « ${esc(r.heard)} »</span>`;
      return r;
    } catch (err) {
      if (err.message !== 'aborted') resEl.innerHTML = `<span class="mic-msg">${esc(micErrMsg(err))}</span>`;
      else resEl.innerHTML = '';
      return null;
    } finally {
      btn.classList.remove('rec');
    }
  }

  // ----- Mode Parler -----
  function showSpeak(pane, s) {
    if (s.i >= s.queue.length) return finish(pane, s, 'speak');
    if (!micSupported) {
      pane.innerHTML = `<div class="study"><div class="card done"><div class="big">🎤</div>
        <h2>Micro non disponible</h2><p class="sub">${esc(MIC_ERR.unsupported)}</p>
        <a class="btn primary" href="#/${view.cat}/cards">Utiliser les cartes</a></div></div>`;
      return;
    }
    const it = s.queue[s.i], cat = view.cat, acc = accentFor(cat);
    const useEx = settings.speakWhat === 'ex' && it.ex;
    const target = useEx ? it.ex : it.term;
    let best = -1, tries = 0;
    pane.innerHTML = `<div class="study">${meta(s)}
      <div class="seg small-seg" role="group" aria-label="Que prononcer">
        <button data-what="term" class="${settings.speakWhat !== 'ex' ? 'on' : ''}">${CATS[cat].kind === 'word' ? 'Le mot' : 'L’expression'}</button>
        <button data-what="ex" class="${settings.speakWhat === 'ex' ? 'on' : ''}">La phrase</button>
      </div>
      <div class="card speak-card">
        <div class="hint">Écoute 🔊 puis répète 🎤</div>
        <div class="row"><div class="${useEx ? 'mid' : 'big'}">${esc(target)}</div>${speakBtn(target, acc)}</div>
        <div class="fr-hint">${esc(useEx ? it.exfr : it.fr)}</div>
        <button class="mic-big" type="button" id="bigMic" aria-label="Appuyer et parler">🎤</button>
        <div class="mic-res" id="micRes"><span class="mic-msg">Appuie sur le micro et prononce ${useEx ? 'la phrase' : (CATS[cat].kind === 'word' ? 'le mot' : 'l’expression')}.</span></div>
        <div class="tries" id="tries"></div>
      </div>
      <div class="cat-actions" style="justify-content:space-between;margin-top:12px">
        <button class="btn" id="skipBtn">Passer</button>
        <button class="btn primary" id="nextBtn" disabled>Suivant →</button>
      </div>
    </div>`;
    if (settings.autoSpeak) setTimeout(() => speak(target, acc), 150);
    const mic = pane.querySelector('#bigMic'), res = pane.querySelector('#micRes'), nextBtn = pane.querySelector('#nextBtn');
    const attempt = async () => {
      const r = await micTry(target, acc, mic, res);
      if (!r) return;
      tries++;
      best = Math.max(best, r.level);
      nextBtn.disabled = false;
      pane.querySelector('#tries').textContent = tries > 1 ? `${tries} essais` : '';
      if (r.level === 2) { nextBtn.focus(); }
    };
    mic.addEventListener('click', attempt);
    pane.querySelectorAll('[data-what]').forEach((b) => b.addEventListener('click', () => {
      settings.speakWhat = b.dataset.what; saveSettings(); stopMic(); showSpeak(pane, s);
    }));
    pane.querySelector('#skipBtn').addEventListener('click', () => { stopMic(); s.i++; showSpeak(pane, s); });
    nextBtn.addEventListener('click', () => {
      stopMic();
      const g = ['again', 'hard', 'good'][best];
      grade(cat, it.id, g);
      if (g === 'good') s.ok++;
      else if (g === 'again' && !s.again.includes(it.id)) { s.again.push(it.id); s.queue.push(it); }
      s.i++;
      showSpeak(pane, s);
    });
    keyHandler = (e) => {
      if (e.target.matches('input, select, textarea')) return;
      if (e.code === 'Space' || e.key === 'm') { e.preventDefault(); attempt(); }
      else if (e.key === 'Enter' && !nextBtn.disabled) { e.preventDefault(); nextBtn.click(); }
    };
  }

  // ----- Mode Écoute mains libres -----
  const listenState = { token: 0, playing: false, idx: 0, items: [], wake: null };
  function stopListen() {
    listenState.token++;
    listenState.playing = false;
    if (synth) synth.cancel();
    if (listenState.wake) { listenState.wake.release().catch(() => {}); listenState.wake = null; }
  }
  async function keepAwake() {
    try { if ('wakeLock' in navigator && !listenState.wake) listenState.wake = await navigator.wakeLock.request('screen'); } catch (e) {}
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && listenState.playing) { listenState.wake = null; keepAwake(); }
  });

  function listenItems() {
    const items = scopedItems();
    if (settings.listenWhich === 'all') return items;
    const todo = items.filter((it) => statusOf(view.cat, it.id) !== 2);
    return todo.length ? todo : items;
  }

  function renderListen(pane) {
    stopListen();
    listenState.items = listenItems();
    if (listenState.idx >= listenState.items.length) listenState.idx = 0;
    const o = settings;
    pane.innerHTML = `<div class="study">
      <div class="card listen-card" id="lcard"></div>
      <div class="player">
        <button class="btn" id="lPrev" aria-label="Précédent">⏮</button>
        <button class="btn primary play" id="lPlay" aria-label="Lecture">▶️ Lecture</button>
        <button class="btn" id="lNext" aria-label="Suivant">⏭</button>
      </div>
      <div class="card settings" style="margin-top:12px">
        <div class="setting"><label for="lWhich">Quoi écouter</label>
          <select id="lWhich"><option value="todo">À apprendre et en cours</option><option value="all">Tout (${scopedItems().length})</option></select></div>
        <div class="setting"><label for="lFr">Lire la traduction française</label><input type="checkbox" id="lFr" ${o.listenFr ? 'checked' : ''} class="chk"></div>
        <div class="setting"><label for="lEx">Lire la phrase d’exemple</label><input type="checkbox" id="lEx" ${o.listenEx ? 'checked' : ''} class="chk"></div>
        <div class="setting"><label for="lRep">Répéter l’anglais 2 fois</label><input type="checkbox" id="lRep" ${o.listenRepeat ? 'checked' : ''} class="chk"></div>
        <div class="setting"><label for="lGap">Pause entre les éléments</label>
          <select id="lGap">${[1, 2, 3, 5].map((n) => `<option value="${n}" ${n === o.listenGap ? 'selected' : ''}>${n} s</option>`).join('')}</select></div>
        <p class="sub" style="margin:0;font-size:13px">Garde l’app ouverte : l’écran reste allumé pendant la lecture (si l’appareil le permet).</p>
      </div>
    </div>`;
    pane.querySelector('#lWhich').value = o.listenWhich === 'all' ? 'all' : 'todo';
    drawListenCard(pane, '');
    const playBtn = pane.querySelector('#lPlay');
    const setPlayUI = () => { playBtn.textContent = listenState.playing ? '⏸ Pause' : '▶️ Lecture'; };
    const restart = () => { const was = listenState.playing; stopListen(); drawListenCard(pane, ''); if (was) { listenState.playing = true; keepAwake(); playLoop(pane, listenState.token); } setPlayUI(); };
    playBtn.addEventListener('click', () => {
      if (listenState.playing) { stopListen(); drawListenCard(pane, ''); }
      else { listenState.playing = true; keepAwake(); playLoop(pane, ++listenState.token); }
      setPlayUI();
    });
    pane.querySelector('#lPrev').addEventListener('click', () => { listenState.idx = (listenState.idx - 1 + listenState.items.length) % listenState.items.length; restart(); });
    pane.querySelector('#lNext').addEventListener('click', () => { listenState.idx = (listenState.idx + 1) % listenState.items.length; restart(); });
    const bindChk = (id, key) => pane.querySelector(id).addEventListener('change', (e) => { settings[key] = e.target.checked; saveSettings(); });
    bindChk('#lFr', 'listenFr'); bindChk('#lEx', 'listenEx'); bindChk('#lRep', 'listenRepeat');
    pane.querySelector('#lGap').addEventListener('change', (e) => { settings.listenGap = parseInt(e.target.value, 10); saveSettings(); });
    pane.querySelector('#lWhich').addEventListener('change', (e) => { settings.listenWhich = e.target.value; saveSettings(); listenState.idx = 0; renderListen(pane); });
    keyHandler = (e) => {
      if (e.target.matches('input, select, textarea')) return;
      if (e.code === 'Space') { e.preventDefault(); playBtn.click(); }
      else if (e.key === 'ArrowRight') pane.querySelector('#lNext').click();
      else if (e.key === 'ArrowLeft') pane.querySelector('#lPrev').click();
    };
  }

  function drawListenCard(pane, part) {
    const el = pane.querySelector('#lcard');
    if (!el) return;
    const items = listenState.items;
    if (!items.length) { el.innerHTML = '<div class="empty">Rien à écouter ici.</div>'; return; }
    const it = items[listenState.idx];
    const on = (p) => (part === p ? ' speaking' : '');
    el.innerHTML = `
      <div class="study-meta"><span>${listenState.idx + 1} / ${items.length}</span><span>${listenState.playing ? '🔊 lecture en cours' : '⏸ en pause'}</span></div>
      <div class="progress-line"><span style="width:${(listenState.idx + 1) / items.length * 100}%"></span></div>
      <div class="l-term${on('en')}">${esc(it.term)}</div>
      ${it.pos ? `<div class="hint">${esc(it.pos)}</div>` : ''}
      <div class="l-fr${on('fr')}">${esc(it.fr)}</div>
      ${it.ex ? `<div class="l-ex${on('ex')}">${esc(it.ex)}</div><div class="exfr">${esc(it.exfr)}</div>` : ''}`;
  }

  async function playLoop(pane, token) {
    const alive = () => token === listenState.token && listenState.playing && document.body.contains(pane);
    const acc = accentFor(view.cat);
    while (alive() && listenState.items.length) {
      const it = listenState.items[listenState.idx];
      const gap = settings.listenGap * 1000;
      drawListenCard(pane, 'en');
      await speakAsync(it.term, 'en', acc); if (!alive()) return;
      if (settings.listenRepeat) { await sleep(700); if (!alive()) return; await speakAsync(it.term, 'en', acc); if (!alive()) return; }
      if (settings.listenFr) {
        await sleep(gap); if (!alive()) return;
        drawListenCard(pane, 'fr');
        await speakAsync(it.fr.replace(/\s*\(.*?\)\s*/g, ' '), 'fr'); if (!alive()) return;
      }
      if (settings.listenEx && it.ex) {
        await sleep(gap); if (!alive()) return;
        drawListenCard(pane, 'ex');
        await speakAsync(it.ex, 'en', acc); if (!alive()) return;
      }
      await sleep(gap + 400); if (!alive()) return;
      listenState.idx = (listenState.idx + 1) % listenState.items.length;
    }
  }

  let keyHandler = null;
  document.addEventListener('keydown', (e) => { if (keyHandler && view.mode !== 'list' && parseHash().route === view.cat) keyHandler(e); });

  // ---------- Démarrage ----------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
  router();
})();
