export const metadata = { title: "Gizlilik · Planlayıcı" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-10 leading-relaxed">
      <h1 className="mb-2 text-3xl font-extrabold tracking-tight">Gizlilik politikası</h1>
      <p className="muted mb-8 text-sm">Planlayıcı, kişisel plan ve görev takibi için kullanılan küçük bir uygulamadır.</p>

      <h2 className="mb-1 mt-6 text-lg font-bold">Hangi veriler saklanır?</h2>
      <p>
        Hesabın için kullanıcı adı ve (şifrelenmiş olarak) parola; yazdığın görevler, notlar, projeler, alışkanlıklar, etkinlikler,
        odak kayıtları ve gelen kutusu öğeleri saklanır. Veriler yalnızca senin hesabına bağlıdır; ortak olarak işaretlediğin projeler
        dışında diğer kullanıcılar göremez.
      </p>

      <h2 className="mb-1 mt-6 text-lg font-bold">Google Takvim erişimi</h2>
      <p>
        Google hesabını bağlarsan uygulama takvim erişimini yalnızca senin kendi etkinliklerini okumak ve yazmak için kullanır. Bu
        veriler başka bir amaçla kullanılmaz, reklam için işlenmez.
      </p>

      <h2 className="mb-1 mt-6 text-lg font-bold">Üçüncü taraflarla paylaşım</h2>
      <p>Verilerin hiçbir üçüncü tarafla paylaşılmaz ve satılmaz. Veriler yalnızca uygulamanın çalıştığı sunucu ve veritabanında durur.</p>

      <h2 className="mb-1 mt-6 text-lg font-bold">Verilerini silme</h2>
      <p>
        Ayarlar sayfasından Google bağlantısını kaldırabilir, görevlerini ve etkinliklerini tek tek silebilirsin. Hesabının ve tüm
        verilerinin tamamen silinmesini istersen uygulamanın yöneticisine yaz; istek üzerine hesabın ve ilişkili tüm kayıtlar kaldırılır.
      </p>
    </main>
  );
}
