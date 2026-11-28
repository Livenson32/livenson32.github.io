// assistant.js — rule-based smart assistant: entry questions, file Q&A, missing docs, voice input.
window.Assistant = (function () {
  async function view(shell, t, H) {
    const { S, DB, E, esc } = H;
    await H.loadCompanies();
    const log = [];
    shell(`
      <div class="section-title"><span class="st-ico">✨</span> ${t('assistantName')}</div>
      <div class="chat-log" id="chat"></div>
      <div class="chat-input-row">
        <button class="icon-btn" id="ch-voice" title="🔊">🔇</button>
        <button class="icon-btn" id="ch-mic" title="🎙">🎙️</button>
        <input class="input" id="ch-in" placeholder="${t('askPh')}">
        <button class="btn btn-primary" id="ch-send">${t('send')}</button>
      </div>`, 'assistant');

    const chat = document.getElementById('chat');
    let voiceOn = false;
    const voiceBtn = document.getElementById('ch-voice');
    function speak(text) {
      if (!voiceOn || !window.speechSynthesis) return;
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text.replace(/[✨🗂️🧾🔍🏛️✅📄🖼️📕📘📗⬆️🎙️🔊🔇🔴]/g, ''));
        u.lang = H.T.lang === 'ar' ? 'ar-EG' : 'en-US';
        window.speechSynthesis.speak(u);
      } catch (e) { /* ignore */ }
    }
    voiceBtn.onclick = () => {
      voiceOn = !voiceOn;
      voiceBtn.textContent = voiceOn ? '🔊' : '🔇';
      if (!voiceOn && window.speechSynthesis) window.speechSynthesis.cancel();
      bubble(t(voiceOn ? 'voiceOn' : 'voiceOff'));
    };
    function bubble(html, me) {
      const d = document.createElement('div');
      d.className = 'chat-bubble ' + (me ? 'me' : 'bot');
      d.innerHTML = html;
      chat.appendChild(d);
      d.scrollIntoView({ behavior: 'smooth', block: 'end' });
      if (!me) speak(d.textContent || '');
      return d;
    }
    function chips(list) {
      const d = bubble(`<div class="chips" style="margin-top:2px">${list.map((c) => `<button class="chip" style="background:var(--primary-soft);color:var(--primary-deep);border-color:transparent" data-chip="${esc(c.v)}">${esc(c.l)}</button>`).join('')}</div>`);
      d.querySelectorAll('[data-chip]').forEach((b) => b.onclick = () => answer(b.dataset.chip));
    }
    function fileCards(files) {
      if (!files.length) return `<i>${t('noResults')}</i>`;
      return files.slice(0, 6).map((f) => {
        const c = S.companies.find((x) => x.id === f.company_id);
        return `<div class="file-row" style="margin-top:8px;cursor:pointer" data-go="#/section/${f.company_id}/${f.section}">
          <div class="file-ico">${H.fileIcon ? H.fileIcon(f.mime_type, f.file_name).i : '📄'}</div>
          <div style="min-width:0"><div class="file-name">${esc(f.file_name)}</div>
          <div class="file-meta">${c ? esc(c.name) : ''} · ${t(f.section)} · ${H.fmtDate(f.created_at)}</div></div>
        </div>`;
      }).join('');
    }

    async function answer(text) {
      bubble(esc(text), true);
      const p = E.parseQuery(text, S.companies);
      const files = await DB.listFiles({});
      // missing-docs intent
      if (p.missing) {
        const targets = p.companyId ? S.companies.filter((c) => c.id === p.companyId) : S.companies;
        const parts = targets.map((c) => {
          const comp = E.companyCompleteness(c.id, files);
          const miss = [...comp.founding.missing.map((x) => '🏛️ ' + x), ...comp.tax.missing.map((x) => '🧾 ' + x), ...comp.audit.missing.map((x) => '🔍 ' + x)];
          return `<b>🗂️ ${esc(c.name)}</b> (${comp.pct}%)<br>${miss.length ? miss.map(esc).join('، ') : '✅'}`;
        });
        bubble(parts.join('<br><br>') || t('noResults'));
        return;
      }
      const results = E.runQuery(p, files, S.companies);
      if (results.length) {
        bubble(fileCards(results));
      } else {
        bubble(t('noResults'));
        chips(S.companies.slice(0, 4).map((c) => ({ l: c.name, v: 'إيه الناقص في ' + c.name })));
      }
    }

    // entry flow
    const pre = sessionStorage.getItem('khazna_ask');
    if (pre) { sessionStorage.removeItem('khazna_ask'); answer(pre); }
    else {
      bubble(esc(t('greet', { name: S.user.name || '' })));
      chips([
        ...S.companies.slice(0, 3).map((c) => ({ l: '🗂️ ' + c.name, v: 'إيه الناقص في ' + c.name })),
        { l: t('chipMissing'), v: 'إيه الناقص في كل الشركات؟' },
        { l: t('chipUpload'), v: '__upload' }
      ]);
    }
    chat.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-chip]');
      if (chip && chip.dataset.chip === '__upload') location.hash = '#/upload';
    });

    const inp = document.getElementById('ch-in');
    const send = () => { const v = inp.value.trim(); if (v) { inp.value = ''; answer(v); } };
    document.getElementById('ch-send').onclick = send;
    inp.onkeydown = (e) => { if (e.key === 'Enter') send(); };

    // voice input (Web Speech API, free, where supported)
    const mic = document.getElementById('ch-mic');
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    mic.onclick = () => {
      if (!SR) { bubble(t('voiceNotSupported')); return; }
      const rec = new SR();
      rec.lang = H.T.lang === 'ar' ? 'ar-EG' : 'en-US';
      mic.textContent = '🔴';
      rec.onresult = (e) => { mic.textContent = '🎙️'; if (!voiceOn) { voiceOn = true; voiceBtn.textContent = '🔊'; } const txt = e.results[0][0].transcript; inp.value = txt; send(); };
      rec.onerror = rec.onend = () => { mic.textContent = '🎙️'; };
      rec.start();
    };
  }
  return { view };
})();
