'use strict';
/* RandevuPro v4 — erkek berber + kadın kuaför, tek çatı. Bağımlılık yok (yalnızca Node 18+). */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const VERSION = '4.0.0';
const SCHEMA = 4;
const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const TZ = process.env.TZ_NAME || 'Europe/Istanbul';
const SESSION_MS = 30 * 864e5;
const RESERVED = new Set(['super', 'api', 'r', 'admin', 'static', 'assets']);
const STATUSES = ['beklemede', 'onaylandi', 'tamamlandi', 'iptal', 'reddedildi', 'gelmedi'];
const DEAD = ['iptal', 'reddedildi', 'gelmedi'];
const ACTIVE = ['beklemede', 'onaylandi'];
const CATS = { erkek: 'Erkek', kadin: 'Kadın', cocuk: 'Çocuk', genel: 'Diğer' };
const CAT_ORDER = ['erkek', 'kadin', 'cocuk', 'genel'];
const TYPES = { berber: 'Erkek berber', kuafor: 'Kadın kuaför', unisex: 'Karma salon (kadın + erkek)' };
const DEMO_SLUGS = ['demo', 'demo-kuafor', 'demo-karma'];
const SEC = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'"
};

/* ───────── yardımcılar ───────── */
const uid = () => crypto.randomBytes(8).toString('hex');
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const normName = (s) => String(s || '').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
const uniq = (a) => [...new Set(a)];
const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return 'scrypt$' + salt + '$' + crypto.scryptSync(String(pw), salt, 32).toString('hex');
}
function verifyPassword(pw, stored) {
  const [t, salt, h] = String(stored || '').split('$');
  if (t !== 'scrypt' || !salt || !h) return false;
  const x = crypto.scryptSync(String(pw || ''), salt, 32);
  const y = Buffer.from(h, 'hex');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function slugify(s) {
  return String(s || '').toLowerCase()
    .replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}
function uniqueSlug(db, wanted, ignoreId) {
  let slug = slugify(wanted) || 'isletme';
  if (RESERVED.has(slug)) slug += '-isletme';
  let final = slug, n = 2;
  while (db.businesses.some((b) => b.slug === final && b.id !== ignoreId)) final = slug + '-' + n++;
  return final;
}
function randomPassword() {
  const a = 'abcdefghjkmnpqrstuvwxyz23456789';
  const r = crypto.randomBytes(8);
  let p = '';
  for (let i = 0; i < 8; i++) p += a[r[i] % a.length];
  return p;
}

/* ───────── zaman (Türkiye saati) ───────── */
function nowTR() {
  const s = new Date().toLocaleString('sv-SE', { timeZone: TZ, hourCycle: 'h23' });
  const [d, t] = s.split(' ');
  const [h, m] = t.split(':').map(Number);
  return { date: d, minutes: h * 60 + m };
}
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s)) && !isNaN(new Date(s + 'T00:00:00Z'));
const isTime = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s));
const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
const fmtMin = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
function addDays(d, n) { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
function weekday(d) { return new Date(d + 'T00:00:00Z').getUTCDay(); }
function daysBetween(a, b) { return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5); }
const trDate = (d) => d.split('-').reverse().join('.');
// randevuya kaç dakika kaldı (negatif = geçti)
const minutesUntil = (date, time, t) => daysBetween(t.date, date) * 1440 + toMin(time) - t.minutes;

/* ───────── varsayılan hizmetler (tür + kategori) ───────── */
const SV = (id, name, duration, price, category, priceFrom, desc) => ({ id, name, duration, price, category, priceFrom: !!priceFrom, desc: desc || '' });
function defaultServices(type) {
  const t = normalizeType(type);
  if (t === 'kuafor') {
    return [
      SV('kesim', 'Saç Kesimi', 40, 350, 'kadin'), SV('fon', 'Yıkama + Fön', 35, 250, 'kadin'),
      SV('boyama', 'Saç Boyama', 90, 800, 'kadin', true, 'Uzunluğa göre fiyat değişir'), SV('rofle', 'Röfle / Balyaj', 120, 1200, 'kadin', true),
      SV('keratin', 'Keratin / Bakım', 75, 900, 'kadin', true), SV('sekil', 'Topuz / Saç Şekillendirme', 60, 600, 'kadin', true),
      SV('gelin', 'Gelin Başı + Makyaj', 180, 3000, 'kadin', true, 'Deneme randevusu önerilir'), SV('makyaj', 'Makyaj', 45, 500, 'kadin'),
      SV('manikur', 'Manikür', 45, 300, 'kadin'), SV('kas', 'Kaş Şekillendirme', 15, 150, 'kadin'),
      SV('cocuk', 'Çocuk Saç Kesimi', 30, 250, 'kadin')
    ];
  }
  if (t === 'unisex') {
    return [
      SV('e-sac', 'Saç Kesimi', 30, 300, 'erkek'), SV('e-sakal', 'Sakal Tıraşı', 20, 150, 'erkek'), SV('e-sac-sakal', 'Saç + Sakal', 45, 400, 'erkek'),
      SV('e-boyama', 'Saç / Sakal Boyama', 60, 500, 'erkek', true),
      SV('k-kesim', 'Saç Kesimi', 40, 350, 'kadin'), SV('k-fon', 'Yıkama + Fön', 35, 250, 'kadin'),
      SV('k-boyama', 'Saç Boyama', 90, 800, 'kadin', true, 'Uzunluğa göre fiyat değişir'), SV('k-rofle', 'Röfle / Balyaj', 120, 1200, 'kadin', true),
      SV('k-keratin', 'Keratin / Bakım', 75, 900, 'kadin', true),
      SV('c-kesim', 'Çocuk Saç Kesimi', 25, 200, 'cocuk')
    ];
  }
  return [
    SV('sac', 'Saç Kesimi', 30, 250, 'erkek'), SV('sakal', 'Sakal Tıraşı', 20, 120, 'erkek'), SV('sac-sakal', 'Saç + Sakal', 45, 350, 'erkek'),
    SV('boyama', 'Saç Boyama', 60, 500, 'erkek', true), SV('fon', 'Yıkama + Fön', 20, 100, 'erkek'), SV('cilt', 'Cilt Bakımı / Maske', 30, 250, 'erkek'),
    SV('damat', 'Damat Tıraşı', 90, 1500, 'erkek', true, 'Randevu öncesi görüşme önerilir'), SV('cocuk', 'Çocuk Tıraşı', 25, 200, 'erkek')
  ];
}
function normalizeType(t) {
  const s = String(t || 'berber').toLowerCase();
  if (s === 'kuafor' || s === 'kadin' || s === 'kadın') return 'kuafor';
  if (s === 'unisex' || s === 'karma') return 'unisex';
  return 'berber';
}
const defaultAccent = (type) => (type === 'kuafor' ? '#db2777' : type === 'unisex' ? '#7c3aed' : '#16a34a');
const defaultCat = (type) => (type === 'kuafor' ? 'kadin' : type === 'unisex' ? 'genel' : 'erkek');
function cleanService(s, type) {
  return {
    id: String(s.id), name: str(s.name, 40), duration: Math.round(Number(s.duration)) || 30, price: Math.max(0, Math.round(Number(s.price) || 0)),
    category: CATS[s.category] ? s.category : defaultCat(type), priceFrom: !!s.priceFrom, desc: str(s.desc, 80)
  };
}
function cleanStaff(x) {
  const w = uniq((Array.isArray(x.offWeekdays) ? x.offWeekdays : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6));
  let start = isTime(x.start) ? x.start : '', end = isTime(x.end) ? x.end : '';
  if (!start || !end || toMin(start) >= toMin(end)) { start = ''; end = ''; }
  return {
    id: String(x.id), name: str(x.name, 30), title: str(x.title, 30),
    serviceIds: uniq((Array.isArray(x.serviceIds) ? x.serviceIds : []).filter((i) => typeof i === 'string')).slice(0, 60),
    offWeekdays: w.length >= 7 ? [] : w, start, end
  };
}

function newBiz(db, o) {
  const plan = o.plan || 'standart';
  const pw = o.password || 'berber123';
  const type = normalizeType(o.type);
  return {
    id: uid(), slug: uniqueSlug(db, o.slug || o.name), name: o.name,
    passHash: hashPassword(pw), passIsDefault: pw === 'berber123',
    active: true, plan, fee: Number(o.fee) || 0, type, demo: !!o.demo,
    paidUntil: addDays(nowTR().date, plan === 'deneme' ? 7 : 30),
    workingHours: { start: '10:00', end: '19:00' }, slotMinutes: 30,
    breakStart: '', breakEnd: '', closedWeekdays: [], closedDates: [], maxAdvanceDays: 30,
    autoApprove: false, staff: [], noShowLimit: 2, whatsappNumber: normalizeWa(o.whatsappNumber), address: '',
    leadMinutes: 15, cancelHours: 2, maxActivePerPhone: 2, blocks: [], waitlist: [], customerNotes: {},
    welcome: str(o.welcome, 200) || '', accent: defaultAccent(type),
    services: (Array.isArray(o.services) && o.services.length) ? o.services : defaultServices(type),
    createdAt: new Date().toISOString()
  };
}

