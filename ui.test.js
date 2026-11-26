// Kullanım: (bir kez) npm install ;  RATE_LIMIT_BOOK=1000 DATA_DIR=/tmp/td PORT=3051 node server.js &  sonra: BASE=http://localhost:3051 node tests/ui.test.js
const { JSDOM, VirtualConsole } = require('jsdom');
const B = process.env.BASE || 'http://localhost:3051';
let pass = 0, fail = 0; const errs = [];
const ok = (c, n) => { if (c) pass++; else { fail++; console.log('  ✗ FAIL:', n); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(path, pre) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errs.push(path + ' :: ' + (e.detail && e.detail.message || e.message)));
  const dom = await JSDOM.fromURL(B + path, {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.fetch = (u, o) => fetch(new URL(u, w.location.href), o);
      w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {};
      w.confirm = () => true; w.prompt = () => null; w.alert = (m) => errs.push('alert: ' + m);
      w.HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {}, fillStyle: '' });
      w.HTMLCanvasElement.prototype.toBlob = (cb) => cb(new w.Blob(['x']));
      w.URL.createObjectURL = () => 'blob:x'; w.HTMLAnchorElement.prototype.click = function () {};
      if (pre) pre(w);
    }
  });
  await wait(800);
  return dom.window;
}
const $ = (w, id) => w.document.getElementById(id);
const $$ = (w, sel) => [...w.document.querySelectorAll(sel)];
const click = (el) => el.dispatchEvent(new el.ownerDocument.defaultView.MouseEvent('click', { bubbles: true }));
const addD = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

