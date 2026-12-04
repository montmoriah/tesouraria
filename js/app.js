/* =====================================================================
   TESOURARIA — A∴R∴L∴S∴ Mont' Moriah nº 3998
   App de página única: GitHub Pages (front) + Supabase (banco)
   ===================================================================== */
(() => {
'use strict';

// ---------------------------------------------------------------- utilidades
const MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const MESES_L = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const FORMAS = ['PIX','Dinheiro','Transferência','Boleto','Cartão','Cheque'];
const GRAUS = ['Aprendiz','Companheiro','Mestre','Mestre Instalado'];
const SITUACOES = ['Ativo','Isento','Remido','Licenciado','Inativo'];
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const pad = n => String(n).padStart(2, '0');
const num = v => Number(v) || 0;
const r2 = v => Math.round(num(v) * 100) / 100;
const brl = v => num(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const brlN = v => num(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const ANO_ATUAL = new Date().getFullYear();
const MES_ATUAL = new Date().getMonth() + 1;
const dataBR = iso => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '';
const ultimoDia = (a, m) => `${a}-${pad(m)}-${pad(new Date(a, m, 0).getDate())}`;
const diaAnterior = iso => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const parseValor = s => { if (typeof s === 'number') return s; s = String(s || '').trim(); if (!s) return 0; if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); return Number(s) || 0; };
const anosDisponiveis = () => { const set = new Set([ANO_ATUAL, ANO_ATUAL + 1]); state.lanc.forEach(l => set.add(+l.data.slice(0, 4))); state.orc.forEach(o => set.add(+o.ano)); return [...set].sort(); };
const optAnos = sel => anosDisponiveis().map(a => `<option ${a == sel ? 'selected' : ''}>${a}</option>`).join('');

function toast(msg, erro = false) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (erro ? ' erro' : '');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.className = 'toast', 3200);
}
function erro(e) { console.error(e); toast('Erro: ' + (e?.message || e), true); }

// ---------------------------------------------------------------- backend
const CFG = window.TESOURARIA_CONFIG || {};
const DEMO = !CFG.SUPABASE_URL || !CFG.SUPABASE_KEY;
let sb = null;

const SupaDB = {
  async all(t) {
    let out = [], from = 0;
    for (;;) {
      const { data, error } = await sb.from(t).select('*').order('id').range(from, from + 999);
      if (error) throw error;
      out = out.concat(data);
      if (data.length < 1000) break;
      from += 1000;
    }
    return out;
  },
  async insert(t, rows) { const { data, error } = await sb.from(t).insert(rows).select(); if (error) throw error; return data; },
  async update(t, id, patch) { const { error } = await sb.from(t).update(patch).eq('id', id); if (error) throw error; },
  async remove(t, id) { const { error } = await sb.from(t).delete().eq('id', id); if (error) throw error; },
  async upsertOrc(rows) { const { error } = await sb.from('orcamento').upsert(rows, { onConflict: 'ano,conta_id,mes' }); if (error) throw error; },
};

const DEMO_KEY = 'tesouraria_mm3998_demo_v1';
let memoria = null;
const DemoDB = {
  _load() {
    if (memoria) return memoria;
    try { memoria = JSON.parse(localStorage.getItem(DEMO_KEY)); } catch (e) { memoria = null; }
    if (!memoria) memoria = gerarDemo();
    return memoria;
  },
  _save() { try { localStorage.setItem(DEMO_KEY, JSON.stringify(memoria)); } catch (e) { /* sem storage: fica em memória */ } },
  async all(t) { return structuredClone(this._load()[t]); },
  async insert(t, rows) {
    const db = this._load(); rows = Array.isArray(rows) ? rows : [rows];
    const out = rows.map(r => ({ ...r, id: ++db._seq }));
    db[t].push(...out); this._save(); return out;
  },
  async update(t, id, patch) { const r = this._load()[t].find(x => x.id == id); Object.assign(r, patch); this._save(); },
  async remove(t, id) {
    const db = this._load();
    if (t === 'irmaos' && db.lancamentos.some(l => l.irmao_id == id)) throw new Error('Irmão possui lançamentos. Marque-o como Inativo.');
    if (t === 'contas' && db.lancamentos.some(l => l.conta_id == id)) throw new Error('Conta possui lançamentos. Desative-a.');
    db[t] = db[t].filter(x => x.id != id); this._save();
  },
  async upsertOrc(rows) {
    const db = this._load();
    rows.forEach(r => {
      const ex = db.orcamento.find(o => o.ano == r.ano && o.conta_id == r.conta_id && o.mes == r.mes);
      if (ex) ex.valor = r.valor; else db.orcamento.push({ ...r, id: ++db._seq });
    });
    this._save();
  },
  reset() { memoria = gerarDemo(); this._save(); }
};

function gerarDemo() {
  let seq = 0; const id = () => ++seq;
  const contasBase = [
    ['1.01','Mensalidades dos Irmãos','R',true],['1.02','Jóias de Iniciação / Filiação / Regularização','R',false],
    ['1.03','Aluguel do Templo / Salão','R',false],['1.04','Ágapes e Eventos','R',false],['1.05','Doações','R',false],
    ['1.06','Rendimentos Financeiros','R',false],['1.99','Outras Receitas','R',false],
    ['2.01','Taxas e Per Capita à Potência','D',false],['2.02','Aluguel / Condomínio do Templo','D',false],
    ['2.03','Energia Elétrica','D',false],['2.04','Água e Esgoto','D',false],['2.05','Internet e Telefone','D',false],
    ['2.06','Limpeza e Manutenção','D',false],['2.07','Ágapes e Eventos','D',false],['2.08','Material de Expediente','D',false],
    ['2.09','Filantropia e Beneficência','D',false],['2.10','Tarifas Bancárias','D',false],
    ['2.11','Iniciações (diplomas, paramentos, rituais)','D',false],['2.99','Outras Despesas','D',false]];
  const contas = contasBase.map(([codigo, nome, tipo, mensalidade]) => ({ id: id(), codigo, nome, tipo, mensalidade, ativa: true }));
  const c = cod => contas.find(x => x.codigo === cod).id;
  const nomes = [['Irmão Exemplo Um','Mestre Instalado','Ativo'],['Irmão Exemplo Dois','Mestre','Ativo'],['Irmão Exemplo Três','Mestre','Ativo'],
    ['Irmão Exemplo Quatro','Mestre','Remido'],['Irmão Exemplo Cinco','Companheiro','Ativo'],['Irmão Exemplo Seis','Companheiro','Ativo'],
    ['Irmão Exemplo Sete','Aprendiz','Ativo'],['Irmão Exemplo Oito','Aprendiz','Ativo'],['Irmão Exemplo Nove','Mestre','Licenciado'],
    ['Irmão Exemplo Dez','Mestre','Ativo']];
  const irmaos = nomes.map(([nome, grau, situacao], i) => ({ id: id(), nome, cim: String(300100 + i * 7), grau, situacao,
    telefone: '', email: '', data_ingresso: i === 6 || i === 7 ? `${ANO_ATUAL}-03-14` : `${2010 + i}-05-01`, valor_mensalidade: null, obs: '' }));
  const lanc = []; const L = o => lanc.push({ id: id(), forma: 'PIX', carteira: 'Banco', irmao_id: null, comp_ano: null, comp_mes: null, documento: '', ...o });
  const ano = ANO_ATUAL;
  const atrasos = { 2: 2, 5: 3, 9: 1 }; // índice do irmão -> meses em atraso
  for (let m = 1; m <= MES_ATUAL; m++) {
    irmaos.forEach((ir, i) => {
      if (ir.situacao !== 'Ativo') return;
      if (ir.data_ingresso.slice(0, 7) > `${ano}-${pad(m)}`) return;
      if (atrasos[i] && m > MES_ATUAL - atrasos[i]) return;
      L({ data: `${ano}-${pad(m)}-${pad(5 + (i % 6))}`, tipo: 'R', conta_id: c('1.01'), descricao: `Mensalidade ${MESES[m - 1]}/${ano}`, valor: 150, irmao_id: ir.id, comp_ano: ano, comp_mes: m });
    });
    L({ data: `${ano}-${pad(m)}-08`, tipo: 'R', conta_id: c('1.03'), descricao: 'Aluguel do templo — Loja coirmã', valor: 600 });
    L({ data: `${ano}-${pad(m)}-10`, tipo: 'D', conta_id: c('2.02'), descricao: 'Condomínio do templo', valor: 480 });
    L({ data: `${ano}-${pad(m)}-12`, tipo: 'D', conta_id: c('2.03'), descricao: 'Conta de energia', valor: 180 + (m * 13) % 70 });
    L({ data: `${ano}-${pad(m)}-12`, tipo: 'D', conta_id: c('2.04'), descricao: 'Conta de água', valor: 70 + (m * 7) % 25 });
    L({ data: `${ano}-${pad(m)}-15`, tipo: 'D', conta_id: c('2.10'), descricao: 'Tarifa bancária', valor: 39.9 });
    if (m % 2 === 0) L({ data: `${ano}-${pad(m)}-20`, tipo: 'D', conta_id: c('2.07'), descricao: 'Ágape pós-sessão', valor: 350, carteira: 'Caixa', forma: 'Dinheiro' });
    if (m % 2 === 0) L({ data: `${ano}-${pad(m)}-20`, tipo: 'R', conta_id: c('1.04'), descricao: 'Contribuição ágape', valor: 420, carteira: 'Caixa', forma: 'Dinheiro' });
    if (m % 3 === 1) L({ data: `${ano}-${pad(m)}-18`, tipo: 'D', conta_id: c('2.01'), descricao: 'Per capita trimestral', valor: 1100 });
  }
  if (MES_ATUAL >= 3) {
    L({ data: `${ano}-03-14`, tipo: 'R', conta_id: c('1.02'), descricao: 'Jóia de iniciação (2 Irmãos)', valor: 1600 });
    L({ data: `${ano}-03-10`, tipo: 'D', conta_id: c('2.11'), descricao: 'Paramentos e diplomas', valor: 720 });
  }
  const orcamento = [];
  const prev = { '1.01': 1050, '1.03': 600, '1.04': 140, '2.01': 367, '2.02': 480, '2.03': 220, '2.04': 85, '2.07': 175, '2.10': 40, '2.09': 100 };
  Object.entries(prev).forEach(([cod, v]) => { for (let m = 1; m <= 12; m++) orcamento.push({ id: id(), ano, conta_id: c(cod), mes: m, valor: v }); });
  const config = [{ id: 1, nome_loja: "A∴R∴L∴S∴ Mont' Moriah nº 3998", oriente: 'Sorocaba — SP', potencia: 'G∴O∴B∴ — S∴P∴', rito: 'R∴E∴A∴A∴',
    saldo_inicial_banco: 8500, saldo_inicial_caixa: 300, data_saldo_inicial: `${ano}-01-01`, valor_mensalidade_padrao: 150, dia_vencimento: 10, tesoureiro: '', veneravel: '' }];
  return { _seq: seq, config, contas, irmaos, lancamentos: lanc, orcamento };
}

let db = DEMO ? DemoDB : SupaDB;

// ---------------------------------------------------------------- estado
const state = { config: {}, contas: [], irmaos: [], lanc: [], orc: [], tab: 'painel',
  ano: ANO_ATUAL, filtro: { ano: ANO_ATUAL, mes: MES_ATUAL, tipo: '', conta: '', carteira: '', busca: '' } };
const charts = [];

async function carregar(tabelas = ['config', 'contas', 'irmaos', 'lancamentos', 'orcamento']) {
  const map = { lancamentos: 'lanc', orcamento: 'orc' };
  const res = await Promise.all(tabelas.map(t => db.all(t)));
  tabelas.forEach((t, i) => {
    if (t === 'config') state.config = res[i][0] || null;
    else state[map[t] || t] = res[i];
  });
  state.lanc.forEach(l => l.valor = num(l.valor));
  state.lanc.sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id);
}

