/**
 * @fileoverview Aplicação cliente nativa Vanilla JS para o painel executivo Radar 4966.
 * Consome data/dashboard_data.json e renderiza a Visão 1 (Panorama Sistêmico Bacen) e a
 * Visão 2 (Estudo de Caso Singular sob Res. CMN nº 4.966 e Res. BCB nº 352), incluindo
 * tema Claro/Escuro, impressão PDF (relatório completo e modais isolados), matriz de
 * migração de estágios, mapa de quadrantes por modalidade, ponte DRE-Capital e simulador What-If.
 */

// ============================================================================
// Utilitários de Formatação 100% PT-BR (Intl.NumberFormat)
// ============================================================================

const fmtBRL0 = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
});

const fmtNum = (valor, casas = 2) => {
  if (valor === undefined || valor === null || Number.isNaN(Number(valor))) return '--';
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  }).format(Number(valor));
};

const formatarMoeda = (valor) => {
  if (valor === undefined || valor === null || Number.isNaN(Number(valor))) return 'R$ --';
  return fmtBRL0.format(Number(valor));
};

const formatarMilhoes = (valor, casas = 1) => {
  if (valor === undefined || valor === null || Number.isNaN(Number(valor))) return 'R$ --';
  const mi = Number(valor) / 1_000_000;
  return `R$ ${fmtNum(mi, casas)}M`;
};

const formatarBilhoes = (valor) => {
  if (valor === undefined || valor === null || Number.isNaN(Number(valor))) return 'R$ --';
  const num = Number(valor);
  if (Math.abs(num) >= 1_000_000_000_000) {
    return `R$ ${fmtNum(num / 1_000_000_000_000, 2)} Tri`;
  }
  return `R$ ${fmtNum(num / 1_000_000_000, 2)} Bi`;
};

const formatarPct = (valor, casas = 2) => {
  if (valor === undefined || valor === null || Number.isNaN(Number(valor))) return '--%';
  return `${fmtNum(valor, casas)}%`;
};

const formatarPP = (valor, casas = 2) => {
  if (valor === undefined || valor === null || Number.isNaN(Number(valor))) return '-- p.p.';
  const num = Number(valor);
  const sinal = num > 0 ? '+' : '';
  return `${sinal}${fmtNum(num, casas)} p.p.`;
};

const formatarMult = (valor, casas = 3) => {
  if (valor === undefined || valor === null || Number.isNaN(Number(valor))) return '--x';
  return `${fmtNum(valor, casas)}x`;
};

const formatarTrimestre = (isoDate) => {
  const dt = new Date(`${isoDate}T00:00:00`);
  const m = dt.getMonth() + 1;
  const tri = m <= 3 ? '1T' : m <= 6 ? '2T' : m <= 9 ? '3T' : '4T';
  return `${tri}/${dt.getFullYear()}`;
};

const formatarMesAnoCurto = (isoDate) => {
  const dt = new Date(`${isoDate}T00:00:00`);
  return dt.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', '');
};

// ============================================================================
// Estado Global, Paleta e Tema Reativo (Dark / Light / Print)
// ============================================================================

const CORES = {
  azul: '#3b82f6',
  azulClaro: '#60a5fa',
  verde: '#10b981',
  verdeClaro: '#34d399',
  amarelo: '#f59e0b',
  vermelho: '#ef4444',
  vermelhoClaro: '#f87171',
  roxo: '#8b5cf6',
  ciano: '#06b6d4',
  cianoClaro: '#38bdf8',
  laranja: '#ea580c',
};

const estadoUI = {
  modo: 'macro',
  aba: 'pane-post-executivo',
  periodo: 'all',
  lente: 'geral',
  tema: 'dark',
  temaAntesImpressao: null,
  modoEstagios: 'nominal',
  modoVintages: 'anuais',
  visaoVintages: 'chart',
  filtroSegMacro: 'todos',
  filtroAnoMacro: 'todos',
  ultimoFocoModal: null,
};

const seriesBenchmarkingAtivas = {
  'singular-ap': true,
  'singular-prov': true,
  sncc: true,
  singulares: false,
  sfn: false,
  'credijequitinhonha-trim': false,
};

let dadosGlobais = null;

// Instâncias Chart.js
const charts = {
  macroHistorico: null,
  macroREF: null,
  quebra4966: null,
  historicoAP: null,
  reguaCobertura: null,
  estagios: null,
  mixSetorial: null,
  garantias: null,
  dispersaoLinhas: null,
  vintages: null,
  ponteDRE: null,
};

const obterTemaGrafico = () => {
  const isLight = document.documentElement.getAttribute('data-theme') === 'light';
  return {
    isLight,
    text: isLight ? '#334155' : '#cbd5e1',
    muted: isLight ? '#475569' : '#94a3b8',
    grid: isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.07)',
    border: isLight ? '#ffffff' : '#0f172a',
    tooltipBg: isLight ? 'rgba(15, 23, 42, 0.94)' : 'rgba(15, 23, 42, 0.96)',
    labelOnCanvas: isLight ? '#0f172a' : '#f8fafc',
  };
};

const aplicarDefaultsChart = () => {
  if (!window.Chart) return;
  const t = obterTemaGrafico();
  Chart.defaults.color = t.muted;
  Chart.defaults.borderColor = t.grid;
  Chart.defaults.font.family = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  Chart.defaults.plugins.tooltip.backgroundColor = t.tooltipBg;
  Chart.defaults.plugins.tooltip.titleColor = '#ffffff';
  Chart.defaults.plugins.tooltip.bodyColor = '#e2e8f0';
  Chart.defaults.plugins.tooltip.borderColor = '#334155';
  Chart.defaults.plugins.tooltip.borderWidth = 1;
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 6;
};

// ============================================================================
// Ponto de Entrada
// ============================================================================

document.addEventListener('DOMContentLoaded', async () => {
  aplicarDefaultsChart();
  configurarModais();
  configurarTemaEImpressao();

  try {
    const resposta = await fetch('data/dashboard_data.json');
    if (!resposta.ok) {
      throw new Error(`Erro HTTP ao carregar dados: ${resposta.status}`);
    }
    dadosGlobais = await resposta.json();
    inicializarDashboard(dadosGlobais);
  } catch (erro) {
    console.error('Falha ao carregar dashboard_data.json:', erro);
    const wrapper = document.querySelector('.content-wrapper');
    if (wrapper) {
      wrapper.innerHTML = `
        <div class="alert-callout">
          <div class="alert-callout-content">
            <h4>Erro ao Carregar Dados Compilados</h4>
            <p>Não foi possível carregar <code>dashboard_data.json</code>. Execute <code>uv run python -m src.pipeline --stage all</code>.</p>
          </div>
        </div>
      `;
    }
  }
});

function inicializarDashboard(dados) {
  configurarSeletorModo(dados);
  configurarNavegacaoAbas(dados);
  configurarFiltroPeriodos(dados);
  configurarSeletorBenchmarking(dados);
  configurarAlternadorEstagios(dados);
  configurarAlternadorVintages(dados);
  configurarFiltrosTabelaMacro(dados);
  configurarLenteExecutiva(dados);

  renderizarVisaoMacro(dados);
  preencherMetadadosEKpisSingular(dados);
  renderizarPainelTransicao(dados);
  renderizarTodosGraficosSingular(dados);
  renderizarDecomposicaoAP(dados);
  renderizarTabelaECLEstagios(dados);
  renderizarMatrizMigracao(dados);
  renderizarTabelaLinhasCredito(dados);
  renderizarPonteDRE(dados);
  inicializarSimuladorCapital(dados);
  preencherModalBriefing(dados);
  preencherModalMatriz(dados);
  atualizarCabecalhoPorModo(dados);
  atualizarLenteExecutiva(dados);
}

function renderizarTodosGraficos(dados) {
  aplicarDefaultsChart();
  renderizarGraficoMacroHistorico(dados);
  renderizarGraficoMacroREF(dados);
  renderizarEstudoQuebra4966(dados.estudo_impacto_4966_sncc);
  renderizarTodosGraficosSingular(dados);
  renderizarPonteDRE(dados);
}

function renderizarTodosGraficosSingular(dados) {
  renderizarGraficoHistoricoAPProv(obterSerieTemporalFiltrada(dados), dados);
  renderizarReguaCobertura(dados);
  renderizarEvolucaoEstagios(obterEstagiosFiltrados(dados));
  renderizarMixSetorialERegional(dados);
  renderizarDispersaoLinhas(dados);
  renderizarMatrizSafras(dados);
}

// ============================================================================
// Tema Claro / Escuro & Impressão PDF Inteligente
// ============================================================================

function configurarTemaEImpressao() {
  const btnTheme = document.getElementById('btn-toggle-theme');
  const labelTheme = document.getElementById('label-theme');
  const btnExportPdf = document.getElementById('btn-export-pdf');

  const aplicarTema = (tema) => {
    estadoUI.tema = tema;
    document.documentElement.setAttribute('data-theme', tema);
    if (labelTheme) {
      labelTheme.textContent = tema === 'light' ? 'Tema Escuro' : 'Tema Claro';
    }
    if (dadosGlobais) {
      renderizarTodosGraficos(dadosGlobais);
    }
  };

  if (btnTheme) {
    btnTheme.addEventListener('click', () => {
      aplicarTema(estadoUI.tema === 'dark' ? 'light' : 'dark');
    });
  }

  if (btnExportPdf) {
    btnExportPdf.addEventListener('click', () => {
      document.body.classList.remove('printing-modal');
      window.print();
    });
  }

  window.addEventListener('beforeprint', () => {
    estadoUI.temaAntesImpressao = estadoUI.tema;
    if (estadoUI.tema !== 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
      if (dadosGlobais) renderizarTodosGraficos(dadosGlobais);
    }
  });

  window.addEventListener('afterprint', () => {
    document.body.classList.remove('printing-modal');
    if (estadoUI.temaAntesImpressao && estadoUI.temaAntesImpressao !== 'light') {
      document.documentElement.setAttribute('data-theme', estadoUI.temaAntesImpressao);
      if (dadosGlobais) renderizarTodosGraficos(dadosGlobais);
    }
    estadoUI.temaAntesImpressao = null;
  });
}

// ============================================================================
// Seletor de Modo (Visão 1 Macro vs. Visão 2 Singular) e Cabeçalho Dinâmico
// ============================================================================

function atualizarCabecalhoPorModo(dados) {
  const headerTitle = document.getElementById('main-header-title');
  const headerSubtitle = document.getElementById('main-header-subtitle');
  const badgeMode = document.getElementById('badge-mode-type');
  const elMetaComp = document.getElementById('meta-competencia');
  const elPrimLabel = document.getElementById('meta-primary-label');
  const elPrimVal = document.getElementById('meta-primary-value');
  const elSecLabel = document.getElementById('meta-secondary-label');
  const elSecVal = document.getElementById('meta-secondary-value');

  const dtFech = new Date(`${dados.metadata.competencia_mais_recente}T00:00:00`);
  const mesAno = dtFech.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '').toUpperCase();
  if (elMetaComp) elMetaComp.textContent = mesAno;

  if (estadoUI.modo === 'macro') {
    const snccReg = (dados.benchmarking_ifdata || []).filter((i) => i.segmento_analise === 'SNCC Consolidado');
    const ultSNCC = snccReg[snccReg.length - 1] || {};

    if (headerTitle) headerTitle.textContent = 'Radar 4966 — Panorama Sistêmico Nacional';
    if (headerSubtitle) {
      headerSubtitle.textContent =
        'Inteligência Macroprudencial de Crédito | SFN, Grandes Bancos e Sistema Cooperativo (SNCC) | Séries Oficiais Bacen 2020 a 06/2026';
    }
    if (badgeMode) {
      badgeMode.textContent = 'Visão 1: Panorama Sistêmico Bacen';
      badgeMode.className = 'brand-badge';
    }
    if (elPrimLabel) elPrimLabel.textContent = 'Carteira SNCC';
    if (elPrimVal) elPrimVal.textContent = formatarBilhoes(ultSNCC.carteira_total_bacen);
    if (elSecLabel) elSecLabel.textContent = 'Fonte';
    if (elSecVal) {
      elSecVal.textContent = '100% Séries Oficiais Bacen';
      elSecVal.className = 'meta-success';
    }
  } else {
    const kpis = dados.kpis_topo;
    const cap = dados.simulador_capital_base;
    const folga = Number(cap.indice_capital_atual_pct) - 10.5;

    if (headerTitle) headerTitle.textContent = 'Radar 4966 — Estudo de Caso: Sicoob Credijequitinhonha';
    if (headerSubtitle) {
      headerSubtitle.textContent =
        'Gestão de Risco de Crédito, ECL e Capital Regulatório | Resolução CMN nº 4.966 e Resolução BCB nº 352 | Capelinha - MG';
    }
    if (badgeMode) {
      badgeMode.textContent = 'Visão 2: Estudo de Caso Singular (PoC)';
      badgeMode.className = 'brand-badge highlight';
    }
    if (elPrimLabel) elPrimLabel.textContent = 'Carteira Conciliada';
    if (elPrimVal) elPrimVal.textContent = formatarMilhoes(kpis.carteira_ativa);
    if (elSecLabel) elSecLabel.textContent = 'Basileia';
    if (elSecVal) {
      elSecVal.textContent = `${formatarPct(cap.indice_capital_atual_pct)} (${formatarPP(folga)})`;
      elSecVal.className = 'meta-success';
    }
  }
}

function configurarSeletorModo(dados) {
  const btnMacro = document.getElementById('btn-mode-macro');
  const btnCoop = document.getElementById('btn-mode-coop');
  const secMacro = document.getElementById('section-view-macro');
  const secCoop = document.getElementById('section-view-coop');

  const alternar = (novoModo) => {
    estadoUI.modo = novoModo;
    const isMacro = novoModo === 'macro';

    btnMacro?.classList.toggle('active', isMacro);
    btnMacro?.setAttribute('aria-selected', String(isMacro));
    btnCoop?.classList.toggle('active', !isMacro);
    btnCoop?.setAttribute('aria-selected', String(!isMacro));

    secMacro?.classList.toggle('active', isMacro);
    secCoop?.classList.toggle('active', !isMacro);

    atualizarCabecalhoPorModo(dados);

    requestAnimationFrame(() => {
      Object.values(charts).forEach((inst) => {
        if (inst) inst.resize();
      });
    });
  };

  btnMacro?.addEventListener('click', () => alternar('macro'));
  btnCoop?.addEventListener('click', () => alternar('coop'));
}

