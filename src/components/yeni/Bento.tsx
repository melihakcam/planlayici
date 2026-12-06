import "./aurora.css";

export type BentoOgesi = {
  id: string;
  etiket: string;
  deger: React.ReactNode;
  ikon?: React.ReactNode;
  genis?: boolean;
  onClick?: () => void;
};

export default function Bento({ ogeler }: { ogeler: BentoOgesi[] }) {
  return (
    <div className="bento">
      {ogeler.map((o) => {
        const sinif = `cam bento-kutu${o.genis ? " genis" : ""}`;
        const icerik = (
          <>
            <span>
              <span className="bento-etiket">{o.etiket}</span>
              <span className="bento-deger">{o.deger}</span>
            </span>
            {o.ikon && <span className="bento-ikon" aria-hidden>{o.ikon}</span>}
          </>
        );
        return o.onClick ? (
          <button key={o.id} type="button" className={sinif} onClick={o.onClick}>{icerik}</button>
        ) : (
          <div key={o.id} className={sinif}>{icerik}</div>
        );
      })}
    </div>
  );
}
