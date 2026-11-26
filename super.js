(function () {
  var KEY = 'rp_super';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var list = [];
  function toast(msg) { var el = $('toast'); el.textContent = msg; el.classList.add('show'); setTimeout(function () { el.classList.remove('show'); }, 2400); }
  function copy(text) { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast('Kopyalandı'); }).catch(function () { prompt('Kopyalayın:', text); }); }
  function api(path, opts) {
    opts = opts || {};
    return fetch('/api/super/' + path, { method: opts.method || 'GET', headers: { 'Content-Type': 'application/json', 'X-Token': localStorage.getItem(KEY) || '' }, body: opts.body }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 401 && path !== 'login') { logout(true); throw new Error('Oturum süresi doldu'); }
        if (!r.ok) throw new Error(d.error || 'İstek başarısız');
        return d;
      });
    });
  }
  function login() {
    var err = $('loginError'); err.textContent = '';
    api('login', { method: 'POST', body: JSON.stringify({ password: $('password').value }) }).then(function (d) { localStorage.setItem(KEY, d.token); $('password').value = ''; showDash(); }).catch(function (e) { err.textContent = e.message; });
  }
  function logout(silent) {
    if (!silent) api('logout', { method: 'POST' }).catch(function () {});
    localStorage.removeItem(KEY); $('loginView').hidden = false; $('dashView').hidden = true; $('logoutBtn').hidden = true;
  }
  function showDash() {
    $('loginView').hidden = true; $('dashView').hidden = false; $('logoutBtn').hidden = false;
    loadStats(); loadBiz(); api('platform').then(function (p) { $('pName').value = p.platformName; $('pWa').value = p.contactWhatsapp; $('pPrice').value = p.priceText; $('pEnforce').checked = p.enforceExpiry; }).catch(function () {});
  }
  function loadStats() {
    api('stats').then(function (s) {
      $('stats').innerHTML = '<div class="stat"><div class="num">' + s.businesses + '</div><div class="lbl">İşletme</div></div>' +
        '<div class="stat"><div class="num" style="color:var(--accent)">' + s.active + '</div><div class="lbl">Aktif</div></div>' +
        '<div class="stat"><div class="num">' + s.mrr + ' ₺</div><div class="lbl">Aylık gelir (aktif)</div></div>' +
        '<div class="stat"><div class="num" style="color:var(--warn)">' + s.expiring + '</div><div class="lbl">Süresi biten / bitmek üzere</div></div>' +
        '<div class="stat"><div class="num">' + s.bookings + '</div><div class="lbl">Toplam randevu</div></div>' +
        '<div class="stat"><div class="num" style="color:var(--info)">' + s.pending + '</div><div class="lbl">Onay bekleyen</div></div>';
      var h = '';
      if (s.superIsDefault) h += '<div class="banner red">🔒 Süper şifreniz hâlâ varsayılan (super123). Aşağıdan hemen değiştirin.</div>';
      $('banners').innerHTML = h;
    }).catch(function () {});
  }
  function subBadge(b) {
    if (b.daysLeft === null) return '<span class="badge badge-grey">Abonelik yok</span>';
    if (b.daysLeft < 0) return '<span class="badge badge-off">Süresi doldu (' + (-b.daysLeft) + ' gün)</span>';
    if (b.daysLeft <= 5) return '<span class="badge badge-beklemede">' + b.daysLeft + ' gün kaldı</span>';
    return '<span class="badge badge-active">' + b.daysLeft + ' gün kaldı</span>';
  }
  function loadBiz() {
    var el = $('bizList'); el.innerHTML = '<div class="empty">Yükleniyor…</div>';
    api('businesses').then(function (l) {
      list = l;
      if (!l.length) { el.innerHTML = '<div class="empty">Henüz işletme yok.</div>'; return; }
      el.innerHTML = l.map(function (b) {
        var cust = location.origin + '/' + b.slug, adm = cust + '/admin';
        return '<div class="booking" data-id="' + b.id + '" style="border-left-color:' + (b.active ? 'var(--accent)' : '#ef4444') + '"><div class="top"><div>' +
          '<div style="font-weight:800;font-size:1.05rem">' + esc(b.name) + (b.demo ? ' <span class="badge badge-grey">demo</span>' : '') + '</div>' +
          '<div class="meta">/' + esc(b.slug) + ' · ' + ({berber:'Erkek berber',kuafor:'Kadın kuaför',unisex:'Karma salon'}[b.type] || 'Berber') + ' · ' + esc(b.plan) + ' · ' + b.fee + ' ₺/ay · ' + b.bookingCount + ' randevu (' + b.upcomingCount + ' yaklaşan)</div>' +
          '<div style="margin-top:6px">' + subBadge(b) + (b.passIsDefault ? ' <span class="badge badge-beklemede">varsayılan şifre</span>' : '') + '</div>' +
          '<div class="link-box" style="margin-top:8px">Müşteri: <a target="_blank" href="' + cust + '">' + cust + '</a><br>Panel: <a target="_blank" href="' + adm + '">' + adm + '</a></div></div>' +
          '<span class="badge ' + (b.active ? 'badge-active' : 'badge-off') + '">' + (b.active ? 'Aktif' : 'Pasif') + '</span></div>' +
          '<div class="actions">' +
          '<button class="btn btn-sm btn-success" data-act="pay">+30 gün (ödeme alındı)</button>' +
          '<button class="btn btn-sm ' + (b.active ? 'btn-warn' : 'btn-success') + '" data-act="toggle">' + (b.active ? 'Pasifleştir' : 'Aktifleştir') + '</button>' +
          '<button class="btn btn-sm btn-ghost" data-act="copyLinks">Linkleri kopyala</button>' +
          '<button class="btn btn-sm btn-ghost" data-act="pw">Şifre sıfırla</button>' +
          '<button class="btn btn-sm btn-ghost" data-act="slug">Link adı</button>' +
          '<button class="btn btn-sm btn-ghost" data-act="type">Tür</button>' +
          '<button class="btn btn-sm btn-ghost" data-act="fee">Ücret</button>' +
          '<button class="btn btn-sm btn-danger" data-act="del">Sil</button></div></div>';
      }).join('');
    }).catch(function (e) { el.innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  }
  function patch(id, body, msg) { return api('businesses/' + id, { method: 'PATCH', body: JSON.stringify(body) }).then(function (r) { toast(msg || 'Güncellendi'); loadStats(); loadBiz(); return r; }).catch(function (e) { alert(e.message); }); }
  $('bizList').onclick = function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    var id = b.closest('.booking').dataset.id, biz = list.filter(function (x) { return x.id === id; })[0], act = b.dataset.act;
    if (act === 'pay') patch(id, { addDays: 30, active: true }, '+30 gün eklendi');
    else if (act === 'toggle') patch(id, { active: !biz.active }, biz.active ? 'Pasif' : 'Aktif');
    else if (act === 'copyLinks') copy(location.origin + '/' + biz.slug + '\n' + location.origin + '/' + biz.slug + '/admin');
    else if (act === 'pw') { var p = prompt('Yeni panel şifresi (en az 6 karakter):', ''); if (p) patch(id, { password: p }, 'Şifre güncellendi'); }
    else if (act === 'slug') { var s = prompt('Yeni link adı (eski link çalışmaz olur!):', biz.slug); if (s && s !== biz.slug) patch(id, { slug: s }, 'Link güncellendi'); }
    else if (act === 'type') { var t = prompt('Tür: berber / kuafor / unisex (hizmet listesi değişmez)', biz.type); if (t && t !== biz.type) patch(id, { type: t }, 'Tür güncellendi'); }
    else if (act === 'fee') { var f = prompt('Aylık ücret (₺):', biz.fee); if (f !== null && f !== '') patch(id, { fee: Number(f) }, 'Ücret güncellendi'); }
    else if (act === 'del') {
      if (!confirm('"' + biz.name + '" ve TÜM randevuları silinsin mi? Geri alınamaz.')) return;
      api('businesses/' + id, { method: 'DELETE' }).then(function () { toast('Silindi'); loadStats(); loadBiz(); }).catch(function (er) { alert(er.message); });
    }
  };
  if ($('demoReset')) $('demoReset').onclick = function () { if (!confirm('3 demo işletme ilk haline döndürülsün mü?')) return; api('demo-reset', { method: 'POST' }).then(function () { toast('Demolar sıfırlandı'); loadBiz(); }).catch(function (e) { alert(e.message); }); };
  $('createBtn').onclick = function () {
    var box = $('createResult'); box.innerHTML = '';
    var body = { name: $('newName').value.trim(), slug: $('newSlug').value.trim(), password: $('newPass').value.trim(), plan: $('newPlan').value, fee: Number($('newFee').value) || 0, whatsappNumber: $('newWa').value, type: ($('newType') && $('newType').value) || 'berber' };
    if (!body.name) { box.innerHTML = '<div class="result-box error">İşletme adı gerekli</div>'; return; }
    api('businesses', { method: 'POST', body: JSON.stringify(body) }).then(function (b) {
      var cust = location.origin + b.customerUrl, adm = location.origin + b.adminUrl;
      var msg = 'Merhaba, ' + b.name + ' için online randevu sisteminiz hazır 🎉\n\n📅 Müşterilerinizin randevu alacağı link:\n' + cust + '\n\n🔐 Yönetim paneliniz (telefondan açın):\n' + adm + '\nŞifre: ' + b.password + '\n\nİlk iş: Panelde "Ayarlar"dan WhatsApp numaranızı, hizmetlerinizi ve çalışma saatlerinizi girin, şifrenizi değiştirin. "Paylaş" sekmesinde QR kodunuz var.';
      box.innerHTML = '<div class="result-box"><strong>İşletme oluşturuldu ✓</strong><br><br>Müşteri linki: <a target="_blank" href="' + cust + '">' + cust + '</a><br>Panel: <a target="_blank" href="' + adm + '">' + adm + '</a><br>Şifre: <strong>' + esc(b.password) + '</strong><br>' +
        '<div class="row" style="margin-top:12px"><button class="btn btn-wa btn-sm" id="copyMsg" style="width:100%">Müşteriye mesajı kopyala</button><a class="btn btn-outline btn-sm" style="width:100%" target="_blank" href="https://wa.me/?text=' + encodeURIComponent(msg) + '">WhatsApp\'ta aç</a></div></div>';
      $('copyMsg').onclick = function () { copy(msg); };
      ['newName', 'newSlug', 'newPass', 'newWa'].forEach(function (i) { $(i).value = ''; });
      loadStats(); loadBiz(); toast('İşletme eklendi');
    }).catch(function (e) { box.innerHTML = '<div class="result-box error">' + esc(e.message) + '</div>'; });
  };
  $('platBtn').onclick = function () {
    api('platform', { method: 'PATCH', body: JSON.stringify({ platformName: $('pName').value, contactWhatsapp: $('pWa').value, priceText: $('pPrice').value, enforceExpiry: $('pEnforce').checked }) }).then(function () { toast('Kaydedildi'); }).catch(function (e) { alert(e.message); });
  };
  $('bkBtn').onclick = function () {
    fetch('/api/super/backup', { headers: { 'X-Token': localStorage.getItem(KEY) || '' } }).then(function (r) { if (!r.ok) throw new Error('Yedek alınamadı'); return r.blob(); }).then(function (blob) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'randevupro-yedek-' + new Date().toISOString().slice(0, 10) + '.json'; document.body.appendChild(a); a.click(); a.remove(); $('bkMsg').textContent = 'Yedek indirildi. Güvenli bir yerde saklayın.';
    }).catch(function (e) { alert(e.message); });
  };
  $('rsBtn').onclick = function () { $('rsFile').click(); };
  $('rsFile').onchange = function () {
    var f = this.files[0]; if (!f) return;
    if (!confirm('Dikkat: Şu anki TÜM veriler yedekteki verilerle DEĞİŞTİRİLECEK. Devam edilsin mi?')) { this.value = ''; return; }
    var rd = new FileReader();
    rd.onload = function () {
      var data; try { data = JSON.parse(rd.result); } catch (e) { alert('Dosya okunamadı'); return; }
      api('restore', { method: 'POST', body: JSON.stringify({ data: data }) }).then(function (r) { $('bkMsg').textContent = 'Geri yüklendi: ' + r.businesses + ' işletme, ' + r.bookings + ' randevu.'; loadStats(); loadBiz(); }).catch(function (e) { alert(e.message); });
    };
    rd.readAsText(f); this.value = '';
  };
  $('passBtn').onclick = function () {
    var msg = $('passMsg'); msg.style.color = 'var(--danger)';
    api('password', { method: 'POST', body: JSON.stringify({ currentPassword: $('curPass').value, newPassword: $('newSuper').value }) }).then(function (r) {
      $('curPass').value = ''; $('newSuper').value = ''; msg.style.color = 'var(--accent)'; msg.textContent = 'Güncellendi. ' + (r.note || ''); loadStats();
    }).catch(function (e) { msg.textContent = e.message; });
  };
  $('loginBtn').onclick = login;
  $('logoutBtn').onclick = function () { logout(false); };
  $('password').addEventListener('keydown', function (e) { if (e.key === 'Enter') login(); });
  if (localStorage.getItem(KEY)) showDash();
})();
