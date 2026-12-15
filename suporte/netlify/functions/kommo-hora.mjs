// Só o horário da última atualização das bases do Kommo (guardado pelo site principal). Sem nenhum dado de cliente ou valor.
export default async () => {
  try {
    const r = await fetch("https://controlegastos2022.netlify.app/val-dados", { cache: "no-store" });
    const j = await r.json();
    const x = (j && j.res) || {};
    return new Response(JSON.stringify({ ok: !!x.basesAlteradasMs, basesAlteradas: x.basesAlteradas || "", basesAlteradasMs: x.basesAlteradasMs || 0 }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  } catch (e) { return new Response(JSON.stringify({ ok: false, error: e.message }), { status: 502, headers: { "content-type": "application/json" } }); }
};
export const config = { path: "/kommo-hora" };
