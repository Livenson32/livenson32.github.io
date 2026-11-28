// upload.js — upload pipeline with AI auto-sort (classify, dedupe, rename).
window.Upload = (function () {
  async function view(shell, t, H) {
    const { S, DB, E, esc, toast } = H;
    await H.loadCompanies();
    shell(`
      <div class="section-title"><span class="st-ico">📥</span> ${t('smartInbox')}</div>
      <div class="muted" style="margin-bottom:10px">${t('smartInboxSub')}</div>
      <div class="dropzone" id="dz">
        <div class="big">📂</div>
        <div class="t1">${t('uploadTitle')}</div>
        <div class="t2">${t('uploadSub')}</div>
        <input type="file" id="dz-in" multiple style="display:none">
      </div>
      <div class="upload-list" id="ul"></div>
      <div style="margin-top:18px;display:none" id="up-bar-wrap">
        <button class="btn btn-primary btn-block" id="up-go">${t('uploadAll')}</button>
      </div>`, 'upload');

    const rows = [];
    const dz = document.getElementById('dz');
    const inp = document.getElementById('dz-in');
    dz.onclick = () => inp.click();
    dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); };
    dz.ondragleave = () => dz.classList.remove('over');
    dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('over'); addFiles(e.dataTransfer.files); };
    inp.onchange = () => addFiles(inp.files);

    async function addFiles(list) {
      const existing = await DB.listFiles({});
      const hashes = new Set(existing.map((f) => f.sha256).filter(Boolean));
      for (const file of list) {
        const row = { file, companyId: null, section: null, docType: null, newName: file.name, dup: false, confident: false };
        rows.push(row);
        renderRows();
        // async analysis
        try {
          const hash = await E.sha256(file);
          row.sha256 = hash;
          row.dup = hashes.has(hash);
          let text = '';
          if ((file.type || '').includes('pdf') || file.name.toLowerCase().endsWith('.pdf')) {
            text = await extractPdfText(file).catch(() => '');
          } else if ((file.type || '').startsWith('image/')) {
            row.ocr = true; renderRows();
            text = await ocrImage(file).catch(() => '');
            row.ocr = false;
          }
          row.textHead = text.slice(0, 1500);
          row.extracted = E.extractData(text);
          const gs = E.guessSection(file.name, text);
          row.section = gs.section;
          row.confident = gs.confident;
          const gc = E.guessCompany(file.name, S.companies, text);
          row.companyId = gc ? gc.id : null;
          row.docType = E.guessDocType(file.name, text);
          const c = S.companies.find((x) => x.id === row.companyId);
          if (c) row.newName = E.autoName(file, c.name.replace(/^شركة\s*/, ''), row.docType, (row.extracted.dates[0] || '').split('/').reverse().join('-'));
        } catch (e) { /* keep defaults */ }
        renderRows();
      }
    }

    function renderRows() {
      const ul = document.getElementById('ul');
      ul.innerHTML = rows.map((r, i) => `
        <div class="upload-row" style="${!r.companyId ? 'border-color:var(--gold)' : ''}">
          <div class="top">
            <span class="file-pill">📄 <span>${esc(r.file.name)}</span></span>
            ${r.dup ? `<span class="badge badge-rejected">${t('duplicateWarn')}</span>` : ''}
            ${r.ocr ? `<span class="badge badge-pending">⏳ ${t('ocrReading')}</span>` : ''}
            ${r.companyId ? `<span class="suggestion">✨ ${t('suggestedByAI')}</span>` : `<span class="badge badge-pending">${t('needsCompany')}</span>`}
          </div>
          <div class="pickers">
            <select class="input" data-row="${i}" data-f="company">
              <option value="">${t('pickCompany')}</option>
              ${S.companies.map((c) => `<option value="${c.id}" ${r.companyId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              <option value="__new" ${r.companyId === '__new' ? 'selected' : ''}>${t('chipNewCompany')}</option>
            </select>
            <select class="input" data-row="${i}" data-f="section">
              <option value="">${t('pickSection')}</option>
              ${['founding', 'tax', 'audit'].map((s) => `<option value="${s}" ${r.section === s ? 'selected' : ''}>${t(s)}</option>`).join('')}
            </select>
          </div>
          <div class="pickers" style="margin-top:10px;grid-template-columns:1fr">
            <input class="input" data-row="${i}" data-f="name" value="${esc(r.newName)}" placeholder="${t('newName')}">
          </div>
          ${r.companyId === '__new' ? `<div class="pickers" style="margin-top:10px;grid-template-columns:1fr"><input class="input" data-row="${i}" data-f="newc" placeholder="${t('newCompanyPh')}" value="${esc(r.newCompany || '')}"></div>` : ''}
          <div class="progress" id="prog-${i}" style="display:none"><div style="width:0%"></div></div>
        </div>`).join('');
      document.getElementById('up-bar-wrap').style.display = rows.length ? 'block' : 'none';
      ul.querySelectorAll('select,input').forEach((el) => {
        el.onchange = el.oninput = () => {
          const r = rows[+el.dataset.row];
          const f = el.dataset.f;
          if (f === 'company') r.companyId = el.value || null;
          if (f === 'section') r.section = el.value || null;
          if (f === 'name') r.newName = el.value;
          if (f === 'newc') r.newCompany = el.value;
          if (f === 'company') renderRows();
        };
      });
    }

    document.getElementById('up-go').onclick = async () => {
      for (const r of rows) {
        if (r.companyId === '__new') {
          if (!r.newCompany) { toast(t('needsCompany'), 'err'); return; }
          const c = await DB.addCompany(r.newCompany);
          S.companies.push(c);
          r.companyId = c.id;
        }
        if (!r.companyId || !r.section) { toast(t('needsCompany'), 'err'); return; }
      }
      let done = 0;
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const prog = document.getElementById('prog-' + i);
        if (prog) { prog.style.display = 'block'; prog.firstElementChild.style.width = '50%'; }
        await DB.uploadFile(r.file, {
          companyId: r.companyId, section: r.section, fileName: r.newName || r.file.name,
          sha256: r.sha256, year: r.extracted && r.extracted.dates[0] ? +(r.extracted.dates[0].match(/\d{4}/) || [null])[0] || null : null,
          meta: { text_head: r.textHead || '', extracted: r.extracted || null, doc_type: r.docType ? r.docType.id : null },
          importance: r.docType && ['return', 'vat', 'withhold'].includes(r.docType.id) ? 'high' : 'normal'
        });
        if (prog) prog.firstElementChild.style.width = '100%';
        done++;
      }
      await DB.logActivity(t('msgUploaded', { n: done }), '');
      toast(t('uploaded') + ' ✓', 'ok');
      const first = rows[0];
      location.hash = '#/section/' + first.companyId + '/' + first.section;
    };
  }

  // Lazy pdf.js for in-browser text extraction (free, no server).
  let pdfReady = null;
  function ensurePdfJs() {
    if (pdfReady) return pdfReady;
    pdfReady = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
      s.onload = () => {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
        res();
      };
      s.onerror = rej;
      document.head.appendChild(s);
    });
    return pdfReady;
  }
  // Lazy Tesseract.js for on-device OCR of photos/scans (free, AR+EN).
  let tessReady = null;
  function ensureTesseract() {
    if (tessReady) return tessReady;
    tessReady = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/tesseract.min.js';
      s.onload = res;
      s.onerror = rej;
      document.head.appendChild(s);
    });
    return tessReady;
  }
  async function ocrImage(file) {
    await ensureTesseract();
    const url = URL.createObjectURL(file);
    try {
      const res = await window.Tesseract.recognize(url, 'ara+eng', {
        workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/worker.min.js',
        corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0/tesseract-core.wasm.js',
        langPath: 'https://tessdata.projectnaptha.com/4.0.0'
      });
      return (res && res.data && res.data.text) || '';
    } finally { URL.revokeObjectURL(url); }
  }

  async function extractPdfText(file, maxPages) {
    await ensurePdfJs();
    const buf = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
    const n = Math.min(pdf.numPages, maxPages || 3);
    let out = '';
    for (let p = 1; p <= n; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      out += tc.items.map((i) => i.str).join(' ') + '\n';
    }
    return out;
  }

  return { view, extractPdfText };
})();
