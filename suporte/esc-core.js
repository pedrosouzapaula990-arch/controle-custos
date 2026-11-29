// Regras do módulo Escala (STREAM e DARB): conflitos, resumo e repetição. Sem acesso ao DOM (testável no Node).
const EscCore = (() => {
  const OPS = ["STREAM", "DARB"];
  const FUNCS = [
    { k: "h1", nome: "1º Horário", ab: "1º H" },
    { k: "h2", nome: "2º Horário", ab: "2º H" },
    { k: "v1", nome: "1ª Validação", ab: "1ª V" },
    { k: "v2", nome: "2ª Validação", ab: "2ª V" },
  ];
  const FNOME = Object.fromEntries(FUNCS.map(f => [f.k, f.nome]));
  const SITUACOES = [["confirmado", "Confirmado"], ["pendente", "Não confirmado"], ["troca", "Troca"], ["folga", "Folga"]];
  const CORES = ["#2563eb", "#16a34a", "#d97706", "#db2777", "#7c3aed", "#0891b2", "#dc2626", "#4d7c0f", "#9333ea", "#0f766e", "#c2410c", "#475569"];
  const DS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

  const pad = n => String(n).padStart(2, "0");
  const clone = o => JSON.parse(JSON.stringify(o));
  const min = h => { const m = /^(\d{1,2}):(\d{2})/.exec(String(h || "")); return m ? +m[1] * 60 + +m[2] : null; };
  const diaSem = ds => { const [y, m, d] = ds.split("-").map(Number); return (new Date(y, m - 1, d).getDay() + 6) % 7; }; // 0 = segunda
  const mesDe = ds => ds.slice(0, 7);
  const addMes = (m, k) => { const [y, mo] = m.split("-").map(Number); const d = new Date(y, mo - 1 + k, 1); return d.getFullYear() + "-" + pad(d.getMonth() + 1); };
  const diasNoMes = m => { const [y, mo] = m.split("-").map(Number); return new Date(y, mo, 0).getDate(); };
  // semanas do mês (segunda a domingo); dias fora do mês = null
  function semanas(m) {
    const [y, mo] = m.split("-").map(Number), off = (new Date(y, mo - 1, 1).getDay() + 6) % 7, tot = diasNoMes(m), n = Math.ceil((off + tot) / 7), out = [];
    for (let w = 0; w < n; w++) { const s = []; for (let k = 0; k < 7; k++) { const d = w * 7 + k - off + 1; s.push(d >= 1 && d <= tot ? m + "-" + pad(d) : null); } out.push(s); }
    return out;
  }
  const docVazio = () => ({ dias: {} });
  const diaVazio = () => ({ sem: 0, f: { h1: [], h2: [], v1: [], v2: [] } });
  function diaDe(doc, ds) {
    const d = doc && doc.dias && doc.dias[ds];
    const o = diaVazio();
    if (!d) return o;
    o.sem = d.sem ? 1 : 0;
    FUNCS.forEach(f => { o.f[f.k] = ((d.f || {})[f.k] || []).map(a => ({ ...a })); });
    return o;
  }
  const temConteudo = d => !!d && (d.sem || FUNCS.some(f => (d.f[f.k] || []).length));

  // intervalo [ini, fim) em minutos; usa o horário da pessoa nessa função ou o horário padrão da função
  function intervalo(a, f, cfg) {
    const c = (cfg && cfg[f]) || {};
    const i = min(a.e || c.e), s = min(a.s || c.s);
    if (i == null || s == null) return null;
    return [i, s <= i ? s + 1440 : s];
  }
  const sobrepoe = (x, y) => !!x && !!y && x[0] < y[1] && y[0] < x[1];

  // Avisos de um dia. ctx = { pessoas:[...], docs:{STREAM,DARB}, cfg:{STREAM,DARB} }
  function avisosDia(ctx, ds, soOp) {
    const out = [], pes = id => (ctx.pessoas || []).find(p => p.id === id);
    const nome = id => (pes(id) || { nome: "(pessoa removida)" }).nome;
    const flat = [];
    OPS.forEach(op => {
      const d = diaDe(ctx.docs[op], ds);
      if (d.sem) return;
      FUNCS.forEach(f => {
        const ativos = d.f[f.k].filter(a => a.st !== "folga");
        if (!ativos.length) out.push({ tipo: "vazio", op, f: f.k, msg: f.nome + " sem responsável" });
        d.f[f.k].forEach(a => {
          if (a.st === "folga") return;
          flat.push({ op, f: f.k, a, iv: intervalo(a, f.k, (ctx.cfg || {})[op]) });
          const p = pes(a.p);
          if (!p) { out.push({ tipo: "pessoa", op, f: f.k, pid: a.p, msg: f.nome + ": pessoa não encontrada no cadastro" }); return; }
          if (a.st === "pendente") out.push({ tipo: "pendente", op, f: f.k, pid: p.id, msg: p.nome + " (" + f.nome + ") ainda não confirmado" });
          if (p.ativo === false) out.push({ tipo: "inativo", op, f: f.k, pid: p.id, msg: p.nome + " está desativado(a) no cadastro" });
          if (p.folga != null && p.folga >= 0 && p.folga === diaSem(ds) && a.st !== "troca") out.push({ tipo: "folga", op, f: f.k, pid: p.id, msg: p.nome + " escalado(a) na folga habitual (" + DS[p.folga] + ")" });
          if (Array.isArray(p.ops) && !p.ops.includes(op)) out.push({ tipo: "operacao", op, f: f.k, pid: p.id, msg: p.nome + " não está cadastrado(a) para " + op });
        });
      });
    });
    // conflitos de horário (mesma pessoa em mais de uma função no dia)
    for (let i = 0; i < flat.length; i++) for (let j = i + 1; j < flat.length; j++) {
      const A = flat[i], B = flat[j];
      if (A.a.p !== B.a.p || !A.a.p) continue;
      const mesmaOp = A.op === B.op;
      if (mesmaOp && A.f === B.f) continue; // duplicado na mesma função: não é conflito de horário
      let conflito = sobrepoe(A.iv, B.iv);
      if (!conflito && !mesmaOp && !A.iv && !B.iv && A.f === B.f) conflito = true; // mesma função nas duas operações, sem horário informado
      if (!conflito) continue;
      const n = nome(A.a.p);
      if (mesmaOp) out.push({ tipo: "incompativel", op: A.op, f: A.f, pid: A.a.p, msg: n + ": horários incompatíveis entre " + FNOME[A.f] + " e " + FNOME[B.f] });
      else {
        const m = n + ": conflito entre " + A.op + " (" + FNOME[A.f] + ") e " + B.op + " (" + FNOME[B.f] + ")";
        out.push({ tipo: "cruzado", op: A.op, f: A.f, pid: A.a.p, msg: m });
        out.push({ tipo: "cruzado", op: B.op, f: B.f, pid: B.a.p, msg: m });
      }
    }
    return soOp ? out.filter(x => x.op === soOp) : out;
  }

  // Resumo do mês de uma operação
  function resumo(ctx, op, m) {
    const por = {}, dias = {};
    const linha = id => por[id] || (por[id] = { id, dias: 0, atrib: 0, h1: 0, h2: 0, v1: 0, v2: 0, conflitos: 0, pendentes: 0 });
    let semCob = 0, conflitos = 0, pendentes = 0, avisos = 0;
    const lista = [];
    for (let n = 1; n <= diasNoMes(m); n++) {
      const ds = m + "-" + pad(n), d = diaDe(ctx.docs[op], ds);
      if (d.sem) continue;
      const vistos = new Set();
      FUNCS.forEach(f => d.f[f.k].forEach(a => {
        if (a.st === "folga" || !a.p) return;
        const r = linha(a.p); r.atrib++; r[f.k]++; vistos.add(a.p);
      }));
      vistos.forEach(id => { linha(id).dias++; });
      const av = avisosDia(ctx, ds, op);
      if (av.some(x => x.tipo === "vazio")) semCob++;
      av.forEach(x => {
        avisos++;
        if (["incompativel", "cruzado", "folga", "operacao", "inativo", "pessoa"].includes(x.tipo)) { conflitos++; if (x.pid) linha(x.pid).conflitos++; }
        if (x.tipo === "pendente") { pendentes++; if (x.pid) linha(x.pid).pendentes++; }
        lista.push({ ds, ...x });
      });
    }
    return { pessoas: por, semCobertura: semCob, conflitos, pendentes, avisos, lista };
  }

  // Cópia: pares {de, para}; devolve a prévia (nada é gravado aqui)
  function planoCopia(origemDoc, destinoDoc, pares) {
    return pares.filter(p => p.de && p.para && (origemDoc !== destinoDoc || p.de !== p.para)).map(p => {
      const o = diaDe(origemDoc, p.de), t = diaDe(destinoDoc, p.para);
      let acao;
      if (!temConteudo(o)) acao = "vazio";
      else if (!temConteudo(t)) acao = "criar";
      else if (JSON.stringify(o) === JSON.stringify(t)) acao = "igual";
      else acao = "substituir";
      return { ...p, acao };
    });
  }
  // Aplica o plano; só substitui dias existentes se substituir === true
  function aplicaCopia(origemDoc, destinoDoc, plano, substituir) {
    let criados = 0, substituidos = 0;
    plano.forEach(p => {
      if (p.acao === "criar" || (p.acao === "substituir" && substituir)) {
        destinoDoc.dias[p.para] = clone(diaDe(origemDoc, p.de));
        if (p.acao === "criar") criados++; else substituidos++;
      }
    });
    return { criados, substituidos };
  }
  // pares por dia da semana: semana de origem -> semanas de destino
  function paresSemana(semOrigem, semsDestino) {
    const out = [];
    semsDestino.forEach(sd => sd.forEach((ds, k) => { if (ds && semOrigem[k]) out.push({ de: semOrigem[k], para: ds }); }));
    return out;
  }
  const contraste = hex => { const n = parseInt(String(hex).replace("#", ""), 16) || 0, r = n >> 16, g = (n >> 8) & 255, b = n & 255; return (0.299 * r + 0.587 * g + 0.114 * b) > 160 ? "#111" : "#fff"; };

  return { OPS, FUNCS, FNOME, SITUACOES, CORES, DS, clone, min, diaSem, mesDe, addMes, diasNoMes, semanas, docVazio, diaVazio, diaDe, temConteudo, intervalo, sobrepoe, avisosDia, resumo, planoCopia, aplicaCopia, paresSemana, contraste };
})();
if (typeof module !== "undefined") module.exports = EscCore;