(async () => {
  /* ===== müşteri sayfası: erkek berber (usta yok, tek kategori) ===== */
  let w = await open('/demo');
  ok($(w, 'bizName').textContent === 'Demo Berber', 'berber: işletme adı');
  ok($(w, 'typeChip').textContent === 'Erkek Berberi', 'berber: tür etiketi');
  ok($(w, 'cats').hidden, 'tek kategori: sekme yok');
  ok($$(w, '.svc').length === 8, 'berber: 8 hizmet kartı');
  ok($(w, 'stepStaff').hidden, 'usta adımı gizli');
  ok($(w, 'bar').hidden, 'alt çubuk başta gizli');
  click($$(w, '.svc')[0]); click($$(w, '.svc')[1]); await wait(900);
  ok($$(w, '.svc.on').length === 2, 'iki hizmet seçilebilir');
  ok(!$(w, 'bar').hidden && /2 hizmet · 50 dk/.test($(w, 'barSum').textContent), 'alt çubuk: 2 hizmet · 50 dk');
  ok($$(w, '.time').length > 0, 'saatler yüklendi (gün otomatik seçildi)');
  ok($(w, 'tmp') === null && $(w, 'stepDate').querySelector('.num').textContent === '2', 'adım numaraları');
  click($$(w, '.time:not([disabled])')[0]); await wait(200);
  ok(!$(w, 'stepInfo').classList.contains('locked') && /Toplam/.test($(w, 'summary').textContent), 'özet + bilgi adımı açıldı');
  $(w, 'name').value = 'UI Test'; $(w, 'phone').value = '0538 000 11 22';
  click($(w, 'bookBtn')); await wait(500);
  ok(/onay/i.test($(w, 'result').textContent), 'KVKK işaretlenmeden gönderilmez');
  $(w, 'consent').checked = true; click($(w, 'bookBtn')); await wait(900);
  ok(!$(w, 'successCard').hidden && /^[A-Z0-9]{6}$/.test(($(w, 'successCard').querySelector('.code-big') || {}).textContent || ''), 'başarı kartı + randevu kodu');
  const code = $(w, 'successCard').querySelector('.code-big').textContent;
  ok($(w, 'cCode').value === code, 'kod iptal alanına yazıldı');
  w.close();
  // tekrar aç: "geçen sefer" önerisi + kayıtlı bilgiler
  w = await open('/demo', (x) => { x.localStorage.setItem('rp_last_demo', JSON.stringify({ name: 'UI Test', phone: '0538 000 11 22', services: ['sac', 'sakal'] })); });
  ok(!$(w, 'rebook').hidden && /tekrar seç/.test($(w, 'rebook').textContent), 'tekrar randevu önerisi');
  click($(w, 'rebook')); await wait(700);
  ok($$(w, '.svc.on').length === 2, 'tekrar seç: 2 hizmet işaretlendi');
  ok($(w, 'name').value === 'UI Test', 'kayıtlı ad dolduruldu');
  w.close();

  /* ===== müşteri sayfası: karma salon (kategori sekmeleri + uzman) ===== */
  w = await open('/demo-karma');
  ok(!$(w, 'cats').hidden && $$(w, '#cats button').length === 3, 'karma: Erkek/Kadın/Çocuk sekmeleri');
  ok(!$(w, 'stepStaff').hidden, 'karma: uzman adımı görünür');
  ok($(w, 'stepStaff').querySelector('.num').textContent === '2' && $(w, 'stepInfo').querySelector('.num').textContent === '5', 'karma: adım numaraları 1-5');
  const erkekCount = $$(w, '.svc').length;
  click($$(w, '#cats button')[1]); await wait(100);
  ok($$(w, '.svc').length === 5 && $$(w, '.svc')[0].textContent.includes('Saç Kesimi'), 'Kadın sekmesi: 5 kadın hizmeti');
  ok($$(w, '.svc').some((e) => /’den/.test(e.textContent)), '’den başlayan fiyat gösterilir');
  click($$(w, '.svc')[0]); await wait(900);
  const names = $$(w, '.stf b').map((e) => e.textContent);
  ok(names.includes('Ayşe') && !names.includes('Mehmet'), 'kadın hizmetinde berber Mehmet listelenmez: ' + names.join());
  ok($$(w, '.stf')[0].textContent.includes('Fark etmez'), '"Fark etmez" seçeneği');
  click($$(w, '#cats button')[0]); click($$(w, '.svc')[0]); await wait(900);
  ok($$(w, '.stf b').map((e) => e.textContent).join() === 'Fark etmez', 'kadın+erkek hizmet birlikte: uygun uzman yok → yalnız "Fark etmez"');
  ok(!$(w, 'staffNote').hidden, 'uyarı notu gösterilir');
  w.close();

  /* ===== müşteri sayfası: olmayan işletme ===== */
  w = await open('/yok-boyle-isletme');
  ok(/bulunamadı/i.test($(w, 'stateMsg').textContent), 'olmayan işletme mesajı');
  w.close();

  /* ===== admin paneli ===== */
  w = await open('/demo-karma/admin');
  ok(!$(w, 'loginView').hidden && $(w, 'dashView').hidden, 'admin: giriş ekranı');
  $(w, 'password').value = 'berber123'; click($(w, 'loginBtn')); await wait(1500);
  ok(!$(w, 'dashView').hidden && !$(w, 'nav').hidden, 'admin: panel açıldı');
  ok(/Karma Salon/.test($(w, 'hTitle').textContent), 'admin: başlık');
  ok($$(w, '#banners .banner').some((b) => /demo/i.test(b.textContent)), 'demo bilgi bandı');
  ok($$(w, '#stats .stat').length === 6, 'admin: 6 istatistik kartı');
  ok($$(w, '#staffSeg button').length === 4, 'admin: uzman filtresi (hepsi + 3)');
  // geçmiş gün: örnek (demo) veriler listelenir
  click($(w, 'prevDay')); await wait(900);
  ok($$(w, '#list .booking').length > 0, 'dünün örnek randevuları listelendi');
  // takvim
  click($$(w, '#nav button')[1]); await wait(1200);
  ok($$(w, '.cal-col').length === 3 && $$(w, '.cal-head').map((e) => e.textContent).join().includes('Mehmet'), 'takvim: 3 uzman sütunu');
  click($(w, 'blockBtn')); await wait(100);
  ok(!!$(w, 'bkOk') && !!$(w, 'bkU'), 'blok penceresi açıldı');
  $(w, 'modalRoot').innerHTML = '';
  // müşteriler
  click($$(w, '#nav button')[2]); await wait(1200);
  ok($$(w, '#custList .cust').length > 3, 'müşteri kartları listelendi');
  click($$(w, '#custList .cust')[0]); await wait(900);
  ok(!!$(w, 'cNote') && /Ziyaret/.test($(w, 'modalRoot').textContent), 'müşteri penceresi: not alanı + özet');
  $(w, 'modalRoot').innerHTML = '';
  // rapor
  click($$(w, '#nav button')[3]); await wait(1500);
  ok($$(w, '#reportBox svg.chart').length >= 3, 'rapor: SVG grafikler çizildi (' + $$(w, '#reportBox svg.chart').length + ')');
  ok($$(w, '#reportBox .kpi .stat').length === 8, 'rapor: 8 KPI');
  ok(/Erkek \/ Kadın dağılımı/.test($(w, 'reportBox').textContent) && /Uzman performansı/.test($(w, 'reportBox').textContent), 'rapor: erkek/kadın + uzman bölümleri');
  click($$(w, '#rangeSeg button')[2]); await wait(1000);
  ok($$(w, '#rangeSeg button.on')[0].textContent === '30 gün', 'rapor: 30 gün aralığı');
  // ayarlar
  click($$(w, '#nav button')[4]); await wait(1000);
  ok($$(w, '#svcEd .sv-card').length === 10 && $$(w, '#stfEd .sv-card').length === 3, 'ayarlar: 10 hizmet + 3 uzman editörü');
  ok($$(w, '#stfEd .sv-card')[0].querySelectorAll('.f-svc input').length === 10, 'uzman kartında hizmet yetkisi kutuları');
  click($(w, 'addSvc')); click($(w, 'addStf')); await wait(100);
  ok($$(w, '#svcEd .sv-card').length === 11 && $$(w, '#stfEd .sv-card').length === 4, 'hizmet/uzman eklenebilir');
  click($$(w, '#svcEd [data-del]')[10]); click($$(w, '#stfEd [data-del]')[3]); await wait(100);
  ok($$(w, '#svcEd .sv-card').length === 10 && $$(w, '#stfEd .sv-card').length === 3, 'eklenenler silinebilir');
  click($(w, 'saveSet')); await wait(1200);
  ok($$(w, '#svcEd .sv-card').length === 10, 'kaydet sonrası ayarlar yeniden yüklendi');
  // paylaş
  click($$(w, '#nav button')[5]); await wait(400);
  ok(/demo-karma/.test($(w, 'shareUrl').textContent), 'paylaş: link');
  click($(w, 'logoutBtn')); await wait(500);
  ok(!$(w, 'loginView').hidden, 'çıkış yapınca giriş ekranı');
  w.close();

  /* ===== ana sayfa + süper panel ===== */
  w = await open('/');
  ok(/tek çatıda/.test(w.document.body.textContent) && $$(w, '.persona').length === 3, 'ana sayfa: kadın/erkek/karma kartları');
  ok($$(w, '#cta a').length >= 3, 'ana sayfa: 3 demo butonu');
  w.close();
  w = await open('/super');
  ok(!!$(w, 'loginView'), 'süper panel yüklendi');
  w.close();

  ok(errs.length === 0, 'JS hatası yok: ' + errs.slice(0, 3).join(' | '));
  console.log(`\nUI PASS ${pass}  FAIL ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
