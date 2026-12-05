# Planlayıcı → Kişisel Asistan: Yol Haritası

Kural: Bu dosyada olmayan özellik eklenmez. Her faz kendi başına kullanılabilir bir sürüm çıkarır.
Bir faz bitmeden sonrakine geçilmez. Fikir gelirse aşağıdaki "Fikir kutusu"na yazılır.

## İlkeler
1. **Sıfır sürtünme:** Bir şeyi yazmak 3 saniyeden kısa sürmeli. Süre/öncelik girilmezse makul varsayılan.
2. **Habersiz değişiklik yok:** Varsayılan: uygulama önerir, kullanıcı onaylar. Otomatik modda plan kendiliğinden kurulur ama her değişiklik bildirilir ve tek dokunuşla geri alınır.
3. **Kendini kalibre eden plan:** Tahmin ile gerçek süre karşılaştırılır, kişisel düzeltme çarpanı öğrenilir.
4. **Ücretsiz:** LLM / ücretli API yok. Akıllı kısım kural ve istatistik tabanlı.
5. **Suçluluk üretme:** Devreden işler birikmez; "bırak / küçült / yeniden planla" seçenekleri sunulur.

---

## Faz 0: Ayağa kaldır (stabil)
- [ ] Vercel girişi, yayının neden 404 verdiğini bul, yeniden yayınla
- [ ] `APP_URL`, `SESSION_SECRET` ve Google anahtarlarını Vercel ortamında kontrol et
- [ ] Google OAuth uygulamasını "In production" moduna al (7 günde bir kopmayı bitirir; README kontrol listesinde)
- [x] Bağlantı koptuğunda uygulama içinde net uyarı ve tek tıkla yeniden bağlanma
- [x] `/api/health`: veritabanı, Google ve cron durumunu tek sayfada göster

## Faz 1: İki kullanıcı + ortak alan
- [x] `users` tablosu; tüm tablolara `user_id`; mevcut veriler ilk kullanıcıya aktarılır
- [x] Kişi başı giriş (şifre ya da Google ile giriş), oturum çerezi
- [x] Herkesin kendi Google takvimi, kendi ayarları, kendi analizi (gizli)
- [x] **Ortak alan:** ortak liste/projeler, işi kişiye atama ("Esma", "ben", "ikimiz")
- [x] Ortak işlerde iki kişinin boş saatlerini birlikte gösterme

## Faz 2: Anında yakalama
- [x] Gelen kutusu (Inbox): yazılan her şey önce buraya düşer, sonra işlenir
- [x] Her ekranda sabit hızlı ekleme ve PWA kısayolu ("Not ekle" ana ekran kısayolu)
- [x] PWA paylaşım hedefi: telefonda Paylaş → Planlayıcı
- [x] Türkçe ayrıştırıcıyı güçlendir: "yarın akşam", "cumaya kadar", "2 saat", "esma ile"
- [x] Cihazlar arası anlık senkron (Supabase Realtime) ve çevrimdışı kuyruk

## Faz 3: Gerçekçi planlama motoru
- [x] **Güne başla** düğmesi: düzensiz uyku için gün, sabit mesai yerine uyanınca başlar
- [x] Sabit iskelet: ders programı + iş/mesai + uyku, otomatik dolu sayılır
- [x] Blok bitince tek dokunuşlu bildirim: **Bitti / Yarım kaldı / Yapmadım**
- [x] Gerçek süre kaydı (blok + odak sayacı) → kategori başına tahmin çarpanı
- [x] Enerji profili: hangi saatlerde iş bitiyor, verimin yüksek → zor işi oraya koy
- [x] Görevlerde zorluk etiketi: derin iş / hafif iş; kapasite saatle değil enerjiyle
- [x] Kapasite uyarısı: "Bugün en fazla ~4 sa derin iş sığar, 6 sa planladın"
- [x] Gün kayınca kalan işler için yeniden plan **önerisi** (onaylanınca uygulanır)
- [x] 2 dakikalık sabah planı: dünden kalanlar → öneriler → onayla

