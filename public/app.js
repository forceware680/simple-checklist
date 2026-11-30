/* Checklist Persediaan 2026 — frontend SPA (hash routing)
   Satu baris per OPD: total penerimaan per bulan (12) + total pengeluaran per semester (2). */

const MONTHS = [
  ['jan','Januari'],['feb','Februari'],['mar','Maret'],['apr','April'],['may','Mei'],['jun','Juni'],
  ['jul','Juli'],['aug','Agustus'],['sep','September'],['oct','Oktober'],['nov','November'],['dec','Desember']
];
const SEMS = [['sem1','Semester 1'],['sem2','Semester 2']];
const MONTH_SET = new Set(MONTHS.map(m => m[0]));
const S1_MONTHS = new Set(['jan','feb','mar','apr','may','jun']);

let OPDS = [];
let currentUser = { authenticated: false }; // { authenticated, username, opd_code }
let clCode = null, clDirty = false, clSaving = false;
// State page Rekonsiliasi yang dipertahankan saat navigate ke rincian lalu kembali
let rekState = { filterS1: 'all', filterS2: 'all', search: '', tableScroll: 0, pageScroll: 0 };
let rekActive = false;
// State page SIMASET (#/rekap) yang dipertahankan saat navigate ke rincian lalu kembali
let rekapState = { search: '', tableScroll: 0, pageScroll: 0 };
let rekapActive = false;
let revealIOs = [];
const app = document.getElementById('app');
const USER_ICON_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/></svg>';
const LOGOUT_ICON_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4h-9a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h9"/><path d="M10 12h11"/><path d="m17 8 4 4-4 4"/></svg>';

/* ---------- helpers ---------- */
async function api(url, opts = {}) {
  const r = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
  let data = {};
  try { data = await r.json(); } catch (e) {}
  if (!r.ok) {
    const err = new Error(data.error || 'Terjadi kesalahan (' + r.status + ')');
    err.status = r.status;
    throw err;
  }
  return data;
}
const loadOpds = () => api('/api/opds').then(d => (OPDS = d));

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}
const round2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const ID_FMT = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtID = n => ID_FMT.format(round2(Number(n) || 0));
const INT_FMT = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const fmtInt = n => INT_FMT.format(Math.round(Number(n) || 0));
const parseMoney = raw => { const n = parseFloat(String(raw).replace(/\./g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const liveFormat = raw => {
  let intStr = '', decStr = '', seenDec = false;
  for (const ch of String(raw)) {
    if (ch >= '0' && ch <= '9') { if (seenDec) { if (decStr.length < 2) decStr += ch; } else intStr += ch; }
    else if (ch === ',' && !seenDec) seenDec = true;
  }
  intStr = intStr.replace(/^0+(?=\d)/, '');
  const grouped = intStr.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (grouped || '0') + (seenDec ? ',' + decStr : '');
};
function loadingBlock(text) {
  return `<div class="loading-block"><span class="spinner"></span>${esc(text)}</div>`;
}
function footer() {
  return `<footer class="foot">© 2026 Bidang Aset</footer>`;
}
async function logoutUser() {
  try { await api('/api/user/logout', { method: 'POST' }); } catch (e) {}
  currentUser = { authenticated: false };
  location.hash = '#/login';
}
function wireUserMenu() {
  document.addEventListener('click', e => {
    const menu = document.querySelector('.user-menu');
    if (!menu) return;
    if (e.target.closest('.user-logout')) { e.preventDefault(); if (clDirty && !confirmLeave()) return; logoutUser(); return; }
    if (e.target.closest('.user-btn')) {
      const open = menu.classList.toggle('open');
      menu.querySelector('.user-btn').setAttribute('aria-expanded', open ? 'true' : 'false');
      return;
    }
    if (!e.target.closest('.user-menu')) {
      menu.classList.remove('open');
      const b = menu.querySelector('.user-btn');
      if (b) b.setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const menu = document.querySelector('.user-menu.open');
    if (!menu) return;
    menu.classList.remove('open');
    const b = menu.querySelector('.user-btn');
    if (b) b.setAttribute('aria-expanded', 'false');
    if (b) b.focus();
  });
}

function header(active) {
  const me = currentUser;
  const own = me && me.opd_code ? OPDS.find(o => o.PBSubk === me.opd_code) : null;
  const formLink = me && me.authenticated && me.opd_code
    ? `<a href="#/opd/${encodeURIComponent(me.opd_code)}" class="nav-link ${active === 'form' ? 'on' : ''}">Isi Laporan</a>`
    : '';
  const accountBlock = me && me.authenticated
    ? `<div class="user-menu">
        <button class="user-btn" type="button" aria-expanded="false" aria-haspopup="menu" aria-label="Menu akun">${USER_ICON_SVG}</button>
        <div class="user-dropdown" role="menu">
          <div class="user-dd-head">
            <b>${esc(me.username)}</b>
            <span>${esc(own ? own.KetPBSubk : me.opd_code)}</span>
          </div>
          <button class="user-logout" type="button" role="menuitem">${LOGOUT_ICON_SVG} Keluar</button>
        </div>
      </div>`
    : `<a href="#/login" class="nav-link nav-login ${active === 'login' ? 'on' : ''}">Masuk</a>`;
  return `<a class="skip-link" href="#main">Langsung ke konten</a><header class="topbar">
    <a class="brand" href="#/">
      <span class="brand-mark">
        <svg viewBox="0 0 128 128" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Bidang Aset"><rect width="128" height="128" rx="24" fill="#111111"/><rect x="22" y="62" width="26" height="40" rx="5" fill="#FFD23F"/><rect x="54" y="40" width="26" height="62" rx="5" fill="#FFD23F"/><rect x="86" y="16" width="26" height="86" rx="5" fill="#E23A82"/></svg>
      </span>
      <span class="brand-name">Rekonsiliasi Persediaan <b>2026</b></span>
    </a>
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="topnav" aria-label="Buka menu navigasi">
      <span class="nav-toggle-ico" aria-hidden="true"></span>
    </button>
    <nav class="topnav" id="topnav">
      <a href="#/" class="nav-link ${active === 'home' ? 'on' : ''}">Beranda</a>
      <a href="#/pp-pakai-habis" class="nav-link ${active === 'pp' ? 'on' : ''}">Laporan Manual</a>
      <a href="#/rekap" class="nav-link ${active === 'rekap' ? 'on' : ''}">SIMASET</a>
      <a href="#/rekonsiliasi" class="nav-link ${active === 'rekonsiliasi' ? 'on' : ''}">Rekonsiliasi</a>
      ${formLink}
      ${accountBlock}
    </nav>
  </header>`;
}

/* ---------- router ---------- */
function render() {
  const hash = location.hash || '#/';
  app.setAttribute('aria-busy', 'true');
  app.classList.remove('full');
  rekActive = false;
  rekapActive = false;
  if (revealIOs.length) { revealIOs.forEach(io => io.disconnect()); revealIOs = []; }
  if (!hash.startsWith('#/opd/')) setDirty(false); // keluar form → bersihkan state dirty (pengingat cuma 1x)
  if (hash.startsWith('#/opd/')) renderChecklist(decodeURIComponent(hash.slice(6)));
  else if (hash === '#/pp-pakai-habis') renderStatistik();
  else if (hash.startsWith('#/rekap/')) renderRekapOpd(decodeURIComponent(hash.slice(8)));
  else if (hash === '#/rekap') renderRekap();
  else if (hash.startsWith('#/rekonsiliasi/')) renderRekonsiliasiOpd(decodeURIComponent(hash.slice(15)));
  else if (hash === '#/rekonsiliasi') renderRekonsiliasi();
  else if (hash === '#/login') renderLogin();
  else if (hash.startsWith('#/admin')) renderAdmin();
  else renderLanding();
  if (!hash.startsWith('#/admin')) app.setAttribute('aria-busy', 'false'); // shell di-pain synchronously; admin mengelola aria-busy sendiri
}

/* ---------- PENGUMUMAN (popup di beranda) ---------- */
async function maybeShowAnnouncement() {
  try {
    const a = await api('/api/announcement');
    if (!a || !a.enabled || !a.message) return;
    showAnnouncementPopup(a.message);
  } catch (e) {}
}

function showAnnouncementPopup(message) {
  document.getElementById('announce-popup')?.remove();
  const ov = document.createElement('div');
  ov.className = 'announce-overlay';
  ov.id = 'announce-popup';
  ov.innerHTML = `
    <div class="announce-card" role="dialog" aria-modal="true" aria-labelledby="announce-title">
      <span class="announce-kicker">PENGUMUMAN</span>
      <h2 id="announce-title">Pengumuman</h2>
      <p class="announce-text">${esc(message)}</p>
      <button class="btn primary" id="announce-close" type="button">Tutup</button>
    </div>`;
  document.body.appendChild(ov);
  const close = () => {
    ov.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = e => { if (e.key === 'Escape') close(); };
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  document.getElementById('announce-close').addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  document.getElementById('announce-close').focus();
}

/* ---------- LANDING ---------- */
async function renderLanding() {
  app.innerHTML = header('home') + `
    <main class="wrap" id="main" tabindex="-1">
      <section class="prog card">
        <h2>Progres pengisian</h2>
        <p class="prog-sub">Berapa persen dari semua komponen Laporan Manual — saldo awal, 12 bulan, dan 2 semester — yang sudah diisi, termasuk field berlabel <b>nihil</b>.</p>
        <div class="prog-body" id="prog-body">
          <div class="prog-state"><span class="spinner"></span>Memuat progres…</div>
        </div>
      </section>

      <section class="howto card">
        <h2>Cara pakai</h2>
        <p class="howto-lead">Angka yang kamu isi berdasarkan <span class="src">Laporan Manual</span> OPD kamu.</p>
        <ol class="steps">
          <li>Login melalui menu navigasi dengan <b>username dan password</b> yang sama dengan aplikasi <b>SIMASET</b>.</li>
          <li>Isi <b>Saldo Awal 2026</b>.</li>
          <li>Isi <b>total penerimaan</b> tiap bulan (Jan–Des).</li>
          <li>Isi <b>total pengeluaran</b> tiap semester (S1 &amp; S2).</li>
          <li><b>Saldo Awal Juli</b> dan <b>Saldo Akhir</b> terhitung otomatis, nggak perlu diketik.</li>
          <li>Klik <b>Simpan</b>. Mau keluar sebelum simpan? Akan ada peringatan dulu.</li>
          <li>Setelah kamu <b>simpan</b>, kamu bisa cek hasil yang telah di input di menu navigasi <b>Laporan Manual</b>.</li>
          <li>Kolom terakhir (<b>Saldo Akhir SIMASET 2026</b>) akan di isi admin setelah pengeluaran dilakukan dalam 1 tahun.</li>
          <li>Untuk melihat <b>rekap data SIMASET persediaan per bulan</b>, buka/klik <b>SIMASET</b> di menu navigasi.</li>
          <li>Untuk melihat <b>rekonsiliasi data Laporan Manual vs SIMASET</b>, buka/klik <b>Rekonsiliasi</b> di menu navigasi.</li>
          <li>Jika menemukan <b>selisih</b>, segera <b>tindak lanjuti</b>.</li>
        </ol>
        <p class="howto-note">Setelah kamu isi, <b>rekonsiliasi</b> akan berjalan secara <b>otomatis</b>. Kamu bisa cek menu <b>Rekonsiliasi</b> di menu navigasi.</p>
      </section>
    </main>
    ${footer()}`;

  loadProgress();
  maybeShowAnnouncement();

  const steps = document.querySelector('.steps');
  if (steps && 'IntersectionObserver' in window) {
    [...steps.children].forEach((li, i) => li.style.setProperty('--i', i));
    steps.classList.add('wait');
    const stepsIO = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      revealIOs = revealIOs.filter(io => io !== stepsIO);
      stepsIO.disconnect();
      steps.classList.add('go');
    }, { threshold: 0.18 });
    revealIOs.push(stepsIO);
    stepsIO.observe(steps);
    setTimeout(() => {
      if (!revealIOs.includes(stepsIO)) return;
      revealIOs = revealIOs.filter(io => io !== stepsIO);
      stepsIO.disconnect();
      steps.classList.add('go');
    }, 1500);
  }
}

/* ---------- LOGIN (halaman sendiri) ---------- */
async function renderLogin() {
  let me = { authenticated: false };
  try { me = await api('/api/user/me'); } catch (e) {}
  if (me.authenticated && me.opd_code) { location.hash = '#/opd/' + encodeURIComponent(me.opd_code); return; }
  app.innerHTML = header('login') + `
    <main class="wrap admin admin-auth" id="main" tabindex="-1">
      <div class="card login-card">
        <div class="login-head">
          <span class="login-badge">PENGURUS</span>
          <h1 class="login-title">Masuk</h1>
          <p class="login-sub">Masuk dengan akun pengurus kamu, lalu isi <b>Laporan Manual</b> untuk OPD kamu.</p>
        </div>
        <form id="user-login-form" class="login-form">
          <div class="login-field">
            <label class="field-label" for="ul-user">Username</label>
            <input type="text" id="ul-user" autocomplete="username" required placeholder="username">
          </div>
          <div class="login-field">
            <label class="field-label" for="ul-pass">Password</label>
            <input type="password" id="ul-pass" autocomplete="current-password" required placeholder="••••••••••">
          </div>
          <button type="submit" class="btn primary login-btn">Masuk</button>
          <div class="save-msg" id="ul-msg" role="status" aria-live="polite"></div>
        </form>
      </div>
    </main>` + footer();
  document.getElementById('user-login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const msg = document.getElementById('ul-msg');
    msg.className = 'save-msg'; msg.textContent = 'Memeriksa…';
    try {
      const me2 = await api('/api/user/login', { method: 'POST', body: JSON.stringify({ username: document.getElementById('ul-user').value, password: document.getElementById('ul-pass').value }) });
      currentUser = { authenticated: true, username: me2.username, opd_code: me2.opd_code };
      location.hash = '#/opd/' + encodeURIComponent(me2.opd_code);
    } catch (err) {
      msg.className = 'save-msg err'; msg.textContent = err.message;
    }
  });
}

/* ---------- PROGRES PENGISIAN (beranda) ---------- */
const MONTH_KEYS = MONTHS.map(m => m[0]);
const FIELDS_TOTAL = 15; // saldo awal + 12 bulan + 2 semester
const fillFields = r => {
  const nihil = (r && r.nihil) || {};
  const saldo = Number(r.saldo_awal) || 0;
  const months = Array.isArray(r.months) ? r.months : [];
  const sem1 = Number(r.sem1) || 0;
  const sem2 = Number(r.sem2) || 0;
  let filled = (saldo > 0 || nihil.saldo_awal) ? 1 : 0;
  months.forEach((v, i) => { if (Number(v) > 0 || nihil[MONTH_KEYS[i]]) filled++; });
  if (sem1 > 0 || nihil.sem1) filled++;
  if (sem2 > 0 || nihil.sem2) filled++;
  return filled;
};

function animateProgressCard(body, pct, pctTxt, pctId) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pctEl = document.getElementById(pctId);
  const sign = body.querySelector('.prog-pct-sign');
  const fillSpan = body.querySelector('.prog-fill span');

  const strip = body.querySelector('.prog-ticks');
  if (strip) strip.classList.add('pre');
  if (fillSpan && fillSpan.parentElement) fillSpan.parentElement.classList.add('pre');
  // meter main saat masuk viewport (kalau di bawah fold, sapuan nggak kelewat), dengan fallback biar konten tetap tampil
  const play = () => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (fillSpan) {
          fillSpan.style.transform = 'scaleX(' + (pct / 100) + ')';
          if (fillSpan.parentElement) fillSpan.parentElement.classList.add('in');
        }
        body.querySelectorAll('.prog-ticks i').forEach(el => el.classList.add('in'));
      });
    });
  };
  if ('IntersectionObserver' in window) {
    const meterIO = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      revealIOs = revealIOs.filter(io => io !== meterIO);
      meterIO.disconnect();
      play();
    }, { threshold: 0.3 });
    revealIOs.push(meterIO);
    meterIO.observe(body);
    setTimeout(() => {
      if (!revealIOs.includes(meterIO)) return;
      revealIOs = revealIOs.filter(io => io !== meterIO);
      meterIO.disconnect();
      play();
    }, 1500);
  } else {
    play();
  }

  if (!pctEl) return;
  if (reduce) { pctEl.textContent = pctTxt; return; }
  const t0 = performance.now(), dur = 900;
  const step = now => {
    const p = Math.min(1, (now - t0) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    pctEl.textContent = (pct * eased).toFixed(1).replace('.', ',');
    if (p < 1) requestAnimationFrame(step);
    else {
      pctEl.textContent = pctTxt;
      if (sign) sign.classList.add('settle');
    }
  };
  requestAnimationFrame(step);
}

