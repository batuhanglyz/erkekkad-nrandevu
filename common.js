/* RandevuPro ortak yardımcılar (müşteri sayfası, panel, süper panel) */
window.RP = (function () {
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var DN = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  var DNL = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  var MN = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  var MNL = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  var CAT = { erkek: 'Erkek', kadin: 'Kadın', cocuk: 'Çocuk', genel: 'Diğer' };
  function toMin(t) { var p = String(t).split(':').map(Number); return p[0] * 60 + p[1]; }
  function fmt(x) { return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); }
  function parse(d) { var p = d.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function iso(x) { return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }
  function shift(d, n) { var x = parse(d); x.setDate(x.getDate() + n); return iso(x); }
  function trDate(d) { return d.split('-').reverse().join('.'); }
  function waNum(n) { var d = String(n || '').replace(/\D/g, ''); if (!d) return ''; if (d.indexOf('0') === 0) return '90' + d.slice(1); if (d.length === 10) return '90' + d; return d; }
  function money(n) { return String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' ₺'; }
  function initials(n) { var p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toLocaleUpperCase('tr'); }
  // hizmet adı + kategoriye göre simge
  function icon(s) {
    var n = String(s.name || '').toLocaleLowerCase('tr');
    if (/sakal/.test(n)) return '🧔';
    if (/damat/.test(n)) return '🤵';
    if (/gelin/.test(n)) return '👰';
    if (/boya|renk/.test(n)) return '🎨';
    if (/röfle|rofle|balyaj|ombre|ombré/.test(n)) return '✨';
    if (/fön|fon\b|yıkama/.test(n)) return '💨';
    if (/keratin|bakım|bakim|maske|cilt/.test(n)) return '🧴';
    if (/makyaj/.test(n)) return '💄';
    if (/manik|pedik|tırnak|tirnak/.test(n)) return '💅';
    if (/kaş|kas |kirpik|ağda|agda/.test(n)) return '🪞';
    if (/topuz|şekil|sekil|saç toplama/.test(n)) return '👩‍🦰';
    if (/çocuk|cocuk/.test(n) || s.category === 'cocuk') return '🧒';
    return s.category === 'kadin' ? '💇‍♀️' : '✂️';
  }
  function toast(msg, ms) {
    var el = document.getElementById('toast'); if (!el) return;
    el.textContent = msg; el.classList.add('show'); clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('show'); }, ms || 2400);
  }
  function icsEsc(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  function download(name, blob) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
  return { esc: esc, DN: DN, DNL: DNL, MN: MN, MNL: MNL, CAT: CAT, toMin: toMin, fmt: fmt, parse: parse, iso: iso, shift: shift, trDate: trDate, waNum: waNum, money: money, initials: initials, icon: icon, toast: toast, icsEsc: icsEsc, download: download };
})();
