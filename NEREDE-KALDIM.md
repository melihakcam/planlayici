# Planlayıcı: Nerede kaldım

Son güncelleme: 5 Aralık 2026 akşamı

## Kısaca
Kodun büyük kısmı ve görsel yenileme bitti. Canlıya henüz çıkılmadı; canlı sitede hâlâ eski sürüm var.

## Nerede ne var
| Ne | Nerede |
|---|---|
| Kod (GitHub) | github.com/melihakcam/planlayici |
| Ana geliştirme dalı | `asistan-v2` (077cd95): Faz 0–7 bitti, kontrol edildi |
| Görsel yenileme dalı | `faz8` : Faz 8 ve 8b bitti |
| `main` dalı | Eski sürüm (1541731). Canlıya çıkarken güncellenecek |
| Bilgisayardaki ana klasör | `D:\programmer\planlayici` (`asistan-v2`) |
| Görsel yenileme klasörü | `D:\programmer\planlayici-faz8` (`faz8`) |
| Yol haritası | `PLAN.md` (biten maddeler işaretli) |
| Görev talimatları | Bu klasörde: `faz8b.md`, `faz8-rareui.md`, `ortak5.md` |
| Görünüm sayfalarının dosyaları | `D:\0projefikri\kisisel\planlayici-gorunum`, `planlayici-tur`, `planlayici-rakipler` |

## Biten aşamalar
- **Faz 0–4:** İki kullanıcı (Melih + Esma) ve ortak alan, gelen kutusu, Güne başla, kapasite uyarısı, yeniden plan önerisi, gün sonu, analiz ve haftalık özet.
- **Faz 5:** Otomatik plan. İki mod var: otomatik kur + 24 saat içinde geri al, ya da öner ve onayla. Akşam yarının planı kuruluyor, sabah uyanma saatine göre kaydırılıyor. Sabah, gün içi ve akşam özetleri var; sessiz saatler ayarlanabiliyor.
- **Faz 6:** Her yerden yakalama. Linkten tarih ve son gün okunuyor. Telefonda Paylaş menüsü (WhatsApp dahil), Chrome eklentisi (`extension/` klasörü) ve yer imi düğmesi var.
- **Faz 7:** Bağlantılar. Gmail (yıldızlı ya da "Planlayıcı" etiketli), Drive, Notion, ClickUp, Slack. Anahtarlar şifreli saklanıyor.
- **Faz 8, ilk tur:** 4 tema (Mor, Okyanus, Gün batımı, Orman) ve her birinin koyu hâli. Animasyonlar, iş bitince konfeti, seri rozetleri, tutarlılık haritası, Rare UI animasyonlu sayaç.
- **Testler:** 164 test geçiyor, derleme temiz.

## Faz 8b (bitti)
Rare UI bileşenlerinin tamamı bağlandı (`src/components/rare/`), ek paket kurulmadı. Telefondaki üç sorun (liste taşması, + düğmesi, enerji haritası) ve koyu modda Bugün sayfasının açık temaya düşmesi giderildi.

**Rare UI lisansı:** Ücretsiz. Görünür atıf şart; Ayarlar > Hakkında ve README'de var. Bileşenler ayrıca satılamaz ya da dağıtılamaz.

## Sıradaki adımlar
1. ~~Faz 8b'yi bitir.~~ Bitti.
2. Uygulama ikonu ve boş ekran resimlerini ChatGPT'de (Chrome) çizdir, en iyilerini seç. İndirince içlerindeki "yapay zekâ ile üretildi" bilgisini (metadata) sil, sonra uygulamaya ekle.
3. Görsel yenilemeyi kontrol ettir.
4. `faz8` dalını `asistan-v2` ile birleştir.
5. Yeni görünümü telefonda ve bilgisayarda son bir kez kontrol et.
6. **Canlıya çıkış:**
   - Vercel'e `SESSION_SECRET`, `SETUP_TOKEN` ve `CONNECTOR_KEY` ekle.
   - `main` dalını güncelle ve yayınla.
   - `/api/health` adresini kontrol et.
   - İlk hesabı kurulum anahtarıyla Melih açsın, sonra Esma'nın hesabı açılsın.
   - Bildirimler için dış zamanlayıcının (cron-job.org, 5 dakikada bir `/api/tick`) çalıştığını kontrol et.
   - Canlı veritabanı yeni yapıya (şema 17) geçecek. Daha önceki prova sorunsuzdu (8 → 13).
7. Google Console'da Gmail API ve Drive API'yi aç, kapsamları ekle.
8. Bağlantılar sayfasından Notion, ClickUp ve Slack anahtarlarını gir.
9. Bir hafta gerçek kullanım, çıkan sorunları düzelt.

## Demo (bilgisayarda deneme)
- **Eski görünüm:** `D:\programmer\planlayici` klasöründe `sh data/demo-start.sh` çalıştır, `http://127.0.0.1:3200` adresini aç. Giriş bilgisi `data/demo-giris.txt` dosyasında.
- **Yeni görünüm:** `D:\programmer\planlayici-faz8` klasöründe `DATABASE_URL=` boş bırakılıp `npx next dev -H 127.0.0.1 -p 3300` ile başlatılır. Bu klasörün giriş bilgisi de kendi `data/demo-giris.txt` dosyasında.
- Demo verileri örnektir. Gerçek veritabanına bağlanmaz.

## Bekleyen soru
Google'da ana takvim ve Family takvimi de eşitlensin mi? Şu an sadece "Proje ve hatırlatıcı" takvimi seçili.