function renderProgressCard(body, rows) {
  const total = rows.length;
  const perOpd = rows.map(r => fillFields(r));
  const totalFilled = perOpd.reduce((a, b) => a + b, 0);
  const possible = total * FIELDS_TOTAL;
  const pct = possible ? (totalFilled / possible) * 100 : 0;
  const pctTxt = pct.toFixed(1).replace('.', ',');
  const full = perOpd.filter(f => f === FIELDS_TOTAL).length;
  const partial = perOpd.filter(f => f > 0 && f < FIELDS_TOTAL).length;
  const empty = perOpd.filter(f => f === 0).length;

  const ticks = perOpd.map((f, i) => `<i class="${f === FIELDS_TOTAL ? 'on' : f > 0 ? 'part' : ''}" style="--d:${Math.min(i * 5, 800)}ms"></i>`).join('');

  body.innerHTML = `
    <div class="prog-row">
      <div class="prog-num"><span id="prog-pct">0,0</span><span class="prog-pct-sign">%</span></div>
      <div class="prog-meter" role="progressbar" aria-label="Progres pengisian Laporan Manual" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" aria-valuetext="${pctTxt}% komponen Laporan Manual terisi, ${fmtInt(totalFilled)} dari ${fmtInt(possible)}">
        <div class="prog-ticks">${ticks}</div>
        <div class="prog-fill"><span></span></div>
      </div>
    </div>
    <p class="prog-legend">
      <span class="lg lg-done"></span><span>Sudah semua <b>${fmtInt(full)}</b></span>
      <span class="lg lg-part"></span><span>Sebagian <b>${fmtInt(partial)}</b></span>
      <span class="lg lg-wait"></span><span>Belum <b>${fmtInt(empty)}</b></span>
      <span class="lg-note">dari ${fmtInt(total)} OPD/Sub Unit</span>
      <span class="lg-ticks">1 kotak = 1 OPD</span>
    </p>`;

  animateProgressCard(body, pct, pctTxt, 'prog-pct');
}

async function loadProgress() {
  const body = document.getElementById('prog-body');
  if (!body) return;
  let rows;
  try {
    rows = await api('/api/statistik');
  } catch (err) {
    body.innerHTML = `<div class="prog-state err">Gagal memuat progres: ${esc(err.message)}</div>
      <button type="button" class="btn ghost prog-retry">Coba lagi</button>`;
    const retry = body.querySelector('.prog-retry');
    if (retry) retry.addEventListener('click', loadProgress);
    return;
  }
  if (!rows.length) {
    body.innerHTML = '<div class="prog-state">Belum ada OPD terdaftar.</div>';
    return;
  }
  renderProgressCard(body, rows);
}

