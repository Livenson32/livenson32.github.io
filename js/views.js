// views.js — company, section, deadlines, dashboard, admin.
window.Views = (function () {

  async function company(id, shell, H) {
    const { DB, E, t, esc, fmtDate, toast, openModal, closeModal, confirmModal, promptModal, bindGo } = H;
    const companies = await H.loadCompanies();
    const c = companies.find((x) => x.id === id);
    if (!c) { location.hash = '#/home'; return; }
    const files = await DB.listFiles({ companyId: id });
    const comp = E.companyCompleteness(id, files);
    const notes = await DB.getNotes(id);
    try { DB.logActivity(t('viewedCompany', { name: c.name }), ''); } catch (e) { /* ignore */ }
    const secCard = (sec) => {
      const meta = E.SECTIONS[sec];
      const cnt = files.filter((f) => f.section === sec).length;
      const exp = E.EXPECTED[sec].length;
      const have = comp[sec].have.length;
      const pct = Math.round((have / exp) * 100);
      return `<div class="section-card" data-go="#/section/${id}/${sec}">
        <div class="sec-ico ${meta.cls}">${meta.icon}</div>
        <div class="sec-name">${t(sec)}</div>
        <div class="sec-count">${t('filesCount', { n: cnt })} · ${t('completeness')} ${pct}%</div>
        <div class="progress" style="margin-top:10px"><div style="width:${pct}%"></div></div>
      </div>`;
    };
    const timeline = files.slice().sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).slice(0, 8);
    shell(`
      <div class="breadcrumb"><a href="#/home">${t('navHome')}</a> ‹ <b>${esc(c.name)}</b></div>
      <div class="company-head">
        <div class="folder-ico">🗂️</div>
        <h1>${esc(c.name)}</h1>
        <div class="actions">
          <button class="icon-btn" id="c-report" title="${t('report')}">📊</button>
          <button class="icon-btn" id="c-ren" title="${t('rename')}">✏️</button>
          <button class="icon-btn danger" id="c-del" title="${t('deleteCompany')}">🗑</button>
        </div>
      </div>
      <div class="grid sections-grid">${secCard('founding')}${secCard('tax')}${secCard('audit')}</div>
      <div class="notes-box">
        <h3>📝 ${t('notes')}</h3>
        <textarea class="input" id="c-notes" placeholder="${t('notesPh')}">${esc(notes)}</textarea>
        <div style="margin-top:10px;text-align:end"><button class="btn btn-sm btn-primary" id="c-save">${t('save')}</button></div>
      </div>
      <div class="section-title"><span class="st-ico">🕒</span> ${t('timeline')}</div>
      <div class="notes-box">${timeline.length ? timeline.map((f) => `
        <div class="activity-row"><span class="ac-ico">${H.fileIcon(f.mime_type, f.file_name).i}</span>
        <span>${esc(f.file_name)} <span class="file-meta">· ${t(f.section)}</span></span>
        <span class="ac-time">${fmtDate(f.created_at)}</span></div>`).join('') : `<div class="empty-state"><div class="t">${t('noFiles')}</div></div>`}
      </div>`, 'home');
    bindGo();
    document.getElementById('c-save').onclick = async () => {
      await DB.saveNotes(id, document.getElementById('c-notes').value);
      toast(t('saved'), 'ok');
    };
    document.getElementById('c-ren').onclick = async () => {
      const nm = await promptModal(t('rename'), c.name);
      if (!nm) return;
      await DB.renameCompany(id, nm);
      toast(t('saved'), 'ok');
      company(id, shell, H);
    };
    document.getElementById('c-del').onclick = async () => {
      const nm = await promptModal(t('deleteCompanySure'), c.name);
      if (nm === null) return;
      if (E.norm(nm) !== E.norm(c.name)) { toast('✗', 'err'); return; }
      await DB.deleteCompany(id);
      location.hash = '#/home';
    };
    document.getElementById('c-report').onclick = () => {
      const secRow = (sec) => {
        const meta = E.SECTIONS[sec];
        const have = comp[sec].have.map((x) => `✅ ${esc(x)}`).join(' · ') || '—';
        const miss = comp[sec].missing.map((x) => `❌ ${esc(x)}`).join(' · ') || '—';
        return `<div style="margin-bottom:14px"><b>${meta.icon} ${t(sec)}</b> (${comp[sec].have.length}/${E.EXPECTED[sec].length})
          <div style="font-size:.85rem;margin-top:4px"><b>${t('have')}:</b> ${have}</div>
          <div style="font-size:.85rem"><b>${t('missing')}:</b> ${miss}</div></div>`;
      };
      openModal(`<h3>📊 ${t('report')} — ${esc(c.name)}</h3>
        <div style="font-size:2rem;font-weight:800;color:var(--primary-deep)">${comp.pct}% <span style="font-size:.9rem;color:var(--muted)">${t('completeness')}</span></div>
        <div class="progress" style="margin:10px 0 18px"><div style="width:${comp.pct}%"></div></div>
        ${secRow('founding')}${secRow('tax')}${secRow('audit')}
        <div class="modal-actions"><button class="btn btn-ghost" id="rep-close">${t('close')}</button></div>`);
      document.getElementById('rep-close').onclick = closeModal;
    };
  }

  async function section(companyId, sec, shell, H) {
    const { DB, E, t, esc, fmtSize, fmtDate, toast, openModal, closeModal, confirmModal, promptModal, fileIcon, bindGo } = H;
    const companies = await H.loadCompanies();
    const c = companies.find((x) => x.id === companyId);
    if (!c) { location.hash = '#/home'; return; }
    const meta = E.SECTIONS[sec];
    const allFiles = await DB.listFiles({ companyId, section: sec });
    const trash = await DB.listFiles({ companyId, section: sec, trash: true });
    // version control: show only the newest version of each document chain
    const latestByRoot = {};
    for (const f of allFiles) {
      const k = f.root_id || f.id;
      if (!latestByRoot[k] || (f.version || 1) > (latestByRoot[k].version || 1)) latestByRoot[k] = f;
    }
    const files = allFiles.filter((f) => latestByRoot[f.root_id || f.id] === f);
    // group by year
    const groups = {};
    for (const f of files) {
      const y = f.year || (f.created_at || '').slice(0, 4) || '0';
      (groups[y] = groups[y] || []).push(f);
    }
    const years = Object.keys(groups).sort((a, b) => b.localeCompare(a));
    const fileRow = (f, inTrash) => {
      const ic = fileIcon(f.mime_type, f.file_name);
      const imp = E.importanceOf(f);
      return `<div class="file-row">
        <div class="file-ico ${ic.c}">${ic.i}</div>
        <div style="min-width:0">
          <div class="file-name">${imp === 'high' ? '⭐ ' : imp === 'urgent' ? '🔥 ' : ''}${esc(f.file_name)} ${f.version > 1 ? `<span class="badge badge-pending">v${f.version}</span>` : ''}</div>
          <div class="file-meta">${fmtSize(f.size_bytes)} · ${fmtDate(f.created_at)}</div>
        </div>
        <div class="file-actions">
          ${inTrash ? `
            <button class="icon-btn" data-act="restore" data-id="${f.id}" title="${t('restore')}">♻️</button>
            <button class="icon-btn danger" data-act="del" data-id="${f.id}" title="${t('deleteForever')}">🗑</button>` : `
            <button class="icon-btn" data-act="preview" data-id="${f.id}" title="${t('preview')}">👁</button>
            ${f.version > 1 ? `<button class="icon-btn" data-act="versions" data-id="${f.id}" title="${t('versions')}">🕓</button>` : ''}
            <button class="icon-btn" data-act="download" data-id="${f.id}" title="${t('download')}">⬇</button>
            <button class="icon-btn" data-act="data" data-id="${f.id}" title="${t('dataBtn')}">📋</button>
            <button class="icon-btn" data-act="rename" data-id="${f.id}" title="${t('rename')}">✏️</button>
            <button class="icon-btn danger" data-act="trash" data-id="${f.id}" title="${t('trash')}">🗑</button>`}
        </div>
      </div>`;
    };
    shell(`
      <div class="breadcrumb"><a href="#/home">${t('navHome')}</a> ‹ <a href="#/company/${companyId}">${esc(c.name)}</a> ‹ <b>${meta.icon} ${t(sec)}</b></div>
      <div class="company-head">
        <div class="sec-ico ${meta.cls}" style="width:52px;height:52px;margin:0">${meta.icon}</div>
        <h1>${t(sec)}</h1>
        <div class="actions"><a class="btn btn-primary btn-sm" href="#/upload">⬆ ${t('uploadHere')}</a></div>
      </div>
      ${files.length === 0 ? `<div class="empty-state"><div class="big">${meta.icon}</div><div class="t">${t('noFiles')}</div><a class="btn btn-primary" href="#/upload" style="margin-top:12px">${t('uploadHere')}</a></div>` : ''}
      ${years.map((y) => `
        <div class="section-title"><span class="st-ico">📅</span> ${y === '0' ? t('noYear') : t('yearGroup', { y })}</div>
        <div class="file-list">${groups[y].map((f) => fileRow(f, false)).join('')}</div>`).join('')}
      ${trash.length ? `<details class="trash-zone"><summary>${t('trash')} (${trash.length})</summary>
        <div class="file-list">${trash.map((f) => fileRow(f, true)).join('')}</div></details>` : ''}`, 'home');
    bindGo();

    const byId = {};
    [...files, ...trash].forEach((f) => { byId[f.id] = f; });
    document.querySelectorAll('[data-act]').forEach((btn) => {
      btn.onclick = async () => {
        const f = byId[btn.dataset.id];
        const act = btn.dataset.act;
        try {
          if (act === 'preview' || act === 'download') {
            try { DB.logActivity(t(act === 'download' ? 'downloadedFile' : 'viewedFile', { name: f.file_name }), ''); } catch (e) { /* ignore */ }
            const url = await DB.getFileUrl(f);
            if (act === 'download') { window.open(url, '_blank'); return; }
            const isImg = (f.mime_type || '').startsWith('image/');
            const isPdf = (f.mime_type || '').includes('pdf') || f.file_name.toLowerCase().endsWith('.pdf');
            if (isImg) openModal(`<h3>${esc(f.file_name)}</h3><img class="preview-img" src="${url}"><div class="modal-actions"><button class="btn btn-ghost" onclick="document.getElementById('modal-root').innerHTML=''">${t('close')}</button></div>`, true);
            else if (isPdf) openModal(`<h3>${esc(f.file_name)}</h3><iframe class="preview-frame" src="${url}"></iframe><div class="modal-actions"><button class="btn btn-ghost" onclick="document.getElementById('modal-root').innerHTML=''">${t('close')}</button></div>`, true);
            else window.open(url, '_blank');
          } else if (act === 'versions') {
            const rootId = f.root_id || f.id;
            const vers = await DB.listVersions(rootId);
            openModal(`<h3>🕓 ${t('versions')} — ${esc(f.file_name)}</h3>
              <div class="file-list">${vers.map((v) => `
                <div class="user-row">
                  <div class="info"><div class="nm"><b>v${v.version || 1}</b> ${v.id === f.id ? `<span class="badge badge-approved">${t('currentVersion')}</span>` : ''}</div>
                  <div class="em">${fmtSize(v.size_bytes)} · ${fmtDate(v.created_at)}</div></div>
                  <div class="actions"><label class="mini"><input type="checkbox" class="cmp-pick" value="${v.id}"> ${t('compareBtn')}</label></div>
                </div>`).join('')}</div>
              <div class="modal-actions">
                <button class="btn btn-primary" id="cmp-go">${t('compareSelected')}</button>
                <button class="btn btn-ghost" id="cmp-cancel">${t('cancel')}</button>
              </div>
              <div id="cmp-out" style="margin-top:12px"></div>`);
            document.getElementById('cmp-cancel').onclick = closeModal;
            document.getElementById('cmp-go').onclick = async () => {
              const picks = [...document.querySelectorAll('.cmp-pick:checked')].map((x) => x.value);
              if (picks.length !== 2) { toast(t('selectTwo'), 'warn'); return; }
              const a = vers.find((v) => v.id === picks[0]);
              const b = vers.find((v) => v.id === picks[1]);
              const out = document.getElementById('cmp-out');
              out.innerHTML = `<div class="empty-state"><div class="t">⏳</div></div>`;
              try {
                const [ta, tb] = await Promise.all([extractText(a), extractText(b)]);
                if (ta == null || tb == null) { out.innerHTML = `<p style="color:var(--muted)">${t('unsupportedCompare')}</p>`; return; }
                const d = lineDiff(ta, tb);
                out.innerHTML = `<div class="cmp-summary"><span class="cmp-add">+ ${d.added} ${t('addedLines')}</span> · <span class="cmp-del">− ${d.removed} ${t('removedLines')}</span></div>
                  <div class="cmp-box" dir="auto">${d.html}</div>`;
              } catch (e) { out.innerHTML = `<p style="color:var(--muted)">${esc(e.message || String(e))}</p>`; }
            };
          } else if (act === 'data') {
            const ex = (f.meta && f.meta.extracted) || null;
            const row = (label, arr) => arr && arr.length ? `<div style="margin-bottom:10px"><b>${label}:</b><br>${arr.map((x) => `<span class="mini" style="margin:2px;display:inline-block">${esc(x)}</span>`).join('')}</div>` : '';
            openModal(`<h3>📋 ${t('extractedTitle')}</h3>
              ${ex ? row(t('exTax'), ex.taxNos) + row(t('exDates'), ex.dates) + row(t('exInv'), ex.invoiceNos) + row(t('exCompany'), ex.companyNames) : ''}
              ${!ex || (!ex.taxNos.length && !ex.dates.length && !ex.invoiceNos.length && !ex.companyNames.length) ? `<p style="color:var(--muted)">${t('exNone')}</p>` : ''}
              <div class="modal-actions"><button class="btn btn-ghost" onclick="document.getElementById('modal-root').innerHTML=''">${t('close')}</button></div>`);
          } else if (act === 'rename') {
            const nm = await promptModal(t('rename'), f.file_name);
            if (!nm) return;
            await DB.setFileMeta(f.id, { file_name: nm });
            toast(t('saved'), 'ok');
            section(companyId, sec, shell, H);
          } else if (act === 'trash') {
            await DB.trashFile(f.id);
            await DB.logActivity(t('trash'), f.file_name);
            toast('🗑', 'ok');
            section(companyId, sec, shell, H);
          } else if (act === 'restore') {
            await DB.restoreFile(f.id);
            toast(t('restore') + ' ✓', 'ok');
            section(companyId, sec, shell, H);
          } else if (act === 'del') {
            if (!(await confirmModal(t('deleteForever') + '؟')) ) return;
            await DB.deleteFile(f);
            toast(t('del') + ' ✓', 'ok');
            section(companyId, sec, shell, H);
          }
        } catch (e) { toast(e.message || 'Error', 'err'); }
      };
    });
  }

  // ---------- version compare helpers ----------
  async function ensureTesseractCmp() {
    if (window.Tesseract) return;
    await new Promise((res, rej) => {
      const sc = document.createElement('script');
      sc.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/tesseract.min.js';
      sc.onload = res; sc.onerror = rej;
      document.head.appendChild(sc);
    });
  }
  async function extractText(f) {
    const mt = (f.mime_type || '').toLowerCase();
    const nm = (f.file_name || '').toLowerCase();
    const DBx = window.__KHAZNA_DB;
    const blob = await DBx.fetchFileBlob(f);
    if (mt.startsWith('text/') || /\.(txt|md|csv|json)$/.test(nm)) return await blob.text();
    if (mt.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/.test(nm)) {
      await ensureTesseractCmp();
      const r = await window.Tesseract.recognize(blob, 'ara+eng');
      return (r && r.data && r.data.text) || '';
    }
    return null; // unsupported for text compare (pdf/docx need heavier parsers)
  }
  function lineDiff(a, b) {
    const A = a.split(/\r?\n/), B = b.split(/\r?\n/);
    const n = A.length, m = B.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    let html = '', added = 0, removed = 0, i = 0, j = 0;
    const escH = (x) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    while (i < n && j < m) {
      if (A[i] === B[j]) { html += `<div class="cmp-same">${escH(A[i]) || '&nbsp;'}</div>`; i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { html += `<div class="cmp-del">− ${escH(A[i])}</div>`; removed++; i++; }
      else { html += `<div class="cmp-add">+ ${escH(B[j])}</div>`; added++; j++; }
    }
    while (i < n) { html += `<div class="cmp-del">− ${escH(A[i])}</div>`; removed++; i++; }
    while (j < m) { html += `<div class="cmp-add">+ ${escH(B[j])}</div>`; added++; j++; }
    return { html, added, removed };
  }

  async function dates(shell, H) {
    const { DB, t, esc } = H;
    const appts = await DB.listAppointments();
    const files = await DB.listFiles({});
    // expiry candidates: extracted dates within next 120 days
    const now = new Date();
    const expiring = [];
    for (const f of files) {
      const ex = f.meta && f.meta.extracted;
      if (!ex || !ex.dates) continue;
      for (const d of ex.dates) {
        const m = d.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
        if (!m) continue;
        let yr = +m[3]; if (yr < 100) yr += 2000;
        const dt = new Date(yr, +m[2] - 1, +m[1]);
        const days = Math.ceil((dt - now) / 86400000);
        if (days >= 0 && days <= 120) expiring.push({ f, dt, days });
      }
    }
    expiring.sort((a, b) => a.days - b.days);
    const badge = (days) => {
      const cls = days <= 14 ? 'urgent' : days <= 45 ? 'soon' : 'later';
      const txt = days === 0 ? t('today') : days < 0 ? t('overdue', { n: -days }) : t('daysLeft', { n: days });
      return `<span class="rem-days ${cls}">${txt}</span>`;
    };
    const apptDays = (dstr) => Math.ceil((new Date(dstr + 'T00:00:00') - new Date(new Date().toDateString())) / 86400000);
    shell(`
      <div class="section-title"><span class="st-ico">🗓️</span> ${t('myAppts')}
        <button class="btn btn-sm btn-primary" id="ap-add">${t('addAppt')}</button></div>
      ${appts.length ? `<div class="file-list">
        ${appts.map((r) => `<div class="reminder-row">
          <div class="rem-ico">📌</div>
          <div><div class="rem-title">${esc(r.title)}</div><div class="rem-date">${r.note ? esc(r.note) + ' · ' : ''}${new Date(r.appt_date + 'T00:00:00').toLocaleDateString(H.T.lang === 'ar' ? 'ar-EG' : 'en-GB')}</div></div>
          ${badge(apptDays(r.appt_date))}
          <div class="actions">
            <button class="icon-btn" data-ap-edit="${r.id}" title="${t('rename')}">✏️</button>
            <button class="icon-btn danger" data-ap-del="${r.id}" title="${t('del')}">🗑</button>
          </div>
        </div>`).join('')}
      </div>` : `<div class="empty-state"><div class="t">${t('noAppts')}</div></div>`}
      <div class="section-title"><span class="st-ico">⏰</span> ${t('expiringDocs')}</div>
      ${expiring.length ? `<div class="file-list">${expiring.slice(0, 20).map((x) => `
        <div class="reminder-row">
          <div class="rem-ico">📄</div>
          <div><div class="rem-title">${esc(x.f.file_name)}</div><div class="rem-date">${x.dt.toLocaleDateString(H.T.lang === 'ar' ? 'ar-EG' : 'en-GB')}</div></div>
          ${badge(x.days)}
        </div>`).join('')}</div>` : `<div class="empty-state"><div class="t">${t('noExpiring')}</div></div>`}`, 'dates');

    const apptForm = (appt) => {
      H.openModal(`<h3>${t('addAppt')}</h3>
        <div class="field"><label>${t('apptTitle')}</label><input id="ap-title" class="input" type="text" value="${appt ? esc(appt.title) : ''}"></div>
        <div class="field"><label>${t('apptDate')}</label><input id="ap-date" class="input" type="date" value="${appt ? appt.appt_date : ''}"></div>
        <div class="field"><label>${t('apptNote')}</label><input id="ap-note" class="input" type="text" value="${appt ? esc(appt.note || '') : ''}"></div>
        <div class="modal-actions"><button class="btn btn-primary" id="ap-save">${t('save')}</button>
        <button class="btn btn-ghost" id="ap-cancel">${t('cancel')}</button></div>`);
      document.getElementById('ap-cancel').onclick = H.closeModal;
      document.getElementById('ap-save').onclick = async () => {
        const title = document.getElementById('ap-title').value.trim();
        const date = document.getElementById('ap-date').value;
        const note = document.getElementById('ap-note').value.trim();
        if (!title || !date) { H.toast(t('fillAll'), 'warn'); return; }
        if (appt) await DB.updateAppointment(appt.id, { title, appt_date: date, note });
        else await DB.addAppointment(title, date, note);
        await DB.logActivity(t('msgApptAdded'), title);
        H.closeModal(); H.toast(t('saved'), 'ok'); dates(shell, H);
      };
    };
    document.getElementById('ap-add').onclick = () => apptForm(null);
    document.querySelectorAll('[data-ap-edit]').forEach((btn) => btn.onclick = () => apptForm(appts.find((x) => x.id === btn.dataset.apEdit)));
    document.querySelectorAll('[data-ap-del]').forEach((btn) => btn.onclick = async () => {
      const ok = await H.confirmModal(t('del') + ': ' + (appts.find((x) => x.id === btn.dataset.apDel) || {}).title + '؟');
      if (!ok) return;
      await DB.deleteAppointment(btn.dataset.apDel);
      H.toast(t('saved'), 'ok'); dates(shell, H);
    });
  }

  async function board(shell, H) {
    const { DB, E, t, esc, bindGo } = H;
    const companies = await H.loadCompanies();
    const files = await DB.listFiles({});
    const now0 = new Date(new Date().toDateString());
    const rems = (await DB.listAppointments()).map((r) => ({ icon: '📌', title: r.title, days: Math.ceil((new Date(r.appt_date + 'T00:00:00') - now0) / 86400000) })).filter((r) => r.days >= 0).slice(0, 3);
    const rows = companies.map((c) => {
      const comp = E.companyCompleteness(c.id, files);
      const bar = (sec) => {
        const exp = E.EXPECTED[sec].length;
        const pct = Math.round((comp[sec].have.length / exp) * 100);
        return `<div style="flex:1"><div style="font-size:.72rem;font-weight:700;color:var(--muted)">${E.SECTIONS[sec].icon} ${t(sec)} ${pct}%</div>
          <div class="progress"><div style="width:${pct}%"></div></div></div>`;
      };
      const missingAll = [...comp.founding.missing, ...comp.tax.missing, ...comp.audit.missing];
      return `<div class="notes-box" style="cursor:pointer" data-go="#/company/${c.id}">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
          <b style="font-size:1.02rem">🗂️ ${esc(c.name)}</b>
          <span class="mini" style="margin-inline-start:auto">${t('healthScore')}: <b>${comp.pct}%</b></span>
        </div>
        <div style="display:flex;gap:10px">${bar('founding')}${bar('tax')}${bar('audit')}</div>
        ${missingAll.length ? `<div style="margin-top:8px;font-size:.78rem;color:var(--danger);font-weight:700">${t('missing')}: ${missingAll.slice(0, 4).map(esc).join('، ')}${missingAll.length > 4 ? '…' : ''}</div>` : `<div style="margin-top:8px;font-size:.78rem;color:var(--primary-deep);font-weight:700">✅</div>`}
      </div>`;
    }).join('');
    const urgent = files.filter((f) => E.importanceOf(f) !== 'normal').slice(0, 6);
    shell(`
      <div class="section-title"><span class="st-ico">📊</span> ${t('boardTitle')}</div>
      ${rows || `<div class="empty-state"><div class="t">${t('emptyCompanies')}</div></div>`}
      <div class="section-title"><span class="st-ico">⭐</span> ${t('urgentFiles')}</div>
      <div class="notes-box">${urgent.length ? urgent.map((f) => `
        <div class="activity-row"><span class="ac-ico">${E.importanceOf(f) === 'urgent' ? '🔥' : '⭐'}</span><span>${esc(f.file_name)}</span><span class="ac-time">${t(f.section)}</span></div>`).join('') : `<div class="empty-state"><div class="t">—</div></div>`}</div>
      <div class="section-title"><span class="st-ico">🗓️</span> ${t('upcoming')}</div>
      <div class="notes-box">${rems.length ? rems.map((r) => `
        <div class="activity-row"><span class="ac-ico">${r.icon}</span><span>${esc(r.title)}</span><span class="ac-time">${r.days === 0 ? t('today') : t('daysLeft', { n: r.days })}</span></div>`).join('') : `<div class="empty-state"><div class="t">${t('noAppts')}</div></div>`}</div>`, 'board');
    bindGo();
  }

  async function admin(shell, H) {
    const { DB, t, esc, toast } = H;
    const users = await DB.listUsers();
    const companies = await H.loadCompanies();
    const pending = users.filter((u) => u.status === 'pending');
    const others = users.filter((u) => u.status !== 'pending');
    const badge = (u) => u.role === 'admin' ? `<span class="badge badge-admin">${t('adminRole')}</span>` : u.status === 'approved' ? `<span class="badge badge-approved">${t('approve')} ✓</span>` : `<span class="badge badge-rejected">${t('reject')}</span>`;
    shell(`
      <div class="section-title"><span class="st-ico">🛡️</span> ${t('adminPending')} (${pending.length})</div>
      <div class="file-list">${pending.length ? pending.map((u) => `
        <div class="user-row">
          <div class="info"><div class="nm">${esc(u.full_name || '-')}</div><div class="em">${esc(u.email)}</div></div>
          <div class="actions">
            <button class="btn btn-sm btn-primary" data-ap="${u.id}">${t('approve')}</button>
            <button class="btn btn-sm btn-danger" data-rj="${u.id}">${t('reject')}</button>
          </div>
        </div>`).join('') : `<div class="empty-state"><div class="t">✓</div></div>`}</div>
      <div class="section-title"><span class="st-ico">👥</span> ${t('adminUsers')}</div>
      <div class="file-list">${others.map((u) => `
        <div class="user-row">
          <div class="info"><div class="nm">${esc(u.full_name || '-')} ${badge(u)}</div><div class="em">${esc(u.email)}</div></div>
          ${u.role !== 'admin' ? `<div class="actions"><button class="btn btn-sm btn-ghost" data-access="${u.id}">${t('access')}</button></div>` : ''}
        </div>`).join('')}</div>`, 'admin');
    document.querySelectorAll('[data-ap]').forEach((b) => b.onclick = async () => {
      await DB.setUserStatus(b.dataset.ap, 'approved');
      const u = users.find((x) => x.id === b.dataset.ap);
      await DB.logActivity(t('msgApproved', { name: (u && u.full_name) || '' }), '');
      toast('✓', 'ok'); admin(shell, H);
    });
    document.querySelectorAll('[data-rj]').forEach((b) => b.onclick = async () => {
      await DB.setUserStatus(b.dataset.rj, 'rejected');
      toast('✓', 'ok'); admin(shell, H);
    });
    document.querySelectorAll('[data-access]').forEach((b) => b.onclick = async () => {
      const uid = b.dataset.access;
      const current = await DB.getUserAccess(uid);
      const all = current.length === 0;
      H.openModal(`<h3>${t('access')}</h3>
        <div class="field"><label><input type="checkbox" id="ac-all" ${all ? 'checked' : ''}> ${t('accessAll')}</label></div>
        <div id="ac-list" style="${all ? 'opacity:.4;pointer-events:none' : ''}">
          ${companies.map((c) => `<div class="field"><label><input type="checkbox" class="ac-c" value="${c.id}" ${current.includes(c.id) ? 'checked' : ''}> ${esc(c.name)}</label></div>`).join('')}
        </div>
        <div class="modal-actions"><button class="btn btn-primary" id="ac-save">${t('save')}</button>
        <button class="btn btn-ghost" id="ac-cancel">${t('cancel')}</button></div>`);
      document.getElementById('ac-all').onchange = (e) => {
        document.getElementById('ac-list').style.opacity = e.target.checked ? '.4' : '1';
        document.getElementById('ac-list').style.pointerEvents = e.target.checked ? 'none' : 'auto';
      };
      document.getElementById('ac-save').onclick = async () => {
        const allChecked = document.getElementById('ac-all').checked;
        const ids = allChecked ? [] : [...document.querySelectorAll('.ac-c:checked')].map((x) => x.value);
        await DB.setUserAccess(uid, ids);
        H.closeModal(); toast(t('saved'), 'ok');
      };
      document.getElementById('ac-cancel').onclick = H.closeModal;
    });
  }


  async function employees(shell, H) {
    const { DB, t, esc, toast } = H;
    const isOwner = H.S.user.role === 'admin';
    const users = await DB.listUsers();
    const owner = users.find((u) => u.role === 'admin');
    const emps = users.filter((u) => u.role !== 'admin');
    const pending = emps.filter((u) => u.status === 'pending');
    const active = emps.filter((u) => u.status !== 'pending');
    const badge = (u) => u.role === 'assistant'
      ? `<span class="badge badge-admin">🤝 ${t('assistantRole')}</span>`
      : u.status === 'approved' ? `<span class="badge badge-approved">${t('approve')} ✓</span>` : `<span class="badge badge-rejected">${t('reject')}</span>`;
    shell(`
      ${owner ? `<div class="user-row owner-row">
        <div class="info"><div class="nm">${esc(owner.full_name || '-')} <span class="badge badge-admin">👑 ${t('ownerRole')}</span></div><div class="em">${esc(owner.email)}</div></div>
      </div>` : ''}
      ${isOwner ? `<div class="section-title"><span class="st-ico">➕</span> ${t('addEmployee')}
        <button class="btn btn-sm btn-primary" id="emp-add">${t('addEmployee')}</button></div>` : ''}
      <div class="section-title"><span class="st-ico">⏳</span> ${t('adminPending')} (${pending.length})</div>
      <div class="file-list">${pending.length ? pending.map((u) => `
        <div class="user-row">
          <div class="info"><div class="nm">${esc(u.full_name || '-')} <span class="badge badge-pending">⏳</span></div><div class="em">${esc(u.email)}</div></div>
          <div class="actions">
            <button class="btn btn-sm btn-primary" data-ap="${u.id}">${t('approve')}</button>
            <button class="btn btn-sm btn-danger" data-rj="${u.id}">${t('reject')}</button>
          </div>
        </div>`).join('') : `<div class="empty-state"><div class="t">✓</div></div>`}</div>
      <div class="section-title"><span class="st-ico">👥</span> ${t('navEmployees')} (${active.length})</div>
      <div class="file-list">${active.length ? active.map((u) => `
        <div class="user-row">
          <div class="info"><div class="nm">${esc(u.full_name || '-')} ${badge(u)}</div><div class="em">${esc(u.email)}</div></div>
          <div class="actions">
            ${isOwner && u.status === 'approved' ? (u.role === 'assistant'
              ? `<button class="btn btn-sm btn-ghost" data-rmassist="${u.id}">${t('removeAssistant')}</button>`
              : `<button class="btn btn-sm btn-ghost" data-mkassist="${u.id}">${t('makeAssistant')}</button>`) : ''}
            ${isOwner ? `<button class="btn btn-sm btn-ghost" data-act-log="${u.id}">${t('empActivity')}</button>` : ''}
          </div>
        </div>
        ${isOwner ? `<div id="emp-log-${u.id}" class="notes-box" style="display:none"></div>` : ''}`).join('') : `<div class="empty-state"><div class="t">${t('noEmployees')}</div></div>`}</div>`, 'employees');

    if (isOwner) {
      document.getElementById('emp-add').onclick = () => {
        H.openModal(`<h3>${t('addEmployee')}</h3>
          <div class="field"><label>${t('fullName')}</label><input id="em-name" class="input" type="text"></div>
          <div class="field"><label>${t('email')}</label><input id="em-email" class="input" type="email" dir="ltr"></div>
          <div class="field"><label>${t('password')}</label><input id="em-pass" class="input" type="password" dir="ltr"></div>
          <div class="modal-actions"><button class="btn btn-primary" id="em-save">${t('save')}</button>
          <button class="btn btn-ghost" id="em-cancel">${t('cancel')}</button></div>`);
        document.getElementById('em-cancel').onclick = H.closeModal;
        document.getElementById('em-save').onclick = async () => {
          const nm = document.getElementById('em-name').value.trim();
          const em = document.getElementById('em-email').value.trim();
          const pw = document.getElementById('em-pass').value;
          if (!nm || !em || pw.length < 6) { toast(t('fillAll'), 'warn'); return; }
          try {
            await DB.addEmployee(em, pw, nm);
            H.closeModal(); toast(t('msgEmployeeAdded'), 'ok'); employees(shell, H);
          } catch (e) { toast(e.message || String(e), 'warn'); }
        };
      };
      document.querySelectorAll('[data-mkassist]').forEach((b) => b.onclick = async () => {
        try {
          await DB.setUserRole(b.dataset.mkassist, 'assistant', ['approve_users']);
          const u = users.find((x) => x.id === b.dataset.mkassist);
          await DB.logActivity(t('msgAssistantSet', { name: (u && u.full_name) || '' }), '');
          toast('✓', 'ok'); employees(shell, H);
        } catch (e) { toast(e.message || String(e), 'warn'); }
      });
      document.querySelectorAll('[data-rmassist]').forEach((b) => b.onclick = async () => {
        try {
          await DB.setUserRole(b.dataset.rmassist, 'user', []);
          const u = users.find((x) => x.id === b.dataset.rmassist);
          await DB.logActivity(t('msgAssistantRemoved', { name: (u && u.full_name) || '' }), '');
          toast('✓', 'ok'); employees(shell, H);
        } catch (e) { toast(e.message || String(e), 'warn'); }
      });
      document.querySelectorAll('[data-act-log]').forEach((b) => b.onclick = async () => {
        const box = document.getElementById('emp-log-' + b.dataset.actLog);
        if (box.style.display === 'none') {
          box.style.display = '';
          box.innerHTML = `<div class="empty-state"><div class="t">…</div></div>`;
          const rows = await DB.activityFor(b.dataset.actLog, 50);
          box.innerHTML = rows.length ? rows.map((a) => `
            <div class="activity-row"><span class="ac-ico">•</span><span>${esc(a.action)}${a.detail ? ' — ' + esc(a.detail) : ''}</span><span class="ac-time">${H.fmtDate(a.created_at)}</span></div>`).join('')
            : `<div class="empty-state"><div class="t">${t('noActivity')}</div></div>`;
        } else { box.style.display = 'none'; }
      });
    }
    document.querySelectorAll('[data-ap]').forEach((b) => b.onclick = async () => {
      try {
        await DB.setUserStatus(b.dataset.ap, 'approved');
        const u = emps.find((x) => x.id === b.dataset.ap);
        await DB.logActivity(t('msgApproved', { name: (u && u.full_name) || '' }), '');
        toast('✓', 'ok'); employees(shell, H);
      } catch (e) { toast(e.message || String(e), 'warn'); }
    });
    document.querySelectorAll('[data-rj]').forEach((b) => b.onclick = async () => {
      try {
        await DB.setUserStatus(b.dataset.rj, 'rejected');
        toast('✓', 'ok'); employees(shell, H);
      } catch (e) { toast(e.message || String(e), 'warn'); }
    });
  }

  async function chat(shell, H) {
    const { DB, t, esc, toast } = H;
    const myId = H.S.user.id;
    let live = true;
    const msgHtml = async (m) => {
      const mine = m.sender === myId;
      let content = '';
      if (m.kind === 'voice' && m.audio_path) {
        const url = await DB.getFileUrl({ storage_path: m.audio_path });
        content = `<audio controls preload="none" src="${url}" style="max-width:220px"></audio>`;
      } else content = esc(m.body);
      return `<div class="chat-row ${mine ? 'mine' : ''}">
        <div class="chat-bubble">${mine ? '' : `<div class="chat-sender">${esc(m.sender_name || '')}</div>`}${content}
        <div class="chat-time">${H.fmtDate(m.created_at)}</div></div>
      </div>`;
    };
    const msgs = await DB.listChat(60);
    const seen = new Set(msgs.map((m) => m.id));
    const parts = [];
    for (const m of msgs) parts.push(await msgHtml(m));
    shell(`
      <div class="section-title"><span class="st-ico">💬</span> ${t('chatTitle')}</div>
      <div class="call-bar">
        <button class="btn btn-primary btn-sm" id="call-start" onclick="window.__callStart()">${t('callStart')}</button>
        <span class="call-note">${t('callNote')}</span>
      </div>
      <div id="call-banner"></div>
      <div id="call-overlay"></div>
      <div class="chat-box" id="chat-box">${parts.join('') || `<div class="empty-state"><div class="t">${t('chatEmpty')}</div></div>`}</div>
      <div class="chat-composer">
        <button class="icon-btn chat-mic" id="chat-mic" title="${t('voiceMsg')}" onclick="window.__chatMic()">🎙️</button>
        <input class="input" id="chat-in" placeholder="${t('chatPh')}" onkeydown="if(event.key==='Enter')window.__chatSend()">
        <button class="btn btn-primary btn-sm" id="chat-send" onclick="window.__chatSend()">${t('send')}</button>
      </div>`, 'sections');
    const box = document.getElementById('chat-box');
    box.scrollTop = box.scrollHeight;
    const appendMsg = async (m) => {
      if (seen.has(m.id)) return;
      seen.add(m.id);
      const emp = box.querySelector('.empty-state'); if (emp) emp.remove();
      box.insertAdjacentHTML('beforeend', await msgHtml(m));
      box.scrollTop = box.scrollHeight;
    };
    const unsub = DB.subscribeChat((m) => { if (live) appendMsg(m); });
    // polling fallback so messages arrive even if realtime is unavailable
    const poll = setInterval(async () => {
      if (!live) { clearInterval(poll); return; }
      try { (await DB.listChat(60)).forEach((m) => { if (!seen.has(m.id)) appendMsg(m); }); } catch (e) { /* ignore */ }
    }, 4000);
    window.addEventListener('hashchange', () => { live = false; clearInterval(poll); clearInterval(incTimer); endCallLocal(true); unsub(); }, { once: true });
    window.__chatSend = async () => {
      const inp = document.getElementById('chat-in');
      const v = (inp.value || '').trim();
      if (!v) return;
      inp.value = '';
      try { const m = await DB.sendChat('text', v); appendMsg(m); } catch (e) { toast(e.message || String(e), 'warn'); }
    };
    // voice messages: tap to start, tap again to stop and send
    let rec = null, chunks = [];
    window.__chatMic = async () => {
      const btn = document.getElementById('chat-mic');
      if (rec && rec.state === 'recording') { rec.stop(); return; }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        chunks = [];
        rec = new MediaRecorder(stream);
        rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        rec.onstop = async () => {
          btn.classList.remove('recording');
          stream.getTracks().forEach((tr) => tr.stop());
          if (!chunks.length) return;
          try {
            const blob = new Blob(chunks, { type: 'audio/webm' });
            const path = await DB.uploadVoice(blob);
            const m = await DB.sendChat('voice', '', path);
            appendMsg(m);
          } catch (e) { toast(e.message || String(e), 'warn'); }
        };
        rec.start();
        btn.classList.add('recording');
        toast(t('recording'), 'ok');
      } catch (e) { toast(t('micDenied'), 'warn'); }
    };

    // ---------- voice calls (WebRTC mesh + Supabase table signaling, free STUN) ----------
    let callId = null, pcs = {}, localStream = null, muted = false, lastSig = 0, sigTimer = null, partTimer = null, incTimer = null, inCall = false;
    const RTC_CFG = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
    const renderOverlay = () => {
      const o = document.getElementById('call-overlay'); if (!o) return;
      if (!inCall) { o.innerHTML = ''; return; }
      DB.callParticipants(callId).then((ps) => {
        const o2 = document.getElementById('call-overlay'); if (!o2 || !inCall) return;
        o2.innerHTML = `<div class="call-live">
          <span class="call-dot"></span> <b>${t('callActive', { n: ps.length })}</b>
          <button class="btn btn-ghost btn-sm" onclick="window.__callMute()">${muted ? t('callUnmute') : t('callMute')}</button>
          <button class="btn btn-primary btn-sm" onclick="window.__callEnd()">${t('callEnd')}</button>
        </div>`;
      }).catch(() => {});
    };
    const mkPeer = (other) => {
      const pc = new RTCPeerConnection(RTC_CFG); pcs[other] = pc;
      localStream.getTracks().forEach((tr) => pc.addTrack(tr, localStream));
      pc.onicecandidate = (e) => { if (e.candidate) DB.sendSignal(callId, other, 'cand', e.candidate.toJSON()).catch(() => {}); };
      pc.ontrack = (e) => {
        let a = document.getElementById('call-aud-' + other);
        if (!a) { a = document.createElement('audio'); a.id = 'call-aud-' + other; a.autoplay = true; document.body.appendChild(a); }
        a.srcObject = e.streams[0];
      };
      return pc;
    };
    const endCallLocal = async (remote) => {
      const cid = callId;
      inCall = false; callId = null;
      clearInterval(sigTimer); clearInterval(partTimer);
      Object.values(pcs).forEach((pc) => { try { pc.close(); } catch (e) { /* ignore */ } }); pcs = {};
      document.querySelectorAll('[id^="call-aud-"]').forEach((a) => a.remove());
      if (localStream) { localStream.getTracks().forEach((tr) => tr.stop()); localStream = null; }
      renderOverlay();
      if (!remote && cid) {
        try {
          await DB.leaveCall(cid);
          const ps = await DB.callParticipants(cid);
          if (!ps.length) await DB.endCall(cid);
        } catch (e) { /* ignore */ }
      }
    };
    const pollSigs = async () => {
      if (!callId) return;
      try {
        const rows = await DB.fetchSignals(callId, lastSig, myId);
        for (const r of rows) {
          lastSig = Math.max(lastSig, r.id);
          const from = r.from_user;
          try {
            if (r.kind === 'offer') {
              const pc = mkPeer(from);
              await pc.setRemoteDescription({ type: 'offer', sdp: r.payload.sdp });
              const ans = await pc.createAnswer(); await pc.setLocalDescription(ans);
              await DB.sendSignal(callId, from, 'answer', { sdp: ans.sdp });
            } else if (r.kind === 'answer' && pcs[from]) {
              await pcs[from].setRemoteDescription({ type: 'answer', sdp: r.payload.sdp });
            } else if (r.kind === 'cand' && pcs[from]) {
              await pcs[from].addIceCandidate(r.payload).catch(() => {});
            }
          } catch (e) { /* a bad signal shouldn't kill the call */ }
        }
        const c = await DB.getCall(callId);
        if (!c || c.ended) endCallLocal(true);
      } catch (e) { /* keep polling */ }
    };
    const startTimers = () => { sigTimer = setInterval(pollSigs, 1500); partTimer = setInterval(renderOverlay, 3000); };
    const getMic = async () => {
      try { localStream = await navigator.mediaDevices.getUserMedia({ audio: true }); return true; }
      catch (e) { toast(t('micDenied'), 'warn'); return false; }
    };
    window.__callStart = async () => {
      if (inCall) return;
      if (!(await getMic())) return;
      try {
        const c = await DB.startCall(); callId = c.id; lastSig = 0; inCall = true;
        await DB.joinCall(callId);
        startTimers(); renderOverlay(); toast(t('callStarted'), 'ok');
      } catch (e) { toast(e.message || String(e), 'warn'); endCallLocal(true); }
    };
    window.__callJoin = async () => {
      if (inCall) return;
      let c = null;
      try { c = await DB.getActiveCall(); } catch (e) { /* ignore */ }
      if (!c) { toast(t('callNone'), 'warn'); return; }
      if (!(await getMic())) return;
      try {
        callId = c.id; lastSig = 0; inCall = true;
        const ps = await DB.callParticipants(callId);
        await DB.joinCall(callId);
        for (const p of ps) {
          if (p.user_id === myId) continue;
          const pc = mkPeer(p.user_id);
          const off = await pc.createOffer(); await pc.setLocalDescription(off);
          await DB.sendSignal(callId, p.user_id, 'offer', { sdp: off.sdp });
        }
        startTimers(); renderOverlay();
      } catch (e) { toast(e.message || String(e), 'warn'); endCallLocal(true); }
    };
    window.__callMute = () => {
      muted = !muted;
      if (localStream) localStream.getAudioTracks().forEach((tr) => { tr.enabled = !muted; });
      renderOverlay();
    };
    window.__callEnd = () => { endCallLocal(false); };
    // incoming-call banner: poll for an active call I'm not in
    const checkIncoming = async () => {
      if (!live || inCall) return;
      try {
        const c = await DB.getActiveCall();
        const b = document.getElementById('call-banner'); if (!b) return;
        if (c && c.started_by !== myId) {
          const ps = await DB.callParticipants(c.id);
          if (!ps.some((p) => p.user_id === myId)) {
            if (!b.querySelector('.call-incoming')) b.innerHTML = `<div class="call-incoming">📞 ${t('callIncoming')}
              <button class="btn btn-primary btn-sm" onclick="window.__callJoin()">${t('callJoin')}</button>
              <button class="btn btn-ghost btn-sm" onclick="this.closest('.call-incoming').remove()">${t('callDismiss')}</button></div>`;
            return;
          }
        }
        if (b.innerHTML) b.innerHTML = '';
      } catch (e) { /* ignore */ }
    };
    incTimer = setInterval(checkIncoming, 3000); checkIncoming();
  }

  return { company, section, dates, board, admin, employees, chat };
})();
