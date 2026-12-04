import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const PREFIX = "v1";

/** CONNECTOR_KEY'den 32 baytlık AES anahtarı türetir. Tanımsız ya da zayıfsa hata verir (güvenli kapanış). */
export function deriveKey(secret: string | undefined): Buffer {
  if (!secret || secret.length < 16) throw new Error("CONNECTOR_KEY tanımlı değil ya da çok kısa (en az 16 karakter)");
  return Buffer.from(hkdfSync("sha256", Buffer.from(secret, "utf8"), Buffer.from("planlayici-baglantilar"), Buffer.from("aes-256-gcm"), 32));
}

export const connectorKeyReady = () => {
  try {
    deriveKey(process.env.CONNECTOR_KEY);
    return true;
  } catch {
    return false;
  }
};

/** AES-256-GCM: "v1.<iv>.<etiket>.<şifreli metin>" (base64url). */
export function encryptWith(key: Buffer, plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [PREFIX, iv.toString("base64url"), c.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

/** Biçim ya da etiket bozuksa hata verir (kurcalama tespiti). */
export function decryptWith(key: Buffer, token: string): string {
  const [v, iv, tag, ct] = token.split(".");
  if (v !== PREFIX || !iv || !tag || ct === undefined) throw new Error("Şifreli veri geçersiz");
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  try {
    return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
  } catch {
    throw new Error("Şifreli veri çözülemedi (anahtar yanlış ya da veri bozuk)");
  }
}

export const encryptCreds = (creds: Record<string, unknown>) => encryptWith(deriveKey(process.env.CONNECTOR_KEY), JSON.stringify(creds));
export const decryptCreds = <T = Record<string, string>>(token: string) => JSON.parse(decryptWith(deriveKey(process.env.CONNECTOR_KEY), token)) as T;