// ============================================================================
// Navegação por Abas (Visão 2) e Visibilidade Contextual do Recorte Temporal
// ============================================================================

function configurarNavegacaoAbas() {
  const botoes = document.querySelectorAll('.tab-btn');
  const paineis = document.querySelectorAll('.tab-pane');
  const filtroTemporal = document.getElementById('period-filter-group');

  botoes.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-target');
      estadoUI.aba = targetId;

      botoes.forEach((b) => {
        const ativo = b === btn;
        b.classList.toggle('active', ativo);
        b.setAttribute('aria-selected', String(ativo));
      });
      paineis.forEach((p) => p.classList.toggle('active', p.id === targetId));

      // Ocultar recorte mensal na Aba 3 (Safras e Simulador não usam filtro temporal mensal)
      if (filtroTemporal) {
        filtroTemporal.classList.toggle('is-hidden', targetId === 'pane-safras-capital');
      }

      requestAnimationFrame(() => {
        Object.values(charts).forEach((inst) => {
          if (inst) inst.resize();
        });
      });
    });
  });
}

// ============================================================================
// Filtros Temporais Compartilhados (Preservados no Benchmarking Quádruplo)
// ============================================================================

function obterSerieTemporalFiltrada(dados) {
  const serie = dados.serie_temporal_mensal || [];
  if (estadoUI.periodo === 'pre') return serie.filter((s) => s.data_fechamento < '2025-01-01');
  if (estadoUI.periodo === 'post') return serie.filter((s) => s.data_fechamento >= '2025-01-01');
  if (estadoUI.periodo === '12m') return serie.slice(-12);
  return serie;
}

function obterEstagiosFiltrados(dados) {
  const serie = dados.evolucao_estagios_mensal || [];
  if (estadoUI.periodo === 'pre') return serie.filter((e) => e.data_fechamento < '2025-01-01');
  if (estadoUI.periodo === 'post') return serie.filter((e) => e.data_fechamento >= '2025-01-01');
  if (estadoUI.periodo === '12m') return serie.slice(-12);
  return serie;
}

function configurarFiltroPeriodos(dados) {
  const chips = document.querySelectorAll('.filter-chip');
  chips.forEach((chip) => {
    chip.addEventListener('click', () => {
      chips.forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      estadoUI.periodo = chip.getAttribute('data-period') || 'all';

      renderizarGraficoHistoricoAPProv(obterSerieTemporalFiltrada(dados), dados);
      renderizarEvolucaoEstagios(obterEstagiosFiltrados(dados));
    });
  });
}

// ============================================================================
// Lente Executiva por Papel C-Level (Integrada no Fluxo da Visão 2)
// ============================================================================

function configurarLenteExecutiva(dados) {
  const chips = document.querySelectorAll('.lens-chip');
  chips.forEach((chip) => {
    chip.addEventListener('click', () => {
      chips.forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      estadoUI.lente = chip.getAttribute('data-lens') || 'geral';
      atualizarLenteExecutiva(dados);
    });
  });
}

function atualizarLenteExecutiva(dados) {
  const el = document.getElementById('role-lens-brief');
  if (!el) return;

  const kpis = dados.kpis_topo;
  const ponte = dados.ponte_dre_capital_12m || {};
  const mig = (dados.matriz_migracao_estagios && dados.matriz_migracao_estagios.resumo) || {};
  const est2 = (dados.resumo_ecl_por_estagio || []).find((e) => e.estagio === 2) || {};
  const snccReg = (dados.benchmarking_ifdata || []).filter((i) => i.segmento_analise === 'SNCC Consolidado');
  const apSNCC = snccReg.length ? Number(snccReg[snccReg.length - 1].percentual_ap_ifdata) * 100 : 5.68;
  const deltaSNCC = Number(kpis.taxa_ativo_problematico_pct) - apSNCC;

  const linhas = [...(dados.dispersao_linhas || [])].sort(
    (a, b) => Number(b.taxa_risco_linha) - Number(a.taxa_risco_linha)
  );
  const linhaMaiorRisco = linhas[0] || { nome_linha: 'Carteira', taxa_risco_linha: 0 };

  const textos = {
    geral: `<strong>Agenda Integrada do Comitê:</strong> Carteira conciliada em <strong>${formatarMoeda(kpis.carteira_ativa)}</strong>, AP em <strong>${formatarPct(kpis.taxa_ativo_problematico_pct)}</strong> (${formatarPP(deltaSNCC)} vs. SNCC), cobertura integral de ECL (<strong>${formatarMult(kpis.indice_cobertura_ecl)}</strong>), CoR 12M de <strong>${formatarPct(kpis.percentual_cor_12m)}</strong> e Basileia confortável em <strong>${formatarPct(ponte.indice_basileia_pct)}</strong>.`,
    ceo: `<strong>Foco CEO e Conselho:</strong> Preservar as sobras acumuladas de <strong>${formatarMoeda(ponte.sobras_liquidas_12m)}</strong> e sustentar a Basileia acima da meta interna de <strong>15,00%</strong> (atual <strong>${formatarPct(ponte.indice_basileia_pct)}</strong>, folga de ${formatarPP(ponte.margem_solvencia_pp)}). Reforçar ao Conselho que o avanço setorial do AP é macroeconômico, não causado pela Res. 4.966.`,
    cro: `<strong>Foco CRO (Riscos):</strong> Monitorar os <strong>${est2.qtd_contratos || 0} contratos em Estágio 2 (SICR)</strong> (${formatarMoeda(est2.saldo_devedor)}, PD média ${formatarPct(est2.pd_media_ponderada_pct)}). No mês, <strong>${mig.deterioracao_sicr_contratos || 0} contratos</strong> migraram S1→S2 (${formatarMoeda(mig.deterioracao_sicr_saldo)}) enquanto <strong>${mig.cura_contratos || 0}</strong> curaram para S1 (${formatarMoeda(mig.cura_saldo)}).`,
    cfo: `<strong>Foco CFO (DRE e Capital):</strong> Despesa bruta PDD 12M de <strong>${formatarMoeda(ponte.despesa_bruta_pdd_12m)}</strong> mitigada por <strong>${formatarMoeda(ponte.recuperacao_credito_12m)}</strong> em recuperações, fechando em CoR líquido de <strong>${formatarPct(kpis.percentual_cor_12m)}</strong>. Acompanhar o escalonamento do ajuste inicial de <strong>${formatarMilhoes(dados.perfil_institucional?.transicao_resolucao_cmn_4966?.ajuste_balanco_abertura_brl || 3210000, 2)}</strong> no PR sob a Res. BCB 352.`,
    cco: `<strong>Foco CCO (Comercial):</strong> Atuar na recuperação dos <strong>${formatarMoeda(kpis.saldo_over90)}</strong> em Over90 (<strong>${formatarPct(kpis.percentual_over90_no_ap_pct)}</strong> do AP) e reprecificar modalidades de maior provisão como <strong>${linhaMaiorRisco.nome_linha}</strong> (${formatarPct(linhaMaiorRisco.taxa_risco_linha)}), priorizando novas concessões com alienação fiduciária e penhor.`,
  };

  el.innerHTML = textos[estadoUI.lente] || textos.geral;
}

// ============================================================================
// VISÃO 1: Panorama Sistêmico Nacional (100% Dinâmico a partir do JSON)
// ============================================================================

function renderizarVisaoMacro(dados) {
  const ifdata = dados.benchmarking_ifdata || [];
  const refData = dados.benchmarking_ref || [];

  const sfnList = ifdata.filter((i) => i.segmento_analise === 'SFN Total');
  const snccList = ifdata.filter((i) => i.segmento_analise === 'SNCC Consolidado');
  const singList = ifdata.filter((i) => i.segmento_analise === 'Cooperativas Singulares');

  const ultSFN = sfnList[sfnList.length - 1] || {};
  const ultSNCC = snccList[snccList.length - 1] || {};
  const ultSing = singList[singList.length - 1] || {};

  // Base 5 anos antes (20 trimestres atrás) para cálculo dinâmico de expansão 5A
  const baseSFN5A = sfnList[Math.max(0, sfnList.length - 21)] || sfnList[0] || {};
  const baseSNCC5A = snccList[Math.max(0, snccList.length - 21)] || snccList[0] || {};
  const crescSFN5A = baseSFN5A.carteira_total_bacen
    ? ((ultSFN.carteira_total_bacen - baseSFN5A.carteira_total_bacen) / baseSFN5A.carteira_total_bacen) * 100
    : 0;
  const crescSNCC5A = baseSNCC5A.carteira_total_bacen
    ? ((ultSNCC.carteira_total_bacen - baseSNCC5A.carteira_total_bacen) / baseSNCC5A.carteira_total_bacen) * 100
    : 0;

  const dataRefLabel = ultSFN.data_trimestre ? formatarTrimestre(ultSFN.data_trimestre) : '--';
  const elIntroDate = document.getElementById('macro-intro-date');
  if (elIntroDate) elIntroDate.textContent = dataRefLabel;

  // Card 1: Carteira SFN
  setText('macro-kpi-carteira-sfn', formatarBilhoes(ultSFN.carteira_total_bacen));
  setText('macro-kpi-sfn-data', dataRefLabel);
  setText('macro-kpi-sfn-cresc', `+${formatarPct(crescSFN5A, 1)}`);

  // Card 2: Carteira SNCC
  const shareSNCC = ultSFN.carteira_total_bacen
    ? (ultSNCC.carteira_total_bacen / ultSFN.carteira_total_bacen) * 100
    : 0;
  setText('macro-kpi-carteira-sncc', formatarBilhoes(ultSNCC.carteira_total_bacen));
  setText('macro-kpi-sncc-share', `Participação no SFN: ${formatarPct(shareSNCC, 1)}`);
  setText('macro-kpi-sing-cart', formatarBilhoes(ultSing.carteira_total_bacen));
  setText('macro-kpi-sncc-cresc', `+${formatarPct(crescSNCC5A, 1)}`);

  // Card 3: AP SFN vs SNCC
  const sfnApPct = Number(ultSFN.percentual_ap_ifdata || 0) * 100;
  const snccApPct = Number(ultSNCC.percentual_ap_ifdata || 0) * 100;
  const singApPct = Number(ultSing.percentual_ap_ifdata || 0) * 100;
  const spreadAP = snccApPct - sfnApPct;

  const elAPComp = document.getElementById('macro-kpi-ap-comparativo');
  if (elAPComp) {
    elAPComp.innerHTML = `${formatarPct(sfnApPct)} <span class="kpi-value-vs">vs. ${formatarPct(snccApPct)}</span>`;
  }
  setText('macro-kpi-ap-sub', `SFN (${formatarPct(sfnApPct)}) | SNCC (${formatarPct(snccApPct)})`);
  setText('macro-kpi-ap-sing', formatarPct(singApPct));
  setText('macro-kpi-ap-spread', formatarPP(spreadAP));

  // Card 4: Over90
  const over90NoApSFN = ultSFN.ativo_problematico_bacen
    ? (ultSFN.ap_over90_bacen / ultSFN.ativo_problematico_bacen) * 100
    : 0;
  const over90NoApSNCC = ultSNCC.ativo_problematico_bacen
    ? (ultSNCC.ap_over90_bacen / ultSNCC.ativo_problematico_bacen) * 100
    : 0;
  setText('macro-kpi-over90-sfn', formatarBilhoes(ultSFN.ap_over90_bacen));
  setText('macro-kpi-over90-sub', `${formatarPct(over90NoApSFN, 1)} do AP do SFN Total`);
  setText('macro-kpi-over90-sncc', `${formatarBilhoes(ultSNCC.ap_over90_bacen)} (${formatarPct(over90NoApSNCC, 1)})`);
  setText('macro-kpi-over90-sing', formatarBilhoes(ultSing.ap_over90_bacen));

  // Card 5: Provisão
  const sfnProvPct = Number(ultSFN.percentual_provisao_ifdata || 0) * 100;
  const snccProvPct = Number(ultSNCC.percentual_provisao_ifdata || 0) * 100;
  setText('macro-kpi-prov-sfn', formatarBilhoes(ultSFN.provisao_total_bacen));
  setText('macro-kpi-prov-sub', `Taxa SFN: ${formatarPct(sfnProvPct)} | SNCC: ${formatarPct(snccProvPct)}`);
  setText('macro-kpi-prov-sncc', formatarBilhoes(ultSNCC.provisao_total_bacen));
  setText('macro-kpi-prov-sing', formatarBilhoes(ultSing.provisao_total_bacen));

  // Card 6: REF CoR & Cobertura
  const ultRefSFN = refData.filter((r) => r.segmento === 'SFN').slice(-1)[0] || {};
  const ultRefSNCC = refData.filter((r) => r.segmento === 'SNCC').slice(-1)[0] || {};
  const corSFN = Number(ultRefSFN.custo_credito_12m_percentual || 0) * 100;
  const corSNCC = Number(ultRefSNCC.custo_credito_12m_percentual || 0) * 100;
  const cobSFN = Number(ultRefSFN.indice_cobertura_perda_esperada || 0);
  const cobSNCC = Number(ultRefSNCC.indice_cobertura_perda_esperada || 0);

  const elCoRRef = document.getElementById('macro-kpi-cor-ref');
  if (elCoRRef) {
    elCoRRef.innerHTML = `${formatarPct(corSFN)} <span class="kpi-value-vs">vs. ${formatarPct(corSNCC)}</span>`;
  }
  setText('macro-kpi-cor-sub', `CoR 12M: SFN ${formatarPct(corSFN)} | SNCC ${formatarPct(corSNCC)}`);
  setText('macro-kpi-cob-sncc', formatarMult(cobSNCC));
  setText('macro-kpi-cob-sfn', formatarMult(cobSFN));

  const elRefInsight = document.getElementById('macro-insight-ref');
  if (elRefInsight) {
    elRefInsight.textContent = `O índice de cobertura de perda esperada do SNCC atingiu ${formatarMult(cobSNCC)} (provisão acima da ECL modelada), enquanto o SFN operou em ${formatarMult(cobSFN)}, com Custo do Crédito 12M de ${formatarPct(corSNCC)} no cooperativismo frente a ${formatarPct(corSFN)} no SFN.`;
  }

  renderizarGraficoMacroHistorico(dados);
  renderizarGraficoMacroREF(dados);
  renderizarEstudoQuebra4966(dados.estudo_impacto_4966_sncc);
  preencherTabelaMacroBacen(ifdata);
}