## Faz 4: Gün ve hafta analizi
- [x] Gün sonu kapanışı (2 dk): biten / devreden / bırakılan, tek satır not
- [x] Planlanan / gerçekleşen grafiği; tahmin sapması
- [x] Enerji-odak ısı haritası (saat × gün)
- [x] Kural tabanlı koç cümleleri ("X'i 3 kez erteledin, küçültmek ister misin?")
- [x] Haftalık özet: proje başına saat, hedefin gerisinde kalanlar, sürekli kayan işler

## Faz 5: Otomatik plan, özetler, bildirim
- [x] Planlama modu (Ayarlar): **Otomatik kur + geri al** ya da **Öner, ben onaylayayım**
- [x] **Akşam: yarının planı (zorunlu adım)**: akşam bildirimi gelir, yarının planı kurulur; Güne başla deyince uyanma saatine göre kaydırılır
- [x] Sabah özeti: ders/iş saatleri, boş süre, en önemli 3 iş, en verimli saat, dikkat edilecekler (kural tabanlı cümleler)
- [x] Gün içi kısa durum (öğlen + ikindi): biten işler, plan ne kadar geride, ne kaydırıldı
- [x] Akşam özeti: biten / devreden, haftalık gidişat, yarın için öneri
- [x] Otomatik modda iş kayınca plan kendiliğinden yeniden kurulur, bildirim: "planın güncellendi, geri al"
- [x] Tüm bildirimler 5 dk'lık dış zamanlayıcı (tick) üzerinden; sessiz saatler, bildirim türlerini açma/kapama

## Faz 6: Her yerden yakalama
- [x] Akıllı link işleme: paylaşılan linkin başlığını oku; içinde tarih / son gün varsa (anket, form, etkinlik) görevi ya da takvim etkinliğini hazır doldur, tek dokunuşla onayla
- [x] Telefonda Paylaş menüsü (WhatsApp dahil: mesaja uzun bas, Paylaş, Planlayıcı)
- [x] Chrome eklentisi: sayfayı ya da seçili yazıyı gelen kutusuna / takvime gönder (WhatsApp Web için de çalışır)
- [x] (İsteğe bağlı) Yer imi düğmesi

## Faz 7: Bağlantılar (ücretsiz API'ler, tek "Bağlantılar" sayfası)
- [x] Gmail: yalnızca "Planlayıcı" etiketli ya da yıldızlı postalar gelen kutusuna düşer
- [x] Notion: seçilen veritabanındaki işler görevlere aktarılır
- [x] ClickUp: sana atanan işler görevlere aktarılır
- [x] Slack: kaydettiğin mesajlar gelen kutusuna düşer
- [x] Google Drive: seninle paylaşılan dosyalar gelen kutusuna düşer (atanan yorumlar geniş izin istediği için alınmadı)
- [x] Her bağlantının son eşitleme zamanı ve hata durumu `/api/health`'te

## Faz 8: Görsel yenileme (kullanmak keyifli olsun)
- [x] Canlı animasyonlar (Motion kütüphanesi): sayfa geçişleri, kartların akışı, sürükle-bırakta yumuşak hareket, dolan ilerleme halkaları; prefers-reduced-motion'a uyar
- [x] Kutlama ve seri: iş bitince küçük konfeti/titreşim, gün hedefine ulaşınca kutlama, "üst üste N gün planladın" serisi
- [x] Daha güzel grafikler: analiz ve haftalık sayfada animasyonlu, dokununca detay gösteren grafikler; daha canlı enerji haritası
- [x] Tema seçimi: birkaç renk teması + koyu tema (Ayarlar), uygulama ikonu ve açılış ekranı
- [x] Telefonda ve bilgisayarda hız: animasyonlar akıcı, sayfa açılışı yavaşlamaz
- [x] Rare UI bileşenlerinin kalanı (bildirim, süre seçici, adım göstergesi, kenar menü, silme düğmesi, zil, ruh hali, işaretleme, tema seçici) ve telefon düzeltmeleri

---

## Fikir kutusu (faz dışı, sonra değerlendirilecek)
- Bilgisayar aktivitesini otomatik izleme (RescueTime benzeri)
- Telegram botu ile yakalama
