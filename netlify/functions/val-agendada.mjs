// A cada 5 minutos pede à função em segundo plano para guardar o último cálculo das bases.
export default async () => {
  try { await fetch(`${process.env.URL}/.netlify/functions/val-atualizar-background`, { method: "POST" }); } catch (e) { console.log("erro", e.message); }
};
export const config = { schedule: "*/5 * * * *" };
