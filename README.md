# Planlayıcı

Google Takvim ile **iki yönlü senkronize** çalışan kişisel program uygulaması.

| Sayfa | Ne yapar |
|---|---|
| **Bugün** | Günün programı, bugünkü görevler, alışkanlıklar, boş zaman, "Günü akıllı planla" |
| **Takvim** | Ay / hafta / gün / liste görünümü, sürükle-bırak, tekrar eden etkinlikler, görevleri takvime sürükleme |
| **Görevler** | Listeler, öncelik, son tarih, süre, alt görevler, tekrarlayan görevler, Türkçe hızlı ekleme |
| **Alışkanlıklar** | Günlük/haftalık rutinler, seri (🔥), 16 haftalık ısı haritası |
| **Odak** | Pomodoro sayacı, göreve bağlı odak oturumları |
| **Günlük** | Günlük notlar ve ruh hali |
| **İstatistik** | Tamamlanan görev, odak süresi, takvim doluluğu, alışkanlık başarısı |
| **Ayarlar** | Google bağlantısı, çalışma saatleri, planlama, bildirimler, yedekleme |

**Akıllı planlama:** Tarihi olan ya da olmayan görevleri son tarih ve önceliğe göre sıralar. Ardından Google Takviminizdeki boş saatlere, çalışma saatleri ve etkinlikler arası tampon süreye uyarak yerleştirir. Oluşan zaman blokları Google Takviminize de eklenir.

