// Entrega o último cálculo das bases guardado (rápido, sem passar pelo Google).
import { getStore } from "@netlify/blobs";
export default async () => {
  try {
    const v = await getStore("meta").get("validacao", { type: "json" });
    return new Response(JSON.stringify({ ok: true, ...(v || {}) }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  } catch (e) { return new Response(JSON.stringify({ ok: false, error: e.message }), { status: 500, headers: { "content-type": "application/json" } }); }
};
export const config = { path: "/val-dados" };