/* ───────── demo işletmeler + örnek geçmiş veri (satış sunumu için dolu görünsün) ───────── */
function makeDemo(db, slug) {
  if (slug === 'demo-kuafor') return newBiz(db, { name: 'Demo Kuaför', slug, password: 'berber123', type: 'kuafor', demo: true });
  if (slug === 'demo-karma') {
    const b = newBiz(db, { name: 'Demo Karma Salon', slug, password: 'berber123', type: 'unisex', demo: true });
    const ids = (cat) => b.services.filter((s) => s.category === cat).map((s) => s.id);
    b.staff = [
      { id: 'u-mehmet', name: 'Mehmet', title: 'Usta Berber', serviceIds: [...ids('erkek'), ...ids('cocuk')], offWeekdays: [], start: '', end: '' },
      { id: 'u-ayse', name: 'Ayşe', title: 'Saç Stilisti', serviceIds: [...ids('kadin'), ...ids('cocuk')], offWeekdays: [], start: '', end: '' },
      { id: 'u-elif', name: 'Elif', title: 'Renk & Bakım Uzmanı', serviceIds: ['k-boyama', 'k-rofle', 'k-keratin', 'e-boyama'], offWeekdays: [1], start: '11:00', end: '19:00' }
    ];
    return b;
  }
  return newBiz(db, { name: 'Demo Berber', slug: 'demo', password: 'berber123', type: 'berber', demo: true });
}
function seedDemoBookings(db, biz) {
  db.bookings = db.bookings.filter((b) => !(b.businessId === biz.id && b.seed));
  let s = 7; for (const ch of biz.slug) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const names = ['Ahmet Y.', 'Mehmet K.', 'Ayşe D.', 'Fatma S.', 'Ali R.', 'Zeynep A.', 'Mustafa T.', 'Elif B.', 'Hasan C.', 'Merve Ö.', 'Emre Ş.', 'Selin G.', 'Can U.', 'Büşra N.', 'Burak E.', 'Deniz P.'];
  const today = nowTR().date;
  const resList = biz.staff.length ? biz.staff : [null];
  for (let k = 14; k >= 1; k--) {
    const date = addDays(today, -k);
    if (biz.closedWeekdays.includes(weekday(date))) continue;
    for (const st of resList) {
      if (st && st.offWeekdays.includes(weekday(date))) continue;
      const open = toMin((st && st.start) || biz.workingHours.start), close = toMin((st && st.end) || biz.workingHours.end);
      const pool = biz.services.filter((x) => !st || !st.serviceIds.length || st.serviceIds.includes(x.id));
      if (!pool.length) continue;
      let t = open + Math.floor(rnd() * 3) * 15;
      const n = 2 + Math.floor(rnd() * 4);
      for (let i = 0; i < n; i++) {
        const svc = pool[Math.floor(rnd() * pool.length)];
        if (t + svc.duration > close) break;
        const r = rnd(), ni = Math.floor(rnd() * names.length);
        db.bookings.push({
          id: uid(), code: genCode(db, biz.id), businessId: biz.id, businessSlug: biz.slug,
          services: [{ id: svc.id, name: svc.name, duration: svc.duration, price: svc.price }],
          serviceId: svc.id, serviceName: svc.name, servicePrice: svc.price, serviceDuration: svc.duration,
          date, time: fmtMin(t), name: names[ni], phone: '0500' + String(1000000 + ((ni + 3) * 7919) % 8999999), note: '',
          source: 'demo', seed: true, staffId: st ? st.id : '', staffName: st ? st.name : '',
          status: r < 0.78 ? 'tamamlandi' : r < 0.88 ? 'gelmedi' : 'iptal', createdAt: new Date().toISOString()
        });
        t += svc.duration + 15 + Math.floor(rnd() * 3) * 15;
      }
    }
  }
}
function maintenance(db) {
  const now = Date.now(), today = nowTR().date;
  db.sessions = db.sessions.filter((x) => x.exp > now);
  for (const b of db.businesses) {
    b.waitlist = b.waitlist.filter((w) => w.date >= today);
    b.blocks = b.blocks.filter((k) => k.date >= addDays(today, -1));
    if (b.demo) {
      db.bookings = db.bookings.filter((x) => !(x.businessId === b.id && !x.seed && x.date < today));
      if (b.demoDay !== today) { seedDemoBookings(db, b); b.demoDay = today; }
    }
  }
}
function seedDB() {
  const db = { businesses: [], bookings: [], sessions: [], platformName: 'RandevuPro', schema: SCHEMA };
  db.superHash = hashPassword('super123'); db.superIsDefault = true;
  DEMO_SLUGS.forEach((s) => db.businesses.push(makeDemo(db, s)));
  return db;
}

function normalize(raw) {
  const oldSchema = raw.schema || 0;
  raw.businesses = Array.isArray(raw.businesses) ? raw.businesses : [];
  raw.bookings = Array.isArray(raw.bookings) ? raw.bookings : [];
  raw.sessions = Array.isArray(raw.sessions) ? raw.sessions : [];
  if (!raw.superHash) {
    const pw = raw.superPassword || 'super123';
    raw.superHash = hashPassword(pw); raw.superIsDefault = pw === 'super123';
  }
  delete raw.superPassword;
  raw.platformName = raw.platformName || 'RandevuPro';
  raw.contactWhatsapp = raw.contactWhatsapp || '';
  raw.priceText = raw.priceText || '';
  raw.enforceExpiry = !!raw.enforceExpiry;
  const today = nowTR().date;
  raw.businesses.forEach((b) => {
    if (!b.passHash) { const pw = b.password || 'berber123'; b.passHash = hashPassword(pw); b.passIsDefault = pw === 'berber123'; }
    delete b.password;
    b.type = normalizeType(b.type);
    b.workingHours = b.workingHours || { start: '10:00', end: '19:00' };
    b.slotMinutes = b.slotMinutes || 30;
    b.breakStart = b.breakStart || ''; b.breakEnd = b.breakEnd || '';
    b.closedWeekdays = Array.isArray(b.closedWeekdays) ? b.closedWeekdays : [];
    b.closedDates = Array.isArray(b.closedDates) ? b.closedDates : [];
    b.maxAdvanceDays = b.maxAdvanceDays || 30;
    b.autoApprove = !!b.autoApprove;
    b.services = Array.isArray(b.services) && b.services.length ? b.services.filter((x) => x && x.id && x.name).map((x) => cleanService(x, b.type)) : defaultServices(b.type);
    b.staff = (Array.isArray(b.staff) ? b.staff : []).filter((x) => x && x.id && x.name).map(cleanStaff);
    b.staff.forEach((x) => { x.serviceIds = x.serviceIds.filter((i) => b.services.some((s) => s.id === i)); });
    if (b.noShowLimit === undefined) b.noShowLimit = 2;
    b.leadMinutes = Number.isFinite(b.leadMinutes) ? b.leadMinutes : 15;
    b.cancelHours = Number.isFinite(b.cancelHours) ? b.cancelHours : 2;
    b.maxActivePerPhone = b.maxActivePerPhone >= 1 ? b.maxActivePerPhone : 2;
    b.blocks = Array.isArray(b.blocks) ? b.blocks : [];
    b.waitlist = Array.isArray(b.waitlist) ? b.waitlist : [];
    b.customerNotes = b.customerNotes && typeof b.customerNotes === 'object' ? b.customerNotes : {};
    b.whatsappNumber = b.whatsappNumber || ''; b.address = b.address || '';
    b.welcome = typeof b.welcome === 'string' ? b.welcome.slice(0, 200) : '';
    b.accent = b.accent || defaultAccent(b.type);
    b.plan = b.plan || 'standart';
    b.fee = Number(b.fee) || 0; b.active = b.active !== false;
    b.demo = !!b.demo || (oldSchema < 4 && DEMO_SLUGS.includes(b.slug));
    if (b.paidUntil === undefined) b.paidUntil = addDays(today, 30);
  });
  // Eski sürümden geçişte (yalnızca bir kez) eksik demoları ekle; sonradan silinenler geri gelmez
  if (oldSchema < 4) DEMO_SLUGS.forEach((s) => { if (!raw.businesses.some((b) => b.slug === s)) raw.businesses.push(makeDemo(raw, s)); });
  raw.schema = SCHEMA;
  raw.bookings.forEach((b) => {
    if (!b.code) b.code = genCode(raw, b.businessId);
    const biz = raw.businesses.find((x) => x.id === b.businessId);
    if (!Array.isArray(b.services) || !b.services.length) {
      const s = biz && biz.services.find((x) => x.id === b.serviceId);
      b.services = [{ id: b.serviceId || '', name: b.serviceName || (s && s.name) || 'Hizmet', duration: b.serviceDuration || (s && s.duration) || (biz && biz.slotMinutes) || 30, price: b.servicePrice != null ? b.servicePrice : ((s && s.price) || 0) }];
    }
    b.serviceId = b.services[0].id;
    b.serviceName = b.services.map((x) => x.name).join(' + ');
    b.servicePrice = b.services.reduce((a, x) => a + (x.price || 0), 0);
    b.serviceDuration = b.services.reduce((a, x) => a + (x.duration || 0), 0);
    b.source = b.source || 'web';
    b.staffId = b.staffId || ''; b.staffName = b.staffName || '';
  });
  return raw;
}

let DB = null;
function loadDB() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  let raw = null;
  for (const f of [DB_FILE, DB_FILE + '.backup']) {
    if (!fs.existsSync(f)) continue;
    try {
      raw = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (f !== DB_FILE) console.log('UYARI: db.json bozuktu, yedekten kurtarıldı.');
      break;
    } catch {
      try { fs.copyFileSync(f, f + '.corrupt-' + Date.now()); } catch {}
    }
  }
  DB = normalize(raw || seedDB());
  const envPw = process.env.SUPER_PASSWORD;
  if (envPw && !verifyPassword(envPw, DB.superHash)) { DB.superHash = hashPassword(envPw); DB.superIsDefault = false; }
  maintenance(DB);
  saveDB();
}
function dailySnapshot() {
  try {
    const dir = path.join(DATA_DIR, 'backups'), day = nowTR().date, f = path.join(dir, 'db-' + day + '.json');
    if (fs.existsSync(f)) return;
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(DB_FILE, f);
    const olds = fs.readdirSync(dir).filter((n) => /^db-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
    olds.slice(0, Math.max(0, olds.length - 7)).forEach((n) => { try { fs.unlinkSync(path.join(dir, n)); } catch {} });
  } catch {}
}
function saveDB() {
  try { if (fs.existsSync(DB_FILE)) fs.copyFileSync(DB_FILE, DB_FILE + '.backup'); } catch {}
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(DB, null, 1));
  fs.renameSync(tmp, DB_FILE);
  dailySnapshot();
}

