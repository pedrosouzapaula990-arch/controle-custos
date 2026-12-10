# CLAUDE.md — Controle de Custos / Acompanhamento (Darb Play · StreamPlay)

Leia este arquivo antes de mexer em qualquer coisa. Ele junta as regras do Pedro, a arquitetura e as decisões já tomadas.
Repositório: `pedrosouzapaula990-arch/controle-custos` (branch `main`, publica sozinho).

## 1. Quem é o usuário e como trabalhar com ele
- Pedro, sócio da Darb Play / StreamPlay (IPTV/streaming, classes C e D). Sócios: Darbello e Jean. Usa **Windows**. Muitas vezes fala por **voz**: interprete com boa vontade e confirme números pelo que aparece na tela.
- **Respostas curtas** ("textos menores"). Português do Brasil, linguagem simples. Diga o resultado, não o passo a passo.
- Quando ele disser "só faça as modificações quando eu terminar de falar tudo", **junte tudo e só então edite**.
- Não mude nada que ele não pediu. Ele já disse: **não mexer nas frequências das extrações** (ver seção 4).
- Segurança: **tokens e senhas só em variáveis de ambiente (Netlify) ou Propriedades do script (Apps Script)**. Nunca no código, no GitHub ou no chat.
- **O suporte não pode ver custos.** O site do suporte nunca expõe a aba Custos nem valores financeiros.
- Ao mexer na Escala, **não alterar** Checklist, Validação e Crédito.
- Teste antes de dizer que está pronto e diga com honestidade o que **não** foi testado. Prefira "não consegui conferir" a afirmar sem ver.
- **Custo do Netlify:** plano Pro, 3.000 créditos/mês (ciclo 12 a 11). Em 07/12 o consumo estava em ~86/dia. **Cada push gera um deploy que gasta créditos**: junte as mudanças em poucos commits.

## 2. Arquitetura
Dois sites estáticos no Netlify, ambos publicados a partir deste repositório, mais Apps Script como backend.

| Peça | Onde | Observações |
|---|---|---|
| Site do dono | `index.html` (raiz) → `controlegastos2022.netlify.app` | Abas: Custos, Suporte, Calculadora, Dashboard |
| Site do suporte | `suporte/index.html` → `suporteeacompanhamento.netlify.app` (pasta `suporte/` tem o próprio `netlify.toml` e functions) | Só suporte: Hora a hora, Validação, Crédito, Escala etc. Sem custos |
| Lógica compartilhada | `suporte/sup-core.js` (SupCore) e `suporte/esc-core.js` (EscCore, Escala) | Carregada nos dois sites com `sup-core.js?v=<timestamp>`. **Atualize o `?v=` em TODO commit que mexer em sup-core.js** (cache) |
| Backend | `apps-script/Code.gs` (Google Apps Script Web App + planilha Google) | Ações: list, save, delete, upload, validar, kommoStatus, importar, importarMeta, metaList |
| Publicação do Apps Script | `.github/workflows/apps-script.yml` (clasp) | Roda no push quando `apps-script/` muda. Secrets do GitHub: `CLASPRC_JSON`, `SCRIPT_ID`. O passo final de teste às vezes dá timeout (Google lento) mesmo com o código já publicado |
| Proxy | `netlify/functions/api.mjs` (path `/api`) | Repassa POST ao Apps Script. Existe porque chamar o Apps Script direto dava bloqueio no Safari/iPhone. **Timeout de ~30 s**: o cálculo "forçado" do Recalcular pode estourar (504); o Apps Script termina e salva mesmo assim, depois a leitura normal pega o resultado |

Functions do Netlify (`netlify/functions/`):
- `kommo-agendada.mjs` — agenda `0 9,16,22 * * *` (UTC) = **6h, 13h e 19h de Brasília** (a de 6h foi antecipada de 7h a pedido do Pedro em 10/12, para pegar a base antes de alguém renovar); chama `kommo-extrair-background.mjs`. `kommo-teste.mjs` é de diagnóstico.
- `meta-extrair.mjs` (`/meta-extrair`), `meta-agendada.mjs` (a cada 30 min), `meta-dados.mjs` (`/meta-dados`). Dados do Meta ficam no **Netlify Blobs** (store `meta`, chaves `linhas` e `ultima`); o site lê de lá porque o Apps Script é lento.
- `val-agendada.mjs` (a cada 5 min) → `val-atualizar-background.mjs` guarda o último cálculo das bases no Blobs (`meta`/`validacao`); `val-dados.mjs` (`/val-dados`) serve na hora. Só o site do **dono** usa esse atalho; o do suporte usa cache no navegador (localStorage).
- Dependência: `@netlify/blobs`.

Variáveis/segredos (só os nomes; valores ficam no Netlify/Apps Script):
- Netlify: `KOMMO_SUBDOMINIO` (suportedarbplay), `KOMMO_TOKEN`, `META_TOKEN`, `IMPORT_SECRET`.
- Apps Script (Propriedades do script): `KOMMO_SUBDOMINIO`, `KOMMO_TOKEN`, `BASES_ID`, `KOMMO_VENDA_GANHA`, `IMPORT_SECRET` (comparado por hash) e outras de controle (`KOMMO_PUXANDO`, `KOMMO_IMP_INICIO`, `GATILHOS_OK`).
- Pendente: **trocar o token do Kommo** (foi exposto durante a construção). Logs DIAG já removidos.

