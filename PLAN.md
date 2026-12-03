# Planlayıcı → Kişisel Asistan: Yol Haritası

Kural: Bu dosyada olmayan özellik eklenmez. Her faz kendi başına kullanılabilir bir sürüm çıkarır.
Bir faz bitmeden sonrakine geçilmez. Fikir gelirse aşağıdaki "Fikir kutusu"na yazılır.

## İlkeler
1. **Sıfır sürtünme:** Bir şeyi yazmak 3 saniyeden kısa sürmeli. Süre/öncelik girilmezse makul varsayılan.
2. **Öner → onayla:** Takvim habersiz değişmez. Uygulama önerir, kullanıcı tek dokunuşla kabul eder.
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

---

## Fikir kutusu (faz dışı, sonra değerlendirilecek)
- Bilgisayar aktivitesini otomatik izleme (RescueTime benzeri)
- Telegram botu ile yakalama