// ---------------------------------------------------------------- cálculos
const conta = id => state.contas.find(c => c.id == id) || { nome: '(conta removida)', codigo: '', tipo: 'R' };
const irmao = id => state.irmaos.find(i => i.id == id);
const contasOrd = tipo => state.contas.filter(c => !tipo || c.tipo === tipo).sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }));
const contaMens = () => state.contas.find(c => c.mensalidade && c.tipo === 'R');
const lancValidos = () => { const ini = state.config?.data_saldo_inicial; return ini ? state.lanc.filter(l => l.data >= ini) : state.lanc; };
const sinal = l => l.tipo === 'R' ? l.valor : -l.valor;

function saldoAte(iso, carteira) {
  const c = state.config || {};
  let s = carteira ? num(c['saldo_inicial_' + carteira.toLowerCase()]) : num(c.saldo_inicial_banco) + num(c.saldo_inicial_caixa);
  if (c.data_saldo_inicial && iso < c.data_saldo_inicial) return s;
  for (const l of lancValidos()) if (l.data <= iso && (!carteira || l.carteira === carteira)) s += sinal(l);
  return r2(s);
}
function realizado(ano, mes, contaId) {
  return r2(lancValidos().filter(l => +l.data.slice(0, 4) === +ano && (!mes || +l.data.slice(5, 7) === +mes) && (contaId == null || l.conta_id == contaId))
    .reduce((s, l) => s + l.valor, 0));
}
function previsto(ano, mes, contaId) {
  return r2(state.orc.filter(o => +o.ano === +ano && (!mes || +o.mes === +mes) && (contaId == null || o.conta_id == contaId)).reduce((s, o) => s + num(o.valor), 0));
}
const valorMens = ir => ir.valor_mensalidade != null && ir.valor_mensalidade !== '' ? num(ir.valor_mensalidade) : num(state.config?.valor_mensalidade_padrao);

function statusMens(ir, ano, mes) {
  const cm = contaMens();
  const pags = state.lanc.filter(l => l.irmao_id == ir.id && +l.comp_ano === +ano && +l.comp_mes === +mes && l.tipo === 'R' && (!cm || l.conta_id == cm.id));
  const pago = r2(pags.reduce((s, l) => s + l.valor, 0));
  const devido = valorMens(ir);
  if (pags.length) return { st: pago + 0.005 >= devido ? 'pago' : 'parcial', pago, devido, pags };
  if (['Isento', 'Remido'].includes(ir.situacao)) return { st: 'isento', pago: 0, devido: 0, pags };
  if (['Inativo', 'Licenciado'].includes(ir.situacao)) return { st: 'na', pago: 0, devido: 0, pags };
  if (ir.data_ingresso && `${ano}-${pad(mes)}` < ir.data_ingresso.slice(0, 7)) return { st: 'na', pago: 0, devido: 0, pags };
  const venc = `${ano}-${pad(mes)}-${pad(Math.min(num(state.config?.dia_vencimento) || 10, 28))}`;
  return { st: hojeISO() > venc ? 'atrasado' : 'aberto', pago: 0, devido, pags };
}
function resumoIrmao(ir, ano) {
  let pago = 0, atraso = 0, mesesAtraso = 0, previstoAno = 0;
  for (let m = 1; m <= 12; m++) {
    const s = statusMens(ir, ano, m);
    pago += s.pago;
    if (s.st !== 'isento' && s.st !== 'na') previstoAno += Math.max(s.devido, s.pago);
    if (s.st === 'atrasado') { atraso += s.devido; mesesAtraso++; }
    if (s.st === 'parcial' && hojeISO() > `${ano}-${pad(m)}-${pad(num(state.config?.dia_vencimento) || 10)}`) { atraso += s.devido - s.pago; }
  }
  return { pago: r2(pago), atraso: r2(atraso), mesesAtraso, previstoAno: r2(previstoAno) };
}

// ---------------------------------------------------------------- navegação
const TITULOS = { painel: 'Painel', lancamentos: 'Entradas e saídas', mensalidades: 'Mensalidades', irmaos: 'Cadastro dos Irmãos',
  fluxo: 'Fluxo de caixa', balancete: 'Balancete', orcamento: 'Previsão orçamentária', config: 'Configurações' };
const VIEWS = {};