## 3. Dados (planilha Google)
- Aba **Custos**: colunas `id, data, descricao, categoria, valor, pagoPor, status, obs, criadoEm, mesRef, comprovante`. Linha especial `__config__` guarda as listas editáveis de categorias e "pago por". Comprovantes vão para a pasta do Drive "Comprovantes - Controle de Custos"; ao anexar, o status vira `pago`.
- Aba **Suporte** (linhas com `tipo`): `hora`, `check`, `valid`, `escala`, `recarga`, `disparos`, `resp`, `tarefas`. O proxy do site do suporte só aceita tipos/ids da lista permitida (ex.: ids com prefixo `r`, `ck-`, `v-`, `esc-`).
- Aba **Meta Ads**: `data, campanhaId, campanha, gasto, impressoes, cliques, ctr, cpc, conversas, assinaturas, acoes`.
- Bases do Kommo (Darb Oficial e Motiva) vêm da planilha de bases (`BASES_ID`).
- Escrita sempre com `LockService`. Leituras do Apps Script podem levar 10 s ou mais.

## 4. Regras de negócio já decididas

### Custos
- Lançar de qualquer lugar; **sem senha de acesso** no site atual; atualizar só pelo site, não pela planilha.
- Meta Ads vira custo **automaticamente**, todo dia, na aba Custos: id `meta-AAAA-MM-DD`, categoria "Anúncios (Meta Ads)", pago por "Meta Ads", status `pago`, valor = **gasto do dia da BM ÷ 0,88** (o Meta cobra 12% de imposto; a BM mostra R$ 880 quando ele coloca R$ 1.000). **Não** somar 12%; dividir por 0,88. Vale a partir de **01/12/2026**.
- O lançamento manual "Anuncio META ADS" de 01/12 (R$ 2.000), que duplicava o automático, foi apagado em 07/12.

### Calculadora de faturamento
Ele preenche só os clientes ativos. Padrões (todos editáveis): ticket médio ~R$ 29,69; suporte R$ 15 mil/mês; crédito R$ 4,20 com 12% a mais de créditos sobre ativos (campo "Créditos a mais", calculado na aba Crédito); imposto 12% do faturamento; anúncios R$ 1.000/dia × 30; disparos API oficial R$ 10 mil; vendas = anúncio ÷ 30; RV R$ 10 por venda. Ficam de fora: contabilidade, Mercado Pago, sala.

### Kommo
- Conta única (`suportedarbplay`); Darb Oficial e Motiva são **funis diferentes** (bases "Base Darb Oficial" e "Base Motiva"). Reaproveita o mesmo token do dashboard.
- Etapa **"Venda ganha" não deve ter clientes**: fica fora das bases e, se aparecer cliente lá, vira alerta para o suporte.
- Vendas perdidas não são necessárias.
- Em 13/11 a extração por API foi posta em espera (a API perdia campos e gerava erros falsos); a base **manual** colada na planilha é a confiável. Depois a extração no Netlify foi retomada e roda 3×/dia. Falta validar a extração com Usuário/Telefone e refazer o cruzamento da Authentic.
- Objetivo geral: sistema **100% automático**, sem o Pedro informar dados (ex.: início do mês de ativos vem das fotos).
- **Frequências (não mexer):** Kommo 6h, 13h, 19h · Meta a cada 30 min · cálculo do Crédito guardado a cada 5 min. O botão manual de puxar gasta o mesmo que uma rodada (~1,5 crédito, estimativa).

### Meta Ads / aba "Tráfego pago" (Dashboard)
- Graph API v21.0, conta única `act_1583593523071280` (The Best Business), app "API Custos". Insights por campanha e por dia, últimos 45 dias.
- Indicadores: gasto, impressões, cliques, CTR, CPC, conversas por mensagem iniciada (`onsite_conversion.messaging_conversation_started_7d`) e custo por conversa, assinaturas (`offsite_conversion.fb_pixel_custom`) como resultado e custo por assinatura.
- Mostrar dados **somente a partir de 26/11/2026**. Tabelas "Por dia" e "Por campanha" com linha de **Total**.
- **A aba mostra os valores da BM como estão (sem os 12%).** Os 12% entram só no lançamento em Custos.
- **Custo por venda** = gasto ÷ vendas **apenas dos dias que têm gasto** (não o mês inteiro).

### Validação
- "Tratados" é **acumulado e permanente** (clientes distintos já tratados), com quantos neste mês e no anterior.
- Tabela **"Quem tratou"**: por pessoa e status (corrigido / tratado), com volume; sem justificativa.

