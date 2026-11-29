/**
 * @fileoverview Aplicação cliente nativa Vanilla JS para o painel executivo Radar 4966.
 * Consome data/dashboard_data.json e renderiza a Visão 1 (Panorama Sistêmico Bacen) e a
 * Visão 2 (Estudo de Caso Singular sob Res. CMN nº 4.966 e Res. BCB nº 352), incluindo
 * tema Claro/Escuro, impressão PDF (relatório completo e modais isolados), matriz de
 * migração de estágios, mapa de quadrantes por modalidade, ponte DRE-Capital e simulador What-If.
 */

import {
  exportarDossiePDF,
  limparDossiePDF,
  montarDossiePDFSincrono,
} from './pdf_report.js';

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

const formatarPctSinal = (valor, casas = 2) => {
  if (valor === undefined || valor === null || Number.isNaN(Number(valor))) return '--%';
  const num = Number(valor);
  const sinal = num > 0 ? '+' : '';
  return `${sinal}${fmtNum(num, casas)}%`;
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

const percentual = (proporcao) => proporcao == null ? null : Number(proporcao) * 100;
const percentualDaBase = (saldo, base) => saldo == null || !(base > 0) ? null : (saldo / base) * 100;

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
    if (dadosGlobais.metadata?.versao_dados !== 2) {
      throw new Error('Dataset incompatível. Gere uma nova coleta do BCB.');
    }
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
  preencherRodapeGovernanca(dados);
  atualizarCabecalhoPorModo(dados);
  atualizarLenteExecutiva(dados);
}