**Otomatik plan, özetler ve bildirimler (Ayarlar → Planlama modu / Telefon bildirimleri):**
- **Planlama modu:** *Öner, ben onaylayayım* (varsayılan) ya da *Otomatik kur + geri al*. Otomatik modda yarının planı akşam kendiliğinden kurulur, kayan işler (bitişi 90 dakikadan eski, yanıtsız bloklar) yeniden planlanır, Güne başla deyince plan uyanma saatine göre kaydırılır. Her değişiklik bildirilir ve Bugün ekranından (ya da bildirimdeki bağlantıdan) **24 saat boyunca tek dokunuşla geri alınır**. Yalnızca görev blokları değişir; Google'daki diğer etkinliklere dokunulmaz. Geri alınan yeniden plan bir daha kendiliğinden yapılmaz.
- **Yarının planı:** Planla → Yarın ekranı mevcut motorla (sıralama, kapasite, ders ve iş saatleri) hesaplanır; akşam bildirimi "Yarını planlayalım" (Otomatik modda "Yarının planı hazır · geri al").
- **Özetler:** sabah (Güne başla'dan sonra), gün içi (varsayılan 13:00 ve 17:00) ve akşam; Bugün ekranında "Günün özeti" kartı. Kural tabanlı, ücretsiz.
- **Bağlantı bildirimleri:** ClickUp'tan yeni iş geldiğinde (tek işte başlığıyla, çok işte sayıyla) ve Gmail/Slack gelen kutusuna yeni öğe düştüğünde tek bildirim gider. İkisi de Ayarlar → Telefon bildirimleri'nden kapatılabilir; sessiz saatte gönderilmez.
- **Sessiz saatler:** varsayılan 00:30–07:30. Güne başla'ya bastıysan ve gün sürüyorsa uyanık sayılırsın. Basmadıysan özetler, son tarihler ve plan hatırlatması "en erken bildirim saati"nden (varsayılan 11:00) önce gelmez.
- Hepsi 5 dakikada bir çalışan `/api/tick` üzerinden gider. Bildirim anahtarları (VAPID) yoksa gönderim atlanır ama otomatik plan ve özetler yine çalışır. Yeni ortam değişkeni yoktur.

**Hızlı ekleme örnekleri:**
- `Rapor yaz yarın 45dk !1 #iş`
- `Spor her gün 1s`
- `Fatura öde 15.10`

---

## Yayına almadan önce: kontrol listesi

- [ ] **Google OAuth uygulamasını "In production" moduna al.** Google Cloud Console → *Google Auth Platform* → **Audience** → **Publish app**. Bunu yapmazsan uygulama "Testing" modunda kalır ve Google Takvim bağlantısı **7 günde bir kopar**. Kişisel kullanımda Google doğrulaması gerekmez; yalnızca "doğrulanmadı" uyarısı görünmeye devam eder.
- [ ] `SESSION_SECRET` tanımlı (zorunlu, yedeği yok); giriş çerezleri bununla imzalanır. `SETUP_TOKEN` de tanımlı: ilk hesabı yalnızca bu anahtarı bilen açabilir.
- [ ] `APP_URL`, `DATABASE_URL`, Google anahtarları ve `CRON_SECRET` Vercel ortamında tanımlı.
- [ ] Yayından hemen sonra `/giris` ekranında **Kurulum anahtarı** (`SETUP_TOKEN`) ile **İlk hesabı oluştur**; mevcut veriler bu hesaba bağlanır. Hesabı başkası açmadan önce bunu yap. Şifre en az 10 karakter. Hesap açılana kadar zamanlayıcılar (`/api/cron`, `/api/tick`) eski veri sahibi için çalışmaya devam eder. İkinci kişi için **Ayarlar → Hesaplar → Kullanıcı ekle**.
- [ ] `/api/health` adresini kontrol et (giriş yapmışken ya da `Authorization: Bearer <CRON_SECRET>` ile): veritabanı, Google bağlantısı ve son zamanlayıcı çalışmaları görünür.

## 1. Kurulum

Gereken: [Node.js 20+](https://nodejs.org)

```bash
npm install
copy .env.example .env.local     # macOS/Linux: cp .env.example .env.local
npm run dev
```

Tarayıcıda **http://localhost:3000** adresini açın. Uygulama Google bağlantısı olmadan da çalışır. Bilgisayarda veriler `data/pglite` klasöründe tutulur; telefondan erişim için Bölüm 3'e bakın.

## 2. Google Takvim bağlantısı (adım adım)

Bu işlem yaklaşık 10 dakika sürer ve bir kez yapılır.

### Adım 1 — Proje oluştur
1. https://console.cloud.google.com/projectcreate adresine gidin. Google hesabınızla giriş yapın.
2. **Project name:** `Planlayici` → **Create**. Sağ üstteki bildirimden projeyi seçin.

### Adım 2 — Google Calendar API'yi aç
1. https://console.cloud.google.com/apis/library/calendar-json.googleapis.com adresine gidin.
2. Üstte doğru projenin seçili olduğundan emin olun → **Enable**.

### Adım 3 — OAuth onay ekranı
1. Sol menü: **APIs & Services → OAuth consent screen**. Yeni arayüzde adı **Google Auth Platform → Branding**.
2. **Get started** düğmesine basın ve şunları doldurun:
   - **App name:** `Planlayıcı`
   - **User support email:** kendi e-postanız
3. **Audience:** **External** seçin.
4. **Contact information:** kendi e-postanız → **Create**.
5. **Audience** sekmesi → **Test users** → **Add users** → kendi Gmail adresinizi ekleyin.
6. *(İsteğe bağlı)* **Data Access** → **Add or remove scopes** → `.../auth/calendar` kapsamını ekleyin. Uygulama bu kapsamı zaten kendisi istiyor; bu adım sadece onay ekranında açıklama göstermek içindir.

### Adım 4 — OAuth istemci kimliği
1. **APIs & Services → Credentials**. Yeni arayüzde adı **Clients**.
2. **Create credentials → OAuth client ID**:
   - **Application type:** `Web application`
   - **Name:** `Planlayici web`
   - **Authorized JavaScript origins:** `http://localhost:3000`
   - **Authorized redirect URIs:** `http://localhost:3000/api/google/callback`
3. **Create**. Açılan pencerede **Client ID** ve **Client secret** görünür; ikisini de kopyalayın.

### Adım 5 — Anahtarları uygulamaya ekle
Proje klasöründeki `.env.local` dosyasını açın:

```env
GOOGLE_CLIENT_ID=1234567890-xxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-xxxxxxxx
APP_URL=http://localhost:3000
```

Sunucuyu yeniden başlatın: terminalde `Ctrl+C`, ardından `npm run dev`.

### Adım 6 — Bağlan
1. Uygulamada **Ayarlar → Google hesabını bağla**.
2. "Google bu uygulamayı doğrulamadı" uyarısı çıkarsa **Gelişmiş → Planlayıcı'ya git (güvenli değil)** seçeneğine tıklayın. Bunu kendi oluşturduğunuz uygulama için yaptığınızdan sorun yoktur.
3. Takvim iznini onaylayın. İlk senkron otomatik yapılır.

### Bilmeniz gerekenler
- **7 günlük oturum:** OAuth uygulaması "Testing" modundayken Google, bağlantıyı 7 günde bir sonlandırır. Bağlantı koptuğunda uygulamanın üstünde uyarı çıkar ve **Yeniden bağlan** düğmesi tek tıkla yeniden bağlar. Kalıcı çözüm: **Audience → Publish app → In production** (yukarıdaki kontrol listesinin ilk maddesi).
- **Senkron zamanlaması:** Uygulama açıkken 5 dakikada bir otomatik senkronize olur. Kenar çubuğundaki ↻ simgesi ile elle de senkronize edebilirsiniz.
- **Birden fazla takvim:** Ayarlar → Takvimler bölümünden hangi Google takvimlerinin senkronize edileceğini seçebilir, yeni etkinliklerin ve akıllı planlamanın hangi takvime yazılacağını belirleyebilirsiniz. Seçili tüm takvimlerdeki etkinlikler planlamada dolu saat sayılır. Salt okunur takvimler (ör. resmi tatiller) görüntülenir ama düzenlenemez. Takvim sayfasının kenar çubuğundan takvimleri geçici olarak gizleyebilirsiniz.
- **Bağlantıyı kesmek** Google'daki etkinliklere dokunmaz; yalnızca uygulamadaki kopyalarını kaldırır.

## 3. Telefondan erişim: Supabase + Vercel (ücretsiz)

Uygulama internette çalışır; telefondan ve bilgisayardan aynı verilere erişirsiniz. Supabase ve Vercel'in ücretsiz planları kredi kartı istemez.

### Adım 1 — Supabase veritabanı
1. https://supabase.com → **Start your project** → GitHub ile giriş yapın.
2. **New project**:
   - **Name:** `planlayici`
   - **Database Password:** güçlü bir şifre belirleyin ve **bir yere kaydedin**
   - **Region:** `Central EU (Frankfurt)` (Türkiye'ye en yakın bölge)
   - **Plan:** Free
3. Proje hazır olunca (1–2 dk) üstteki **Connect** düğmesine basın. **Transaction pooler** bölümündeki bağlantı adresini kopyalayın ve `[YOUR-PASSWORD]` yerine 2. maddedeki şifreyi yazın:
   ```
   postgresql://postgres.abcd1234:SIFRENIZ@aws-0-eu-central-1.pooler.supabase.com:6543/postgres
   ```
   Tablolar uygulama ilk açıldığında otomatik oluşturulur.

> Supabase ücretsiz projeleri 7 gün hiç kullanılmazsa duraklatır. Uygulama her gün kendiliğinden küçük bir istek attığı için (Vercel Cron) bu olmaz. Yine de duraklarsa Supabase panelinden **Restore** ile geri açılır; veriler silinmez.

### Adım 2 — Vercel'e yayınlama
1. https://vercel.com/signup → **Hobby** → GitHub ile giriş yapın.
2. Proje klasöründe terminali açın:
   ```bash
   npx vercel login
   npx vercel
   ```
   Sorulara Enter ile varsayılan cevapları verin; proje adı `planlayici` olsun. Sonunda size `https://planlayici-xxxx.vercel.app` gibi bir adres verilir.
3. Vercel panelinde → projeniz → **Settings → Environment Variables** bölümüne şunları ekleyin:

   | Değişken | Değer |
   |---|---|
   | `DATABASE_URL` | Supabase bağlantı adresi (Adım 1.3) |
   | `APP_URL` | `https://planlayici-xxxx.vercel.app` (size verilen adres) |
   | `SESSION_SECRET` | Oturum çerezlerini imzalayan uzun rastgele metin (zorunlu, yedeği yok). Kullanıcı adı ve şifreler uygulamanın içinde oluşturulur |
   | `SETUP_TOKEN` | İlk hesabı oluşturmak için uzun rastgele kurulum anahtarı; boşsa ilk hesap açılamaz |
   | `APP_TIMEZONE` | `Europe/Istanbul` |
   | `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google anahtarları (Bölüm 2) |
   | `CRON_SECRET` | Rastgele uzun bir metin |
   | `CONNECTOR_KEY` | Bağlantı anahtarlarını şifreleyen uzun rastgele metin (Bölüm 4) |

4. Değişkenlerin geçerli olması için tekrar yayınlayın: `npx vercel --prod`
5. Google Cloud Console → Credentials → OAuth istemciniz → şunları **ekleyin**:
   - Authorized JavaScript origins: `https://planlayici-xxxx.vercel.app`
   - Authorized redirect URIs: `https://planlayici-xxxx.vercel.app/api/google/callback`

### Adım 3 — Telefona ekleme
Adresi telefonda açın, kullanıcı adı ve şifrenizle girin ve ana ekrana ekleyin:
- **iPhone (Safari):** Paylaş → **Ana Ekrana Ekle**
- **Android (Chrome):** ⋮ menüsü → **Ana ekrana ekle**

### Adım 4 — Her yerden yakalama
- **Paylaş menüsü:** Telefonda uygulama ana ekrandayken WhatsApp'ta mesaja uzun bas → Paylaş → Planlayıcı. Mesaj gelen kutusuna düşer; içinde tarih ya da saat varsa ("yarın 15:00 toplantı") hazır bir görev/etkinlik önerisi çıkar.
- **Gelen kutusu düğmeleri:** Her öğede **Göreve ekle** ve **Takvime ekle** düğmesi vardır; ikisi de başlık, tarih/saat ve süre önceden doldurulmuş bir form açar. Onaylayana kadar hiçbir şey eklenmez; **Arşivle** öğeyi listeden kaldırır.
- **Link önerisi:** Paylaşılan bağlantının başlığı sunucuda okunur (yalnızca http/https; özel ve yerel adresler engelli; 5 sn, 512 KB, en çok 3 yönlendirme, çerezsiz). Sayfada son gün ya da etkinlik zamanı varsa formdaki alanlar bunlarla doldurulur.
- **Chrome eklentisi:** `extension/` klasörü; kurulum için `extension/README.md`. Ayarlar → *Yakalama anahtarları*'ndan kişisel anahtar oluşturulur (bir kez gösterilir, yalnızca özeti saklanır). Eklenti `POST /api/yakala` ucuna `Authorization: Bearer <anahtar>` ile `{text, url, title, selection}` gönderir; dakikada en çok 30 kayıt.
- **Yer imi düğmesi:** Ayarlar'daki düğme yer imleri çubuğuna sürüklenir; başka bir sitedeki sayfa uygulamaya taşınırken eklemeden önce onay sorulur. Bazı siteler (sıkı içerik güvenlik politikası) yer imi betiğini engelleyebilir; orada eklentiyi kullan.
- Yeni ortam değişkeni gerekmez.

## 4. Bağlantılar (Gmail, Drive, Notion, ClickUp, Slack)

**Bağlantılar** sayfasından (kenar menü ya da Ayarlar) her servisi ayrı ayrı bağlarsın. İşler 5 dakikalık zamanlayıcıyla (`/api/tick`) en çok 15 dakikada bir, bağlantı başına en fazla 50 öğe olarak alınır. Aynı öğe iki kez gelmez. Bir servisin hatası ötekini etkilemez; durum Bağlantılar sayfasında ve `/api/health` içinde (`connections`) görünür. Anahtarlar veritabanında AES-256-GCM ile şifreli tutulur.

**Önce:** `CONNECTOR_KEY` ortam değişkenini tanımla (Vercel'de de): uzun rastgele bir metin, ör. `openssl rand -hex 32`. Tanımlı değilse hiçbir bağlantı kurulamaz.

### Gmail
1. Bölüm 2'deki Google projesinde **APIs & Services → Library → Gmail API** → Enable.
2. **Google Auth Platform → Data Access → Add or remove scopes** → `.../auth/gmail.readonly` ekle.
3. Uygulamada **Bağlantılar → Gmail'i bağla**. İzin yalnızca bu düğmeye basınca istenir.
4. Bir postayı **yıldızla** ya da **Planlayıcı** etiketi ekle (etiket adı Bağlantılar'dan değiştirilebilir). Son 14 günün postaları taranır; yalnızca konu, gönderen ve bağlantı alınır, gövde saklanmaz.

### Google Drive
1. **APIs & Services → Library → Google Drive API** → Enable; scopes bölümüne `.../auth/drive.metadata.readonly` ekle.
2. **Bağlantılar → Google Drive'ı bağla.** Seninle yeni paylaşılan ya da güncellenen dosyalar gelen kutusuna düşer. (Sana atanan yorumlar geniş izin gerektirdiği için alınmaz.)

> **“Google bu uygulamayı doğrulamadı” uyarısı:** Gmail ve Drive “kısıtlı/hassas” izinlerdir. Uygulama doğrulanmadığı için Google uyarı gösterir: **Gelişmiş → Planlayıcı'ya git (güvenli değil)**. Kendi uygulaman olduğu için sorun yok. “Testing” modunda yalnızca **Audience → Test users** listesindeki hesaplar bağlanabilir (kendi e-postanı ekle) ve izin 7 günde bir düşer.

### Notion
1. https://www.notion.so/profile/integrations → **New integration** → türü **Internal** → kaydet → **Internal Integration Secret**'ı kopyala (`secret_…` ya da `ntn_…`).
2. İzlemek istediğin veritabanı sayfasında sağ üst **•••** → **Connections** → oluşturduğun entegrasyonu ekle. Paylaşmazsan Notion hiçbir şey döndürmez.
3. Veritabanını tam sayfa aç, adres çubuğundaki bağlantıyı kopyala.
4. **Bağlantılar → Notion**: anahtarı ve bağlantıyı yapıştır. Oluşturulan/düzenlenen sayfalar **görev** olur; ilk tarih sütunu son tarih yapılır.

### ClickUp
1. ClickUp → profil resmi → **Settings → ClickUp API → Create token** (süre olarak en uzun/süresiz seç) → anahtarı kopyala.
2. **Bağlantılar → ClickUp**'a yapıştır. Sana atanan açık işler görev olur; sonraki eşitlemelerde başlık ve tarih güncellenir, ClickUp'ta kapanan iş burada biter.

### Slack
1. https://api.slack.com/apps → **Create New App → Paste a manifest**. Manifest olarak şunu yapıştır:
   ```json
   {"display_information":{"name":"Planlayıcı"},"oauth_config":{"scopes":{"user":["stars:read","reactions:read"]}},"settings":{"org_deploy_enabled":false,"socket_mode_enabled":false,"token_rotation_enabled":false}}
   ```
2. **Install to Workspace**.
3. **User OAuth Token**'ı (`xoxp-…`) kopyala, **Bağlantılar → Slack**'e yapıştır. (Aynı manifest Bağlantılar sayfasında kopyalanabilir halde durur.)
4. Yöntem: önce Kaydedilenler (Saved items, `stars.list`) denenir. Slack bunu belirtece kapatmışsa mesaja **:pushpin:** tepkisi verdiğin mesajlar alınır. Metin en fazla 300 karakter ve bağlantı saklanır.

## 5. Teknik notlar
- **Teknoloji:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4, FullCalendar 6, PostgreSQL
- **Arayüz bileşenleri:** Bazı animasyonlu bileşenler [Rare UI](https://rareui.com) kaynağından uyarlandı (MIT + Commons Clause + Attribution; `src/components/rare/`, telif başlıkları korunur).
- **Veritabanı:** `DATABASE_URL` tanımlıysa PostgreSQL'e (Supabase) bağlanır. Boşsa bilgisayarda kurulum gerektirmeyen yerel PostgreSQL (PGlite, `data/pglite`) kullanılır.
- **Saat dilimi:** Sunucu hesapları `APP_TIMEZONE` ile yapılır (varsayılan `Europe/Istanbul`); Vercel'in UTC sunucularında da doğru çalışır.
- **Güvenlik:** Geliştirme sunucusu yalnızca `127.0.0.1` adresinde dinler. Google anahtarları ve oturum bilgileri sadece sunucu tarafında saklanır; `data/` ve `.env.local` git'e eklenmez.
- **Yedekleme:** Ayarlar → *Verileri yedekle (JSON)*
