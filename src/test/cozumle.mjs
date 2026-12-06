// Testlerde uzantısız göreli içe aktarmaları ve "@/" kısaltmasını çözer (derleyicinin yaptığı iş).
import { readFile } from "node:fs/promises";
import ts from "typescript";
const kok = new URL("../", import.meta.url);

export async function resolve(specifier, context, next) {
  const hedef = specifier.startsWith("@/") ? new URL(specifier.slice(2), kok).href : specifier;
  try {
    return await next(hedef, context);
  } catch (e) {
    if (!hedef.startsWith(".") && !hedef.startsWith("file:")) throw e;
    try {
      return await next(`${hedef}.ts`, context);
    } catch {
      return next(`${hedef}/index.ts`, context);
    }
  }
}

// Node'un tür silme kipi her TypeScript yazımını desteklemediği için kaynaklar derleyiciyle çevrilir.
export async function load(url, context, next) {
  if (!url.startsWith(kok.href) || !url.endsWith(".ts")) return next(url, context);
  const source = ts.transpileModule(await readFile(new URL(url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return { format: "module", source, shortCircuit: true };
}
