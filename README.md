# RandevuPro v4 — Berber + Kuaför (Kadın & Erkek), Tek Çatı

Çoklu işletme online randevu sistemi. **Erkek berberi, kadın kuaförü ve karma salonlar** aynı altyapıda çalışır.
Bağımlılık yok (yalnızca Node.js 18+), veriler tek JSON dosyasında.

## Başlat
```
node server.js        # Windows: BASLAT.bat   Mac/Linux: ./baslat.sh
```
| Adres | Ne |
|---|---|
| `/` | Tanıtım sayfası |
| `/demo` · `/demo-kuafor` · `/demo-karma` | Erkek berber · Kadın kuaför · Karma salon demoları (panel şifresi `berber123`) |
| `/<slug>` , `/<slug>/admin` | Müşteri randevu sayfası, işletme paneli |
| `/super` | Süper panel (varsayılan şifre `super123` — ilk iş değiştirin) |

## v4'te yeni olanlar
**Tek çatı (kadın + erkek)**
- İşletme türü: *Erkek berber / Kadın kuaför / Karma salon*; her tür için hazır hizmet şablonu.
- Hizmetlere **kategori** (Erkek / Kadın / Çocuk): karma salonda müşteri sayfasında sekme olur.
- **Çoklu hizmet tek randevuda** (kesim + boya + fön): süre ve fiyat otomatik toplanır; "’den başlayan" fiyat ve kısa açıklama.
- **Uzman profili**: unvan, yapabildiği hizmetler, özel çalışma saati, haftalık izin günü. Müşteri yalnızca seçtiği hizmeti yapan uzmanları görür.
- Aile dostu kurallar: aynı telefonla (farklı ad) birden fazla randevu; limit ayarlanabilir.

**Salon yönetimi (Booksy / Fresha tarzı)**
- Usta sütunlu **gün takvimi**; boşluğa dokunup randevu ekleme; saat/gün **bloklama** (izin, öğle arası).
- Randevu **taşıma**, çakışma/mola/blok kontrolü.
- **Müşteri kartları**: ziyaret, harcama, gelmedi sayısı, özel not (örn. "1 numara yan, boya 7.1").
- **Bekleme listesi**: gün dolunca müşteri listeye yazılır, yer açılınca WhatsApp'tan haber verilir.
- **Raporlar** (SVG grafik): günlük randevu/ciro, popüler hizmetler, erkek/kadın dağılımı, uzman performansı, yoğun gün/saat.
- İptal politikası (kaç saat öncesine kadar online iptal), en erken randevu süresi, KVKK onay kutusu.
- WhatsApp'ta işletme adıyla **link önizlemesi**, yarınki randevulara toplu hatırlatma.

**Düzeltilen hatalar (v3 → v4)**
- `.gitignore` yoktu (müşteri verisi/şifre hash'i GitHub'a gidebilirdi) → eklendi.
- Silinen demo işletme her yeniden başlatmada geri geliyordu → yalnızca bir kez eklenir.
- Demo işletmelerin şifresi herkese açıktı ve veriler kirleniyordu → demo şifresi değiştirilemez, veriler her gün yenilenir.
- Aynı telefonla tek randevu + aynı gün kısıtı, aile bireylerini engelliyordu → ayarlanabilir limit.
- Usta silinince geçmiş randevular ilk ustaya yazılıyordu → usta adı korunur.
- Telefona göre müşteri araması biçimlendirilmiş numaralarda sonuç vermiyordu → düzeltildi.
- Takvim dosyasında (.ics) özel karakterler kaçışsızdı → düzeltildi.
- Tüm uygulama kapanırken (SIGTERM) veri yazılmıyordu → kapanışta kaydedilir; günlük otomatik yedek (son 7 gün, `data/backups`).
- Güvenlik başlıkları (CSP vb.) eklendi.

## Sınırlar (bilerek eklenmedi)
JSON dosya veritabanı (yüksek hacimde PostgreSQL önerilir), otomatik SMS/WhatsApp gönderimi, online ödeme/kapora ve müşteri tarafı randevu erteleme yok (iptal + yeniden randevu).

## Testler
```
npm install                                  # yalnızca arayüz testi için jsdom
RATE_LIMIT_BOOK=1000 DATA_DIR=/tmp/td PORT=3051 node server.js &
BASE=http://localhost:3051 node tests/api.test.js
BASE=http://localhost:3051 node tests/ui.test.js
```
Ortam değişkenleri: `PORT`, `DATA_DIR`, `SUPER_PASSWORD`, `RATE_LIMIT_BOOK`, `TZ_NAME` (bkz. `.env.example`).
