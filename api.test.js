'use strict';
// Çalıştır: sunucu açıkken  BASE=http://localhost:3000 node tests/api.test.js   (veya npm test)
const BASE = process.env.BASE || 'http://localhost:3000';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ ' + m); } };
async function call(method, path, body, token) {
  const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', 'x-token': token || '' }, body: body ? JSON.stringify(body) : undefined });
  let d = {}; try { d = await r.json(); } catch {}
  return { s: r.status, d };
}
const trNow = () => { const [d, t] = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Istanbul', hourCycle: 'h23' }).split(' '); const [h, m] = t.split(':').map(Number); return { date: d, min: h * 60 + m }; };
const addD = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const wd = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
const T = trNow().date, D1 = addD(T, 1), D2 = addD(T, 2), D3 = addD(T, 3), D4 = addD(T, 4), D5 = addD(T, 5);
let ph = 0; const phone = () => '053' + String(10000000 + (++ph) * 7 + Math.floor(Date.now() % 1000)).slice(0, 8);
const firstFree = (r) => r.d.slots.filter((s) => s.available);

(async () => {
  console.log('API testleri →', BASE);
  /* ---- genel ---- */
  let r = await call('GET', '/api/health'); ok(r.s === 200 && r.d.version.startsWith('4.'), 'health v4');
  r = await call('GET', '/api/platform'); ok(r.d.demos.length === 3 && r.d.hasDemo && r.d.hasDemoKuafor, 'platform: 3 demo');
  r = await call('GET', '/api/b/yok-boyle'); ok(r.s === 404, 'olmayan işletme 404');

  /* ---- karma salon ---- */
  r = await call('GET', '/api/b/demo-karma');
  const karma = r.d;
  ok(r.s === 200 && karma.type === 'unisex' && karma.categories.map((c) => c.id).join() === 'erkek,kadin,cocuk', 'karma: erkek/kadın/çocuk kategorileri');
  ok(karma.staff.length === 3 && karma.services.every((s) => s.category && 'priceFrom' in s), 'karma: 3 uzman, hizmetlerde kategori+priceFrom');
  const pf = karma.services.find((s) => s.id === 'k-boyama'); ok(pf.priceFrom === true, 'boyama ’den başlayan');
  r = await call('GET', `/api/b/demo-karma/slots?date=${D1}`); ok(r.s === 400, 'hizmetsiz slot 400');
  r = await call('GET', `/api/b/demo-karma/slots?date=${D1}&serviceIds=zzz`); ok(r.s === 400, 'geçersiz hizmet 400');
  // usta yetkisi: Mehmet (erkek) kadın hizmetini yapamaz
  r = await call('GET', `/api/b/demo-karma/slots?date=${D1}&serviceIds=k-kesim&staffId=u-mehmet`); ok(r.d.slots.length === 0 && r.d.reason, 'erkek berber kadın hizmeti vermez (gerekçeli boş)');
  r = await call('GET', `/api/b/demo-karma/slots?date=${D1}&serviceIds=k-kesim&staffId=any`); ok(firstFree(r).length > 0, 'kadın hizmeti: Ayşe/Elif ile slot var');
  r = await call('GET', `/api/b/demo-karma/slots?date=${D1}&serviceIds=k-kesim,k-fon,e-sac`); ok(r.d.slots.length === 0 && r.d.reason, 'aynı kişi hem kadın hem erkek hizmeti yapamaz');
  // Elif pazartesi izinli
  let mon = D1; for (let i = 0; i < 7 && wd(mon) !== 1; i++) mon = addD(mon, 1);
  r = await call('GET', `/api/b/demo-karma/slots?date=${mon}&serviceIds=k-boyama&staffId=u-elif`); ok(r.d.slots.length === 0, 'Elif pazartesi izinli');
  r = await call('GET', `/api/b/demo-karma/slots?date=${D1}&serviceIds=k-boyama&staffId=u-elif`);
  if (wd(D1) !== 1) ok(r.d.slots.length > 0 && r.d.slots[0].time >= '11:00', 'Elif özel saat 11:00 sonrası');
  // çoklu hizmet: toplam süre
  const multi = `/api/b/demo-karma/slots?date=${D1}&serviceIds=k-kesim,k-fon`; // 40+35 = 75 dk
  r = await call('GET', multi + '&staffId=u-ayse'); const s75 = firstFree(r);
  ok(s75.length > 0, 'çoklu hizmet slot var');
  const body = (o) => Object.assign({ name: 'Test Kişi', phone: phone(), consent: true }, o);
  r = await call('POST', '/api/b/demo-karma/bookings', { serviceIds: ['k-kesim'], date: D1, time: '10:00', name: 'A B', phone: '0531 000 00 01' }); ok(r.s === 400 && /onay/i.test(r.d.error), 'KVKK onayı zorunlu');
  r = await call('POST', '/api/b/demo-karma/bookings', body({ serviceIds: ['k-kesim', 'k-fon'], date: D1, time: s75[0].time, staffId: 'u-ayse' }));
  ok(r.s === 201 && r.d.booking.serviceDuration === 75 && r.d.booking.servicePrice === 600 && r.d.booking.services.length === 2 && r.d.booking.staffName === 'Ayşe', 'çoklu hizmet: süre 75, fiyat 600, usta Ayşe');
  const b1 = r.d.booking, p1 = r.d.booking && null;
  r = await call('GET', multi + '&staffId=u-ayse'); ok(!firstFree(r).some((s) => s.time === s75[0].time), 'alınan saat dolu görünür');
  r = await call('POST', '/api/b/demo-karma/bookings', body({ serviceIds: ['k-kesim', 'k-fon'], date: D1, time: s75[0].time, staffId: 'u-ayse' })); ok(r.s === 409, 'aynı usta aynı saat çakışır');
  r = await call('POST', '/api/b/demo-karma/bookings', body({ serviceIds: ['k-kesim'], date: D1, time: s75[0].time, staffId: 'u-mehmet' })); ok(r.s === 409, 'yetkisiz usta ile randevu reddedilir');
  r = await call('POST', '/api/b/demo-karma/bookings', body({ serviceIds: ['e-sac', 'e-sakal'], date: D1, time: '10:00', staffId: 'u-mehmet' })); ok(r.s === 201 && r.d.booking.serviceDuration === 50, 'erkek: saç+sakal 50 dk');

  /* ---- aile / limit kuralları ---- */
  const fam = phone();
  r = await call('POST', '/api/b/demo-karma/bookings', { serviceIds: ['k-kesim'], date: D2, time: '10:00', name: 'Anne Hanım', phone: fam, consent: true, staffId: 'u-ayse' }); ok(r.s === 201, 'aile: anne randevusu');
  r = await call('POST', '/api/b/demo-karma/bookings', { serviceIds: ['c-kesim'], date: D2, time: '11:00', name: 'Kız Çocuk', phone: fam, consent: true }); ok(r.s === 201, 'aile: aynı telefon, farklı ad, aynı gün OK');
  r = await call('POST', '/api/b/demo-karma/bookings', { serviceIds: ['k-fon'], date: D3, time: '10:00', name: 'Üçüncü', phone: fam, consent: true }); ok(r.s === 409 && r.d.code === 'HAS_ACTIVE', 'aktif randevu limiti (2)');
  r = await call('POST', '/api/b/demo-karma/bookings', { serviceIds: ['k-fon'], date: D2, time: '14:00', name: 'Anne  Hanım', phone: fam, consent: true }); ok(r.s === 409, 'limit/aynı gün aynı kişi engeli');

  /* ---- iptal politikası ---- */
  const kP = phone();
  r = await call('POST', '/api/b/demo-kuafor/bookings', { serviceIds: ['kesim'], date: D4, time: '10:00', name: 'Iptal Test', phone: kP, consent: true }); ok(r.s === 201, 'kuaför randevusu'); const cb = r.d.booking;
  r = await call('POST', '/api/b/demo-kuafor/my-booking', { phone: kP, code: cb.code }); ok(r.s === 200 && r.d.booking.services.length === 1, 'randevu sorgula');
  r = await call('POST', '/api/b/demo-kuafor/my-booking', { phone: '0500 000 00 00', code: cb.code }); ok(r.s === 404, 'yanlış telefon bulamaz');

  /* ---- admin: giriş ---- */
  r = await call('POST', '/api/b/demo-karma/admin/login', { password: 'yanlis' }); ok(r.s === 401, 'yanlış şifre 401');
  r = await call('POST', '/api/b/demo-karma/admin/login', { password: 'berber123' }); const tk = r.d.token; ok(r.s === 200 && tk, 'admin giriş');
  r = await call('GET', '/api/b/demo-karma/admin/me'); ok(r.s === 401, 'tokensız 401');
  const A = (m, p, b) => call(m, '/api/b/demo-karma/admin/' + p, b, tk);
  r = await A('GET', 'me'); ok(r.d.demo === true && r.d.typeLabel, 'me: demo bayrağı');
  r = await A('POST', 'password', { currentPassword: 'berber123', newPassword: 'yenisifre1' }); ok(r.s === 403, 'demo şifresi değiştirilemez');
  r = await A('GET', 'stats'); ok(r.s === 200 && typeof r.d.waitlist === 'number', 'stats');
  r = await A('GET', `bookings?date=${D1}`); ok(r.d.length >= 2 && r.d[0].services && r.d[0].staffName !== undefined, 'randevu listesi (çoklu hizmet + usta adı)');
  const ayseB = r.d.find((b) => b.serviceName === 'Saç Kesimi + Yıkama + Fön'); ok(!!ayseB, 'birleşik hizmet adı');

  /* ---- taşıma ---- */
  r = await A('PATCH', 'bookings/' + ayseB.id, { date: D3, time: '15:00' }); ok(r.s === 200 && r.d.date === D3, 'randevu taşındı');
  r = await A('POST', 'bookings', { serviceIds: ['k-kesim'], date: D3, time: '15:30', name: 'Elle', staffId: 'u-ayse' }); ok(r.s === 409, 'admin: çakışma reddedilir');
  r = await A('POST', 'bookings', { serviceIds: ['k-kesim'], date: D3, time: '08:00', name: 'Erken', staffId: 'u-ayse' }); ok(r.s === 400, 'admin: mesai dışı reddedilir');
  r = await A('POST', 'bookings', { serviceIds: ['k-kesim'], date: D3, time: '17:00', name: 'Elle Ekle', staffId: 'u-ayse' }); ok(r.s === 201 && r.d.status === 'onaylandi', 'admin: elle randevu');
  const manual = r.d;
  r = await A('PATCH', 'bookings/' + manual.id, { time: '15:30' }); ok(r.s === 409, 'taşırken çakışma 409');
  r = await A('PATCH', 'bookings/' + manual.id, { status: 'iptal' }); ok(r.s === 200, 'iptal');
  r = await A('PATCH', 'bookings/' + manual.id, { date: D4 }); ok(r.s === 400, 'iptal randevu taşınamaz');
  r = await A('PATCH', 'bookings/' + manual.id, { status: 'gelmedi' }); ok(r.s === 400, 'başlamamış randevu gelmedi olamaz');
  r = await A('PATCH', 'bookings/' + manual.id, {}); ok(r.s === 400, 'boş PATCH 400');
  r = await A('DELETE', 'bookings/' + manual.id); ok(r.s === 200, 'sil');

  /* ---- bloklar ---- */
  r = await A('POST', 'blocks', { date: D5, start: '12:00', end: '14:00', staffId: 'u-ayse', reason: 'Öğle' }); ok(r.s === 201, 'blok eklendi'); const blk = r.d;
  r = await call('GET', `/api/b/demo-karma/slots?date=${D5}&serviceIds=k-kesim&staffId=u-ayse`); ok(!r.d.slots.some((s) => s.available && s.time >= '12:00' && s.time < '14:00'), 'bloklu saatte slot yok');
  r = await A('POST', 'blocks', { date: D3, start: '15:00', end: '16:00', staffId: 'u-ayse' }); ok(r.s === 409, 'randevu olan saate blok konamaz');
  r = await A('POST', 'blocks', { date: D5, start: '16:00', end: '15:00' }); ok(r.s === 400, 'blok saatleri hatalı');
  r = await A('POST', 'blocks', { date: D5, allDay: true, staffId: 'u-mehmet' }); ok(r.s === 201, 'tüm gün blok'); const blk2 = r.d;
  r = await call('GET', `/api/b/demo-karma/slots?date=${D5}&serviceIds=e-sac&staffId=u-mehmet`); ok(r.d.slots.length === 0, 'tüm gün blok: slot yok');
  r = await A('GET', 'blocks'); ok(r.d.length >= 2 && r.d[0].staffName !== undefined, 'blok listesi');
  await A('DELETE', 'blocks/' + blk.id); r = await A('DELETE', 'blocks/' + blk2.id); ok(r.s === 200, 'blok silindi');
  r = await call('GET', `/api/b/demo-karma/slots?date=${D5}&serviceIds=e-sac&staffId=u-mehmet`); ok(firstFree(r).length > 0, 'blok kalkınca slot döner');

  /* ---- bekleme listesi ---- */
  const wp = phone();
  r = await call('POST', '/api/b/demo-karma/waitlist', { serviceIds: ['k-kesim'], date: D2, name: 'Bekleyen', phone: wp, consent: true }); ok(r.s === 201, 'bekleme listesine yazıldı');
  r = await call('POST', '/api/b/demo-karma/waitlist', { serviceIds: ['k-kesim'], date: D2, name: 'Bekleyen', phone: wp, consent: true }); ok(r.s === 409, 'aynı gün tekrar yazılamaz');
  r = await call('POST', '/api/b/demo-karma/waitlist', { serviceIds: ['k-kesim'], date: D2, name: 'X', phone: wp }); ok(r.s === 400, 'bekleme: onay şart');
  r = await A('GET', `waitlist?date=${D2}`); ok(r.d.length === 1 && r.d[0].serviceName, 'admin bekleme listesini görür');
  r = await A('DELETE', 'waitlist/' + r.d[0].id); ok(r.s === 200, 'bekleme kaydı silindi');

  /* ---- müşteri kartları + rapor ---- */
  r = await A('GET', 'customers'); ok(r.s === 200 && r.d.length > 5 && r.d[0].key, 'müşteri listesi');
  const withNote = r.d.find((c) => c.canNote);
  r = await A('PATCH', 'customers/' + withNote.key, { note: '1 numara yan, boya 7.1' }); ok(r.s === 200, 'müşteri notu kaydedildi');
  r = await A('GET', 'customers?q=' + encodeURIComponent('boya 7.1')); ok(r.d.length === 1 && r.d[0].note.includes('7.1'), 'nota göre arama');
  r = await A('PATCH', 'customers/abc', { note: 'x' }); ok(r.s === 404 || r.s === 400, 'geçersiz müşteri anahtarı');
  await A('PATCH', 'customers/' + withNote.key, { note: '' });
  r = await A('GET', 'report?days=14'); ok(r.s === 200 && r.d.daily.length === 14 && r.d.kpi.bookings > 0 && r.d.topServices.length > 0 && r.d.categories.length >= 2 && r.d.staff.length >= 2 && r.d.weekdays.length === 7, 'rapor: günlük+hizmet+kategori+uzman');
  r = await A('GET', 'report?days=999'); ok(r.d.days === 14, 'rapor: geçersiz aralık 14’e düşer');

  /* ---- ayarlar ---- */
  r = await A('GET', 'settings'); const st = r.d; ok(st.leadMinutes === 15 && st.cancelHours === 2 && st.maxActivePerPhone === 2 && st.categories.erkek, 'ayarlar: yeni alanlar');
  r = await A('PATCH', 'settings', { services: [] }); ok(r.s === 400, 'hizmetsiz ayar reddedilir');
  r = await A('PATCH', 'settings', { cancelHours: 100 }); ok(r.s === 400, 'iptal süresi sınırı');
  r = await A('PATCH', 'settings', { maxActivePerPhone: 0 }); ok(r.s === 400, 'aktif limit sınırı');
  r = await A('PATCH', 'settings', { staff: [{ name: 'Z', start: '09:00' }] }); ok(r.s === 400, 'uzman saati eksikse 400');
  r = await A('PATCH', 'settings', { staff: [] }); ok(r.s === 400 && /yaklaşan randevu/.test(r.d.error), 'randevusu olan uzmanlar silinemez');
  // yeni hizmet + yeni uzman aynı istekte (istemci üretimli kimlik)
  const svc = st.services.concat([{ id: 'syeni01', name: 'Kaş-Kirpik', duration: 20, price: 200, category: 'kadin', priceFrom: true, desc: 'Test' }]);
  const stf = st.staff.map((x) => x).concat([{ id: 'uyeni01', name: 'Deniz', title: 'Güzellik', serviceIds: ['syeni01', 'yok-boyle'], offWeekdays: [0], start: '12:00', end: '18:00' }]);
  r = await A('PATCH', 'settings', { services: svc, staff: stf, cancelHours: 72 }); ok(r.s === 200, 'ayar: yeni hizmet + uzman');
  r = await A('GET', 'settings'); const dn = r.d.staff.find((x) => x.id === 'uyeni01');
  ok(dn && dn.serviceIds.join() === 'syeni01' && dn.start === '12:00' && r.d.services.find((x) => x.id === 'syeni01').priceFrom === true, 'uzman hizmet yetkisi kaydedildi, geçersiz id atıldı');
  r = await call('GET', `/api/b/demo-karma/slots?date=${D1}&serviceIds=syeni01&staffId=any`); ok(wd(D1) === 0 ? r.d.slots.length === 0 : firstFree(r).length > 0 && firstFree(r)[0].time >= '12:00', 'yeni uzman yalnız kendi hizmetinde, kendi saatlerinde');
  // iptal politikası (72 saat)
  const cp = phone();
  r = await call('POST', '/api/b/demo-karma/bookings', { serviceIds: ['c-kesim'], date: D1, time: '16:00', name: 'Politika', phone: cp, consent: true }); const pb = r.d.booking;
  r = await call('POST', '/api/b/demo-karma/cancel', { phone: cp, code: pb.code }); ok(r.s === 400 && r.d.code === 'TOO_LATE', 'iptal süresi dolmuş: TOO_LATE');
  await A('PATCH', 'settings', { cancelHours: 0 });
  r = await call('POST', '/api/b/demo-karma/cancel', { phone: cp, code: pb.code }); ok(r.s === 200, 'süre 0: iptal olur');
  await A('PATCH', 'settings', { cancelHours: 2, services: st.services, staff: st.staff });

  /* ---- süper panel + yeni işletme ---- */
  r = await call('POST', '/api/super/login', { password: 'yanlis' }); ok(r.s === 401, 'süper: yanlış şifre');
  r = await call('POST', '/api/super/login', { password: process.env.SUPER_PASSWORD || 'super123' }); const sk = r.d.token; ok(!!sk, 'süper giriş');
  const S = (m, p, b) => call(m, '/api/super/' + p, b, sk);
  r = await S('GET', 'businesses'); ok(r.d.length === 3 && r.d.every((b) => b.demo), 'süper: 3 demo listede');
  r = await S('POST', 'businesses', { name: 'Güzellik Salonu Çarşı', type: 'unisex', password: 'sifre1234' }); const nb = r.d; ok(r.s === 201 && nb.slug === 'guzellik-salonu-carsi' && nb.type === 'unisex', 'yeni karma salon');
  r = await call('GET', '/api/b/' + nb.slug); ok(r.d.categories.length === 3 && r.d.services.length === 10, 'yeni karma salon: hazır hizmet şablonu');
  r = await S('POST', 'businesses', { name: 'Kadın Güzellik', type: 'kuafor', password: 'sifre1234' }); r = await call('GET', '/api/b/' + r.d.slug); ok(r.d.categories.map((c) => c.id).join() === 'kadin' && r.d.services.length === 11, 'kadın kuaför şablonu');
  r = await S('POST', 'businesses', { name: 'Erkek Salon', type: 'berber', password: 'sifre1234' }); const eb = r.d; r = await call('GET', '/api/b/' + eb.slug); ok(r.d.services.length === 8 && r.d.services[0].id === 'sac', 'erkek berber şablonu');
  r = await call('POST', `/api/b/${nb.slug}/admin/login`, { password: 'sifre1234' }); const nt = r.d.token;
  r = await call('POST', `/api/b/${nb.slug}/admin/password`, { currentPassword: 'sifre1234', newPassword: 'abc' }, nt); ok(r.s === 400, 'kısa şifre reddedilir');
  r = await call('POST', `/api/b/${nb.slug}/admin/password`, { currentPassword: 'sifre1234', newPassword: 'cokguclu99' }, nt); ok(r.s === 200, 'işletme şifre değiştirir');
  r = await S('PATCH', 'businesses/' + nb.id, { type: 'kuafor' }); ok(r.s === 200 && r.d.type === 'kuafor', 'süper: tür değiştir');
  r = await S('GET', 'stats'); ok(r.d.businesses >= 3 && r.d.version, 'süper stats demoları saymaz');

  /* ---- demo silinince geri gelmez + geçiş (v3 yedeği) ---- */
  r = await S('GET', 'backup'); const bk = r.d; ok(bk.schema === 4 && bk.sessions.length === 0, 'yedek v4');
  const without = Object.assign({}, bk, { businesses: bk.businesses.filter((b) => b.slug !== 'demo-kuafor'), bookings: [] });
  r = await S('POST', 'restore', { data: without }); ok(r.s === 200, 'geri yükleme');
  r = await call('GET', '/api/b/demo-kuafor'); ok(r.s === 404, 'silinen demo geri gelmedi (v3 hatası düzeldi)');
  const v3 = {
    superPassword: process.env.SUPER_PASSWORD || 'super123',
    businesses: [{ id: 'aaaaaaaaaaaaaaaa', slug: 'eski-berber', name: 'Eski Berber', password: 'abc12345', services: [{ id: 'sac', name: 'Saç', duration: 30, price: 200 }], staff: [{ id: 'u1', name: 'Ali' }], workingHours: { start: '09:00', end: '18:00' } }],
    bookings: [{ id: 'bbbbbbbbbbbbbbbb', businessId: 'aaaaaaaaaaaaaaaa', serviceId: 'sac', serviceName: 'Saç', servicePrice: 200, serviceDuration: 30, date: D2, time: '10:00', name: 'Eski Müşteri', phone: '0532 111 22 33', status: 'onaylandi' }]
  };
  r = await S('POST', 'restore', { data: v3 }); ok(r.s === 200, 'v3 yedeği geri yüklenir');
  r = await call('GET', '/api/b/demo-kuafor'); ok(r.s === 200, 'v3 geçişinde eksik demolar tek seferlik eklenir');
  r = await call('POST', '/api/b/eski-berber/admin/login', { password: 'abc12345' }); const et = r.d.token; ok(!!et, 'v3 düz şifre → hash ile giriş');
  r = await call('GET', `/api/b/eski-berber/admin/bookings?date=${D2}`, null, et); ok(r.d.length === 1 && r.d[0].services.length === 1 && r.d[0].staffName === 'Ali', 'v3 randevusu çoklu hizmet biçimine taşındı, usta atandı');
  r = await call('GET', '/api/b/eski-berber'); ok(r.d.type === 'berber' && r.d.services[0].category === 'erkek' && r.d.categories.length === 1, 'v3 hizmetlerine kategori eklendi');

  /* ---- sayfalar ---- */
  let h = await fetch(BASE + '/demo-karma'); let t = await h.text(); ok(h.status === 200 && t.includes('<title>Demo Karma Salon — Online Randevu</title>') && t.includes('og:title'), 'sayfa: işletme adı <title>/og içinde (WhatsApp önizleme)');
  h = await fetch(BASE + '/yok-boyle-isletme'); t = await h.text(); ok(h.status === 200 && t.includes('noindex'), 'bilinmeyen sayfa noindex');
  h = await fetch(BASE + '/'); ok(h.status === 200 && (h.headers.get('content-security-policy') || '').includes("default-src 'self'"), 'ana sayfa + CSP başlığı');
  for (const f of ['/book.js', '/admin.js', '/super.js', '/common.js', '/style.css', '/home.js']) { h = await fetch(BASE + f); ok(h.status === 200, f + ' yüklenir'); }
  h = await fetch(BASE + '/demo-karma/manifest.webmanifest'); ok(h.status === 200, 'manifest');
  h = await fetch(BASE + '/r/demo', { redirect: 'manual' }); ok(h.status === 301, 'eski /r/ linki yönlendirir');

  console.log(`\nAPI PASS ${pass}  FAIL ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
