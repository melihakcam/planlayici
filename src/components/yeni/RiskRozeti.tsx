import "./aurora.css";

export type RiskSeviyesi = "rahat" | "sikisik" | "yetismez";

export type RiskRozetiProps = {
  seviye: RiskSeviyesi;
  metin: string;
  eylem?: { etiket: string; onClick: () => void };
  /** Başlıkta tek satırlık küçük hâl */
  kompakt?: boolean;
};

const SEVIYE: Record<RiskSeviyesi, { ikon: string; baslik: string }> = {
  rahat: { ikon: "☀️", baslik: "Güneşli: gün rahat" },
  sikisik: { ikon: "⛅", baslik: "Bulutlu: biraz sıkışık" },
  yetismez: { ikon: "⛈️", baslik: "Fırtına: yetişmeyecek" },
};

export default function RiskRozeti({ seviye, metin, eylem, kompakt }: RiskRozetiProps) {
  const { ikon, baslik } = SEVIYE[seviye];
  return (
    <div className={`cam risk${kompakt ? " risk-kompakt" : ""}`}>
      <span className="risk-ikon" aria-hidden>{ikon}</span>
      <div className="risk-govde">
        <b>{baslik}</b>
        <span>{metin}</span>
      </div>
      {eylem && (
        <button type="button" className="risk-eylem" onClick={eylem.onClick}>
          {eylem.etiket}
        </button>
      )}
    </div>
  );
}