/* ───────── oturum & hız sınırı ───────── */
function createSession(db, role, bizId) {
  const now = Date.now();
  db.sessions = db.sessions.filter((s) => s.exp > now);
  const mine = db.sessions.filter((s) => s.role === role && s.bizId === (bizId || null));
  if (mine.length >= 15) db.sessions = db.sessions.filter((s) => !mine.slice(0, mine.length - 14).includes(s));
  const token = crypto.randomBytes(24).toString('hex');
  db.sessions.push({ h: sha(token), role, bizId: bizId || null, exp: now + SESSION_MS });
  return token;
}
function getSession(db, req) {
  const t = req.headers['x-token'];
  if (!t) return null;
  const h = sha(t), now = Date.now();
  return db.sessions.find((s) => s.h === h && s.exp > now) || null;
}
const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const a = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (a.length >= max) { hits.set(key, a); return true; }
  a.push(now); hits.set(key, a); return false;
}
setInterval(() => { const n = Date.now(); for (const [k, a] of hits) if (!a.length || n - a[a.length - 1] > 36e5) hits.delete(k); }, 6e5).unref();
function clientIp(req) {
  const xf = req.headers['x-forwarded-for'];
  return (xf ? xf.split(',').pop().trim() : req.socket.remoteAddress) || '?';
}

/* ───────── telefon / kod ───────── */
function phoneKey(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('90') && d.length === 12) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  return d;
}
function normalizeWa(n) {
  let d = String(n || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('0')) d = '90' + d.slice(1);
  else if (d.length === 10) d = '90' + d;
  return d.slice(0, 15);
}
const CODE_ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function genCode(db, bizId) {
  for (;;) {
    const r = crypto.randomBytes(6);
    let c = '';
    for (let i = 0; i < 6; i++) c += CODE_ALPHA[r[i] % CODE_ALPHA.length];
    if (!db.bookings.some((b) => b.businessId === bizId && b.code === c)) return c;
  }
}
const waUrl = (num, msg) => 'https://wa.me/' + (normalizeWa(num) || '') + '?text=' + encodeURIComponent(msg);

/* ───────── randevu mantığı ───────── */
const bDur = (b) => b.serviceDuration || 30;
const overlaps = (aS, aD, bS, bD) => aS < bS + bD && bS < aS + aD;
const liveBookings = (db, bizId, date) => db.bookings.filter((b) => b.businessId === bizId && b.date === date && !DEAD.includes(b.status));
const isUpcoming = (b, t) => b.date > t.date || (b.date === t.date && toMin(b.time) + bDur(b) > t.minutes);
const hasStarted = (b, t) => b.date < t.date || (b.date === t.date && toMin(b.time) <= t.minutes);
function bizOpen(db, b) {
  if (!b || !b.active) return false;
  if (db.enforceExpiry && b.paidUntil && daysBetween(nowTR().date, b.paidUntil) < -3) return false;
  return true;
}
function dayState(biz, date) {
  const t = nowTR();
  if (!isDate(date)) return { closed: true, reason: 'Geçersiz tarih' };
  if (date < t.date) return { closed: true, reason: 'Geçmiş tarih' };
  if (date > addDays(t.date, biz.maxAdvanceDays)) return { closed: true, reason: 'Bu tarih için henüz randevu açılmadı' };
  if (biz.closedWeekdays.includes(weekday(date))) return { closed: true, reason: 'Bu gün kapalıyız' };
  if (biz.closedDates.includes(date)) return { closed: true, reason: 'Bu tarihte kapalıyız' };
  return { closed: false };
}

/* ---- hizmet seçimi (birden çok hizmet tek randevuda) ---- */
function pickServices(biz, input) {
  const raw = Array.isArray(input) ? input : String(input == null ? '' : input).split(',');
  const ids = uniq(raw.map((x) => String(x).trim()).filter(Boolean));
  if (!ids.length) return { error: 'Önce hizmet seçin' };
  if (ids.length > 6) return { error: 'En fazla 6 hizmet birlikte seçilebilir' };
  const list = ids.map((i) => biz.services.find((s) => s.id === i));
  if (list.some((x) => !x)) return { error: 'Geçersiz hizmet' };
  const dur = list.reduce((a, s) => a + s.duration, 0), price = list.reduce((a, s) => a + (s.price || 0), 0);
  if (dur > 600) return { error: 'Seçilen hizmetlerin toplam süresi çok uzun' };
  return { ids, list, dur, price };
}
const svcLines = (list) => list.map((s) => ({ id: s.id, name: s.name, duration: s.duration, price: s.price || 0 }));

/* ---- ustalar (kaynaklar): hizmet yetkisi, çalışma saati, izin günü, bloklar ---- */
const staffOf = (biz, id) => biz.staff.find((s) => s.id === id) || null;
const canDo = (st, ids) => !st || !st.serviceIds.length || ids.every((i) => st.serviceIds.includes(i));
const resourceOf = (b, biz) => (!biz.staff.length ? '' : (b.staffId || biz.staff[0].id));
const resBookings = (db, biz, date, res) => liveBookings(db, biz.id, date).filter((b) => resourceOf(b, biz) === res);
const blocksOn = (biz, date, res) => biz.blocks.filter((k) => k.date === date && (!k.staffId || k.staffId === res));
const hoursOf = (biz, st) => [toMin((st && st.start) || biz.workingHours.start), toMin((st && st.end) || biz.workingHours.end)];
function staffNameOf(biz, b) { const s = staffOf(biz, resourceOf(b, biz)); return s ? s.name : (b.staffName || ''); }
function resourcesFor(biz, staffId, ids) {
  if (!biz.staff.length) return [''];
  const ok = biz.staff.filter((s) => canDo(s, ids));
  if (staffId && staffId !== 'any') return ok.some((s) => s.id === staffId) ? [staffId] : [];
  return ok.map((s) => s.id);
}
const minStartFor = (biz, date) => { const t = nowTR(); return date === t.date ? t.minutes + biz.leadMinutes : -1; };
// Boş aralıklar: açılış-kapanış arasından randevular, mola ve bloklar çıkarılır
function freeIntervals(biz, date, res, bks) {
  const [open, close] = hoursOf(biz, staffOf(biz, res));
  const busy = bks.map((b) => [toMin(b.time), toMin(b.time) + bDur(b)]);
  if (biz.breakStart && biz.breakEnd) busy.push([toMin(biz.breakStart), toMin(biz.breakEnd)]);
  blocksOn(biz, date, res).forEach((k) => busy.push([toMin(k.start), toMin(k.end)]));
  busy.sort((x, y) => x[0] - y[0]);
  const out = [];
  let cur = open;
  for (const [s, e] of busy) {
    if (e <= cur) continue;
    if (s > cur) out.push([cur, Math.min(s, close)]);
    cur = Math.max(cur, e);
    if (cur >= close) break;
  }
  if (cur < close) out.push([cur, close]);
  return out.filter(([a, b]) => b > a);
}
// Her boş aralığın BAŞINDAN itibaren saatler üretilir: randevu biter bitmez sıradaki saat orada başlar
// (örn. 10:00'daki 45 dk'lık randevudan sonra 10:45, 11:15, 11:45...)
function startsFor(db, biz, date, dur, res, minStart) {
  const st = staffOf(biz, res);
  if (st && st.offWeekdays.includes(weekday(date))) return [];
  const out = [];
  for (const [a, b] of freeIntervals(biz, date, res, resBookings(db, biz, date, res))) {
    for (let t = a; t + dur <= b; t += biz.slotMinutes) if (t >= minStart) out.push(t);
  }
  return out;
}
function computeSlots(db, biz, date, svcs, staffId) {
  const st = dayState(biz, date);
  if (st.closed) return { closed: true, reason: st.reason, slots: [] };
  const resList = resourcesFor(biz, staffId, svcs.ids);
  if (!resList.length) return { closed: false, slots: [], reason: 'Seçtiğiniz hizmetleri bu usta yapmıyor. Başka usta ya da hizmet seçin.' };
  const minStart = minStartFor(biz, date);
  const map = new Map();
  resList.forEach((r) => startsFor(db, biz, date, svcs.dur, r, minStart).forEach((m) => map.set(m, true)));
  if (resList.length === 1) { // tek kişi: dolu randevu başlangıçlarını "Dolu" olarak göster
    resBookings(db, biz, date, resList[0]).forEach((b) => { const m = toMin(b.time); if (m >= minStart && !map.has(m)) map.set(m, false); });
  }
  const slots = [...map.entries()].sort((a, b) => a[0] - b[0]).map(([m, av]) => ({ time: fmtMin(m), available: av }));
  return { closed: false, slots };
}
// Seçilen saate hangi usta atanacak (en az yüklü olan); uygun değilse null
function assignRes(db, biz, date, time, svcs, staffId) {
  const t = toMin(time), ms = minStartFor(biz, date);
  const cands = resourcesFor(biz, staffId, svcs.ids).filter((r) => startsFor(db, biz, date, svcs.dur, r, ms).includes(t));
  if (!cands.length) return null;
  cands.sort((a, b) => resBookings(db, biz, date, a).length - resBookings(db, biz, date, b).length);
  return { res: cands[0] };
}
// Panelden elle randevu / taşıma kontrolü. Dönüş: null (uygun) ya da [durum, mesaj]
function placeError(db, biz, date, time, dur, res, exclude) {
  const nt = nowTR(), start = toMin(time);
  const past = date < nt.date || (date === nt.date && start <= nt.minutes);
  if (!past) { // gelecek randevularda çalışma saatleri, mola ve bloklar zorunlu; geçmiş kayıtlar (gelmedi vb.) esnek
    const [open, close] = hoursOf(biz, staffOf(biz, res));
    if (start < open || start + dur > close) return [400, 'Randevu çalışma saatleri dışında olamaz'];
    if (biz.breakStart && biz.breakEnd && overlaps(start, dur, toMin(biz.breakStart), toMin(biz.breakEnd) - toMin(biz.breakStart))) return [409, 'Mola saatlerinde randevu verilemez'];
    if (blocksOn(biz, date, res).some((k) => overlaps(start, dur, toMin(k.start), toMin(k.end) - toMin(k.start)))) return [409, 'Bu saat bloklanmış (izin / kapalı)'];
  }
  if (resBookings(db, biz, date, res).some((b) => b !== exclude && overlaps(start, dur, toMin(b.time), bDur(b)))) return [409, 'Bu saatte başka bir randevu var'];
  return null;
}

