(function () {
  var R = window.RP, esc = R.esc;
  var m = location.pathname.match(/^\/([a-z0-9-]+)\/?$/);
  var SLUG = m && m[1];
  var $ = function (id) { return document.getElementById(id); };
  var S = { biz: null, order: [], cat: '', staff: 'any', date: null, time: null };
  var LKEY = 'rp_last_' + SLUG;

  function api(path, opts) {
    opts = opts || {};
    return fetch(path, { method: opts.method || 'GET', headers: { 'Content-Type': 'application/json' }, body: opts.body }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var e = new Error(d.error || 'İstek başarısız'); e.code = d.code; e.contact = d.contact; throw e; }
        return d;
      });
    });
  }
  function scrollToId(id) { var el = $(id); if (el) setTimeout(function () { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 80); }
  function unlock(id, on) { $(id).classList.toggle('locked', !on); }
  function svcById(id) { return S.biz.services.filter(function (x) { return x.id === id; })[0]; }
  function chosen() { return S.order.map(svcById).filter(Boolean); }
  function totals() {
    var l = chosen(), t = { dur: 0, price: 0, from: false, n: l.length };
    l.forEach(function (s) { t.dur += s.duration; t.price += s.price || 0; if (s.priceFrom) t.from = true; });
    return t;
  }
  function priceTxt(price, from) { return price ? R.money(price) + (from ? '’den' : '') : ''; }
  function ids() { return S.order.join(','); }
  function eligibleStaff() {
    var sel = S.order;
    return (S.biz.staff || []).filter(function (x) { return !x.serviceIds.length || sel.every(function (i) { return x.serviceIds.indexOf(i) > -1; }); });
  }
  function staffName() {
    if (S.staff === 'any' || !S.biz.staff.length) return '';
    var x = S.biz.staff.filter(function (a) { return a.id === S.staff; })[0];
    return x ? x.name : '';
  }

  function init() {
    if (!SLUG) { document.body.innerHTML = '<div class="empty">Geçersiz link.</div>'; return; }
    try { var l = JSON.parse(localStorage.getItem(LKEY) || '{}'); if (l.name) $('name').value = l.name; if (l.phone) { $('phone').value = l.phone; $('cPhone').value = l.phone; } } catch (e) {}
    api('/api/b/' + SLUG).then(function (b) {
      S.biz = b;
      document.documentElement.style.setProperty('--accent', b.accent);
      $('themeColor').setAttribute('content', b.accent);
      $('bizName').textContent = b.name;
      if (b.typeLabel) { $('typeChip').textContent = b.typeLabel; $('typeChip').hidden = false; }
      document.title = b.name + ' — Online Randevu';
      var meta = [];
      if (b.welcome) meta.push('<span class="welcome">' + esc(b.welcome) + '</span>');
      meta.push('🕐 ' + b.workingHours.start + ' – ' + b.workingHours.end + (b.breakStart && b.breakEnd ? ' · Mola ' + b.breakStart + '–' + b.breakEnd : ''));
      if (b.address) meta.push('📍 ' + esc(b.address));
      $('bizMeta').innerHTML = meta.join('<br>');
      var acts = '';
      if (b.whatsappNumber) acts += '<a target="_blank" rel="noopener" href="https://wa.me/' + b.whatsappNumber + '">💬 WhatsApp</a><a href="tel:+' + b.whatsappNumber + '">📞 Ara</a>';
      if (b.address) acts += '<a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(b.address) + '">🗺️ Yol tarifi</a>';
      $('heroActions').innerHTML = acts;
      S.cat = b.categories.length ? b.categories[0].id : '';
      renderCats(); renderServices(); renderDays(); renderRebook();
      if (b.staff && b.staff.length) $('stepStaff').hidden = false;
      renumber(); update();
    }).catch(function (e) {
      $('flow').hidden = true; $('cancelBox').hidden = true;
      $('bizName').textContent = 'Randevu';
      $('stateMsg').innerHTML = '<div class="card"><h2>İşletme bulunamadı</h2><p class="muted">' + esc(e.message) + '</p><a class="btn btn-primary" href="/">Ana sayfa</a></div>';
    });
  }

  /* ---------- hizmetler (kategori sekmeleri + çoklu seçim) ---------- */
  function renderCats() {
    var el = $('cats'), cs = S.biz.categories;
    el.hidden = cs.length < 2;
    if (cs.length < 2) return;
    el.innerHTML = cs.map(function (c) {
      var n = S.order.filter(function (i) { var s = svcById(i); return s && s.category === c.id; }).length;
      return '<button type="button" data-c="' + c.id + '" class="' + (S.cat === c.id ? 'on' : '') + '">' + esc(c.label) + (n ? '<span class="cnt">' + n + '</span>' : '') + '</button>';
    }).join('');
    el.onclick = function (e) { var b = e.target.closest('button'); if (!b) return; S.cat = b.dataset.c; renderCats(); renderServices(); };
  }
  function renderServices() {
    var el = $('services'), cs = S.biz.categories, list = S.biz.services.filter(function (s) { return cs.length < 2 || s.category === S.cat; });
    el.innerHTML = list.map(function (s) {
      var on = S.order.indexOf(s.id) > -1;
      return '<button type="button" class="svc' + (on ? ' on' : '') + '" data-id="' + esc(s.id) + '"><span class="ic">' + R.icon(s) + '</span><span class="tx">' + esc(s.name) + '<small>' + s.duration + ' dk' + (s.desc ? ' · ' + esc(s.desc) : '') + '</small></span>' +
        (s.price ? '<b>' + priceTxt(s.price, s.priceFrom) + '</b>' : '') + '<span class="tick">' + (on ? '✓' : '') + '</span></button>';
    }).join('') || '<div class="empty">Bu kategoride hizmet yok.</div>';
    el.onclick = function (e) {
      var b = e.target.closest('.svc'); if (!b) return;
      var id = b.dataset.id, i = S.order.indexOf(id);
      if (i > -1) S.order.splice(i, 1); else { if (S.order.length >= 6) { R.toast('En fazla 6 hizmet seçebilirsiniz'); return; } S.order.push(id); }
      renderServices(); renderCats(); onServicesChanged();
    };
  }
  function renderRebook() {
    var btn = $('rebook'); btn.hidden = true;
    try {
      var l = JSON.parse(localStorage.getItem(LKEY) || '{}');
      var list = (l.services || []).map(svcById).filter(Boolean);
      if (!list.length || list.length !== (l.services || []).length) return;
      btn.textContent = '🔁 Geçen sefer: ' + list.map(function (s) { return s.name; }).join(' + ') + ' — tekrar seç';
      btn.hidden = false;
      btn.onclick = function () { S.order = list.map(function (s) { return s.id; }); S.cat = list[0].category; btn.hidden = true; renderCats(); renderServices(); onServicesChanged(); };
    } catch (e) {}
  }
  function onServicesChanged() {
    var has = S.order.length > 0;
    if (S.biz.staff && S.biz.staff.length) { unlock('stepStaff', has); renderStaff(); }
    unlock('stepDate', has);
    S.time = null; unlock('stepInfo', false);
    if (has && !S.date) {
      var first = S.biz.days.filter(function (d) { return !d.closed; })[0];
      if (first) selectDay(first.date); else { $('times').innerHTML = '<p class="muted" style="margin:0">Şu an uygun gün yok.</p>'; unlock('stepTime', true); }
    } else if (has) loadSlots();
    else { $('times').innerHTML = '<p class="muted" style="margin:0">Önce hizmet ve gün seçin</p>'; unlock('stepTime', false); $('waitBox').hidden = true; }
    update();
    if (has && S.order.length === 1) scrollToId(S.biz.staff.length ? 'stepStaff' : 'stepDate');
  }

  /* ---------- uzman seçimi (yalnızca seçilen hizmetleri yapanlar) ---------- */
  function renderStaff() {
    var el = $('staffList'), ok = eligibleStaff(), note = $('staffNote');
    if (S.staff !== 'any' && !ok.some(function (x) { return x.id === S.staff; })) S.staff = 'any';
    el.innerHTML = '<button type="button" class="stf' + (S.staff === 'any' ? ' on' : '') + '" data-id="any"><div class="avatar">⭐</div><b>Fark etmez</b><small>İlk boş uzman</small></button>' +
      ok.map(function (x) { return '<button type="button" class="stf' + (S.staff === x.id ? ' on' : '') + '" data-id="' + esc(x.id) + '"><div class="avatar">' + esc(R.initials(x.name)) + '</div><b>' + esc(x.name) + '</b><small>' + esc(x.title || '') + '</small></button>'; }).join('');
    note.hidden = ok.length > 0;
    if (!ok.length) note.textContent = 'Seçtiğiniz hizmetleri aynı uzman yapamıyor. Hizmetleri ayrı randevularda almayı deneyin.';
    el.onclick = function (e) {
      var b = e.target.closest('.stf'); if (!b) return;
      S.staff = b.dataset.id; renderStaff(); update();
      if (S.order.length && S.date) loadSlots();
    };
  }

  function renumber() {
    var n = 1;
    Array.prototype.forEach.call(document.querySelectorAll('#flow .step'), function (st) { if (!st.hidden) st.querySelector('.num').textContent = n++; });
  }

  /* ---------- gün + saat ---------- */
  function renderDays() {
    var el = $('days'), html = '', lastM = -1;
    S.biz.days.forEach(function (d, i) {
      var x = R.parse(d.date);
      if (x.getMonth() !== lastM) { if (lastM !== -1 || x.getDate() > 20) html += '<span class="mlabel">' + R.MNL[x.getMonth()] + '</span>'; lastM = x.getMonth(); }
      var label = i === 0 ? 'Bugün' : i === 1 ? 'Yarın' : R.DN[x.getDay()];
      html += '<button type="button" class="day" data-date="' + d.date + '"' + (d.closed ? ' disabled title="' + esc(d.reason) + '"' : '') + '><small>' + label + '</small><b>' + x.getDate() + '</b><small>' + (d.closed ? 'Kapalı' : R.MN[x.getMonth()]) + '</small></button>';
    });
    el.innerHTML = html;
    el.onclick = function (e) { var b = e.target.closest('.day'); if (b && !b.disabled) selectDay(b.dataset.date); };
  }
  function selectDay(d) {
    S.date = d; S.time = null;
    Array.prototype.forEach.call($('days').querySelectorAll('.day'), function (c) { c.classList.toggle('on', c.dataset.date === d); });
    var on = $('days').querySelector('.on'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    unlock('stepTime', true); unlock('stepInfo', false);
    loadSlots(); update();
  }
  function group(t) { var h = +t.slice(0, 2); return h < 12 ? 'Sabah' : h < 17 ? 'Öğleden sonra' : 'Akşam'; }
  function loadSlots() {
    var el = $('times');
    if (!S.order.length || !S.date) return;
    S.time = null; unlock('stepInfo', false); $('waitBox').hidden = true;
    el.innerHTML = '<p class="muted" style="margin:0">Yükleniyor…</p>';
    api('/api/b/' + SLUG + '/slots?date=' + S.date + '&serviceIds=' + encodeURIComponent(ids()) + '&staffId=' + encodeURIComponent(S.staff)).then(function (r) {
      if (r.closed) { el.innerHTML = '<p class="muted" style="margin:0">' + esc(r.reason) + '</p>'; return; }
      var free = r.slots.filter(function (s) { return s.available; });
      if (!free.length) {
        el.innerHTML = '<p class="muted" style="margin:0">' + esc(r.reason || 'Bu gün için uygun saat kalmadı. Başka bir gün seçin.') + '</p>';
        if (!r.reason) showWait();
        return;
      }
      var html = '', g = '';
      r.slots.forEach(function (s) {
        var gg = group(s.time);
        if (gg !== g) { if (g) html += '</div>'; html += '<div class="tgroup">' + gg + '</div><div class="times">'; g = gg; }
        html += '<button type="button" class="time" data-t="' + s.time + '"' + (s.available ? '' : ' disabled') + '>' + s.time + '</button>';
      });
      el.innerHTML = html + '</div>';
      el.onclick = function (e) {
        var b = e.target.closest('.time'); if (!b || b.disabled) return;
        S.time = b.dataset.t;
        Array.prototype.forEach.call(el.querySelectorAll('.time'), function (c) { c.classList.toggle('on', c === b); });
        renderSummary(); unlock('stepInfo', true); update(); scrollToId('stepInfo');
      };
    }).catch(function (e) { el.innerHTML = '<p class="muted" style="margin:0">' + esc(e.message) + '</p>'; });
  }
  function showWait() {
    var box = $('waitBox');
    box.hidden = false;
    box.innerHTML = '<div class="result-box" style="margin-top:12px"><b>Bu gün dolu mu?</b><br><span class="small">Bekleme listesine yazılın; yer açılırsa işletme size WhatsApp’tan haber versin.</span>' +
      '<button class="btn btn-outline btn-sm" id="waitOpen" style="margin-top:10px">⏳ Bekleme listesine yaz</button></div>';
    $('waitOpen').onclick = function () {
      box.innerHTML = '<div class="result-box" style="margin-top:12px"><label for="wName">Ad Soyad</label><input type="text" id="wName" maxlength="60" value="' + esc($('name').value) + '"><label for="wPhone">Cep telefonu</label><input type="tel" id="wPhone" inputmode="tel" value="' + esc($('phone').value) + '" placeholder="05xx xxx xx xx">' +
        '<label class="consent"><input type="checkbox" id="wConsent"><span>Bilgilerimin bekleme listesi amacıyla işlenmesini kabul ediyorum.</span></label><button class="btn btn-primary btn-sm" id="wSend" style="width:100%">Listeye yaz</button><div id="wMsg"></div></div>';
      $('wSend').onclick = function () {
        api('/api/b/' + SLUG + '/waitlist', { method: 'POST', body: JSON.stringify({ serviceIds: S.order, date: S.date, staffId: S.staff, name: $('wName').value, phone: $('wPhone').value, consent: $('wConsent').checked }) })
          .then(function () { box.innerHTML = '<div class="result-box">✅ Bekleme listesine yazıldınız. Yer açılırsa size ulaşılacak.</div>'; })
          .catch(function (e) { $('wMsg').innerHTML = '<div class="result-box error">' + esc(e.message) + '</div>'; });
      };
    };
  }

  /* ---------- özet + alt çubuk ---------- */
  function renderSummary() {
    var l = chosen(), t = totals(), sn = staffName();
    $('summary').innerHTML = l.map(function (s) { return '<div class="ln"><span>' + R.icon(s) + ' ' + esc(s.name) + '</span><span>' + (s.price ? priceTxt(s.price, s.priceFrom) : '') + '</span></div>'; }).join('') +
      '<div class="ln" style="margin-top:6px">📅 ' + R.parse(S.date).getDate() + ' ' + R.MN[R.parse(S.date).getMonth()] + ' ' + R.DNL[R.parse(S.date).getDay()] + ' · ' + S.time + ' – ' + R.fmt(R.toMin(S.time) + t.dur) + '</div>' +
      (sn ? '<div class="ln">💈 ' + esc(sn) + '</div>' : '') +
      (t.price ? '<div class="tot"><span>Toplam (' + t.dur + ' dk)</span><span>' + priceTxt(t.price, t.from) + '</span></div>' : '<div class="tot"><span>Süre</span><span>' + t.dur + ' dk</span></div>');
  }
  function update() {
    var t = totals(), bar = $('bar');
    if (!t.n) { bar.hidden = true; document.body.style.paddingBottom = ''; return; }
    bar.hidden = false; document.body.style.paddingBottom = '96px';
    $('barSum').innerHTML = '<b>' + t.n + ' hizmet · ' + t.dur + ' dk' + (t.price ? ' · ' + priceTxt(t.price, t.from) : '') + '</b>' + (S.date && S.time ? R.trDate(S.date) + ' ' + S.time : 'Devam etmek için seçim yapın');
    var next = !S.date ? ['Gün seçin', 'stepDate'] : !S.time ? ['Saat seçin', 'stepTime'] : ['Bilgilerinizi girin', 'stepInfo'];
    $('barBtn').textContent = next[0] + ' ›'; $('barBtn').dataset.go = next[1];
  }
  $('barBtn').onclick = function () { scrollToId(this.dataset.go || 'stepService'); };

  /* ---------- randevu al ---------- */
  function book() {
    var res = $('result'), btn = $('bookBtn');
    var name = $('name').value.trim(), phone = $('phone').value.trim();
    if (!S.order.length || !S.date || !S.time) { res.innerHTML = '<div class="result-box error">Hizmet, gün ve saat seçin.</div>'; return; }
    if (name.length < 2) { res.innerHTML = '<div class="result-box error">Adınızı yazın.</div>'; return; }
    if (phone.replace(/\D/g, '').length < 10) { res.innerHTML = '<div class="result-box error">Geçerli bir cep telefonu yazın (05xx xxx xx xx).</div>'; return; }
    if (!$('consent').checked) { res.innerHTML = '<div class="result-box error">Devam etmek için kişisel veri onayını işaretleyin.</div>'; return; }
    btn.disabled = true; btn.textContent = 'Kaydediliyor…'; res.innerHTML = '';
    api('/api/b/' + SLUG + '/bookings', { method: 'POST', body: JSON.stringify({ serviceIds: S.order, date: S.date, time: S.time, staffId: S.staff, name: name, phone: phone, note: $('note').value.trim(), consent: true }) })
      .then(function (d) {
        try { localStorage.setItem(LKEY, JSON.stringify({ name: name, phone: phone, services: S.order })); } catch (e) {}
        showSuccess(d);
      }).catch(function (e) {
        res.innerHTML = '<div class="result-box error">' + esc(e.message) + (e.code === 'HAS_ACTIVE' || e.code === 'SAME_DAY' ? '<br><br>Sayfanın altındaki <b>"Randevum var, iptal etmek istiyorum"</b> bölümünü kullanabilirsiniz.' : '') + (e.code === 'BLOCKED' && e.contact ? '<br><br><a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="https://wa.me/' + e.contact + '">İşletmeye WhatsApp’tan yazın</a>' : '') + '</div>';
        if (e.code === 'SLOT_TAKEN') loadSlots();
      }).then(function () { btn.disabled = false; btn.textContent = 'Randevuyu Onayla'; });
  }
  function ics(b, address) {
    var d = b.date.replace(/-/g, ''), st = b.time.replace(':', '') + '00', en = R.fmt(R.toMin(b.time) + b.serviceDuration).replace(':', '') + '00';
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//RandevuPro//TR', 'BEGIN:VEVENT', 'UID:' + b.code + '@randevupro', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''),
      'DTSTART:' + d + 'T' + st, 'DTEND:' + d + 'T' + en, 'SUMMARY:' + R.icsEsc(S.biz.name + ' - ' + b.serviceName), 'LOCATION:' + R.icsEsc(address || ''), 'DESCRIPTION:' + R.icsEsc('Randevu kodu: ' + b.code),
      'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:Randevu hatırlatma', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
    R.download('randevu.ics', new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
  }
  function showSuccess(d) {
    var b = d.booking;
    $('flow').hidden = true; $('bar').hidden = true; document.body.style.paddingBottom = '';
    var c = $('successCard'); c.hidden = false;
    c.innerHTML = '<div class="okmark">✓</div><h2 style="text-align:center;font-size:1.25rem">' + (d.autoApproved ? 'Randevunuz onaylandı!' : 'Randevu talebiniz alındı!') + '</h2>' +
      '<p class="muted" style="text-align:center;margin-top:4px">' + (d.autoApproved ? 'Sizi bekliyoruz.' : 'İşletme onayladığında geçerli olur. Hızlandırmak için WhatsApp’tan haber verebilirsiniz.') + '</p>' +
      '<div class="summary">' + b.services.map(function (s) { return '<div class="ln"><span>' + esc(s.name) + '</span><span>' + (s.price ? R.money(s.price) : '') + '</span></div>'; }).join('') +
      '<div class="ln" style="margin-top:6px">📅 ' + R.parse(b.date).getDate() + ' ' + R.MN[R.parse(b.date).getMonth()] + ' ' + R.DNL[R.parse(b.date).getDay()] + ' · ' + b.time + ' – ' + R.fmt(R.toMin(b.time) + b.serviceDuration) + '</div>' +
      (b.staffName ? '<div class="ln">💈 ' + esc(b.staffName) + '</div>' : '') + '<div class="ln">🏠 ' + esc(S.biz.name) + '</div>' + (d.address ? '<div class="ln">📍 ' + esc(d.address) + '</div>' : '') +
      (b.servicePrice ? '<div class="tot"><span>Toplam</span><span>' + R.money(b.servicePrice) + '</span></div>' : '') + '</div>' +
      '<p class="small" style="text-align:center;margin:0">Randevu kodunuz (iptal için gerekli — kaydedin)</p><div class="code-big">' + esc(b.code) + '</div>' +
      '<div class="stack"><a class="btn btn-wa" target="_blank" rel="noopener" href="' + esc(d.whatsappUrl) + '">💬 WhatsApp’tan işletmeye haber ver</a>' +
      '<button class="btn btn-outline" id="icsBtn">📅 Takvime ekle</button><button class="btn btn-ghost" id="againBtn">Yeni randevu al</button></div>';
    $('icsBtn').onclick = function () { ics(b, d.address); };
    $('againBtn').onclick = function () { location.reload(); };
    $('cCode').value = b.code;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- randevu bul / iptal ---------- */
  function findBooking() {
    var box = $('myBooking'), phone = $('cPhone').value.trim(), code = $('cCode').value.trim();
    if (!phone || !code) { box.innerHTML = '<div class="result-box error">Telefon ve kodu yazın.</div>'; return; }
    box.innerHTML = '<p class="muted">Aranıyor…</p>';
    api('/api/b/' + SLUG + '/my-booking', { method: 'POST', body: JSON.stringify({ phone: phone, code: code }) }).then(function (d) {
      var b = d.booking;
      box.innerHTML = '<div class="result-box"><b>' + esc(b.serviceName) + '</b><br>' + R.parse(b.date).getDate() + ' ' + R.MN[R.parse(b.date).getMonth()] + ' ' + R.DNL[R.parse(b.date).getDay()] + ' · ' + b.time + (b.staffName ? ' · 💈 ' + esc(b.staffName) : '') + '<br>' + esc(b.name) +
        (d.cancelHours ? '<br><span class="small">Randevuya ' + d.cancelHours + ' saatten az kala online iptal yapılamaz.</span>' : '') +
        '<br><button class="btn btn-danger btn-sm" style="margin-top:10px" id="doCancel">Bu randevuyu iptal et</button></div>';
      $('doCancel').onclick = function () {
        if (!confirm('Randevunuz iptal edilsin mi?')) return;
        api('/api/b/' + SLUG + '/cancel', { method: 'POST', body: JSON.stringify({ phone: phone, code: code }) }).then(function () {
          box.innerHTML = '<div class="result-box">Randevunuz iptal edildi. Dilerseniz yeniden randevu alabilirsiniz.</div>';
          R.toast('Randevu iptal edildi'); if (S.order.length && S.date) loadSlots();
        }).catch(function (e) {
          box.innerHTML = '<div class="result-box error">' + esc(e.message) + (e.code === 'TOO_LATE' && e.contact ? '<br><br><a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="https://wa.me/' + e.contact + '">İşletmeye WhatsApp’tan yazın</a>' : '') + '</div>';
        });
      };
    }).catch(function (e) { box.innerHTML = '<div class="result-box error">' + esc(e.message) + '</div>'; });
  }

  $('bookBtn').onclick = book;
  $('findBtn').onclick = findBooking;
  init();
})();