/* ---------- CHECKLIST ---------- */
async function renderChecklist(code) {
  const opd = OPDS.find(o => o.PBSubk === code);
  if (!opd) {
    app.innerHTML = header('form') + `<main class="wrap" id="main" tabindex="-1">
      <div class="card error-state">OPD tidak ditemukan. <a href="#/">Kembali ke beranda</a></div>
    </main>` + footer();
    return;
  }
  let me = { authenticated: false };
  try { me = await api('/api/user/me'); } catch (e) {}
  if (!me.authenticated) { location.hash = '#/login'; return; }
  clCode = code; clDirty = false; clSaving = false;
  window.removeEventListener('beforeunload', clUnload);
  app.innerHTML = header('form') + `
    <main class="wrap" id="main" tabindex="-1">
      <div class="cl-head">
        <a href="#/" class="btn ghost">← Kembali Ke Beranda</a>
        <div class="cl-title">
          <span class="cl-kicker">OPD / UNIT</span>
          <h1>${esc(opd.KetPBSubk)}</h1>
          <span class="cl-code">${esc(opd.PBSubk)}</span>
          <p class="cl-sub">Isi data persediaan dari <b>Laporan Manual</b>: saldo awal, penerimaan per bulan, dan pengeluaran per semester.</p>
        </div>
      </div>
      <div id="cl-body" class="cl-body">${loadingBlock('Memuat Laporan Manual…')}</div>
    </main>
    ${footer()}`;
  const body = document.getElementById('cl-body');
  if (me.opd_code !== code) { renderWrongOpd(body, opd, me, code); return; }

  try {
    const entry = await api('/api/opds/' + encodeURIComponent(code));
    const b2 = document.getElementById('cl-body');
    if (!b2) return;
    b2.innerHTML = buildForm(entry);
    attachFormListeners();
  } catch (err) {
    const b3 = document.getElementById('cl-body');
    if (!b3) return;
    if (err.status === 401 || err.status === 403) { location.hash = '#/login'; return; }
    b3.innerHTML = `<div class="card error-state">Gagal memuat data: ${esc(err.message)}.
        <div class="savebar"><button class="btn primary" onclick="location.reload()">Coba lagi</button></div></div>`;
  }
}


function renderWrongOpd(body, opd, me, code) {
  const own = OPDS.find(o => o.PBSubk === me.opd_code);
  body.innerHTML = `
    <div class="card empty-state">
      <b>Akun ini terdaftar untuk OPD lain.</b><br>
      Akun: <b>${esc(me.username)}</b> · OPD: <b>${esc(own ? own.KetPBSubk : me.opd_code)}</b> (${esc(me.opd_code)})<br><br>
      <button class="btn ghost" id="user-logout-btn" type="button">Keluar</button>
      <a href="#/" class="back-link">Kembali ke beranda</a>
    </div>`;
  document.getElementById('user-logout-btn').addEventListener('click', () => logoutUser());
}

function buildForm(entry) {
  entry = entry || {};
  const nihilOn = (k) => !!(entry.nihil && entry.nihil[k]);
  const hideNihil = (k) => !nihilOn(k) && Number(entry[k]) > 0;
  const nihilRow = (k, label, cls, ariaLabel) =>
    `<div class="frow${nihilOn(k) ? ' nihil-on' : ''}">
       <span class="frow-label">${label}</span>
       <div class="frow-input">
         <input type="text" inputmode="decimal" class="num big" data-field="${k}"
           value="${fmtID(entry[k] || 0)}" aria-label="${ariaLabel}"${nihilOn(k) ? ' disabled' : ''}>
         <label class="nihil${hideNihil(k) ? ' hide' : ''}"><input type="checkbox" data-nihil="${k}"${nihilOn(k) ? ' checked' : ''}> Nihil</label>
       </div>
     </div>`;
  const inRows = MONTHS.map(([k, label]) => nihilRow(k, label, 'num big', 'Total penerimaan ' + label)).join('');
  const outRows = SEMS.map(([k, label]) => nihilRow(k, label, 'num big', 'Total pengeluaran ' + label)).join('');

  return `
    <section class="card cl-sec cl-awal">
      <h2 class="cl-sec-title awal">Saldo Awal</h2>
      <div class="frows">
        <div class="frow${entry.nihil && entry.nihil.saldo_awal ? ' nihil-on' : ''}">
          <span class="frow-label">Saldo Awal 2026</span>
          <div class="frow-input">
            <input type="text" inputmode="decimal" class="num big" data-field="saldo_awal"
              value="${fmtID(entry.saldo_awal || 0)}" aria-label="Saldo Awal 2026"${entry.nihil && entry.nihil.saldo_awal ? ' disabled' : ''}>
            <label class="nihil${(!entry.nihil || !entry.nihil.saldo_awal) && Number(entry.saldo_awal) > 0 ? ' hide' : ''}"><input type="checkbox" data-nihil="saldo_awal"${entry.nihil && entry.nihil.saldo_awal ? ' checked' : ''}> Nihil</label>
          </div>
        </div>
        <div class="frow">
          <span class="frow-label">Saldo Awal Juli <span class="auto-tag">otomatis</span></span>
          <div class="tip">
            <input type="text" inputmode="decimal" class="num big auto" data-field="saldo_awal_juli"
              value="${fmtID(entry.saldo_awal_juli || 0)}" aria-label="Saldo Awal Juli (otomatis)" aria-describedby="saldo-juli-tip" readonly>
            <span class="tip-bubble" id="saldo-juli-tip" role="tooltip">Terisi otomatis dari <b>(Total S1 + Awal) &minus; (Pengeluaran S1)</b>. Tidak bisa di isi manual.</span>
          </div>
        </div>
      </div>
      <p class="cl-awal-note">Saldo Awal 2026 = stok di awal tahun (dasar Saldo Akhir S1). <b>Saldo Awal Juli terisi otomatis</b> = (Total S1 + Awal) &minus; (Pengeluaran S1).</p>
    </section>

    <div class="cl-grid">
      <section class="card cl-sec">
        <h2 class="cl-sec-title in">Penerimaan <span>per bulan</span></h2>
        <div class="frows">${inRows}</div>
        <div class="subline"><span>Subtotal penerimaan</span><b class="tot-in">0</b></div>
      </section>
      <section class="card cl-sec">
        <h2 class="cl-sec-title out">Pengeluaran <span>per semester</span></h2>
        <div class="frows">${outRows}</div>
        <div class="subline"><span>Subtotal pengeluaran</span><b class="tot-out">0</b></div>
      </section>
    </div>

    <div class="ringkasan">
      <div class="rk in"><span title="Total nilai masuk sudah termasuk Saldo Awal 2026.">Total Nilai Masuk</span><b class="rk-in">0</b></div>
      <div class="rk out"><span title="Pengeluaran sudah termasuk dengan saldo awal.">Total Pengeluaran</span><b class="rk-out">0</b></div>
      <div class="rk stock"><span title="Saldo Awal + Penerimaan (Jan–Jun) − Pengeluaran S1.">Saldo Akhir S1</span><b class="rk-stock1">0</b></div>
      <div class="rk stock"><span title="Saldo Awal Juli + Penerimaan (Jul–Des) − Pengeluaran S2.">Saldo Akhir S2</span><b class="rk-stock2">0</b></div>
      <div class="rk stock"><span title="Total Nilai Masuk − Total Pengeluaran.">Saldo Akhir Tahunan</span><b class="rk-stocky">0</b></div>
    </div>

    <div class="savebar">
      <div id="save-msg" class="save-msg" role="status" aria-live="polite"></div>
      <div class="savebar-btns">
        <button id="user-logout-btn" class="btn ghost" type="button">Keluar</button>
        <button id="save-btn" class="btn primary">Simpan</button>
      </div>
    </div>`;
}

function paintTotals() {
  let inT = 0, outT = 0, inS1 = 0, outS1 = 0, outS2 = 0, saldoAwal = 0;
  document.querySelectorAll('#cl-body input[data-field]').forEach(inp => {
    const v = round2(parseMoney(inp.value));
    const f = inp.dataset.field;
    if (f === 'saldo_awal_juli') return;      // terhitung otomatis, tidak dibaca dari input
    if (f === 'saldo_awal') { saldoAwal = v; return; }
    if (MONTH_SET.has(f)) { inT += v; if (S1_MONTHS.has(f)) inS1 += v; }
    else { outT += v; if (f === 'sem1') outS1 = v; else if (f === 'sem2') outS2 = v; }
  });
  const inS2 = inT - inS1;                    // Jul-Des
  const stock1 = saldoAwal + inS1 - outS1;    // saldo awal + Jan-Jun - pengeluaran S1
  const saldoJuli = stock1;                   // Saldo Awal Juli = (Total S1+Awal) - Pengeluaran S1
  const stock2 = saldoJuli + inS2 - outS2;    // saldo awal Juli + Jul-Des - pengeluaran S2
  const stockYear = saldoAwal + inT - outT;   // saldo awal + Jan-Des - pengeluaran tahunan
  const salJuliEl = document.querySelector('#cl-body input[data-field="saldo_awal_juli"]');
  if (salJuliEl) salJuliEl.value = fmtID(saldoJuli); // isi otomatis
  const set = (cls, val) => { const el = document.querySelector('.' + cls); if (el) el.textContent = fmtID(val); };
  set('tot-in', inT); set('tot-out', outT);
  set('rk-in', inT + saldoAwal); set('rk-out', outT); // Total Penerimaan = Subtotal penerimaan + Saldo Awal 2026
  set('rk-stock1', stock1); set('rk-stock2', stock2); set('rk-stocky', stockYear);
  document.querySelector('.rk-stock1')?.classList.toggle('neg', stock1 < 0);
  document.querySelector('.rk-stock2')?.classList.toggle('neg', stock2 < 0);
  document.querySelector('.rk-stocky')?.classList.toggle('neg', stockYear < 0);
}