function ir(tab) {
  state.tab = tab;
  $$('#nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  $('#tab-title').textContent = TITULOS[tab];
  $('#top-actions').innerHTML = '';
  charts.splice(0).forEach(c => c.destroy());
  $('#sidebar').classList.remove('open');
  try { VIEWS[tab](); } catch (e) { erro(e); }
  try { history.replaceState(null, '', '#' + tab); } catch (e) {}
  window.scrollTo(0, 0);
}
const render = () => ir(state.tab);
const acoes = html => { $('#top-actions').innerHTML = html; };

// ---------------------------------------------------------------- modal
function modal(titulo, html, onOpen, largo) {
  $('#modal-title').textContent = titulo;
  $('#modal-body').innerHTML = html;
  $('.modal-box').style.maxWidth = largo ? '860px' : '620px';
  $('#modal').classList.remove('hidden');
  onOpen && onOpen($('#modal-body'));
}
const fecharModal = () => $('#modal').classList.add('hidden');
document.addEventListener('click', e => { if (e.target.matches('[data-close]') || e.target.id === 'modal') fecharModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharModal(); });
function confirmar(msg) { return window.confirm(msg); }

// ================================================================= PAINEL
VIEWS.painel = () => {
  const hoje = hojeISO(), ano = state.ano;
  const rMes = lancValidos().filter(l => l.data.slice(0, 7) === hoje.slice(0, 7));
  const recMes = rMes.filter(l => l.tipo === 'R').reduce((s, l) => s + l.valor, 0);
  const despMes = rMes.filter(l => l.tipo === 'D').reduce((s, l) => s + l.valor, 0);
  let atraso = 0, irmAtraso = 0;
  state.irmaos.forEach(i => { const r = resumoIrmao(i, ANO_ATUAL); atraso += r.atraso; if (r.atraso > 0) irmAtraso++; });
  const ativos = state.irmaos.filter(i => i.situacao === 'Ativo').length;

  acoes(`<label class="inline">Ano <select id="p-ano" class="inline">${optAnos(ano)}</select></label>
         <button class="btn btn-verde" data-novo="R">+ Entrada</button><button class="btn btn-vermelho" data-novo="D">+ Saída</button>`);
  $('#view').innerHTML = `
    <div class="kpis">
      <div class="kpi ouro"><small>Saldo atual</small><b>${brl(saldoAte(hoje))}</b><span>Banco ${brl(saldoAte(hoje, 'Banco'))} · Caixa ${brl(saldoAte(hoje, 'Caixa'))}</span></div>
      <div class="kpi verde"><small>Entradas em ${MESES_L[MES_ATUAL - 1]}</small><b class="pos">${brl(recMes)}</b><span>${rMes.filter(l => l.tipo === 'R').length} lançamentos</span></div>
      <div class="kpi vermelho"><small>Saídas em ${MESES_L[MES_ATUAL - 1]}</small><b class="neg">${brl(despMes)}</b><span>Resultado ${brl(recMes - despMes)}</span></div>
      <div class="kpi"><small>Mensalidades em atraso</small><b class="${atraso > 0 ? 'neg' : ''}">${brl(atraso)}</b><span>${irmAtraso} de ${ativos} Irmãos ativos · ${ANO_ATUAL}</span></div>
    </div>
    <div class="charts2">
      <div class="card"><h2>Entradas × saídas — ${ano}</h2><div class="chart-box"><canvas id="ch-mes"></canvas></div></div>
      <div class="card"><h2>Despesas por conta — ${ano}</h2><div class="chart-box"><canvas id="ch-desp"></canvas></div></div>
    </div>
    <div class="card"><h2>Últimos lançamentos<span class="spacer"></span><button class="btn btn-sm" data-goto="lancamentos">Ver todos</button></h2>
      ${tabelaLanc(state.lanc.slice(-8).reverse(), false)}</div>`;

  $('#p-ano').onchange = e => { state.ano = +e.target.value; render(); };
  const rec = [], desp = [], saldo = [];
  for (let m = 1; m <= 12; m++) {
    const ls = lancValidos().filter(l => l.data.slice(0, 7) === `${ano}-${pad(m)}`);
    rec.push(r2(ls.filter(l => l.tipo === 'R').reduce((s, l) => s + l.valor, 0)));
    desp.push(r2(ls.filter(l => l.tipo === 'D').reduce((s, l) => s + l.valor, 0)));
    saldo.push(ano > ANO_ATUAL || (ano === ANO_ATUAL && m > MES_ATUAL) ? null : saldoAte(ultimoDia(ano, m)));
  }
  if (window.Chart) {
    charts.push(new Chart($('#ch-mes'), { data: { labels: MESES, datasets: [
      { type: 'bar', label: 'Entradas', data: rec, backgroundColor: '#1f7a4d', borderRadius: 4 },
      { type: 'bar', label: 'Saídas', data: desp, backgroundColor: '#b3261e', borderRadius: 4 },
      { type: 'line', label: 'Saldo', data: saldo, borderColor: '#b8913a', backgroundColor: '#b8913a', yAxisID: 'y1', tension: .3 }] },
      options: { maintainAspectRatio: false, plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${brl(c.raw)}` } } },
        scales: { y: { ticks: { callback: v => brl(v) } }, y1: { position: 'right', grid: { display: false }, ticks: { callback: v => brl(v) } } } } }));
    const porConta = contasOrd('D').map(c => [c.nome, realizado(ano, null, c.id)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
    const top = porConta.slice(0, 6); const resto = porConta.slice(6).reduce((s, x) => s + x[1], 0);
    if (resto) top.push(['Demais', resto]);
    charts.push(new Chart($('#ch-desp'), { type: 'doughnut', data: { labels: top.map(x => x[0]), datasets: [{ data: top.map(x => x[1]),
      backgroundColor: ['#520f24', '#b8913a', '#8a3a52', '#d9bf82', '#3d3236', '#c98a9b', '#999'] }] },
      options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 11 } } },
        tooltip: { callbacks: { label: c => `${c.label}: ${brl(c.raw)}` } } } } }));
  }
  ligarTabelaLanc();
};

// ================================================================= LANÇAMENTOS
function tabelaLanc(lista, totais = true) {
  if (!lista.length) return '<div class="empty">Nenhum lançamento encontrado.</div>';
  const tr = lista.reduce((s, l) => s + (l.tipo === 'R' ? l.valor : 0), 0);
  const td = lista.reduce((s, l) => s + (l.tipo === 'D' ? l.valor : 0), 0);
  return `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Tipo</th><th>Conta</th><th>Descrição</th><th>Irmão</th><th>Carteira</th><th class="num">Valor</th><th class="no-print"></th></tr></thead><tbody>
  ${lista.map(l => { const c = conta(l.conta_id); const i = irmao(l.irmao_id); return `<tr>
    <td>${dataBR(l.data)}</td>
    <td><span class="badge ${l.tipo === 'R' ? 'b-r' : 'b-d'}">${l.tipo === 'R' ? 'Entrada' : 'Saída'}</span></td>
    <td>${esc(c.codigo)} ${esc(c.nome)}</td>
    <td>${esc(l.descricao)}${l.comp_mes ? ` <span class="badge b-o">${MESES[l.comp_mes - 1]}/${l.comp_ano}</span>` : ''}</td>
    <td>${i ? esc(i.nome) : ''}</td>
    <td>${esc(l.carteira)} · ${esc(l.forma || '')}</td>
    <td class="num ${l.tipo === 'R' ? 'pos' : 'neg'}">${l.tipo === 'D' ? '−' : ''}${brl(l.valor)}</td>
    <td class="no-print" style="white-space:nowrap"><button class="icon-btn" data-edit="${l.id}" title="Editar">✎</button><button class="icon-btn" data-del="${l.id}" title="Excluir">🗑</button></td></tr>`; }).join('')}
  </tbody>${totais ? `<tfoot><tr><td colspan="6">Entradas ${brl(tr)} · Saídas ${brl(td)}</td><td class="num">${brl(tr - td)}</td><td class="no-print"></td></tr></tfoot>` : ''}</table></div>`;
}
function ligarTabelaLanc() {
  $$('[data-novo]').forEach(b => b.onclick = () => formLanc({ tipo: b.dataset.novo }));
  $$('[data-edit]').forEach(b => b.onclick = () => formLanc(state.lanc.find(l => l.id == b.dataset.edit)));
  $$('[data-del]').forEach(b => b.onclick = async () => {
    const l = state.lanc.find(x => x.id == b.dataset.del);
    if (!confirmar(`Excluir o lançamento "${l.descricao || conta(l.conta_id).nome}" de ${brl(l.valor)}?`)) return;
    try { await db.remove('lancamentos', l.id); await carregar(['lancamentos']); toast('Lançamento excluído'); render(); } catch (e) { erro(e); }
  });
  $$('[data-goto]').forEach(b => b.onclick = () => ir(b.dataset.goto));
}

function filtrarLanc() {
  const f = state.filtro, q = f.busca.toLowerCase();
  return state.lanc.filter(l => (!f.ano || l.data.startsWith(f.ano + '-')) && (!f.mes || +l.data.slice(5, 7) === +f.mes) &&
    (!f.tipo || l.tipo === f.tipo) && (!f.conta || l.conta_id == f.conta) && (!f.carteira || l.carteira === f.carteira) &&
    (!q || [l.descricao, l.documento, conta(l.conta_id).nome, irmao(l.irmao_id)?.nome].join(' ').toLowerCase().includes(q)));
}

VIEWS.lancamentos = () => {
  const f = state.filtro;
  acoes(`<button class="btn" id="btn-csv">Exportar CSV</button><button class="btn btn-verde" data-novo="R">+ Entrada</button><button class="btn btn-vermelho" data-novo="D">+ Saída</button>`);
  $('#view').innerHTML = `<div class="card">
    <div class="filters">
      <label>Ano<select id="f-ano"><option value="">Todos</option>${optAnos(f.ano)}</select></label>
      <label>Mês<select id="f-mes"><option value="">Todos</option>${MESES_L.map((m, i) => `<option value="${i + 1}" ${f.mes == i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
      <label>Tipo<select id="f-tipo"><option value="">Todos</option><option value="R" ${f.tipo === 'R' ? 'selected' : ''}>Entradas</option><option value="D" ${f.tipo === 'D' ? 'selected' : ''}>Saídas</option></select></label>
      <label>Conta<select id="f-conta"><option value="">Todas</option>${contasOrd().map(c => `<option value="${c.id}" ${f.conta == c.id ? 'selected' : ''}>${esc(c.codigo + ' ' + c.nome)}</option>`).join('')}</select></label>
      <label>Carteira<select id="f-cart"><option value="">Todas</option><option ${f.carteira === 'Banco' ? 'selected' : ''}>Banco</option><option ${f.carteira === 'Caixa' ? 'selected' : ''}>Caixa</option></select></label>
      <label class="grow">Buscar<input id="f-busca" value="${esc(f.busca)}" placeholder="descrição, Irmão, documento…"></label>
    </div><div id="lista-lanc"></div></div>`;
  const pintar = () => { $('#lista-lanc').innerHTML = tabelaLanc(filtrarLanc().slice().reverse()); ligarTabelaLanc(); };
  const bind = (id, k) => $(id).oninput = e => { f[k] = e.target.value; pintar(); };
  bind('#f-ano', 'ano'); bind('#f-mes', 'mes'); bind('#f-tipo', 'tipo'); bind('#f-conta', 'conta'); bind('#f-cart', 'carteira'); bind('#f-busca', 'busca');
  $('#btn-csv').onclick = () => exportarCSV(filtrarLanc());
  pintar();
};

function exportarCSV(lista) {
  const linhas = [['Data', 'Tipo', 'Código', 'Conta', 'Descrição', 'Irmão', 'Competência', 'Carteira', 'Forma', 'Documento', 'Valor']];
  lista.forEach(l => { const c = conta(l.conta_id); linhas.push([dataBR(l.data), l.tipo === 'R' ? 'Entrada' : 'Saída', c.codigo, c.nome, l.descricao || '',
    irmao(l.irmao_id)?.nome || '', l.comp_mes ? `${pad(l.comp_mes)}/${l.comp_ano}` : '', l.carteira, l.forma || '', l.documento || '', brlN(l.tipo === 'D' ? -l.valor : l.valor)]); });
  const csv = '﻿' + linhas.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `lancamentos_${hojeISO()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function formLanc(l = {}) {
  const novo = !l.id; const tipo = l.tipo || 'R';
  modal(novo ? (tipo === 'R' ? 'Nova entrada' : 'Nova saída') : 'Editar lançamento', `
    <form id="fl"><div class="grid2">
      <label>Tipo<select name="tipo"><option value="R" ${tipo === 'R' ? 'selected' : ''}>Entrada (receita)</option><option value="D" ${tipo === 'D' ? 'selected' : ''}>Saída (despesa)</option></select></label>
      <label>Data<input type="date" name="data" required value="${l.data || hojeISO()}"></label>
      <label class="span2">Conta<select name="conta_id" required></select></label>
      <label class="span2">Descrição<input name="descricao" value="${esc(l.descricao || '')}" placeholder="Ex.: Aluguel do templo — Loja X"></label>
      <label>Valor (R$)<input name="valor" required inputmode="decimal" value="${l.valor ? brlN(l.valor) : ''}" placeholder="0,00"></label>
      <label>Carteira<select name="carteira"><option ${l.carteira !== 'Caixa' ? 'selected' : ''}>Banco</option><option ${l.carteira === 'Caixa' ? 'selected' : ''}>Caixa</option></select></label>
      <label>Forma<select name="forma">${FORMAS.map(x => `<option ${l.forma === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label>Documento / nº<input name="documento" value="${esc(l.documento || '')}" placeholder="NF, recibo, comprovante…"></label>
      <label class="span2">Irmão (opcional)<select name="irmao_id"><option value="">—</option>${state.irmaos.slice().sort((a, b) => a.nome.localeCompare(b.nome)).map(i => `<option value="${i.id}" ${l.irmao_id == i.id ? 'selected' : ''}>${esc(i.nome)}</option>`).join('')}</select></label>
      <div class="span2 grid2" id="comp-box"><label>Competência — mês<select name="comp_mes"><option value="">—</option>${MESES_L.map((m, i) => `<option value="${i + 1}" ${l.comp_mes == i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
        <label>Competência — ano<input type="number" name="comp_ano" value="${l.comp_ano || ''}"></label></div>
    </div>
    <div class="modal-actions">${!novo ? '<button type="button" class="btn btn-vermelho left" id="fl-del">Excluir</button>' : ''}<button type="button" class="btn" data-close>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`,
  body => {
    const fm = $('#fl', body);
    const pintaContas = () => { const t = fm.tipo.value; fm.conta_id.innerHTML = contasOrd(t).filter(c => c.ativa || c.id == l.conta_id).map(c => `<option value="${c.id}" ${l.conta_id == c.id ? 'selected' : ''}>${esc(c.codigo + ' ' + c.nome)}</option>`).join(''); comp(); };
    const comp = () => { const ehM = conta(fm.conta_id.value).mensalidade; $('#comp-box', body).style.display = ehM ? '' : 'none';
      if (ehM && !fm.comp_mes.value) { fm.comp_mes.value = +fm.data.value.slice(5, 7); fm.comp_ano.value = fm.data.value.slice(0, 4); } };
    fm.tipo.onchange = pintaContas; fm.conta_id.onchange = comp; pintaContas();
    if ($('#fl-del', body)) $('#fl-del', body).onclick = async () => { if (!confirmar('Excluir este lançamento?')) return;
      try { await db.remove('lancamentos', l.id); await carregar(['lancamentos']); fecharModal(); toast('Excluído'); render(); } catch (e) { erro(e); } };
    fm.onsubmit = async e => {
      e.preventDefault();
      const ehM = conta(fm.conta_id.value).mensalidade;
      const row = { tipo: fm.tipo.value, data: fm.data.value, conta_id: +fm.conta_id.value, descricao: fm.descricao.value.trim(),
        valor: r2(parseValor(fm.valor.value)), carteira: fm.carteira.value, forma: fm.forma.value, documento: fm.documento.value.trim(),
        irmao_id: fm.irmao_id.value ? +fm.irmao_id.value : null,
        comp_mes: ehM && fm.comp_mes.value ? +fm.comp_mes.value : null, comp_ano: ehM && fm.comp_ano.value ? +fm.comp_ano.value : null };
      if (!(row.valor > 0)) return toast('Informe um valor maior que zero', true);
      if (ehM && !row.irmao_id) return toast('Para mensalidade, escolha o Irmão', true);
      try { if (novo) await db.insert('lancamentos', [row]); else await db.update('lancamentos', l.id, row);
        await carregar(['lancamentos']); fecharModal(); toast('Lançamento salvo'); render(); } catch (e2) { erro(e2); }
    };
  });
}

// ================================================================= MENSALIDADES
VIEWS.mensalidades = () => {
  const ano = state.ano;
  const lista = state.irmaos.filter(i => i.situacao !== 'Inativo' || state.lanc.some(l => l.irmao_id == i.id && +l.comp_ano === ano))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  let totPrev = 0, totPago = 0, totAtraso = 0;
  const linhas = lista.map(ir => {
    const r = resumoIrmao(ir, ano); totPrev += r.previstoAno; totPago += r.pago; totAtraso += r.atraso;
    const cels = MESES.map((m, i) => { const s = statusMens(ir, ano, i + 1);
      const txt = { pago: brlN(s.pago), parcial: brlN(s.pago), atrasado: 'Atraso', aberto: 'Aberto', isento: ir.situacao, na: '—' }[s.st];
      return `<td class="m"><button class="cel ${s.st}" data-ir="${ir.id}" data-mes="${i + 1}" title="${MESES_L[i]}">${esc(txt)}</button></td>`; }).join('');
    return `<tr><td><b>${esc(ir.nome)}</b><br><span class="muted" style="font-size:11.5px">${esc(ir.grau || '')} · ${esc(ir.situacao)} · ${brl(valorMens(ir))}/mês</span></td>${cels}
      <td class="num pos">${brl(r.pago)}</td><td class="num ${r.atraso ? 'neg' : ''}">${brl(r.atraso)}</td></tr>`;
  }).join('');
  acoes(`<label class="inline">Ano <select id="m-ano" class="inline">${optAnos(ano)}</select></label><button class="btn" id="btn-cobranca">Lista de cobrança</button>`);
  $('#view').innerHTML = `
    <div class="kpis">
      <div class="kpi"><small>Previsto no ano</small><b>${brl(totPrev)}</b><span>${lista.filter(i => i.situacao === 'Ativo').length} Irmãos ativos</span></div>
      <div class="kpi verde"><small>Recebido</small><b class="pos">${brl(totPago)}</b><span>${totPrev ? Math.round(totPago / totPrev * 100) : 0}% do previsto</span></div>
      <div class="kpi vermelho"><small>Em atraso</small><b class="neg">${brl(totAtraso)}</b><span>vencimento todo dia ${num(state.config?.dia_vencimento) || 10}</span></div>
    </div>
    <div class="card"><div class="legenda"><span><i style="background:var(--verde-claro)"></i>Pago</span><span><i style="background:var(--laranja-claro)"></i>Parcial</span>
      <span><i style="background:var(--vermelho-claro)"></i>Atrasado</span><span><i style="background:#f3f1f2"></i>A vencer</span><span><i style="border:1px dashed #ccc"></i>Isento/Remido</span>
      <span class="muted">· clique na célula para receber ou ver o pagamento</span></div>
    <div class="table-wrap"><table class="mens"><thead><tr><th>Irmão</th>${MESES.map(m => `<th style="text-align:center">${m}</th>`).join('')}<th class="num">Pago</th><th class="num">Atraso</th></tr></thead>
    <tbody>${linhas || '<tr><td colspan="15" class="empty">Cadastre os Irmãos na aba "Cadastro dos Irmãos".</td></tr>'}</tbody>
    <tfoot><tr><td>Total</td>${MESES.map((m, i) => `<td class="num" style="font-size:11.5px">${brlN(lista.reduce((s, ir) => s + statusMens(ir, ano, i + 1).pago, 0))}</td>`).join('')}<td class="num">${brl(totPago)}</td><td class="num">${brl(totAtraso)}</td></tr></tfoot></table></div></div>`;
  $('#m-ano').onchange = e => { state.ano = +e.target.value; render(); };
  $('#btn-cobranca').onclick = () => listaCobranca(ano);
  $$('.cel').forEach(b => b.onclick = () => {
    const i = irmao(b.dataset.ir), m = +b.dataset.mes, s = statusMens(i, ano, m);
    if (s.st === 'isento' || (s.st === 'na' && !s.pags.length)) return;
    if (s.st === 'pago') verPagamento(i, ano, m, s); else receberMens(i, ano, m, s);
  });
};

function receberMens(ir, ano, mes) {
  const cm = contaMens();
  if (!cm) return toast('Marque uma conta de receita como "mensalidade" em Configurações', true);
  const meses = MESES.map((m, i) => { const s = statusMens(ir, ano, i + 1); const ok = ['atrasado', 'aberto', 'parcial'].includes(s.st);
    return `<label class="${ok ? '' : 'off'}"><input type="checkbox" name="m" value="${i + 1}" ${!ok ? 'disabled' : ''} ${i + 1 === mes && ok ? 'checked' : ''}>${m}</label>`; }).join('');
  const s0 = statusMens(ir, ano, mes);
  modal(`Receber mensalidade — ${ir.nome}`, `<form id="fm">
    <p class="muted" style="margin-top:0">Marque os meses de ${ano} que estão sendo pagos. Será gerado um lançamento de entrada para cada mês.</p>
    <div class="meses-check">${meses}</div>
    <div class="grid2">
      <label>Valor por mês (R$)<input name="valor" inputmode="decimal" value="${brlN(s0.st === 'parcial' ? s0.devido - s0.pago : valorMens(ir))}"></label>
      <label>Data do pagamento<input type="date" name="data" value="${hojeISO()}"></label>
      <label>Forma<select name="forma">${FORMAS.map(x => `<option>${x}</option>`).join('')}</select></label>
      <label>Carteira<select name="carteira"><option>Banco</option><option>Caixa</option></select></label>
    </div>
    <p id="fm-total" style="font-weight:700"></p>
    <div class="modal-actions"><button type="button" class="btn" data-close>Cancelar</button><button class="btn btn-verde">Confirmar recebimento</button></div></form>`,
  body => {
    const fm = $('#fm', body);
    const tot = () => { const n = $$('input[name=m]:checked', fm).length; $('#fm-total', body).textContent = `${n} mês(es) · total ${brl(n * parseValor(fm.valor.value))}`; };
    fm.oninput = tot; tot();
    fm.onsubmit = async e => {
      e.preventDefault();
      const ms = $$('input[name=m]:checked', fm).map(x => +x.value); const v = r2(parseValor(fm.valor.value));
      if (!ms.length) return toast('Marque ao menos um mês', true);
      if (!(v > 0)) return toast('Valor inválido', true);
      const rows = ms.map(m => ({ data: fm.data.value, tipo: 'R', conta_id: cm.id, descricao: `Mensalidade ${MESES[m - 1]}/${ano}`, valor: v,
        forma: fm.forma.value, carteira: fm.carteira.value, irmao_id: ir.id, comp_ano: ano, comp_mes: m, documento: '' }));
      try { await db.insert('lancamentos', rows); await carregar(['lancamentos']); fecharModal(); toast(`${ms.length} mensalidade(s) recebida(s)`); render(); } catch (e2) { erro(e2); }
    };
  });
}

function verPagamento(ir, ano, mes, s) {
  modal(`${ir.nome} — ${MESES_L[mes - 1]}/${ano}`, `
    ${s.pags.map(l => `<div class="card" style="margin-bottom:10px;box-shadow:none"><b>${brl(l.valor)}</b> pago em ${dataBR(l.data)} · ${esc(l.forma)} · ${esc(l.carteira)}
      <div class="modal-actions"><button class="btn btn-sm" data-e="${l.id}">Editar</button><button class="btn btn-sm btn-vermelho" data-x="${l.id}">Estornar (excluir)</button></div></div>`).join('')}
    <div class="modal-actions"><button class="btn" data-close>Fechar</button></div>`,
  body => {
    $$('[data-e]', body).forEach(b => b.onclick = () => formLanc(state.lanc.find(l => l.id == b.dataset.e)));
    $$('[data-x]', body).forEach(b => b.onclick = async () => { if (!confirmar('Estornar este pagamento? O lançamento será excluído.')) return;
      try { await db.remove('lancamentos', +b.dataset.x); await carregar(['lancamentos']); fecharModal(); toast('Pagamento estornado'); render(); } catch (e) { erro(e); } });
  });
}

function listaCobranca(ano) {
  const devedores = state.irmaos.map(i => ({ i, r: resumoIrmao(i, ano),
    meses: MESES.filter((m, k) => statusMens(i, ano, k + 1).st === 'atrasado') })).filter(x => x.r.atraso > 0).sort((a, b) => b.r.atraso - a.r.atraso);
  const msg = x => `Prezado Ir∴ ${x.i.nome.split(' ')[0]}, T∴F∴A∴. A Tesouraria da ${state.config?.nome_loja || 'Loja'} informa que constam em aberto as mensalidades de ${x.meses.join(', ')}/${ano}, totalizando ${brl(x.r.atraso)}. Em caso de dúvida ou se já tiver efetuado o pagamento, por favor nos avise. Fraterno abraço.`;
  modal(`Cobrança — mensalidades em atraso ${ano}`, devedores.length ? `<div class="table-wrap"><table><thead><tr><th>Irmão</th><th>Meses</th><th class="num">Valor</th><th></th></tr></thead><tbody>
    ${devedores.map((x, k) => `<tr><td>${esc(x.i.nome)}</td><td>${x.meses.join(', ')}</td><td class="num neg">${brl(x.r.atraso)}</td>
      <td style="white-space:nowrap"><button class="btn btn-sm" data-copy="${k}">Copiar mensagem</button>
      ${x.i.telefone ? `<a class="btn btn-sm" target="_blank" rel="noopener" href="https://wa.me/55${String(x.i.telefone).replace(/\D/g, '').replace(/^55/, '')}?text=${encodeURIComponent(msg(x))}">WhatsApp</a>` : ''}</td></tr>`).join('')}
    </tbody><tfoot><tr><td colspan="2">Total</td><td class="num">${brl(devedores.reduce((s, x) => s + x.r.atraso, 0))}</td><td></td></tr></tfoot></table></div>`
    : '<p>Nenhuma mensalidade em atraso. 👏</p>', body => {
    $$('[data-copy]', body).forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(msg(devedores[+b.dataset.copy])); toast('Mensagem copiada'); } catch (e) { prompt('Copie a mensagem:', msg(devedores[+b.dataset.copy])); } });
  }, true);
}

// ================================================================= IRMÃOS
VIEWS.irmaos = () => {
  acoes(`<button class="btn btn-primary" id="btn-novo-ir">+ Novo Irmão</button>`);
  $('#view').innerHTML = `<div class="card"><div class="filters">
      <label class="grow">Buscar<input id="i-busca" placeholder="nome, CIM…"></label>
      <label>Situação<select id="i-sit"><option value="">Todas</option>${SITUACOES.map(s => `<option>${s}</option>`).join('')}</select></label>
      <label>Grau<select id="i-grau"><option value="">Todos</option>${GRAUS.map(s => `<option>${s}</option>`).join('')}</select></label></div>
    <div id="lista-ir"></div></div>`;
  const pintar = () => {
    const q = $('#i-busca').value.toLowerCase(), sit = $('#i-sit').value, grau = $('#i-grau').value;
    const l = state.irmaos.filter(i => (!q || (i.nome + ' ' + (i.cim || '')).toLowerCase().includes(q)) && (!sit || i.situacao === sit) && (!grau || i.grau === grau))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    $('#lista-ir').innerHTML = l.length ? `<div class="table-wrap"><table><thead><tr><th>Nome</th><th>CIM</th><th>Grau</th><th>Situação</th><th>Telefone</th><th>Ingresso</th><th class="num">Mensalidade</th><th class="num">Atraso ${ANO_ATUAL}</th><th></th></tr></thead><tbody>
      ${l.map(i => { const r = resumoIrmao(i, ANO_ATUAL); return `<tr><td><b>${esc(i.nome)}</b></td><td>${esc(i.cim)}</td><td>${esc(i.grau)}</td>
        <td><span class="badge ${i.situacao === 'Ativo' ? 'b-r' : i.situacao === 'Inativo' ? 'b-d' : 'b-n'}">${esc(i.situacao)}</span></td>
        <td>${esc(i.telefone)}</td><td>${dataBR(i.data_ingresso)}</td><td class="num">${brl(valorMens(i))}${i.valor_mensalidade == null || i.valor_mensalidade === '' ? ' <span class="muted">(padrão)</span>' : ''}</td>
        <td class="num ${r.atraso ? 'neg' : ''}">${r.atraso ? brl(r.atraso) + ` (${r.mesesAtraso})` : '—'}</td>
        <td><button class="icon-btn" data-ed="${i.id}" title="Editar">✎</button></td></tr>`; }).join('')}</tbody></table></div>
      <p class="muted">${l.length} Irmão(s)</p>` : '<div class="empty">Nenhum Irmão encontrado.</div>';
    $$('[data-ed]').forEach(b => b.onclick = () => formIrmao(irmao(b.dataset.ed)));
  };
  ['#i-busca', '#i-sit', '#i-grau'].forEach(s => $(s).oninput = pintar);
  $('#btn-novo-ir').onclick = () => formIrmao({});
  pintar();
};

function formIrmao(i) {
  const novo = !i.id;
  modal(novo ? 'Novo Irmão' : 'Editar Irmão', `<form id="fi"><div class="grid2">
    <label class="span2">Nome completo<input name="nome" required value="${esc(i.nome || '')}"></label>
    <label>CIM<input name="cim" value="${esc(i.cim || '')}"></label>
    <label>Grau<select name="grau">${GRAUS.map(g => `<option ${i.grau === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
    <label>Situação<select name="situacao">${SITUACOES.map(g => `<option ${(i.situacao || 'Ativo') === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
    <label>Data de ingresso na Loja<input type="date" name="data_ingresso" value="${i.data_ingresso || ''}"></label>
    <label>Telefone / WhatsApp<input name="telefone" value="${esc(i.telefone || '')}" placeholder="(15) 99999-9999"></label>
    <label>E-mail<input type="email" name="email" value="${esc(i.email || '')}"></label>
    <label>Mensalidade própria (R$)<input name="valor_mensalidade" inputmode="decimal" value="${i.valor_mensalidade != null && i.valor_mensalidade !== '' ? brlN(i.valor_mensalidade) : ''}" placeholder="vazio = padrão ${brlN(state.config?.valor_mensalidade_padrao)}"></label>
    <label class="span2">Observações<textarea name="obs" rows="2">${esc(i.obs || '')}</textarea></label></div>
    <p class="muted" style="font-size:12px;margin-top:0">Isento/Remido: não gera cobrança. Licenciado/Inativo: não gera cobrança enquanto estiver nessa situação. Meses anteriores ao ingresso não são cobrados.</p>
    <div class="modal-actions">${!novo ? '<button type="button" class="btn btn-vermelho left" id="fi-del">Excluir</button>' : ''}<button type="button" class="btn" data-close>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`,
  body => {
    const fm = $('#fi', body);
    if ($('#fi-del', body)) $('#fi-del', body).onclick = async () => {
      if (state.lanc.some(l => l.irmao_id == i.id)) return toast('Este Irmão tem lançamentos: mude a situação para Inativo.', true);
      if (!confirmar(`Excluir ${i.nome}?`)) return;
      try { await db.remove('irmaos', i.id); await carregar(['irmaos']); fecharModal(); toast('Irmão excluído'); render(); } catch (e) { erro(e); } };
    fm.onsubmit = async e => {
      e.preventDefault();
      const vm = fm.valor_mensalidade.value.trim();
      const row = { nome: fm.nome.value.trim(), cim: fm.cim.value.trim(), grau: fm.grau.value, situacao: fm.situacao.value,
        data_ingresso: fm.data_ingresso.value || null, telefone: fm.telefone.value.trim(), email: fm.email.value.trim(),
        valor_mensalidade: vm ? r2(parseValor(vm)) : null, obs: fm.obs.value.trim() };
      try { if (novo) await db.insert('irmaos', [row]); else await db.update('irmaos', i.id, row);
        await carregar(['irmaos']); fecharModal(); toast('Cadastro salvo'); render(); } catch (e2) { erro(e2); }
    };
  });
}

// ================================================================= FLUXO DE CAIXA
VIEWS.fluxo = () => {
  const ano = state.ano; const proj = state.projetar !== false;
  const futuro = m => ano > ANO_ATUAL || (ano === ANO_ATUAL && m > MES_ATUAL);
  const val = (m, c) => futuro(m) && proj ? previsto(ano, m, c.id) : realizado(ano, m, c.id);
  const rec = contasOrd('R'), desp = contasOrd('D');
  const usadas = cs => cs.filter(c => MESES.some((x, k) => val(k + 1, c)) || c.ativa);
  const R = usadas(rec), D = usadas(desp);
  const totR = [], totD = [], ini = [], fim = [];
  let saldo = saldoAte(diaAnterior(`${ano}-01-01`));
  for (let m = 1; m <= 12; m++) {
    ini.push(saldo);
    totR.push(r2(R.reduce((s, c) => s + val(m, c), 0))); totD.push(r2(D.reduce((s, c) => s + val(m, c), 0)));
    saldo = futuro(m) && proj ? r2(saldo + totR[m - 1] - totD[m - 1]) : (futuro(m) ? saldo : saldoAte(ultimoDia(ano, m)));
    fim.push(saldo);
  }
  const cab = MESES.map((m, i) => `<th class="num ${futuro(i + 1) && proj ? 'prev' : ''}">${m}${futuro(i + 1) && proj ? '*' : ''}</th>`).join('');
  const linha = (c) => { const vs = MESES.map((x, k) => val(k + 1, c)); const t = vs.reduce((a, b) => a + b, 0);
    return `<tr><td>${esc(c.codigo)} ${esc(c.nome)}</td>${vs.map((v, k) => `<td class="num ${futuro(k + 1) && proj ? 'prev' : ''}">${v ? brlN(v) : '<span class="muted">–</span>'}</td>`).join('')}<td class="num"><b>${brlN(t)}</b></td></tr>`; };
  const soma = a => a.reduce((x, y) => x + y, 0);
  acoes(`<label class="inline">Ano <select id="fx-ano" class="inline">${optAnos(ano)}</select></label>
    <label class="inline" style="display:flex;gap:6px;align-items:center;margin:0"><input type="checkbox" id="fx-proj" class="inline" ${proj ? 'checked' : ''}> Projetar meses futuros pelo orçamento</label>
    <button class="btn" onclick="window.print()">Imprimir</button>`);
  $('#view').innerHTML = `<div class="card"><h2>Evolução do saldo — ${ano}</h2><div class="chart-box" style="height:240px"><canvas id="ch-fx"></canvas></div></div>
  <div class="card"><h2>Fluxo de caixa mensal — ${ano}<span class="spacer"></span><span class="muted" style="font-size:12px;font-weight:500">${proj ? '* meses projetados com a previsão orçamentária' : 'somente realizado'}</span></h2>
  <div class="table-wrap"><table class="fluxo"><thead><tr><th>Conta</th>${cab}<th class="num">Total</th></tr></thead><tbody>
    <tr class="saldo"><td>Saldo inicial</td>${ini.map(v => `<td class="num">${brlN(v)}</td>`).join('')}<td class="num">${brlN(ini[0])}</td></tr>
    <tr class="sub"><td colspan="14">ENTRADAS</td></tr>${R.map(linha).join('')}
    <tr class="total"><td>Total de entradas</td>${totR.map(v => `<td class="num pos">${brlN(v)}</td>`).join('')}<td class="num pos">${brlN(soma(totR))}</td></tr>
    <tr class="sub"><td colspan="14">SAÍDAS</td></tr>${D.map(linha).join('')}
    <tr class="total"><td>Total de saídas</td>${totD.map(v => `<td class="num neg">${brlN(v)}</td>`).join('')}<td class="num neg">${brlN(soma(totD))}</td></tr>
    <tr class="total"><td>Resultado do mês</td>${totR.map((v, i) => `<td class="num ${v - totD[i] < 0 ? 'neg' : 'pos'}">${brlN(v - totD[i])}</td>`).join('')}<td class="num">${brlN(soma(totR) - soma(totD))}</td></tr>
    <tr class="saldo"><td>Saldo final</td>${fim.map(v => `<td class="num ${v < 0 ? 'neg' : ''}">${brlN(v)}</td>`).join('')}<td class="num">${brlN(fim[11])}</td></tr>
  </tbody></table></div></div>`;
  $('#fx-ano').onchange = e => { state.ano = +e.target.value; render(); };
  $('#fx-proj').onchange = e => { state.projetar = e.target.checked; render(); };
  if (window.Chart) charts.push(new Chart($('#ch-fx'), { type: 'line', data: { labels: MESES, datasets: [{ label: 'Saldo final', data: fim, borderColor: '#520f24', backgroundColor: 'rgba(82,15,36,.08)', fill: true, tension: .3,
    segment: { borderDash: c => futuro(c.p1DataIndex + 1) && proj ? [6, 4] : undefined } }] },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => brl(c.raw) } } }, scales: { y: { ticks: { callback: v => brl(v) } } } } }));
};

// ================================================================= BALANCETE
VIEWS.balancete = () => {
  const b = state.bal || (state.bal = { de: `${ANO_ATUAL}-${pad(MES_ATUAL)}-01`, ate: ultimoDia(ANO_ATUAL, MES_ATUAL) });
  const per = lancValidos().filter(l => l.data >= b.de && l.data <= b.ate);
  const ant = diaAnterior(b.de);
  const sA = { Banco: saldoAte(ant, 'Banco'), Caixa: saldoAte(ant, 'Caixa') };
  const sF = { Banco: saldoAte(b.ate, 'Banco'), Caixa: saldoAte(b.ate, 'Caixa') };
  const grupo = t => contasOrd(t).map(c => [c, r2(per.filter(l => l.conta_id == c.id).reduce((s, l) => s + l.valor, 0))]).filter(x => x[1]);
  const R = grupo('R'), D = grupo('D');
  const tR = r2(R.reduce((s, x) => s + x[1], 0)), tD = r2(D.reduce((s, x) => s + x[1], 0));
  const linhas = (g, t) => g.map(([c, v]) => `<tr><td>${esc(c.codigo)}</td><td>${esc(c.nome)}</td><td class="num">${brl(v)}</td><td class="num muted">${t ? (v / t * 100).toFixed(1) : 0}%</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Sem movimento</td></tr>';
  const cfg = state.config || {};
  acoes(`<label class="inline">Período <select id="b-preset" class="inline"><option value="">Personalizado</option>
      ${MESES_L.map((m, i) => `<option value="m${i + 1}">${m}/${state.ano}</option>`).join('')}
      ${[1, 2, 3, 4].map(t => `<option value="t${t}">${t}º trimestre/${state.ano}</option>`).join('')}<option value="s1">1º semestre/${state.ano}</option><option value="s2">2º semestre/${state.ano}</option><option value="a">Ano ${state.ano}</option></select></label>
    <input type="date" id="b-de" class="inline" value="${b.de}"> a <input type="date" id="b-ate" class="inline" value="${b.ate}">
    <button class="btn btn-primary" onclick="window.print()">Imprimir / PDF</button>`);
  $('#view').innerHTML = `<div class="card">
    <div class="doc-head"><img src="img/brasao.png" alt=""><div><h2>Balancete Financeiro</h2>
      <p><b>${esc(cfg.nome_loja || '')}</b> · Or∴ de ${esc(cfg.oriente || '')} · ${esc(cfg.potencia || '')} · ${esc(cfg.rito || '')}</p>
      <p>Período: ${dataBR(b.de)} a ${dataBR(b.ate)} · Emitido em ${dataBR(hojeISO())}</p></div></div>
    <div class="table-wrap"><table>
      <thead><tr><th colspan="2">Disponibilidades</th><th class="num">Saldo anterior (${dataBR(ant)})</th><th class="num">Saldo final (${dataBR(b.ate)})</th></tr></thead>
      <tbody><tr><td colspan="2">Banco</td><td class="num">${brl(sA.Banco)}</td><td class="num">${brl(sF.Banco)}</td></tr>
      <tr><td colspan="2">Caixa (espécie)</td><td class="num">${brl(sA.Caixa)}</td><td class="num">${brl(sF.Caixa)}</td></tr>
      <tr class="saldo"><td colspan="2">Total disponível</td><td class="num">${brl(sA.Banco + sA.Caixa)}</td><td class="num">${brl(sF.Banco + sF.Caixa)}</td></tr></tbody></table></div>
    <h3 style="color:var(--verde);margin:22px 0 6px">Receitas</h3>
    <div class="table-wrap"><table><thead><tr><th style="width:70px">Código</th><th>Conta</th><th class="num">Valor</th><th class="num">%</th></tr></thead>
      <tbody>${linhas(R, tR)}</tbody><tfoot><tr><td colspan="2">Total das receitas</td><td class="num pos">${brl(tR)}</td><td></td></tr></tfoot></table></div>
    <h3 style="color:var(--vermelho);margin:22px 0 6px">Despesas</h3>
    <div class="table-wrap"><table><thead><tr><th style="width:70px">Código</th><th>Conta</th><th class="num">Valor</th><th class="num">%</th></tr></thead>
      <tbody>${linhas(D, tD)}</tbody><tfoot><tr><td colspan="2">Total das despesas</td><td class="num neg">${brl(tD)}</td><td></td></tr></tfoot></table></div>
    <h3 style="margin:22px 0 6px;color:var(--vinho)">Demonstrativo</h3>
    <table><tbody>
      <tr><td>Saldo anterior</td><td class="num">${brl(sA.Banco + sA.Caixa)}</td></tr>
      <tr><td>(+) Receitas do período</td><td class="num pos">${brl(tR)}</td></tr>
      <tr><td>(−) Despesas do período</td><td class="num neg">${brl(tD)}</td></tr>
      <tr class="total"><td>Resultado do período (${tR - tD >= 0 ? 'superávit' : 'déficit'})</td><td class="num ${tR - tD < 0 ? 'neg' : 'pos'}">${brl(tR - tD)}</td></tr>
      <tr class="saldo"><td>Saldo final</td><td class="num">${brl(sF.Banco + sF.Caixa)}</td></tr></tbody></table>
    ${Math.abs(r2(sA.Banco + sA.Caixa + tR - tD) - r2(sF.Banco + sF.Caixa)) > 0.01 ? '<p class="neg">Atenção: diferença na conferência de saldos.</p>' : ''}
    <div class="assinaturas"><div>${esc(cfg.tesoureiro || 'Tesoureiro')}<br>Tesoureiro</div><div>${esc(cfg.veneravel || 'Venerável Mestre')}<br>Venerável Mestre</div><div>Comissão de Finanças</div></div>
  </div>`;
  const set = (de, ate) => { state.bal = { de, ate }; render(); };
  $('#b-de').onchange = e => set(e.target.value, b.ate);
  $('#b-ate').onchange = e => set(b.de, e.target.value);
  $('#b-preset').onchange = e => { const v = e.target.value, a = state.ano; if (!v) return;
    if (v === 'a') return set(`${a}-01-01`, `${a}-12-31`);
    const n = +v.slice(1); const [m1, m2] = v[0] === 'm' ? [n, n] : v[0] === 't' ? [n * 3 - 2, n * 3] : [n * 6 - 5, n * 6];
    set(`${a}-${pad(m1)}-01`, ultimoDia(a, m2)); };
};

// ================================================================= ORÇAMENTO
VIEWS.orcamento = () => {
  const ano = state.ano; const rec = contasOrd('R').filter(c => c.ativa), desp = contasOrd('D').filter(c => c.ativa);
  const get = (c, m) => { const o = state.orc.find(o => +o.ano === ano && o.conta_id == c.id && +o.mes === m); return o ? num(o.valor) : 0; };
  const linha = c => `<tr data-c="${c.id}"><td style="min-width:220px">${esc(c.codigo)} ${esc(c.nome)}</td>
    ${MESES.map((x, k) => `<td><input data-m="${k + 1}" inputmode="decimal" value="${get(c, k + 1) ? brlN(get(c, k + 1)) : ''}"></td>`).join('')}
    <td class="num tot"></td><td><button class="icon-btn" data-rep="${c.id}" title="Repetir o valor de Jan em todos os meses">⇉</button></td></tr>`;
  acoes(`<label class="inline">Ano <select id="o-ano" class="inline">${optAnos(ano)}</select></label>
    <button class="btn" id="o-sug">Sugerir pelo ano anterior</button><button class="btn" id="o-mens">Mensalidades pelos Irmãos ativos</button>
    <button class="btn btn-primary" id="o-salvar">Salvar previsão</button>`);
  $('#view').innerHTML = `<div class="card"><h2>Previsão orçamentária — ${ano}<span class="spacer"></span><span class="muted" style="font-size:12px;font-weight:500">Digite os valores previstos. ⇉ repete o valor de Janeiro no ano todo.</span></h2>
    <div class="table-wrap"><table class="orc"><thead><tr><th>Conta</th>${MESES.map(m => `<th class="num">${m}</th>`).join('')}<th class="num">Total</th><th></th></tr></thead>
    <tbody><tr class="sub"><td colspan="15">RECEITAS PREVISTAS</td></tr>${rec.map(linha).join('')}<tr class="total" id="o-tr"></tr>
    <tr class="sub"><td colspan="15">DESPESAS PREVISTAS</td></tr>${desp.map(linha).join('')}<tr class="total" id="o-td"></tr>
    <tr class="saldo" id="o-res"></tr></tbody></table></div></div>
    <div class="card"><h2>Previsto × realizado — ${ano}</h2><div id="o-comp"></div></div>`;

  const lerGrid = () => { const g = {}; $$('tr[data-c]').forEach(tr => g[tr.dataset.c] = $$('input', tr).map(i => r2(parseValor(i.value)))); return g; };
  const totais = () => {
    const g = lerGrid(); const tm = ids => MESES.map((x, k) => ids.reduce((s, id) => s + (g[id]?.[k] || 0), 0));
    $$('tr[data-c]').forEach(tr => $('.tot', tr).textContent = brlN(g[tr.dataset.c].reduce((a, b) => a + b, 0)));
    const r = tm(rec.map(c => c.id)), d = tm(desp.map(c => c.id)); const s = a => a.reduce((x, y) => x + y, 0);
    $('#o-tr').innerHTML = `<td>Total receitas</td>${r.map(v => `<td class="num">${brlN(v)}</td>`).join('')}<td class="num">${brlN(s(r))}</td><td></td>`;
    $('#o-td').innerHTML = `<td>Total despesas</td>${d.map(v => `<td class="num">${brlN(v)}</td>`).join('')}<td class="num">${brlN(s(d))}</td><td></td>`;
    $('#o-res').innerHTML = `<td>Resultado previsto</td>${r.map((v, k) => `<td class="num ${v - d[k] < 0 ? 'neg' : ''}">${brlN(v - d[k])}</td>`).join('')}<td class="num ${s(r) - s(d) < 0 ? 'neg' : ''}">${brlN(s(r) - s(d))}</td><td></td>`;
  };
  $('#view').addEventListener('input', e => { if (e.target.matches('.orc input')) totais(); });
  $$('[data-rep]').forEach(b => b.onclick = () => { const ins = $$('input', b.closest('tr')); ins.forEach(i => i.value = ins[0].value); totais(); });
  $('#o-ano').onchange = e => { state.ano = +e.target.value; render(); };
  $('#o-sug').onclick = () => {
    if (!confirmar(`Preencher com a média mensal realizada em ${ano - 1}? (substitui os valores da tela, sem salvar ainda)`)) return;
    $$('tr[data-c]').forEach(tr => { const v = r2(realizado(ano - 1, null, tr.dataset.c) / 12); $$('input', tr).forEach(i => i.value = v ? brlN(v) : ''); });
    totais(); toast('Sugestão aplicada — revise e clique em Salvar');
  };
  $('#o-mens').onclick = () => {
    const cm = contaMens(); if (!cm) return toast('Nenhuma conta marcada como mensalidade', true);
    const tr = $(`tr[data-c="${cm.id}"]`);
    $$('input', tr).forEach((inp, k) => { const v = state.irmaos.reduce((s, i) => { const st = statusMens(i, ano, k + 1).st; return s + (['isento', 'na'].includes(st) ? 0 : valorMens(i)); }, 0); inp.value = brlN(v); });
    totais(); toast('Mensalidades previstas preenchidas — clique em Salvar');
  };
  $('#o-salvar').onclick = async () => {
    const g = lerGrid(); const rows = [];
    Object.entries(g).forEach(([cid, vs]) => vs.forEach((v, k) => { const ex = state.orc.some(o => +o.ano === ano && o.conta_id == cid && +o.mes === k + 1); if (v || ex) rows.push({ ano, conta_id: +cid, mes: k + 1, valor: v }); }));
    try { await db.upsertOrc(rows); await carregar(['orcamento']); toast('Previsão salva'); render(); } catch (e) { erro(e); }
  };
  totais();

  const comp = g => contasOrd(g).filter(c => previsto(ano, null, c.id) || realizado(ano, null, c.id)).map(c => {
    const p = previsto(ano, null, c.id), r = realizado(ano, null, c.id), pAte = r2(MESES.slice(0, ano === ANO_ATUAL ? MES_ATUAL : 12).reduce((s, x, k) => s + previsto(ano, k + 1, c.id), 0));
    const pct = p ? r / p * 100 : 0;
    return `<tr><td>${esc(c.codigo)} ${esc(c.nome)}</td><td class="num">${brl(p)}</td><td class="num">${brl(pAte)}</td><td class="num">${brl(r)}</td>
      <td class="num ${(g === 'D' ? r > pAte : r < pAte) ? 'neg' : 'pos'}">${brl(r - pAte)}</td><td><div class="barra"><i class="${pct > 100 ? 'over' : ''}" style="width:${Math.min(pct, 100)}%"></i></div></td><td class="num">${pct.toFixed(0)}%</td></tr>`; }).join('');
  $('#o-comp').innerHTML = `<div class="table-wrap"><table><thead><tr><th>Conta</th><th class="num">Previsto ano</th><th class="num">Previsto até ${ano === ANO_ATUAL ? MESES[MES_ATUAL - 1] : 'Dez'}</th><th class="num">Realizado</th><th class="num">Diferença</th><th>Execução</th><th class="num">%</th></tr></thead>
    <tbody><tr class="sub"><td colspan="7">RECEITAS</td></tr>${comp('R') || '<tr><td colspan="7" class="empty">—</td></tr>'}<tr class="sub"><td colspan="7">DESPESAS</td></tr>${comp('D') || '<tr><td colspan="7" class="empty">—</td></tr>'}</tbody></table></div>`;
};

// ================================================================= CONFIGURAÇÕES
VIEWS.config = () => {
  const c = state.config || {};
  $('#view').innerHTML = `<div class="card"><h2>Dados da Loja e da Tesouraria</h2><form id="fc"><div class="grid3">
      <label class="span2">Nome da Loja<input name="nome_loja" value="${esc(c.nome_loja || '')}"></label>
      <label>Oriente<input name="oriente" value="${esc(c.oriente || '')}"></label>
      <label>Potência<input name="potencia" value="${esc(c.potencia || '')}"></label>
      <label>Rito<input name="rito" value="${esc(c.rito || '')}"></label>
      <label>Data do saldo inicial<input type="date" name="data_saldo_inicial" value="${c.data_saldo_inicial || ''}"></label>
      <label>Saldo inicial — Banco (R$)<input name="saldo_inicial_banco" inputmode="decimal" value="${brlN(c.saldo_inicial_banco)}"></label>
      <label>Saldo inicial — Caixa (R$)<input name="saldo_inicial_caixa" inputmode="decimal" value="${brlN(c.saldo_inicial_caixa)}"></label>
      <label>Mensalidade padrão (R$)<input name="valor_mensalidade_padrao" inputmode="decimal" value="${brlN(c.valor_mensalidade_padrao)}"></label>
      <label>Dia de vencimento<input type="number" min="1" max="28" name="dia_vencimento" value="${c.dia_vencimento || 10}"></label>
      <label>Tesoureiro (assinatura)<input name="tesoureiro" value="${esc(c.tesoureiro || '')}"></label>
      <label>Venerável Mestre (assinatura)<input name="veneravel" value="${esc(c.veneravel || '')}"></label>
    </div><p class="muted" style="font-size:12px">O saldo inicial é o saldo do banco e do caixa na data informada. Lançamentos anteriores a essa data são ignorados nos cálculos.</p>
    <button class="btn btn-primary">Salvar configurações</button></form></div>
  <div class="card"><h2>Plano de contas<span class="spacer"></span><button class="btn btn-sm btn-primary" id="btn-nova-conta">+ Nova conta</button></h2>
    <div class="table-wrap"><table><thead><tr><th>Código</th><th>Nome</th><th>Tipo</th><th>Mensalidade</th><th>Situação</th><th class="num">Lançamentos</th><th></th></tr></thead><tbody>
    ${contasOrd().map(k => `<tr><td>${esc(k.codigo)}</td><td>${esc(k.nome)}</td><td><span class="badge ${k.tipo === 'R' ? 'b-r' : 'b-d'}">${k.tipo === 'R' ? 'Receita' : 'Despesa'}</span></td>
      <td>${k.mensalidade ? '✔' : ''}</td><td>${k.ativa ? 'Ativa' : '<span class="muted">Inativa</span>'}</td><td class="num">${state.lanc.filter(l => l.conta_id == k.id).length}</td>
      <td><button class="icon-btn" data-ct="${k.id}">✎</button></td></tr>`).join('')}</tbody></table></div></div>
  <div class="card"><h2>Acesso ao sistema</h2><p class="muted" style="margin:0">${DEMO ? 'Modo demonstração: nenhum login é exigido. Ao ligar o Supabase, só entram os e-mails cadastrados na tabela <code>usuarios_autorizados</code> (veja o README).' :
    'Usuários são criados no Supabase (Authentication → Users) e liberados na tabela <code>usuarios_autorizados</code>. Veja o README.'}</p></div>`;
  $('#fc').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    const row = { nome_loja: f.nome_loja.value.trim(), oriente: f.oriente.value.trim(), potencia: f.potencia.value.trim(), rito: f.rito.value.trim(),
      data_saldo_inicial: f.data_saldo_inicial.value || null, saldo_inicial_banco: r2(parseValor(f.saldo_inicial_banco.value)),
      saldo_inicial_caixa: r2(parseValor(f.saldo_inicial_caixa.value)), valor_mensalidade_padrao: r2(parseValor(f.valor_mensalidade_padrao.value)),
      dia_vencimento: Math.min(28, Math.max(1, +f.dia_vencimento.value || 10)), tesoureiro: f.tesoureiro.value.trim(), veneravel: f.veneravel.value.trim() };
    try { await db.update('config', 1, row); await carregar(['config']); toast('Configurações salvas'); render(); } catch (e2) { erro(e2); }
  };
  $('#btn-nova-conta').onclick = () => formConta({});
  $$('[data-ct]').forEach(b => b.onclick = () => formConta(state.contas.find(k => k.id == b.dataset.ct)));
};

function formConta(k) {
  const novo = !k.id;
  modal(novo ? 'Nova conta' : 'Editar conta', `<form id="fk"><div class="grid2">
    <label>Código<input name="codigo" required value="${esc(k.codigo || '')}" placeholder="1.07 ou 2.12"></label>
    <label>Tipo<select name="tipo"><option value="R" ${k.tipo === 'R' ? 'selected' : ''}>Receita</option><option value="D" ${k.tipo === 'D' ? 'selected' : ''}>Despesa</option></select></label>
    <label class="span2">Nome<input name="nome" required value="${esc(k.nome || '')}"></label>
    <label><input type="checkbox" name="mensalidade" class="inline" ${k.mensalidade ? 'checked' : ''}> Usada para mensalidades</label>
    <label><input type="checkbox" name="ativa" class="inline" ${k.ativa !== false ? 'checked' : ''}> Ativa</label></div>
    <div class="modal-actions">${!novo ? '<button type="button" class="btn btn-vermelho left" id="fk-del">Excluir</button>' : ''}<button type="button" class="btn" data-close>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`,
  body => {
    const fm = $('#fk', body);
    if ($('#fk-del', body)) $('#fk-del', body).onclick = async () => {
      if (state.lanc.some(l => l.conta_id == k.id)) return toast('Conta com lançamentos: apenas desative-a.', true);
      if (!confirmar('Excluir esta conta?')) return;
      try { await db.remove('contas', k.id); await carregar(['contas', 'orcamento']); fecharModal(); toast('Conta excluída'); render(); } catch (e) { erro(e); } };
    fm.onsubmit = async e => {
      e.preventDefault();
      const row = { codigo: fm.codigo.value.trim(), nome: fm.nome.value.trim(), tipo: fm.tipo.value, mensalidade: fm.mensalidade.checked && fm.tipo.value === 'R', ativa: fm.ativa.checked };
      if (state.contas.some(x => x.codigo === row.codigo && x.id != k.id)) return toast('Já existe uma conta com esse código', true);
      try { if (novo) await db.insert('contas', [row]); else await db.update('contas', k.id, row);
        await carregar(['contas']); fecharModal(); toast('Conta salva'); render(); } catch (e2) { erro(e2); }
    };
  });
}

// ---------------------------------------------------------------- inicialização
async function abrirApp(email) {
  $('#login').classList.add('hidden');
  $('#user-email').textContent = email;
  try { await carregar(); } catch (e) { erro(e); }
  if (!state.config) {
    $('#app').classList.add('hidden'); $('#login').classList.remove('hidden');
    $('#login-msg').textContent = 'Seu e-mail ainda não foi liberado na tabela usuarios_autorizados do Supabase. Fale com o Tesoureiro/administrador.';
    return;
  }
  $('#app').classList.remove('hidden');
  const tab = (location.hash || '').slice(1);
  ir(VIEWS[tab] ? tab : 'painel');
}

function init() {
  $$('#nav button').forEach(b => b.onclick = () => ir(b.dataset.tab));
  $('#menu-btn').onclick = () => $('#sidebar').classList.toggle('open');

  if (DEMO) {
    $('#demo-banner').classList.remove('hidden');
    $('#btn-sair').classList.add('hidden');
    $('#btn-reset-demo').onclick = async () => { if (!confirmar('Apagar tudo e restaurar os dados de exemplo?')) return; DemoDB.reset(); await carregar(); render(); toast('Exemplo restaurado'); };
    abrirApp('Modo demonstração');
    return;
  }
  if (!window.supabase) { document.body.innerHTML = '<p style="padding:30px">Não foi possível carregar a biblioteca do Supabase. Verifique a internet.</p>'; return; }
  sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY);

  $('#login-form').onsubmit = async e => {
    e.preventDefault(); $('#login-msg').textContent = 'Entrando…';
    const { data, error } = await sb.auth.signInWithPassword({ email: $('#login-email').value.trim(), password: $('#login-senha').value });
    if (error) { $('#login-msg').textContent = 'E-mail ou senha inválidos.'; return; }
    $('#login-msg').textContent = ''; abrirApp(data.user.email);
  };
  $('#btn-esqueci').onclick = async () => {
    const email = $('#login-email').value.trim();
    if (!email) { $('#login-msg').textContent = 'Digite seu e-mail acima e clique novamente.'; return; }
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    $('#login-msg').textContent = error ? 'Não foi possível enviar: ' + error.message : 'Se o e-mail estiver cadastrado, você receberá um link para criar nova senha.';
  };
  $('#btn-sair').onclick = async () => { await sb.auth.signOut(); location.hash = ''; location.reload(); };

  sb.auth.onAuthStateChange(async (ev) => {
    if (ev === 'PASSWORD_RECOVERY') {
      const nova = prompt('Digite sua nova senha (mínimo 8 caracteres):');
      if (nova && nova.length >= 8) { const { error } = await sb.auth.updateUser({ password: nova }); alert(error ? 'Erro: ' + error.message : 'Senha alterada!'); }
    }
  });
  sb.auth.getSession().then(({ data }) => {
    if (data.session) abrirApp(data.session.user.email);
    else $('#login').classList.remove('hidden');
  });
}

document.addEventListener('DOMContentLoaded', init);
})();