function renderizarGraficoMacroHistorico(dados) {
  const canvas = document.getElementById('chart-macro-historico');
  if (!canvas) return;
  const ifdata = dados.benchmarking_ifdata || [];
  const sfnList = ifdata.filter((i) => i.segmento_analise === 'SFN Total');
  const snccList = ifdata.filter((i) => i.segmento_analise === 'SNCC Consolidado');
  const singList = ifdata.filter((i) => i.segmento_analise === 'Cooperativas Singulares');
  const t = obterTemaGrafico();

  const labels = sfnList.map((item) => formatarTrimestre(item.data_trimestre));

  if (charts.macroHistorico) charts.macroHistorico.destroy();

  charts.macroHistorico = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'SFN Total — AP (%)',
          data: sfnList.map((i) => Number((Number(i.percentual_ap_ifdata) * 100).toFixed(2))),
          borderColor: CORES.vermelho,
          backgroundColor: CORES.vermelho,
          borderWidth: 2.5,
          tension: 0.2,
          pointRadius: 2.5,
        },
        {
          label: 'SNCC — AP (%)',
          data: snccList.map((i) => Number((Number(i.percentual_ap_ifdata) * 100).toFixed(2))),
          borderColor: CORES.verde,
          backgroundColor: CORES.verde,
          borderWidth: 2.5,
          tension: 0.2,
          pointRadius: 2.5,
        },
        {
          label: 'Singulares — AP (%)',
          data: singList.map((i) => Number((Number(i.percentual_ap_ifdata) * 100).toFixed(2))),
          borderColor: CORES.ciano,
          backgroundColor: CORES.ciano,
          borderWidth: 1.8,
          borderDash: [4, 4],
          tension: 0.2,
          pointRadius: 0,
        },
        {
          label: 'SFN — Provisão (%)',
          data: sfnList.map((i) => Number((Number(i.percentual_provisao_ifdata) * 100).toFixed(2))),
          borderColor: CORES.vermelhoClaro,
          backgroundColor: CORES.vermelhoClaro,
          borderDash: [6, 4],
          borderWidth: 1.8,
          tension: 0.2,
          pointRadius: 0,
        },
        {
          label: 'SNCC — Provisão (%)',
          data: snccList.map((i) => Number((Number(i.percentual_provisao_ifdata) * 100).toFixed(2))),
          borderColor: CORES.verdeClaro,
          backgroundColor: CORES.verdeClaro,
          borderDash: [6, 4],
          borderWidth: 1.8,
          tension: 0.2,
          pointRadius: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        y: {
          grid: { color: t.grid },
          ticks: { color: t.muted, callback: (v) => `${fmtNum(v, 1)}%` },
        },
        x: {
          grid: { display: false },
          ticks: { color: t.muted, maxRotation: 45, autoSkip: true, maxTicksLimit: 10 },
        },
      },
      plugins: {
        legend: {
          position: 'top',
          labels: { color: t.text, font: { size: 11 }, usePointStyle: true, boxWidth: 10 },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${ctx.dataset.label}: ${formatarPct(ctx.parsed.y)}`,
          },
        },
      },
    },
  });
}

function renderizarGraficoMacroREF(dados) {
  const canvas = document.getElementById('chart-macro-ref');
  if (!canvas) return;
  const refData = dados.benchmarking_ref || [];
  const sfnRef = refData.filter((r) => r.segmento === 'SFN');
  const snccRef = refData.filter((r) => r.segmento === 'SNCC');
  const t = obterTemaGrafico();

  const labels = sfnRef.map((item) => {
    const dt = new Date(`${item.data_semestre}T00:00:00`);
    const sem = dt.getMonth() + 1 <= 6 ? '1S' : '2S';
    return `${sem}/${String(dt.getFullYear()).slice(-2)}`;
  });

  if (charts.macroREF) charts.macroREF.destroy();

  charts.macroREF = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'CoR 12M — SFN (%)',
          data: sfnRef.map((r) => Number((Number(r.custo_credito_12m_percentual) * 100).toFixed(2))),
          backgroundColor: 'rgba(239, 68, 68, 0.72)',
          borderRadius: 3,
          yAxisID: 'y',
        },
        {
          label: 'CoR 12M — SNCC (%)',
          data: snccRef.map((r) => Number((Number(r.custo_credito_12m_percentual) * 100).toFixed(2))),
          backgroundColor: 'rgba(16, 185, 129, 0.72)',
          borderRadius: 3,
          yAxisID: 'y',
        },
        {
          type: 'line',
          label: 'Cobertura ECL — SNCC (x)',
          data: snccRef.map((r) => Number(Number(r.indice_cobertura_perda_esperada).toFixed(3))),
          borderColor: CORES.azul,
          backgroundColor: CORES.azul,
          borderWidth: 2.5,
          pointRadius: 3.5,
          yAxisID: 'y1',
        },
        {
          type: 'line',
          label: 'Cobertura ECL — SFN (x)',
          data: sfnRef.map((r) => Number(Number(r.indice_cobertura_perda_esperada).toFixed(3))),
          borderColor: CORES.amarelo,
          backgroundColor: CORES.amarelo,
          borderWidth: 2,
          borderDash: [5, 4],
          pointRadius: 3,
          yAxisID: 'y1',
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        y: {
          type: 'linear',
          position: 'left',
          min: 0,
          max: 6,
          grid: { color: t.grid },
          ticks: { color: t.muted, callback: (v) => `${fmtNum(v, 1)}%` },
          title: { display: true, text: 'Custo do Crédito (% a.a.)', color: t.muted },
        },
        y1: {
          type: 'linear',
          position: 'right',
          min: 0.85,
          max: 1.15,
          grid: { drawOnChartArea: false },
          ticks: { color: CORES.azul, callback: (v) => `${fmtNum(v, 2)}x` },
          title: { display: true, text: 'Cobertura (Provisão / ECL)', color: CORES.azul },
        },
        x: {
          grid: { display: false },
          ticks: { color: t.muted },
        },
      },
      plugins: {
        legend: {
          position: 'top',
          labels: { color: t.text, font: { size: 11 }, usePointStyle: true, boxWidth: 10 },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              if (ctx.dataset.yAxisID === 'y1') {
                return ` ${ctx.dataset.label}: ${formatarMult(ctx.parsed.y)}`;
              }
              return ` ${ctx.dataset.label}: ${formatarPct(ctx.parsed.y)}`;
            },
          },
        },
      },
    },
  });
}

function configurarFiltrosTabelaMacro(dados) {
  const selSeg = document.getElementById('filter-macro-segmento');
  const selAno = document.getElementById('filter-macro-ano');

  const atualizar = () => {
    estadoUI.filtroSegMacro = selSeg ? selSeg.value : 'todos';
    estadoUI.filtroAnoMacro = selAno ? selAno.value : 'todos';
    preencherTabelaMacroBacen(dados.benchmarking_ifdata || []);
  };

  selSeg?.addEventListener('change', atualizar);
  selAno?.addEventListener('change', atualizar);
}

function preencherTabelaMacroBacen(ifdata) {
  const tbody = document.getElementById('tbody-macro-bacen');
  if (!tbody) return;

  const segmentosValidos = ['SFN Total', 'SNCC Consolidado', 'Cooperativas Singulares'];
  let filtrados = ifdata.filter((item) => segmentosValidos.includes(item.segmento_analise));

  if (estadoUI.filtroSegMacro !== 'todos') {
    filtrados = filtrados.filter((item) => item.segmento_analise === estadoUI.filtroSegMacro);
  }

  if (estadoUI.filtroAnoMacro !== 'todos') {
    if (estadoUI.filtroAnoMacro === '2020-2022') {
      filtrados = filtrados.filter((item) => {
        const ano = Number(item.data_trimestre.slice(0, 4));
        return ano >= 2020 && ano <= 2022;
      });
    } else {
      filtrados = filtrados.filter((item) => item.data_trimestre.startsWith(estadoUI.filtroAnoMacro));
    }
  }

  const ordenados = [...filtrados].sort((a, b) => {
    if (a.data_trimestre !== b.data_trimestre) return b.data_trimestre.localeCompare(a.data_trimestre);
    return a.segmento_analise.localeCompare(b.segmento_analise);
  });

  const limite = estadoUI.filtroAnoMacro === 'todos' ? 24 : 36;
  const linhas = ordenados.slice(0, limite);

  tbody.innerHTML = linhas
    .map((row) => {
      const triLabel = formatarTrimestre(row.data_trimestre);
      let badgeClass = 'sfn';
      if (row.segmento_analise === 'SNCC Consolidado') badgeClass = 'sncc';
      if (row.segmento_analise === 'Cooperativas Singulares') badgeClass = 'sing';

      const apPct = Number(row.percentual_ap_ifdata) * 100;
      const provPct = Number(row.percentual_provisao_ifdata) * 100;
      const over90NoAp = row.ativo_problematico_bacen
        ? (Number(row.ap_over90_bacen) / Number(row.ativo_problematico_bacen)) * 100
        : 0;

      return `
        <tr>
          <td><strong>${triLabel}</strong></td>
          <td><span class="macro-segment-badge ${badgeClass}">${row.segmento_analise}</span></td>
          <td class="num-col">${formatarBilhoes(row.carteira_total_bacen)}</td>
          <td class="num-col">${formatarBilhoes(row.ativo_problematico_bacen)}</td>
          <td class="num-col"><strong>${formatarPct(apPct)}</strong></td>
          <td class="num-col">${formatarBilhoes(row.ap_over90_bacen)}</td>
          <td class="num-col">${formatarPct(over90NoAp, 1)}</td>
          <td class="num-col">${formatarBilhoes(row.provisao_total_bacen)}</td>
          <td class="num-col"><strong>${formatarPct(provPct)}</strong></td>
        </tr>
      `;
    })
    .join('');
}

// ============================================================================
// Deep Dive: "A 4.966 é a culpada?" (Legenda Corrigida)
// ============================================================================

function renderizarEstudoQuebra4966(estudo) {
  if (!estudo) return;
  const canvas = document.getElementById('chart-quebra-4966-sncc');
  if (!canvas) return;
  const t = obterTemaGrafico();

  setText('deepdive-title', estudo.titulo);
  setText('deepdive-subtitle', estudo.subtitulo);
  const elFoot = document.getElementById('deepdive-footnote');
  if (elFoot && estudo.fonte) {
    elFoot.innerHTML = `<strong>Fonte:</strong> ${estudo.fonte} ${estudo.nota_metodologica || ''}`;
  }

  const custos = estudo.custos_provisao_periodos || [];
  if (custos[0]) setText('kpi-cor-dez24', formatarPct(custos[0].custo_provisao_pct, 2));
  if (custos[1]) setText('kpi-cor-dez25', formatarPct(custos[1].custo_provisao_pct, 2));
  if (custos[2]) setText('kpi-cor-jun26', formatarPct(custos[2].custo_provisao_pct, 2));

  const serie = estudo.serie_mensal_ap || [];
  const labels = serie.map((p) => p.mes_ano);
  const dadosAntes = [];
  const dadosDepois = [];
  const radiiAntes = [];
  const radiiDepois = [];
  let indiceQuebra = -1;

  serie.forEach((p, idx) => {
    const val = Number(p.taxa_ap_sncc);
    if (p.marco_quebra || p.mes_ano === 'jan/25') indiceQuebra = idx;
    const raio = p.destaque_rotulo ? 5.5 : 0;

    if (p.regime_normativo.includes('2.682')) {
      dadosAntes.push(val);
      dadosDepois.push(null);
      radiiAntes.push(raio);
      radiiDepois.push(0);
    } else {
      dadosAntes.push(null);
      dadosDepois.push(val);
      radiiAntes.push(0);
      radiiDepois.push(raio);
    }
  });

  if (charts.quebra4966) charts.quebra4966.destroy();

  const pluginQuebra = {
    id: 'linhaDivisoriaQuebra',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea: { top, bottom }, scales: { x, y } } = chart;
      if (indiceQuebra === -1) return;
      const passo = x.getPixelForValue(1) - x.getPixelForValue(0);
      const xPos = x.getPixelForValue(indiceQuebra) - passo / 2;

      ctx.save();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.08)';
      ctx.fillRect(xPos - 8, top, 16, bottom - top);

      ctx.beginPath();
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = CORES.vermelho;
      ctx.moveTo(xPos, top + 24);
      ctx.lineTo(xPos, bottom);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = CORES.cianoClaro;
      ctx.fillText('Antes: Res. 2.682', xPos - 10, top + 16);

      ctx.textAlign = 'left';
      ctx.fillStyle = CORES.amarelo;
      ctx.fillText('Depois: Res. 4.966', xPos + 10, top + 16);

      ctx.font = 'bold 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      serie.forEach((p, idx) => {
        if (!p.destaque_rotulo) return;
        const posX = x.getPixelForValue(idx);
        const posY = y.getPixelForValue(Number(p.taxa_ap_sncc));
        ctx.fillStyle = t.labelOnCanvas;
        ctx.textAlign = 'center';
        const offset = p.mes_ano === 'jan/25' ? 19 : -11;
        ctx.fillText(p.destaque_rotulo, posX, posY + offset);
      });
      ctx.restore();
    },
  };

  charts.quebra4966 = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Antes: Res. 2.682 (Perda Incorrida)',
          data: dadosAntes,
          borderColor: CORES.cianoClaro,
          backgroundColor: CORES.cianoClaro,
          borderWidth: 3,
          tension: 0.15,
          pointRadius: radiiAntes,
          pointBackgroundColor: CORES.cianoClaro,
          pointBorderColor: t.border,
          pointBorderWidth: 2,
          pointHoverRadius: 7,
          spanGaps: false,
        },
        {
          label: 'Depois: Res. 4.966 (Perda Esperada)',
          data: dadosDepois,
          borderColor: CORES.amarelo,
          backgroundColor: CORES.amarelo,
          borderWidth: 3,
          tension: 0.15,
          pointRadius: radiiDepois,
          pointBackgroundColor: CORES.amarelo,
          pointBorderColor: t.border,
          pointBorderWidth: 2,
          pointHoverRadius: 7,
          spanGaps: false,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        y: {
          min: 3.5,
          max: 9.2,
          grid: { color: t.grid },
          ticks: { color: t.muted, callback: (v) => `${fmtNum(v, 1)}%`, stepSize: 1 },
        },
        x: {
          grid: { display: false },
          ticks: {
            color: t.muted,
            maxRotation: 0,
            callback(val) {
              const lbl = this.getLabelForValue(val);
              return ['dez/22', 'dez/23', 'dez/24', 'jun/25', 'jun/26'].includes(lbl) ? lbl : '';
            },
          },
        },
      },
      plugins: {
        legend: {
          position: 'top',
          labels: { color: t.text, font: { size: 11, weight: 'bold' }, usePointStyle: true, boxWidth: 10 },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => (ctx.raw == null ? '' : ` ${ctx.dataset.label}: ${formatarPct(ctx.raw)}`),
          },
        },
      },
    },
    plugins: [pluginQuebra],
  });
}

// ============================================================================
// VISÃO 2 — ABA 1: KPIs Conciliados, Transição 4.966/BCB 352 e Benchmarking
// ============================================================================

function preencherMetadadosEKpisSingular(dados) {
  const kpis = dados.kpis_topo;
  const cap = dados.simulador_capital_base;
  const porte = (dados.perfil_institucional && dados.perfil_institucional.porte_financeiro_recente) || {};
  const ifdata = dados.benchmarking_ifdata || [];
  const refData = dados.benchmarking_ref || [];

  const ultSNCC = ifdata.filter((b) => b.segmento_analise === 'SNCC Consolidado').slice(-1)[0] || {};
  const ultSing = ifdata.filter((b) => b.segmento_analise === 'Cooperativas Singulares').slice(-1)[0] || {};
  const ultSFN = ifdata.filter((b) => b.segmento_analise === 'SFN Total').slice(-1)[0] || {};
  const ultRefSNCC = refData.filter((r) => r.segmento === 'SNCC').slice(-1)[0] || {};
  const ultRefSFN = refData.filter((r) => r.segmento === 'SFN').slice(-1)[0] || {};

  const mediaSNCC = Number(ultSNCC.percentual_ap_ifdata || 0.0568) * 100;
  const mediaSing = Number(ultSing.percentual_ap_ifdata || 0.0548) * 100;
  const mediaSFN = Number(ultSFN.percentual_ap_ifdata || 0.0664) * 100;
  const corSNCCRef = Number(ultRefSNCC.custo_credito_12m_percentual || 0.038) * 100;
  const cobSNCC = Number(ultRefSNCC.indice_cobertura_perda_esperada || 1.035);
  const cobSFN = Number(ultRefSFN.indice_cobertura_perda_esperada || 0.98);

  // Card 1: Carteira Conciliada
  setText('kpi-carteira-valor', formatarMoeda(kpis.carteira_ativa));
  setText('kpi-carteira-sub', `Saldo Contábil DRE: ${formatarMoeda(kpis.carteira_ativa)}`);
  setText('kpi-carteira-media', formatarMilhoes(kpis.media_carteira_12m));
  setText('kpi-carteira-ativo', formatarMilhoes(porte.ativo_total_brl || 881780000));

  // Card 2: AP com status dinâmico coerente
  const apSingular = Number(kpis.taxa_ativo_problematico_pct);
  const deltaSNCC = apSingular - mediaSNCC;
  setText('kpi-ap-valor', formatarPct(apSingular));
  setText('kpi-ap-sub', `Saldo em Risco: ${formatarMoeda(kpis.saldo_ativo_problematico)}`);
  setText('kpi-ap-singulares', formatarPct(mediaSing));
  setText('kpi-ap-sfn', formatarPct(mediaSFN));

  const elApTag = document.getElementById('kpi-ap-tag');
  const elApInd = document.getElementById('kpi-ap-indicator');
  const elApStatus = document.getElementById('kpi-ap-status-text');
  if (elApTag) {
    elApTag.textContent = `SNCC: ${formatarPct(mediaSNCC)} (${formatarPP(deltaSNCC)})`;
    elApTag.className = deltaSNCC > 1.0 ? 'kpi-badge danger' : deltaSNCC > 0.3 ? 'kpi-badge warning' : 'kpi-badge info';
  }
  if (elApInd && elApStatus) {
    if (deltaSNCC > 1.0) {
      elApInd.className = 'status-indicator danger';
      elApStatus.textContent = 'Exposição acima da média do SNCC';
    } else if (deltaSNCC > 0.3) {
      elApInd.className = 'status-indicator warning';
      elApStatus.textContent = 'Ligeiramente acima da média SNCC';
    } else {
      elApInd.className = 'status-indicator success';
      elApStatus.textContent = `Em linha com o SNCC e abaixo do SFN (${formatarPct(mediaSFN)})`;
    }
  }

  // Card 3: Provisão
  const gap = Number(kpis.gap_cobertura_pct);
  setText('kpi-prov-valor', formatarPct(kpis.taxa_provisao_pct));
  setText('kpi-prov-sub', `Estoque PDD: ${formatarMoeda(kpis.saldo_provisao_constituida)}`);
  setText('kpi-prov-cobertura', `${formatarMult(kpis.indice_cobertura_ecl)} (Integral)`);
  setText('kpi-prov-gap', formatarPP(gap));
  const elGapTag = document.getElementById('kpi-prov-tag');
  if (elGapTag) {
    elGapTag.textContent = `Gap: ${formatarPP(gap)}`;
    elGapTag.className = gap < 0 ? 'kpi-badge warning' : 'kpi-badge success';
  }

  // Card 4: CoR 12M (comparando com CoR real do REF SNCC!)
  setText('kpi-cor-valor', formatarPct(kpis.percentual_cor_12m));
  setText('kpi-cor-sub', `Despesa Líquida 12M: ${formatarMoeda(kpis.despesa_pdd_12m)}`);
  setText('kpi-cor-media', formatarMilhoes(kpis.media_carteira_12m));
  setText('kpi-cor-sncc', formatarPct(corSNCCRef));
  setText(
    'kpi-cor-status-text',
    Number(kpis.percentual_cor_12m) < corSNCCRef
      ? `Abaixo da média SNCC no REF (${formatarPct(corSNCCRef)})`
      : `Acima da referência SNCC (${formatarPct(corSNCCRef)})`
  );

  // Card 5: Over90
  setText('kpi-over90-valor', formatarPct(kpis.taxa_inadimplencia_over90_pct));
  setText('kpi-over90-sub', `Volume Over90: ${formatarMoeda(kpis.saldo_over90)}`);
  setText('kpi-over90-tag', `${formatarPct(kpis.percentual_over90_no_ap_pct)} do AP`);
  setText('kpi-over90-no-ap', formatarPct(kpis.percentual_over90_no_ap_pct));
  setText('kpi-over90-na-carteira', formatarPct(kpis.taxa_inadimplencia_over90_pct));

  // Card 6: Basileia (Base Conciliada)
  const basileiaNum = Number(cap.indice_capital_atual_pct);
  const folgaNum = basileiaNum - 10.5;
  setText('kpi-basileia-valor', formatarPct(basileiaNum));
  setText('kpi-basileia-sub', `Folga Prudencial: ${formatarPP(folgaNum)}`);
  setText('kpi-basileia-pr', formatarMilhoes(cap.patrimonio_referencia));
  setText('kpi-basileia-rwa', formatarMilhoes(cap.rwa_risco_credito));

  // Alerta de Cruzamento Histórico
  const cruzamento = (dados.serie_temporal_mensal || []).find((s) => s.cruzamento_alerta);
  if (cruzamento) {
    const dtCruz = new Date(`${cruzamento.data_fechamento}T00:00:00`);
    const mesCruz = dtCruz.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    setText(
      'alerta-cruzamento-titulo',
      `Ponto de Inflexão Histórica: em ${mesCruz}, a Provisão cruzou abaixo do Ativo Problemático`
    );
    setText(
      'alerta-cruzamento-desc',
      `Naquela competência, a Taxa de Provisão (${formatarPct(cruzamento.taxa_provisao)}) passou a operar abaixo da Taxa de AP (${formatarPct(cruzamento.taxa_ap)}), abrindo um gap inicial de ${formatarPP(cruzamento.gap_cobertura)}. Hoje o gap está contido em ${formatarPP(gap)} com cobertura integral da ECL.`
    );
  }

  // Insights Dinâmicos da Aba 1
  const elDiagAP = document.getElementById('insight-diagnostico-ap');
  if (elDiagAP) {
    elDiagAP.innerHTML = `<strong>Diagnóstico Comparativo:</strong> A taxa de AP da Singular fechou em <strong>${formatarPct(apSingular)}</strong>, diferença de <strong>${formatarPP(deltaSNCC)}</strong> frente ao SNCC (${formatarPct(mediaSNCC)}) e abaixo do SFN (${formatarPct(mediaSFN)}).`;
  }
  const elImpactoSobras = document.getElementById('insight-impacto-sobras');
  if (elImpactoSobras) {
    elImpactoSobras.innerHTML = `<strong>Impacto nas Sobras:</strong> O estoque de provisão (${formatarMoeda(kpis.saldo_provisao_constituida)}, ou ${formatarPct(kpis.taxa_provisao_pct)}) cobre 100% da perda esperada modelada, com gap nominal de <strong>${formatarPP(gap)}</strong> frente ao saldo total de AP devido à mitigação de LGD por garantias reais.`;
  }

  const elReguaPos = document.getElementById('insight-regua-posicao');
  if (elReguaPos) {
    elReguaPos.innerHTML = `<strong>Singular (${formatarMult(kpis.indice_cobertura_ecl)}):</strong> Cobertura integral da perda esperada calculada, em conformidade estrita com a Resolução CMN nº 4.966.`;
  }
  const elReguaMerc = document.getElementById('insight-regua-mercado');
  if (elReguaMerc) {
    elReguaMerc.innerHTML = `<strong>Referência REF Bacen:</strong> O SNCC opera em <strong>${formatarMult(cobSNCC)}</strong> (colchão prudencial positivo), enquanto o SFN Total registra <strong>${formatarMult(cobSFN)}</strong>.`;
  }
}

function renderizarPainelTransicao(dados) {
  const trans = dados.perfil_institucional?.transicao_resolucao_cmn_4966;
  if (!trans) return;

  const pre = Number(trans.taxa_provisao_pre_4966_pct || 0);
  const pos = Number(trans.taxa_provisao_pos_4966_pct || 0);
  const delta = pos - pre;
  const ajuste = Number(trans.ajuste_balanco_abertura_brl || 0);

  setText('trans-ajuste-abertura', formatarMoeda(ajuste));
  setText('trans-salto-prov', `${formatarPct(pre)} → ${formatarPct(pos)}`);
  setText('trans-delta-prov', `Elevação inicial de ${formatarPP(delta)} na entrada da norma`);
  setText('trans-impacto-pl', formatarPct(trans.impacto_patrimonio_liquido_pct));
  setText('trans-absorcao-atual', `Absorção de 50% em 2026 (${formatarMoeda(ajuste * 0.5)} no PR)`);
}

function configurarSeletorBenchmarking(dados) {
  const chips = document.querySelectorAll('.benchmark-toggle-chip');
  chips.forEach((chip) => {
    const input = chip.querySelector('input');
    if (!input) return;
    input.addEventListener('change', () => {
      const key = input.getAttribute('data-series');
      seriesBenchmarkingAtivas[key] = input.checked;
      chip.classList.toggle('active', input.checked);
      // Preserva o recorte temporal ativo!
      renderizarGraficoHistoricoAPProv(obterSerieTemporalFiltrada(dados), dados);
    });
  });
}

function renderizarGraficoHistoricoAPProv(serieMensal, dados) {
  const ctx = document.getElementById('chart-historico-ap-prov');
  if (!ctx) return;
  if (charts.historicoAP) charts.historicoAP.destroy();
  const t = obterTemaGrafico();

  const labels = serieMensal.map((s) => formatarMesAnoCurto(s.data_fechamento));
  const ifdata = dados.benchmarking_ifdata || [];

  const interpolarTrimestral = (itens, fallback) => {
    if (!itens.length) return labels.map(() => fallback);
    const ord = [...itens].sort((a, b) => a.data_trimestre.localeCompare(b.data_trimestre));
    return serieMensal.map((s) => {
      const tm = new Date(`${s.data_fechamento}T00:00:00`).getTime();
      const t0 = new Date(`${ord[0].data_trimestre}T00:00:00`).getTime();
      const tN = new Date(`${ord[ord.length - 1].data_trimestre}T00:00:00`).getTime();
      if (tm <= t0) return Number((Number(ord[0].percentual_ap_ifdata) * 100).toFixed(2));
      if (tm >= tN) return Number((Number(ord[ord.length - 1].percentual_ap_ifdata) * 100).toFixed(2));
      for (let i = 0; i < ord.length - 1; i++) {
        const t1 = new Date(`${ord[i].data_trimestre}T00:00:00`).getTime();
        const t2 = new Date(`${ord[i + 1].data_trimestre}T00:00:00`).getTime();
        if (tm >= t1 && tm <= t2) {
          const v1 = Number(ord[i].percentual_ap_ifdata) * 100;
          const v2 = Number(ord[i + 1].percentual_ap_ifdata) * 100;
          return Number((v1 + ((tm - t1) / (t2 - t1)) * (v2 - v1)).toFixed(2));
        }
      }
      return fallback;
    });
  };

  const serieSNCC = interpolarTrimestral(ifdata.filter((b) => b.segmento_analise === 'SNCC Consolidado'), 5.68);
  const serieSing = interpolarTrimestral(ifdata.filter((b) => b.segmento_analise === 'Cooperativas Singulares'), 5.48);
  const serieSFN = interpolarTrimestral(ifdata.filter((b) => b.segmento_analise === 'SFN Total'), 6.64);

  const mapaCredi = {};
  ifdata
    .filter((b) => b.segmento_analise === 'Sicoob Credijequitinhonha')
    .forEach((item) => {
      mapaCredi[formatarMesAnoCurto(item.data_trimestre)] = Number((Number(item.percentual_ap_ifdata) * 100).toFixed(2));
    });
  const serieCredi = labels.map((l) => (mapaCredi[l] !== undefined ? mapaCredi[l] : null));

  const pointRadii = serieMensal.map((s) => (s.marco_transicao_4966 ? 6.5 : s.cruzamento_alerta ? 6 : 1.5));
  const pointColors = serieMensal.map((s) =>
    s.marco_transicao_4966 ? CORES.amarelo : s.cruzamento_alerta ? CORES.vermelho : CORES.azul
  );

  const datasets = [];
  if (seriesBenchmarkingAtivas['singular-ap']) {
    datasets.push({
      label: 'Taxa de AP (Singular)',
      data: serieMensal.map((s) => s.taxa_ap),
      borderColor: CORES.vermelho,
      backgroundColor: 'rgba(239, 68, 68, 0.08)',
      fill: true,
      borderWidth: 2.5,
      tension: 0.25,
      pointRadius: pointRadii,
      pointBackgroundColor: CORES.vermelho,
    });
  }
  if (seriesBenchmarkingAtivas['singular-prov']) {
    datasets.push({
      label: 'Taxa de Provisão (Singular)',
      data: serieMensal.map((s) => s.taxa_provisao),
      borderColor: CORES.azul,
      backgroundColor: 'rgba(59, 130, 246, 0.08)',
      fill: true,
      borderWidth: 2.5,
      tension: 0.25,
      pointRadius: pointRadii,
      pointBackgroundColor: pointColors,
    });
  }
  if (seriesBenchmarkingAtivas.sncc) {
    datasets.push({
      label: 'SNCC Consolidado (IF.data)',
      data: serieSNCC,
      borderColor: CORES.roxo,
      backgroundColor: CORES.roxo,
      borderDash: [5, 4],
      borderWidth: 2,
      pointRadius: 0,
    });
  }
  if (seriesBenchmarkingAtivas.singulares) {
    datasets.push({
      label: 'Singulares Brasil (IF.data)',
      data: serieSing,
      borderColor: CORES.amarelo,
      backgroundColor: CORES.amarelo,
      borderDash: [4, 4],
      borderWidth: 2,
      pointRadius: 0,
    });
  }
  if (seriesBenchmarkingAtivas.sfn) {
    datasets.push({
      label: 'SFN Total (IF.data)',
      data: serieSFN,
      borderColor: CORES.ciano,
      backgroundColor: CORES.ciano,
      borderDash: [3, 3],
      borderWidth: 2,
      pointRadius: 0,
    });
  }
  if (seriesBenchmarkingAtivas['credijequitinhonha-trim']) {
    datasets.push({
      label: 'Credijequitinhonha Trimestral (IF.data)',
      data: serieCredi,
      borderColor: CORES.verde,
      backgroundColor: CORES.verde,
      borderWidth: 2,
      pointRadius: 4.5,
      spanGaps: true,
    });
  }

  charts.historicoAP = new Chart(ctx, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'top',
          labels: { boxWidth: 10, usePointStyle: true, color: t.text, font: { size: 11 } },
        },
        tooltip: {
          callbacks: {
            title: (items) => {
              const item = serieMensal[items[0].dataIndex];
              const dt = new Date(`${item.data_fechamento}T00:00:00`);
              const nome = dt.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).toUpperCase();
              return `${nome} • ${item.vigencia_4966 ? 'Res. 4.966' : 'Pré-4.966'}`;
            },
            label: (item) =>
              ` ${item.dataset.label}: ${item.parsed.y !== null ? formatarPct(item.parsed.y) : '--'}`,
            afterBody: (items) => {
              const item = serieMensal[items[0].dataIndex];
              const out = [` Gap de Cobertura: ${formatarPP(item.taxa_provisao - item.taxa_ap)}`];
              if (item.percentual_cor_12m) out.push(` Cost of Risk 12M: ${formatarPct(item.percentual_cor_12m)}`);
              if (item.marco_transicao_4966) out.push(' Marco: Início da Vigência Res. CMN 4.966');
              if (item.cruzamento_alerta) out.push(' Alerta: Inflexão da Provisão abaixo do AP');
              return out;
            },
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: t.muted, maxTicksLimit: 12 } },
        y: {
          ticks: { color: t.muted, callback: (v) => `${fmtNum(v, 1)}%` },
          grid: { color: t.grid },
        },
      },
    },
  });
}

function renderizarReguaCobertura(dados) {
  const ctx = document.getElementById('chart-regua-cobertura');
  if (!ctx) return;
  if (charts.reguaCobertura) charts.reguaCobertura.destroy();
  const t = obterTemaGrafico();

  const cobSingular = Number(dados.kpis_topo.indice_cobertura_ecl || 1.0);
  const refSNCC = (dados.benchmarking_ref || []).filter((r) => r.segmento === 'SNCC').slice(-1)[0];
  const refSFN = (dados.benchmarking_ref || []).filter((r) => r.segmento === 'SFN').slice(-1)[0];
  const cobSNCC = refSNCC ? Number(refSNCC.indice_cobertura_perda_esperada) : 1.035;
  const cobSFN = refSFN ? Number(refSFN.indice_cobertura_perda_esperada) : 0.98;

  const linhaPisoPlugin = {
    id: 'linhaPiso1x',
    afterDatasetsDraw(chart) {
      const { ctx: c, chartArea: { left, right }, scales: { y } } = chart;
      const yPos = y.getPixelForValue(1.0);
      c.save();
      c.beginPath();
      c.setLineDash([5, 4]);
      c.strokeStyle = CORES.amarelo;
      c.lineWidth = 1.5;
      c.moveTo(left, yPos);
      c.lineTo(right, yPos);
      c.stroke();
      c.fillStyle = CORES.amarelo;
      c.font = 'bold 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      c.textAlign = 'right';
      c.fillText('Piso 1,00x (ECL Integral)', right - 4, yPos - 5);
      c.restore();
    },
  };

  charts.reguaCobertura = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: ['Singular', 'SNCC (REF)', 'SFN (REF)'],
      datasets: [
        {
          label: 'Cobertura ECL (x)',
          data: [cobSingular, cobSNCC, cobSFN],
          backgroundColor: [cobSingular >= 1.0 ? CORES.verde : CORES.vermelho, CORES.azul, CORES.roxo],
          borderRadius: 6,
          maxBarThickness: 56,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (item) => ` Cobertura ECL: ${formatarMult(item.parsed.y)}`,
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: t.text } },
        y: {
          min: 0.85,
          max: 1.12,
          ticks: { color: t.muted, callback: (v) => `${fmtNum(v, 2)}x` },
          grid: { color: t.grid },
        },
      },
    },
    plugins: [linhaPisoPlugin],
  });
}

// ============================================================================
// VISÃO 2 — ABA 2: Estágios, Decomposição AP, ECL, Migração e Quadrantes
// ============================================================================

function configurarAlternadorEstagios(dados) {
  const btnNom = document.getElementById('btn-toggle-estagios-nominal');
  const btnPct = document.getElementById('btn-toggle-estagios-pct');
  const trocar = (modo) => {
    if (estadoUI.modoEstagios === modo) return;
    estadoUI.modoEstagios = modo;
    btnNom?.classList.toggle('active', modo === 'nominal');
    btnPct?.classList.toggle('active', modo === 'pct');
    renderizarEvolucaoEstagios(obterEstagiosFiltrados(dados));
  };
  btnNom?.addEventListener('click', () => trocar('nominal'));
  btnPct?.addEventListener('click', () => trocar('pct'));
}

function renderizarEvolucaoEstagios(estagiosMensal) {
  const ctx = document.getElementById('chart-evolucao-estagios');
  if (!ctx) return;
  if (charts.estagios) charts.estagios.destroy();
  const t = obterTemaGrafico();

  const labels = estagiosMensal.map((e) => formatarMesAnoCurto(e.data_fechamento));
  const isPct = estadoUI.modoEstagios === 'pct';

  charts.estagios = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Estágio 1 (Risco Inicial)',
          data: estagiosMensal.map((e) => (isPct ? Number(e.estagio_1_pct) : Number(e.estagio_1_saldo))),
          backgroundColor: CORES.verde,
          stack: 'estagios',
        },
        {
          label: 'Estágio 2 (SICR — Alerta)',
          data: estagiosMensal.map((e) => (isPct ? Number(e.estagio_2_pct) : Number(e.estagio_2_saldo))),
          backgroundColor: CORES.amarelo,
          stack: 'estagios',
        },
        {
          label: 'Estágio 3 (Ativo Problemático)',
          data: estagiosMensal.map((e) => (isPct ? Number(e.estagio_3_pct) : Number(e.estagio_3_saldo))),
          backgroundColor: CORES.vermelho,
          stack: 'estagios',
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'top',
          labels: { boxWidth: 10, usePointStyle: true, color: t.text, font: { size: 11 } },
        },
        tooltip: {
          callbacks: {
            label: (item) =>
              isPct
                ? ` ${item.dataset.label}: ${formatarPct(item.parsed.y)}`
                : ` ${item.dataset.label}: ${formatarMoeda(item.parsed.y)}`,
          },
        },
      },
      scales: {
        x: { stacked: true, grid: { display: false }, ticks: { color: t.muted, maxTicksLimit: 10 } },
        y: {
          stacked: true,
          max: isPct ? 100 : undefined,
          ticks: {
            color: t.muted,
            callback: (val) => (isPct ? `${fmtNum(val, 0)}%` : formatarMilhoes(val, 0)),
          },
          grid: { color: t.grid },
        },
      },
    },
  });
}

function renderizarDecomposicaoAP(dados) {
  const container = document.getElementById('ap-breakdown-panel');
  const dec = dados.decomposicao_ap;
  if (!container || !dec) return;

  const saldoDet = Number(dec.saldo_deterioracao_insolvencia ?? dec.saldo_outros_preventivos ?? 0);
  const pctDet = Number(dec.percentual_deterioracao_insolvencia ?? dec.percentual_outros_preventivos ?? 0);

  const itens = [
    {
      titulo: 'Atraso Prolongado (> 90 dias)',
      saldo: Number(dec.saldo_over90),
      pct: Number(dec.percentual_over90),
      classe: 'danger',
      nota: 'Inadimplência efetiva consolidada com exigência de cobrança estruturada e execução de garantias.',
    },
    {
      titulo: 'Renegociação por Estresse (Forbearance)',
      saldo: Number(dec.saldo_renegociacao),
      pct: Number(dec.percentual_renegociacao),
      classe: 'warning',
      nota: 'Contratos reestruturados sob dificuldade financeira com atraso <= 90 dias (enquadramento obrigatório em Estágio 3).',
    },
    {
      titulo: 'Deterioração de Rating (10) / Perda Objetiva',
      saldo: saldoDet,
      pct: pctDet,
      classe: 'purple',
      nota: 'Operações sem atraso > 90d nem renegociação, marcadas por insolvência ou perda objetiva.',
    },
  ];

  container.innerHTML = itens
    .map(
      (item) => `
      <div class="ap-bar-item">
        <div class="ap-bar-top">
          <span class="ap-bar-title">${item.titulo}</span>
          <span class="ap-bar-nums">${formatarMoeda(item.saldo)}<span>(${formatarPct(item.pct)})</span></span>
        </div>
        <div class="ap-bar-track">
          <div class="ap-bar-fill ${item.classe}" style="width: ${Math.max(item.pct, item.saldo > 0 ? 1.5 : 0)}%"></div>
        </div>
        <div class="ap-bar-note">${item.nota}</div>
      </div>
    `
    )
    .join('');

  const elTexto = document.getElementById('insight-decomposicao-texto');
  if (elTexto) {
    elTexto.innerHTML = `<strong>Atraso Prolongado (&gt;90d):</strong> Concentra <strong>${formatarPct(dec.percentual_over90)}</strong> do estoque de Ativo Problemático (${formatarMoeda(dec.saldo_over90)}), seguido por <strong>${formatarPct(dec.percentual_renegociacao)}</strong> em renegociações por estresse (${formatarMoeda(dec.saldo_renegociacao)}). Acelerar a recuperação de crédito reduz diretamente o CoR 12M.`;
  }
}

function renderizarTabelaECLEstagios(dados) {
  const tbody = document.getElementById('tbody-ecl-estagios');
  const lista = dados.resumo_ecl_por_estagio || [];
  if (!tbody || !lista.length) return;

  const nomes = {
    1: 'Estágio 1 (12M)',
    2: 'Estágio 2 (SICR)',
    3: 'Estágio 3 (AP)',
  };

  tbody.innerHTML = lista
    .map(
      (row) => `
      <tr>
        <td><span class="stage-pill stage-${row.estagio}">${nomes[row.estagio] || `Estágio ${row.estagio}`}</span></td>
        <td class="num-col">${row.qtd_contratos}</td>
        <td class="num-col">${formatarMilhoes(row.saldo_devedor, 1)} <span class="mig-cell-sub">${formatarPct(row.percentual_carteira)}</span></td>
        <td class="num-col">${formatarPct(row.pd_media_ponderada_pct)}</td>
        <td class="num-col">${formatarPct(row.lgd_medio_ponderado_pct)}</td>
        <td class="num-col">${formatarMilhoes(row.provisao_constituida, 2)}</td>
        <td class="num-col"><strong>${formatarPct(row.taxa_cobertura_estagio_pct)}</strong></td>
      </tr>
    `
    )
    .join('');
}

function renderizarMatrizMigracao(dados) {
  const matriz = dados.matriz_migracao_estagios;
  const tbody = document.getElementById('tbody-matriz-migracao');
  const pillsEl = document.getElementById('migration-summary-pills');
  const tagEl = document.getElementById('migracao-periodo-tag');
  if (!matriz || !tbody) return;

  if (tagEl && matriz.data_origem && matriz.data_destino) {
    tagEl.textContent = `${formatarMesAnoCurto(matriz.data_origem)} → ${formatarMesAnoCurto(matriz.data_destino)}`;
  }

  const r = matriz.resumo || {};
  if (pillsEl) {
    pillsEl.innerHTML = `
      <span class="mig-pill warn">Deterioração S1→S2: <strong>${r.deterioracao_sicr_contratos || 0}</strong> (${formatarMilhoes(r.deterioracao_sicr_saldo || 0, 2)})</span>
      <span class="mig-pill good">Curas (Retorno): <strong>${r.cura_contratos || 0}</strong> (${formatarMilhoes(r.cura_saldo || 0, 2)})</span>
      <span class="mig-pill bad">Novos Defaults (→S3): <strong>${r.default_novo_contratos || 0}</strong> (${formatarMilhoes(r.default_novo_saldo || 0, 2)})</span>
    `;
  }

  const mapa = {};
  (matriz.celulas || []).forEach((c) => {
    mapa[`${c.estagio_origem}_${c.estagio_destino}`] = c;
  });

  tbody.innerHTML = [1, 2, 3]
    .map((orig) => {
      const cols = [1, 2, 3]
        .map((dest) => {
          const c = mapa[`${orig}_${dest}`] || { qtd_contratos: 0, saldo_atual: 0, percentual_origem: 0 };
          let cls = '';
          if (orig === dest && c.qtd_contratos > 0) cls = 'mig-cell-stable';
          else if (orig === 1 && dest === 2 && c.qtd_contratos > 0) cls = 'mig-cell-worsen';
          else if (dest === 3 && orig < 3 && c.qtd_contratos > 0) cls = 'mig-cell-default';
          else if (dest < orig && c.qtd_contratos > 0) cls = 'mig-cell-cure';

          return `
            <td class="num-col ${cls}">
              ${formatarPct(c.percentual_origem)}
              <span class="mig-cell-sub">${c.qtd_contratos} contr. · ${formatarMilhoes(c.saldo_atual, 1)}</span>
            </td>
          `;
        })
        .join('');
      return `<tr><td><span class="stage-pill stage-${orig}">Origem S${orig}</span></td>${cols}</tr>`;
    })
    .join('');
}

function renderizarMixSetorialERegional(dados) {
  const perfil = dados.perfil_institucional || {};
  const setorial = perfil.distribuicao_setorial_carteira_pct || {
    comercial_capital_giro: 62.14,
    agropecuario: 24.65,
    consumo_pessoa_fisica: 13.21,
    financiamento_habitacional: 0.0,
  };
  const garantias = perfil.garantias_predominantes_pct || {
    alienacao_fiduciaria_e_penhor_agricola: 48.0,
    fidejussoria_aval: 42.0,
    limpa_sem_garantia_real: 10.0,
  };
  const t = obterTemaGrafico();

  const ctxMix = document.getElementById('chart-mix-setorial');
  const legMix = document.getElementById('legend-mix-setorial');
  if (ctxMix) {
    if (charts.mixSetorial) charts.mixSetorial.destroy();
    const labelsMix = [
      'Comercial e Capital de Giro PJ',
      'Rural e Agroindustrial (PF + PJ)',
      'Consumo Pessoa Física',
      'Financiamento Habitacional',
    ];
    const dataMix = [
      setorial.comercial_capital_giro,
      setorial.agropecuario,
      setorial.consumo_pessoa_fisica,
      setorial.financiamento_habitacional,
    ];
    const coresMix = [CORES.azul, CORES.verde, CORES.amarelo, CORES.roxo];

    charts.mixSetorial = new Chart(ctxMix, {
      type: 'doughnut',
      data: {
        labels: labelsMix,
        datasets: [{ data: dataMix, backgroundColor: coresMix, borderWidth: 2, borderColor: t.border }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (i) => ` ${i.label}: ${formatarPct(i.parsed, 1)}` } },
        },
      },
    });

    if (legMix) {
      legMix.innerHTML = labelsMix
        .map(
          (lbl, i) => `
          <div class="mini-stat-row">
            <span class="mini-stat-label"><span class="mini-stat-dot" style="background:${coresMix[i]}"></span>${lbl}</span>
            <span class="mini-stat-val">${formatarPct(dataMix[i], 1)}</span>
          </div>
        `
        )
        .join('');
    }
  }

  const ctxGar = document.getElementById('chart-garantias');
  const legGar = document.getElementById('legend-garantias');
  if (ctxGar) {
    if (charts.garantias) charts.garantias.destroy();
    const labelsGar = [
      'Alienação Fiduciária e Penhor Agrícola',
      'Fidejussória / Aval de Terceiros',
      'Sem Garantia Real (Limpa)',
    ];
    const dataGar = [
      garantias.alienacao_fiduciaria_e_penhor_agricola,
      garantias.fidejussoria_aval,
      garantias.limpa_sem_garantia_real,
    ];
    const coresGar = [CORES.verdeClaro, CORES.azulClaro, CORES.vermelhoClaro];

    charts.garantias = new Chart(ctxGar, {
      type: 'doughnut',
      data: {
        labels: labelsGar,
        datasets: [{ data: dataGar, backgroundColor: coresGar, borderWidth: 2, borderColor: t.border }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (i) => ` ${i.label}: ${formatarPct(i.parsed, 1)}` } },
        },
      },
    });

    if (legGar) {
      legGar.innerHTML = labelsGar
        .map(
          (lbl, i) => `
          <div class="mini-stat-row">
            <span class="mini-stat-label"><span class="mini-stat-dot" style="background:${coresGar[i]}"></span>${lbl}</span>
            <span class="mini-stat-val">${formatarPct(dataGar[i], 1)}</span>
          </div>
        `
        )
        .join('');
    }
  }
}

const LABELS_GARANTIA_PT = {
  'Alienacao Fiduciaria': 'Alienação Fiduciária',
  'Penhor Agricola': 'Penhor Agrícola',
  Fidejussoria: 'Fidejussória / Aval',
  Limpa: 'Sem Garantia (Limpa)',
};

const LABELS_LINHA_PT = {
  'Pronaf Custeio Agricola': { completo: 'Pronaf Custeio Agrícola', curto: 'Pronaf Custeio' },
  'Pronamp Investimento Tratores': { completo: 'Pronamp Investimento Tratores', curto: 'Pronamp' },
  'Capital de Giro Rotativo PJ': { completo: 'Capital de Giro Rotativo PJ', curto: 'Giro PJ' },
  'Financiamento de Estoque PJ': { completo: 'Financiamento de Estoque PJ', curto: 'Estoque PJ' },
  'Credito Pessoal Consignado': { completo: 'Crédito Pessoal Consignado', curto: 'Consignado' },
  'Credito Direto ao Consumidor Veiculos': { completo: 'CDC Veículos', curto: 'CDC Veículos' },
  'Financiamento Imobiliario Habitacional': { completo: 'Financiamento Habitacional', curto: 'Habitacional' },
};

const obterNomeGarantiaPT = (raw) => LABELS_GARANTIA_PT[raw] || raw || '--';
const obterNomeLinhaPT = (raw, curto = false) => {
  const entry = LABELS_LINHA_PT[raw];
  if (entry) return curto ? entry.curto : entry.completo;
  return raw || '--';
};

function renderizarDispersaoLinhas(dados) {
  const ctx = document.getElementById('chart-dispersao-linhas');
  if (!ctx) return;
  if (charts.dispersaoLinhas) charts.dispersaoLinhas.destroy();
  const t = obterTemaGrafico();

  const linhas = dados.dispersao_linhas || [];
  if (!linhas.length) return;

  const coresGarantia = {
    'Alienacao Fiduciaria': CORES.verde,
    'Penhor Agricola': CORES.ciano,
    Fidejussoria: CORES.amarelo,
    Limpa: CORES.vermelho,
  };

  const mediaCresc = linhas.reduce((acc, l) => acc + Number(l.crescimento_12m_pct || 0), 0) / linhas.length;
  const mediaRisco = linhas.reduce((acc, l) => acc + Number(l.taxa_risco_linha || 0), 0) / linhas.length;

  const porGarantia = {};
  linhas.forEach((l) => {
    const garRaw = l.tipo_garantia_predominante || 'Outros';
    if (!porGarantia[garRaw]) porGarantia[garRaw] = [];
    porGarantia[garRaw].push({
      x: Number(l.crescimento_12m_pct || 0),
      y: Number(l.taxa_risco_linha || 0),
      r: Math.max(10, Math.min(18, Math.sqrt(Number(l.saldo_linha) / 380000))),
      meta: l,
    });
  });

  const datasets = Object.entries(porGarantia).map(([garRaw, pontos]) => ({
    label: obterNomeGarantiaPT(garRaw),
    data: pontos,
    backgroundColor: `${coresGarantia[garRaw] || CORES.azul}bb`,
    borderColor: coresGarantia[garRaw] || CORES.azul,
    borderWidth: 2,
  }));

  const pluginQuadrantes = {
    id: 'quadrantesLinhas',
    afterDatasetsDraw(chart) {
      const { ctx: c, chartArea: { left, right, top, bottom }, scales: { x, y } } = chart;
      const xMid = x.getPixelForValue(mediaCresc);
      const yMid = y.getPixelForValue(mediaRisco);

      c.save();
      c.strokeStyle = t.muted;
      c.setLineDash([4, 4]);
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(xMid, top);
      c.lineTo(xMid, bottom);
      c.moveTo(left, yMid);
      c.lineTo(right, yMid);
      c.stroke();

      c.setLineDash([]);
      c.font = '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      c.fillStyle = t.muted;
      c.textAlign = 'right';
      c.fillText('Alta Expansão / Maior Risco (Reprecificar)', right - 6, top + 14);
      c.fillText('Alta Expansão / Menor Risco (Escalar)', right - 6, bottom - 8);

      c.font = 'bold 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      c.fillStyle = t.labelOnCanvas;
      c.textAlign = 'center';
      linhas.forEach((l) => {
        const px = x.getPixelForValue(Number(l.crescimento_12m_pct || 0));
        const py = y.getPixelForValue(Number(l.taxa_risco_linha || 0));
        const raio = Math.max(10, Math.min(18, Math.sqrt(Number(l.saldo_linha) / 380000)));
        // Evitar colisão de rótulo para Pronaf Custeio vs Consignado próximos em Y
        const deslocY = l.nome_linha === 'Pronaf Custeio Agricola' ? -(raio + 8) : l.nome_linha === 'Credito Pessoal Consignado' ? raio + 15 : -(raio + 8);
        c.fillText(obterNomeLinhaPT(l.nome_linha, true), px, py + deslocY);
      });
      c.restore();
    },
  };

  charts.dispersaoLinhas = new Chart(ctx, {
    type: 'bubble',
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top',
          labels: { color: t.text, usePointStyle: true, boxWidth: 10, font: { size: 11 } },
        },
        tooltip: {
          callbacks: {
            label: (item) => {
              const m = item.raw.meta;
              return [
                ` ${obterNomeLinhaPT(m.nome_linha)} (${obterNomeGarantiaPT(m.tipo_garantia_predominante)})`,
                ` Saldo: ${formatarMoeda(m.saldo_linha)}`,
                ` Crescimento 12M: +${formatarPct(m.crescimento_12m_pct)}`,
                ` Taxa de Provisão: ${formatarPct(m.taxa_risco_linha)} | AP: ${formatarPct(m.taxa_ap_linha_pct)}`,
                ` LGD Médio: ${formatarPct(m.lgd_medio_pct)}`,
              ];
            },
          },
        },
      },
      scales: {
        x: {
          title: { display: true, text: 'Crescimento de Carteira 12M (%)', color: t.muted },
          grid: { color: t.grid },
          ticks: { color: t.muted, callback: (v) => `${fmtNum(v, 0)}%` },
          suggestedMin: 0,
          suggestedMax: 16,
        },
        y: {
          title: { display: true, text: 'Taxa de Provisão Requerida (%)', color: t.muted },
          grid: { color: t.grid },
          ticks: { color: t.muted, callback: (v) => `${fmtNum(v, 1)}%` },
          suggestedMin: 1,
          suggestedMax: 8,
        },
      },
    },
    plugins: [pluginQuadrantes],
  });
}

function renderizarTabelaLinhasCredito(dados) {
  const tbody = document.getElementById('tbody-linhas-credito');
  if (!tbody) return;
  const linhas = [...(dados.dispersao_linhas || [])].sort(
    (a, b) => Number(b.taxa_risco_linha) - Number(a.taxa_risco_linha)
  );

  tbody.innerHTML = linhas
    .map(
      (l) => `
      <tr>
        <td><strong>${obterNomeLinhaPT(l.nome_linha)}</strong></td>
        <td>${obterNomeGarantiaPT(l.tipo_garantia_predominante)}</td>
        <td class="num-col">${formatarMilhoes(l.saldo_linha, 2)}</td>
        <td class="num-col">+${formatarPct(l.crescimento_12m_pct)}</td>
        <td class="num-col">${formatarPct(l.taxa_ap_linha_pct)}</td>
        <td class="num-col">${formatarPct(l.lgd_medio_pct)}</td>
        <td class="num-col"><strong>${formatarPct(l.taxa_risco_linha)}</strong></td>
      </tr>
    `
    )
    .join('');
}

// ============================================================================
// VISÃO 2 — ABA 3: Safras (Curvas + Heatmap), Ponte DRE-Capital e Simulador
// ============================================================================

function configurarAlternadorVintages(dados) {
  const btnsModo = [
    document.getElementById('btn-toggle-vintages-anuais'),
    document.getElementById('btn-toggle-vintages-maduras'),
    document.getElementById('btn-toggle-vintages-recentes'),
  ].filter(Boolean);

  btnsModo.forEach((btn) => {
    btn.addEventListener('click', () => {
      estadoUI.modoVintages = btn.getAttribute('data-mode') || 'anuais';
      btnsModo.forEach((b) => b.classList.toggle('active', b === btn));
      renderizarMatrizSafras(dados);
    });
  });

  const btnChart = document.getElementById('btn-vintages-view-chart');
  const btnHeat = document.getElementById('btn-vintages-view-heatmap');
  const boxChart = document.getElementById('vintages-chart-container');
  const boxHeat = document.getElementById('vintages-heatmap-container');

  const alternarVisao = (visao) => {
    estadoUI.visaoVintages = visao;
    btnChart?.classList.toggle('active', visao === 'chart');
    btnHeat?.classList.toggle('active', visao === 'heatmap');
    boxChart?.classList.toggle('is-hidden', visao !== 'chart');
    boxHeat?.classList.toggle('is-hidden', visao !== 'heatmap');
    if (visao === 'chart' && charts.vintages) charts.vintages.resize();
  };

  btnChart?.addEventListener('click', () => alternarVisao('chart'));
  btnHeat?.addEventListener('click', () => alternarVisao('heatmap'));
}

function obterSeriesSafras(dados) {
  const mobs = [1, 3, 6, 12, 24];
  const modo = estadoUI.modoVintages;

  if (modo === 'anuais') {
    const fonte = dados.matriz_safras_anuais || [];
    const nomes = ['Safra 2021', 'Safra 2022', 'Safra 2023', 'Safra 2024', 'Safra 2025'];
    return nomes.map((nome) => ({
      label: nome,
      valores: mobs.map((m) => {
        const pt = fonte.find((d) => d.safra === nome && d.mob === m);
        return pt && pt.taxa_ativo_problematico != null
          ? Number((Number(pt.taxa_ativo_problematico) * 100).toFixed(2))
          : null;
      }),
    }));
  }

  const vintages = dados.matriz_safras_vintages || [];
  const mobAlvo = modo === 'maduras' ? 24 : 12;
  const disponiveis = [...new Set(vintages.filter((v) => v.mob === mobAlvo && Number(v.saldo_total) > 0).map((v) => v.safra))].sort();
  const filtradas =
    modo === 'maduras'
      ? disponiveis.filter((s) => s.endsWith('-06') || s.endsWith('-12'))
      : disponiveis.filter((s) => ['-03', '-06', '-09', '-12'].some((suf) => s.endsWith(suf)));
  const selecionadas = filtradas.length >= 5 ? filtradas.slice(-5) : disponiveis.slice(-5);

  return selecionadas.map((safra) => ({
    label: `Safra ${safra}`,
    valores: mobs.map((m) => {
      const pt = vintages.find((d) => d.safra === safra && d.mob === m);
      return pt && pt.taxa_ativo_problematico != null
        ? Number((Number(pt.taxa_ativo_problematico) * 100).toFixed(2))
        : null;
    }),
  }));
}

function renderizarMatrizSafras(dados) {
  const ctx = document.getElementById('chart-vintages');
  const tbodyHeat = document.getElementById('tbody-vintages-heatmap');
  if (!ctx) return;
  if (charts.vintages) charts.vintages.destroy();
  const t = obterTemaGrafico();

  const mobs = [1, 3, 6, 12, 24];
  const cores = [CORES.azul, CORES.verde, CORES.amarelo, CORES.vermelho, CORES.roxo];
  const series = obterSeriesSafras(dados);

  charts.vintages = new Chart(ctx, {
    type: 'line',
    data: {
      labels: mobs.map((m) => `MOB ${m} (${m === 1 ? '1 mês' : `${m} meses`})`),
      datasets: series.map((s, idx) => ({
        label: s.label,
        data: s.valores,
        borderColor: cores[idx % cores.length],
        backgroundColor: cores[idx % cores.length],
        borderWidth: 2.5,
        tension: 0.2,
        spanGaps: true,
        pointRadius: 4.5,
        pointHoverRadius: 7,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'top',
          labels: { color: t.text, boxWidth: 10, usePointStyle: true, font: { size: 11 } },
        },
        tooltip: {
          callbacks: {
            label: (item) =>
              ` ${item.dataset.label}: ${item.parsed.y != null ? formatarPct(item.parsed.y) : 'Em maturação'}`,
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: t.muted } },
        y: {
          grid: { color: t.grid },
          ticks: { color: t.muted, callback: (v) => `${fmtNum(v, 1)}%` },
        },
      },
    },
  });

  // Renderizar tabela heatmap complementar
  if (tbodyHeat) {
    tbodyHeat.innerHTML = series
      .map((s) => {
        const cols = s.valores
          .map((v) => {
            if (v === null) return '<td class="num-col">--</td>';
            const alpha = Math.min(0.45, Math.max(0.06, v / 22));
            const bg = v >= 8 ? `rgba(239, 68, 68, ${alpha})` : v >= 4 ? `rgba(245, 158, 11, ${alpha})` : `rgba(16, 185, 129, ${alpha})`;
            return `<td class="num-col heat-cell" style="background:${bg}">${formatarPct(v)}</td>`;
          })
          .join('');
        return `<tr><td><strong>${s.label}</strong></td>${cols}</tr>`;
      })
      .join('');
  }
}

function renderizarPonteDRE(dados) {
  const ponte = dados.ponte_dre_capital_12m;
  const gridEl = document.getElementById('ponte-dre-cards');
  const canvas = document.getElementById('chart-ponte-dre');
  if (!ponte || !gridEl || !canvas) return;
  const t = obterTemaGrafico();

  gridEl.innerHTML = `
    <div class="ponte-mini-card">
      <span class="ponte-mini-label">Despesa Bruta PDD 12M</span>
      <strong class="ponte-mini-value text-danger">-${formatarMilhoes(ponte.despesa_bruta_pdd_12m, 2)}</strong>
      <span class="ponte-mini-sub">Constituição bruta na DRE</span>
    </div>
    <div class="ponte-mini-card">
      <span class="ponte-mini-label">Recuperações 12M</span>
      <strong class="ponte-mini-value text-success">+${formatarMilhoes(ponte.recuperacao_credito_12m, 2)}</strong>
      <span class="ponte-mini-sub">Créditos baixados recuperados</span>
    </div>
    <div class="ponte-mini-card">
      <span class="ponte-mini-label">Despesa Líquida (CoR)</span>
      <strong class="ponte-mini-value text-warning">-${formatarMilhoes(ponte.despesa_liquida_pdd_12m, 2)}</strong>
      <span class="ponte-mini-sub">CoR 12M: ${formatarPct(dados.kpis_topo.percentual_cor_12m)}</span>
    </div>
    <div class="ponte-mini-card">
      <span class="ponte-mini-label">Sobras Líquidas 12M</span>
      <strong class="ponte-mini-value text-success">${formatarMilhoes(ponte.sobras_liquidas_12m, 2)}</strong>
      <span class="ponte-mini-sub">Base anual de retenção</span>
    </div>
    <div class="ponte-mini-card">
      <span class="ponte-mini-label">Patrimônio de Referência</span>
      <strong class="ponte-mini-value">${formatarMilhoes(ponte.patrimonio_referencia, 2)}</strong>
      <span class="ponte-mini-sub">Basileia ${formatarPct(ponte.indice_basileia_pct)}</span>
    </div>
  `;

  if (charts.ponteDRE) charts.ponteDRE.destroy();
  charts.ponteDRE = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: ['Despesa Bruta PDD', 'Recuperações', 'Despesa Líquida (CoR)', 'Sobras Líquidas 12M'],
      datasets: [
        {
          label: 'Valores 12M (R$)',
          data: [
            -Number(ponte.despesa_bruta_pdd_12m),
            Number(ponte.recuperacao_credito_12m),
            -Number(ponte.despesa_liquida_pdd_12m),
            Number(ponte.sobras_liquidas_12m),
          ],
          backgroundColor: [CORES.vermelho, CORES.verdeClaro, CORES.amarelo, CORES.azul],
          borderRadius: 6,
          maxBarThickness: 64,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (item) => ` ${formatarMoeda(item.parsed.y)}`,
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: t.text } },
        y: {
          grid: { color: t.grid },
          ticks: { color: t.muted, callback: (v) => formatarMilhoes(v, 0) },
        },
      },
    },
  });
}

// ============================================================================
// Simulador What-If de Capital (Base 100% Conciliada + Controle de LGD)
// ============================================================================

function inicializarSimuladorCapital(dados) {
  const base = dados.simulador_capital_base;
  const sliderAP = document.getElementById('stress-slider');
  const sliderLGD = document.getElementById('lgd-slider');
  const botoesCenario = document.querySelectorAll('.scenario-btn');
  if (!sliderAP || !sliderLGD || !base) return;

  // Calibra LGD inicial com o LGD real do Estágio 3 da base conciliada
  const lgdInicial = Math.round(Number(base.lgd_medio_ap_pct || 50));
  sliderLGD.value = String(Math.min(70, Math.max(35, lgdInicial)));

  const carteiraTotal = Number(base.carteira_total);
  const sobrasBase = Number(base.sobras_anuais_12m || base.sobras_atuais);
  const prBase = Number(base.patrimonio_referencia);
  const rwaBase = Number(base.rwa_risco_credito);

  const recalcular = () => {
    const deltaAPPct = parseFloat(sliderAP.value);
    const lgdPct = parseFloat(sliderLGD.value);

    setText('slider-valor-display', `+${formatarPct(deltaAPPct, 1)}`);
    setText('lgd-valor-display', formatarPct(lgdPct, 1));

    const volumeNovoAP = carteiraTotal * (deltaAPPct / 100);
    const adicionalProvisao = volumeNovoAP * (lgdPct / 100);
    const sobrasProjetada = sobrasBase - adicionalProvisao;
    const variacaoSobrasPct = sobrasBase > 0 ? ((sobrasProjetada - sobrasBase) / sobrasBase) * 100 : 0;

    const prProjetado = prBase - adicionalProvisao;
    const basileiaAtual = (prBase / rwaBase) * 100;
    const basileiaProjetada = (prProjetado / rwaBase) * 100;
    const margemSolvencia = basileiaProjetada - 10.5;

    setText('sim-delta-provisao', `+ ${formatarMoeda(adicionalProvisao)}`);
    setText('sim-delta-ap-volume', `Choque de ${formatarMoeda(volumeNovoAP)} em AP × LGD ${formatarPct(lgdPct, 0)}`);
    setText('sim-sobras-atual', formatarMoeda(sobrasBase));

    const elSobrasProj = document.getElementById('sim-sobras-projetada');
    if (elSobrasProj) {
      elSobrasProj.textContent = formatarMoeda(sobrasProjetada);
      elSobrasProj.className = `impact-simulated ${sobrasProjetada < 0 ? 'negative' : variacaoSobrasPct <= -35 ? 'warning' : 'positive'}`;
    }
    setText('sim-sobras-impacto-pct', `Variação nas Sobras 12M: ${formatarPct(variacaoSobrasPct, 1)}`);

    setText('sim-capital-atual', formatarPct(basileiaAtual));
    const elCapProj = document.getElementById('sim-capital-projetado');
    if (elCapProj) {
      elCapProj.textContent = formatarPct(basileiaProjetada);
      elCapProj.className = `impact-simulated ${basileiaProjetada >= 15.0 ? 'positive' : basileiaProjetada >= 10.5 ? 'warning' : 'negative'}`;
    }

    const elMargem = document.getElementById('sim-margem-basileia');
    if (elMargem) {
      elMargem.textContent = formatarPP(margemSolvencia);
      elMargem.className = `impact-simulated ${margemSolvencia >= 4.5 ? 'positive' : margemSolvencia >= 0 ? 'warning' : 'negative'}`;
    }

    // Ponteiro proporcional (escala real 0% a 50%)
    const pointer = document.getElementById('basileia-gauge-pointer');
    if (pointer) {
      const pctPos = Math.max(2, Math.min(98, (basileiaProjetada / 50.0) * 100));
      pointer.style.left = `${pctPos.toFixed(1)}%`;
    }
    setText('basileia-pointer-tag', formatarPct(basileiaProjetada));

    // Badges desacoplados: Solvência (Basileia) vs. Resultado (Sobras)
    const elBadgeBas = document.getElementById('basileia-gauge-status-label');
    if (elBadgeBas) {
      if (basileiaProjetada >= 15.0) {
        elBadgeBas.textContent = `Solvência: Confortável (${formatarPct(basileiaProjetada)})`;
        elBadgeBas.className = 'gauge-status-badge';
      } else if (basileiaProjetada >= 10.5) {
        elBadgeBas.textContent = `Solvência: Alerta Prudencial (${formatarPct(basileiaProjetada)})`;
        elBadgeBas.className = 'gauge-status-badge alert';
      } else {
        elBadgeBas.textContent = `Solvência: Abaixo do Piso (${formatarPct(basileiaProjetada)})`;
        elBadgeBas.className = 'gauge-status-badge critical';
      }
    }

    const elBadgeSob = document.getElementById('sobras-status-badge');
    if (elBadgeSob) {
      if (variacaoSobrasPct > -20) {
        elBadgeSob.textContent = 'Sobras 12M: Absorção Benigna';
        elBadgeSob.className = 'gauge-status-badge';
      } else if (variacaoSobrasPct > -45 && sobrasProjetada >= 0) {
        elBadgeSob.textContent = 'Sobras 12M: Pressão Moderada';
        elBadgeSob.className = 'gauge-status-badge alert';
      } else {
        elBadgeSob.textContent = 'Sobras 12M: Pressão Severa';
        elBadgeSob.className = 'gauge-status-badge critical';
      }
    }

    // Parecer coerente com ambos os eixos
    const elTag = document.getElementById('sim-status-tag');
    const elTxt = document.getElementById('sim-parecer-texto');
    if (elTag && elTxt) {
      if (variacaoSobrasPct > -20 && basileiaProjetada >= 15.0) {
        elTag.textContent = 'Solvência Confortável · Resultado Protegido';
        elTag.className = 'opinion-status-tag';
        elTxt.innerHTML = `Sob choque de <strong>+${formatarPct(deltaAPPct, 1)}</strong> no AP com LGD de <strong>${formatarPct(lgdPct, 0)}</strong> (PDD adicional de <strong>${formatarMoeda(adicionalProvisao)}</strong>), as Sobras 12M seguem em <strong>${formatarMoeda(sobrasProjetada)}</strong> e a Basileia permanece em <strong>${formatarPct(basileiaProjetada)}</strong> (${formatarPP(margemSolvencia)} sobre o piso Bacen).`;
      } else if (basileiaProjetada >= 15.0) {
        elTag.textContent = 'Solvência Confortável · Atenção nas Sobras';
        elTag.className = 'opinion-status-tag alert';
        elTxt.innerHTML = `O choque consome <strong>${formatarPct(Math.abs(variacaoSobrasPct), 1)}</strong> das Sobras 12M (${sobrasProjetada < 0 ? 'gerando déficit operacional no exercício' : `sobras residuais de <strong>${formatarMoeda(sobrasProjetada)}</strong>`}). Apesar do impacto na DRE, o Índice de Basileia de <strong>${formatarPct(basileiaProjetada)}</strong> segue acima da meta interna de 15,00% — recomenda-se priorizar a destinação ao Fundo de Reserva.`;
      } else {
        elTag.textContent = 'Atenção Prudencial de Capital e Resultado';
        elTag.className = 'opinion-status-tag critical';
        elTxt.innerHTML = `O débito adicional de <strong>${formatarMoeda(adicionalProvisao)}</strong> pressiona simultaneamente as sobras (${formatarMoeda(sobrasProjetada)}) e traz a Basileia para <strong>${formatarPct(basileiaProjetada)}</strong> (abaixo da meta interna de 15,00%). Impõe-se contenção imediata de concessões sem garantia real e plano de reforço patrimonial.`;
      }
    }
  };

  botoesCenario.forEach((btn) => {
    btn.addEventListener('click', () => {
      botoesCenario.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      sliderAP.value = btn.getAttribute('data-stress');
      recalcular();
    });
  });

  sliderAP.addEventListener('input', () => {
    botoesCenario.forEach((b) => {
      b.classList.toggle('active', parseFloat(b.getAttribute('data-stress')) === parseFloat(sliderAP.value));
    });
    recalcular();
  });

  sliderLGD.addEventListener('input', recalcular);
  recalcular();
}

// ============================================================================
// Modais Executivos (Hidratação Dinâmica, Focus Trap e Impressão Isolada)
// ============================================================================

function configurarModais() {
  const pares = [
    { modal: 'modal-briefing', open: 'btn-open-briefing', close: ['btn-close-briefing', 'btn-dismiss-briefing'], print: 'btn-print-briefing' },
    { modal: 'modal-matriz', open: 'btn-open-matriz', close: ['btn-close-matriz', 'btn-dismiss-matriz'], print: 'btn-print-matriz' },
    { modal: 'modal-glossario', open: 'btn-open-glossario', close: ['btn-close-glossario', 'btn-dismiss-glossario'], print: null },
  ];

  const fecharTodos = () => {
    pares.forEach(({ modal }) => {
      document.getElementById(modal)?.classList.remove('active');
    });
    if (estadoUI.ultimoFocoModal && typeof estadoUI.ultimoFocoModal.focus === 'function') {
      estadoUI.ultimoFocoModal.focus();
      estadoUI.ultimoFocoModal = null;
    }
  };

  const abrirModal = (modalEl, triggerEl) => {
    if (!modalEl) return;
    estadoUI.ultimoFocoModal = triggerEl || document.activeElement;
    modalEl.classList.add('active');
    const primeiroFocavel = modalEl.querySelector('button, [href], input, select, [tabindex]:not([tabindex="-1"])');
    primeiroFocavel?.focus();
  };

  pares.forEach(({ modal, open, close, print }) => {
    const modalEl = document.getElementById(modal);
    const openBtn = document.getElementById(open);
    openBtn?.addEventListener('click', () => abrirModal(modalEl, openBtn));
    close.forEach((id) => document.getElementById(id)?.addEventListener('click', fecharTodos));
    modalEl?.addEventListener('click', (ev) => {
      if (ev.target === modalEl) fecharTodos();
    });
    if (print) {
      document.getElementById(print)?.addEventListener('click', () => {
        document.body.classList.add('printing-modal');
        window.print();
      });
    }
  });

  document.addEventListener('keydown', (ev) => {
    const ativo = document.querySelector('.modal-overlay.active');
    if (!ativo) return;
    if (ev.key === 'Escape') {
      fecharTodos();
      return;
    }
    if (ev.key === 'Tab') {
      const focaveis = [...ativo.querySelectorAll('button, [href], input, select, [tabindex]:not([tabindex="-1"])')];
      if (!focaveis.length) return;
      const first = focaveis[0];
      const last = focaveis[focaveis.length - 1];
      if (ev.shiftKey && document.activeElement === first) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && document.activeElement === last) {
        ev.preventDefault();
        first.focus();
      }
    }
  });
}

function preencherModalBriefing(dados) {
  const kpis = dados.kpis_topo;
  const ponte = dados.ponte_dre_capital_12m || {};
  const trans = dados.perfil_institucional?.transicao_resolucao_cmn_4966 || {};
  const snccList = (dados.benchmarking_ifdata || []).filter((b) => b.segmento_analise === 'SNCC Consolidado');
  const mediaSNCC = snccList.length ? Number(snccList[snccList.length - 1].percentual_ap_ifdata) * 100 : 5.68;
  const delta = Number(kpis.taxa_ativo_problematico_pct) - mediaSNCC;

  const setHtml = (id, html) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  };

  setHtml(
    'briefing-item-1',
    `A taxa de Ativo Problemático da Singular atingiu <strong>${formatarPct(kpis.taxa_ativo_problematico_pct)}</strong> (${formatarMoeda(kpis.saldo_ativo_problematico)}), posicionando-se <strong>${formatarPP(delta)}</strong> frente ao SNCC Consolidado (${formatarPct(mediaSNCC)}). Pelos dados do REF Bacen (<em>"A 4.966 é a culpada?"</em>), o AP do cooperativismo já crescia cerca de 1 p.p. ao ano sob a Res. 2.682, enquanto o custo de provisão anualizado do sistema permaneceu estável em 4,20%.`
  );

  setHtml(
    'briefing-item-2',
    `A Provisão Constituída soma <strong>${formatarMoeda(kpis.saldo_provisao_constituida)} (${formatarPct(kpis.taxa_provisao_pct)})</strong>, cumprindo <strong>${formatarMult(kpis.indice_cobertura_ecl)}</strong> da Perda Esperada (gap nominal de ${formatarPP(kpis.gap_cobertura_pct)} frente ao AP). O ajuste inicial de abertura da Res. 4.966 (${formatarMoeda(trans.ajuste_balanco_abertura_brl || 3210000)}, impacto de ${formatarPct(trans.impacto_patrimonio_liquido_pct || -2.75)} no PL) segue escalonado no PR conforme a Res. BCB nº 352.`
  );

  setHtml(
    'briefing-item-3',
    `O Índice de Basileia conciliado está em <strong>${formatarPct(ponte.indice_basileia_pct)}</strong> (PR de ${formatarMoeda(ponte.patrimonio_referencia)} sobre RWA de ${formatarMoeda(ponte.rwa_risco_credito)}), garantindo folga prudencial de <strong>${formatarPP(ponte.margem_solvencia_pp)}</strong> acima do piso Bacen (10,50%). As Sobras Líquidas acumuladas em 12 meses de <strong>${formatarMoeda(ponte.sobras_liquidas_12m)}</strong> oferecem absorção confortável para contingências.`
  );

  setHtml(
    'briefing-item-4',
    `
      <li><strong>Recuperação no Over90:</strong> Atuar sobre os <strong>${formatarMoeda(kpis.saldo_over90)}</strong> vencidos há mais de 90 dias (${formatarPct(kpis.percentual_over90_no_ap_pct)} do AP) para ampliar recuperações e manter o CoR abaixo do SNCC.</li>
      <li><strong>Contenção de Estágio 2 (SICR):</strong> Monitorar a migração S1→S2 antes da passagem para Lifetime ECL e <em>stop accrual</em>.</li>
      <li><strong>Disciplina de Garantias:</strong> Preservar a colateralização forte (60,0% em alienação fiduciária e penhor) para manter o LGD do Estágio 3 próximo de 50%.</li>
      <li><strong>Destinação de Sobras:</strong> Priorizar reforço do Fundo de Reserva para sustentar a Basileia acima da meta interna de 15,00%.</li>
    `
  );
}

function preencherModalMatriz(dados) {
  const grid = document.getElementById('role-matrix-grid');
  if (!grid) return;

  const kpis = dados.kpis_topo;
  const ponte = dados.ponte_dre_capital_12m || {};
  const est2 = (dados.resumo_ecl_por_estagio || []).find((e) => e.estagio === 2) || {};
  const trans = dados.perfil_institucional?.transicao_resolucao_cmn_4966 || {};

  const cards = [
    {
      cls: 'ceo',
      badge: 'CEO / Diretor-Presidente',
      headline: 'Alocação de Capital, Sobras e Governança com o Conselho',
      acoes: [
        `<strong>Preservação das Sobras 12M (${formatarMoeda(ponte.sobras_liquidas_12m)}):</strong> Vincular o orçamento de expansão de crédito à retenção mínima para o Fundo de Reserva, preservando Basileia acima de 15,00%.`,
        `<strong>Narrativa Regulatória ao Conselho:</strong> Apresentar as séries do REF Bacen comprovando que o avanço do AP é ciclo macroeconômico e não efeito artificial da Res. 4.966.`,
        `<strong>Crescimento Sustentável:</strong> Conciliar a liderança regional no Vale do Jequitinhonha com crescimento de RWA compatível com a geração orgânica de capital.`,
      ],
    },
    {
      cls: 'cro',
      badge: 'CRO / Diretor de Riscos',
      headline: 'Contenção de Estágio 2 (SICR) e Calibração de PD / LGD',
      acoes: [
        `<strong>Barreira ao Estágio 2:</strong> Acompanhar os ${est2.qtd_contratos || 0} contratos em SICR (${formatarMoeda(est2.saldo_devedor)}) com alertas precoces de queda de rating (&ge; 2 níveis) antes do atraso financeiro.`,
        `<strong>Governança de Cura e Forbearance:</strong> Aplicar estritamente os critérios da Res. BCB nº 352 para reestruturações e períodos de cura sem mascarar perda esperada.`,
        `<strong>Refinamento de LGD Rural:</strong> Documentar a taxa real de recuperação de garantias fiduciárias e penhor agrícola para sustentar o LGD auditável (~${formatarPct(dados.simulador_capital_base?.lgd_medio_ap_pct || 50)}).`,
      ],
    },
    {
      cls: 'cfo',
      badge: 'CFO / Diretor Financeiro',
      headline: 'Gestão do CoR, Ponte DRE-Capital e Escalonamento BCB 352',
      acoes: [
        `<strong>Controle do CoR 12M (${formatarPct(kpis.percentual_cor_12m)}):</strong> Monitorar a despesa bruta de PDD (${formatarMoeda(ponte.despesa_bruta_pdd_12m)}) contra a meta de recuperações (${formatarMoeda(ponte.recuperacao_credito_12m)}).`,
        `<strong>Escalonamento no PR (BCB 352):</strong> Planejar o impacto gradual do ajuste de abertura (${formatarMoeda(trans.ajuste_balanco_abertura_brl || 3210000)}) nas janelas de 2026 (50%), 2027 (75%) e 2028 (100%).`,
        `<strong>Stress Tests Trimestrais:</strong> Executar simulações de +ΔAP × LGD para assegurar folga prudencial mínima de +4,50 p.p. acima do piso Bacen (10,50%).`,
      ],
    },
    {
      cls: 'cco',
      badge: 'CCO / Diretor Comercial',
      headline: 'Precificação Ajustada ao Risco e Força-Tarefa Over90',
      acoes: [
        `<strong>Recuperação no Over90 (${formatarMoeda(kpis.saldo_over90)}):</strong> Estruturar frente dedicada sobre os ${formatarPct(kpis.percentual_over90_no_ap_pct)} do AP em atraso superior a 90 dias.`,
        `<strong>Mix Orientado por Quadrante:</strong> Priorizar modalidades com garantia real (alienação fiduciária e penhor) e reprecificar linhas com maior taxa de provisão.`,
        `<strong>Capacitação na Ponta:</strong> Treinar gerentes de relacionamento para detectar estresse de fluxo de caixa no ciclo produtivo antes da migração ao Estágio 2.`,
      ],
    },
  ];

  grid.innerHTML = cards
    .map(
      (c) => `
      <div class="role-card">
        <div class="role-card-header ${c.cls}">
          <span class="role-badge">${c.badge}</span>
        </div>
        <h4 class="role-headline">${c.headline}</h4>
        <ul class="role-actions-list">
          ${c.acoes.map((a) => `<li>${a}</li>`).join('')}
        </ul>
      </div>
    `
    )
    .join('');
}

// Helper simples de DOM
function setText(id, texto) {
  const el = document.getElementById(id);
  if (el && texto !== undefined && texto !== null) {
    el.textContent = String(texto);
  }
}