function attachFormListeners() {
  document.querySelectorAll('#cl-body input[data-field]').forEach(inp => {
    inp.addEventListener('input', () => {
      if (!inp.readOnly && !inp.disabled) {
        inp.value = liveFormat(inp.value);
        const cb = document.querySelector(`#cl-body input[data-nihil="${inp.dataset.field}"]`);
        if (cb) {
          const label = cb.closest('.nihil');
          if (parseMoney(inp.value) > 0) {
            if (cb.checked) {
              cb.checked = false;
              const frow = cb.closest('.frow');
              if (frow) frow.classList.remove('nihil-on');
            }
            if (label) label.classList.add('hide');
          } else if (label) {
            label.classList.remove('hide');
          }
        }
        paintTotals();
        setDirty(true);
      }
    });
    inp.addEventListener('blur', () => {
      if (!inp.readOnly && !inp.disabled) inp.value = fmtID(parseMoney(inp.value));
    });
  });
  document.querySelectorAll('#cl-body input[data-nihil]').forEach(cb => {
    cb.addEventListener('change', () => {
      const field = cb.dataset.nihil;
      const inp = document.querySelector(`#cl-body input[data-field="${field}"]`);
      const frow = cb.closest('.frow');
      if (cb.checked) {
        if (inp) { inp.dataset.prevValue = inp.value; inp.value = '0'; inp.disabled = true; }
        if (frow) frow.classList.add('nihil-on');
      } else {
        if (inp) {
          inp.disabled = false;
          const prev = inp.dataset.prevValue;
          if (prev && prev !== '0' && prev !== '0,00') inp.value = prev; else inp.value = '0';
          inp.dataset.prevValue = '';
          const label = cb.closest('.nihil');
          if (label) label.classList.toggle('hide', parseMoney(inp.value) > 0);
          inp.focus();
        }
        if (frow) frow.classList.remove('nihil-on');
      }
      paintTotals();
      setDirty(true);
    });
  });
  paintTotals();
  document.getElementById('save-btn').addEventListener('click', () => doSave());
  document.getElementById('user-logout-btn').addEventListener('click', async () => {
    if (clDirty && !confirmLeave()) return;
    await logoutUser();
  });
}

function clUnload(e) {
  if (clDirty && !clSaving) { e.preventDefault(); e.returnValue = ''; }
}
function confirmLeave() {
  return window.confirm('Masih ada data yang belum disimpan.\n\nYakin mau keluar? Perubahan yang belum disimpan akan hilang.');
}
function guardHashNav(e) {
  const a = e.target.closest('a[href^="#"]');
  if (a && !a.classList.contains('skip-link') && clDirty && !confirmLeave()) e.preventDefault();
}
function setDirty(dirty) {
  clDirty = dirty;
  const msg = document.getElementById('save-msg');
  if (dirty) {
    if (msg) { msg.className = 'save-msg'; msg.textContent = 'Belum disimpan…'; }
    window.addEventListener('beforeunload', clUnload);
  } else {
    window.removeEventListener('beforeunload', clUnload);
  }
}
async function doSave() {
  if (clSaving || !clCode) return;
  const btn = document.getElementById('save-btn');
  const msg = document.getElementById('save-msg');
  clSaving = true;
  if (btn) btn.disabled = true;
  const data = {};
  document.querySelectorAll('#cl-body input[data-field]').forEach(inp => {
    data[inp.dataset.field] = round2(parseMoney(inp.value));
  });
  const nihil = {};
  document.querySelectorAll('#cl-body input[data-nihil]').forEach(cb => { if (cb.checked) nihil[cb.dataset.nihil] = true; });
  data.nihil = nihil;
  if (msg) { msg.className = 'save-msg'; msg.textContent = 'Menyimpan…'; }
  try {
    await api('/api/opds/' + encodeURIComponent(clCode), { method: 'PUT', body: JSON.stringify(data) });
    const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    if (msg) { msg.className = 'save-msg ok'; msg.textContent = 'Tersimpan ' + t + ' ✓'; }
    if (btn) { btn.textContent = 'Tersimpan ✓'; setTimeout(() => { btn.textContent = 'Simpan'; }, 2000); }
    setDirty(false);
  } catch (err) {
    if (err.status === 401 || err.status === 403) { location.hash = '#/'; return; }
    if (msg) { msg.className = 'save-msg err'; msg.textContent = 'Gagal menyimpan: ' + err.message; }
  }
  if (btn) btn.disabled = false;
}

/* ---------- STATISTIK ---------- */
const MLBL = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];

const ICON_REFRESH = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M23 4v6h-6"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>';
const ICON_EXPAND = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>';
const ICON_MINIMIZE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/></svg>';

async function renderStatistik() {
  app.innerHTML = header('pp') + `
    <main class="wrap" id="main" tabindex="-1">
      <h1 class="page-title">Laporan Manual</h1>
      <p class="page-sub">Rekap data <b>Laporan Manual</b> seluruh OPD: penerimaan per bulan, pengeluaran per semester, dan saldo akhir.</p>
      <section class="card admin-summary">
        <div class="sum-head">
          <h2>Rekap PP Pakai Habis Per OPD/Sub Unit</h2>
          <div class="sum-actions">
            <input id="opd-search" class="search" type="search" placeholder="Cari nama / kode OPD…" aria-label="Cari nama atau kode OPD">
            <button id="refresh-stats" class="btn ghost icon-btn" type="button" title="Refresh" aria-label="Refresh">${ICON_REFRESH}</button>
            <button id="fs-btn" class="btn ghost icon-btn" type="button" title="Full Screen" aria-label="Full Screen">${ICON_EXPAND}</button>
          </div>
        </div>
        <div id="summary">${loadingBlock('Memuat rekap…')}</div>
      </section>
    </main>
    ${footer()}`;
  const wrap = document.getElementById('main');
  const fsBtn = document.getElementById('fs-btn');
  fsBtn.addEventListener('click', () => {
    const on = app.classList.toggle('full');
    fsBtn.innerHTML = on ? ICON_MINIMIZE : ICON_EXPAND;
    fsBtn.title = on ? 'Keluar Full Screen' : 'Full Screen';
    fsBtn.setAttribute('aria-label', on ? 'Keluar Full Screen' : 'Full Screen');
  });
  const searchInput = document.getElementById('opd-search');
  searchInput.addEventListener('input', () => {
    const q = searchInput.value.trim().toLowerCase();
    document.querySelectorAll('#summary tbody tr').forEach(tr => {
      tr.style.display = tr.dataset.search.includes(q) ? '' : 'none';
    });
  });
  document.getElementById('refresh-stats').addEventListener('click', async () => {
    const btn = document.getElementById('refresh-stats');
    btn.disabled = true;
    await loadStatistik();
    btn.disabled = false;
  });
  loadStatistik();
}

async function loadStatistik() {
  const el = document.getElementById('summary');
  el.innerHTML = loadingBlock('Memuat rekap…');
  try {
    const sum = await api('/api/statistik');
    renderSummary(sum);
  } catch (err) {
    el.innerHTML = `<div class="error-state">Gagal memuat: ${esc(err.message)}</div>`;
  }
}

// Sel bulan: badge "Nihil" (bukan angka 0,00) bila bulan itu dichecklist nihil
function monthCell(s, v, i) {
  const key = MONTH_KEYS[i];
  if (s.nihil && s.nihil[key] === true) return `<td class="n nihil"><span class="badge nihil">Nihil</span></td>`;
  return `<td class="n">${fmtID(v)}</td>`;
}

