// app.js — boot, auth, shell, router, home.
window.App = (function () {
  const CFG = window.APP_CONFIG;
  const DEMO = false;
  const DB = DEMO ? window.DemoDriver() : window.SupaDriver(CFG);
  const E = window.Engines;
  const T = window.I18N;
  const t = T.t;

  const S = { user: null, companies: [], route: 'home', params: {}, installEvt: null };

  // ---------- helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function fmtSize(n) {
    if (!n && n !== 0) return '';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(0) + ' KB';
    return (n / 1048576).toFixed(1) + ' MB';
  }
  function fmtDate(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleDateString(T.lang === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch (e) { return String(iso).slice(0, 10); }
  }
  function toast(msg, type) {
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    document.getElementById('toast-root').appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }
  function openModal(html, wide) {
    const root = document.getElementById('modal-root');
    root.innerHTML = `<div class="modal-overlay"><div class="modal${wide ? ' wide' : ''}">${html}</div></div>`;
    root.querySelector('.modal-overlay').addEventListener('click', (e) => { if (e.target.classList.contains('modal-overlay')) closeModal(); });
  }
  function closeModal() { document.getElementById('modal-root').innerHTML = ''; }
  function confirmModal(text) {
    return new Promise((res) => {
      openModal(`<h3>${esc(text)}</h3><div class="modal-actions">
        <button class="btn btn-danger" id="cm-yes">${t('del')}</button>
        <button class="btn btn-ghost" id="cm-no">${t('cancel')}</button></div>`);
      document.getElementById('cm-yes').onclick = () => { closeModal(); res(true); };
      document.getElementById('cm-no').onclick = () => { closeModal(); res(false); };
    });
  }
  function promptModal(title, ph) {
    return new Promise((res) => {
      openModal(`<h3>${esc(title)}</h3><div class="field"><input class="input" id="pm-in" placeholder="${esc(ph || '')}"></div>
        <div class="modal-actions"><button class="btn btn-primary" id="pm-ok">${t('ok')}</button>
        <button class="btn btn-ghost" id="pm-no">${t('cancel')}</button></div>`);
      const inp = document.getElementById('pm-in');
      inp.focus();
      document.getElementById('pm-ok').onclick = () => { const v = inp.value.trim(); closeModal(); res(v || null); };
      document.getElementById('pm-no').onclick = () => { closeModal(); res(null); };
      inp.onkeydown = (e) => { if (e.key === 'Enter') document.getElementById('pm-ok').click(); };
    });
  }
  function fileIcon(mime, name) {
    const n = (name || '').toLowerCase();
    if ((mime || '').includes('pdf') || n.endsWith('.pdf')) return { i: '📕', c: 'pdf' };
    if ((mime || '').startsWith('image/') || /\.(png|jpe?g|webp|gif)$/.test(n)) return { i: '🖼️', c: 'img' };
    if (/\.(docx?|odt)$/.test(n)) return { i: '📘', c: 'doc' };
    if (/\.(xlsx?|csv)$/.test(n)) return { i: '📗', c: 'doc' };
    return { i: '📄', c: '' };
  }

  // ---------- data ----------
  async function loadCompanies() {
    S.companies = await DB.listCompanies();
    return S.companies;
  }

  // ---------- auth views ----------
  function renderAuth(mode) {
    const isLogin = mode !== 'signup';
    document.getElementById('app').innerHTML = `
      ${DEMO ? `<div class="demo-banner">${t('demoBanner')}</div>` : ''}
      <div class="auth-wrap">
        <div class="auth-card">
          <div class="logo-lg">
            <img src="assets/logo.svg" alt="">
            <div class="t1">${esc(t('appName'))}</div>
            <div class="t2">${t('tagline')}</div>
          </div>
          <div class="tabs">
            <button class="tab ${isLogin ? 'active' : ''}" id="tab-login">${t('login')}</button>
            <button class="tab ${!isLogin ? 'active' : ''}" id="tab-signup">${t('signup')}</button>
          </div>
          ${!isLogin ? `<div class="field"><label>${t('fullName')}</label><input class="input" id="a-name" autocomplete="name"></div>
          <div class="field"><label>${t('genderLabel')}</label>
            <div style="display:flex;gap:14px;margin-top:6px">
              <label style="display:flex;align-items:center;gap:6px;cursor:pointer"><input type="radio" name="a-gender" value="female"> ${t('female')}</label>
              <label style="display:flex;align-items:center;gap:6px;cursor:pointer"><input type="radio" name="a-gender" value="male"> ${t('male')}</label>
            </div></div>` : ''}
          <div class="field"><label>${t('email')}</label><input class="input" id="a-email" type="email" dir="ltr" autocomplete="email"></div>
          <div class="field"><label>${t('password')}</label><input class="input" id="a-pass" type="password" dir="ltr" autocomplete="${isLogin ? 'current-password' : 'new-password'}"></div>
          <div class="error-text" id="a-err"></div>
          <button class="btn btn-primary btn-block" id="a-go">${isLogin ? t('loginBtn') : t('signupBtn')}</button>
          ${isLogin ? `<div style="text-align:center;margin-top:12px"><a href="#" id="a-forgot">${t('forgot')}</a></div>` : ''}
          <div class="secure-note">🔒 ${t('secureNote')}</div>
        </div>
      </div>`;
    document.getElementById('tab-login').onclick = () => renderAuth('login');
    document.getElementById('tab-signup').onclick = () => renderAuth('signup');
    document.getElementById('a-go').onclick = async () => {
      const email = document.getElementById('a-email').value.trim();
      const pass = document.getElementById('a-pass').value;
      const err = document.getElementById('a-err');
      err.textContent = '';
      try {
        if (isLogin) {
          S.user = await DB.signIn(email, pass);
        } else {
          const name = document.getElementById('a-name').value.trim();
          const g = document.querySelector('input[name="a-gender"]:checked');
          if (!g) { err.textContent = t('pickGender'); return; }
          S.user = await DB.signUp(email, pass, name, g.value);
        }
        route();
      } catch (e2) {
        err.textContent = isLogin ? t('loginErr') : (e2.message || t('signupErr'));
      }
    };
    const forgot = document.getElementById('a-forgot');
    if (forgot) forgot.onclick = async (e2) => {
      e2.preventDefault();
      const email = document.getElementById('a-email').value.trim();
      if (!email) return;
      try { await DB.resetPassword(email); toast(t('forgotSent'), 'ok'); } catch (e3) { toast(e3.message, 'err'); }
    };
  }

  function renderPending(rejected) {
    document.getElementById('app').innerHTML = `
      ${DEMO ? `<div class="demo-banner">${t('demoBanner')}</div>` : ''}
      <div class="pending-box">
        <div class="big">${rejected ? '⛔' : '⏳'}</div>
        <h2>${rejected ? t('rejectedTitle') : t('pendingTitle')}</h2>
        <p>${rejected ? t('rejectedBody') : t('pendingBody')}</p>
        <div style="margin-top:18px"><button class="btn btn-ghost" id="p-out">${t('logout')}</button></div>
      </div>`;
    document.getElementById('p-out').onclick = async () => { await DB.signOut(); S.user = null; renderAuth('login'); };
  }

  // ---------- shell ----------
  function shell(content, active) {
    const isAdmin = S.user && S.user.role === 'admin';
    const nav = [
      ['sections', '🧩', t('sectionsTitle'), '#/sections'],
      ['logout', '🚪', t('logout'), '#/logout']
    ];
    document.getElementById('app').innerHTML = `
      ${DEMO ? `<div class="demo-banner">${t('demoBanner')}</div>` : ''}
      <div class="topbar"><div class="topbar-inner">
        <div class="brand"><img src="assets/logo.svg" alt=""><span>${esc(t('appName'))}</span></div>
        <div class="nav">${nav.map(([k, i, l, h]) => `<a class="nav-btn ${k === active ? 'active' : ''}" href="${h}"><span class="ni">${i}</span>${l}</a>`).join('')}</div>
        <button class="icon-btn" id="lang-sw" title="Language">${T.lang === 'ar' ? 'EN' : 'ع'}</button>
      </div></div>
      <div class="container view" id="view">${content}</div>
      <footer class="site-footer" dir="rtl">تم تطوير هذا الموقع على يد مهندسات مصريات من فريق (ك)، بهدف مساعدة موظفي الشركات على تخزين المعلومات والملفات وتنظيمها وإدارتها بسهولة وكفاءة.<br>ونتمنى أن ينال الموقع إعجابكم وأن يحقق الفائدة المرجوة منه.</footer>`;
    document.getElementById('lang-sw').onclick = () => { T.setLang(T.lang === 'ar' ? 'en' : 'ar'); route(); };
  }

  // ---------- invite links ----------
  function renderInvite() {
    const link = location.origin + location.pathname;
    const text = t('inviteText', { link });
    const enc = encodeURIComponent;
    shell(`
      <div class="section-title"><span class="st-ico">🔗</span> ${t('inviteTitle')}</div>
      <div class="tour-card">
        <div class="tour-head"><span class="tour-ico">💌</span><div><div class="tour-title">${t('inviteSub')}</div><div class="tour-sub">${t('inviteNote')}</div></div></div>
        <div class="field"><input class="input" id="inv-link" readonly value="${link}" dir="ltr" style="text-align:center"></div>
        <div class="share-btns">
          <a class="share-btn share-wa" target="_blank" rel="noopener" href="https://wa.me/?text=${enc(text)}"><img class="sb-logo" src="assets/icons/whatsapp.svg" alt=""> ${t('shareWhatsApp')}</a>
          <a class="share-btn share-tg" target="_blank" rel="noopener" href="https://t.me/share/url?url=${enc(link)}&text=${enc(t('inviteMsg'))}"><img class="sb-logo" src="assets/icons/telegram.svg" alt=""> ${t('shareTelegram')}</a>
          <a class="share-btn share-fb" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${enc(link)}"><img class="sb-logo" src="assets/icons/facebook.svg" alt=""> ${t('shareFacebook')}</a>
          <button class="share-btn share-native" id="inv-native"><span class="sb-ico">📤</span> ${t('shareNative')}</button>
          <button class="share-btn share-copy" id="inv-copy"><span class="sb-ico">📋</span> ${t('copyLink')}</button>
        </div>
      </div>`, 'sections');
    document.getElementById('inv-copy').onclick = async (e) => {
      const btn = document.getElementById('inv-copy');
      try { await navigator.clipboard.writeText(link); } catch (err) { document.getElementById('inv-link').select(); document.execCommand('copy'); }
      btn.innerHTML = '<span class="sb-ico">✓</span> ' + t('copied');
      setTimeout(() => { btn.innerHTML = '<span class="sb-ico">📋</span> ' + t('copyLink'); }, 2000);
    };
    document.getElementById('inv-native').onclick = async () => {
      if (navigator.share) { try { await navigator.share({ title: t('appName'), text: t('inviteMsg'), url: link }); } catch (e) { /* cancelled */ } }
      else { try { await navigator.clipboard.writeText(text); toast(t('copied'), 'ok'); } catch (e2) { /* ignore */ } }
    };
  }

  // ---------- sections (all features, searchable) ----------
  function renderSections() {
    const items = [['🏠', t('navHome'), '#/home'], ['✨', t('navAssistant'), '#/assistant'], ['📥', t('smartInbox'), '#/upload'], ['📊', t('navBoard'), '#/board'], ['🗓️', t('navDates'), '#/dates'],
      ...(S.user.role === 'admin' ? [['👥', t('navEmployees'), '#/employees'], ['🛡️', t('navAdmin'), '#/admin']] : S.user.role === 'assistant' ? [['👥', t('navEmployees'), '#/employees']] : []),
      ['💬', t('chatTitle'), '#/chat'], ['📲', t('navInstall'), '#/install'], ['🔗', t('inviteTitle'), '#/invite'], ['👤', t('navAccount'), '#/account']];
    shell(`
      <div class="section-title"><span class="st-ico">🧩</span> ${t('sectionsTitle')}</div>
      <div class="field"><input class="input" id="sec-search" placeholder="${t('searchSections')}" autofocus></div>
      <div class="grid feat-grid" id="sec-grid">
        ${items.map(([i, l, h]) => `<div class="feat-card" data-go="${h}" data-name="${esc(l)}"><div class="feat-ico">${i}</div><div class="feat-name">${l}</div></div>`).join('')}
      </div>`, 'sections');
    bindGo();
    document.getElementById('sec-search').oninput = (e) => {
      const q = e.target.value.trim();
      document.querySelectorAll('#sec-grid .feat-card').forEach((el) => {
        el.style.display = !q || (el.dataset.name || '').includes(q) ? '' : 'none';
      });
    };
  }

  // ---------- home ----------
  async function renderHome() {
    await loadCompanies();
    const files = await DB.listFiles({});
    const weekAgo = Date.now() - 7 * 86400000;
    const weekCount = files.filter((f) => new Date(f.created_at).getTime() > weekAgo).length;
    const activity = await DB.listActivity(6);
    const name = S.user.name || '';
    const compCards = S.companies.map((c) => {
      const cf = files.filter((f) => f.company_id === c.id);
      const cnt = (s) => cf.filter((f) => f.section === s).length;
      return `<div class="company-card" data-go="#/company/${c.id}">
        <div class="folder-ico">🗂️</div>
        <div class="company-name">${esc(c.name)}</div>
        <div class="mini-stats">
          <span class="mini">🏛️ <b>${cnt('founding')}</b></span>
          <span class="mini">🧾 <b>${cnt('tax')}</b></span>
          <span class="mini">🔍 <b>${cnt('audit')}</b></span>
        </div>
      </div>`;
    }).join('');
    shell(`
      <div class="assistant-card">
        <div class="assistant-head">
          <div class="assistant-avatar">✨</div>
          <div><div class="assistant-name">${t('assistantName')}</div><div class="assistant-sub">${t('assistantSub')}</div></div>
        </div>
        <div class="assistant-msg">${esc(t('greet', { name }))}</div>
        <div class="chips">
          ${S.companies.slice(0, 3).map((c) => `<button class="chip" data-go="#/company/${c.id}">🗂️ ${esc(c.name)}</button>`).join('')}
          <button class="chip" id="h-new">${t('chipNewCompany')}</button>
          <button class="chip" data-go="#/upload">${t('chipUpload')}</button>
          <button class="chip gold" id="h-missing">${t('chipMissing')}</button>
        </div>
      </div>
      <div class="stats-row">
        <div class="stat"><div class="num">${S.companies.length}</div><div class="label">${t('companies')}</div></div>
        <div class="stat"><div class="num">${files.length}</div><div class="label">${t('files')}</div></div>
        <div class="stat"><div class="num">${weekCount}</div><div class="label">${t('thisWeek')}</div></div>
      </div>
      <div class="section-title"><span class="st-ico">🗂️</span> ${t('companies')}</div>
      <div class="grid companies">
        ${compCards}
        <div class="add-card" id="h-add"><div class="plus">＋</div><div>${t('addCompany')}</div></div>
      </div>
      <div class="section-title"><span class="st-ico">🕒</span> ${t('recentActivity')}</div>
      <div class="notes-box">${activity.length ? activity.map((a) => `
        <div class="activity-row"><span class="ac-ico">•</span><span><b>${esc(a.actor_name || '')}</b> ${esc(a.action)} — ${esc(a.detail || '')}</span><span class="ac-time">${fmtDate(a.created_at)}</span></div>`).join('') : `<div class="empty-state"><div class="t">${t('noActivity')}</div></div>`}
      </div>`, 'home');
    bindGo();
    const addCompany = async () => {
      const nm = await promptModal(t('addCompany'), t('companyName'));
      if (!nm) return;
      const c = await DB.addCompany(nm);
      await DB.logActivity(t('msgCompanyAdded', { name: nm }), '');
      toast(t('saved'), 'ok');
      location.hash = '#/company/' + c.id;
    };
    document.getElementById('h-add').onclick = addCompany;
    document.getElementById('h-new').onclick = addCompany;
    document.getElementById('h-missing').onclick = () => { sessionStorage.setItem('khazna_ask', 'إيه الناقص في كل الشركات؟'); location.hash = '#/assistant'; };
  }

  function bindGo() {
    document.querySelectorAll('[data-go]').forEach((el) => { el.style.cursor = 'pointer'; el.onclick = () => { location.hash = el.dataset.go; }; });
  }

  // ---------- account ----------
  function renderInstall() {
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isAndroid = /android/i.test(navigator.userAgent);
    const steps = (arr) => '<ol class="install-steps">' + arr.map(x => '<li>' + x + '</li>').join('') + '</ol>';
    shell(`
      <div class="section-title"><span class="st-ico">📲</span> ${t('installTitle')}</div>
      <div class="notes-box" style="margin-bottom:14px">
        <div class="activity-row"><span class="ac-ico">🤖</span><span><b>${t('installAndroid')}</b></span></div>
        <div style="padding:6px 10px">
          <button class="btn btn-gold" id="ins-android" ${S.installEvt ? '' : 'disabled'}>⬇️ ${t('installBtn')}</button>
          ${S.installEvt ? '' : `<div class="muted" style="margin-top:8px">${t('installAndroidManual')}</div>`}
        </div>
        ${steps([t('insA1'), t('insA2'), t('insA3')])}
      </div>
      <div class="notes-box">
        <div class="activity-row"><span class="ac-ico">🍎</span><span><b>${t('installIos')}</b></span></div>
        ${steps([t('insI1'), t('insI2'), t('insI3'), t('insI4')])}
      </div>
      ${isIOS ? `<div class="toast" style="position:static;margin-top:12px">${t('installIosHint')}</div>` : ''}
      ${isAndroid && !S.installEvt ? `<div class="toast" style="position:static;margin-top:12px">${t('installAndroidHint')}</div>` : ''}`, 'install');
    const b = document.getElementById('ins-android');
    if (b) b.onclick = async () => {
      if (S.installEvt) { S.installEvt.prompt(); await S.installEvt.userChoice; S.installEvt = null; renderInstall(); }
    };
  }

  async function renderAccount() {
    const u = S.user;
    shell(`
      <div class="section-title"><span class="st-ico">👤</span> ${t('accountTitle')}</div>
      <div class="notes-box">
        <div class="activity-row"><span class="ac-ico">👤</span><span><b>${esc(u.name || '-')}</b></span></div>
        <div class="activity-row"><span class="ac-ico">✉️</span><span dir="ltr">${esc(u.email || '')}</span></div>
        <div class="activity-row"><span class="ac-ico">🛡️</span><span>${t('role')}: <b>${u.role === 'admin' ? t('adminRole') : t('userRole')}</b></span></div>
        <div class="activity-row"><span class="ac-ico">⚧️</span><span>${t('genderLabel')}:
          <select id="ac-gender" class="input" style="width:auto;display:inline-block;padding:6px 10px">
            <option value="female" ${u.gender !== 'male' ? 'selected' : ''}>${t('female')}</option>
            <option value="male" ${u.gender === 'male' ? 'selected' : ''}>${t('male')}</option>
          </select>
          <button class="btn btn-sm btn-primary" id="ac-gender-save">${t('save')}</button></span></div>
      </div>
      <div style="display:flex;gap:10px;margin-top:18px;flex-wrap:wrap">
        <button class="btn btn-gold" id="ac-install" ${S.installEvt ? '' : 'disabled'}>📲 ${t('install')}</button>
        <button class="btn btn-ghost" id="ac-out">${t('logout')}</button>
      </div>`, 'account');
    document.getElementById('ac-out').onclick = async () => { await DB.signOut(); S.user = null; location.hash = ''; renderAuth('login'); };
    document.getElementById('ac-gender-save').onclick = async () => {
      const g = document.getElementById('ac-gender').value;
      await DB.setGender(g);
      S.user.gender = g; T.setGender(g);
      toast(t('saved'), 'ok');
    };
    document.getElementById('ac-install').onclick = async () => {
      if (S.installEvt) { S.installEvt.prompt(); await S.installEvt.userChoice; S.installEvt = null; renderAccount(); }
    };
  }

  // ---------- router ----------
  async function route() {
    if (!S.user) { renderAuth('login'); return; }
    if (S.user && S.user.gender) T.setGender(S.user.gender);
    if (S.user.status !== 'approved') { renderPending(S.user.status === 'rejected'); return; }
    const h = location.hash.replace(/^#\/?/, '') || 'home';
    const parts = h.split('/');
    const r = parts[0] || 'home';
    try {
      if (r === 'home') return await renderHome();
      if (r === 'assistant') return window.Assistant.view(shell, t, helpers());
      if (r === 'upload') return window.Upload.view(shell, t, helpers());
      if (r === 'company' && parts[1]) return window.Views.company(parts[1], shell, helpers());
      if (r === 'section' && parts[1] && parts[2]) return window.Views.section(parts[1], parts[2], shell, helpers());
      if (r === 'dates') return window.Views.dates(shell, helpers());
      if (r === 'board') return window.Views.board(shell, helpers());
      if (r === 'admin') { if (S.user.role !== 'admin') { location.hash = '#/home'; return; } return window.Views.admin(shell, helpers()); }
      if (r === 'employees') { if (S.user.role !== 'admin' && S.user.role !== 'assistant') { location.hash = '#/home'; return; } return window.Views.employees(shell, helpers()); }
      if (r === 'sections') return renderSections();
      if (r === 'install') return renderInstall();
      if (r === 'invite') return renderInvite();
      if (r === 'chat') return window.Views.chat(shell, helpers());
      if (r === 'logout') { await DB.signOut(); S.user = null; location.hash = ''; return renderAuth('login'); }
      if (r === 'account') return await renderAccount();
      return await renderHome();
    } catch (e) {
      console.error(e);
      shell(`<div class="empty-state"><div class="big">⚠️</div><div class="t">${esc(e.message || 'Error')}</div></div>`, '');
    }
  }
  function helpers() {
    return { S, DB, E, t, T, esc, fmtSize, fmtDate, toast, openModal, closeModal, confirmModal, promptModal, fileIcon, bindGo, loadCompanies };
  }

  window.__KHAZNA_DB = DB;

  // ---------- boot ----------
  async function boot() {
    if ('serviceWorker' in navigator && !DEMO) {
      try { navigator.serviceWorker.register('sw.js'); } catch (e) { /* ignore */ }
    }
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); S.installEvt = e; });
    window.addEventListener('hashchange', route);
    S.user = await DB.getSession();
    if (!DEMO) DB.onAuthChange((u) => { S.user = u; route(); });
    await route();
  }

  boot();
  return { S, DB, t, esc, toast, route, DEMO };
})();