### Crédito (aba do suporte e do dono) — só crédito, sem bloco de clientes ativos
- Cada cliente consome **telas × meses do plano** (vazio conta 1); vendas pela data de cadastro, renovações pela data de renovação; duplicados ficam de fora. Limite de alerta do total: **450 créditos**.
- Saldo: o "saldo de agora" (painel master) vale a partir do **dia seguinte**; recargas posteriores somam; consumo desconta.
- **Divisão Darb Oficial × Motiva:** o master concentra tudo e o Pedro reparte. Cada recarga/saldo guarda quanto é da Motiva. **Convenção de armazenamento (não quebrar):** na linha tipo `recarga`, `fila` = créditos da Motiva e `hora = "div"` marca que a divisão foi informada; Darb = `total − fila`. Registros antigos sem `hora="div"` não têm divisão e os cards ficam em "—" até ele informar um saldo novo.
- Saldo por operação = parte do último saldo informado + recargas depois dele − consumo da base desde a data (`consumoDesdeBase`).
- Tabela **Consumo por dia**: colunas Darb Oficial, Motiva e Total (`porDiaBase`).
- Tabela **Previsão de consumo** (7 dias): por dia, **créditos dos clientes que vencem no dia (telas × meses) × taxa de renovação fechada até ontem de cada base** + média de vendas dos últimos 7 dias fechados. Mostra saldo e "dura até zerar" por operação somando dia a dia. **Não** mostrar coluna de quantidade de clientes (ele achou confuso: só créditos).
- Recargas e saldos são **editáveis** (botão Editar, inclusive a data) e os campos de créditos são texto numérico (aceita `2.082`), nunca `type=number`.
- Abre rápido: o resultado do cálculo é lido do cache (Blobs no dono, localStorage no suporte) e atualiza em segundo plano.

### Escala (aba do suporte)
- Operações **STREAM** e **DARB**, armazenadas separadas; 4 funções por dia; calendário; cadastro de pessoas; avisos/validações (incompatível, cruzado STREAM×DARB, folga habitual, inativo etc.); resumo do time com **quantidade de dias que cada um trabalha**; copiar/repetir dia ou semana com **pré-visualização e sem sobrescrever** sem confirmação. Lógica em `esc-core.js`.

### Ativos por dia (Dashboard do dono, aba "Ativos por dia")
- Substitui a planilha do Pedro: colunas Ativos total, A vencer (mês), Ativos 23h59, Saldo do dia, Vence hoje, Renovados hoje, Vencia e não renovou, Renovados no mês, Vencidos no mês, % renovação. Por base (Darb Oficial, Motiva).
- Dias 01 a 10/12 da Darb vêm da planilha (constante `ATIVOS_PLANILHA` em `sup-core.js`). Daqui para frente: gatilho `fotoManha` (Apps Script, ~6h30) grava o **Vence hoje** do dia (uma vez só) e **fecha o dia anterior** em `tabela-ativos-dia.json` (pasta do Drive das fotos), servido em `ativosDia` no resultado de `validar`.
- Regra do Pedro: "fechado de ontem" = renovações com data até ontem e vencidos com vencimento até anteontem; quem vence ontem ainda não estava vencido à meia-noite. Ativos ao fim de ontem = vencimento a partir de ontem. A coluna "última data de vencimento" **não é confiável**; por isso o "Vence hoje" é guardado de manhã (6h, sem ninguém logado), não reconstruído depois.
- **Em conferência:** início do mês do sistema (6.291, foto de 30/11) ≠ planilha (6.362). "Vencia e não renovou" ainda sem definição (não fecha com Vence hoje), fica em branco nos dias novos. Motiva: falta o início do mês.

### Outras
- Dashboard do dono inclui Resumão, Tráfego pago etc. Há dúvida aberta sobre remover "Hora a hora" do site do dono (sem resposta).

## 5. Armadilhas conhecidas
- Mudou `sup-core.js`? Atualize `?v=` nos **dois** `index.html`.
- Apps Script lento: não ler direto no carregamento da página; use cache/Blobs.
- Netlify `/api` corta em ~30 s: cálculos longos devem ser resolvidos por cache ou background function.
- Planilha: colunas de texto formatadas como texto; datas voltam como `yyyy-MM-dd` e mês como `yyyy-MM`.
- iPhone/Safari: sempre passar pelo `/api` do Netlify.
- Não commitar segredos; não escrever token em código nem em mensagem.

## 6. Como testar e publicar
- Sintaxe: `node --check` nos `.js`/`.mjs` e extrair o `<script>` dos HTML. Testes de UI com jsdom ou Playwright (Chrome local) usando `fetch` simulado ou dados reais de `/val-dados`.
- Publicar = `git push origin main`: o Netlify publica os sites e o GitHub Action publica o Apps Script (leva uns 2–5 min; peça Ctrl+F5 depois).
- Commits: mensagem curta em português; juntar mudanças para poupar créditos do Netlify.

## 7. Pendências
- Rotacionar o token do Kommo (logs DIAG já removidos em 07/12; lançamentos do Meta em Custos conferidos e duplicado manual de 01/12 apagado em 07/12).
- Validar extração do Kommo com Usuário/Telefone e refazer o cruzamento da Authentic.
- Responder se remove "Hora a hora" do site do dono.
- Pacote separado "só Custos" (planilha própria + senha) foi entregue como zip e é independente deste repositório.
