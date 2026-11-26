# Canlıya alma ve satış rehberi

## Güncelleme (GitHub + Render)
1. Zip'i bilgisayarda **çıkar** (extract). Zip'in kendisini yükleme.
2. GitHub repo → *Add file → Upload files* → klasörün **içindekilerin hepsini** (server.js, package.json, `public` klasörü…) sürükle-bırak → *Commit changes*.
3. Render otomatik yeniden yayınlar (2-3 dk). Eski `data/db.json` (v3) ilk açılışta otomatik v4 formatına çevrilir.
4. **Güncellemeden önce** `/super` → Yedek → "Yedeği indir" (ücretsiz pakette veri sıfırlanabilir).

## Güvenlik — ilk iş
- `/super` → "Süper şifre değiştir" (varsayılan super123).
- İstersen Render → Environment'a `SUPER_PASSWORD` ekle; süper şifre her açılışta o olur.

## Uyumayı engelleme (ücretsiz pakette)
Render ücretsiz paketi 15 dk işlemsiz kalınca uyur (ilk açılış 30-60 sn). UptimeRobot (ücretsiz) ile
`https://SITEN.onrender.com/api/health` adresini 5 dakikada bir ping'lettir.
Gerçek müşteriye geçince Starter ($7/ay) + Persistent Disk önerilir:
Disk Mount Path `/var/data`, Environment `DATA_DIR=/var/data`.

## Satış akışı
1. Berbere / kuaföre WhatsApp'tan tanıtım sayfanı gönder (`/`); türüne göre `/demo`, `/demo-kuafor` ya da `/demo-karma` demosunu denesin.
2. Yanındayken demoda randevu al, panelde onayla; **Takvim** ve **Rapor** sekmelerini göster (demolar örnek geçmiş veriyle dolu gelir ve her gün yenilenir).
3. "Evet" derse `/super`'den işletmesini aç, mesajı kopyalayıp gönder. 7 gün deneme otomatik başlar.
4. Ödeme gelince "+30 gün" butonu. Süresi bitenler süper panelde sarı/kırmızı görünür.
5. Platform ayarlarından iletişim WhatsApp numaranı ve fiyat yazını gir; tanıtım sayfasındaki butonlar çalışsın.

## Önemli ek güvenlik / işletim notları
- GitHub'a yalnızca kaynak kodu gönderin; `data/db.json`, `.env`, yedek JSON dosyaları ve gerçek müşteri verilerini göndermeyin. Bunlar `.gitignore` kapsamındadır (v4 paketinde dosya mevcuttur).
- Render'da `SUPER_PASSWORD` değerini güçlü, benzersiz bir şifreyle tanımlayın. Süper paneldeki şifreyi de değiştirin; ortam değişkeni tanımlıysa yeniden başlatmada ortam değişkenindeki şifre esas alınır.
- Uygulama şu an JSON dosya veritabanı kullanır; SQL/PostgreSQL entegrasyonu bu sürümde yoktur. Birden fazla sunucu örneğine veya yüksek hacme geçmeden önce PostgreSQL'e taşıma ve veri migrasyonu yapılmalıdır.
- WhatsApp tarafında şu an `wa.me` bağlantıları açılır; otomatik mesaj gönderimi yapan WhatsApp Business Cloud API entegrasyonu bu pakette yoktur.
- Gerçek ödeme tahsilatı, SMS/e-posta servisleri ve otomatik abonelik yenileme de bu pakette entegre değildir. Süper paneldeki ödeme takibi manuel yönetim içindir.