function renderSummary(sum) {
  const el = document.getElementById('summary');
  const done = sum.filter(s => s.filled).length;
  const monthThS1 = MLBL.slice(0, 6).map(m => `<th class="n m">${m}</th>`).join('');
  const monthThS2 = MLBL.slice(6).map(m => `<th class="n m">${m}</th>`).join('');
  el.innerHTML = `<div class="summary-stat"><b>${done}</b> dari ${sum.length} OPD sudah terisi</div>
    <div class="sum-table">
      <table>
        <thead>
          <tr class="grp">
            <th class="stick" rowspan="2">OPD</th>
            <th rowspan="2" class="saldo">Saldo Awal</th>
            <th colspan="6" class="grp-in">Penerimaan S1 (Jan–Jun)</th>
            <th rowspan="2" class="tin">Total Belanja S1</th>
            <th rowspan="2" class="tin">Total Belanja S1 + Awal</th>
            <th rowspan="2" class="saldo">Saldo Awal Juli</th>
            <th colspan="6" class="grp-in">Penerimaan S2 (Jul–Des)</th>
            <th rowspan="2" class="tin">Total Belanja S2</th>
            <th rowspan="2" class="tin">Total Belanja S2 + Awal</th>
            <th colspan="2" class="grp-in">Penerimaan Tahunan</th>
            <th colspan="3" class="grp-out">Pengeluaran</th>
            <th colspan="3" class="grp-stock">Saldo Akhir</th>
            <th colspan="2" class="grp-rec">Rekonsiliasi SIMASET</th>
          </tr>
          <tr>
            ${monthThS1}
            ${monthThS2}
            <th class="n strong tin">Total</th>
            <th class="n tin">+Awal</th>
            <th class="n m">S1</th>
            <th class="n m">S2</th>
            <th class="n strong tout">Tahunan</th>
            <th class="n m">S1</th>
            <th class="n m">S2</th>
            <th class="n strong stok">Tahunan</th>
            <th class="n rec">Saldo Akhir SIMASET 2026</th>
            <th class="n rec">Selisih</th>
          </tr>
        </thead>
        <tbody>${sum.map(s => `
          <tr data-search="${esc((s.name + ' ' + s.code).toLowerCase())}">
            <td class="stick"><span class="opd-name">${esc(s.name)}</span><span class="sum-code">${esc(s.code)}${s.filled ? '' : '<span class="badge belum">Belum</span>'}</span></td>
            <td class="n saldo">${fmtID(s.saldo_awal)}</td>
            ${s.months.slice(0, 6).map((v, i) => monthCell(s, v, i)).join('')}
            <td class="n tot-in">${fmtID(s.in_s1)}</td>
            <td class="n tot-in">${fmtID(s.total_s1_dgn)}</td>
            <td class="n saldo">${fmtID(s.saldo_juli)}</td>
            ${s.months.slice(6).map((v, i) => monthCell(s, v, i + 6)).join('')}
            <td class="n tot-in">${fmtID(s.in_s2)}</td>
            <td class="n tot-in">${fmtID(s.total_s2_dgn)}</td>
            <td class="n strong tot-in">${fmtID(s.total_in)}</td>
            <td class="n tot-in">${fmtID(s.total_dgn_saldo)}</td>
            <td class="n">${fmtID(s.sem1)}</td>
            <td class="n">${fmtID(s.sem2)}</td>
            <td class="n strong tot-out">${fmtID(s.total_out)}</td>
            <td class="n stock${s.stock1 < 0 ? ' neg' : ''}">${fmtID(s.stock1)}</td>
            <td class="n stock${s.stock2 < 0 ? ' neg' : ''}">${fmtID(s.stock2)}</td>
            <td class="n strong stok${s.stock_year < 0 ? ' neg' : ''}">${fmtID(s.stock_year)}</td>
            <td class="n rec">${fmtID(s.opname_simaset)}</td>
            <td class="n rec selisih${s.selisih < 0 ? ' neg' : ''}${s.selisih === 0 ? ' zero' : ''}">${fmtID(s.selisih)}</td>
          </tr>`).join('')}</tbody>
      </table>
    </div>`;
}

/* ---------- REKAP BULANAN (sheet read-only, #/rekap) ---------- */
async function renderRekap() {
  app.innerHTML = header('rekap') + `
    <main class="wrap" id="main" tabindex="-1">
      <h1 class="page-title">SIMASET</h1>
      <p class="page-sub">Data diambil langsung dari Database SIMASET</p>
      <div id="rekap-body">${loadingBlock('Memuat rekap…')}</div>
    </main>
    ${footer()}`;
  // Halaman publik; tombol "Tarik Semua" cuma muncul buat admin
  const me = await api('/api/admin/me').catch(() => ({ authenticated: false }));
  renderRekapTable(!!me.authenticated);
}

async function renderRekapTable(isAdmin) {
  rekapActive = true;
  const body = document.getElementById('rekap-body');
  const wrap = document.getElementById('main');
  body.innerHTML = `
    <section class="card admin-summary">
      <div class="sum-head">
        <h2>Rekap Penginputan SIMASET <span class="rekap-tag">TA 2026</span></h2>
        <div class="sum-actions">
          <input id="rekap-search" class="search" type="search" placeholder="Cari nama / kode OPD…" aria-label="Cari OPD">
          ${isAdmin ? '<button id="rekap-pullall" class="btn ghost" type="button">Tarik Semua ke Temp</button>' : ''}
          <button id="rekap-refresh" class="btn ghost icon-btn" type="button" title="Refresh" aria-label="Refresh">${ICON_REFRESH}</button>
          <button id="rekap-fs" class="btn ghost icon-btn" type="button" title="Full Screen" aria-label="Full Screen">${ICON_EXPAND}</button>
        </div>
      </div>
      <p class="rekap-note">Jika kamu melakukan perubahan di <b>SIMASET</b>, silakan klik tombol <b>Update Data</b> untuk melihat rekap dengan data Up To Date.</p>
      <div id="rekap-summary">${loadingBlock('Memuat…')}</div>
    </section>`;
  const rekapFs = wrap.querySelector('#rekap-fs');
  rekapFs.addEventListener('click', () => {
    const on = app.classList.toggle('full');
    rekapFs.innerHTML = on ? ICON_MINIMIZE : ICON_EXPAND;
    rekapFs.title = on ? 'Keluar Full Screen' : 'Full Screen';
    rekapFs.setAttribute('aria-label', on ? 'Keluar Full Screen' : 'Full Screen');
  });
  const rekapSearch = wrap.querySelector('#rekap-search');
  function applyRekapFilters() {
    const q = rekapSearch.value.trim().toLowerCase();
    document.querySelectorAll('#rekap-summary tbody tr').forEach(tr => {
      tr.style.display = tr.dataset.search.includes(q) ? '' : 'none';
    });
  }
  // Pulihkan search dari state sebelum navigate
  rekapSearch.value = rekapState.search;
  rekapSearch.addEventListener('input', () => { rekapState.search = rekapSearch.value; applyRekapFilters(); });
  wrap.querySelector('#rekap-refresh').addEventListener('click', async () => {
    const btn = wrap.querySelector('#rekap-refresh');
    btn.disabled = true;
    await loadRekap(2026);
    applyRekapFilters();
    attachRekapScrollCapture();
    btn.disabled = false;
  });
  const pullAllBtn = wrap.querySelector('#rekap-pullall');
  if (pullAllBtn) pullAllBtn.addEventListener('click', rekapPullAll);
  // .sum-table.rekap baru ada SETELAH loadRekap() me-render tabel
  function attachRekapScrollCapture() {
    const w = wrap.querySelector('.sum-table.rekap');
    if (w) w.addEventListener('scroll', () => { rekapState.tableScroll = w.scrollTop; }, { passive: true });
  }
  await loadRekap(2026);
  applyRekapFilters();
  attachRekapScrollCapture();
  const w = wrap.querySelector('.sum-table.rekap');
  if (w) w.scrollTop = rekapState.tableScroll;
  requestAnimationFrame(() => window.scrollTo(0, rekapState.pageScroll));
}

// Tarik SEMUA OPD dari sumber → simpan ke tabel temp (tarik_temp)
async function rekapPullAll() {
  const btn = document.getElementById('rekap-pullall');
  if (!btn) return;
  btn.disabled = true; btn.textContent = 'Menarik semua…';
  try {
    const r = await api('/api/tarik/pull-all', { method: 'POST' });
    btn.textContent = r.count + ' OPD tersimpan ✓';
  } catch (err) {
    btn.textContent = 'Gagal menarik';
  }
  btn.disabled = false;
  setTimeout(() => { btn.textContent = 'Tarik Semua ke Temp'; }, 3000);
}

async function loadRekap(year) {
  const el = document.getElementById('rekap-summary');
  try {
    const r = await api('/api/tarik/rekap-bulanan?year=' + year);
    renderRekapRows(r);
  } catch (err) {
    el.innerHTML = `<div class="error-state">Gagal memuat: ${esc(err.message)}</div>`;
  }
}

function renderRekapRows(r) {
  const el = document.getElementById('rekap-summary');
  const done = r.data.filter(d => d.total > 0 || d.saldo_awal > 0).length;
  const mS1 = MLBL.slice(0, 6).map(m => `<th class="n m">${m}</th>`).join('');
  const mS2 = MLBL.slice(6).map(m => `<th class="n m">${m}</th>`).join('');
  el.innerHTML = `<div class="summary-stat"><b>${done}</b> dari ${r.data.length} OPD punya data tahun ${r.year}</div>
    <div class="sum-table rekap">
      <table>
        <thead>
          <tr class="grp">
            <th class="stick" rowspan="2">OPD</th>
            <th rowspan="2" class="saldo">Saldo Awal</th>
            <th colspan="6" class="grp-in">Penerimaan S1 (Jan–Jun)</th>
            <th colspan="6" class="grp-in">Penerimaan S2 (Jul–Des)</th>
            <th rowspan="2" class="tin strong">Total</th>
          </tr>
          <tr>${mS1}${mS2}</tr>
        </thead>
        <tbody>${r.data.map(d => `
          <tr data-search="${esc((d.name + ' ' + d.code).toLowerCase())}">
            <td class="stick"><a class="opd-link" href="#/rekap/${encodeURIComponent(d.code)}"><span class="opd-name">${esc(d.name)}</span></a><span class="sum-code">${esc(d.code)}</span><button class="btn ghost rekap-pull-btn" data-code="${d.code}" type="button">Update Data</button></td>
            <td class="n saldo">${fmtID(d.saldo_awal)}${d.saldo_src === 'th_lalu' ? '<span class="saldo-tag" title="Saldo th lalu (fallback)">th</span>' : ''}</td>
            ${d.months.slice(0,6).map(v => `<td class="n">${fmtID(v)}</td>`).join('')}
            ${d.months.slice(6).map(v => `<td class="n">${fmtID(v)}</td>`).join('')}
            <td class="n strong tot-in">${fmtID(d.saldo_awal + d.total)}</td>
          </tr>`).join('')}</tbody>
      </table>
    </div>`;
  el.querySelectorAll('.rekap-pull-btn').forEach(btn => btn.addEventListener('click', () => rekapPullOne(btn)));
}

