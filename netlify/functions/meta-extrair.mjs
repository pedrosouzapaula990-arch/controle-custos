// Extração do Meta Ads (tráfego pago): gasto, cliques, conversas e assinaturas por dia e por campanha.
// Variável no Netlify: META_TOKEN (nunca vai para o código). Grava na aba "Meta Ads" via Apps Script.
import { getStore } from "@netlify/blobs";
const APPS = "https://script.google.com/macros/s/AKfycby4poOb53Ar1FQ9IGSeeMScNtIkbFwJjhDqIWfgPqjZz-8alFa7NNWt9Exg9jnK-AGtCQ/exec";
const CONTA = "act_1583593523071280";
const V = "v21.0";
// O Meta mostra o gasto sem o imposto: colocando R$ 1.000 na BM aparecem R$ 880. O Dashboard mostra o valor da BM; só o lançamento na aba Custos usa o custo real = valor do Meta / (1 - 12%).
const IMPOSTO = 0.12, FATOR = 1 / (1 - IMPOSTO);
const r2 = n => Math.round(n * 100) / 100;
const TZ = "America/Sao_Paulo";
const DIAS = 45;
// Campanhas que não são da estrutura da Darb: ficam fora do Dashboard e do gasto lançado em Custos (pedido do Pedro).
const IGNORAR = ["gustavo teste"];
const ignorada = nome => IGNORAR.includes(String(nome || "").trim().toLowerCase());
const CUSTO_DESDE = "2026-12-01"; // gasto do Meta vira lançamento na aba Custos a partir desta data
const CONVERSA = ["onsite_conversion.messaging_conversation_started_7d"];
const ASSINA = ["offsite_conversion.fb_pixel_custom", "omni_subscribe", "subscribe_total", "offsite_conversion.fb_pixel_subscribe", "subscribe_website", "subscribe_mobile_app", "onsite_web_subscribe"];
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const dia = d => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
const pega = (lista, tipos) => { for (const t of tipos) { const a = (lista || []).find(x => x.action_type === t); if (a) return +a.value || 0; } return 0; };

export default async (req) => {
  const token = String(process.env.META_TOKEN || "").trim();
  if (!token) return json({ ok: false, error: "META_TOKEN não configurado no Netlify" }, 500);
  const url0 = new URL(req.url);
  const dias = Math.min(400, +url0.searchParams.get("dias") || DIAS);
  const hoje = new Date(), ini = new Date(hoje.getTime() - dias * 86400000);
  const desde = dia(ini), ate = dia(hoje);
  const campos = "date_start,campaign_id,campaign_name,spend,impressions,clicks,ctr,cpc,actions";
  let u = `https://graph.facebook.com/${V}/${CONTA}/insights?level=campaign&time_increment=1&limit=500&fields=${campos}&time_range=${encodeURIComponent(JSON.stringify({ since: desde, until: ate }))}&access_token=${encodeURIComponent(token)}`;
  const linhas = [], tipos = {}, diasIgnorados = new Set();
  try {
    for (let i = 0; i < 40 && u; i++) {
      const r = await fetch(u); const j = await r.json();
      if (j.error) return json({ ok: false, error: "Meta: " + (j.error.message || JSON.stringify(j.error)) }, 502);
      for (const x of j.data || []) {
        if (ignorada(x.campaign_name)) { diasIgnorados.add(x.date_start); continue; }
        (x.actions || []).forEach(a => { tipos[a.action_type] = (tipos[a.action_type] || 0) + (+a.value || 0); });
        linhas.push({ data: x.date_start, campanhaId: String(x.campaign_id), campanha: x.campaign_name, gasto: +x.spend || 0, impressoes: +x.impressions || 0, cliques: +x.clicks || 0, ctr: +x.ctr || 0, cpc: +x.cpc || 0, conversas: pega(x.actions, CONVERSA), assinaturas: pega(x.actions, ASSINA), acoes: JSON.stringify(x.actions || []).slice(0, 1500) });
      }
      u = j.paging && j.paging.next || null;
    }
    // cópia rápida no Netlify (o site lê daqui): mantém o histórico antigo e troca a janela atual
    const store = getStore("meta");
    const antigo = (await store.get("linhas", { type: "json" })) || [];
    const slim = linhas.map(({ acoes, ...o }) => o);
    await store.setJSON("linhas", antigo.filter(x => x.data < desde && !ignorada(x.campanha)).concat(slim));
    await store.setJSON("ultima", { em: new Date().toISOString() });
    const porDia = {};
    diasIgnorados.forEach(d => { porDia[d] = 0; }); // dia que só teve a campanha ignorada: zera o lançamento antigo em Custos
    linhas.forEach(l => { porDia[l.data] = (porDia[l.data] || 0) + l.gasto; });
    const diario = Object.entries(porDia).filter(([d]) => d >= CUSTO_DESDE).map(([data, gasto]) => ({ data, gasto: r2(gasto * FATOR) }));
    const r = await fetch(APPS, { method: "POST", headers: { "content-type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action: "importarMeta", segredo: process.env.IMPORT_SECRET, desde, linhas, diario }), redirect: "follow" });
    const j = JSON.parse(await r.text());
    if (!j.ok) return json({ ok: false, error: j.error || "Apps Script recusou" }, 502);
    return json({ ok: true, desde, ate, linhas: linhas.length, gravadas: j.gravadas, custosNovos: j.custosNovos, custosAtualizados: j.custosAtualizados, tiposDeAcao: tipos });
  } catch (e) { return json({ ok: false, error: "Falha: " + e.message }, 500); }
};
export const config = { path: "/meta-extrair" };