const TYPE_LABEL = { berber: 'Erkek Berberi', kuafor: 'Kadın Kuaförü', unisex: 'Kadın & Erkek Kuaförü' };
function bizPublic(b) {
  const t = nowTR().date;
  const days = [];
  for (let i = 0; i <= b.maxAdvanceDays; i++) {
    const d = addDays(t, i), s = dayState(b, d);
    days.push({ date: d, closed: s.closed, reason: s.reason || '' });
  }
  return {
    slug: b.slug, name: b.name, address: b.address, whatsappNumber: b.whatsappNumber, accent: b.accent, type: b.type, typeLabel: TYPE_LABEL[b.type],
    welcome: b.welcome || '', workingHours: b.workingHours, breakStart: b.breakStart, breakEnd: b.breakEnd, slotMinutes: b.slotMinutes,
    autoApprove: b.autoApprove, cancelHours: b.cancelHours,
    categories: CAT_ORDER.filter((c) => b.services.some((s) => s.category === c)).map((c) => ({ id: c, label: CATS[c] })),
    services: b.services,
    staff: b.staff.map((x) => ({ id: x.id, name: x.name, title: x.title, serviceIds: x.serviceIds })),
    today: t, days
  };
}
const pubBooking = (b) => ({ code: b.code, services: b.services, serviceName: b.serviceName, servicePrice: b.servicePrice, serviceDuration: b.serviceDuration, date: b.date, time: b.time, name: b.name, status: b.status, staffName: b.staffName || '' });

/* ───────── raporlar ve müşteri kartları ───────── */
function buildReport(db, biz, days) {
  const t = nowTR(), from = addDays(t.date, -(days - 1));
  const mine = db.bookings.filter((b) => b.businessId === biz.id && b.date >= from && b.date <= t.date);
  const valid = mine.filter((b) => !DEAD.includes(b.status));
  const done = mine.filter((b) => b.status === 'tamamlandi');
  const dailyMap = {};
  for (let i = 0; i < days; i++) dailyMap[addDays(from, i)] = { date: addDays(from, i), count: 0, revenue: 0 };
  valid.forEach((b) => { dailyMap[b.date].count++; });
  done.forEach((b) => { dailyMap[b.date].revenue += b.servicePrice || 0; });
  const noShow = mine.filter((b) => b.status === 'gelmedi').length, cancelled = mine.filter((b) => b.status === 'iptal' || b.status === 'reddedildi').length;
  const revenue = done.reduce((a, b) => a + (b.servicePrice || 0), 0);
  const svcMap = {}, catMap = {}, staffMap = {};
  const counted = mine.filter((b) => b.status === 'tamamlandi' || b.status === 'onaylandi');
  counted.forEach((b) => {
    b.services.forEach((l) => {
      const k = l.name; svcMap[k] = svcMap[k] || { name: k, count: 0, revenue: 0 }; svcMap[k].count++; svcMap[k].revenue += l.price || 0;
      const sv = biz.services.find((x) => x.id === l.id), c = sv ? sv.category : 'genel';
      catMap[c] = catMap[c] || { id: c, label: CATS[c], count: 0, revenue: 0 }; catMap[c].count++; catMap[c].revenue += l.price || 0;
    });
    if (biz.staff.length) {
      const n = staffNameOf(biz, b) || 'Atanmamış';
      staffMap[n] = staffMap[n] || { name: n, count: 0, revenue: 0 }; staffMap[n].count++; staffMap[n].revenue += b.servicePrice || 0;
    }
  });
  const weekdays = [0, 0, 0, 0, 0, 0, 0], hours = {};
  valid.forEach((b) => { weekdays[weekday(b.date)]++; const h = Math.floor(toMin(b.time) / 60); hours[h] = (hours[h] || 0) + 1; });
  const sortBy = (o) => Object.values(o).sort((a, b) => b.count - a.count || b.revenue - a.revenue);
  return {
    days, from, to: t.date,
    kpi: {
      bookings: valid.length, completed: done.length, cancelled, noShow, revenue,
      avgTicket: done.length ? Math.round(revenue / done.length) : 0,
      noShowRate: done.length + noShow ? Math.round((noShow / (done.length + noShow)) * 100) : 0,
      customers: uniq(valid.map((b) => phoneKey(b.phone) || normName(b.name))).length
    },
    daily: Object.values(dailyMap), topServices: sortBy(svcMap).slice(0, 8), categories: sortBy(catMap), staff: sortBy(staffMap), weekdays,
    hours: Object.keys(hours).map(Number).sort((a, b) => a - b).map((h) => ({ hour: h, count: hours[h] }))
  };
}
function customerList(db, biz, q) {
  const t = nowTR(), map = new Map(), s = normName(q);
  for (const b of db.bookings) {
    if (b.businessId !== biz.id) continue;
    const pk = phoneKey(b.phone), key = pk || 'n:' + normName(b.name);
    let c = map.get(key);
    if (!c) { c = { key, name: b.name, phone: b.phone || '', visits: 0, upcoming: 0, noShows: 0, cancels: 0, spent: 0, lastVisit: '', lastAny: '', note: pk ? ((biz.customerNotes[pk] || {}).note || '') : '', canNote: !!pk }; map.set(key, c); }
    if (b.date + b.time >= c.lastAny) { c.lastAny = b.date + b.time; c.name = b.name; c.phone = b.phone || c.phone; }
    if (b.status === 'tamamlandi') { c.visits++; c.spent += b.servicePrice || 0; if (b.date > c.lastVisit) c.lastVisit = b.date; }
    else if (b.status === 'gelmedi') c.noShows++;
    else if (b.status === 'iptal' || b.status === 'reddedildi') c.cancels++;
    else if (ACTIVE.includes(b.status) && isUpcoming(b, t)) c.upcoming++;
  }
  let list = [...map.values()];
  if (s) list = list.filter((c) => normName(c.name).includes(s) || (/^[\d\s+()-]+$/.test(s) && phoneKey(c.phone).includes(phoneKey(s))) || normName(c.note).includes(s));
  list.sort((a, b) => b.lastAny.localeCompare(a.lastAny));
  return list.slice(0, 300).map((c) => { delete c.lastAny; return c; });
}

/* ───────── HTTP yardımcıları ───────── */
function send(res, status, obj, extra) {
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, SEC, extra || {}));
  res.end(JSON.stringify(obj));
}
function parseBody(req, limit) {
  return new Promise((resolve, reject) => {
    let data = '', size = 0;
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('big')); req.destroy(); } else data += c; });
    req.on('end', () => { if (!data) return resolve({}); try { const o = JSON.parse(data); resolve(o && typeof o === 'object' ? o : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };
function sendFile(res, file, status) {
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, Object.assign({ 'Content-Type': 'text/plain; charset=utf-8' }, SEC)); return res.end('Bulunamadı'); }
    res.writeHead(status || 200, Object.assign({ 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }, SEC));
    res.end(buf);
  });
}
const nowIso = () => new Date().toISOString();

/* ───────── API ───────── */
async function api(req, res, u, p, m) {
  if (m === 'OPTIONS') { res.writeHead(204); return res.end(); }
  let body = {};
  if (m !== 'GET' && m !== 'HEAD') {
    try { body = await parseBody(req, p === '/api/super/restore' ? 8e6 : 2e5); }
    catch { return send(res, 400, { error: 'Geçersiz istek' }); }
  }
  // Bu noktadan sonra await yok: okuma→yazma arası kesintisiz (yarış durumu yok)
  const ctx = { req, res, db: DB, body, q: u.searchParams, ip: clientIp(req), m };
  if (p === '/api/health') return send(res, 200, { ok: true, version: VERSION });
  if (p === '/api/platform' && m === 'GET') {
    const demos = DEMO_SLUGS.map((s) => DB.businesses.find((b) => b.slug === s && bizOpen(DB, b))).filter(Boolean)
      .map((b) => ({ slug: b.slug, name: b.name, type: b.type, label: ({ berber: 'Erkek berber demosu', kuafor: 'Kadın kuaför demosu', unisex: 'Karma salon demosu' })[b.type] }));
    return send(res, 200, {
      name: DB.platformName, contactWhatsapp: DB.contactWhatsapp, priceText: DB.priceText, version: VERSION,
      hasDemo: demos.some((d) => d.type === 'berber'), hasDemoKuafor: demos.some((d) => d.type === 'kuafor'), demos
    });
  }
  if (p.startsWith('/api/super/')) return superApi(ctx, p.slice(11));
  const mm = p.match(/^\/api\/b\/([a-z0-9-]+)(?:\/(.*))?$/);
  if (mm) return bizApi(ctx, mm[1], mm[2] || '');
  send(res, 404, { error: 'Bulunamadı' });
}