// Tarik 1 OPD dari sumber → upsert ke tarik_temp (cuma OPD itu yang ter-update)
async function rekapPullOne(btn) {
  const code = btn.dataset.code;
  const orig = btn.textContent;
  btn.disabled = true; btn.textContent = '…';
  try {
    const r = await api('/api/tarik/pull?opd=' + encodeURIComponent(code), { method: 'POST' });
    btn.textContent = '✓';
    const tr = btn.closest('tr');
    const tds = tr.querySelectorAll('td');
    tds[1].innerHTML = fmtID(r.saldo_awal) + (r.saldo_src === 'th_lalu' ? '<span class="saldo-tag" title="Saldo th lalu (fallback)">th</span>' : '');
    r.months.forEach((v, i) => { tds[2 + i].textContent = fmtID(v); });
    tds[14].textContent = fmtID(r.total);
  } catch (err) {
    btn.textContent = '✕';
  }
  setTimeout(() => { btn.textContent = orig; btn.disabled = false; }, 2500);
}

/* ---------- REKAP PER OPD (drill-down, #/rekap/:code) ---------- */
async function renderRekapOpd(code) {
  app.innerHTML = header('rekap') + `
    <main class="wrap" id="main" tabindex="-1">
      <h1 class="page-title" id="rekapopd-title">${esc(code)}</h1>
      <p class="page-sub"><a href="#/rekap" class="back-link"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg> Kembali ke SIMASET</a></p>
      <div id="rekapopd-body">${loadingBlock('Memuat…')}</div>
    </main>
    ${footer()}`;
  loadRekapOpd(code);
}

async function loadRekapOpd(code) {
  const el = document.getElementById('rekapopd-body');
  try {
    const r = await api('/api/tarik/rekap-opd?opd=' + encodeURIComponent(code));
    renderRekapOpdRows(r);
  } catch (err) {
    el.innerHTML = `<div class="error-state">Gagal memuat: ${esc(err.message)}</div>`;
  }
}

function renderRekapOpdRows(r) {
  const el = document.getElementById('rekapopd-body');
  const t = document.getElementById('rekapopd-title'); if (t) t.textContent = r.name;
  const MONTHS = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  const byMonth = Array.from({ length: 12 }, () => []);
  r.items.forEach(it => { const i = new Date(it.BAST).getMonth(); if (i >= 0 && i < 12) byMonth[i].push(it); });
  const sections = byMonth.map((list, i) => {
    if (!list.length) return '';
    const rows = list.map(it => `<tr>
        <td>${esc(it.NamaBarang || '-')}</td>
        <td class="n">${esc(it.Satuan || '')}</td>
        <td class="n">${fmtID(Number(it.Jumlah) || 0)}</td>
        <td class="n">${fmtID(Number(it.Harga) || 0)}</td>
        <td class="n strong">${fmtID(Number(it.TotalHarga) || 0)}</td>
        <td class="n">${new Date(it.BAST).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })}</td>
      </tr>`).join('');
    return `<div class="rekap-month">
      <div class="rekap-month-head"><h3>${MONTHS[i]}</h3><span class="rekap-month-total">${fmtID(r.months[i])}</span></div>
      <div class="rekap-items-wrap"><table class="rekap-items"><thead><tr><th>Barang</th><th class="n">Satuan</th><th class="n">Jml</th><th class="n">Harga</th><th class="n">Total</th><th class="n">Tgl BAST</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
    </div>`;
  }).join('');
  el.innerHTML = `
    <section class="card">
      <h2>Ringkasan per Bulan <span class="rekap-tag">TA 2026</span></h2>
      <div class="sum-table rekap">
        <table>
          <thead>
            <tr>
              <th class="saldo">Saldo Awal${r.saldo_src === 'th_lalu' ? ' <span class="saldo-tag">th</span>' : ''}</th>
              ${MLBL.map(m => `<th class="n m">${m}</th>`).join('')}
              <th class="n tin strong">Total Belanja</th>
              <th class="n tba strong">Total Belanja+Awal</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="n saldo">${fmtID(r.saldo_awal)}</td>
              ${r.months.map(v => `<td class="n">${fmtID(v)}</td>`).join('')}
              <td class="n strong tot-in">${fmtID(r.total)}</td>
              <td class="n strong tba">${fmtID(r.total + r.saldo_awal)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <section class="card">
      <h2>Rincian Belanja <span class="rekap-count">${r.items.length} item</span></h2>
      ${sections || '<p class="page-sub">Tidak ada item belanja untuk TA 2026.</p>'}
    </section>`;
}

/* ---------- REKONSILIASI (sumber vs checklist, #/rekonsiliasi) ---------- */
async function renderRekonsiliasi() {
  rekActive = true;
  app.innerHTML = header('rekonsiliasi') + `
    <main class="wrap" id="main" tabindex="-1">
      <div class="running" id="rek-running"></div>
      <h1 class="page-title">Rekonsiliasi</h1>
      <p class="page-sub">Perbandingan Data antara yang di input di <b>SIMASET</b> dengan <b>Laporan Manual</b> (PP Pakai Habis) Pengurus Barang.</p>
      <section class="card admin-summary">
        <div class="sum-head">
          <h2>Rekonsiliasi <span class="rekap-tag">SIMASET vs Laporan Manual</span></h2>
          <div class="sum-actions">
            <input id="rek-search" class="search" type="search" placeholder="Cari nama / kode OPD…" aria-label="Cari OPD">
            <select id="rek-filter-s1" class="filter" aria-label="Filter status S1">
              <option value="all">S1: Semua</option>
              <option value="pk">S1: PK</option>
              <option value="cocok">S1: Cocok</option>
              <option value="beda">S1: Beda</option>
            </select>
            <select id="rek-filter-s2" class="filter" aria-label="Filter status S2">
              <option value="all">S2: Semua</option>
              <option value="pk">S2: PK</option>
              <option value="cocok">S2: Cocok</option>
              <option value="beda">S2: Beda</option>
            </select>
            <button id="rek-refresh" class="btn ghost icon-btn" type="button" title="Refresh" aria-label="Refresh">${ICON_REFRESH}</button>
          </div>
        </div>
        <p class="rekap-note">Klik ikon <span class="rek-exp rek-exp-static" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span> untuk melihat rincian rekonsiliasi perbulan.</p>
        <div id="rek-summary">${loadingBlock('Memuat…')}</div>
      </section>
    </main>
    ${footer()}`;
  const rekSearch = document.getElementById('rek-search');
  const rekFilterS1 = document.getElementById('rek-filter-s1');
  const rekFilterS2 = document.getElementById('rek-filter-s2');
  function applyRekFilters() {
    const q = rekSearch.value.trim().toLowerCase();
    const f1 = rekFilterS1.value;
    const f2 = rekFilterS2.value;
    document.querySelectorAll('#rek-tbody tr[data-search]').forEach(tr => {
      const okSearch = tr.dataset.search.includes(q);
      const okS1 = f1 === 'all' || tr.dataset.statusS1 === f1;
      const okS2 = f2 === 'all' || tr.dataset.statusS2 === f2;
      tr.style.display = (okSearch && okS1 && okS2) ? '' : 'none';
    });
  }
  // Pulihkan filter + search dari state sebelum navigate
  rekFilterS1.value = rekState.filterS1 || 'all';
  rekFilterS2.value = rekState.filterS2 || 'all';
  rekSearch.value = rekState.search;
  rekSearch.addEventListener('input', () => { rekState.search = rekSearch.value; applyRekFilters(); });
  rekFilterS1.addEventListener('change', () => { rekState.filterS1 = rekFilterS1.value; applyRekFilters(); });
  rekFilterS2.addEventListener('change', () => { rekState.filterS2 = rekFilterS2.value; applyRekFilters(); });
  // .sum-table.rek baru ada SETELAH loadRekonsiliasi() me-render tabel
  function attachRekScrollCapture() {
    const wrap = document.querySelector('.sum-table.rek');
    if (wrap) wrap.addEventListener('scroll', () => { rekState.tableScroll = wrap.scrollTop; }, { passive: true });
  }
  document.getElementById('rek-refresh').addEventListener('click', async () => {
    const btn = document.getElementById('rek-refresh');
    btn.disabled = true;
    rekFilterS1.value = 'all';
    rekFilterS2.value = 'all';
    rekState.filterS1 = 'all';
    rekState.filterS2 = 'all';
    await loadRekonsiliasi();
    applyRekFilters();
    attachRekScrollCapture();
    btn.disabled = false;
  });
  await loadRekonsiliasi();
  applyRekFilters();
  attachRekScrollCapture();
  const rekWrap = document.querySelector('.sum-table.rek');
  if (rekWrap) rekWrap.scrollTop = rekState.tableScroll;
  requestAnimationFrame(() => window.scrollTo(0, rekState.pageScroll));
}

async function loadRekonsiliasi() {
  const el = document.getElementById('rek-summary');
  try {
    const r = await api('/api/rekonsiliasi');
    renderRekonsiliasiRows(r);
  } catch (err) {
    el.innerHTML = `<div class="error-state">Gagal memuat: ${esc(err.message)}</div>`;
  }
}

function isCocokS1(d) {
  return d.sumber.saldo_awal === d.checklist.saldo_awal &&
    d.sumber.months.slice(0, 6).every((v, i) => v === d.checklist.months[i]);
}
function isCocokS2(d) {
  return d.sumber.months.slice(6, 12).every((v, i) => v === d.checklist.months[i + 6]);
}
function isCocok(d) {
  return isCocokS1(d) && isCocokS2(d);
}
// Ada data nyata di semester (bukan nol semua di kedua sisi)
function s1HasData(d) {
  return d.sumber.saldo_awal !== 0 || d.checklist.saldo_awal !== 0 ||
    d.sumber.months.slice(0, 6).some(v => v !== 0) || d.checklist.months.slice(0, 6).some(v => v !== 0);
}
function s2HasData(d) {
  return d.sumber.months.slice(6, 12).some(v => v !== 0) || d.checklist.months.slice(6, 12).some(v => v !== 0);
}
// Status per semester: 'pk' (belum ada data) | 'cocok' | 'beda'
function s1Status(d) {
  return !s1HasData(d) ? 'pk' : (isCocokS1(d) ? 'cocok' : 'beda');
}
function s2Status(d) {
  return !s2HasData(d) ? 'pk' : (isCocokS2(d) ? 'cocok' : 'beda');
}

