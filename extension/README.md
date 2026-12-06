# Planlayıcı Chrome eklentisi

Gezdiğin sayfayı, bir bağlantıyı ya da seçtiğin yazıyı (WhatsApp Web'deki mesajlar dahil) Planlayıcı gelen kutusuna gönderir. Derleme gerekmez; düz JavaScript.

## Kurulum

1. Planlayıcı'da **Ayarlar → Yakalama anahtarları** bölümünden bir anahtar oluştur ve kopyala (yalnızca bir kez gösterilir).
2. Chrome'da `chrome://extensions` adresini aç.
3. Sağ üstten **Geliştirici modu**'nu aç.
4. **Paketlenmemiş öğe yükle**'ye tıkla ve bu `extension` klasörünü seç.
5. Eklentinin **Ayrıntılar → Eklenti seçenekleri** sayfasında (ya da açılır pencerede "Eklenti ayarları") uygulama adresini ve anahtarı gir, **Kaydet**'e bas. Chrome yalnızca bu adrese erişim izni ister.

## Kullanım

- **Araç çubuğu düğmesi:** açık sayfayı gösterir; istersen not yaz. *Gelen kutusu* kaydeder, *Görev yap* doğrudan göreve çevirir. Sayfada tarih ya da son gün varsa öneri gösterilir.
- **Sağ tık → "Planlayıcı'ya ekle":** seçili yazıyı sayfa başlığı ve adresiyle gönderir. Gönderilince düğmede kısa süre ✓ görünür (hata olursa !).
- **Alt+P:** açılır pencereyi açar.
- WhatsApp Web'de bir mesajı seç, sağ tıkla ve ekle.

Gönderilenler gelen kutusunda öneriyle birlikte durur; hiçbir şey kendiliğinden görev ya da etkinlik olmaz.

## İzinler

`activeTab` (araç çubuğundan açılan sayfanın adresi ve başlığı), `contextMenus` (sağ tık menüsü), `storage` (adres ve anahtar bu bilgisayarda saklanır). Ağ erişimi yalnızca ayarlarda girdiğin adrese, sen onaylayınca verilir.

## Anahtarı iptal etme

Anahtar kaybolursa ya da bilgisayarı bıraktıysan Ayarlar → Yakalama anahtarları'ndan iptal et; eklenti artık gönderemez.
