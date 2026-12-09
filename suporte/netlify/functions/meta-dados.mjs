// Entrega ao site do suporte os dados do Meta Ads guardados pelo site principal (atualizados a cada 30 min).
// Servidor a servidor: o token do Meta continua só no site principal.
export default async () => {
  try {
    const r = await fetch("https://controlegastos2022.netlify.app/meta-dados", { cache: "no-store" });
    const j = await r.json();
    return new Response(JSON.stringify({ ok: !!j.ok, items: j.items || [], error: j.error }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  } catch (e) { return new Response(JSON.stringify({ ok: false, error: e.message }), { status: 502, headers: { "content-type": "application/json" } }); }
};
export const config = { path: "/meta-dados" };