// Ada data nyata (bukan cuma row kosong / nol semua) di salah satu sisi
function hasRealData(d) {
  return d.sumber.saldo_awal !== 0 || d.sumber.months.some(v => v !== 0) ||
         d.checklist.saldo_awal !== 0 || d.checklist.months.some(v => v !== 0);
}

function renderRekonsiliasiRows(r) {
  const el = document.getElementById('rek-summary');
  const sumRows = r.data.map(d => {
    const hasData = hasRealData(d);
    const s1 = s1Status(d);
    const s2 = s2Status(d);
    const statusKey = (s1 === 'pk' && s2 === 'pk') ? 'perlu' : (s1 === 'cocok' && s2 === 'cocok') ? 'cocok' : 'beda';
    const stCell = st => st === 'pk'
      ? '<span class="rek-st none">PK</span>'
      : st === 'cocok' ? '<span class="rek-st ok">Cocok</span>' : '<span class="rek-st bad">Beda</span>';
    const chev = hasData
      ? `<a class="rek-exp" href="#/rekonsiliasi/${encodeURIComponent(d.code)}" aria-label="Lihat rincian ${esc(d.name)}"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>`
      : '';
    return `<tr data-search="${esc((d.name + ' ' + d.code).toLowerCase())}" data-status="${statusKey}" data-status-s1="${s1}" data-status-s2="${s2}">
      <td class="stick"><span class="opd-name">${esc(d.name)}</span><span class="sum-code">${esc(d.code)}${chev}</span></td>
      <td class="n">${fmtID(d.sumber.saldo_awal)}</td>
      <td class="n">${fmtID(d.checklist.saldo_awal)}</td>
      <td class="n">${fmtID(d.sumber.total)}</td>
      <td class="n">${fmtID(d.checklist.total)}</td>
      <td class="n strong ${(d.selisih.saldo_awal + d.selisih.total) !== 0 ? 'neg' : ''}">${fmtID(d.selisih.saldo_awal + d.selisih.total)}</td>
      <td class="st">${stCell(s1)}</td>
      <td class="st">${stCell(s2)}</td>
    </tr>`;
  }).join('');

  const beda = r.data.filter(d => !(s1Status(d) === 'cocok' && s2Status(d) === 'cocok'));
  const s1c = r.data.filter(d => s1Status(d) === 'cocok').length;
  const s1b = r.data.filter(d => s1Status(d) === 'beda').length;
  const s1p = r.data.filter(d => s1Status(d) === 'pk').length;
  const s2c = r.data.filter(d => s2Status(d) === 'cocok').length;
  const s2b = r.data.filter(d => s2Status(d) === 'beda').length;
  const s2p = r.data.filter(d => s2Status(d) === 'pk').length;

  el.innerHTML = `
    <div class="sum-table rek">
      <table>
        <thead><tr>
          <th class="stick">OPD</th>
          <th class="n">Saldo Awal 2026 <span class="th-sub">SIMASET</span></th>
          <th class="n">Saldo Awal 2026 <span class="th-sub">Laporan Manual</span></th>
          <th class="n">Penerimaan <span class="th-sub">SIMASET</span></th>
          <th class="n">Penerimaan <span class="th-sub">Laporan Manual</span></th>
          <th class="n strong">Selisih</th>
          <th class="st">Status <span class="th-sub">S1 · Jan–Jun</span></th>
          <th class="st">Status <span class="th-sub">S2 · Jul–Des</span></th>
        </tr></thead>
        <tbody id="rek-tbody">${sumRows}</tbody>
      </table>
    </div>
    ${beda.length ? '' : '<p class="rekap-note">Semua OPD sudah cocok dengan SIMASET.</p>'}`;
  // running text ringkasan per-semester di atas header
  const run = document.getElementById('rek-running');
  if (run) {
    const txt = `S1 (Jan–Jun): <b class="st-c">${s1c}</b> Cocok · <b class="st-b">${s1b}</b> Beda · <b class="st-p">${s1p}</b> PK &nbsp;•&nbsp; S2 (Jul–Des): <b class="st-c">${s2c}</b> Cocok · <b class="st-b">${s2b}</b> Beda · <b class="st-p">${s2p}</b> PK &nbsp;•&nbsp; `;
    const copy = `<span>${txt}</span>`;
    run.innerHTML = `<div class="running-track">${copy.repeat(6)}</div>`;
  }
}

