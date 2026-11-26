fetch('/api/platform').then(function (r) { return r.json(); }).then(function (d) {
  if (d.name) document.getElementById('brand').textContent = d.name;
  if (d.priceText) document.getElementById('price').textContent = d.priceText;
  var h = '';
  (d.demos || []).forEach(function (x, i) { h += '<a class="btn ' + (i === 0 ? 'btn-primary' : 'btn-outline') + '" href="/' + x.slug + '"' + (i ? ' style="background:#fff;color:#0f172a"' : '') + '>' + x.label.replace(' demosu', '') + '</a>'; });
  if (d.contactWhatsapp) h += '<a class="btn btn-wa" target="_blank" rel="noopener" href="https://wa.me/' + d.contactWhatsapp + '?text=' + encodeURIComponent('Merhaba, RandevuPro hakkında bilgi almak istiyorum.') + '">WhatsApp’tan yazın</a>';
  document.getElementById('cta').innerHTML = h; document.getElementById('cta2').innerHTML = h;
}).catch(function () {});
