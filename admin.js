(function () {
  var R = window.RP, esc = R.esc, toast = R.toast;
  var m = location.pathname.match(/^\/([a-z0-9-]+)\/admin\/?$/);
  var SLUG = m && m[1];
  var KEY = 'rp_token_' + SLUG;
  var $ = function (id) { return document.getElementById(id); };
  var S = { token: localStorage.getItem(KEY), me: null, st: null, date: null, status: '', staff: '', calDate: null, range: 14, tab: 'bookings', cache: {} };
  var STATUS_TR = { beklemede: 'Bekliyor', onaylandi: 'Onaylı', tamamlandi: 'Tamamlandı', iptal: 'İptal', reddedildi: 'Reddedildi', gelmedi: 'Gelmedi' };
  var WD = [[1, 'Pzt'], [2, 'Sal'], [3, 'Çar'], [4, 'Per'], [5, 'Cum'], [6, 'Cmt'], [0, 'Paz']];

  document.getElementById('manifestLink') || (function () { var l = document.createElement('link'); l.rel = 'manifest'; l.href = '/' + SLUG + '/manifest.webmanifest'; document.head.appendChild(l); })();

  function api(path, method, body) {
    return fetch('/api/b/' + SLUG + '/' + path, { method: method || 'GET', headers: { 'Content-Type': 'application/json', 'x-token': S.token || '' }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (r.status === 401 && path !== 'admin/login') { logout(true); throw new Error('Oturum süresi doldu'); }
          if (!r.ok) throw new Error(d.error || 'İstek başarısız');
          return d;
        });
      });
  }
  function A(p, method, body) { return api('admin/' + p, method, body); }
  function today() { return S.me ? S.me.today : R.iso(new Date()); }
  function waLink(phone, text) { var n = R.waNum(phone); return 'https://wa.me/' + n + '?text=' + encodeURIComponent(text); }
  function svcNames(b) { return (b.services || []).map(function (s) { return s.name; }).join(' + ') || b.serviceName; }
  function endOf(b) { return R.fmt(R.toMin(b.time) + b.serviceDuration); }
  function catOf(b) { var s = S.st && b.services && S.st.services.filter(function (x) { return x.id === b.services[0].id; })[0]; return s ? s.category : 'genel'; }
  function longDate(d) { var x = R.parse(d); return x.getDate() + ' ' + R.MNL[x.getMonth()] + ' ' + R.DNL[x.getDay()]; }

  /* ---------- giriş / çıkış ---------- */
  function login() {
    $('loginError').textContent = '';
    api('admin/login', 'POST', { password: $('password').value }).then(function (d) {
      S.token = d.token; localStorage.setItem(KEY, d.token); $('password').value = ''; showDash();
    }).catch(function (e) { $('loginError').textContent = e.message; });
  }
  function logout(expired) {
    var t = S.token; S.token = null; localStorage.removeItem(KEY);
    if (t && !expired) fetch('/api/b/' + SLUG + '/admin/logout', { method: 'POST', headers: { 'x-token': t } }).catch(function () {});
    $('dashView').hidden = true; $('loginView').hidden = false; $('logoutBtn').hidden = true; $('custLink').hidden = true; $('nav').hidden = true;
    if (expired) $('loginError').textContent = 'Oturum süresi doldu, tekrar giriş yapın.';
  }
  function showDash() {
    Promise.all([A('me'), A('settings')]).then(function (r) {
      S.me = r[0]; S.st = r[1]; S.date = S.date || S.me.today; S.calDate = S.calDate || S.me.today;
      $('loginView').hidden = true; $('dashView').hidden = false; $('logoutBtn').hidden = false; $('nav').hidden = false;
      $('hTitle').textContent = S.me.name; $('hSub').textContent = S.me.typeLabel + ' · Randevu paneli'; document.title = S.me.name + ' — Panel';
      $('custLink').hidden = false; $('custLink').href = '/' + SLUG;
      document.documentElement.style.setProperty('--accent', S.st.accent);
      renderBanners(); showTab(S.tab || 'bookings');
    }).catch(function () {});
  }
  function renderBanners() {
    var h = '', me = S.me;
    if (me.demo) h += '<div class="banner blue">🎭 Bu bir <b>demo</b> işletmedir: veriler her gün yenilenir, şifre değiştirilemez. Gerçek işletmenizi süper panelden oluşturun.</div>';
    if (me.passIsDefault && !me.demo) h += '<div class="banner red">⚠️ Varsayılan şifreyi kullanıyorsunuz. <a href="#" id="goPw">Şifrenizi şimdi değiştirin</a>.</div>';
    if (!me.demo && me.daysLeft !== null && me.daysLeft <= 5) {
      var txt = me.daysLeft < 0 ? 'Aboneliğinizin süresi doldu' : me.daysLeft === 0 ? 'Aboneliğiniz bugün bitiyor' : 'Aboneliğinizin bitmesine ' + me.daysLeft + ' gün kaldı';
      h += '<div class="banner' + (me.daysLeft < 0 ? ' red' : '') + '">⏰ ' + txt + '.' + (me.contact ? ' <a target="_blank" rel="noopener" href="https://wa.me/' + me.contact + '">Yenilemek için yazın</a>' : '') + '</div>';
    }
    $('banners').innerHTML = h;
    if ($('goPw')) $('goPw').onclick = function (e) { e.preventDefault(); showTab('settings'); setTimeout(function () { var p = $('pwCard'); if (p) p.scrollIntoView({ behavior: 'smooth' }); }, 100); };
  }

  /* ---------- sekmeler ---------- */
  function showTab(name) {
    S.tab = name;
    ['bookings', 'calendar', 'customers', 'report', 'settings', 'share'].forEach(function (t) { $('tab-' + t).hidden = t !== name; });
    Array.prototype.forEach.call($('nav').querySelectorAll('button'), function (b) { b.classList.toggle('active', b.dataset.tab === name); });
    if (name === 'bookings') refresh(); else if (name === 'calendar') loadCal(); else if (name === 'customers') loadCust();
    else if (name === 'report') renderRange(), loadReport(); else if (name === 'settings') renderSettings(); else if (name === 'share') renderShare();
    window.scrollTo(0, 0);
  }
  $('nav').onclick = function (e) { var b = e.target.closest('button'); if (b) showTab(b.dataset.tab); };

  /* ---------- randevu kartı (liste + takvim penceresi ortak) ---------- */
  function card(b) {
    var d = b.status, acts = '', now = d === 'beklemede' || d === 'onaylandi';
    if (d === 'beklemede') acts += btn('status', b, 'onaylandi', '✓ Onayla', 'success') + btn('status', b, 'reddedildi', 'Reddet', 'danger');
    if (d === 'onaylandi') {
      if (b.started) acts += btn('status', b, 'tamamlandi', '✓ Tamamlandı', 'info') + btn('status', b, 'gelmedi', 'Gelmedi', 'warn');
      else acts += btn('status', b, 'tamamlandi', '✓ Tamamlandı', 'info');
      acts += btn('status', b, 'iptal', 'İptal', 'danger');
    }
    if (now) acts += btn('move', b, '', '↔ Taşı', 'ghost');
    if (!now && d !== 'tamamlandi') acts += btn('status', b, 'beklemede', '↺ Geri al', 'ghost');
    if (b.phone) {
      var msg = 'Merhaba ' + b.name + ', ' + S.me.name + ' randevunuz: ' + longDate(b.date) + ' saat ' + b.time + ' (' + svcNames(b) + ').' + (now ? ' Görüşmek üzere!' : '');
      acts += '<a class="btn btn-sm btn-wa" target="_blank" rel="noopener" href="' + esc(waLink(b.phone, msg)) + '">💬</a><a class="btn btn-sm btn-ghost" href="tel:' + esc(b.phone.replace(/\s/g, '')) + '">📞</a>';
    }
    acts += btn('del', b, '', '🗑', 'ghost');
    var lines = (b.services || []).map(function (s) { return '<span class="chip">' + R.icon(s) + ' ' + esc(s.name) + '</span>'; }).join('');
    return '<div class="booking s-' + d + '"><div class="top"><div><span class="time">' + b.time + '–' + endOf(b) + '</span> <span class="badge badge-' + d + '">' + STATUS_TR[d] + '</span></div>' +
      '<div style="text-align:right;font-weight:800">' + (b.servicePrice ? R.money(b.servicePrice) : '') + '</div></div>' +
      '<div style="font-weight:700;margin-top:2px">' + esc(b.name) + (b.noShows ? ' <span class="badge badge-gelmedi">' + b.noShows + '× gelmedi</span>' : '') + '</div>' +
      '<div class="lines">' + lines + '</div>' +
      '<div class="meta">' + (b.staffName ? '💈 ' + esc(b.staffName) + ' · ' : '') + (b.phone ? esc(b.phone) + ' · ' : '') + '<span title="Randevu kodu">#' + esc(b.code) + '</span>' + (b.source === 'admin' ? ' · elle eklendi' : '') + ' · ' + b.serviceDuration + ' dk' + (b.date !== S.date && S.tab === 'bookings' ? ' · ' + R.trDate(b.date) : '') + '</div>' +
      (b.note ? '<div class="meta">📝 ' + esc(b.note) + '</div>' : '') + '<div class="actions">' + acts + '</div></div>';
  }
  function btn(a, b, v, label, cls) { return '<button class="btn btn-sm btn-' + cls + '" data-a="' + a + '" data-id="' + b.id + '" data-v="' + v + '">' + label + '</button>'; }
  function act(a, id, v) {
    var b = (S.cache[id]);
    if (a === 'status') {
      if (v === 'iptal' && !confirm('Randevu iptal edilsin mi?')) return;
      if (v === 'gelmedi' && !confirm('Müşteri gelmedi olarak işaretlensin mi? (Tekrar eden gelmemelerde online randevu engellenebilir)')) return;
      A('bookings/' + id, 'PATCH', { status: v }).then(function () { closeModal(); toast('Güncellendi'); reload(); }).catch(function (e) { toast(e.message, 3500); });
    } else if (a === 'del') {
      if (!confirm('Bu randevu kalıcı olarak silinsin mi?')) return;
      A('bookings/' + id, 'DELETE').then(function () { closeModal(); toast('Silindi'); reload(); }).catch(function (e) { toast(e.message); });
    } else if (a === 'move' && b) moveModal(b);
  }
  function reload() { loadStats(); if (S.tab === 'calendar') loadCal(); else if (S.tab === 'customers') loadCust(); else refresh(); }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-a]'); if (!t) return;
    act(t.dataset.a, t.dataset.id, t.dataset.v);
  });

  /* ---------- modal ---------- */
  function openModal(html) { $('modalRoot').innerHTML = '<div class="modal-bg" id="mbg"><div class="modal">' + html + '</div></div>'; $('mbg').onclick = function (e) { if (e.target === $('mbg')) closeModal(); }; }
  function closeModal() { $('modalRoot').innerHTML = ''; }
  function staffOptions(sel, all) {
    var o = all ? '<option value="">Tüm salon</option>' : '';
    return o + S.st.staff.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === sel ? ' selected' : '') + '>' + esc(x.name) + (x.title ? ' — ' + esc(x.title) : '') + '</option>'; }).join('');
  }

  function moveModal(b) {
    openModal('<h2>Randevuyu taşı</h2><p class="muted">' + esc(b.name) + ' · ' + esc(svcNames(b)) + ' (' + b.serviceDuration + ' dk)</p>' +
      '<div class="row"><div><label for="mvD">Tarih</label><input type="date" id="mvD" value="' + b.date + '" min="' + today() + '"></div><div><label for="mvT">Saat</label><input type="time" id="mvT" value="' + b.time + '" step="300"></div></div>' +
      (S.st.staff.length ? '<label for="mvS">Uzman</label><select id="mvS">' + staffOptions(b.staffId) + '</select>' : '') +
      '<div id="mvMsg"></div><div class="row"><button class="btn btn-outline" id="mvX">Vazgeç</button><button class="btn btn-primary" id="mvOk">Taşı</button></div>' +
      '<p class="small" style="margin:10px 0 0">Taşıdıktan sonra müşteriye WhatsApp ile bildirmeyi unutmayın.</p>');
    $('mvX').onclick = closeModal;
    $('mvOk').onclick = function () {
      var body = { date: $('mvD').value, time: $('mvT').value }; if ($('mvS')) body.staffId = $('mvS').value;
      A('bookings/' + b.id, 'PATCH', body).then(function () { closeModal(); toast('Taşındı'); S.date = body.date; if (S.tab === 'calendar') S.calDate = body.date; reload(); })
        .catch(function (e) { $('mvMsg').innerHTML = '<div class="result-box error">' + esc(e.message) + '</div>'; });
    };
  }

  function addModal(pre) {
    pre = pre || {};
    var cats = {}, list = '';
    S.st.services.forEach(function (s) { (cats[s.category] = cats[s.category] || []).push(s); });
    Object.keys(cats).forEach(function (c) {
      list += (Object.keys(cats).length > 1 ? '<div class="tgroup">' + esc(R.CAT[c]) + '</div>' : '') + cats[c].map(function (s) {
        return '<label class="check" style="padding:6px 0"><input type="checkbox" class="addSvc" value="' + esc(s.id) + '"> ' + R.icon(s) + ' ' + esc(s.name) + ' <span class="small">(' + s.duration + ' dk' + (s.price ? ' · ' + R.money(s.price) : '') + ')</span></label>';
      }).join('');
    });
    openModal('<h2>Yeni randevu</h2><p class="muted">Telefonla / yüz yüze gelen müşteriyi ekleyin. Onaylı kaydedilir.</p>' +
      '<label>Hizmetler</label><div style="margin-bottom:12px;max-height:220px;overflow:auto">' + list + '</div>' +
      '<div class="row"><div><label for="adD">Tarih</label><input type="date" id="adD" value="' + (pre.date || S.date) + '"></div><div><label for="adT">Saat</label><input type="time" id="adT" value="' + (pre.time || '') + '" step="300"></div></div>' +
      (S.st.staff.length ? '<label for="adS">Uzman</label><select id="adS">' + staffOptions(pre.staffId) + '</select>' : '') +
      '<label for="adN">Ad Soyad</label><input type="text" id="adN" maxlength="60" placeholder="Müşteri adı">' +
      '<label for="adP">Telefon (isteğe bağlı)</label><input type="tel" id="adP" inputmode="tel" placeholder="05xx xxx xx xx">' +
      '<label for="adNo">Not</label><input type="text" id="adNo" maxlength="200">' +
      '<div id="adMsg"></div><div class="row"><button class="btn btn-outline" id="adX">Vazgeç</button><button class="btn btn-primary" id="adOk">Kaydet</button></div>');
    $('adX').onclick = closeModal;
    $('adOk').onclick = function () {
      var sel = Array.prototype.map.call(document.querySelectorAll('.addSvc:checked'), function (c) { return c.value; });
      var body = { serviceIds: sel, date: $('adD').value, time: $('adT').value, name: $('adN').value, phone: $('adP').value, note: $('adNo').value }; if ($('adS')) body.staffId = $('adS').value;
      A('bookings', 'POST', body).then(function () { closeModal(); toast('Randevu eklendi'); S.date = body.date; if (S.tab === 'calendar') S.calDate = body.date; reload(); })
        .catch(function (e) { $('adMsg').innerHTML = '<div class="result-box error">' + esc(e.message) + '</div>'; });
    };
  }

  /* ---------- randevular sekmesi ---------- */
  function loadStats() {
    A('stats').then(function (s) {
      var c = [[s.today, 'Bugün'], [s.pending, 'Bekleyen'], [s.approved, 'Onaylı (yaklaşan)'], [s.completed, 'Tamamlanan'], [s.waitlist, 'Bekleme listesi'], [R.money(s.revenueMonth), 'Bu ay (tahmini ciro)']];
      $('stats').innerHTML = c.map(function (x) { return '<div class="stat"><div class="num">' + x[0] + '</div><div class="lbl">' + x[1] + '</div></div>'; }).join('');
      $('navDot').hidden = !s.pending; $('navDot').textContent = s.pending;
    }).catch(function () {});
  }
  function renderQuick() {
    var t = today(), h = '';
    for (var i = 0; i < 7; i++) { var d = R.shift(t, i), x = R.parse(d); h += '<button data-d="' + d + '" class="' + (S.date === d ? 'on' : '') + '">' + (i === 0 ? 'Bugün' : i === 1 ? 'Yarın' : R.DN[x.getDay()] + ' ' + x.getDate()) + '</button>'; }
    h += '<button data-d="pick" class="' + (S.date < t || S.date > R.shift(t, 6) ? 'on' : '') + '">📅 Tarih</button>';
    $('quickDays').innerHTML = h;
    $('quickDays').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.d === 'pick') { var v = prompt('Tarih (GG.AA.YYYY)', R.trDate(S.date)); var p = (v || '').match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/); if (p) { S.date = p[3] + '-' + p[2].padStart(2, '0') + '-' + p[1].padStart(2, '0'); refresh(); } return; }
      S.date = b.dataset.d; refresh();
    };
  }
  function renderSegs() {
    var sts = [['', 'Hepsi'], ['beklemede', 'Bekleyen'], ['onaylandi', 'Onaylı'], ['tamamlandi', 'Tamamlanan'], ['iptal', 'İptal'], ['gelmedi', 'Gelmedi']];
    $('statusSeg').innerHTML = sts.map(function (s) { return '<button data-s="' + s[0] + '" class="' + (S.status === s[0] ? 'on' : '') + '">' + s[1] + '</button>'; }).join('');
    $('statusSeg').onclick = function (e) { var b = e.target.closest('button'); if (b) { S.status = b.dataset.s; refresh(); } };
    var sg = $('staffSeg'); sg.hidden = !S.st.staff.length;
    if (S.st.staff.length) {
      sg.innerHTML = '<button data-u="" class="' + (!S.staff ? 'on' : '') + '">Tüm uzmanlar</button>' + S.st.staff.map(function (x) { return '<button data-u="' + esc(x.id) + '" class="' + (S.staff === x.id ? 'on' : '') + '">' + esc(x.name) + '</button>'; }).join('');
      sg.onclick = function (e) { var b = e.target.closest('button'); if (b) { S.staff = b.dataset.u; refresh(); } };
    }
  }
  var rtimer;
  function refresh() {
    if (!S.me) return;
    var q = $('filterQ').value.trim();
    $('dateLabel').innerHTML = longDate(S.date) + '<small>' + (S.date === today() ? 'Bugün' : S.date === R.shift(today(), 1) ? 'Yarın' : R.trDate(S.date)) + '</small>';
    renderQuick(); renderSegs(); loadStats();
    var path = 'bookings?' + (q ? 'q=' + encodeURIComponent(q) : 'date=' + S.date) + (S.status ? '&status=' + S.status : '') + (S.staff ? '&staff=' + encodeURIComponent(S.staff) : '');
    A(path).then(function (list) {
      S.cache = {}; list.forEach(function (b) { S.cache[b.id] = b; });
      $('list').innerHTML = list.length ? list.map(card).join('') : '<div class="empty"><span class="ic">📭</span>' + (q ? 'Sonuç bulunamadı' : 'Bu gün için randevu yok') + '</div>';
    }).catch(function (e) { $('list').innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
    if (!q) A('waitlist?date=' + S.date).then(renderWait).catch(function () {}); else $('waitCard').innerHTML = '';
    clearTimeout(rtimer); rtimer = setTimeout(function () { if (S.tab === 'bookings' && !document.hidden && !$('modalRoot').innerHTML) refresh(); }, 60000);
  }
  function renderWait(list) {
    if (!list.length) { $('waitCard').innerHTML = ''; return; }
    $('waitCard').innerHTML = '<div class="card"><h2>⏳ Bekleme listesi (' + list.length + ')</h2><p class="muted">Yer açılırsa bu kişilere WhatsApp’tan haber verin.</p>' + list.map(function (w) {
      var msg = 'Merhaba ' + w.name + ', ' + S.me.name + ' için ' + longDate(w.date) + ' gününe bekleme listesindeydiniz. Yer açıldı, randevu almak ister misiniz? ' + location.origin + '/' + SLUG;
      return '<div style="display:flex;gap:8px;align-items:center;padding:8px 0;border-top:1px solid var(--border)"><div style="flex:1;min-width:0"><b>' + esc(w.name) + '</b><div class="small">' + esc(w.serviceName) + (w.staffName ? ' · ' + esc(w.staffName) : '') + ' · ' + esc(w.phone) + '</div></div>' +
        '<a class="btn btn-sm btn-wa" target="_blank" rel="noopener" href="' + esc(waLink(w.phone, msg)) + '">Haber ver</a><button class="btn btn-sm btn-ghost" data-w="' + w.id + '">✕</button></div>';
    }).join('') + '</div>';
    Array.prototype.forEach.call($('waitCard').querySelectorAll('[data-w]'), function (b) { b.onclick = function () { A('waitlist/' + b.dataset.w, 'DELETE').then(refresh); }; });
  }
  $('prevDay').onclick = function () { S.date = R.shift(S.date, -1); refresh(); };
  $('nextDay').onclick = function () { S.date = R.shift(S.date, 1); refresh(); };
  $('filterQ').addEventListener('input', function () { clearTimeout($('filterQ')._t); $('filterQ')._t = setTimeout(refresh, 300); });
  $('addBtn').onclick = function () { addModal({ date: S.date }); };
  $('remBtn').onclick = function () {
    var d = R.shift(today(), 1);
    A('bookings?date=' + d).then(function (l) {
      l = l.filter(function (b) { return (b.status === 'onaylandi' || b.status === 'beklemede') && b.phone; });
      openModal('<h2>Yarınki hatırlatmalar</h2><p class="muted">' + longDate(d) + ' · her satırdaki butona dokunun, mesaj WhatsApp’ta hazır açılır.</p>' + (l.length ? l.map(function (b) {
        var msg = 'Merhaba ' + b.name + ', yarın ' + b.time + ' saatinde ' + S.me.name + ' randevunuz var (' + svcNames(b) + '). Gelemeyecekseniz lütfen haber verin 🙏';
        return '<div style="display:flex;gap:8px;align-items:center;padding:8px 0;border-top:1px solid var(--border)"><div style="flex:1"><b>' + b.time + '</b> ' + esc(b.name) + '<div class="small">' + esc(svcNames(b)) + '</div></div><a class="btn btn-sm btn-wa" target="_blank" rel="noopener" href="' + esc(waLink(b.phone, msg)) + '">Gönder</a></div>';
      }).join('') : '<div class="empty">Yarın için telefonlu randevu yok</div>') + '<button class="btn btn-outline" style="margin-top:12px" id="rmX">Kapat</button>');
      $('rmX').onclick = closeModal;
    });
  };

  /* ---------- takvim (usta sütunlu çizelge) ---------- */
  var PPM = 1.15;
  function loadCal() {
    var d = S.calDate;
    $('cLabel').innerHTML = longDate(d) + '<small>' + (d === today() ? 'Bugün' : R.trDate(d)) + '</small>';
    Promise.all([A('bookings?date=' + d), A('blocks')]).then(function (r) {
      S.cache = {}; r[0].forEach(function (b) { S.cache[b.id] = b; });
      drawCal(d, r[0].filter(function (b) { return ['iptal', 'reddedildi', 'gelmedi'].indexOf(b.status) < 0; }), r[1]);
      $('blockList').innerHTML = r[1].length ? '<div class="card"><h2>Kapalı saatler / izinler</h2>' + r[1].map(function (k) {
        return '<div style="display:flex;gap:8px;align-items:center;padding:8px 0;border-top:1px solid var(--border)"><div style="flex:1"><b>' + R.trDate(k.date) + '</b> ' + (k.start === '00:00' && k.end === '23:59' ? 'Tüm gün' : k.start + '–' + k.end) + ' · ' + (k.staffName ? esc(k.staffName) : 'Tüm salon') + (k.reason ? '<div class="small">' + esc(k.reason) + '</div>' : '') + '</div><button class="btn btn-sm btn-danger" data-k="' + k.id + '">Kaldır</button></div>';
      }).join('') + '</div>' : '';
      Array.prototype.forEach.call($('blockList').querySelectorAll('[data-k]'), function (b) { b.onclick = function () { A('blocks/' + b.dataset.k, 'DELETE').then(function () { toast('Kaldırıldı'); loadCal(); }); }; });
    }).catch(function (e) { $('calBox').innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  }
  function drawCal(d, bks, blocks) {
    var st = S.st, wd = R.parse(d).getDay(), cols = st.staff.length ? st.staff : [{ id: '', name: 'Salon', title: '', start: '', end: '', offWeekdays: [] }];
    var dayClosed = st.closedWeekdays.indexOf(wd) > -1 || st.closedDates.indexOf(d) > -1;
    var minM = 1440, maxM = 0;
    cols.forEach(function (c) { minM = Math.min(minM, R.toMin(c.start || st.workingHours.start)); maxM = Math.max(maxM, R.toMin(c.end || st.workingHours.end)); });
    minM = Math.floor(minM / 60) * 60; maxM = Math.ceil(maxM / 60) * 60;
    var H = (maxM - minM) * PPM, y = function (m) { return (m - minM) * PPM; };
    var axis = '', lines = '';
    for (var m = minM; m <= maxM; m += 60) { axis += '<div style="top:' + y(m) + 'px">' + R.fmt(m) + '</div>'; lines += '<div class="cal-line" style="top:' + y(m) + 'px"></div>'; }
    var html = '<div class="cal"><div class="cal-axis"><div style="position:relative;margin-top:46px;height:' + H + 'px">' + axis + '</div></div>';
    cols.forEach(function (c) {
      var open = R.toMin(c.start || st.workingHours.start), close = R.toMin(c.end || st.workingHours.end), off = dayClosed || (c.offWeekdays || []).indexOf(wd) > -1, ev = '';
      if (off) ev += '<div class="cal-off" style="top:0;height:' + H + 'px"></div><div class="cal-block" style="top:6px;height:34px;background:#f1f5f9">' + (dayClosed ? 'Kapalı gün' : 'İzin günü') + '</div>';
      else {
        if (open > minM) ev += '<div class="cal-off" style="top:0;height:' + y(open) + 'px"></div>';
        if (close < maxM) ev += '<div class="cal-off" style="top:' + y(close) + 'px;height:' + (H - y(close)) + 'px"></div>';
        if (st.breakStart && st.breakEnd) ev += '<div class="cal-block" style="top:' + y(R.toMin(st.breakStart)) + 'px;height:' + (R.toMin(st.breakEnd) - R.toMin(st.breakStart)) * PPM + 'px">☕ Mola</div>';
      }
      blocks.filter(function (k) { return k.date === d && (!k.staffId || k.staffId === c.id); }).forEach(function (k) {
        var a = Math.max(minM, R.toMin(k.start)), e = Math.min(maxM, R.toMin(k.end));
        ev += '<div class="cal-block" data-k="' + k.id + '" style="top:' + y(a) + 'px;height:' + (e - a) * PPM + 'px">⛔ ' + esc(k.reason || 'Kapalı') + '</div>';
      });
      bks.filter(function (b) { return (b.staffId || '') === c.id || !st.staff.length; }).forEach(function (b) {
        var s = R.toMin(b.time), h = Math.max(22, b.serviceDuration * PPM - 2);
        ev += '<div class="cal-ev s-' + b.status + ' cat-' + catOf(b) + '" data-b="' + b.id + '" style="top:' + y(s) + 'px;height:' + h + 'px"><b>' + b.time + ' ' + esc(b.name) + '</b>' + esc(svcNames(b)) + '</div>';
      });
      html += '<div class="cal-col"><div class="cal-head">' + esc(c.name) + '<small>' + esc(c.title || (c.start ? c.start + '–' + c.end : '')) + '</small></div><div class="cal-body" data-u="' + esc(c.id) + '" style="height:' + H + 'px">' + lines + ev + '</div></div>';
    });
    $('calBox').innerHTML = html + '</div>';
    var calEl = $('calBox').querySelector('.cal'), nowD = new Date();
    if (calEl) calEl.scrollTop = d === today() ? Math.max(0, y(nowD.getHours() * 60 + nowD.getMinutes()) - 90) : 0;
    if (d === today()) {
      var n = new Date(), nm = n.getHours() * 60 + n.getMinutes();
      if (nm > minM && nm < maxM) Array.prototype.forEach.call($('calBox').querySelectorAll('.cal-body'), function (b) { var l = document.createElement('div'); l.className = 'cal-now'; l.style.top = y(nm) + 'px'; b.appendChild(l); });
    }
    $('calBox').onclick = function (e) {
      var ev = e.target.closest('[data-b]'), bl = e.target.closest('[data-k]'), body = e.target.closest('.cal-body');
      if (ev) { var b = S.cache[ev.dataset.b]; if (b) openModal(card(b) + '<button class="btn btn-outline" style="margin-top:10px" id="evX">Kapat</button>'), $('evX').onclick = closeModal; }
      else if (bl) { if (confirm('Bu kapalı saati kaldırmak istiyor musunuz?')) A('blocks/' + bl.dataset.k, 'DELETE').then(function () { toast('Kaldırıldı'); loadCal(); }); }
      else if (body && !e.target.closest('.cal-off')) {
        var off = e.clientY - body.getBoundingClientRect().top, mm = minM + Math.floor(off / PPM / st.slotMinutes) * st.slotMinutes;
        addModal({ date: d, time: R.fmt(mm), staffId: body.dataset.u });
      }
    };
  }
  $('cPrev').onclick = function () { S.calDate = R.shift(S.calDate, -1); loadCal(); };
  $('cNext').onclick = function () { S.calDate = R.shift(S.calDate, 1); loadCal(); };
  $('cToday').onclick = function () { S.calDate = today(); loadCal(); };
  $('cAdd').onclick = function () { addModal({ date: S.calDate }); };
  $('blockBtn').onclick = function () {
    openModal('<h2>Saat / gün kapat</h2><p class="muted">İzin, öğle arası, özel iş… Bu aralıkta müşteri randevu alamaz.</p>' +
      '<label for="bkD">Tarih</label><input type="date" id="bkD" value="' + S.calDate + '" min="' + today() + '">' +
      '<label class="check" style="margin-bottom:12px"><input type="checkbox" id="bkAll"> Tüm gün kapalı</label>' +
      '<div class="row" id="bkTimes"><div><label for="bkS">Başlangıç</label><input type="time" id="bkS" value="12:00" step="300"></div><div><label for="bkE">Bitiş</label><input type="time" id="bkE" value="13:00" step="300"></div></div>' +
      (S.st.staff.length ? '<label for="bkU">Kimin için</label><select id="bkU">' + staffOptions('', true) + '</select>' : '') +
      '<label for="bkR">Neden (isteğe bağlı)</label><input type="text" id="bkR" maxlength="60" placeholder="İzin, doktor, öğle arası…">' +
      '<div id="bkMsg"></div><div class="row"><button class="btn btn-outline" id="bkX">Vazgeç</button><button class="btn btn-primary" id="bkOk">Kapat</button></div>');
    $('bkAll').onchange = function () { $('bkTimes').hidden = this.checked; };
    $('bkX').onclick = closeModal;
    $('bkOk').onclick = function () {
      A('blocks', 'POST', { date: $('bkD').value, allDay: $('bkAll').checked, start: $('bkS').value, end: $('bkE').value, staffId: $('bkU') ? $('bkU').value : '', reason: $('bkR').value })
        .then(function () { S.calDate = $('bkD').value || S.calDate; closeModal(); toast('Kapatıldı'); loadCal(); })
        .catch(function (e) { $('bkMsg').innerHTML = '<div class="result-box error">' + esc(e.message) + '</div>'; });
    };
  };

  /* ---------- müşteriler (CRM) ---------- */
  function loadCust() {
    var q = $('custQ').value.trim();
    A('customers?q=' + encodeURIComponent(q)).then(function (l) {
      S.custs = {}; l.forEach(function (c) { S.custs[c.key] = c; });
      $('custList').innerHTML = l.length ? l.map(function (c) {
        return '<div class="cust" data-c="' + esc(c.key) + '"><div class="avatar">' + esc(R.initials(c.name)) + '</div><div class="grow"><div class="nm">' + esc(c.name) + (c.note ? ' 📝' : '') + '</div><div class="small">' + esc(c.phone || 'telefon yok') + ' · ' + c.visits + ' ziyaret' + (c.spent ? ' · ' + R.money(c.spent) : '') + (c.lastVisit ? ' · son ' + R.trDate(c.lastVisit) : '') + '</div></div>' +
          (c.noShows ? '<span class="badge badge-gelmedi">' + c.noShows + '× gelmedi</span>' : '') + (c.upcoming ? '<span class="badge badge-onaylandi">' + c.upcoming + ' randevu</span>' : '') + '</div>';
      }).join('') : '<div class="empty"><span class="ic">👥</span>Henüz müşteri yok</div>';
    }).catch(function (e) { $('custList').innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  }
  $('custQ').addEventListener('input', function () { clearTimeout($('custQ')._t); $('custQ')._t = setTimeout(loadCust, 300); });
  $('custList').onclick = function (e) {
    var el = e.target.closest('[data-c]'); if (!el) return;
    var c = S.custs[el.dataset.c];
    var hist = c.canNote ? A('bookings?q=' + encodeURIComponent(c.key)) : Promise.resolve([]);
    hist.then(function (h) {
      S.cache = {}; h.forEach(function (b) { S.cache[b.id] = b; });
      openModal('<div style="display:flex;gap:12px;align-items:center;margin-bottom:12px"><div class="avatar">' + esc(R.initials(c.name)) + '</div><div><h2>' + esc(c.name) + '</h2><div class="small">' + esc(c.phone || '') + '</div></div></div>' +
        '<div class="kpi"><div class="stat"><div class="num">' + c.visits + '</div><div class="lbl">Ziyaret</div></div><div class="stat"><div class="num">' + R.money(c.spent) + '</div><div class="lbl">Harcama</div></div><div class="stat"><div class="num">' + c.noShows + '</div><div class="lbl">Gelmedi</div></div><div class="stat"><div class="num">' + c.cancels + '</div><div class="lbl">İptal</div></div></div>' +
        (c.canNote ? '<label for="cNote">Özel not (sadece siz görürsünüz)</label><textarea id="cNote" maxlength="300" placeholder="Örn. 1 numara yan, sakal şekli kısa • boya tonu 7.1 • hassas cilt">' + esc(c.note) + '</textarea><button class="btn btn-primary btn-sm" id="cNoteSave" style="margin-bottom:14px">Notu kaydet</button>' : '') +
        (c.phone ? '<div class="row" style="margin-bottom:12px"><a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="' + esc(waLink(c.phone, 'Merhaba ' + c.name + ', ')) + '">💬 WhatsApp</a><a class="btn btn-outline btn-sm" href="tel:' + esc(c.phone.replace(/\s/g, '')) + '">📞 Ara</a></div>' : '') +
        (h.length ? '<label>Geçmiş</label>' + h.slice(0, 12).map(function (b) { return '<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid var(--border);font-size:.86rem"><span>' + R.trDate(b.date) + ' ' + b.time + ' · ' + esc(svcNames(b)) + '</span><span class="badge badge-' + b.status + '">' + STATUS_TR[b.status] + '</span></div>'; }).join('') : '') +
        '<button class="btn btn-outline" style="margin-top:14px" id="cX">Kapat</button>');
      $('cX').onclick = closeModal;
      if ($('cNoteSave')) $('cNoteSave').onclick = function () { A('customers/' + c.key, 'PATCH', { note: $('cNote').value }).then(function () { toast('Not kaydedildi'); loadCust(); }).catch(function (e) { toast(e.message); }); };
    });
  };

  /* ---------- rapor (SVG grafikler) ---------- */
  function renderRange() {
    $('rangeSeg').innerHTML = [[7, 'Son 7 gün'], [14, '14 gün'], [30, '30 gün'], [90, '90 gün']].map(function (r) { return '<button data-r="' + r[0] + '" class="' + (S.range === r[0] ? 'on' : '') + '">' + r[1] + '</button>'; }).join('');
    $('rangeSeg').onclick = function (e) { var b = e.target.closest('button'); if (b) { S.range = +b.dataset.r; renderRange(); loadReport(); } };
  }
  function barChart(vals, labels, fmtv) {
    var W = 600, Hh = 150, pad = 22, n = vals.length, max = Math.max.apply(null, vals.concat([1])), bw = (W - 10) / n, s = '';
    for (var i = 0; i < n; i++) {
      var h = Math.round(vals[i] / max * (Hh - pad - 14)), x = 5 + i * bw;
      s += '<rect x="' + (x + bw * 0.18) + '" y="' + (Hh - pad - h) + '" width="' + bw * 0.64 + '" height="' + h + '" rx="3" fill="var(--accent)" opacity="' + (vals[i] ? 1 : .25) + '"/>';
      if (vals[i] && n <= 31) s += '<text x="' + (x + bw / 2) + '" y="' + (Hh - pad - h - 3) + '" text-anchor="middle">' + (fmtv ? fmtv(vals[i]) : vals[i]) + '</text>';
      if (n <= 14 || i % Math.ceil(n / 14) === 0) s += '<text x="' + (x + bw / 2) + '" y="' + (Hh - 6) + '" text-anchor="middle">' + labels[i] + '</text>';
    }
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + Hh + '" role="img">' + s + '</svg>';
  }
  function hbars(rows, valFn, subFn) {
    var max = Math.max.apply(null, rows.map(valFn).concat([1]));
    return rows.map(function (r) { return '<div class="hbar"><span class="nm" title="' + esc(r.name) + '">' + esc(r.name) + '</span><span class="track"><i style="width:' + Math.round(valFn(r) / max * 100) + '%"></i></span><span class="v">' + subFn(r) + '</span></div>'; }).join('');
  }
  function loadReport() {
    A('report?days=' + S.range).then(function (r) {
      var k = r.kpi, kp = [[k.bookings, 'Randevu'], [R.money(k.revenue), 'Gerçekleşen ciro'], [R.money(k.avgTicket), 'Ortalama sepet'], [k.customers, 'Farklı müşteri'], [k.completed, 'Tamamlanan'], [k.cancelled, 'İptal'], [k.noShow, 'Gelmedi'], ['%' + k.noShowRate, 'Gelmeme oranı']];
      var dl = r.daily.map(function (d) { var x = R.parse(d.date); return x.getDate() + '/' + (x.getMonth() + 1); });
      var catColors = { erkek: '#2563eb', kadin: '#db2777', cocuk: '#d97706', genel: '#64748b' }, ctot = r.categories.reduce(function (a, c) { return a + c.count; }, 0);
      var order = [1, 2, 3, 4, 5, 6, 0], wdv = order.map(function (i) { return r.weekdays[i]; });
      var hmax = r.hours.map(function (h) { return h.count; });
      var h = '<div class="kpi">' + kp.map(function (c) { return '<div class="stat"><div class="num">' + c[0] + '</div><div class="lbl">' + c[1] + '</div></div>'; }).join('') + '</div>' +
        '<div class="card"><h2>Günlük randevu sayısı</h2>' + barChart(r.daily.map(function (d) { return d.count; }), dl) + '</div>' +
        '<div class="card"><h2>Günlük ciro (tamamlananlar)</h2>' + barChart(r.daily.map(function (d) { return d.revenue; }), dl, function (v) { return v >= 1000 ? Math.round(v / 100) / 10 + 'b' : v; }) + '</div>' +
        '<div class="card"><h2>En çok tercih edilen hizmetler</h2>' + (r.topServices.length ? hbars(r.topServices, function (x) { return x.count; }, function (x) { return x.count + '×'; }) : '<p class="muted">Veri yok</p>') + '</div>';
      if (r.categories.length > 1) h += '<div class="card"><h2>Erkek / Kadın dağılımı</h2><div class="splitbar">' + r.categories.map(function (c) { return '<i style="width:' + c.count / ctot * 100 + '%;background:' + catColors[c.id] + '"></i>'; }).join('') + '</div><div class="small">' +
        r.categories.map(function (c) { return '<span style="margin-right:12px"><i style="display:inline-block;width:9px;height:9px;border-radius:3px;background:' + catColors[c.id] + ';margin-right:4px"></i>' + esc(c.label) + ' ' + Math.round(c.count / ctot * 100) + '% · ' + R.money(c.revenue) + '</span>'; }).join('') + '</div></div>';
      if (r.staff.length) h += '<div class="card"><h2>Uzman performansı</h2>' + hbars(r.staff, function (x) { return x.count; }, function (x) { return x.count + ' · ' + R.money(x.revenue); }) + '</div>';
      h += '<div class="card"><h2>Haftanın günleri</h2>' + barChart(wdv, ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz']) + '</div>';
      if (r.hours.length) h += '<div class="card"><h2>Yoğun saatler</h2>' + barChart(hmax, r.hours.map(function (x) { return x.hour + ':00'; })) + '</div>';
      $('reportBox').innerHTML = h;
    }).catch(function (e) { $('reportBox').innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  }

  /* ---------- ayarlar ---------- */
  var SWATCH = ['#16a34a', '#0f766e', '#2563eb', '#7c3aed', '#db2777', '#e11d48', '#ea580c', '#b45309', '#0f172a'];
  var SLOTS = [10, 15, 20, 30, 45, 60];
  function rid(p) { return p + Math.random().toString(36).slice(2, 8); }
  var E = { svc: [], stf: [], closed: [], accent: '#16a34a' };

  function renderSettings() {
    var s = S.st;
    E.svc = s.services.map(function (x) { return Object.assign({}, x); });
    E.stf = s.staff.map(function (x) { return Object.assign({}, x, { serviceIds: x.serviceIds.slice(), offWeekdays: x.offWeekdays.slice() }); });
    E.closed = s.closedDates.slice(); E.accent = s.accent;
    var h = '<div class="card"><h2>İşletme bilgileri</h2><p class="muted">Müşteri sayfasında görünür. Tür: <b>' + esc(S.me.typeLabel) + '</b></p>' +
      '<label for="sName">İşletme adı</label><input type="text" id="sName" maxlength="60" value="' + esc(s.name) + '">' +
      '<label for="sAddr">Adres</label><input type="text" id="sAddr" maxlength="140" value="' + esc(s.address) + '" placeholder="Mah., cadde, no — haritada yol tarifi olur">' +
      '<label for="sWa">WhatsApp / telefon (müşteriler yazsın)</label><input type="tel" id="sWa" value="' + esc(s.whatsappNumber) + '" placeholder="05xx xxx xx xx">' +
      '<label for="sWel">Karşılama mesajı</label><input type="text" id="sWel" maxlength="200" value="' + esc(s.welcome) + '" placeholder="Örn. Hoş geldiniz! Gelin saçı için önceden arayın.">' +
      '<label>Tema rengi</label><div class="swatches" id="sw">' + SWATCH.map(function (c) { return '<button type="button" class="sw' + (c === s.accent ? ' on' : '') + '" data-c="' + c + '" style="background:' + c + '" aria-label="' + c + '"></button>'; }).join('') + '<input type="color" id="swPick" value="' + s.accent + '" style="width:44px;height:36px;padding:0;border:0;margin:0" title="Özel renk"></div></div>' +

      '<div class="card"><h2>Çalışma düzeni</h2><p class="muted">Salonun genel saatleri. Uzmanlara özel saat / izin günü aşağıda.</p>' +
      '<div class="row"><div><label for="sOpen">Açılış</label><input type="time" id="sOpen" value="' + s.workingHours.start + '"></div><div><label for="sClose">Kapanış</label><input type="time" id="sClose" value="' + s.workingHours.end + '"></div></div>' +
      '<div class="row"><div><label for="sBs">Mola başlangıç</label><input type="time" id="sBs" value="' + s.breakStart + '"></div><div><label for="sBe">Mola bitiş</label><input type="time" id="sBe" value="' + s.breakEnd + '"></div></div>' +
      '<label>Randevu aralığı (dk)</label><div class="pills" id="slotPills" style="margin-bottom:14px">' + SLOTS.map(function (v) { return '<button type="button" data-v="' + v + '" class="' + (v === s.slotMinutes ? 'on' : '') + '">' + v + '</button>'; }).join('') + '</div>' +
      '<label>Kapalı olduğunuz günler</label><div class="days-pick" id="closedWd">' + WD.map(function (d) { return '<label><input type="checkbox" value="' + d[0] + '"' + (s.closedWeekdays.indexOf(d[0]) > -1 ? ' checked' : '') + '>' + d[1] + '</label>'; }).join('') + '</div>' +
      '<label>Özel kapalı tarihler (tatil, bayram)</label><div class="tags" id="closedTags"></div>' +
      '<div style="display:flex;gap:8px"><input type="date" id="addClosed" min="' + today() + '" style="margin:0"><button class="btn btn-outline btn-sm" id="addClosedBtn" style="min-height:48px">Ekle</button></div>' +
      '<label for="sAdv" style="margin-top:14px">Kaç gün önceden randevu alınabilsin</label><input type="number" id="sAdv" min="1" max="90" value="' + s.maxAdvanceDays + '"></div>' +

      '<div class="card"><h2>Randevu kuralları</h2>' +
      '<label class="switch"><input type="checkbox" id="sAuto"' + (s.autoApprove ? ' checked' : '') + '> Randevular otomatik onaylansın</label>' +
      '<div class="row"><div><label for="sLead">En erken (dk sonrası)</label><input type="number" id="sLead" min="0" max="240" value="' + s.leadMinutes + '"></div><div><label for="sCancel">Online iptal: en geç (saat önce)</label><input type="number" id="sCancel" min="0" max="72" value="' + s.cancelHours + '"></div></div>' +
      '<div class="row"><div><label for="sMax">Aynı telefondan en çok aktif randevu</label><input type="number" id="sMax" min="1" max="5" value="' + s.maxActivePerPhone + '"></div><div><label for="sNs">Kaç "gelmedi"den sonra engelle (0 = kapalı)</label><input type="number" id="sNs" min="0" max="10" value="' + s.noShowLimit + '"></div></div>' +
      '<p class="small" style="margin:0">İpucu: anne-kız / baba-oğul aynı telefonla ayrı ad yazarak randevu alabilsin diye limit 2 önerilir.</p></div>' +

      '<div class="card"><h2>Hizmetler ve fiyatlar</h2><p class="muted">Kategori (Erkek / Kadın / Çocuk) müşteri sayfasında sekme olur. "’den başlayan" fiyat, uzunluğa/işleme göre değişen hizmetler içindir.</p><div id="svcEd"></div><button class="btn btn-outline" id="addSvc">+ Hizmet ekle</button></div>' +
      '<div class="card"><h2>Uzmanlar (berber / stilist)</h2><p class="muted">Her uzman için yapabildiği hizmetleri, özel çalışma saatini ve izin günlerini belirleyin. Müşteri yalnızca seçtiği hizmeti yapan uzmanları görür. Hiç uzman eklemezseniz tek kişilik çalışma düzeni kullanılır.</p><div id="stfEd"></div><button class="btn btn-outline" id="addStf">+ Uzman ekle</button></div>' +
      '<div class="savebar"><button class="btn btn-primary" id="saveSet">💾 Ayarları kaydet</button></div>' +
      '<div class="card" id="pwCard"><h2>Şifre değiştir</h2>' + (S.me.demo ? '<p class="muted">Demo işletmenin şifresi değiştirilemez.</p>' :
        '<label for="pwCur">Mevcut şifre</label><input type="password" id="pwCur" autocomplete="current-password"><label for="pwNew">Yeni şifre (en az 6 karakter)</label><input type="password" id="pwNew" autocomplete="new-password"><button class="btn btn-dark" id="pwBtn">Şifreyi değiştir</button><div id="pwMsg"></div>') + '</div>';
    $('tab-settings').innerHTML = h;
    drawTags(); drawSvc(); drawStf(); wireSettings();
  }
  function wireSettings() {
    $('sw').onclick = function (e) { var b = e.target.closest('.sw'); if (!b) return; E.accent = b.dataset.c; $('swPick').value = E.accent; Array.prototype.forEach.call($('sw').querySelectorAll('.sw'), function (x) { x.classList.toggle('on', x === b); }); };
    $('swPick').oninput = function () { E.accent = this.value; Array.prototype.forEach.call($('sw').querySelectorAll('.sw'), function (x) { x.classList.remove('on'); }); };
    $('slotPills').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; Array.prototype.forEach.call($('slotPills').querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); }); };
    $('addClosedBtn').onclick = function () { var v = $('addClosed').value; if (v && E.closed.indexOf(v) < 0) { E.closed.push(v); E.closed.sort(); drawTags(); } $('addClosed').value = ''; };
    $('addSvc').onclick = function () { syncSvc(); E.svc.push({ id: rid('s'), name: '', duration: 30, price: 0, category: S.st.type === 'kuafor' ? 'kadin' : 'erkek', priceFrom: false, desc: '' }); drawSvc(); };
    $('addStf').onclick = function () { syncStf(); if (E.stf.length >= 12) { toast('En fazla 12 uzman'); return; } E.stf.push({ id: rid('u'), name: '', title: '', serviceIds: [], offWeekdays: [], start: '', end: '' }); drawStf(); };
    $('saveSet').onclick = saveSettings;
    if ($('pwBtn')) $('pwBtn').onclick = function () {
      A('password', 'POST', { currentPassword: $('pwCur').value, newPassword: $('pwNew').value }).then(function () { $('pwMsg').innerHTML = '<div class="result-box">Şifre değiştirildi.</div>'; $('pwCur').value = $('pwNew').value = ''; S.me.passIsDefault = false; renderBanners(); })
        .catch(function (e) { $('pwMsg').innerHTML = '<div class="result-box error">' + esc(e.message) + '</div>'; });
    };
  }
  function drawTags() {
    $('closedTags').innerHTML = E.closed.length ? E.closed.map(function (d, i) { return '<span class="tag">' + R.trDate(d) + '<button type="button" data-i="' + i + '" aria-label="Kaldır">×</button></span>'; }).join('') : '<span class="small">Özel kapalı tarih yok</span>';
    $('closedTags').onclick = function (e) { var b = e.target.closest('button'); if (b) { E.closed.splice(+b.dataset.i, 1); drawTags(); } };
  }
  function drawSvc() {
    $('svcEd').innerHTML = E.svc.map(function (s, i) {
      return '<div class="sv-card" data-i="' + i + '"><input type="text" class="f-name" maxlength="40" placeholder="Hizmet adı" value="' + esc(s.name) + '">' +
        '<div class="grid4"><select class="f-cat">' + Object.keys(R.CAT).map(function (c) { return '<option value="' + c + '"' + (s.category === c ? ' selected' : '') + '>' + R.CAT[c] + '</option>'; }).join('') + '</select>' +
        '<input type="number" class="f-dur" min="5" max="480" step="5" value="' + s.duration + '" title="Süre (dk)" placeholder="dk"><input type="number" class="f-price" min="0" value="' + s.price + '" title="Fiyat (₺)" placeholder="₺"></div>' +
        '<input type="text" class="f-desc" maxlength="80" placeholder="Kısa açıklama (isteğe bağlı)" value="' + esc(s.desc || '') + '">' +
        '<div class="foot"><label class="check"><input type="checkbox" class="f-from"' + (s.priceFrom ? ' checked' : '') + '> ’den başlayan fiyat</label><button type="button" class="btn btn-sm btn-danger" data-del="' + i + '">Sil</button></div></div>';
    }).join('');
    $('svcEd').onclick = function (e) { var b = e.target.closest('[data-del]'); if (!b) return; syncSvc(); E.svc.splice(+b.dataset.del, 1); drawSvc(); };
  }
  function syncSvc() {
    Array.prototype.forEach.call(document.querySelectorAll('#svcEd .sv-card'), function (c) {
      var s = E.svc[+c.dataset.i]; if (!s) return;
      s.name = c.querySelector('.f-name').value; s.category = c.querySelector('.f-cat').value; s.duration = +c.querySelector('.f-dur').value; s.price = +c.querySelector('.f-price').value;
      s.desc = c.querySelector('.f-desc').value; s.priceFrom = c.querySelector('.f-from').checked;
    });
  }
  function drawStf() {
    $('stfEd').innerHTML = E.stf.length ? E.stf.map(function (x, i) {
      return '<div class="sv-card" data-i="' + i + '"><div class="row"><input type="text" class="f-name" maxlength="30" placeholder="Ad (örn. Mehmet)" value="' + esc(x.name) + '"><input type="text" class="f-title" maxlength="30" placeholder="Unvan (örn. Usta Berber)" value="' + esc(x.title) + '"></div>' +
        '<div class="row"><div><label>Başlangıç (boş = salon)</label><input type="time" class="f-start" value="' + esc(x.start) + '"></div><div><label>Bitiş</label><input type="time" class="f-end" value="' + esc(x.end) + '"></div></div>' +
        '<label>İzin günleri (haftalık)</label><div class="days-pick f-off">' + WD.map(function (d) { return '<label><input type="checkbox" value="' + d[0] + '"' + (x.offWeekdays.indexOf(d[0]) > -1 ? ' checked' : '') + '>' + d[1] + '</label>'; }).join('') + '</div>' +
        '<label>Yaptığı hizmetler <span style="font-weight:400;text-transform:none">(hiçbiri seçili değilse hepsini yapar)</span></label><div class="f-svc" style="margin-bottom:8px">' +
        E.svc.filter(function (s) { return s.name; }).map(function (s) { return '<label class="check" style="padding:4px 0"><input type="checkbox" value="' + esc(s.id) + '"' + (x.serviceIds.indexOf(s.id) > -1 ? ' checked' : '') + '> ' + esc(s.name) + ' <span class="badge badge-cat-' + s.category + '">' + esc(R.CAT[s.category]) + '</span></label>'; }).join('') +
        '</div><div style="text-align:right"><button type="button" class="btn btn-sm btn-danger" data-del="' + i + '">Uzmanı sil</button></div></div>';
    }).join('') : '<p class="small">Uzman eklenmedi — tek kişilik düzen.</p>';
    $('stfEd').onclick = function (e) { var b = e.target.closest('[data-del]'); if (!b) return; syncStf(); E.stf.splice(+b.dataset.del, 1); drawStf(); };
  }
  function syncStf() {
    Array.prototype.forEach.call(document.querySelectorAll('#stfEd .sv-card'), function (c) {
      var x = E.stf[+c.dataset.i]; if (!x) return;
      x.name = c.querySelector('.f-name').value; x.title = c.querySelector('.f-title').value; x.start = c.querySelector('.f-start').value; x.end = c.querySelector('.f-end').value;
      x.offWeekdays = Array.prototype.map.call(c.querySelectorAll('.f-off input:checked'), function (i) { return +i.value; });
      x.serviceIds = Array.prototype.map.call(c.querySelectorAll('.f-svc input:checked'), function (i) { return i.value; });
    });
  }
  function saveSettings() {
    syncSvc(); syncStf();
    var body = {
      name: $('sName').value, address: $('sAddr').value, whatsappNumber: $('sWa').value, welcome: $('sWel').value, accent: E.accent,
      workingHours: { start: $('sOpen').value, end: $('sClose').value }, breakStart: $('sBs').value, breakEnd: $('sBe').value,
      slotMinutes: +($('slotPills').querySelector('.on') || {}).dataset.v || 30,
      closedWeekdays: Array.prototype.map.call(document.querySelectorAll('#closedWd input:checked'), function (i) { return +i.value; }), closedDates: E.closed,
      maxAdvanceDays: +$('sAdv').value, autoApprove: $('sAuto').checked, leadMinutes: +$('sLead').value, cancelHours: +$('sCancel').value, maxActivePerPhone: +$('sMax').value, noShowLimit: +$('sNs').value,
      services: E.svc, staff: E.stf
    };
    $('saveSet').disabled = true;
    A('settings', 'PATCH', body).then(function () {
      toast('✓ Ayarlar kaydedildi'); return Promise.all([A('settings'), A('me')]).then(function (r) { S.st = r[0]; S.me = r[1]; document.documentElement.style.setProperty('--accent', S.st.accent); $('hTitle').textContent = S.me.name; renderSettings(); });
    }).catch(function (e) { toast(e.message, 4000); }).then(function () { if ($('saveSet')) $('saveSet').disabled = false; });
  }

  /* ---------- paylaş / QR ---------- */
  function drawQR(canvas, text, size) {
    var qr = qrcode(0, 'M'); qr.addData(text); qr.make();
    var n = qr.getModuleCount(), margin = 4, cell = Math.max(2, Math.floor(size / (n + margin * 2))), real = cell * (n + margin * 2);
    canvas.width = canvas.height = real;
    var g = canvas.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, real, real); g.fillStyle = '#000';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect((c + margin) * cell, (r + margin) * cell, cell, cell);
  }
  function renderShare() {
    var url = location.origin + '/' + SLUG;
    $('shareUrl').textContent = url; drawQR($('qr'), url, 280);
    $('waShare').href = 'https://wa.me/?text=' + encodeURIComponent('Randevu almak için: ' + url);
    $('copyBtn').onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast('Link kopyalandı'); }).catch(function () { prompt('Linki kopyalayın:', url); }); };
    $('qrDl').onclick = function () { var c = document.createElement('canvas'); drawQR(c, url, 1024); c.toBlob(function (b) { R.download(SLUG + '-qr.png', b); }); };
    $('qrPrint').onclick = function () {
      var c = document.createElement('canvas'); drawQR(c, url, 900);
      var w = window.open('', '_blank'); if (!w) { alert('Açılır pencere engellendi. "PNG indir" ile indirip yazdırabilirsiniz.'); return; }
      w.document.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>Afiş</title><style>body{font-family:Arial,sans-serif;text-align:center;padding:40px}h1{font-size:44px;margin:0 0 8px}p{font-size:22px;color:#444;margin:6px 0}img{width:520px;max-width:90%;margin:20px auto;display:block}.u{font-size:20px;font-weight:bold;margin-top:8px}</style></head><body><h1>' + esc(S.me.name) + '</h1><p>Online randevu için kameranızı okutun</p><img src="' + c.toDataURL('image/png') + '"><div class="u">' + esc(url.replace(/^https?:\/\//, '')) + '</div></body></html>');
      w.document.close(); setTimeout(function () { w.print(); }, 400);
    };
  }

  $('loginBtn').onclick = login;
  $('logoutBtn').onclick = function () { logout(false); };
  $('password').addEventListener('keydown', function (e) { if (e.key === 'Enter') login(); });
  if (S.token) showDash();
})();
