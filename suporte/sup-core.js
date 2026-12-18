// Regras compartilhadas do suporte (usado pelo site do suporte e pela aba Suporte do site de custos)
const SupCore = (() => {
  const DEF = {
    disparos: ["07:00 – Vence hoje", "11:30 – Vence amanhã", "11:30 – Venceu ontem", "17:40 – Vence hoje", "19:30 – Venceu ontem"],
    resp: ["Diego", "Felipe", "Kaique", "Lígia", "Paulo"],
    tarefas: [
      "12:50 – Validação diária (base, vendas e indicações)",
      "13:30 – Acompanhar solicitações de conteúdo",
      "20:05 – Validação diária (base, vendas e indicações)",
      "21:00 – Acompanhar solicitações de conteúdo"
    ]
  };
  const TURNOS = [
    { ini: 9 * 60, fim: 16 * 60 + 40, chave: "manh", nome: "Turno manhã", faixa: "9h–16:40" },
    { ini: 16 * 60 + 40, fim: 23 * 60 + 30, chave: "noite", nome: "Turno noite", faixa: "16:40–23:30" }
  ];
  const ST = { aguardando: { t: "Aguardando", e: "⏳" }, andamento: { t: "Em andamento", e: "🔄" }, concluido: { t: "Concluído", e: "✅" }, problema: { t: "Com problema", e: "⚠️" } };

  const esc = s => { const d = document.createElement("div"); d.textContent = s ?? ""; return d.innerHTML; };
  const pad = n => String(n).padStart(2, "0");
  // "hoje" e "agora" sempre no horário de Brasília, mesmo se o aparelho estiver em outro fuso ou com a data errada
  const spParts = () => { const o = {}; new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).forEach(p => o[p.type] = p.value); return o; };
  const hojeStr = () => { const o = spParts(); return o.year + "-" + o.month + "-" + o.day; };
  const minAgora = () => { const o = spParts(); return +o.hour * 60 + +o.minute; };
  const hm2min = h => { const [a, b] = String(h).split(":").map(Number); return a * 60 + (b || 0); };
  const min2hm = m => pad(Math.floor(m / 60)) + ":" + pad(m % 60);
  const turnoDe = m => TURNOS.find(t => m >= t.ini && m < t.fim) || null;
  const horaDe = n => { const m = String(n).match(/^(\d{1,2})(?:[:h](\d{2}))?/); return m ? (+m[1]) * 60 + (+(m[2] || 0)) : null; };
  const semHora = n => String(n).replace(/^\d{1,2}(?:[:h]\d{2})?h?\s*[–-]\s*/, "");
  const curto = n => String(n).split(/\s+[–-]\s+/)[0];
  const porHora = (a, b) => (horaDe(a) ?? 9999) - (horaDe(b) ?? 9999);

  const disparos = cfg => [...(cfg?.disparos || DEF.disparos)].map(d => d === "10:15 – Vence amanhã" ? "11:30 – Vence amanhã" : d).sort(porHora);
  const RESP_ANTIGO = JSON.stringify(["Turno manhã (9h–16:40)", "Turno noite (16:40–23:30)"]);
  // lista padrão de responsáveis; quem ainda tem a lista antiga (só os turnos) passa a ver os nomes
  const resp = cfg => { const l = (cfg?.resp && JSON.stringify(cfg.resp) !== RESP_ANTIGO) ? [...cfg.resp] : [...DEF.resp]; if (!l.some(x => String(x).toLowerCase() === "paulo")) l.push("Paulo"); return l; };
  const tarefas = cfg => [...(cfg?.tarefas || DEF.tarefas)].sort(porHora);
  const parseDados = r => { try { const d = JSON.parse(r.dados || "[]"); return Array.isArray(d) ? d : []; } catch (e) { return []; } };

  // cada disparo tem 2 conferências: início (começou sem erro) e fim, 3h depois (100% da base)
  const FIM_ESPECIAL = { "07:00 – Vence hoje": 12 * 60 + 30, "11:30 – Vence amanhã": 16 * 60 }; // fins que não são +3h
  const txtIni = d => "Início do disparo " + d + " – começou sem erro";
  const txtFim = d => "Fim do disparo " + d + " – enviado a 100% da base";
  // tarefas do dia = 2 conferências por disparo + tarefas fixas
  function tarefasDoDia(cfg) {
    const out = [];
    disparos(cfg).forEach((d, i) => {
      const h = horaDe(d); if (h == null) return;
      const ini = Math.max(h, TURNOS[0].ini); // disparo antes do turno: confere no início do turno
      out.push({ min: ini, ord: ini + i * 0.01, hora: min2hm(ini), texto: txtIni(d) });
      const fim = FIM_ESPECIAL[d] != null ? FIM_ESPECIAL[d] : h + 180; // padrão: 3h depois; exceções abaixo
      out.push({ min: fim, ord: ini + i * 0.01 + 0.005, hora: min2hm(fim), texto: txtFim(d), fim: true }); // fim fica colado no início do mesmo disparo
    });
    tarefas(cfg).forEach(t => {
      const m = horaDe(t); if (m == null) return;
      out.push({ min: m, ord: m, hora: min2hm(m), texto: semHora(t) || t });
    });
    out.forEach(t => { const tu = turnoDe(t.min) || (t.min < TURNOS[0].ini ? TURNOS[0] : TURNOS[1]); t.turno = tu.nome; t.tk = tu.chave; });
    return out.sort((a, b) => a.ord - b.ord || a.min - b.min);
  }
  // id da tarefa marcada: dia + horário + texto (tarefas com o mesmo texto em turnos diferentes não se misturam)
  function ckId(dia, texto, hora) {
    const slug = texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
    return "ck-" + dia + "-" + String(hora || "").replace(":", "") + "-" + slug;
  }
  function statusTarefa(t, feito, dia) {
    if (feito) return { cls: "concluido", txt: "✅ Feita às " + feito.hora };
    const hj = hojeStr();
    if (dia < hj) return { cls: "problema", txt: "❌ Não feita" };
    if (dia === hj && minAgora() > t.min + 30) return { cls: "problema", txt: "⚠️ Atrasada" };
    return { cls: "", txt: "⏳ Pendente" };
  }
  // HTML dos dois cards de turno
  function htmlChecklist(cfg, checks, dia, interativo, reportes) {
    const lista = tarefasDoDia(cfg);
    return TURNOS.map(tu => {
      const ts = lista.filter(t => t.tk === tu.chave);
      const rows = ts.map(t => {
        const f = checks.find(c => c.id === ckId(dia, t.texto, t.hora) && c.data === dia);
        const st = statusTarefa(t, f, dia);
        const btn = interativo
          ? `<button type="button" class="ckbtn ${f ? "on" : ""}" data-ck="${encodeURIComponent(JSON.stringify({ texto: t.texto, hora: t.hora, turno: t.turno, fim: !!t.fim }))}" aria-label="${f ? "Desmarcar" : "Marcar como feita"}">${f ? "✓" : ""}</button>`
          : `<span class="ckbtn ${f ? "on" : ""}">${f ? "✓" : ""}</span>`;
        let extra = {}; try { extra = f ? JSON.parse(f.dados || "{}") : {}; } catch (e) {}
        const nr = f && extra.naoReceberam !== undefined && extra.naoReceberam !== "" ? `<div class="hint">📵 Não receberam: <b>${(+extra.naoReceberam).toLocaleString("pt-BR")}</b></div>` : "";
        const obs = (f && f.obs ? `<div class="hint">📝 ${esc(f.obs)}</div>` : "") + nr;
        return `<div class="ckrow">${btn}<div class="ckh">${t.hora}</div><div class="ckt">${esc(t.texto)}${obs}</div><span class="chip ${st.cls}">${st.txt}</span></div>`;
      }).join("") || '<div class="empty">Nenhuma tarefa neste turno.</div>';
      const feitas = ts.filter(t => checks.some(c => c.id === ckId(dia, t.texto, t.hora) && c.data === dia)).length;
      const pct = ts.length ? Math.round(feitas / ts.length * 100) : 0;
      const nRep = reportes ? reportes.filter(r => r.data === dia && hm2min(r.hora) >= tu.ini && hm2min(r.hora) < tu.fim).length : null;
      return `<div class="card"><div class="toolbar" style="margin-bottom:6px"><h2 style="margin:0">${tu.nome} <span class="hint">· ${tu.faixa}</span></h2><span class="hint"><b>${feitas}/${ts.length}</b> feitas</span></div>
        <div class="prog"><div style="width:${pct}%"></div></div>
        ${nRep != null ? `<div class="hint" style="margin:6px 0 2px">Reportes hora a hora no turno: <b>${nRep}</b></div>` : ""}
        ${rows}</div>`;
    }).join("");
  }
  // alerta: dentro do turno, mais de 1h (+10 min) sem reporte
  function semReporte(dia, diaSel) {
    if (diaSel !== hojeStr()) return null;
    const agora = minAgora(), t = turnoDe(agora); if (!t) return null;
    const noTurno = dia.map(i => hm2min(i.hora)).filter(m => m >= t.ini && m <= agora);
    if (!noTurno.length) return agora - t.ini > 15 ? agora - t.ini : null;
    const gap = agora - Math.max(...noTurno);
    return gap > 70 ? gap : null;
  }
  function atrasado(nome, st, diaSel) {
    if (diaSel !== hojeStr() || st !== "aguardando") return false;
    const h = horaDe(nome); if (h == null) return false;
    return minAgora() > h + 15;
  }
  // Preenche os elementos padrão do hora a hora (ids: sUlt, sUltN, sEnv, sFila, sFilaN, sAlert, sAlertN, supDisp, supFila, supEmpty, supList)
  function renderHora($, cfg, items, diaSel, opts) {
    opts = opts || {};
    const dia = items.filter(i => i.data === diaSel).sort((a, b) => a.hora.localeCompare(b.hora) || (a.criadoEm - b.criadoEm));
    const ult = dia[dia.length - 1];
    $("sUlt").textContent = ult ? ult.hora : "—";
    $("sUltN").textContent = ult ? [ult.responsavel, dia.length + " reporte(s) no dia"].filter(Boolean).join(" · ") : "Sem reportes";
    $("sEnv").textContent = ult ? ult.total.toLocaleString("pt-BR") : "—";
    $("sFila").textContent = ult ? ult.fila : "—";
    const fmax = dia.length ? Math.max(...dia.map(i => i.fila)) : 0;
    $("sFilaN").textContent = dia.length ? "Pico do dia: " + fmax : "";
    const nomes = [...new Set([...disparos(cfg), ...(ult ? ult.disp.map(d => d.nome) : [])])];
    const checks = opts.checks || [];
    const horaTarefa = {}; tarefasDoDia(cfg).forEach(t => horaTarefa[t.texto] = t.hora);
    const conferido = n => checks.find(c => c.data === diaSel && c.id === ckId(diaSel, txtIni(n), horaTarefa[txtIni(n)]));
    const finalizado = n => checks.find(c => c.data === diaSel && c.id === ckId(diaSel, txtFim(n), horaTarefa[txtFim(n)]));
    const probs = nomes.map(n => ({ nome: n, status: ult?.disp.find(x => x.nome === n)?.status || "aguardando" })).filter(d => d.status === "problema" || (atrasado(d.nome, d.status, diaSel) && !conferido(d.nome)));
    const sr = semReporte(dia, diaSel);
    const nAl = probs.length + (sr != null ? 1 : 0);
    $("sAlert").textContent = (ult || nAl) ? nAl : "—";
    $("sAlert").className = "val" + (nAl ? " up" : "");
    $("sAlertN").textContent = nAl ? [...(sr != null ? [dia.length ? `Sem reporte há ${sr} min` : "Nenhum reporte no turno ainda"] : []), ...probs.map(d => curto(d.nome) + (d.status === "problema" ? "" : " atrasado"))].join(", ") : (ult ? "Tudo certo" : "");
    $("supDisp").innerHTML = nomes.length ? `<table class="dtab">${nomes.map(n => {
      const d = ult?.disp.find(x => x.nome === n); const st = d?.status || "aguardando"; const ck = conferido(n); const at = atrasado(n, st, diaSel) && !ck;
      const fz = finalizado(n); let nr = ""; try { const x = fz ? JSON.parse(fz.dados || "{}") : {}; if (x.naoReceberam !== undefined && x.naoReceberam !== "") nr = " · " + (+x.naoReceberam).toLocaleString("pt-BR") + " não receberam"; } catch (e) {}
      const chip = at ? `<span class="chip problema">⚠️ Atrasado</span>`
        : fz ? `<span class="chip concluido">🏁 100% às ${esc(fz.hora)}${nr}</span>`
        : (st === "aguardando" && ck) ? `<span class="chip andamento">✅ Iniciou ok às ${esc(ck.hora)}</span>` : `<span class="chip ${st}">${ST[st].e} ${ST[st].t}</span>`;
      return `<tr><td>${esc(n)}</td><td>${chip}</td><td class="num">${d && d.qtd !== "" && d.qtd != null ? (+d.qtd).toLocaleString("pt-BR") : ""}</td></tr>`;
    }).join("")}</table>` : '<div class="empty">Nenhum disparo cadastrado.</div>';
    const fm = Math.max(fmax, 1);
    $("supFila").innerHTML = dia.length ? dia.map((i, ix) => `<div class="col ${ix === dia.length - 1 ? "cur" : ""}" title="${i.hora}: ${i.fila}"><div class="t">${i.fila}</div><div class="b" style="height:${i.fila / fm * 100}%"></div><div class="m">${i.hora.replace(":00", "h")}</div></div>`).join("") : '<div class="empty">Sem dados neste dia.</div>';
    $("supEmpty").style.display = dia.length ? "none" : "block";
    $("supList").innerHTML = [...dia].reverse().map(i => {
      const act = !opts.acoes ? "" : opts.confirm === i.id
        ? `<button data-sdel="${i.id}" style="color:var(--red)">Excluir?</button> <button data-snodel>Não</button>`
        : `<button data-scopy="${i.id}">Copiar</button> <button data-sedit="${i.id}">Editar</button> <button data-sask="${i.id}">✕</button>`;
      return `<div class="rep"><div class="h">${esc(i.hora)}<small>${esc(i.responsavel || "")}</small></div>
        <div><div class="chips">${i.disp.map(d => `<span class="chip ${esc(d.status)}" title="${esc(ST[d.status]?.t || "")}">${ST[d.status]?.e || ""} ${esc(curto(d.nome))}${d.qtd !== "" && d.qtd != null ? " · " + (+d.qtd).toLocaleString("pt-BR") : ""}</span>`).join("")}</div>
        <div class="meta">Enviados: <b>${i.total.toLocaleString("pt-BR")}</b> · Fila: <b>${i.fila}</b>${i.obs ? " · " + esc(i.obs) : ""}</div></div>
        <div class="actions">${act}</div></div>`;
    }).join("");
  }
  // ---------- VALIDAÇÃO ----------
  const slug = t => String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  const vId = e => "v-" + slug(e.base) + "-" + (e.id || ("l" + e.linha)) + "-" + slug(e.tipo);
  const VST = { corrigido: { t: "Corrigido na base", cls: "concluido" }, certo: { t: "Conferido – está certo", cls: "concluido" }, vendedor: { t: "Erro do vendedor", cls: "problema" } };
  function marcasMap(marks) { const m = {}; (marks || []).forEach(x => m[x.id] = x); return m; }
  function htmlBasesInfo(res) {
    if (!res) return "";
    const b = (res.bases || []).map(x => x.vazia ? `<span class="chip problema">${esc(x.nome)}: vazia</span>`
      : x.faltando.length ? `<span class="chip problema">${esc(x.nome)}: faltam colunas ${esc(x.faltando.join(", "))}</span>`
      : `<span class="chip">${esc(x.nome)}: ${x.linhas.toLocaleString("pt-BR")} linhas</span>`).join(" ");
    const quando = res.basesAlteradas ? `<div class="hint" style="margin-top:6px">Bases alteradas em <b>${esc(res.basesAlteradas)}</b> · cálculo de ${esc(res.calculadoEm || "")}.${res.desatualizado ? " <b>As bases mudaram: o cálculo novo sai em até 5 min (ou clique em Recalcular).</b>" : " Só recalcula quando as bases mudarem."}</div>` : "";
    const k = res.kommo;
    const kom = !k ? "" : !k.configurado ? `<div class="hint" style="margin-top:4px">Kommo: ainda não configurado (as bases vêm coladas na planilha).</div>`
      : `${(function () { const c = k.conferencia; if (!c) return `<div class="hint" style="margin-top:6px"><span class="chip andamento">Extração</span> sem conferência ainda (aparece na próxima puxada do Kommo)</div>`;
        return `<div class="hint" style="margin-top:6px"><span class="chip ${c.completa ? "concluido" : "problema"}">${c.completa ? "✔ Extração completa" : "✖ Extração incompleta"}</span> extraída em <b>${esc(c.quando)}</b> · ativos e vencidos${c.completa ? " 100% gravados" : ": " + esc(c.detalhe)}</div>${c.diag ? `<div class="hint" style="font-size:11px;opacity:.8">Gravado: ${esc(c.diag)}</div>` : ""}${c.colunasVazias ? `<div class="hint" style="color:var(--red)">⚠ Colunas sem nenhum valor vindo do Kommo — ${esc(c.colunasVazias)}. Campos vistos: ${esc(c.campos || "—")}</div>` : ""}`; })()}
      <div class="hint" style="margin-top:4px">Kommo: ${k.puxando ? "<b>puxando agora" + (k.andamento ? ": " + esc(k.andamento) : "") + "…</b>" : "última puxada " + esc(k.ultima || "—")} · extração automática às 6h, 13h e 19h${k.erro ? ` · <span style="color:var(--red)">erro: ${esc(k.erro)}</span>` : ""}</div>`;
    return `<div class="chips" style="margin-bottom:4px">${b}</div>${quando}${kom}`;
  }
  function filtrarErros(res, marks, f) {
    const mm = marcasMap(marks);
    const ms = res?.basesAlteradasMs || 0;
    return (res?.erros || []).map(e => {
      let marca = mm[vId(e)], reaberto = false;
      // "Corrigido" mas o erro continua aparecendo depois de as bases mudarem → volta a ficar pendente
      if (marca && marca.status === "corrigido" && ms && +marca.criadoEm && ms > +marca.criadoEm + 60000) { reaberto = true; marca = null; }
      return Object.assign({}, e, { vid: vId(e), marca: marca, reaberto: reaberto, marcaOriginal: mm[vId(e)] });
    }).filter(e =>
      (!f.nivel || e.nivel === f.nivel) && (!f.base || e.base === f.base) &&
      (!f.status || (f.status === "pend" ? !e.marca : !!e.marca)) &&
      (!f.vendedor || (e.vendedor || "(sem vendedor)") === f.vendedor) && (!f.tipo || e.tipo === f.tipo));
  }
  const mesAnt = m => { const [y, mo] = m.split("-").map(Number); if (!y) return ""; const d = new Date(y, mo - 2, 1); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); };
  // clientes tratados (um cliente conta uma vez só), por mês da marcação
  function tratadosPorMes(marks) {
    const vistos = new Set(), meses = {};
    (marks || []).forEach(m => {
      if (!m) return; let d = {}; try { d = typeof m.dados === "string" ? JSON.parse(m.dados) : (m.dados || {}); } catch (e) {}
      const k = (d.base || "") + "|" + (d.lead || m.id), mes = String(m.data || "").slice(0, 7);
      if (vistos.has(k)) return; vistos.add(k); meses[mes] = (meses[mes] || 0) + 1;
    });
    return { total: vistos.size, meses };
  }
  // Quem tratou: clientes tratados por responsável e por situação (sem justificativa). per = "mes" | "ant" | "tudo"
  function htmlTratadores(marks, per, mes) {
    const mesOk = per === "mes" ? mes : per === "ant" ? mesAnt(mes) : null;
    const por = {}, tot = new Set(), pontos = { n: 0 };
    (marks || []).forEach(m => {
      if (!m || (mesOk && String(m.data || "").slice(0, 7) !== mesOk)) return;
      let d = {}; try { d = typeof m.dados === "string" ? JSON.parse(m.dados) : (m.dados || {}); } catch (e) {}
      const k = (d.base || "") + "|" + (d.lead || m.id), r = m.responsavel || "(sem nome)", st = m.status || "certo";
      pontos.n++; tot.add(k);
      const o = por[r] || (por[r] = { total: new Set(), st: {} });
      o.total.add(k); (o.st[st] = o.st[st] || new Set()).add(k);
    });
    const sts = Object.keys(VST), linhas = Object.entries(por).sort((a, b) => b[1].total.size - a[1].total.size), mx = Math.max(1, ...linhas.map(l => l[1].total.size));
    const nm = x => String(x).toLocaleString("pt-BR");
    const opt = (v, t) => `<option value="${v}"${v === per ? " selected" : ""}>${t}</option>`;
    return `<div class="card" style="margin-bottom:12px"><div class="toolbar" style="margin-bottom:8px"><h2 style="margin:0">Quem tratou</h2><select id="vtPer" style="max-width:200px">${opt("mes", "Este mês")}${opt("ant", "Mês anterior")}${opt("tudo", "Acumulado")}</select></div>
      <div style="overflow-x:auto"><table><tr><th>Responsável</th><th>Clientes tratados</th>${sts.map(x => `<th>${esc(VST[x].t)}</th>`).join("")}</tr>
      ${linhas.map(([r, o]) => `<tr><td><b>${esc(r)}</b></td><td><div style="display:flex;align-items:center;gap:8px"><b>${nm(o.total.size)}</b><div class="bar-track" style="flex:1;min-width:60px"><div class="bar" style="width:${Math.max(3, o.total.size / mx * 100)}%"></div></div></div></td>${sts.map(x => `<td>${nm((o.st[x] || new Set()).size)}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${sts.length + 2}" class="empty">Ninguém tratou nada neste período.</td></tr>`}</table></div>
      <div class="hint" style="margin-top:6px">${nm(tot.size)} cliente${tot.size === 1 ? "" : "s"} no período (${nm(pontos.n)} ponto${pontos.n === 1 ? "" : "s"} tratados). Um cliente com vários pontos conta uma vez.</div></div>`;
  }
  function kpisValidacao(res, marks) {
    const all = filtrarErros(res, marks, {});
    const pend = all.filter(e => !e.marca);
    return { erros: pend.filter(e => e.nivel === "erro").length, alertas: pend.filter(e => e.nivel === "alerta").length,
      // Tratados = acumulado de TODOS os clientes já marcados (registro permanente, não zera na virada do mês nem some quando o erro é corrigido na base)
      tratados: tratadosPorMes(marks).total, tratadosMes: tratadosPorMes(marks).meses[String(res?.mes || "")] || 0,
      tratadosAnt: tratadosPorMes(marks).meses[mesAnt(String(res?.mes || ""))] || 0, total: all.length,
      vendErros: all.filter(e => e.marca?.status === "vendedor").length };
  }
  // Agrupa os pontos por lead: um lead com vários problemas aparece uma vez só
  const chaveLead = e => e.base + "|" + (e.id || ("l" + e.linha));
  function agruparLeads(lista) {
    const m = new Map();
    lista.forEach(e => { const k = chaveLead(e); if (!m.has(k)) m.set(k, []); m.get(k).push(e); });
    return [...m.values()];
  }
  function htmlListaValidacao(lista, interativo, limite) {
    const grupos = agruparLeads(lista), nL = grupos.length, nErro = grupos.filter(g => g.some(e => e.nivel === "erro")).length;
    const cont = `<div class="hint" style="padding:4px 0 10px"><b>${nL.toLocaleString("pt-BR")}</b> lead${nL === 1 ? "" : "s"} nesta lista${nL ? ` · ${nErro.toLocaleString("pt-BR")} com erro · ${(nL - nErro).toLocaleString("pt-BR")} só com alerta` : ""} <span style="opacity:.7">(${lista.length.toLocaleString("pt-BR")} ponto${lista.length === 1 ? "" : "s"})</span></div>`;
    if (!grupos.length) return cont + '<div class="empty">Nada para mostrar com esses filtros. 🎉</div>';
    const rows = grupos.slice(0, limite || 300).map(g => {
      const e = g[0], temErro = g.some(x => x.nivel === "erro"), todosTratados = g.every(x => x.marca);
      const btn = interativo ? `<button type="button" data-vt="${esc(e.vid)}">${todosTratados ? "Alterar" : "Tratar"}${g.length > 1 ? " tudo" : ""}</button>` : "";
      const linhas = g.map(x => {
        const m = x.marca, st = m ? VST[m.status] || { t: m.status, cls: "" } : null;
        return `<div class="hint" style="margin-top:3px"><span class="chip ${x.nivel === "erro" ? "problema" : "andamento"}" style="font-size:10px">${x.nivel === "erro" ? "Erro" : "Alerta"}</span> <b>${esc(x.tipo)}</b> — ${esc(x.detalhe)}
          ${x.reaberto ? ` <span class="chip problema" style="font-size:10px">↩ Reaberto</span>` : ""}
          ${m ? ` <span class="chip ${st.cls}" style="font-size:10px">${esc(st.t)}</span> ${esc(m.responsavel || "")} ${esc(m.data ? m.data.split("-").reverse().join("/") : "")} ${esc(m.hora || "")}${m.obs ? " · 📝 " + esc(m.obs) : ""}` : ""}</div>`;
      }).join("");
      const origens = [...new Set(g.map(x => x.origem + " " + x.data))].join(" · ");
      return `<div class="vrow">
        <div><span class="chip ${temErro ? "problema" : "andamento"}">${temErro ? "Erro" : "Alerta"}</span>${g.length > 1 ? `<div class="hint" style="margin-top:4px">${g.length} pontos</div>` : ""}</div>
        <div><b>${esc(e.cliente || "(sem nome)")}</b> <span class="hint">ID ${esc(e.id)}</span>
          <div class="hint">${esc(origens)} · ${esc(e.base)} (linha ${e.linha}) · Vendedor: <b>${esc(e.vendedor || "—")}</b></div>
          ${linhas}
        </div><div class="actions">${btn}</div></div>`;
    }).join("");
    const mais = grupos.length > (limite || 300) ? `<div class="hint" style="padding:8px 0">Mostrando ${limite || 300} de ${grupos.length} leads. Use os filtros para ver o resto.</div>` : "";
    return cont + rows + mais;
  }
  function htmlPorVendedor(res, marks) {
    const all = filtrarErros(res, marks, {}).filter(e => e.nivel === "erro" || e.marca?.status === "vendedor");
    const c = {}; all.forEach(e => { const k = e.vendedor || "(sem vendedor)"; c[k] = c[k] || { pend: 0, total: 0 }; c[k].total++; if (!e.marca) c[k].pend++; });
    const l = Object.entries(c).sort((a, b) => b[1].total - a[1].total);
    if (!l.length) return '<div class="empty">Nenhum erro.</div>';
    const mx = l[0][1].total;
    return l.map(([k, v]) => `<div class="bar-row"><div class="name">${esc(k)}</div><div class="bar-track"><div class="bar" style="width:${Math.max(3, v.total / mx * 100)}%"></div></div><div class="v">${v.total}${v.pend ? ` <span class="hint">(${v.pend} pend.)</span>` : ""}</div></div>`).join("");
  }
  // Auditoria e qualidade por vendedor (vendas do mês × vendas com erro de dados)
  function htmlQualidadeVendedor(res) {
    const v = res?.vendedores; if (!v) return "";
    const l = Object.entries(v).filter(([, x]) => x.vendas > 0).map(([k, x]) => ({ k, vendas: x.vendas, erro: x.comErro, q: Math.round((1 - x.comErro / x.vendas) * 100) })).sort((a, b) => b.vendas - a.vendas);
    if (!l.length) return "";
    return `<div class="card"><h2>Vendas e qualidade por vendedor (mês)</h2><table class="dtab"><tr><td class="hint">Vendedor</td><td class="hint num">Vendas</td><td class="hint num">Com erro</td><td class="hint num">Qualidade</td></tr>
      ${l.map(x => `<tr><td><b>${esc(x.k)}</b></td><td class="num">${x.vendas}</td><td class="num">${x.erro}</td><td class="num"><b>${x.q}%</b></td></tr>`).join("")}</table>
      <div class="hint" style="margin-top:8px">Qualidade = vendas do mês sem nenhum erro de cadastro (servidor, plano, telas, vencimento…).</div></div>`;
  }
  // Conciliação de clientes ativos + previsões
  function htmlAtivos(res) {
    const a = res?.ativos; if (!a) return "";
    const n = x => (+x || 0).toLocaleString("pt-BR");
    const mov = a.movimento || {};
    let h = `<div class="card"><h2>Clientes ativos – ${esc(a.base)}</h2><div class="kpis">
      <div class="card kpi"><div class="lbl">Ativos hoje</div><div class="val">${n(a.agora)}</div><div class="note">vencimento de hoje em diante</div></div>`;
    if (a.esperado != null) h += `<div class="card kpi"><div class="lbl">Esperado</div><div class="val">${n(a.esperado)}</div><div class="note">${n(a.inicioMes)} início + ${n(a.vendasMes)} vendas − ${n(a.naoRenovaram)} não renovaram</div></div>
      <div class="card kpi"><div class="lbl">Diferença</div><div class="val ${Math.abs(a.diferenca) > 20 ? "up" : ""}">${a.diferenca > 0 ? "+" : ""}${n(a.diferenca)}</div><div class="note">${a.diferenca === 0 ? "bate certinho" : "ativos hoje − esperado"}</div></div>`;
    h += `<div class="card kpi"><div class="lbl">Previsão fim do mês</div><div class="val">${n(a.previstoFimMes)}</div><div class="note">estimativa · renovação ${a.taxaRenovacao}% · ${a.diasRestantes} dia(s) restantes</div></div></div>`;
    if (mov.porBase && Object.keys(mov.porBase).length) h += `<div class="hint" style="margin-top:8px">Desde ${esc(mov.refInicio.split("-").reverse().join("/"))} (foto de referência): ${Object.entries(mov.porBase).map(([b, x]) => `<b>${esc(b)}</b>: ${n(x.entradas)} entraram (${n(x.reconquistas)} reconquistas) · ${n(x.saidas)} saíram`).join(" &nbsp;|&nbsp; ")}${mov.variacaoDia != null ? ` · variação vs ontem: <b>${mov.variacaoDia > 0 ? "+" : ""}${n(mov.variacaoDia)}</b>` : ""}.</div>`;
    else h += `<div class="hint" style="margin-top:8px">A foto de referência é a de ${mov.refInicio ? esc(mov.refInicio.split("-").reverse().join("/")) : "hoje"} (base manual). A comparação de entradas e saídas, separada por base, aparece a partir do próximo dia.${mov.movimentoErro ? " " + esc(mov.movimentoErro) : ""}</div>`;
    if (a.esperado != null && Math.abs(a.diferenca) > 20) h += `<div class="hint">Diferença acima de 20: conferir cadastros sem data de vencimento, vendas sem data de cadastro ou clientes tabulados na etapa errada.</div>`;
    return h + `</div>`;
  }
  // ---------- CRÉDITO ----------
  const LIMITE = 450;
  // saldo = último "saldo informado" + recargas depois dele − consumo desde a data dele
  function infoSaldo(recargas) {
    const l = [...(recargas || [])].sort((a, b) => (a.data + (a.criadoEm || 0)).localeCompare(b.data + (b.criadoEm || 0)));
    const ultSaldo = [...l].reverse().find(r => r.status === "saldo");
    // "saldo agora" (lido no painel, já sem o consumo do dia) conta o consumo a partir do dia seguinte; "início do dia" conta do próprio dia
    const prox = d => new Date(Date.parse(d + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);
    const desde = ultSaldo ? (ultSaldo.dados === "agora" ? prox(ultSaldo.data) : ultSaldo.data) : null;
    const recargasDepois = l.filter(r => r.status === "recarga" && (!ultSaldo || r.data > ultSaldo.data || (r.data === ultSaldo.data && (+r.criadoEm || 0) > (+ultSaldo.criadoEm || 0))));
    return { ultSaldo, desde, somaRecargas: recargasDepois.reduce((s, r) => s + (+r.total || 0), 0) };
  }
  function calcSaldo(recargas, res) {
    const inf = infoSaldo(recargas);
    if (!inf.ultSaldo || !res || res.consumoDesde == null || res.desde !== inf.desde) return null;
    return (+inf.ultSaldo.total || 0) + inf.somaRecargas - res.consumoDesde;
  }
  // Saldo por operação: o "saldo informado" e cada recarga guardam quanto é da Motiva (campo fila); o resto é da Darb Oficial.
  const BASE_DARB = "Base Darb Oficial", BASE_MOT = "Base Motiva";
  function saldoPorOperacao(recargas, res) {
    const inf = infoSaldo(recargas), u = inf.ultSaldo;
    if (!u || u.hora !== "div" || !res || !res.consumoDesdeBase || res.desde !== inf.desde) return null;
    const l = [...(recargas || [])].sort((a, b) => (a.data + (a.criadoEm || 0)).localeCompare(b.data + (b.criadoEm || 0)));
    const dep = l.filter(r => r.status === "recarga" && (r.data > u.data || (r.data === u.data && (+r.criadoEm || 0) > (+u.criadoEm || 0))));
    const mot0 = +u.fila || 0, darb0 = (+u.total || 0) - mot0;
    const motR = dep.reduce((a, r) => a + (+r.fila || 0), 0), darbR = dep.reduce((a, r) => a + (+r.total || 0) - (+r.fila || 0), 0);
    const cb = res.consumoDesdeBase;
    return { darb: darb0 + darbR - (cb[BASE_DARB] || 0), motiva: mot0 + motR - (cb[BASE_MOT] || 0) };
  }
  // média diária: últimos 7 dias fechados (sem hoje); se não houver dados, a média do mês
  function mediaDia(c, res) {
    const pd = c.porDia || {}, vals = [];
    for (let i = 1; i <= 7; i++) { const d = new Date(Date.parse(res.hoje + "T12:00:00Z") - i * 86400000).toISOString().slice(0, 10); if (d.slice(0, 7) === res.mes) vals.push(pd[d] || 0); }
    if (vals.length >= 3) return vals.reduce((a, b) => a + b, 0) / vals.length;
    return c.total / Math.max(1, +res.hoje.slice(8, 10));
  }
  function prevCred(saldo, c, res) {
    const media = mediaDia(c, res);
    if (saldo == null || media <= 0) return "—";
    if (saldo <= LIMITE) return "já no limite";
    const d = Math.floor((saldo - LIMITE) / media);
    const quando = new Date(Date.parse(res.hoje + "T12:00:00Z") + d * 86400000).toISOString().slice(5, 10).split("-").reverse().join("/");
    return d + " dia(s) · até " + quando;
  }
  function htmlCredito(res, recargas, owner, semAtivos) {
    const c = res?.consumo; if (!c) return '<div class="empty">Buscando o último cálculo das bases…</div>';
    const saldo = calcSaldo(recargas, res), inf = infoSaldo(recargas);
    const alerta = saldo != null && saldo <= LIMITE;
    const mesNome = new Date(res.mes + "-15").toLocaleDateString("pt-BR", { month: "long" });
    const k = (lbl, val, note, cls) => `<div class="card kpi"><div class="lbl">${lbl}</div><div class="val ${cls || ""}">${val}</div><div class="note">${note || ""}</div></div>`;
    const n = x => (+x || 0).toLocaleString("pt-BR");
    let html = res.basesAlteradas ? `<div class="hint" style="margin-bottom:10px">Bases de ${esc(res.basesAlteradas)} · cálculo de ${esc(res.calculadoEm || "")}${res.desatualizado ? " · <b>atualizando (até 5 min)</b>" : ""}</div>` : "";
    if (!semAtivos) html += htmlAtivos(res);
    html += alerta ? `<div class="banner" style="display:block">⚠️ Saldo de créditos em <b>${n(saldo)}</b>, abaixo do limite de ${LIMITE}. Pedir recarga.</div>` : "";
    html += `<div class="kpis">
      ${k("Consumo em " + mesNome, n(c.total), (res.basesAlteradas ? "bases de " + res.basesAlteradas : "créditos até " + res.hoje.split("-").reverse().slice(0, 2).join("/")))}
      ${k("Vendas", n(c.vendas), n(c.linhasVendas) + " cliente(s)")}
      ${k("Renovações", n(c.renovacoes), n(c.linhasRenovacoes) + " cliente(s)")}
      ${k("Previsão do crédito", prevCred(saldo, c, res), "dias até chegar em " + LIMITE)}
      ${k("Saldo estimado", saldo == null ? "—" : n(saldo), saldo == null ? (owner ? "Informe o saldo atual abaixo" : "Saldo ainda não informado") : "informado em " + inf.ultSaldo.data.split("-").reverse().join("/") + " (" + n(inf.ultSaldo.total) + ") · limite " + LIMITE, alerta ? "up" : "")}
      ${(() => { const sp = saldoPorOperacao(recargas, res); if (sp) return k("Saldo Darb Oficial", n(sp.darb), "estimado · já descontado o consumo", sp.darb <= LIMITE ? "up" : "") + k("Saldo Motiva", n(sp.motiva), "estimado · já descontado o consumo", sp.motiva < 0 ? "up" : ""); return saldo == null ? "" : k("Saldo por operação", "—", owner ? "Informe o saldo de agora dividindo Darb e Motiva" : "Divisão ainda não informada"); })()}
      ${k("Média por dia", n(Math.round(mediaDia(c, res))), "últimos 7 dias fechados")}
      ${k("Recargas no mês", n((recargas || []).filter(r => r.status === "recarga" && String(r.data || "").slice(0, 7) === res.mes).reduce((a, r) => a + (+r.total || 0), 0)), "créditos comprados em " + mesNome)}
    </div>${owner ? `<div style="margin:6px 0 12px"><button class="primary" id="crSaldo">Informar saldo de agora</button> <span class="hint">Leia o saldo no painel e informe. O site desconta o consumo daí em diante e avisa quando chegar perto de ${LIMITE}.</span></div>` : ""}`;
    // Créditos a mais = média de (telas × meses do plano) por cliente ativo − 1. Não depende do volume de vendas.
    const linhasMais = Object.entries(c.detalheBase || {}).map(([nm, d]) => {
      const q = d.ativosN || 0; if (!q) return "";
      const peso = d.pesoAtivos / q;
      return `<tr><td><b>${esc(nm)}</b></td><td class="num">${n(q)}</td><td class="num">${(d.telasAtivos / q).toFixed(2).replace(".", ",")}</td><td class="num">${(d.mesesAtivos / q).toFixed(2).replace(".", ",")}</td><td class="num">${peso.toFixed(2).replace(".", ",")}</td><td class="num"><b>${((peso - 1) * 100).toFixed(0)}%</b></td></tr>`;
    }).join("");
    if (linhasMais) html += `<div class="card"><h2>Créditos a mais sobre os clientes ativos</h2><table class="dtab"><tr><td class="hint">Base</td><td class="hint num">Ativos hoje</td><td class="hint num">Telas (média)</td><td class="hint num">Meses do plano (média)</td><td class="hint num">Crédito por cliente</td><td class="hint num">A mais</td></tr>${linhasMais}</table><div class="hint" style="margin-top:6px">Para cada cliente ativo: telas × meses do plano. "A mais" = média disso − 1. Só depende de telas e planos acima de mensal, não de vendas. É o valor para o campo "Créditos a mais" da calculadora.</div></div>`;
    const bars = obj => { const e = Object.entries(obj || {}).sort((a, b) => b[1] - a[1]); const mx = e.length ? e[0][1] : 1;
      return e.map(([k2, v]) => `<div class="bar-row"><div class="name" title="${esc(k2)}">${esc(k2)}</div><div class="bar-track"><div class="bar" style="width:${Math.max(2, v / mx * 100)}%"></div></div><div class="v">${n(v)}</div></div>`).join("") || '<div class="empty">Sem consumo.</div>'; };
    html += `<div class="grid2"><div class="card"><h2>Consumo por servidor</h2>${bars(c.porServidor)}</div><div class="card"><h2>Consumo por base</h2>${c.detalheBase ? `<table class="dtab"><tr><td class="hint">Base</td><td class="hint num">Vendas</td><td class="hint num">Renovações</td><td class="hint num">Total</td></tr>${Object.entries(c.detalheBase).map(([nm, d]) => `<tr><td><b>${esc(nm)}</b></td><td class="num">${n(d.vendas)}<div class="hint">${n(d.clientesVendas)} cli.</div></td><td class="num">${n(d.renovacoes)}<div class="hint">${n(d.clientesRenovacoes)} cli.</div></td><td class="num"><b>${n(d.vendas + d.renovacoes)}</b></td></tr>`).join("")}<tr><td><b>Total</b></td><td class="num"><b>${n(c.vendas)}</b></td><td class="num"><b>${n(c.renovacoes)}</b></td><td class="num"><b>${n(c.total)}</b></td></tr></table>` : bars(c.porBase)}
      <div class="hint" style="margin-top:10px">Cada cliente vale telas × meses do plano. Telas ou plano vazio contam como 1. Duplicados ficam de fora.</div></div></div>`;
    const pdb = c.porDiaBase || null, dd = d => d.split("-").reverse().slice(0, 2).join("/");
    const dias = Object.keys(c.porDia || {}).sort((a, b) => b.localeCompare(a));
    const cel = (d, b) => pdb ? n((pdb[d] || {})[b] || 0) : "—";
    html += `<div class="card"><h2>Consumo por dia (${esc(mesNome)})</h2>${dias.length ? `<div style="max-height:40vh;overflow-y:auto"><table class="dtab"><tr><td class="hint">Dia</td><td class="hint num">Darb Oficial</td><td class="hint num">Motiva</td><td class="hint num">Total</td></tr>${dias.map(d => `<tr><td>${esc(d.split("-").reverse().join("/"))}${d === res.hoje ? ' <span class="hint">(hoje, parcial)</span>' : ""}</td><td class="num">${cel(d, BASE_DARB)}</td><td class="num">${cel(d, BASE_MOT)}</td><td class="num"><b>${n(c.porDia[d])}</b></td></tr>`).join("")}</table></div>` : '<div class="empty">Sem consumo registrado no mês.</div>'}<div class="hint" style="margin-top:6px">Vendas pela data de cadastro e renovações pela data de renovação, cada uma vale telas × meses do plano.</div></div>`;
    // Previsão por operação: clientes que vencem em cada dia (telas × meses) × taxa de renovação fechada (até ontem) + média de vendas
    {
      const pv = res.previsao || null, day = k => new Date(Date.parse(res.hoje + "T12:00:00Z") + k * 86400000), isoD = k => day(k).toISOString().slice(0, 10);
      const mediaVendas = b => { if (!pv) return 0; const v = []; for (let k = 1; k <= 7; k++) { const d = isoD(-k); if (d.slice(0, 7) === res.mes) v.push(((pv.vendasDia || {})[d] || {})[b] || 0); }
        return v.length >= 3 ? v.reduce((a, x) => a + x, 0) / v.length : (v.length ? v.reduce((a, x) => a + x, 0) / v.length : 0); };
      const vM = { D: mediaVendas(BASE_DARB), M: mediaVendas(BASE_MOT) };
      const taxa = b => pv && pv.taxa && pv.taxa[b] != null ? pv.taxa[b] / 100 : 1;
      const fc = (b, k, m) => { const o = (((pv || {}).venc || {})[b] || {})[isoD(k)] || { cred: 0, n: 0 }; return { ren: o.cred * taxa(b), n: o.n, tot: o.cred * taxa(b) + m }; };
      const mTotalAntigo = mediaDia(c, res), sp = saldoPorOperacao(recargas, res);
      const n0 = x => n(Math.round(x));
      let corpo = "";
      if (pv) {
        const linhas = []; for (let k = 1; k <= 7; k++) { const a = fc(BASE_DARB, k, vM.D), m = fc(BASE_MOT, k, vM.M), wd = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][day(k).getUTCDay()];
          linhas.push(`<tr><td>${dd(isoD(k))} <span class="hint">${wd}</span></td><td class="num">${n0(a.tot)}</td><td class="num">${n0(m.tot)}</td><td class="num"><b>${n0(a.tot + m.tot)}</b></td></tr>`); }
        const soma = b => { let t = 0, nn = 0; for (let k = 1; k <= 7; k++) { const o = fc(b, k, b === BASE_DARB ? vM.D : vM.M); t += o.tot; nn += o.n; } return { t, nn }; };
        const sD = soma(BASE_DARB), sM = soma(BASE_MOT);
        // até quando dura: soma o consumo previsto dia a dia (até 60 dias) até passar do saldo
        const dura = (saldoOp, b, m) => { if (saldoOp == null) return "—"; if (saldoOp <= 0) return "já zerou"; let acc = 0; for (let k = 1; k <= 60; k++) { acc += fc(b, k, m).tot; if (acc > saldoOp) return (k - 1) + " dia(s) · até " + dd(isoD(k - 1)); } return "mais de 60 dias"; };
        const duraT = saldo == null ? "—" : (() => { let acc = 0; for (let k = 1; k <= 60; k++) { acc += fc(BASE_DARB, k, vM.D).tot + fc(BASE_MOT, k, vM.M).tot; if (acc > saldo) return (k - 1) + " dia(s) · até " + dd(isoD(k - 1)); } return "mais de 60 dias"; })();
        corpo = `<table class="dtab"><tr><td class="hint">Dia</td><td class="hint num">Darb Oficial</td><td class="hint num">Motiva</td><td class="hint num">Total</td></tr>${linhas.join("")}
          <tr><td><b>7 dias</b></td><td class="num"><b>${n0(sD.t)}</b></td><td class="num"><b>${n0(sM.t)}</b></td><td class="num"><b>${n0(sD.t + sM.t)}</b></td></tr>
          <tr><td class="hint">Saldo estimado</td><td class="num">${sp ? n(sp.darb) : "—"}</td><td class="num">${sp ? n(sp.motiva) : "—"}</td><td class="num">${saldo == null ? "—" : n(saldo)}</td></tr>
          <tr><td class="hint">Dura até zerar</td><td class="num">${sp ? dura(sp.darb, BASE_DARB, vM.D) : "—"}</td><td class="num">${sp ? dura(sp.motiva, BASE_MOT, vM.M) : "—"}</td><td class="num">${duraT}</td></tr></table>
          <div class="hint" style="margin-top:6px">Cálculo: clientes que vencem no dia (telas × meses do plano) × taxa de renovação fechada até ontem (Darb ${(taxa(BASE_DARB) * 100).toFixed(1).replace(".", ",")}% · Motiva ${(taxa(BASE_MOT) * 100).toFixed(1).replace(".", ",")}%) + média diária de vendas (Darb ${n0(vM.D)} · Motiva ${n0(vM.M)} créditos).${sp ? "" : " Para ver saldo e duração por operação, informe o saldo de agora dividindo Darb e Motiva."}</div>`;
      } else {
        const linhas = []; for (let k = 1; k <= 7; k++) linhas.push(`<tr><td>${dd(isoD(k))}</td><td class="num">—</td><td class="num">—</td><td class="num"><b>${n0(mTotalAntigo)}</b></td></tr>`);
        corpo = `<table class="dtab"><tr><td class="hint">Dia</td><td class="hint num">Darb Oficial</td><td class="hint num">Motiva</td><td class="hint num">Total</td></tr>${linhas.join("")}</table><div class="hint" style="margin-top:6px">Previsão provisória (média dos últimos dias). A previsão por vencimentos aparece depois que o cálculo novo chegar: clique em Recalcular.</div>`;
      }
      html += `<div class="card"><h2>Previsão de consumo por operação</h2>${corpo}</div>`;
    }
    const lst = [...(recargas || [])].sort((a, b) => (b.data + (b.criadoEm || 0)).localeCompare(a.data + (a.criadoEm || 0)));
    html += `<div class="card"><div class="toolbar"><h2 style="margin:0">Recargas e saldo informado</h2>${owner ? '<button class="primary" id="crAdd">+ Registrar</button>' : ""}</div>
      ${lst.length ? lst.map(r => `<div class="rep" style="grid-template-columns:90px 1fr auto"><div class="h">${esc(r.data.split("-").reverse().join("/"))}</div>
        <div><span class="chip ${r.status === "saldo" ? "andamento" : "concluido"}">${r.status === "saldo" ? (r.dados === "agora" ? "Saldo do painel" : "Saldo no início do dia") : "Recarga"}</span> <b>${r.status === "saldo" ? "" : "+"}${n(r.total)}</b> créditos${r.hora === "div" ? ` <span class="hint">· Darb ${n((+r.total || 0) - (+r.fila || 0))} · Motiva ${n(+r.fila || 0)}</span>` : ""}${r.obs ? `<div class="meta">${esc(r.obs)}</div>` : ""}</div>
        <div class="actions">${owner ? `<button data-cred="${esc(r.id)}">Editar</button> <button data-crdel="${esc(r.id)}">✕</button>` : ""}</div></div>`).join("") : '<div class="empty">Nenhuma recarga registrada.</div>'}</div>`;
    return html;
  }

  // ---------- DASHBOARD (aba só do dono) ----------
  const ultMeses = (mes, k) => { const [y, m] = mes.split("-").map(Number), l = []; for (let i = k - 1; i >= 0; i--) { const d = new Date(y, m - 1 - i, 1); l.push(d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0")); } return l; };
  const mesCurto = m => { const [y, mm] = m.split("-"); return new Date(+y, +mm - 1, 1).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "") + "/" + y.slice(2); };
  // ---------- ATIVOS POR DIA (Darb Oficial) ----------
  // Histórico de 01/12 a 09/12 copiado da planilha do Pedro (referência). d=data, ini=ativos total, vc=clientes a vencer (mês), fim=ativos 23h59,
  // vh=vence hoje, rh=renovados hoje, nr=vencia hoje e não renovou, rm=renovados no mês, vm=vencidos no mês. Daqui para frente o sistema guarda sozinho.
  const ATIVOS_PLANILHA = [
    { d: "2026-12-01", ini: 6362, vc: 5839, fim: 6362, vh: 63, rh: 168, nr: 114, rm: 173, vm: 0 },
    { d: "2026-12-02", ini: 6362, vc: 5614, fim: 6402, vh: 116, rh: 197, nr: 128, rm: 380, vm: 46 },
    { d: "2026-12-03", ini: 6402, vc: 5474, fim: 6433, vh: 110, rh: 129, nr: 82, rm: 516, vm: 58 },
    { d: "2026-12-04", ini: 6433, vc: 5301, fim: 6467, vh: 98, rh: 172, nr: 134, rm: 686, vm: 87 },
    { d: "2026-12-05", ini: 6467, vc: 5079, fim: 6518, vh: 127, rh: 197, nr: 146, rm: 892, vm: 115 },
    { d: "2026-12-06", ini: 6518, vc: 4868, fim: 6563, vh: 244, rh: 190, nr: 119, rm: 1080, vm: 144 },
    { d: "2026-12-07", ini: 6563, vc: 4592, fim: 6587, vh: 169, rh: 240, nr: 161, rm: 1323, vm: 176 },
    { d: "2026-12-08", ini: 6587, vc: 4388, fim: 6623, vh: 166, rh: 178, nr: 112, rm: 1503, vm: 208 },
    { d: "2026-12-09", ini: 6623, vc: 4168, fim: 6641, vh: 129, rh: 190, nr: 130, rm: 1695, vm: 254 },
    { d: "2026-12-10", ini: 6641, vh: 144 }
  ];
  function htmlAtivosDia(c) {
    const res = c.res, a = res.ativos || {}, n = x => (+x || 0).toLocaleString("pt-BR");
    const k = (l, v, note, cls) => `<div class="card kpi"><div class="lbl">${l}</div><div class="val ${cls || ""}">${v}</div><div class="note">${note || ""}</div></div>`;
    const dd = x => x.split("-").reverse().slice(0, 2).join("/"), pc = (r, v) => (r + v) ? (r / (r + v) * 100).toFixed(1).replace(".", ",") + "%" : "—";
    const reg = res.ativosDia || {}, det = a.porBaseDet || {}, hoje = res.hoje;
    const cel = v => v == null ? "—" : n(v);
    const th = t => `<td class="hint">${t}</td>`;
    // monta as linhas de uma base: histórico da planilha (só Darb) + dias guardados pelo sistema + hoje ao vivo
    const tabela = (base, seed) => {
      const R = {};
      (seed || []).forEach(r => R[r.d] = Object.assign({}, r));
      Object.keys(reg).forEach(d => {
        const g = reg[d] || {}, r = R[d] = R[d] || { d: d };
        if (g.vh && g.vh[base] != null && r.vh == null) r.vh = g.vh[base];
        if (g.vc && g.vc[base] != null && r.vc == null) r.vc = g.vc[base];
        if (g.fim && g.fim[base] != null && r.fim == null) { r.fim = g.fim[base]; r.rh = g.rh[base]; r.rm = g.rm[base]; r.vm = g.vm[base]; r.sis = true; }
      });
      const dt = det[base] || (base === "Base Darb Oficial" ? { agora: a.agora, renovados: a.renovados, naoRenovaram: a.naoRenovaram } : null);
      if (dt) { const r = R[hoje] = R[hoje] || { d: hoje }; r.vivo = true; r.agora = dt.agora; r.rm = dt.renovados; r.vm = dt.naoRenovaram; if (r.vh == null) r.vh = dt.vh; if (r.vc == null) r.vc = dt.vc; }
      const ds = Object.keys(R).sort();
      ds.forEach((d, i) => { const r = R[d], pr = i ? R[ds[i - 1]] : null; if (r.ini == null && pr && pr.fim != null) r.ini = pr.fim; });
      if (!ds.length) return '<div class="hint">Ainda sem dias guardados para esta base. O primeiro fechamento sai amanhã às 6h30.</div>';
      const mes = (hoje || "").slice(0, 7);
      const vdb = ((res.serie || {}).vendasDiaBase || {})[base] || {}, vendasDe = d => d.slice(0, 7) === mes ? (vdb[d] || 0) : null;
      const fechados = ds.filter(d => d.slice(0, 7) === mes && R[d].fim != null && R[d].ini != null);
      const totSaldo = fechados.reduce((t, d) => t + (R[d].fim - R[d].ini), 0);
      const totVendas = fechados.reduce((t, d) => t + (vendasDe(d) || 0), 0);
      const linhaTotal = fechados.length ? `<tr style="border-top:2px solid var(--line,#2a2f3a);border-bottom:2px solid var(--line,#2a2f3a)"><td><b>Total do mês</b><div class="det">${fechados.length} dias fechados</div></td><td></td><td></td><td></td><td><b>${totSaldo > 0 ? "+" : ""}${n(totSaldo)}</b></td><td><b>${n(totVendas)}</b></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>` : "";
      const corpo = linhaTotal + ds.slice().reverse().map(d => {
        const r = R[d], saldo = r.fim != null && r.ini != null ? r.fim - r.ini : null;
        return `<tr${r.vivo ? ' style="background:var(--accent-soft)"' : ""}><td><b>${dd(d)}</b>${r.vivo ? '<div class="det">hoje (ao vivo)</div>' : r.sis ? '<div class="det">sistema</div>' : ""}</td><td>${cel(r.ini)}</td><td>${cel(r.vc)}</td><td>${r.fim != null ? n(r.fim) : (r.agora != null ? n(r.agora) + '<div class="det">agora</div>' : "—")}</td><td>${saldo == null ? "—" : (saldo > 0 ? "+" : "") + n(saldo)}</td><td>${cel(vendasDe(d))}</td><td>${cel(r.vh)}</td><td>${cel(r.rh)}</td><td>${cel(r.nr)}</td><td>${cel(r.rm)}</td><td>${cel(r.vm)}</td><td><b>${r.rm != null && r.vm != null ? pc(r.rm, r.vm) : "—"}</b></td></tr>`;
      }).join("");
      return `<div style="max-height:60vh;overflow:auto"><table class="dtab"><tr>${th("Data")}${th("Ativos total")}${th("A vencer (mês)")}${th("Ativos 23h59")}${th("Saldo do dia")}${th("Vendas")}${th("Vence hoje")}${th("Renovados hoje")}${th("Vencia e não renovou")}${th("Renovados no mês")}${th("Vencidos no mês")}${th("% renovação")}</tr>${corpo}</table></div>`;
    };
    const dif = (a.inicioMes != null) ? a.inicioMes - ATIVOS_PLANILHA[0].ini : null;
    // Perda líquida: clientes que venceram neste mês e continuam vencidos (quem voltou já não conta), dividida pelos dias já passados.
    const diasMes = Math.max(1, (+String(hoje || "").slice(8, 10) || 1) - 1), perdaDia = v => v == null ? 0 : Math.round(v / diasMes);
    const TICKET = 29.69, brlv = x => "R$ " + Math.round(x).toLocaleString("pt-BR");
    const bases = Object.keys(det).length ? Object.keys(det) : ["Base Darb Oficial", "Base Motiva"];
    return `<div class="kpis">${k("Início do mês (planilha)", n(ATIVOS_PLANILHA[0].ini), "Darb Oficial, dia 01/12")}${k("Início do mês (sistema)", a.inicioMes != null ? n(a.inicioMes) : "—", (a.origemInicio || "") + (dif ? " · diferença " + (dif > 0 ? "+" : "") + n(dif) : ""), dif ? "up" : "")}${k("Ativos agora", n(a.agora), "Darb · total das duas bases " + n(a.total))}${k("Renovação do mês", a.taxaRenovacao != null ? String(a.taxaRenovacao).replace(".", ",") + "%" : "—", n(a.renovados) + " renovados · " + n(a.naoRenovaram) + " vencidos")}${k("Perdendo por dia (média do mês)", n(perdaDia(a.naoRenovaram)) + " clientes", n(a.naoRenovaram) + " vencidos que não voltaram ÷ " + diasMes + " dias · Motiva: " + n(perdaDia((det["Base Motiva"] || {}).naoRenovaram)) + " por dia" + (c.valores ? " · ≈ " + brlv(perdaDia(a.naoRenovaram) * TICKET) + "/mês de faturamento a menos por dia (Darb)" : ""), "up")}${k("Previsão fim do mês", n(a.previstoFimMes), "ativos, Darb Oficial")}</div>
      ${dif ? `<div class="card" style="border-color:var(--danger,#c0392b)"><b>Atenção:</b> o início do mês do sistema (${n(a.inicioMes)}) não bate com o da planilha (${n(ATIVOS_PLANILHA[0].ini)}). Diferença de ${n(Math.abs(dif))} clientes. Em conferência com o fechamento guardado pelo sistema.</div>` : ""}
      ${bases.map(b => `<div class="card"><h2>${esc(b)} · dia a dia</h2>${tabela(b, b === "Base Darb Oficial" ? ATIVOS_PLANILHA : null)}</div>`).join("")}
      <div class="hint">Dias até 10/12 (Darb): copiados da planilha. Dias novos ("sistema"): o sistema roda todo dia às 6h30, antes de alguém renovar, grava o "Vence hoje" e fecha o dia anterior (renovados e vencidos do mês até ontem, ativos com vencimento a partir de ontem). "Vencia e não renovou" ainda não é calculado pelo sistema. Motiva: sem histórico antes do primeiro fechamento.</div>`;
  }
  function htmlDashboard(sub, c) {
    const res = c.res, brl = c.brl, n = x => (+x || 0).toLocaleString("pt-BR");
    const k = (l, v, note, cls) => `<div class="card kpi"><div class="lbl">${l}</div><div class="val ${cls || ""}">${v}</div><div class="note">${note || ""}</div></div>`;
    const barras = (pares, fmt) => { const mx = Math.max(1, ...pares.map(p => p[1])); return pares.map(([nm, v]) => `<div class="bar-row"><div class="name" title="${esc(nm)}">${esc(nm)}</div><div class="bar-track"><div class="bar" style="width:${Math.max(2, v / mx * 100)}%"></div></div><div class="v">${(fmt || n)(v)}</div></div>`).join("") || '<div class="empty">Sem dados.</div>'; };
    if (!res || !res.consumo) return '<div class="empty">Carregando os números das bases…</div>';
    const custos = c.custos || [], totCustos = custos.reduce((a, i) => a + (+i.valor || 0), 0);
    const trafego = custos.filter(i => /an[uú]ncio|tr[aá]fego|meta ads/i.test(i.categoria || "")), totTraf = trafego.reduce((a, i) => a + (+i.valor || 0), 0);
    const co = res.consumo, vendas = co.linhasVendas, ren = co.linhasRenovacoes, at = res.ativos || {};
    const saldo = calcSaldo(c.recargas, res), kp = kpisValidacao(res, c.marks);
    const cpv = vendas ? totTraf / vendas : 0;
    const meses = ultMeses(res.mes, 6), sr = res.serie || {};
    if (sub === "resumo") {
      const av = [];
      if (saldo != null && saldo <= LIMITE) av.push(`Saldo de créditos em <b>${n(saldo)}</b>, abaixo de ${LIMITE}. Pedir recarga.`);
      if (at.diferenca != null && Math.abs(at.diferenca) > 20) av.push(`Clientes ativos com diferença de <b>${at.diferenca > 0 ? "+" : ""}${n(at.diferenca)}</b> contra o esperado.`);
      if (kp.erros) av.push(`<b>${n(kp.erros)}</b> erros pendentes na validação.`);
      const cf = res.kommo && res.kommo.conferencia; if (cf && !cf.completa) av.push("Última extração do Kommo <b>incompleta</b>.");
      if (res.desatualizado) av.push("As bases mudaram e o cálculo está atualizando.");
      return `<div class="kpis">${k("Custos do mês", brl(totCustos), n(custos.length) + " lançamento(s)")}${k("Vendas do mês", n(vendas), n(ren) + " renovações")}
        ${k("Clientes ativos", n(at.agora), at.esperado != null ? "esperado " + n(at.esperado) : "Base Darb Oficial", at.diferenca != null && Math.abs(at.diferenca) > 20 ? "up" : "")}${k("Consumo de crédito", n(co.total), "saldo " + (saldo == null ? "—" : n(saldo)) + " · " + prevCred(saldo, co, res))}
        ${k("Anúncios", brl(totTraf), cpv ? brl(cpv) + " por venda" : "sem vendas no mês")}${k("Erros pendentes", n(kp.erros), n(kp.alertas) + " alertas")}
        ${k("Previsão ativos (fim do mês)", n(at.previstoFimMes), "estimativa")}${k("Renovação no mês · ao vivo", (at.taxaRenovacao != null ? at.taxaRenovacao : "—") + "%", "Fechado ontem: <b>" + (at.taxaRenovacaoOntem != null ? at.taxaRenovacaoOntem + "%" : "—") + "</b> · Base Darb Oficial")}</div>
        <div class="card"><h2>Atenção</h2>${av.length ? av.map(x => `<div class="hint" style="margin:5px 0">⚠️ ${x}</div>`).join("") : '<div class="hint">Nada fora do normal agora. ✔</div>'}</div>
        <div class="hint" style="margin-top:8px">Bases de ${esc(res.basesAlteradas || "—")} · cálculo de ${esc(res.calculadoEm || "—")}.</div>`;
    }
    if (sub === "meta") { const mt = c.meta || {};
      return `<div class="card"><div class="grid2" style="margin:0"><div class="field"><label for="mtAlvo">Quero ter quantos clientes?</label><input id="mtAlvo" type="number" min="0" step="100" value="${esc(mt.alvo)}"></div>
        <div class="field"><label for="mtMes">Quero chegar nisso até o mês de</label><input id="mtMes" type="month" value="${esc(mt.mes)}"></div></div></div><div id="metaOut">${htmlMeta(res, mt)}</div>`; }
    if (sub === "credito") return htmlCredito(res, c.recargas, false, true);
    if (sub === "vendas") {
      const sv = sr.vendasVend || {}, mesesDisp = [...new Set([...Object.keys(sr.vendasMes || {}), res.mes])].filter(m => /^\d{4}-\d{2}$/.test(m)).sort().reverse().slice(0, 13);
      const mSel = (c.vendMes && mesesDisp.includes(c.vendMes)) ? c.vendMes : res.mes;
      const nomeMes = m => new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 15).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
      const filtro = `<div class="card" style="margin-bottom:12px"><div class="field" style="margin:0;max-width:260px"><label for="vdMes">Mês das vendas</label><select id="vdMes">${mesesDisp.map(m => `<option value="${m}"${m === mSel ? " selected" : ""}>${nomeMes(m)}</option>`).join("")}</select></div></div>`;
      let porV = sv[mSel];
      if (!porV && mSel === res.mes) { porV = {}; Object.entries(res.vendedores || {}).forEach(([nm, x]) => { porV[nm] = { _t: x.vendas }; }); }
      porV = porV || {};
      const tot = o => Object.values(o).reduce((a, x) => a + (+x || 0), 0);
      const vend = Object.entries(porV).map(([nm, o]) => [nm, o._t != null ? o._t : tot(o)]).sort((a, b) => b[1] - a[1]);
      const nDias = new Date(+mSel.slice(0, 4), +mSel.slice(5, 7), 0).getDate();
      const porDia = {}; Object.values(porV).forEach(o => Object.entries(o).forEach(([d, q]) => { if (d !== "_t") porDia[d] = (porDia[d] || 0) + q; }));
      const dias = Object.entries(porDia).sort().map(([d, v]) => [d.slice(8, 10) + "/" + d.slice(5, 7), v]);
      const totalMes = vend.reduce((a, x) => a + x[1], 0);
      const cab = Array.from({ length: nDias }, (_, i) => `<td class="hint num">${i + 1}</td>`).join("");
      const linhas = vend.map(([nm]) => { const o = porV[nm] || {};
        return `<tr><td><b>${esc(nm)}</b></td>${Array.from({ length: nDias }, (_, i) => { const d = mSel + "-" + String(i + 1).padStart(2, "0"); return `<td class="num">${o[d] ? o[d] : '<span class="hint">·</span>'}</td>`; }).join("")}<td class="num"><b>${n(o._t != null ? o._t : tot(o))}</b></td></tr>`; }).join("");
      const rodape = `<tr><td><b>Total</b></td>${Array.from({ length: nDias }, (_, i) => { const d = mSel + "-" + String(i + 1).padStart(2, "0"); return `<td class="num"><b>${porDia[d] || '<span class="hint">·</span>'}</b></td>`; }).join("")}<td class="num"><b>${n(totalMes)}</b></td></tr>`;
      const tabela = vend.length && Object.keys(porDia).length ? `<div class="card"><h2>Vendas por dia, por vendedor · ${esc(nomeMes(mSel))}</h2><div style="overflow-x:auto"><table class="dtab" style="min-width:${Math.max(640, nDias * 34 + 160)}px"><tr><td class="hint">Vendedor</td>${cab}<td class="hint num">Total</td></tr>${linhas}${rodape}</table></div><div class="hint" style="margin-top:6px">Vendas pela data de cadastro. Os dias aparecem depois do próximo cálculo das bases.</div></div>` : "";
      return `${filtro}<div class="kpis">${k("Vendas no mês", n(vendas), "clientes com data de cadastro no mês atual")}${k("Vendas em créditos", n(co.vendas), "telas × meses")}${k("Renovações", n(ren), n(co.renovacoes) + " créditos")}${k("Média por dia", n(Math.round(vendas / Math.max(1, +res.hoje.slice(8, 10)))), "no mês atual")}${k("Vendas em " + nomeMes(mSel).split(" ")[0], n(totalMes), "mês selecionado")}</div>
        <div class="grid2"><div class="card"><h2>Vendas por vendedor · ${esc(nomeMes(mSel))}</h2>${barras(vend)}</div><div class="card"><h2>Vendas por dia · ${esc(nomeMes(mSel))}</h2>${barras(dias)}</div></div>
        ${tabela}<div class="card"><h2>Vendas por mês</h2>${barras(meses.map(m => [mesCurto(m), (sr.vendasMes || {})[m] || 0]))}</div>${htmlQualidadeVendedor(res)}`;
    }
    if (sub === "ativosdia") return htmlAtivosDia(c);
    if (sub === "trafego") {
      const nomeMes = m => new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 15).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
      const ads = c.ads && c.ads.filter(a => (a.data || "") >= "2026-11-26"); // mostra só a partir de 26/11/2026
      if (!ads) return '<div class="empty">Carregando o tráfego pago…</div>';
      const adsMes = [...new Set(ads.map(a => (a.data || "").slice(0, 7)))].filter(Boolean).sort().reverse();
      if (!adsMes.length) return '<div class="empty">Sem dados do Meta Ads a partir de 26/11/2026.</div>';
      const mA = (c.adMes && adsMes.includes(c.adMes)) ? c.adMes : (adsMes.includes(res.mes) ? res.mes : adsMes[0]);
      const L = ads.filter(a => (a.data || "").startsWith(mA));
      const sm = f => L.reduce((a, x) => a + (+x[f] || 0), 0);
      const gasto = sm("gasto"), imp = sm("impressoes"), cli = sm("cliques"), conv = sm("conversas"), ass = sm("assinaturas");
      const vd = ((res.serie || {}).vendasVend || {})[mA] || {}, vPorDia = {};
      Object.values(vd).forEach(o => Object.entries(o).forEach(([d, q]) => vPorDia[d] = (vPorDia[d] || 0) + q));
      const d2 = x => (+x || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const div = (a, b) => b ? brl(a / b) : "—";
      const porDia = {}, porCamp = {};
      L.forEach(x => {
        const d = porDia[x.data] = porDia[x.data] || { gasto: 0, cliques: 0, conversas: 0, assinaturas: 0 };
        d.gasto += x.gasto; d.cliques += x.cliques; d.conversas += x.conversas; d.assinaturas += x.assinaturas;
        const cp = porCamp[x.campanha] = porCamp[x.campanha] || { gasto: 0, cliques: 0, conversas: 0, assinaturas: 0 };
        cp.gasto += x.gasto; cp.cliques += x.cliques; cp.conversas += x.conversas; cp.assinaturas += x.assinaturas;
      });
      const vMes = Object.keys(porDia).reduce((a, d) => a + (vPorDia[d] || 0), 0); // só vendas dos dias com gasto
      const dd = x => x.split("-").reverse().slice(0, 2).join("/");
      const dias = Object.keys(porDia).sort().reverse();
      const filtro = `<div class="card" style="margin-bottom:12px"><div class="field" style="margin:0;max-width:260px"><label for="adMes">Mês do tráfego</label><select id="adMes">${adsMes.map(m => `<option value="${m}"${m === mA ? " selected" : ""}>${nomeMes(m)}</option>`).join("")}</select></div></div>`;
      const th = t => `<td class="hint">${t}</td>`;
      const lin = (nm, o, v, tot) => `<tr${tot ? ' style="background:var(--accent-soft)"' : ""}><td><b>${nm}</b></td><td>${brl(o.gasto)}</td><td>${n(o.cliques)}</td><td>${n(o.conversas)}</td><td>${div(o.gasto, o.conversas)}</td><td>${n(o.assinaturas)}</td><td>${div(o.gasto, o.assinaturas)}</td>${v === undefined ? "" : `<td>${n(v)}</td><td>${div(o.gasto, v)}</td>`}</tr>`;
      const cab = extra => `<tr>${th("")}${th("Gasto")}${th("Cliques")}${th("Msgs iniciadas")}${th("Custo/msg")}${th("Assinaturas")}${th("Custo/assin.")}${extra || ""}</tr>`;
      return `${filtro}<div class="kpis">${k("Gasto", brl(gasto), nomeMes(mA))}${k("Impressões", n(imp), "CTR " + (imp ? d2(cli / imp * 100) : "0,00") + "%")}${k("Cliques", n(cli), "CPC " + div(gasto, cli))}${k("Msgs iniciadas", n(conv), "custo " + div(gasto, conv))}${k("Assinaturas (Meta)", n(ass), "custo " + div(gasto, ass))}${k("Custo por venda", div(gasto, vMes), n(vMes) + " vendas nos dias com gasto")}</div>
        <div class="card"><h2>Por dia</h2><div style="max-height:50vh;overflow-y:auto"><table class="dtab">${cab(th("Vendas Kommo") + th("Custo/venda"))}${lin("Total", { gasto, cliques: cli, conversas: conv, assinaturas: ass }, vMes, true)}${dias.map(d => lin(dd(d), porDia[d], vPorDia[d] || 0)).join("")}</table></div></div>
        <div class="card"><h2>Por campanha</h2><div style="overflow-x:auto"><table class="dtab">${cab()}${lin("Total", { gasto, cliques: cli, conversas: conv, assinaturas: ass }, undefined, true)}${Object.entries(porCamp).sort((a, b) => b[1].gasto - a[1].gasto).map(([nm, o]) => lin(esc(nm), o)).join("")}</table></div></div>
        <div class="hint">Fonte: Meta Ads (atualiza a cada 30 min). Valores iguais aos da BM (sem os 12% de imposto, que entram só no lançamento da aba Custos). "Assinaturas" é o evento personalizado do pixel; "Vendas Kommo" são os cadastros do dia.</div>`;
    }
    if (sub === "ativos") {
      const mov = at.movimento || {}, tab = (lista, vazio) => `<div style="max-height:46vh;overflow-y:auto"><table class="dtab"><tr><td class="hint">Cliente</td><td class="hint">Motivo</td><td class="hint">Etapa</td><td class="hint">Vencimento</td></tr>${lista.map(x => `<tr><td><b>${esc(x.cliente || "(sem nome)")}</b><div class="hint">ID ${esc(x.id)} · ${esc(x.base)} · ${esc(x.vendedor || "—")}</div></td><td>${esc(x.motivo)}</td><td class="hint">${esc(x.etapa)}</td><td class="hint">${esc(x.venc ? x.venc.split("-").reverse().join("/") : "—")}</td></tr>`).join("") || `<tr><td colspan="4" class="empty">${vazio}</td></tr>`}</table></div>`;
      const ren = meses.map(m => [mesCurto(m), (sr.renovMes || {})[m] || 0]);
      return htmlAtivos(res) + `<div class="grid2"><div class="card"><h2>Renovações por mês</h2>${barras(ren)}<div class="hint" style="margin-top:6px">Clientes com data de renovação em cada mês (as duas bases).</div></div>
        <div class="card"><h2>Ativos por base</h2>${barras(Object.entries(at.porBase || {}))}<div class="hint" style="margin-top:6px">A origem (campanha/indicação) precisa de um campo de origem no Kommo; ainda não vem nas bases.</div></div></div>
        ${mov.porBase && Object.keys(mov.porBase).length ? Object.entries(mov.porBase).map(([b, x]) => `<div class="card"><h2>${esc(b)} · Entraram (${n(x.totalEntradas)})</h2>${tab(x.entradasLista || [], "Ninguém entrou desde a foto de referência.")}</div><div class="card"><h2>${esc(b)} · Saíram (${n(x.totalSaidas)})</h2>${tab(x.saidasLista || [], "Ninguém saiu.")}</div>`).join("") : '<div class="card"><div class="hint">A lista de quem entrou e saiu, separada por base, aparece a partir da segunda foto diária (amanhã).</div></div>'}`;
    }
    return "";
  }

  // ---------- META DE CLIENTES ----------
  // A = ativos hoje; perda diária = A × (1 − renovação) / 30; vendas/dia v para chegar em T em D dias: A·q^D + v·(1−q^D)/(1−q) = T, q = 1 − perda/30
  function calcMeta(res, alvo, mesAlvo) {
    const at = res && res.ativos; if (!at || !/^\d{4}-\d{2}$/.test(mesAlvo || "") || !(alvo > 0)) return null;
    const [y, m] = mesAlvo.split("-").map(Number), fim = new Date(Date.UTC(y, m, 0)), [hy, hm, hd] = res.hoje.split("-").map(Number);
    const D = Math.round((fim - new Date(Date.UTC(hy, hm - 1, hd))) / 86400000);
    const A = at.agora, r = Math.min(1, Math.max(0, (at.taxaRenovacao != null ? at.taxaRenovacao : 100) / 100)), c = 1 - r, ch = c / 30;
    const q = 1 - ch, mantem = A * ch;
    let v = null, fimRitmo = null;
    const ritmo = at.vendasMes / Math.max(1, hd);
    if (D > 0) {
      const qD = Math.pow(q, D);
      v = ch === 0 ? (alvo - A) / D : (alvo - A * qD) * (1 - q) / (1 - qD);
      fimRitmo = ch === 0 ? A + ritmo * D : A * qD + ritmo * (1 - qD) / (1 - q);
    }
    return { A: A, r: r, perdaDia: mantem, perdaMes: A * c, mantem: mantem, D: D, vNecessario: v, ritmo: ritmo, fimRitmo: fimRitmo, totalVendas: v == null ? null : Math.max(0, v) * D, fim: fim, alvo: alvo };
  }
  function htmlMeta(res, cfg) {
    if (!res || !res.ativos) return '<div class="empty">Carregando os números das bases…</div>';
    const x = calcMeta(res, +cfg.alvo, cfg.mes); if (!x) return '<div class="hint">Informe a meta e o mês.</div>';
    const n = v => Math.round(+v || 0).toLocaleString("pt-BR"), n1 = v => (Math.round((+v || 0) * 10) / 10).toLocaleString("pt-BR");
    const k = (l, v, note, cls) => `<div class="card kpi"><div class="lbl">${l}</div><div class="val ${cls || ""}">${v}</div><div class="note">${note || ""}</div></div>`;
    const dataFim = x.fim.toLocaleDateString("pt-BR", { timeZone: "UTC" });
    let sit;
    if (x.D <= 0) sit = '<div class="banner" style="display:block">Esse mês já passou. Escolha o mês atual ou um mês futuro.</div>';
    else if (x.alvo <= x.A && x.vNecessario <= 0) sit = `<div class="hint" style="margin:8px 0">✔ Você já está acima da meta. Para só manter os ${n(x.A)} clientes, precisa de cerca de <b>${n1(x.mantem)}</b> vendas por dia.</div>`;
    else {
      const dif = x.ritmo - x.vNecessario, ok = dif >= 0;
      sit = `<div class="${ok ? "hint" : "banner"}" style="${ok ? "margin:8px 0" : "display:block"}">${ok ? "✔ No ritmo atual você bate a meta." : "⚠️ Abaixo do ritmo necessário."} Hoje você vende <b>${n1(x.ritmo)}</b>/dia e precisa de <b>${n1(x.vNecessario)}</b>/dia (${ok ? "sobra" : "faltam"} <b>${n1(Math.abs(dif))}</b>/dia). No ritmo atual chega a <b>${n(x.fimRitmo)}</b> clientes em ${dataFim}.</div>`;
    }
    return `<div class="kpis">${k("Clientes ativos hoje", n(x.A), "Base Darb Oficial")}${k("Renovação do mês", n1(x.r * 100) + "%", "perde " + n1((1 - x.r) * 100) + "% por mês")}
      ${k("Perda por dia", n1(x.perdaDia), "≈ " + n(x.perdaMes) + " clientes por mês")}${k("Vendas/dia para não cair", n1(x.mantem), "só para manter a base")}</div>
      <div class="kpis">${k("Meta", n(x.alvo), "até " + dataFim)}${k("Vendas/dia para chegar lá", x.vNecessario == null ? "—" : n1(Math.max(0, x.vNecessario)), x.D > 0 ? x.D + " dia(s) restantes" : "")}
      ${k("Total de vendas necessárias", x.totalVendas == null ? "—" : n(x.totalVendas), "até a data")}${k("Ritmo atual", n1(x.ritmo), "vendas/dia neste mês")}</div>${sit}
      <div class="hint">Conta simples: a perda usa a renovação do mês até agora e supõe que todo cliente renova uma vez por mês. É uma estimativa para acompanhar o ritmo.</div>`;
  }

  // Botão "Puxar do Kommo": dispara e acompanha até terminar (a puxada leva ~1-2 min)
  async function puxarKommo(api, btn, aviso, depois) {
    btn.disabled = true; btn.textContent = "Puxando do Kommo…"; aviso("Puxando as bases do Kommo. Pode levar alguns minutos (ele trabalha em partes)…");
    try { await api("puxarKommo"); } catch (e) { /* pode estourar o tempo da requisição; a puxada continua no servidor */ }
    const t0 = Date.now();
    const espera = async () => {
      let st = null; try { st = await api("kommoStatus"); } catch (e) {}
      if (st && st.puxando && st.andamento) aviso("Puxando do Kommo: " + st.andamento + "…");
      if (st && !st.puxando) {
        btn.disabled = false; btn.textContent = "⇣ Puxar do Kommo";
        aviso(st.erro ? "Erro ao puxar do Kommo: " + st.erro : "");
        depois(); return;
      }
      if (Date.now() - t0 > 25 * 60 * 1000) { btn.disabled = false; btn.textContent = "⇣ Puxar do Kommo"; aviso("A puxada está demorando. Tente recarregar em alguns minutos."); return; }
      setTimeout(espera, 10000);
    };
    setTimeout(espera, 5000);
  }

  function textoWhats(i) {
    const [y, m, d] = i.data.split("-");
    const l = [`*Reporte ${i.hora} – ${d}/${m}*`];
    if (i.responsavel) l.push(`Responsável: ${i.responsavel}`);
    l.push("", "📤 *Disparos*");
    i.disp.forEach(x => l.push(`${ST[x.status]?.e || ""} ${x.nome}: ${ST[x.status]?.t || ""}${x.qtd !== "" && x.qtd != null ? " – " + (+x.qtd).toLocaleString("pt-BR") + " enviados" : ""}`));
    l.push(`Total enviado até agora: *${(+i.total).toLocaleString("pt-BR")}*`, "", `👥 Fila de atendimento: *${i.fila}*`);
    if (i.obs) l.push("", `📝 ${i.obs}`);
    return l.join("\n");
  }
  return { DEF, TURNOS, ST, VST, LIMITE, minAgora, hm2min, turnoDe, horaDe, disparos, resp, tarefas, parseDados, tarefasDoDia, ckId, htmlChecklist, renderHora, textoWhats, curto,
    puxarKommo, vId, filtrarErros, kpisValidacao, htmlTratadores, htmlListaValidacao, htmlPorVendedor, htmlQualidadeVendedor, htmlAtivos, htmlDashboard, htmlMeta, calcMeta, htmlBasesInfo, saldoPorOperacao, infoSaldo, saldoPorOperacao, calcSaldo, htmlCredito };
})();
