// Busca o último cálculo das bases no Apps Script e guarda aqui (Netlify Blobs), para o site abrir na hora.
// Roda em segundo plano (pode demorar) e é chamado pela val-agendada a cada 5 minutos.
import { getStore } from "@netlify/blobs";
const APPS = "https://script.google.com/macros/s/AKfycby4poOb53Ar1FQ9IGSeeMScNtIkbFwJjhDqIWfgPqjZz-8alFa7NNWt9Exg9jnK-AGtCQ/exec";
const post = async (body) => {
  const r = await fetch(APPS, { method: "POST", headers: { "content-type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), redirect: "follow" });
  return JSON.parse(await r.text());
};
const prox = d => new Date(Date.parse(d + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);
// mesma regra do site (SupCore.infoSaldo): o consumo conta a partir do último saldo informado
function desdeDe(recargas) {
  const l = recargas.map(r => ({ ...r, data: String(r.data || "").slice(0, 10) }))
    .sort((a, b) => (a.data + (a.criadoEm || 0)).localeCompare(b.data + (b.criadoEm || 0)));
  const u = [...l].reverse().find(r => r.status === "saldo");
  if (!u) return "";
  return u.dados === "agora" ? prox(u.data) : u.data;
}
export default async () => {
  try {
    const lista = await post({ action: "list", aba: "Suporte" });
    const recargas = (lista.items || []).filter(i => i.tipo === "recarga");
    const desde = desdeDe(recargas);
    const res = await post({ action: "validar", aba: "Suporte", desde, forcar: false });
    if (!res || !res.consumo) { console.log("validar sem consumo", JSON.stringify(res).slice(0, 200)); return; }
    await getStore("meta").setJSON("validacao", { salvoEm: new Date().toISOString(), desde, res });
    console.log("ok desde=" + desde);
  } catch (e) { console.log("erro", e.message); }
};
