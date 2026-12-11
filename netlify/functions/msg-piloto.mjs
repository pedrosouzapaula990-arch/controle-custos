// PILOTO (temporário, só leitura): mede tempo de resposta do suporte pelas mensagens do Kommo e quanto custa coletar.
// Não guarda nada e não devolve texto de mensagem: só contagens e tempos. Protegida por chave (comparada por hash).
// Uso: /msg-piloto?k=<chave>&horas=3&paginas=8
import { createHash } from "node:crypto";
const HASH = "e4b34ebc906fc8030c9b7bd0394b19535883316838992335abd5208f3f3c3361";
const med = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
export default async (req) => {
  const u = new URL(req.url);
  if (createHash("sha256").update(u.searchParams.get("k") || "").digest("hex") !== HASH) return new Response("não autorizado", { status: 403 });

  if (u.searchParams.get("sonda")) { // sonda de estrutura: devolve só nomes de campos, nunca o texto das mensagens
    const sub = String(process.env.KOMMO_SUBDOMINIO || "").trim(), H = { Authorization: "Bearer " + String(process.env.KOMMO_TOKEN || "").trim(), Accept: "application/json" };
    const caminhos = (o, pre = "", d = 0) => o && typeof o === "object" && d < 5 ? Object.entries(o).flatMap(([k, v]) => v && typeof v === "object" ? caminhos(v, pre + k + ".", d + 1) : [pre + k + ":" + typeof v + (typeof v === "string" ? "(" + Math.min(v.length, 999) + ")" : "")]) : [];
    const get = async (path) => { try { const r = await fetch(`https://${sub}.kommo.com${path}`, { headers: H }); let j = null; try { j = r.status === 204 ? null : await r.json(); } catch (e) {} return { status: r.status, j }; } catch (e) { return { status: 0, erro: e.message }; } };
    const r = { };
    const agora = Math.floor(Date.now() / 1000);
    const ev = await get(`/api/v4/events?limit=5&filter[type]=incoming_chat_message,outgoing_chat_message&filter[created_at][from]=${agora - 3600}`);
    const e0 = ev.j && ev.j._embedded && ev.j._embedded.events && ev.j._embedded.events[0];
    r.evento = { status: ev.status, campos: e0 ? caminhos({ value_after: e0.value_after, value_before: e0.value_before, _embedded: e0._embedded }) : null };
    const lead = e0 && e0.entity_id;
    const tk = await get("/api/v4/talks?limit=1"); r.talks = { status: tk.status, campos: tk.j && tk.j._embedded && tk.j._embedded.talks ? caminhos(tk.j._embedded.talks[0]) : (tk.j ? Object.keys(tk.j) : null) };
    if (lead) {
      const nt = await get(`/api/v4/leads/${lead}/notes?limit=10`); const notas = (nt.j && nt.j._embedded && nt.j._embedded.notes) || [];
      r.notas = { status: nt.status, tipos: [...new Set(notas.map(n => n.note_type))], amostra: notas[0] ? caminhos(notas[0].params || {}) : null };
      const ch = await get(`/api/v4/contacts/chats?chat_id=`); r.contatosChats = { status: ch.status };
    }
    r.users = (await get("/api/v4/account?with=amojo_id")).status;
    return new Response(JSON.stringify(r, null, 1), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  }
  const t0 = Date.now(), sub = String(process.env.KOMMO_SUBDOMINIO || "").trim(), token = String(process.env.KOMMO_TOKEN || "").trim();
  const horas = Math.min(12, Math.max(1, +u.searchParams.get("horas") || 3)), maxPag = Math.min(20, Math.max(1, +u.searchParams.get("paginas") || 8));
  const agora = Math.floor(Date.now() / 1000), de = agora - horas * 3600, H = { Authorization: "Bearer " + token, Accept: "application/json" };
  const out = { horas, chamadas: 0, erros: [] };
  const ev = []; let formato = null;
  for (let p = 1; p <= maxPag && Date.now() - t0 < 20000; p++) {
    const url = `https://${sub}.kommo.com/api/v4/events?limit=250&page=${p}&filter[type]=incoming_chat_message,outgoing_chat_message&filter[created_at][from]=${de}&filter[created_at][to]=${agora}`;
    let r; try { r = await fetch(url, { headers: H }); } catch (e) { out.erros.push(e.message); break; }
    out.chamadas++; out.statusUltima = r.status;
    if (r.status === 204) { out.fimDosDados = true; break; }
    if (!r.ok) { out.erros.push("HTTP " + r.status); break; }
    const j = await r.json(), lista = (j._embedded && j._embedded.events) || [];
    if (!formato && lista[0]) formato = { campos: Object.keys(lista[0]), tipos: [...new Set(lista.map(e => e.type))], entidades: [...new Set(lista.map(e => e.entity_type))], temCriadoPor: lista.filter(e => e.created_by).length + "/" + lista.length };
    lista.forEach(e => ev.push({ t: e.type, id: e.entity_id, et: e.entity_type, by: e.created_by || 0, at: e.created_at }));
    if (lista.length < 250) { out.fimDosDados = true; break; }
  }
  out.formato = formato; out.eventos = ev.length; out.ms = Date.now() - t0;
  const nomes = {};
  try { const r = await fetch(`https://${sub}.kommo.com/api/v4/users?limit=250`, { headers: H }); out.chamadas++; if (r.ok) ((await r.json())._embedded.users || []).forEach(x => nomes[x.id] = x.name); } catch (e) {}
  // por conversa (entidade): 1º cliente que escreve sem resposta -> próxima mensagem enviada = tempo de resposta
  const por = {}; ev.forEach(e => (por[e.et + ":" + e.id] = por[e.et + ":" + e.id] || []).push(e));
  const resp = {}, pend = []; const horasIn = {}; let bot = 0, resposta = 0;
  Object.values(por).forEach(l => {
    l.sort((a, b) => a.at - b.at); let aberto = null;
    l.forEach(e => {
      if (e.t === "incoming_chat_message") { if (aberto == null) aberto = e.at; const h = new Date((e.at - 3 * 3600) * 1000).getUTCHours(); horasIn[h] = (horasIn[h] || 0) + 1; }
      else if (aberto != null) { if (!e.by) { bot++; } else { const k = nomes[e.by] || ("id " + e.by); (resp[k] = resp[k] || []).push((e.at - aberto) / 60); resposta++; aberto = null; } }
    });
    if (aberto != null) pend.push((agora - aberto) / 60);
  });
  out.respostas = resposta; out.respostasDeBotOuSemUsuario = bot;
  out.porPessoa = Object.entries(resp).map(([n, a]) => ({ nome: n, respostas: a.length, medianaMin: +med(a).toFixed(1), p90Min: +pct(a, 0.9).toFixed(1) })).sort((a, b) => b.respostas - a.respostas);
  const todos = Object.values(resp).flat(); out.geral = { medianaMin: todos.length ? +med(todos).toFixed(1) : null, p90Min: todos.length ? +pct(todos, 0.9).toFixed(1) : null };
  out.semRespostaAinda = { conversas: pend.length, maisDe30min: pend.filter(x => x > 30).length, maisDe120min: pend.filter(x => x > 120).length };
  out.mensagensRecebidasPorHora = horasIn;
  return new Response(JSON.stringify(out, null, 1), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
};
export const config = { path: "/msg-piloto" };