function buildRekDetail(d) {
  const all = [
    { label: 'Saldo Awal', s: d.sumber.saldo_awal, c: d.checklist.saldo_awal, sel: d.selisih.saldo_awal },
    ...MLBL.map((m, i) => ({ label: m, s: d.sumber.months[i], c: d.checklist.months[i], sel: d.selisih.months[i] })),
    { label: 'Total', s: d.sumber.saldo_awal + d.sumber.total, c: d.checklist.saldo_awal + d.checklist.total, sel: d.selisih.saldo_awal + d.selisih.total, total: true }
  ];
  const rows = all.map(row => `<tr class="${row.sel !== 0 ? 'diff' : ''}${row.total ? ' total' : ''}">
    <td class="lbl">${row.label}</td>
    <td class="n">${fmtID(row.s)}</td>
    <td class="n">${fmtID(row.c)}</td>
    <td class="n ${row.sel !== 0 ? 'neg' : ''}">${fmtID(row.sel)}</td>
  </tr>`).join('');
  return `<div class="rek-d-body">
    <table class="rek-table">
      <thead><tr><th>Komponen</th><th class="n">SIMASET</th><th class="n">Laporan Manual</th><th class="n">Selisih</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;
}

/* ---------- REKONSILIASI PER OPD (detail, #/rekonsiliasi/:code) ---------- */
async function renderRekonsiliasiOpd(code) {
  app.innerHTML = header('rekonsiliasi') + `
    <main class="wrap" id="main" tabindex="-1">
      <h1 class="page-title" id="rekopd-title">${esc(code)}</h1>
      <p class="page-sub"><a href="#/rekonsiliasi" class="back-link"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg> Kembali ke Rekonsiliasi</a></p>
      <div id="rekopd-body">${loadingBlock('Memuat…')}</div>
    </main>
    ${footer()}`;
  loadRekonsiliasiOpd(code);
}

async function loadRekonsiliasiOpd(code) {
  const el = document.getElementById('rekopd-body');
  try {
    const r = await api('/api/rekonsiliasi');
    const d = r.data.find(x => x.code === code);
    if (!d) { el.innerHTML = '<div class="error-state">OPD tidak ditemukan.</div>'; return; }
    renderRekonsiliasiOpdRows(d);
  } catch (err) {
    el.innerHTML = `<div class="error-state">Gagal memuat: ${esc(err.message)}</div>`;
  }
}

function renderRekonsiliasiOpdRows(d) {
  const el = document.getElementById('rekopd-body');
  const t = document.getElementById('rekopd-title'); if (t) t.textContent = d.name;
  const hasData = hasRealData(d);
  const selTotal = d.selisih.saldo_awal + d.selisih.total;
  const status = hasData
    ? (isCocok(d) ? '<span class="rek-st ok">Cocok</span>' : '<span class="rek-st bad">Beda</span>')
    : '<span class="rek-st none">Perlu dikonfirmasi</span>';
  el.innerHTML = `
    <section class="card">
      <div class="rek-d-status">
        <div>
          <h2 class="rek-d-h">${esc(d.name)}</h2>
          <span class="sum-code">${esc(d.code)}</span>
        </div>
        <div class="rek-d-status-right">
          ${status}
          <span class="rek-d-sel${selTotal !== 0 ? ' neg' : ''}">Selisih ${fmtID(selTotal)}</span>
        </div>
      </div>
      ${buildRekDetail(d)}
    </section>`;
}

/* ---------- ADMIN (tersembunyi, #/admin) ---------- */
let adminStock = {};
async function renderAdmin() {
  app.setAttribute('aria-busy', 'true');
  let me = { authenticated: false };
  try { me = await api('/api/admin/me'); } catch (e) {}
  if (!me.authenticated) return renderAdminLogin();
  return renderAdminPanel();
}
function renderAdminLogin() {
  app.innerHTML = header() + `
    <main class="wrap admin admin-auth" id="main" tabindex="-1">
      <div class="card login-card">
        <div class="login-head">
          <span class="login-badge">ADMIN</span>
          <h1 class="login-title">Rekonsiliasi <span>SIMASET</span></h1>
          <p class="login-sub">Area khusus admin. Isi <b>Saldo Akhir SIMASET 2026</b> per OPD, lalu cocokkan dengan saldo akhir dari Laporan Manual.</p>
        </div>
        <form id="admin-login-form" class="login-form">
          <div class="login-field">
            <label class="field-label" for="al-user">Username</label>
            <input type="text" id="al-user" autocomplete="username" required placeholder="admin">
          </div>
          <div class="login-field">
            <label class="field-label" for="al-pass">Password</label>
            <input type="password" id="al-pass" autocomplete="current-password" required placeholder="••••••••••">
          </div>
          <button type="submit" class="btn primary login-btn">Masuk</button>
          <div class="save-msg" id="al-msg" role="status" aria-live="polite"></div>
        </form>
      </div>
    </main>` + footer();
  document.getElementById('admin-login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const msg = document.getElementById('al-msg');
    msg.className = 'save-msg'; msg.textContent = 'Memeriksa…';
    try {
      await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ username: document.getElementById('al-user').value, password: document.getElementById('al-pass').value }) });
      renderAdmin();
    } catch (err) {
      msg.className = 'save-msg err'; msg.textContent = err.message;
    }
  });
}
async function renderAdminPanel() {
  app.innerHTML = header() + `
    <main class="wrap admin" id="main" tabindex="-1">
      <div class="admin-head">
        <div>
          <h1 class="page-title">Rekonsiliasi <span>SIMASET</span></h1>
          <p class="page-sub">Isi <b>Saldo Akhir SIMASET 2026</b> per OPD. Kolom <b>Selisih</b> terhitung otomatis terhadap Saldo Akhir Tahunan. Simpan per OPD atau semua sekaligus.</p>
        </div>
        <div class="admin-tools">
          <input id="opd-search-admin" class="search" type="search" placeholder="Cari nama / kode OPD…" aria-label="Cari nama atau kode OPD">
          <button class="btn ghost" id="admin-logout" type="button">Keluar</button>
        </div>
      </div>
      <div class="card admin-card">
        <div class="admin-table">
          <table>
            <thead><tr>
              <th class="opd-col">OPD</th>
              <th class="n">Saldo Akhir Tahunan</th>
              <th class="n">Saldo Akhir SIMASET 2026</th>
              <th class="n">Selisih</th>
              <th class="n">Aksi</th>
            </tr></thead>
            <tbody id="admin-tbody"><tr class="loading-row"><td colspan="5"><span class="spinner"></span>Memuat…</td></tr></tbody>
          </table>
        </div>
        <div class="admin-actions">
          <button class="btn primary" id="admin-save" type="button">Simpan Semua</button>
          <div class="save-msg" id="admin-msg" role="status" aria-live="polite"></div>
        </div>
      </div>
      <div class="card announce-card">
        <h2 class="announce-title">Pengumuman</h2>
        <p class="admin-sub">Pengumuman ini tampil sebagai pop-up di beranda saat kunjungan, bila ditulis dan diaktifkan.</p>
        <textarea id="announce-msg" class="announce-ta" rows="4" maxlength="2000" placeholder="Tulis pengumuman di sini…"></textarea>
        <label class="announce-toggle"><input type="checkbox" id="announce-enabled"> Aktifkan pengumuman</label>
        <div class="admin-actions">
          <button class="btn primary" id="announce-save" type="button">Simpan Pengumuman</button>
          <div class="save-msg" id="announce-out" role="status" aria-live="polite"></div>
        </div>
      </div>
    </main>` + footer();
  document.getElementById('admin-logout').addEventListener('click', async () => {
    try { await api('/api/admin/logout', { method: 'POST' }); } catch (e) {}
    renderAdminLogin();
  });
  document.getElementById('admin-save').addEventListener('click', saveAdmin);
  loadAnnouncement();
  document.getElementById('announce-save').addEventListener('click', saveAnnouncement);
  const searchEl = document.getElementById('opd-search-admin');
  searchEl.addEventListener('input', () => {
    const q = searchEl.value.trim().toLowerCase();
    document.querySelectorAll('#admin-tbody tr[data-code]').forEach(tr => {
      tr.style.display = tr.dataset.search.includes(q) ? '' : 'none';
    });
  });
  try {
    const data = await api('/api/admin/rekonsiliasi');
    adminStock = {};
    data.forEach(r => { adminStock[r.code] = r.stock_year; });
    document.getElementById('admin-tbody').innerHTML = data.map(r => `
      <tr data-code="${esc(r.code)}" data-search="${esc((r.name + ' ' + r.code).toLowerCase())}">
        <td class="opd-col"><span class="opd-name">${esc(r.name)}</span><span class="sum-code">${esc(r.code)}</span></td>
        <td class="n">${fmtID(r.stock_year)}</td>
        <td class="n"><input type="text" inputmode="decimal" class="num admin-inp" data-code="${esc(r.code)}" value="${fmtID(r.opname_simaset)}" aria-label="Saldo Akhir SIMASET 2026 ${esc(r.name)}"></td>
        <td class="n selisih" data-selisih="${esc(r.code)}">${fmtID(r.selisih)}</td>
        <td class="n"><button type="button" class="btn ghost admin-save-btn" data-code="${esc(r.code)}">Simpan</button></td>
      </tr>`).join('');
    document.querySelectorAll('#admin-tbody .admin-inp').forEach(inp => {
      inp.addEventListener('input', () => { inp.value = liveFormat(inp.value); updateAdminSelisih(inp.dataset.code); });
      inp.addEventListener('blur', () => { inp.value = fmtID(parseMoney(inp.value)); updateAdminSelisih(inp.dataset.code); });
    });
    document.querySelectorAll('#admin-tbody .admin-save-btn').forEach(btn => {
      btn.addEventListener('click', () => saveOne(btn.dataset.code));
    });
    app.setAttribute('aria-busy', 'false');
  } catch (err) {
    document.getElementById('admin-tbody').innerHTML = `<tr><td colspan="4" class="error-state">Gagal memuat: ${esc(err.message)}</td></tr>`;
    app.setAttribute('aria-busy', 'false');
  }
}
function updateAdminSelisih(code) {
  const inp = document.querySelector(`#admin-tbody .admin-inp[data-code="${code}"]`);
  const cell = document.querySelector(`#admin-tbody [data-selisih="${code}"]`);
  if (!inp || !cell) return;
  const sel = round2(parseMoney(inp.value) - (adminStock[code] || 0));
  cell.textContent = fmtID(sel);
  cell.classList.toggle('neg', sel < 0);
  cell.classList.toggle('zero', sel === 0);
}
async function loadAnnouncement() {
  try {
    const a = await api('/api/announcement');
    const ta = document.getElementById('announce-msg');
    const cb = document.getElementById('announce-enabled');
    if (ta) ta.value = a.message || '';
    if (cb) cb.checked = !!a.enabled;
  } catch (e) {}
}

async function saveAnnouncement() {
  const msg = document.getElementById('announce-out');
  const btn = document.getElementById('announce-save');
  const ta = document.getElementById('announce-msg');
  const cb = document.getElementById('announce-enabled');
  btn.disabled = true; msg.className = 'save-msg'; msg.textContent = 'Menyimpan…';
  try {
    const r = await api('/api/admin/announcement', { method: 'PUT', body: JSON.stringify({ message: ta.value, enabled: cb.checked }) });
    msg.className = 'save-msg ok'; msg.textContent = 'Tersimpan ✓';
    cb.checked = !!r.enabled;
  } catch (err) {
    msg.className = 'save-msg err'; msg.textContent = 'Gagal: ' + err.message;
  }
  btn.disabled = false;
}

async function saveAdmin() {
  const msg = document.getElementById('admin-msg');
  const btn = document.getElementById('admin-save');
  btn.disabled = true; msg.className = 'save-msg'; msg.textContent = 'Menyimpan…';
  try {
    const inputs = [...document.querySelectorAll('#admin-tbody .admin-inp')];
    await Promise.all(inputs.map(inp =>
      api('/api/admin/opname/' + encodeURIComponent(inp.dataset.code), { method: 'PUT', body: JSON.stringify({ opname_simaset: round2(parseMoney(inp.value)) }) })));
    msg.className = 'save-msg ok'; msg.textContent = 'Tersimpan ✓';
  } catch (err) {
    msg.className = 'save-msg err'; msg.textContent = 'Gagal: ' + err.message;
  }
  btn.disabled = false;
}
async function saveOne(code) {
  const btn = document.querySelector(`#admin-tbody .admin-save-btn[data-code="${code}"]`);
  const inp = document.querySelector(`#admin-tbody .admin-inp[data-code="${code}"]`);
  if (!btn || !inp) return;
  btn.disabled = true; btn.textContent = 'Menyimpan…';
  try {
    await api('/api/admin/opname/' + encodeURIComponent(code), { method: 'PUT', body: JSON.stringify({ opname_simaset: round2(parseMoney(inp.value)) }) });
    btn.textContent = 'Tersimpan ✓'; btn.classList.add('ok');
    setTimeout(() => { btn.textContent = 'Simpan'; btn.classList.remove('ok'); btn.disabled = false; }, 1500);
  } catch (err) {
    btn.textContent = 'Gagal'; btn.classList.add('err');
    setTimeout(() => { btn.textContent = 'Simpan'; btn.classList.remove('err'); btn.disabled = false; }, 1500);
  }
}

/* ---------- boot ---------- */
(async function init() {
  window.addEventListener('hashchange', render);
  document.addEventListener('click', e => {
    const sl = e.target.closest('.skip-link');
    if (!sl) return;
    e.preventDefault();
    document.getElementById('main')?.focus();
  });
  window.addEventListener('scroll', () => {
    if (rekActive) rekState.pageScroll = window.scrollY;
    if (rekapActive) rekapState.pageScroll = window.scrollY;
  }, { passive: true });
  document.addEventListener('click', guardHashNav);
  document.addEventListener('click', e => {
    const t = e.target.closest('.nav-toggle');
    const nav = document.getElementById('topnav');
    if (!nav) return;
    if (t) {
      const open = nav.classList.toggle('open');
      t.setAttribute('aria-expanded', open ? 'true' : 'false');
      return;
    }
    if (!e.target.closest('.topnav') && nav.classList.contains('open')) {
      nav.classList.remove('open');
      const btn = document.querySelector('.nav-toggle');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const nav = document.getElementById('topnav');
    const btn = document.querySelector('.nav-toggle');
    if (nav && nav.classList.contains('open')) {
      nav.classList.remove('open');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }
  });
  try {
    await loadOpds();
    try { currentUser = await api('/api/user/me'); } catch (e) { currentUser = { authenticated: false }; }
  } catch (e) {
    app.innerHTML = `<div class="boot-error">Gagal memuat aplikasi.<br>
      Pastikan server berjalan, lalu muat ulang halaman.</div>`;
    return;
  }
  wireUserMenu();
  render();
})();