function bizApi(ctx, slug, rest) {
  const { res, db, body, q, ip, m, req } = ctx;
  const biz = db.businesses.find((b) => b.slug === slug);
  if (!biz || !bizOpen(db, biz)) return send(res, 404, { error: 'İşletme bulunamadı veya şu an randevu almıyor' });

  /* ---- müşteri (herkese açık) ---- */
  if (rest === '' && m === 'GET') return send(res, 200, bizPublic(biz));

  if (rest === 'slots' && m === 'GET') {
    const sv = pickServices(biz, q.get('serviceIds') || q.get('serviceId'));
    if (sv.error) return send(res, 400, { error: sv.error });
    return send(res, 200, computeSlots(db, biz, q.get('date'), sv, q.get('staffId')));
  }

  if (rest === 'bookings' && m === 'POST') {
    if (limited('book:' + ip, Number(process.env.RATE_LIMIT_BOOK) || 40, 36e5)) return send(res, 429, { error: 'Çok fazla deneme yaptınız. Biraz sonra tekrar deneyin.' });
    const { date, time } = body;
    const name = str(body.name, 60), note = str(body.note, 200), phone = str(body.phone, 25);
    if (!isDate(date) || !isTime(time) || (body.serviceIds === undefined && !body.serviceId)) return send(res, 400, { error: 'Hizmet, tarih ve saat seçin' });
    if (name.length < 2) return send(res, 400, { error: 'Adınızı yazın' });
    const pk = phoneKey(phone);
    if (!/^5\d{9}$/.test(pk)) return send(res, 400, { error: 'Geçerli bir cep telefonu yazın (05xx xxx xx xx)' });
    if (body.consent !== true) return send(res, 400, { error: 'Devam etmek için kişisel veri onayını işaretleyin' });
    const sv = pickServices(biz, body.serviceIds !== undefined ? body.serviceIds : body.serviceId);
    if (sv.error) return send(res, 400, { error: sv.error });
    if (biz.noShowLimit > 0 && db.bookings.filter((b) => b.businessId === biz.id && b.status === 'gelmedi' && phoneKey(b.phone) === pk).length >= biz.noShowLimit) {
      return send(res, 403, { code: 'BLOCKED', contact: biz.whatsappNumber, error: 'Bu numara için online randevu alınamıyor. Lütfen işletmeyle iletişime geçin.' });
    }
    const t = nowTR();
    const active = db.bookings.filter((b) => b.businessId === biz.id && phoneKey(b.phone) === pk && ACTIVE.includes(b.status) && isUpcoming(b, t));
    if (active.length >= biz.maxActivePerPhone) {
      const a = active[0];
      return send(res, 409, { code: 'HAS_ACTIVE', error: biz.maxActivePerPhone === 1
        ? 'Bu numarayla zaten aktif bir randevunuz var (' + trDate(a.date) + ' ' + a.time + '). Yeni randevu için önce onu iptal edin.'
        : 'Bu numarayla en fazla ' + biz.maxActivePerPhone + ' aktif randevu alınabilir (zaten aktif randevularınız var). Yeni randevu için birini iptal edin.' });
    }
    // Aynı kişi (aynı ad) aynı güne ikinci randevu alamaz; aile bireyleri (farklı ad) alabilir
    const sameDay = db.bookings.find((b) => b.businessId === biz.id && phoneKey(b.phone) === pk && b.date === date && !DEAD.includes(b.status) && normName(b.name) === normName(name));
    if (sameDay) return send(res, 409, { code: 'SAME_DAY', error: 'Bu ad ve numarayla aynı güne zaten bir randevunuz var. Birden fazla hizmeti tek randevuda seçebilirsiniz.' });
    const dst = dayState(biz, date);
    if (dst.closed) return send(res, 409, { code: 'SLOT_TAKEN', error: dst.reason });
    const asg = assignRes(db, biz, date, time, sv, body.staffId);
    if (!asg) return send(res, 409, { code: 'SLOT_TAKEN', error: 'Bu saat artık müsait değil. Lütfen başka bir saat seçin.' });
    const staffObj = staffOf(biz, asg.res);
    const booking = {
      id: uid(), code: genCode(db, biz.id), businessId: biz.id, businessSlug: biz.slug,
      services: svcLines(sv.list), serviceId: sv.ids[0], serviceName: sv.list.map((s) => s.name).join(' + '), servicePrice: sv.price, serviceDuration: sv.dur,
      date, time, name, phone, note, source: 'web', staffId: asg.res, staffName: staffObj ? staffObj.name : '',
      status: biz.autoApprove ? 'onaylandi' : 'beklemede', consentAt: nowIso(), createdAt: nowIso()
    };
    db.bookings.push(booking);
    saveDB();
    const msg = 'Merhaba, ' + biz.name + ' için randevu aldım.\n\n✂️ ' + booking.serviceName + '\n📅 ' + trDate(date) + '  🕐 ' + time + (booking.staffName ? '\n💈 ' + booking.staffName : '') + '\n👤 ' + name + '\n🔑 Randevu kodum: ' + booking.code;
    return send(res, 201, { booking: pubBooking(booking), autoApproved: biz.autoApprove, address: biz.address, whatsappUrl: waUrl(biz.whatsappNumber, msg) });
  }

  if ((rest === 'my-booking' || rest === 'cancel') && m === 'POST') {
    if (limited('look:' + ip, 25, 36e5)) return send(res, 429, { error: 'Çok fazla deneme. Biraz sonra tekrar deneyin.' });
    const pk = phoneKey(body.phone), code = String(body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const b = db.bookings.find((x) => x.businessId === biz.id && x.code === code && pk && phoneKey(x.phone) === pk && ACTIVE.includes(x.status));
    if (!b) return send(res, 404, { error: 'Randevu bulunamadı. Telefon numarasını ve kodu kontrol edin.' });
    if (rest === 'my-booking') return send(res, 200, { booking: pubBooking(b), cancelHours: biz.cancelHours, contact: biz.whatsappNumber });
    const nt = nowTR();
    if (!isUpcoming(b, nt)) return send(res, 400, { error: 'Geçmiş randevu iptal edilemez' });
    if (biz.cancelHours > 0 && minutesUntil(b.date, b.time, nt) < biz.cancelHours * 60) {
      return send(res, 400, { code: 'TOO_LATE', contact: biz.whatsappNumber, error: 'Randevuya ' + biz.cancelHours + ' saatten az kaldığı için online iptal edilemiyor. Lütfen işletmeyi arayın.' });
    }
    b.status = 'iptal'; b.updatedAt = nowIso();
    saveDB();
    return send(res, 200, { ok: true });
  }

  // Bekleme listesi: gün dolunca müşteri yazılır, yer açılınca işletme WhatsApp'tan haber verir
  if (rest === 'waitlist' && m === 'POST') {
    if (limited('wait:' + ip, 10, 36e5)) return send(res, 429, { error: 'Çok fazla deneme. Biraz sonra tekrar deneyin.' });
    const name = str(body.name, 60), pk = phoneKey(body.phone);
    if (!isDate(body.date) || dayState(biz, body.date).closed) return send(res, 400, { error: 'Geçerli bir gün seçin' });
    if (name.length < 2) return send(res, 400, { error: 'Adınızı yazın' });
    if (!/^5\d{9}$/.test(pk)) return send(res, 400, { error: 'Geçerli bir cep telefonu yazın (05xx xxx xx xx)' });
    if (body.consent !== true) return send(res, 400, { error: 'Devam etmek için kişisel veri onayını işaretleyin' });
    const sv = pickServices(biz, body.serviceIds !== undefined ? body.serviceIds : body.serviceId);
    if (sv.error) return send(res, 400, { error: sv.error });
    if (biz.waitlist.length >= 200) return send(res, 409, { error: 'Bekleme listesi şu an dolu. Lütfen işletmeyi arayın.' });
    if (biz.waitlist.some((w) => w.date === body.date && phoneKey(w.phone) === pk)) return send(res, 409, { error: 'Bu gün için zaten bekleme listesindesiniz.' });
    biz.waitlist.push({ id: uid(), date: body.date, serviceIds: sv.ids, serviceName: sv.list.map((s) => s.name).join(' + '), staffId: body.staffId && staffOf(biz, body.staffId) ? body.staffId : '', name, phone: str(body.phone, 25), createdAt: nowIso() });
    saveDB();
    return send(res, 201, { ok: true });
  }

  /* ---- işletme paneli ---- */
  if (rest === 'admin/login' && m === 'POST') {
    if (limited('login:' + ip, 8, 6e5)) return send(res, 429, { error: 'Çok fazla deneme. 10 dakika sonra tekrar deneyin.' });
    if (!verifyPassword(body.password, biz.passHash)) return send(res, 401, { error: 'Hatalı şifre' });
    const token = createSession(db, 'admin', biz.id);
    saveDB();
    return send(res, 200, { token });
  }
  if (!rest.startsWith('admin/')) return send(res, 404, { error: 'Bulunamadı' });
  const sess = getSession(db, req);
  if (!sess || sess.role !== 'admin' || sess.bizId !== biz.id) return send(res, 401, { error: 'Yetkisiz' });
  const sub = rest.slice(6);

  if (sub === 'logout' && m === 'POST') { db.sessions = db.sessions.filter((s) => s !== sess); saveDB(); return send(res, 200, { ok: true }); }

  if (sub === 'me' && m === 'GET') {
    const t = nowTR();
    return send(res, 200, {
      name: biz.name, slug: biz.slug, type: biz.type, typeLabel: TYPE_LABEL[biz.type], demo: !!biz.demo, plan: biz.plan, paidUntil: biz.paidUntil, today: t.date,
      daysLeft: biz.paidUntil ? daysBetween(t.date, biz.paidUntil) : null,
      passIsDefault: !!biz.passIsDefault, contact: db.contactWhatsapp, platformName: db.platformName
    });
  }

  if (sub === 'stats' && m === 'GET') {
    const t = nowTR(), mine = db.bookings.filter((b) => b.businessId === biz.id);
    const paid = (b) => ['onaylandi', 'tamamlandi'].includes(b.status);
    const sum = (arr) => arr.reduce((a, b) => a + (b.servicePrice || 0), 0);
    return send(res, 200, {
      today: mine.filter((b) => b.date === t.date && !DEAD.includes(b.status)).length,
      pending: mine.filter((b) => b.status === 'beklemede' && b.date >= t.date).length,
      approved: mine.filter((b) => b.status === 'onaylandi' && b.date >= t.date).length,
      completed: mine.filter((b) => b.status === 'tamamlandi').length,
      waitlist: biz.waitlist.filter((w) => w.date >= t.date).length,
      revenueToday: sum(mine.filter((b) => paid(b) && b.date === t.date)),
      revenueMonth: sum(mine.filter((b) => paid(b) && b.date.slice(0, 7) === t.date.slice(0, 7)))
    });
  }

  if (sub === 'bookings' && m === 'GET') {
    const date = q.get('date'), status = q.get('status'), s = (q.get('q') || '').toLowerCase().trim();
    let list = db.bookings.filter((b) => b.businessId === biz.id);
    if (s) {
      const digits = phoneKey(s);
      list = list.filter((b) => (b.name + ' ' + b.phone + ' ' + b.code).toLowerCase().includes(s) || (digits.length >= 4 && phoneKey(b.phone).includes(digits)));
    } else if (date) list = list.filter((b) => b.date === date);
    if (status) list = list.filter((b) => b.status === status);
    if (q.get('staff')) list = list.filter((b) => resourceOf(b, biz) === q.get('staff'));
    list.sort((a, b) => (s ? (b.date + b.time).localeCompare(a.date + a.time) : (a.date + a.time).localeCompare(b.date + b.time)));
    const nt = nowTR();
    return send(res, 200, list.slice(0, 300).map((b) => Object.assign({}, b, {
      staffId: resourceOf(b, biz), staffName: staffNameOf(biz, b), started: hasStarted(b, nt),
      noShows: phoneKey(b.phone) ? db.bookings.filter((x) => x.businessId === biz.id && x.status === 'gelmedi' && phoneKey(x.phone) === phoneKey(b.phone)).length : 0
    })));
  }

  if (sub === 'bookings' && m === 'POST') {
    const sv = pickServices(biz, body.serviceIds !== undefined ? body.serviceIds : body.serviceId);
    if (sv.error) return send(res, 400, { error: sv.error });
    if (!isDate(body.date) || !isTime(body.time)) return send(res, 400, { error: 'Tarih ve saat geçersiz' });
    const mres = biz.staff.length ? (staffOf(biz, body.staffId) ? body.staffId : biz.staff[0].id) : '';
    const pe = placeError(db, biz, body.date, body.time, sv.dur, mres, null);
    if (pe) return send(res, pe[0], { error: pe[1] });
    const booking = {
      id: uid(), code: genCode(db, biz.id), businessId: biz.id, businessSlug: biz.slug,
      services: svcLines(sv.list), serviceId: sv.ids[0], serviceName: sv.list.map((s) => s.name).join(' + '), servicePrice: sv.price, serviceDuration: sv.dur,
      staffId: mres, staffName: (staffOf(biz, mres) || {}).name || '',
      date: body.date, time: body.time, name: str(body.name, 60) || 'Müşteri', phone: str(body.phone, 25), note: str(body.note, 200),
      source: 'admin', status: 'onaylandi', createdAt: nowIso()
    };
    db.bookings.push(booking);
    saveDB();
    return send(res, 201, booking);
  }

  const bm = sub.match(/^bookings\/([a-f0-9]{16})$/);
  if (bm) {
    const b = db.bookings.find((x) => x.id === bm[1] && x.businessId === biz.id);
    if (!b) return send(res, 404, { error: 'Randevu bulunamadı' });
    if (m === 'DELETE') { db.bookings = db.bookings.filter((x) => x !== b); saveDB(); return send(res, 200, { ok: true }); }
    if (m === 'PATCH') {
      const moving = body.date !== undefined || body.time !== undefined || body.staffId !== undefined;
      if (body.status !== undefined && !STATUSES.includes(body.status)) return send(res, 400, { error: 'Geçersiz durum' });
      if (body.status === undefined && !moving) return send(res, 400, { error: 'Geçersiz durum' });
      const nt = nowTR();
      if (body.status === 'gelmedi' && !hasStarted(b, nt)) return send(res, 400, { error: 'Randevu saati henüz gelmedi' });
      const newStatus = body.status !== undefined ? body.status : b.status;
      let nd = b.date, ntm = b.time, nres = resourceOf(b, biz);
      if (moving) {
        if (DEAD.includes(newStatus)) return send(res, 400, { error: 'İptal / reddedilen randevu taşınamaz. Önce beklemeye alın.' });
        nd = body.date !== undefined ? body.date : b.date; ntm = body.time !== undefined ? body.time : b.time;
        if (!isDate(nd) || !isTime(ntm)) return send(res, 400, { error: 'Tarih ve saat geçersiz' });
        if (body.staffId !== undefined && biz.staff.length) { if (!staffOf(biz, body.staffId)) return send(res, 400, { error: 'Usta bulunamadı' }); nres = body.staffId; }
      }
      // iptal → yeniden aç ya da taşıma: çakışma/mola/blok kontrolü
      if (moving || (DEAD.includes(b.status) && !DEAD.includes(newStatus))) {
        const pe = moving ? placeError(db, biz, nd, ntm, bDur(b), nres, b)
          : (resBookings(db, biz, nd, nres).some((x) => x !== b && overlaps(toMin(ntm), bDur(b), toMin(x.time), bDur(x))) ? [409, 'Bu saat başka bir randevuyla çakışıyor, geri alınamaz'] : null);
        if (pe) return send(res, pe[0], { error: pe[1] });
      }
      b.date = nd; b.time = ntm;
      if (biz.staff.length) { b.staffId = nres; b.staffName = (staffOf(biz, nres) || {}).name || b.staffName; }
      b.status = newStatus; b.updatedAt = nowIso();
      saveDB();
      return send(res, 200, Object.assign({}, b, { staffName: staffNameOf(biz, b) }));
    }
  }

  /* ---- bloklar (izin, özel kapalı saat), bekleme listesi ---- */
  if (sub === 'blocks' && m === 'GET') {
    const today = nowTR().date;
    return send(res, 200, biz.blocks.filter((k) => k.date >= today).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
      .map((k) => Object.assign({}, k, { staffName: (staffOf(biz, k.staffId) || {}).name || '' })));
  }
  if (sub === 'blocks' && m === 'POST') {
    const today = nowTR().date;
    if (!isDate(body.date) || body.date < today) return send(res, 400, { error: 'Geçerli bir tarih seçin' });
    let start = body.start, end = body.end;
    if (body.allDay) { start = '00:00'; end = '23:59'; }
    if (!isTime(start) || !isTime(end) || toMin(start) >= toMin(end)) return send(res, 400, { error: 'Başlangıç saati bitişten önce olmalı' });
    const staffId = body.staffId && staffOf(biz, body.staffId) ? body.staffId : '';
    if (body.staffId && !staffId) return send(res, 400, { error: 'Usta bulunamadı' });
    if (biz.blocks.length >= 300) return send(res, 400, { error: 'Çok fazla blok var. Eskileri silin.' });
    const hit = liveBookings(db, biz.id, body.date).find((b) => (!staffId || resourceOf(b, biz) === staffId) && overlaps(toMin(start), toMin(end) - toMin(start), toMin(b.time), bDur(b)));
    if (hit) return send(res, 409, { error: 'Bu saatte randevu var (' + hit.time + ' ' + hit.name + '). Önce iptal edin veya taşıyın.' });
    const k = { id: uid(), date: body.date, start, end, staffId, reason: str(body.reason, 60) };
    biz.blocks.push(k); saveDB();
    return send(res, 201, k);
  }
  const km = sub.match(/^blocks\/([a-f0-9]{16})$/);
  if (km && m === 'DELETE') {
    if (!biz.blocks.some((k) => k.id === km[1])) return send(res, 404, { error: 'Blok bulunamadı' });
    biz.blocks = biz.blocks.filter((k) => k.id !== km[1]); saveDB();
    return send(res, 200, { ok: true });
  }
  if (sub === 'waitlist' && m === 'GET') {
    const today = nowTR().date, d = q.get('date');
    return send(res, 200, biz.waitlist.filter((w) => w.date >= today && (!d || w.date === d)).sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt))
      .map((w) => Object.assign({}, w, { staffName: (staffOf(biz, w.staffId) || {}).name || '' })));
  }
  const wm = sub.match(/^waitlist\/([a-f0-9]{16})$/);
  if (wm && m === 'DELETE') {
    if (!biz.waitlist.some((w) => w.id === wm[1])) return send(res, 404, { error: 'Kayıt bulunamadı' });
    biz.waitlist = biz.waitlist.filter((w) => w.id !== wm[1]); saveDB();
    return send(res, 200, { ok: true });
  }

  /* ---- rapor + müşteri kartları ---- */
  if (sub === 'report' && m === 'GET') {
    const d = Number(q.get('days'));
    return send(res, 200, buildReport(db, biz, [7, 14, 30, 90].includes(d) ? d : 14));
  }
  if (sub === 'customers' && m === 'GET') return send(res, 200, customerList(db, biz, q.get('q') || ''));
  const cm = sub.match(/^customers\/(\d{7,15})$/);
  if (cm && m === 'PATCH') {
    const note = str(body.note, 300);
    if (note) {
      if (Object.keys(biz.customerNotes).length >= 3000 && !biz.customerNotes[cm[1]]) return send(res, 400, { error: 'Not sınırına ulaşıldı' });
      biz.customerNotes[cm[1]] = { note, updatedAt: nowIso() };
    } else delete biz.customerNotes[cm[1]];
    saveDB();
    return send(res, 200, { ok: true });
  }

  /* ---- ayarlar ---- */
  if (sub === 'settings' && m === 'GET') {
    return send(res, 200, {
      slug: biz.slug, name: biz.name, type: biz.type, address: biz.address, whatsappNumber: biz.whatsappNumber, accent: biz.accent, welcome: biz.welcome || '',
      workingHours: biz.workingHours, slotMinutes: biz.slotMinutes, breakStart: biz.breakStart, breakEnd: biz.breakEnd,
      closedWeekdays: biz.closedWeekdays, closedDates: biz.closedDates, maxAdvanceDays: biz.maxAdvanceDays,
      autoApprove: biz.autoApprove, services: biz.services, staff: biz.staff, noShowLimit: biz.noShowLimit,
      leadMinutes: biz.leadMinutes, cancelHours: biz.cancelHours, maxActivePerPhone: biz.maxActivePerPhone, categories: CATS
    });
  }

  if (sub === 'settings' && m === 'PATCH') {
    const n = {};
    if (body.name !== undefined) { n.name = str(body.name, 60); if (!n.name) return send(res, 400, { error: 'İşletme adı boş olamaz' }); }
    if (body.address !== undefined) n.address = str(body.address, 140);
    if (body.welcome !== undefined) n.welcome = str(body.welcome, 200);
    if (body.whatsappNumber !== undefined) n.whatsappNumber = normalizeWa(body.whatsappNumber);
    if (body.accent !== undefined) { if (!/^#[0-9a-fA-F]{6}$/.test(body.accent)) return send(res, 400, { error: 'Renk geçersiz' }); n.accent = body.accent; }
    if (body.workingHours !== undefined) {
      const w = body.workingHours || {};
      if (!isTime(w.start) || !isTime(w.end) || toMin(w.start) >= toMin(w.end)) return send(res, 400, { error: 'Açılış saati kapanıştan önce olmalı' });
      n.workingHours = { start: w.start, end: w.end };
    }
    if (body.slotMinutes !== undefined) {
      const s = Number(body.slotMinutes);
      if (![10, 15, 20, 30, 45, 60].includes(s)) return send(res, 400, { error: 'Randevu aralığı geçersiz' });
      n.slotMinutes = s;
    }
    if (body.breakStart !== undefined || body.breakEnd !== undefined) {
      const bs = body.breakStart || '', be = body.breakEnd || '';
      if (bs || be) {
        if (!isTime(bs) || !isTime(be) || toMin(bs) >= toMin(be)) return send(res, 400, { error: 'Mola başlangıcı bitişten önce olmalı' });
      }
      n.breakStart = bs; n.breakEnd = be;
    }
    if (body.closedWeekdays !== undefined) {
      const w = [...new Set((Array.isArray(body.closedWeekdays) ? body.closedWeekdays : []).map(Number).filter((x) => x >= 0 && x <= 6))];
      if (w.length >= 7) return send(res, 400, { error: 'En az bir gün açık olmalı' });
      n.closedWeekdays = w;
    }
    if (body.closedDates !== undefined) {
      const today = nowTR().date;
      n.closedDates = [...new Set((Array.isArray(body.closedDates) ? body.closedDates : []).filter((d) => isDate(d) && d >= today))].sort().slice(0, 100);
    }
    if (body.maxAdvanceDays !== undefined) {
      const d = Math.round(Number(body.maxAdvanceDays));
      if (!(d >= 1 && d <= 90)) return send(res, 400, { error: 'Kaç gün önceden randevu: 1-90 arası olmalı' });
      n.maxAdvanceDays = d;
    }
    if (body.autoApprove !== undefined) n.autoApprove = !!body.autoApprove;
    if (body.leadMinutes !== undefined) {
      const l = Math.round(Number(body.leadMinutes));
      if (!(l >= 0 && l <= 240)) return send(res, 400, { error: 'En erken randevu süresi 0-240 dk arası olmalı' });
      n.leadMinutes = l;
    }
    if (body.cancelHours !== undefined) {
      const l = Math.round(Number(body.cancelHours));
      if (!(l >= 0 && l <= 72)) return send(res, 400, { error: 'İptal süresi 0-72 saat arası olmalı' });
      n.cancelHours = l;
    }
    if (body.maxActivePerPhone !== undefined) {
      const l = Math.round(Number(body.maxActivePerPhone));
      if (!(l >= 1 && l <= 5)) return send(res, 400, { error: 'Aynı telefondan aktif randevu sayısı 1-5 arası olmalı' });
      n.maxActivePerPhone = l;
    }
    if (body.services !== undefined) {
      if (!Array.isArray(body.services) || !body.services.length) return send(res, 400, { error: 'En az bir hizmet olmalı' });
      const seen = new Set(), out = [];
      for (const s of body.services.slice(0, 60)) {
        const name = str(s.name, 40), dur = Math.round(Number(s.duration)), price = Math.round(Number(s.price) || 0);
        if (!name) return send(res, 400, { error: 'Hizmet adı boş olamaz' });
        if (!(dur >= 5 && dur <= 480)) return send(res, 400, { error: '"' + name + '" için süre 5-480 dk arası olmalı' });
        if (!(price >= 0 && price <= 100000)) return send(res, 400, { error: '"' + name + '" için fiyat geçersiz' });
        let id = /^[a-z0-9-]{1,30}$/.test(String(s.id || '')) ? s.id : 's' + uid().slice(0, 8);
        while (seen.has(id)) id = 's' + uid().slice(0, 8);
        seen.add(id);
        out.push(cleanService({ id, name, duration: dur, price, category: s.category, priceFrom: s.priceFrom, desc: s.desc }, biz.type));
      }
      n.services = out;
    }
    if (body.noShowLimit !== undefined) {
      const l = Math.round(Number(body.noShowLimit));
      if (!(l >= 0 && l <= 10)) return send(res, 400, { error: 'Engel sayısı 0-10 arası olmalı' });
      n.noShowLimit = l;
    }
    const finalServices = n.services || biz.services;
    if (body.staff !== undefined) {
      if (!Array.isArray(body.staff) || body.staff.length > 12) return send(res, 400, { error: 'En fazla 12 usta eklenebilir' });
      const seen = new Set(), out = [];
      for (const x of body.staff) {
        const name = str(x.name, 30);
        if (!name) continue;
        const hs = x.start || '', he = x.end || '';
        if ((hs || he) && (!isTime(hs) || !isTime(he) || toMin(hs) >= toMin(he))) return send(res, 400, { error: '"' + name + '" için çalışma saati geçersiz' });
        let id = /^[a-z0-9-]{1,30}$/.test(String(x.id || '')) ? x.id : 'u' + uid().slice(0, 6);
        while (seen.has(id)) id = 'u' + uid().slice(0, 6);
        seen.add(id);
        const cs = cleanStaff(Object.assign({}, x, { id, name }));
        cs.serviceIds = cs.serviceIds.filter((i) => finalServices.some((s) => s.id === i));
        out.push(cs);
      }
      const today = nowTR().date;
      for (const r of biz.staff.filter((x) => !seen.has(x.id))) {
        if (db.bookings.some((b) => b.businessId === biz.id && !DEAD.includes(b.status) && b.date >= today && resourceOf(b, biz) === r.id)) {
          return send(res, 400, { error: '"' + r.name + '" için yaklaşan randevu var. Önce onları iptal edin veya tamamlayın.' });
        }
      }
      n.staff = out;
    } else if (n.services) {
      biz.staff.forEach((x) => { x.serviceIds = x.serviceIds.filter((i) => n.services.some((s) => s.id === i)); });
    }
    Object.assign(biz, n);
    if (n.staff) biz.blocks = biz.blocks.filter((k) => !k.staffId || n.staff.some((x) => x.id === k.staffId));
    saveDB();
    return send(res, 200, { ok: true });
  }

  if (sub === 'password' && m === 'POST') {
    if (biz.demo) return send(res, 403, { error: 'Demo işletmenin şifresi değiştirilemez' });
    if (!verifyPassword(body.currentPassword, biz.passHash)) return send(res, 400, { error: 'Mevcut şifre yanlış' });
    const np = String(body.newPassword || '');
    if (np.length < 6) return send(res, 400, { error: 'Yeni şifre en az 6 karakter olmalı' });
    biz.passHash = hashPassword(np); biz.passIsDefault = false;
    db.sessions = db.sessions.filter((s) => s === sess || s.bizId !== biz.id);
    saveDB();
    return send(res, 200, { ok: true });
  }
  send(res, 404, { error: 'Bulunamadı' });
}

function superApi(ctx, rest) {
  const { res, db, body, ip, m, req } = ctx;
  if (rest === 'login' && m === 'POST') {
    if (limited('slogin:' + ip, 8, 6e5)) return send(res, 429, { error: 'Çok fazla deneme. 10 dakika sonra tekrar deneyin.' });
    if (!verifyPassword(body.password, db.superHash)) return send(res, 401, { error: 'Hatalı şifre' });
    const token = createSession(db, 'super', null);
    saveDB();
    return send(res, 200, { token });
  }
  const sess = getSession(db, req);
  if (!sess || sess.role !== 'super') return send(res, 401, { error: 'Yetkisiz' });
  const today = nowTR().date;

  if (rest === 'logout' && m === 'POST') { db.sessions = db.sessions.filter((s) => s !== sess); saveDB(); return send(res, 200, { ok: true }); }

  if (rest === 'stats' && m === 'GET') {
    const real = db.businesses.filter((b) => !b.demo), act = real.filter((b) => b.active);
    return send(res, 200, {
      businesses: real.length, active: act.length, bookings: db.bookings.filter((b) => !b.seed && !db.businesses.some((x) => x.id === b.businessId && x.demo)).length,
      pending: db.bookings.filter((b) => b.status === 'beklemede' && b.date >= today).length,
      mrr: act.reduce((a, b) => a + (b.fee || 0), 0),
      expiring: act.filter((b) => b.paidUntil && daysBetween(today, b.paidUntil) <= 5).length,
      superIsDefault: !!db.superIsDefault, envPassword: !!process.env.SUPER_PASSWORD, version: VERSION
    });
  }

  if (rest === 'businesses' && m === 'GET') {
    return send(res, 200, db.businesses.map((b) => {
      const mine = db.bookings.filter((x) => x.businessId === b.id && !x.seed);
      return {
        id: b.id, slug: b.slug, name: b.name, active: b.active, plan: b.plan, fee: b.fee, paidUntil: b.paidUntil, type: b.type, demo: !!b.demo,
        daysLeft: b.paidUntil ? daysBetween(today, b.paidUntil) : null, whatsappNumber: b.whatsappNumber, staffCount: b.staff.length,
        bookingCount: mine.length, upcomingCount: mine.filter((x) => x.date >= today && !DEAD.includes(x.status)).length,
        passIsDefault: !!b.passIsDefault, createdAt: b.createdAt
      };
    }));
  }

  if (rest === 'businesses' && m === 'POST') {
    const name = str(body.name, 60);
    if (!name) return send(res, 400, { error: 'İşletme adı gerekli' });
    const password = str(body.password, 60) || randomPassword();
    if (password.length < 6) return send(res, 400, { error: 'Şifre en az 6 karakter olmalı' });
    const biz = newBiz(db, { name, slug: body.slug, password, plan: ['standart', 'pro', 'deneme'].includes(body.plan) ? body.plan : 'standart', fee: body.fee, whatsappNumber: body.whatsappNumber, type: body.type });
    db.businesses.push(biz);
    saveDB();
    return send(res, 201, { id: biz.id, slug: biz.slug, name: biz.name, type: biz.type, password, customerUrl: '/' + biz.slug, adminUrl: '/' + biz.slug + '/admin', paidUntil: biz.paidUntil });
  }

  const bm = rest.match(/^businesses\/([a-f0-9]{16})$/);
  if (bm) {
    const biz = db.businesses.find((b) => b.id === bm[1]);
    if (!biz) return send(res, 404, { error: 'İşletme bulunamadı' });
    if (m === 'DELETE') {
      db.businesses = db.businesses.filter((b) => b !== biz);
      db.bookings = db.bookings.filter((b) => b.businessId !== biz.id);
      db.sessions = db.sessions.filter((s) => s.bizId !== biz.id);
      saveDB();
      return send(res, 200, { ok: true });
    }
    if (m === 'PATCH') {
      if (body.active !== undefined) biz.active = !!body.active;
      if (body.plan && ['standart', 'pro', 'deneme'].includes(body.plan)) biz.plan = body.plan;
      if (body.name) biz.name = str(body.name, 60) || biz.name;
      if (body.type !== undefined) biz.type = normalizeType(body.type); // hizmet listesine dokunmaz
      if (body.fee !== undefined) biz.fee = Math.max(0, Number(body.fee) || 0);
      if (body.slug !== undefined && String(body.slug).trim()) {
        biz.slug = uniqueSlug(db, body.slug, biz.id);
        db.bookings.forEach((b) => { if (b.businessId === biz.id) b.businessSlug = biz.slug; });
      }
      if (body.password) {
        const pw = String(body.password);
        if (pw.length < 6) return send(res, 400, { error: 'Şifre en az 6 karakter olmalı' });
        biz.passHash = hashPassword(pw); biz.passIsDefault = pw === 'berber123';
        db.sessions = db.sessions.filter((s) => s.bizId !== biz.id);
      }
      if (body.addDays) {
        const base = biz.paidUntil && biz.paidUntil > today ? biz.paidUntil : today;
        biz.paidUntil = addDays(base, Math.round(Number(body.addDays)) || 30);
      }
      if (body.paidUntil !== undefined && isDate(body.paidUntil)) biz.paidUntil = body.paidUntil;
      saveDB();
      return send(res, 200, { id: biz.id, slug: biz.slug, name: biz.name, type: biz.type, active: biz.active, paidUntil: biz.paidUntil });
    }
  }

  if (rest === 'demo-reset' && m === 'POST') { // demo işletmeleri ilk haline getir (ayarlar + örnek veri)
    DEMO_SLUGS.forEach((s) => {
      const old = db.businesses.find((b) => b.slug === s);
      if (old) { db.bookings = db.bookings.filter((b) => b.businessId !== old.id); db.businesses = db.businesses.filter((b) => b !== old); }
      const nb = makeDemo(db, s); db.businesses.push(nb); seedDemoBookings(db, nb); nb.demoDay = today;
    });
    db.sessions = db.sessions.filter((x) => x.role === 'super');
    saveDB();
    return send(res, 200, { ok: true });
  }

  if (rest === 'platform' && m === 'GET') return send(res, 200, { platformName: db.platformName, contactWhatsapp: db.contactWhatsapp, priceText: db.priceText, enforceExpiry: db.enforceExpiry });
  if (rest === 'platform' && m === 'PATCH') {
    if (body.platformName !== undefined) db.platformName = str(body.platformName, 40) || 'RandevuPro';
    if (body.contactWhatsapp !== undefined) db.contactWhatsapp = normalizeWa(body.contactWhatsapp);
    if (body.priceText !== undefined) db.priceText = str(body.priceText, 40);
    if (body.enforceExpiry !== undefined) db.enforceExpiry = !!body.enforceExpiry;
    saveDB();
    return send(res, 200, { ok: true });
  }

  if (rest === 'password' && m === 'POST') {
    if (!verifyPassword(body.currentPassword, db.superHash)) return send(res, 400, { error: 'Mevcut şifre yanlış' });
    const np = String(body.newPassword || '');
    if (np.length < 8) return send(res, 400, { error: 'Yeni şifre en az 8 karakter olmalı' });
    db.superHash = hashPassword(np); db.superIsDefault = false;
    db.sessions = db.sessions.filter((s) => s === sess || s.role !== 'super');
    saveDB();
    return send(res, 200, { ok: true, note: process.env.SUPER_PASSWORD ? 'Not: sunucuda SUPER_PASSWORD ayarlı, yeniden başlatmada o şifre geçerli olur.' : '' });
  }

  if (rest === 'backup' && m === 'GET') {
    const copy = Object.assign({}, db, { sessions: [] });
    return send(res, 200, copy, { 'Content-Disposition': 'attachment; filename="randevupro-yedek-' + today + '.json"' });
  }
  if (rest === 'restore' && m === 'POST') {
    const d = body.data;
    if (!d || !Array.isArray(d.businesses) || !Array.isArray(d.bookings)) return send(res, 400, { error: 'Geçersiz yedek dosyası' });
    const keep = db.sessions;
    DB = normalize(d);
    DB.sessions = keep;
    maintenance(DB);
    saveDB();
    return send(res, 200, { ok: true, businesses: DB.businesses.length, bookings: DB.bookings.length });
  }
  send(res, 404, { error: 'Bulunamadı' });
}

/* ───────── sayfalar ───────── */
function bookPage(res, slug) {
  fs.readFile(path.join(PUBLIC_DIR, 'book.html'), 'utf8', (err, html) => {
    if (err) { res.writeHead(404, Object.assign({ 'Content-Type': 'text/plain; charset=utf-8' }, SEC)); return res.end('Bulunamadı'); }
    const b = DB.businesses.find((x) => x.slug === slug && bizOpen(DB, x));
    const title = b ? b.name + ' — Online Randevu' : 'Randevu Al';
    const desc = b ? (b.welcome || b.name + ' (' + TYPE_LABEL[b.type] + ') için online randevu alın. Hizmet, usta ve saat seçin; dakikalar içinde randevunuz hazır.') : 'Online randevu';
    html = html.replace(/\{\{TITLE\}\}/g, escHtml(title)).replace(/\{\{DESC\}\}/g, escHtml(desc)).replace(/\{\{ACCENT\}\}/g, b ? b.accent : '#16a34a')
      .replace('{{ROBOTS}}', b ? '' : '<meta name="robots" content="noindex">');
    res.writeHead(200, Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }, SEC));
    res.end(html);
  });
}
function pages(req, res, p) {
  const file = (n, st) => sendFile(res, path.join(PUBLIC_DIR, n), st);
  if (p === '/') return file('index.html');
  if (p === '/super') return file('super.html');
  if (p === '/robots.txt') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('User-agent: *\nDisallow: /super\nDisallow: /*/admin\n'); }
  const legacy = p.match(/^\/r\/([a-z0-9-]+)(\/admin)?$/);
  if (legacy) { res.writeHead(301, { Location: '/' + legacy[1] + (legacy[2] || '') }); return res.end(); }
  const st = p.match(/^\/([A-Za-z0-9._-]+\.(?:js|css|png|svg|ico|json|webmanifest|txt))$/);
  if (st) return file(st[1]);
  const mf = p.match(/^\/([a-z0-9-]+)\/manifest\.webmanifest$/);
  if (mf) {
    const b = DB.businesses.find((x) => x.slug === mf[1]);
    if (!b) return file('404.html', 404);
    res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache' });
    return res.end(JSON.stringify({
      name: b.name + ' Panel', short_name: b.name.slice(0, 12), start_url: '/' + b.slug + '/admin', scope: '/' + b.slug + '/',
      display: 'standalone', background_color: '#0f172a', theme_color: '#0f172a',
      icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }]
    }));
  }
  const s = p.match(/^\/([a-z0-9-]+)(\/admin)?$/);
  if (s && !RESERVED.has(s[1])) return s[2] ? file('admin.html') : bookPage(res, s[1]);
  file('404.html', 404);
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    const p = u.pathname.replace(/\/+$/, '') || '/';
    if (p.startsWith('/api/')) await api(req, res, u, p, req.method);
    else pages(req, res, p);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'Sunucu hatası' }); else res.end();
  }
});
process.on('uncaughtException', (e) => console.error('uncaught', e));
function shutdown() { try { saveDB(); } catch {} process.exit(0); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

loadDB();
setInterval(() => { try { maintenance(DB); saveDB(); } catch (e) { console.error('bakım hatası', e); } }, 30 * 60 * 1000).unref();
server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  ==========================================');
  console.log('   RANDEVUPRO v' + VERSION + ' çalışıyor → http://localhost:' + PORT);
  console.log('   Süper panel : /super');
  console.log('   Demolar     : /demo (berber)  /demo-kuafor (kuaför)  /demo-karma (kadın+erkek)');
  console.log('   Bu pencereyi KAPATMAYIN.');
  console.log('  ==========================================\n');
});