function preencherRodapeGovernanca(dados) {
  const meta = dados.metadata || {};
  const estudo = dados.estudo_impacto_4966_sncc || {};
  setText(
    'footer-corte-dados',
    `IF.data ${formatarTrimestre(meta.competencia_ifdata)} · REF ${formatarMesAnoCurto(meta.competencia_ref)} (corte travado em ${meta.data_corte_analise || meta.competencia_ifdata})`
  );
  setText('footer-seed-singular', `seed=${meta.seed_singular ?? 42} · ${meta.total_competencias ?? 78} meses`);
  setText('footer-ref-hash', estudo.sha256_anexo || '--');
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

function lerCenarioSimuladorAtual() {
  const sliderAP = document.getElementById('stress-slider');
  const sliderLGD = document.getElementById('lgd-slider');
  const lgdPadrao = Math.round(Number(dadosGlobais?.simulador_capital_base?.lgd_medio_ap_pct || 46));
  return {
    deltaAPPct: sliderAP ? parseFloat(sliderAP.value) : 1.5,
    lgdPct: sliderLGD ? parseFloat(sliderLGD.value) : lgdPadrao,
  };
}

function configurarTemaEImpressao() {
  const btnTheme = document.getElementById('btn-toggle-theme');
  const labelTheme = document.getElementById('label-theme');
  const btnConfirmPdf = document.getElementById('btn-confirm-export-pdf');
  const modalExportPdf = document.getElementById('modal-export-pdf');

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

  if (btnConfirmPdf) {
    btnConfirmPdf.addEventListener('click', async () => {
      if (!dadosGlobais) return;
      const escopoEl = document.querySelector('input[name="pdf-escopo"]:checked');
      const opcoes = {
        escopo: escopoEl ? escopoEl.value : 'completo',
        incluirGraficos: document.getElementById('pdf-opt-graficos')?.checked !== false,
        incluirTabelasCompletas: document.getElementById('pdf-opt-tabelas')?.checked !== false,
        incluirGovernanca: document.getElementById('pdf-opt-governanca')?.checked !== false,
        cenarioSimulador: lerCenarioSimuladorAtual(),
      };
      modalExportPdf?.classList.remove('active');
      document.body.classList.remove('printing-modal');
      await exportarDossiePDF(dadosGlobais, opcoes);
    });
  }

  window.addEventListener('beforeprint', () => {
    if (!document.body.classList.contains('printing-dossier') && dadosGlobais) {
      const params = new URLSearchParams(window.location.search);
      const escopoParam = params.get('pdf');
      const escopoValido = ['completo', 'macro', 'singular', 'briefing', 'matriz'].includes(escopoParam)
        ? escopoParam
        : 'completo';
      montarDossiePDFSincrono(dadosGlobais, {
        escopo: escopoValido,
        incluirGraficos: true,
        incluirTabelasCompletas: true,
        incluirGovernanca: true,
        cenarioSimulador: lerCenarioSimuladorAtual(),
      });
    }
  });

  window.addEventListener('afterprint', () => {
    document.body.classList.remove('printing-modal');
    limparDossiePDF();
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

  const competencia = estadoUI.modo === 'macro'
    ? dados.metadata.competencia_ref
    : dados.metadata.competencia_mais_recente;
  const dtFech = new Date(`${competencia}T00:00:00`);
  const mesAno = dtFech.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '').toUpperCase();
  if (elMetaComp) elMetaComp.textContent = mesAno;

  if (estadoUI.modo === 'macro') {
    const ultSNCC = dados.estudo_impacto_4966_sncc.serie_mensal_ap.at(-1);

    if (headerTitle) headerTitle.textContent = 'Radar 4966 — Panorama Sistêmico Nacional';
    if (headerSubtitle) {
      headerSubtitle.textContent =
        'Crédito, ativos problemáticos e provisões nos dados oficiais do Banco Central';
    }
    if (badgeMode) {
      badgeMode.textContent = 'Visão 1: Panorama Sistêmico Bacen';
      badgeMode.className = 'brand-badge';
    }
    if (elPrimLabel) elPrimLabel.textContent = 'AP SNCC · REF';
    if (elPrimVal) elPrimVal.textContent = formatarPct(ultSNCC.taxa_ap_sncc);
    if (elSecLabel) elSecLabel.textContent = 'Fonte';
    if (elSecVal) {
      elSecVal.textContent = 'IF.data e REF';
      elSecVal.className = 'meta-success';
    }
  } else {
    const kpis = dados.kpis_topo;
    const cap = dados.simulador_capital_base;
    const folga = Number(cap.indice_capital_atual_pct) - Number(cap.referencia_capital_pct);

    if (headerTitle) headerTitle.textContent = 'Radar 4966 — Estudo de Caso: Sicoob Credijequitinhonha';
    if (headerSubtitle) {
      headerSubtitle.textContent =
        'Gestão de Risco de Crédito, ECL e Capital Regulatório | Resolução CMN nº 4.966 e Resolução BCB nº 352 | Capelinha - MG';
    }
    if (badgeMode) {
      badgeMode.textContent = 'Visão 2 · Carteira emulada';
      badgeMode.className = 'brand-badge highlight';
    }
    if (elPrimLabel) elPrimLabel.textContent = 'Carteira emulada';
    if (elPrimVal) elPrimVal.textContent = formatarMilhoes(kpis.carteira_ativa);
    if (elSecLabel) elSecLabel.textContent = 'Basileia no cenário';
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
  const kpis = dados.kpis_topo;
  const ponte = dados.ponte_dre_capital_12m;
  const est2 = dados.resumo_ecl_por_estagio.find((e) => e.estagio === 2);
  const mig = dados.matriz_migracao_estagios.resumo;
  const textos = {
    geral: `A carteira emulada soma ${formatarMoeda(kpis.carteira_ativa)}, com AP de ${formatarPct(kpis.taxa_ativo_problematico_pct)} e custo de risco líquido de ${formatarPct(kpis.percentual_cor_12m)}.`,
    ceo: `Na simulação, as sobras em 12 meses somam ${formatarMoeda(ponte.sobras_liquidas_12m)}. O simulador mantém o RWA total constante para mostrar a sensibilidade do índice de capital.`,
    cro: `O modelo tem ${est2?.qtd_contratos ?? 0} operações no estágio 2. Entre os contratos presentes nos dois meses, ${mig.deterioracao_sicr_contratos} passaram do estágio 1 ao 2.`,
    cfo: `A DRE emulada tem ${formatarMoeda(ponte.despesa_bruta_pdd_12m)} de despesa bruta e ${formatarMoeda(ponte.recuperacao_credito_12m)} de recuperações em 12 meses.`,
    cco: `Na carteira emulada, ${formatarMoeda(kpis.saldo_over90)} estão em operações com atraso superior a 90 dias.`,
  };
  setText('role-lens-brief', textos[estadoUI.lente] ?? textos.geral);
}

// ============================================================================
// VISÃO 1: Panorama Sistêmico Nacional (100% Dinâmico a partir do JSON)
// ============================================================================

function renderizarVisaoMacro(dados) {
  const ifdata = dados.benchmarking_ifdata;
  const dataIF = dados.metadata.competencia_ifdata;
  const carteira = ifdata.find((i) => i.segmento_analise === 'Universo IF.data' && i.data_trimestre === dataIF);
  const singulares = ifdata.find((i) => i.segmento_analise === 'Cooperativas Singulares' && i.data_trimestre === dataIF);
  const estudo = dados.estudo_impacto_4966_sncc;
  const apREF = estudo.serie_mensal_ap.at(-1);
  const refs = dados.benchmarking_ref;
  const refSNCC = refs.filter((r) => r.segmento === 'SNCC').at(-1);
  const refSFN = refs.find((r) => r.segmento === 'SFN' && r.data_semestre === refSNCC.data_semestre);
  const anteriores = ifdata.filter((i) =>
    i.data_trimestre.slice(0, 4) === String(Number(dataIF.slice(0, 4)) - 1)
    && i.data_trimestre.slice(4) === dataIF.slice(4)
  );
  const variacaoAnual = (item) => {
    const base = anteriores.find((a) => a.segmento_analise === item?.segmento_analise);
    return base?.carteira_total_bacen
      ? (item.carteira_total_bacen / base.carteira_total_bacen - 1) * 100 : null;
  };
  const refData = formatarMesAnoCurto(refSNCC.data_semestre);
  const apS1 = apREF.segmentos_ap_pct['Privados S1'];
  const apSNCC = apREF.taxa_ap_sncc;

  setText('macro-intro-date', `IF.data ${formatarTrimestre(dataIF)} · REF ${formatarMesAnoCurto(apREF.data_competencia)}`);
  setText('macro-kpi-carteira-sfn', formatarBilhoes(carteira?.carteira_total_bacen));
  setText('macro-kpi-sfn-data', formatarTrimestre(dataIF));
  setText('macro-kpi-sfn-cresc', formatarPctSinal(variacaoAnual(carteira), 1));
  setText('macro-kpi-carteira-sncc', formatarBilhoes(singulares?.carteira_total_bacen));
  setText('macro-kpi-sncc-share', `Participação no universo IF.data · ${formatarPct(
    percentualDaBase(singulares?.carteira_total_bacen, carteira?.carteira_total_bacen), 1
  )}`);
  setText('macro-kpi-sncc-cresc', formatarPctSinal(variacaoAnual(singulares), 1));
  setText('macro-kpi-ap-comparativo', `${formatarPct(apSNCC)} / ${formatarPct(apS1)}`);
  setText('macro-kpi-ap-sub', `SNCC / privados S1 · ${formatarMesAnoCurto(apREF.data_competencia)}`);
  setText('macro-kpi-ap-sing', formatarPct(percentual(singulares?.percentual_ap_ifdata)));
  setText('macro-kpi-ap-spread', formatarPP(apS1 == null ? null : apSNCC - apS1));
  setText('macro-kpi-over90-sfn', formatarBilhoes(carteira?.ap_over90_bacen));
  setText('macro-kpi-over90-sub', `${formatarPct(
    percentualDaBase(carteira?.ap_over90_bacen, carteira?.carteira_risco_bacen)
  )} da carteira com rubricas de risco publicadas`);
  setText('macro-kpi-over90-sing', formatarBilhoes(singulares?.ap_over90_bacen));
  setText('macro-kpi-prov-sfn', formatarPct(percentual(refSFN?.taxa_provisao_constituida)));
  setText('macro-kpi-prov-sub', `Provisão constituída sobre a carteira no REF · ${refData}`);
  setText('macro-kpi-prov-sncc', formatarPct(percentual(refSNCC.taxa_provisao_constituida)));
  setText('macro-kpi-cor-ref', `${formatarPct(percentual(refSFN?.custo_credito_12m_percentual))} / ${formatarPct(percentual(refSNCC.custo_credito_12m_percentual))}`);
  setText('macro-kpi-cor-sub', `SFN / SNCC · 12 meses até ${refData}`);
  setText('macro-kpi-cob-sncc', formatarMult(refSNCC.indice_cobertura_perda_esperada, 2));
  setText('macro-kpi-cob-sfn', formatarMult(refSFN?.indice_cobertura_perda_esperada, 2));
  setText('macro-insight-ref', `Em ${refData}, a provisão constituída equivalia a ${formatarMult(
    refSNCC.indice_cobertura_perda_esperada, 2
  )} da perda esperada estimada pelo BCB para o SNCC.`);

  renderizarGraficoMacroHistorico(dados);
  renderizarGraficoMacroREF(dados);
  renderizarEstudoQuebra4966(estudo);
  preencherTabelaMacroBacen(ifdata);
}

function renderizarGraficoMacroHistorico(dados) {
  const canvas = document.getElementById('chart-macro-historico');
  if (!canvas) return;
  const pontos = dados.estudo_impacto_4966_sncc.serie_mensal_ap;
  const t = obterTemaGrafico();
  const cores = {
    SNCC: CORES.verde,
    'Privados S1': CORES.azul,
    Públicos: CORES.laranja,
    'Demais privados': CORES.roxo,
    Digitais: CORES.ciano,
  };
  if (charts.macroHistorico) charts.macroHistorico.destroy();

  charts.macroHistorico = new Chart(canvas, {
    type: 'line',
    data: {
      labels: pontos.map((p) => p.mes_ano),
      datasets: Object.entries(cores).map(([segmento, cor]) => ({
        label: segmento,
        data: pontos.map((p) => p.segmentos_ap_pct[segmento]),
        borderColor: cor,
        backgroundColor: cor,
        borderWidth: 2,
        pointRadius: 0,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        y: { grid: { color: t.grid }, ticks: { color: t.muted, callback: (v) => formatarPct(v, 1) } },
        x: { grid: { display: false }, ticks: { color: t.muted, maxTicksLimit: 10 } },
      },
      plugins: {
        legend: {
          position: 'top',
          labels: { color: t.text, font: { size: 11 }, usePointStyle: true, boxWidth: 10 },
        },
        tooltip: { callbacks: { label: (c) => `${c.dataset.label} · ${formatarPct(c.parsed.y)}` } },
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
          label: 'Custo com provisões — SFN (%)',
          data: sfnRef.map((r) => percentual(r.custo_credito_12m_percentual)),
          backgroundColor: 'rgba(239, 68, 68, 0.72)',
          borderRadius: 3,
          yAxisID: 'y',
        },
        {
          label: 'Custo com provisões — SNCC (%)',
          data: snccRef.map((r) => percentual(r.custo_credito_12m_percentual)),
          backgroundColor: 'rgba(16, 185, 129, 0.72)',
          borderRadius: 3,
          yAxisID: 'y',
        },
        {
          type: 'line',
          label: 'Cobertura ECL — SNCC (x)',
          data: snccRef.map((r) => r.indice_cobertura_perda_esperada),
          borderColor: CORES.azul,
          backgroundColor: CORES.azul,
          borderWidth: 2.5,
          pointRadius: 3.5,
          yAxisID: 'y1',
        },
        {
          type: 'line',
          label: 'Cobertura ECL — SFN (x)',
          data: sfnRef.map((r) => r.indice_cobertura_perda_esperada),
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
          grid: { color: t.grid },
          ticks: { color: t.muted, callback: (v) => `${fmtNum(v, 1)}%` },
          title: { display: true, text: 'Despesa com provisões / carteira média (%)', color: t.muted },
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
  if (selAno) {
    const anos = [...new Set(dados.benchmarking_ifdata.map((i) => i.data_trimestre.slice(0, 4)))];
    for (const ano of anos.reverse()) selAno.add(new Option(ano, ano));
  }
  const atualizar = () => {
    estadoUI.filtroSegMacro = selSeg?.value ?? 'todos';
    estadoUI.filtroAnoMacro = selAno?.value ?? 'todos';
    preencherTabelaMacroBacen(dados.benchmarking_ifdata);
  };
  selSeg?.addEventListener('change', atualizar);
  selAno?.addEventListener('change', atualizar);
}

function preencherTabelaMacroBacen(ifdata) {
  const tbody = document.getElementById('tbody-macro-bacen');
  if (!tbody) return;
  const recortes = ['Universo IF.data', 'Cooperativas Singulares'];
  const linhas = ifdata
    .filter((i) => recortes.includes(i.segmento_analise))
    .filter((i) => estadoUI.filtroSegMacro === 'todos' || i.segmento_analise === estadoUI.filtroSegMacro)
    .filter((i) => estadoUI.filtroAnoMacro === 'todos' || i.data_trimestre.startsWith(estadoUI.filtroAnoMacro))
    .sort((a, b) => b.data_trimestre.localeCompare(a.data_trimestre))
    .slice(0, 16);
  tbody.replaceChildren();
  for (const row of linhas) {
    const tr = tbody.insertRow();
    const campos = [
      formatarTrimestre(row.data_trimestre),
      row.segmento_analise,
      formatarBilhoes(row.carteira_total_bacen),
      formatarBilhoes(row.ativo_problematico_bacen),
      formatarPct(percentual(row.percentual_ap_ifdata)),
      formatarBilhoes(row.ap_over90_bacen),
      formatarPct(percentualDaBase(row.ap_over90_bacen, row.ativo_problematico_bacen)),
      formatarBilhoes(row.carteira_contabil_bacen),
      formatarBilhoes(row.provisao_total_bacen),
      formatarPct(percentual(row.percentual_provisao_ifdata)),
    ];
    campos.forEach((campo, i) => {
      const celula = tr.insertCell();
      celula.textContent = campo;
      if (i >= 2) celula.classList.add('num-col');
    });
  }
  if (!linhas.length) {
    const celula = tbody.insertRow().insertCell();
    celula.colSpan = 10;
    celula.textContent = 'Sem observações para esse recorte.';
  }
}

function renderizarEstudoQuebra4966(estudo) {
  if (!estudo) return;
  const canvas = document.getElementById('chart-quebra-4966-sncc');
  if (!canvas) return;
  const t = obterTemaGrafico();

  setText('deepdive-title', estudo.titulo);
  setText('deepdive-subtitle', estudo.subtitulo);
  const elFoot = document.getElementById('deepdive-footnote');
  if (elFoot && estudo.fonte) {
    elFoot.textContent = `${estudo.fonte} ${estudo.nota_metodologica}`;
    const link = document.createElement('a');
    link.href = estudo.fonte_url;
    link.textContent = 'Baixar o anexo oficial';
    elFoot.append(' ', link);
  }

  const custos = estudo.custos_provisao_periodos;
  document.querySelectorAll('.deepdive-kpi-box').forEach((card, i) => {
    const custo = custos[i];
    card.hidden = !custo;
    if (!custo) return;
    card.querySelector('.deepdive-kpi-value').textContent = formatarPct(custo.custo_provisao_pct);
    card.querySelector('.deepdive-kpi-period').textContent = custo.periodo_referencia;
    card.querySelector('.deepdive-kpi-regime').textContent = custo.descricao;
  });
  setText('deepdive-sintese', estudo.frase_sintese);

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
        let align = 'center';
        let dx = 0;
        if (idx === serie.length - 1) {
          align = 'right';
          dx = 4;
        } else if (p.mes_ano === 'dez/24') {
          align = 'right';
          dx = -4;
        } else if (p.mes_ano === 'jan/25') {
          align = 'left';
          dx = 4;
        }
        ctx.textAlign = align;
        const offset = p.mes_ano === 'jan/25' ? 19 : -11;
        ctx.fillText(p.destaque_rotulo, posX + dx, posY + offset);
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
          label: 'Antes: Res. 2.682 (Níveis AA–H)',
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
      layout: {
        padding: {
          right: 24,
          top: 8,
        },
      },
      interaction: { mode: 'index', intersect: false },
      scales: {
        y: {
          grace: '5%',
          grid: { color: t.grid },
          ticks: { color: t.muted, callback: (v) => `${fmtNum(v, 1)}%`, stepSize: 1 },
        },
        x: {
          grid: { display: false },
          ticks: {
            color: t.muted,
            autoSkip: false,
            maxRotation: 0,
            callback(val) {
              const lbl = this.getLabelForValue(val);
              return ['dez/20', 'dez/21', 'dez/22', 'dez/23', 'dez/24', 'dez/25', 'jun/26'].includes(lbl)
                ? lbl
                : null;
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
  const porte = dados.perfil_institucional?.porte_financeiro_recente || {};
  const observado = dados.benchmarking_ifdata.find((row) =>
    row.segmento_analise === 'Sicoob Credijequitinhonha' && row.data_trimestre === kpis.data_base
  );
  const mercado = dados.benchmarking_ifdata.filter((row) => row.data_trimestre === kpis.data_base);
  const singulares = mercado.find((row) => row.segmento_analise === 'Cooperativas Singulares');
  const universo = mercado.find((row) => row.segmento_analise === 'Universo IF.data');
  const refs = dados.benchmarking_ref.filter((row) => row.data_semestre === kpis.data_base);
  const refSNCC = refs.find((row) => row.segmento === 'SNCC');
  const refSFN = refs.find((row) => row.segmento === 'SFN');

  setText('singular-observado-data', formatarTrimestre(kpis.data_base));
  setText('singular-observado-carteira', formatarMoeda(observado?.carteira_total_bacen));
  setText('singular-observado-ap', formatarPct(percentual(observado?.percentual_ap_ifdata)));
  setText('singular-observado-over90', formatarPct(percentualDaBase(
    observado?.ap_over90_bacen, observado?.carteira_risco_bacen
  )));
  setText('singular-observado-provisao', formatarPct(percentual(observado?.percentual_provisao_ifdata)));
  setText('kpi-carteira-valor', formatarMoeda(kpis.carteira_ativa));
  setText('kpi-carteira-sub', `Saldo conciliado na DRE emulada · ${formatarMoeda(kpis.carteira_ativa)}`);
  setText('kpi-carteira-media', formatarMilhoes(kpis.media_carteira_12m));
  setText('kpi-carteira-ativo', formatarMilhoes(porte.ativo_total_brl));
  setText('kpi-ap-valor', formatarPct(kpis.taxa_ativo_problematico_pct));
  setText('kpi-ap-sub', `Exposição simulada · ${formatarMoeda(kpis.saldo_ativo_problematico)}`);
  setText('kpi-ap-singulares', formatarPct(percentual(singulares?.percentual_ap_ifdata)));
  setText('kpi-ap-sfn', formatarPct(percentual(universo?.percentual_ap_ifdata)));
  setText('kpi-ap-tag', 'Carteira emulada');
  setText('kpi-ap-status-text', 'Comparação descritiva com recortes públicos do IF.data.');
  setText('kpi-prov-valor', formatarPct(kpis.taxa_provisao_pct));
  setText('kpi-prov-sub', `Estoque modelado · ${formatarMoeda(kpis.saldo_provisao_constituida)}`);
  setText('kpi-prov-cobertura', formatarMult(kpis.indice_cobertura_ecl, 2));
  setText('kpi-prov-gap', formatarPP(kpis.gap_cobertura_pct));
  setText('kpi-prov-tag', 'Carteira emulada');
  setText('kpi-prov-status-text', 'A provisão é calculada pela mesma fórmula da ECL do exercício.');
  setText('kpi-cor-valor', formatarPct(kpis.percentual_cor_12m));
  setText('kpi-cor-sub', `Despesa líquida emulada em 12 meses · ${formatarMoeda(kpis.despesa_pdd_12m)}`);
  setText('kpi-cor-media', formatarMilhoes(kpis.media_carteira_12m));
  setText('kpi-cor-sncc', formatarPct(percentual(refSNCC?.custo_credito_12m_percentual)));
  setText('kpi-cor-status-text', 'O exercício usa despesa líquida. O REF publica despesa com provisões.');
  setText('kpi-over90-valor', formatarPct(kpis.taxa_inadimplencia_over90_pct));
  setText('kpi-over90-sub', `Saldo integral de operações com atraso > 90 dias · ${formatarMoeda(kpis.saldo_over90)}`);
  setText('kpi-over90-tag', `${formatarPct(kpis.percentual_over90_no_ap_pct)} do AP emulado`);
  setText('kpi-over90-no-ap', formatarPct(kpis.percentual_over90_no_ap_pct));
  setText('kpi-over90-na-carteira', formatarPct(kpis.taxa_inadimplencia_over90_pct));
  setText('kpi-basileia-valor', formatarPct(cap.indice_capital_atual_pct));
  setText('kpi-basileia-sub', `Distância da referência no cenário · ${formatarPP(dados.ponte_dre_capital_12m.margem_solvencia_pp)}`);
  setText('kpi-basileia-tag', `Referência PRS5 · ${formatarPct(cap.referencia_capital_pct)}`);
  setText('kpi-basileia-pr', formatarMilhoes(cap.patrimonio_referencia));
  setText('kpi-basileia-rwa', formatarMilhoes(cap.rwa_total));

  const cruzamento = dados.serie_temporal_mensal.find((s) => s.cruzamento_alerta);
  if (cruzamento) {
    setText('alerta-cruzamento-titulo', `Cruzamento das taxas no modelo em ${formatarMesAnoCurto(cruzamento.data_fechamento)}`);
    setText('alerta-cruzamento-desc', `A provisão modelada ficou ${formatarPP(cruzamento.gap_cobertura)} em relação à taxa de AP. O cruzamento é descritivo e depende das hipóteses da carteira emulada.`);
  }
  setText('insight-diagnostico-ap', `A carteira emulada tem AP de ${formatarPct(kpis.taxa_ativo_problematico_pct)}. A taxa publicada da cooperativa no mesmo trimestre é ${formatarPct(percentual(observado?.percentual_ap_ifdata))}.`);
  setText('insight-impacto-sobras', 'O gap compara o estoque de provisão com o saldo exposto em AP. O sinal descreve a diferença entre os estoques.');
  setText('insight-regua-posicao', `No exercício, a razão é ${formatarMult(kpis.indice_cobertura_ecl, 2)} porque a provisão e a perda esperada usam a mesma fórmula.`);
  setText('insight-regua-mercado', `No REF da mesma competência, a razão publicada foi ${formatarMult(refSNCC?.indice_cobertura_perda_esperada, 2)} no SNCC e ${formatarMult(refSFN?.indice_cobertura_perda_esperada, 2)} no SFN.`);
}

function renderizarPainelTransicao(dados) {
  const antes = dados.serie_temporal_mensal.find((row) => row.data_fechamento === '2024-12-31');
  const depois = dados.serie_temporal_mensal.find((row) => row.marco_transicao_4966);
  if (!antes || !depois) return;
  setText('trans-salto-prov', `${formatarPct(antes.taxa_provisao)} → ${formatarPct(depois.taxa_provisao)}`);
  setText('trans-delta-prov', `Variação de ${formatarPP(depois.taxa_provisao - antes.taxa_provisao)} no cenário emulado`);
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
  const mercado = dados.benchmarking_ifdata;
  const pontosREF = dados.estudo_impacto_4966_sncc.serie_mensal_ap;
  const porCompetencia = (segmento) => {
    const observacoes = new Map(mercado.filter((row) => row.segmento_analise === segmento)
      .map((row) => [row.data_trimestre, percentual(row.percentual_ap_ifdata)]));
    return serieMensal.map((row) => observacoes.get(row.data_fechamento) ?? null);
  };
  const apSNCC = new Map(pontosREF.map((p) => [p.data_competencia, p.taxa_ap_sncc]));
  const serieSNCC = serieMensal.map((s) => apSNCC.get(s.data_fechamento) ?? null);
  const serieSing = porCompetencia('Cooperativas Singulares');
  const serieSFN = porCompetencia('Universo IF.data');
  const serieCredi = porCompetencia('Sicoob Credijequitinhonha');

  const pointRadii = serieMensal.map((s) => (s.marco_transicao_4966 ? 6.5 : s.cruzamento_alerta ? 6 : 1.5));
  const pointColors = serieMensal.map((s) =>
    s.marco_transicao_4966 ? CORES.amarelo : s.cruzamento_alerta ? CORES.vermelho : CORES.azul
  );

  const datasets = [];
  if (seriesBenchmarkingAtivas['singular-ap']) {
    datasets.push({
      label: 'AP · carteira emulada',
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
      label: 'Provisão · carteira emulada',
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
      label: 'SNCC (REF mensal)',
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
      pointRadius: 3,
      showLine: false,
    });
  }
  if (seriesBenchmarkingAtivas.sfn) {
    datasets.push({
      label: 'Universo IF.data trimestral',
      data: serieSFN,
      borderColor: CORES.ciano,
      backgroundColor: CORES.ciano,
      borderDash: [3, 3],
      borderWidth: 2,
      pointRadius: 3,
      showLine: false,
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
      showLine: false,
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

  const cobSingular = Number(dados.kpis_topo.indice_cobertura_ecl);
  const refSNCC = (dados.benchmarking_ref || []).filter((r) => r.segmento === 'SNCC' && r.data_semestre === dados.kpis_topo.data_base).at(-1);
  const refSFN = (dados.benchmarking_ref || []).filter((r) => r.segmento === 'SFN' && r.data_semestre === dados.kpis_topo.data_base).at(-1);
  const cobSNCC = refSNCC?.indice_cobertura_perda_esperada ?? null;
  const cobSFN = refSFN?.indice_cobertura_perda_esperada ?? null;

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
      c.fillText('Provisão igual à perda esperada', right - 4, yPos - 5);
      c.restore();
    },
  };

  charts.reguaCobertura = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: ['Carteira emulada', 'SNCC (REF)', 'SFN (REF)'],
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
          beginAtZero: true,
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
      titulo: 'Outros AP no modelo',
      saldo: saldoDet,
      pct: pctDet,
      classe: 'purple',
      nota: 'Parcela residual de AP na simulação sem atraso > 90d nem renegociação (emula deterioração severa / perda objetiva).',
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
    elTexto.innerHTML = `<strong>Atraso Prolongado (&gt;90d):</strong> Concentra <strong>${formatarPct(dec.percentual_over90)}</strong> do estoque de Ativo Problemático (${formatarMoeda(dec.saldo_over90)}), seguido por <strong>${formatarPct(dec.percentual_renegociacao)}</strong> em renegociações por estresse (${formatarMoeda(dec.saldo_renegociacao)}). Os valores vêm dos saldos emulados no fechamento.`;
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
      <span class="mig-pill good">Retornos de Estágio: <strong>${r.cura_contratos || 0}</strong> (${formatarMilhoes(r.cura_saldo || 0, 2)})</span>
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
  const setorial = perfil.distribuicao_setorial_carteira_pct;
  const garantias = perfil.garantias_predominantes_pct;
  const t = obterTemaGrafico();

  const ctxMix = document.getElementById('chart-mix-setorial');
  const legMix = document.getElementById('legend-mix-setorial');
  if (ctxMix && setorial) {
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
  if (ctxGar && garantias) {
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
  'Capital de Giro Rotativo PJ': { completo: 'Capital de Giro Rotativo PJ', curto: 'Giro Rotativo PJ' },
  'Capital de Giro e Investimento PJ': { completo: 'Capital de Giro e Investimento PJ', curto: 'Giro/Invest. PJ' },
  'Recebiveis e Conta Garantida PJ': { completo: 'Recebíveis e Conta Garantida PJ', curto: 'Recebíveis PJ' },
  'Credito Rural Custeio e Comercializacao': { completo: 'Crédito Rural Custeio e Comercialização', curto: 'Rural Custeio' },
  'Credito Rural Investimento Agroindustrial': { completo: 'Crédito Rural Investimento Agroindustrial', curto: 'Rural Invest.' },
  'Emprestimo Pessoal PF e Cartoes': { completo: 'Empréstimo Pessoal PF e Cartões', curto: 'Pessoal PF' },
  'Veiculos e Consignado PF': { completo: 'Veículos e Consignado PF', curto: 'Veículos/Consig.' },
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
        const deslocY = l.nome_linha === 'Recebiveis e Conta Garantida PJ' ? raio + 14 : -(raio + 8);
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
                ` Crescimento 12M: ${formatarPctSinal(m.crescimento_12m_pct)}`,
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
        <td class="num-col">${formatarPctSinal(l.crescimento_12m_pct)}</td>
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

  // Calibra LGD inicial com o LGD modelado para o estágio 3
  const lgdInicial = Math.round(Number(base.lgd_medio_ap_pct));
  sliderLGD.value = String(Math.min(70, Math.max(35, lgdInicial)));

  const carteiraTotal = Number(base.carteira_total);
  const sobrasBase = Number(base.sobras_anuais_12m ?? base.sobras_atuais);
  const prBase = Number(base.patrimonio_referencia);
  const rwaBase = Number(base.rwa_total);
  const referencia = Number(base.referencia_capital_pct);
  const taxaProvisionada = Number(base.taxa_provisao_sem_ap);
  const marcacao = document.querySelector('.gauge-zone.zone-critical');
  if (marcacao) marcacao.style.width = `${referencia * 2}%`;
  setText('sim-referencia-capital', formatarPct(referencia));

  const recalcular = () => {
    const deltaAPPct = parseFloat(sliderAP.value);
    const lgdPct = parseFloat(sliderLGD.value);

    setText('slider-valor-display', `${formatarPP(deltaAPPct, 1)}`);
    setText('lgd-valor-display', formatarPct(lgdPct, 1));

    const volumeNovoAP = carteiraTotal * (deltaAPPct / 100);
    const adicionalProvisao = volumeNovoAP * Math.max(0, (lgdPct / 100) - taxaProvisionada);
    const sobrasProjetada = sobrasBase - adicionalProvisao;
    const variacaoSobrasPct = sobrasBase > 0 ? ((sobrasProjetada - sobrasBase) / sobrasBase) * 100 : 0;

    const prProjetado = prBase - adicionalProvisao;
    const basileiaAtual = (prBase / rwaBase) * 100;
    const basileiaProjetada = (prProjetado / rwaBase) * 100;
    const margemSolvencia = basileiaProjetada - referencia;

    setText('sim-delta-provisao', `+ ${formatarMoeda(adicionalProvisao)}`);
    setText('sim-delta-ap-volume', `AP adicional de ${formatarMoeda(volumeNovoAP)} com LGD de ${formatarPct(lgdPct, 0)} e provisão prévia de ${formatarPct(percentual(taxaProvisionada))}`);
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
      elCapProj.className = `impact-simulated ${basileiaProjetada >= 15.0 ? 'positive' : basileiaProjetada >= referencia ? 'warning' : 'negative'}`;
    }

    const elMargem = document.getElementById('sim-margem-basileia');
    if (elMargem) {
      elMargem.textContent = formatarPP(margemSolvencia);
      elMargem.className = `impact-simulated ${margemSolvencia >= 15 - referencia ? 'positive' : margemSolvencia >= 0 ? 'warning' : 'negative'}`;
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
        elBadgeBas.textContent = `Capital no cenário (${formatarPct(basileiaProjetada)})`;
        elBadgeBas.className = 'gauge-status-badge';
      } else if (basileiaProjetada >= referencia) {
        elBadgeBas.textContent = `Capital próximo da referência (${formatarPct(basileiaProjetada)})`;
        elBadgeBas.className = 'gauge-status-badge alert';
      } else {
        elBadgeBas.textContent = `Capital abaixo da referência (${formatarPct(basileiaProjetada)})`;
        elBadgeBas.className = 'gauge-status-badge critical';
      }
    }

    const elBadgeSob = document.getElementById('sobras-status-badge');
    if (elBadgeSob) {
      if (variacaoSobrasPct > -20) {
        elBadgeSob.textContent = 'Sobras 12M · queda de até 20%';
        elBadgeSob.className = 'gauge-status-badge';
      } else if (variacaoSobrasPct > -45 && sobrasProjetada >= 0) {
        elBadgeSob.textContent = 'Sobras 12M: Pressão Moderada';
        elBadgeSob.className = 'gauge-status-badge alert';
      } else {
        elBadgeSob.textContent = 'Sobras 12M: Pressão Severa';
        elBadgeSob.className = 'gauge-status-badge critical';
      }
    }

    setText('sim-status-tag', 'Sensibilidade da carteira emulada');
    setText('sim-parecer-texto', `O cenário mantém o RWA total fixo e deduz do PR e das sobras a provisão incremental de ${formatarMoeda(adicionalProvisao)}. O índice de capital ilustrativo é ${formatarPct(basileiaProjetada)}.`);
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
    { modal: 'modal-briefing', open: 'btn-open-briefing', close: ['btn-close-briefing', 'btn-dismiss-briefing'], print: 'btn-print-briefing', printEscopo: 'briefing' },
    { modal: 'modal-matriz', open: 'btn-open-matriz', close: ['btn-close-matriz', 'btn-dismiss-matriz'], print: 'btn-print-matriz', printEscopo: 'matriz' },
    { modal: 'modal-glossario', open: 'btn-open-glossario', close: ['btn-close-glossario', 'btn-dismiss-glossario'], print: null, printEscopo: null },
    { modal: 'modal-export-pdf', open: 'btn-export-pdf', close: ['btn-close-export-pdf', 'btn-cancel-export-pdf'], print: null, printEscopo: null },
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

  pares.forEach(({ modal, open, close, print, printEscopo }) => {
    const modalEl = document.getElementById(modal);
    const openBtn = document.getElementById(open);
    openBtn?.addEventListener('click', () => abrirModal(modalEl, openBtn));
    close.forEach((id) => document.getElementById(id)?.addEventListener('click', fecharTodos));
    modalEl?.addEventListener('click', (ev) => {
      if (ev.target === modalEl) fecharTodos();
    });
    if (print) {
      document.getElementById(print)?.addEventListener('click', async () => {
        if (!dadosGlobais) return;
        fecharTodos();
        await exportarDossiePDF(dadosGlobais, {
          escopo: printEscopo,
          incluirGraficos: false,
          incluirTabelasCompletas: true,
          incluirGovernanca: true,
          cenarioSimulador: lerCenarioSimuladorAtual(),
        });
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
  const ponte = dados.ponte_dre_capital_12m;
  const competencia = formatarMesAnoCurto(kpis.data_base);
  const observado = dados.benchmarking_ifdata.find((row) =>
    row.segmento_analise === 'Sicoob Credijequitinhonha' && row.data_trimestre === kpis.data_base
  );
  setText('briefing-data-origem', `Carteira emulada · ${competencia}. Referência pública: IF.data, código 71243034.`);
  setText('matriz-data-origem', `Exercício sobre a carteira emulada · ${competencia}.`);
  setText('briefing-item-1', `Na carteira emulada, o AP foi ${formatarPct(kpis.taxa_ativo_problematico_pct)}. O IF.data registrou ${formatarPct(percentual(observado?.percentual_ap_ifdata))} para a cooperativa no mesmo trimestre.`);
  setText('briefing-item-2', `O gap do exercício foi ${formatarPP(kpis.gap_cobertura_pct)}. A razão de ${formatarMult(kpis.indice_cobertura_ecl, 2)} decorre da fórmula usada para gerar a provisão modelada.`);
  setText('briefing-item-3', `A base do exercício tem PR de ${formatarMoeda(ponte.patrimonio_referencia)} e RWA total de ${formatarMoeda(ponte.rwa_total)}. O índice de ${formatarPct(ponte.indice_basileia_pct)} fica ${formatarPP(ponte.margem_solvencia_pp)} acima da referência adotada no exercício.`);
  const lista = document.getElementById('briefing-item-4');
  if (lista) {
    lista.replaceChildren(...[
      'Compare os saldos de operações em atraso superior a 90 dias por modalidade.',
      'Leia as migrações entre os contratos presentes nos dois fechamentos.',
      'Altere as hipóteses de LGD e AP para examinar a sensibilidade do cenário.',
    ].map((texto) => {
      const item = document.createElement('li');
      item.textContent = texto;
      return item;
    }));
  }
}

function preencherModalMatriz(dados) {
  const grid = document.getElementById('role-matrix-grid');
  if (!grid) return;

  const kpis = dados.kpis_topo;
  const ponte = dados.ponte_dre_capital_12m || {};
  const est2 = (dados.resumo_ecl_por_estagio || []).find((e) => e.estagio === 2) || {};

  const cards = [
    {
      cls: 'ceo',
      badge: 'CEO / Diretor-Presidente',
      headline: 'Alocação de Capital, Sobras e Governança com o Conselho',
      acoes: [
        `<strong>Preservação das Sobras 12M (${formatarMoeda(ponte.sobras_liquidas_12m)}):</strong> Vincular o orçamento de expansão de crédito à retenção mínima para o Fundo de Reserva, com uma meta hipotética de capital.`,
        'Discutir como a mudança de definição do AP e de baixa a prejuízo afeta a comparação ao longo do tempo.',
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
      headline: 'Gestão do CoR, Ponte DRE-Capital e Referência prudencial',
      acoes: [
        `<strong>Controle do CoR 12M (${formatarPct(kpis.percentual_cor_12m)}):</strong> Monitorar a despesa bruta de PDD (${formatarMoeda(ponte.despesa_bruta_pdd_12m)}) contra a meta de recuperações (${formatarMoeda(ponte.recuperacao_credito_12m)}).`,
        'Distinguir o ajuste inicial de patrimônio da reintegração prudencial temporária prevista pela Resolução CMN 5.199.',
        'Variar as hipóteses de AP e LGD para medir o efeito sobre o resultado e o índice de capital do exercício.',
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
