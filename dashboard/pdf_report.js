/**
 * @fileoverview Gerador de Dossiê Analítico Editorial para Impressão / PDF (Radar 4966).
 * Constrói um relatório estruturado A4 retrato otimizado para análise offline por
 * Diretoria Executiva e Comitê de Risco e Capital, com gráficos renderizados em alta
 * resolução (PNG estático sem animação), tabelas completas sem truncamento, matriz
 * bidimensional de estresse de capital, briefing, matriz C-Level e trilha de auditoria.
 */

// ============================================================================
// Formatação PT-BR Consistente com o Painel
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

const fmtInt = (valor) => {
  if (valor === undefined || valor === null || Number.isNaN(Number(valor))) return '--';
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(Number(valor));
};

const fmtMoeda = (valor) => {
  if (valor === undefined || valor === null || Number.isNaN(Number(valor))) return 'R$ --';
  return fmtBRL0.format(Number(valor));
};

const fmtMilhoes = (valor, casas = 2) => {
  if (valor === undefined || valor === null || Number.isNaN(Number(valor))) return 'R$ --';
  return `R$ ${fmtNum(Number(valor) / 1_000_000, casas)}M`;
};

const fmtBilhoes = (valor) => {
  if (valor === undefined || valor === null || Number.isNaN(Number(valor))) return 'R$ --';
  const num = Number(valor);
  if (Math.abs(num) >= 1_000_000_000_000) return `R$ ${fmtNum(num / 1_000_000_000_000, 2)} Tri`;
  if (Math.abs(num) >= 1_000_000_000) return `R$ ${fmtNum(num / 1_000_000_000, 2)} Bi`;
  return `R$ ${fmtNum(num / 1_000_000, 2)} Mi`;
};

const fmtPct = (valor, casas = 2) => {
  if (valor === undefined || valor === null || Number.isNaN(Number(valor))) return '--';
  return `${fmtNum(valor, casas)}%`;
};

const fmtPctSinal = (valor, casas = 2) => {
  if (valor === undefined || valor === null || Number.isNaN(Number(valor))) return '--';
  const num = Number(valor);
  return `${num > 0 ? '+' : ''}${fmtNum(num, casas)}%`;
};

const fmtPP = (valor, casas = 2) => {
  if (valor === undefined || valor === null || Number.isNaN(Number(valor))) return '--';
  const num = Number(valor);
  return `${num > 0 ? '+' : ''}${fmtNum(num, casas)} p.p.`;
};

const fmtMult = (valor, casas = 2) => {
  if (valor === undefined || valor === null || Number.isNaN(Number(valor))) return '--';
  return `${fmtNum(valor, casas)}x`;
};

const pctProp = (prop) => (prop == null ? null : Number(prop) * 100);
const pctBase = (parte, base) => (parte == null || !(Number(base) > 0) ? null : (Number(parte) / Number(base)) * 100);

const fmtTrimestre = (isoDate) => {
  if (!isoDate) return '--';
  const dt = new Date(`${isoDate}T00:00:00`);
  const m = dt.getMonth() + 1;
  const tri = m <= 3 ? '1T' : m <= 6 ? '2T' : m <= 9 ? '3T' : '4T';
  return `${tri}/${dt.getFullYear()}`;
};

const MESES_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const fmtMesAno = (isoDate) => {
  if (!isoDate) return '--';
  const [ano, mes] = String(isoDate).split('-');
  const idx = Number(mes) - 1;
  if (idx < 0 || idx > 11 || !ano) return isoDate;
  return `${MESES_PT[idx]}/${ano.slice(-2)}`;
};

const fmtDataBR = (isoDate) => {
  if (!isoDate) return '--';
  const dt = new Date(`${isoDate}T00:00:00`);
  return dt.toLocaleDateString('pt-BR');
};

const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const LABELS_GARANTIA = {
  'Alienacao Fiduciaria': 'Alienação Fiduciária',
  'Penhor Agricola': 'Penhor Agrícola',
  Fidejussoria: 'Fidejussória / Aval',
  Limpa: 'Sem Garantia Real',
};

const LABELS_LINHA = {
  'Capital de Giro Rotativo PJ': 'Capital de Giro Rotativo PJ',
  'Capital de Giro e Investimento PJ': 'Capital de Giro e Investimento PJ',
  'Credito Rural Custeio e Comercializacao': 'Crédito Rural — Custeio e Comerc.',
  'Credito Rural Investimento Agroindustrial': 'Crédito Rural — Invest. Agroind.',
  'Recebiveis e Conta Garantida PJ': 'Recebíveis e Conta Garantida PJ',
  'Emprestimo Pessoal PF e Cartoes': 'Empréstimo Pessoal PF e Cartões',
  'Veiculos e Consignado PF': 'Veículos e Consignado PF',
};

const nomeGarantia = (raw) => LABELS_GARANTIA[raw] || raw || '--';
const nomeLinha = (raw) => LABELS_LINHA[raw] || raw || '--';

// Paleta editorial de alta legibilidade para impressão em papel branco
const CORES_PRINT = {
  navy: '#0f172a',
  slate: '#334155',
  muted: '#64748b',
  grid: '#e2e8f0',
  azul: '#1d4ed8',
  azulClaro: '#3b82f6',
  verde: '#047857',
  verdeClaro: '#10b981',
  amarelo: '#d97706',
  vermelho: '#dc2626',
  roxo: '#6d28d9',
  ciano: '#0891b2',
  laranja: '#ea580c',
};

// ============================================================================
// Renderização Offscreen de Gráficos em Alta Resolução (Zero Animação)
// ============================================================================

const pluginFundoBranco = {
  id: 'pdfFundoBranco',
  beforeDraw(chart) {
    const { ctx, width, height } = chart;
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  },
};

/**
 * Renderiza uma instância Chart.js fora da tela e devolve data URL PNG nítido.
 * @param {number} largura Largura lógica em pixels.
 * @param {number} altura Altura lógica em pixels.
 * @param {object} config Configuração Chart.js.
 * @returns {string} Data URL image/png ou string vazia se Chart.js indisponível.
 */
function gerarGraficoPNG(largura, altura, config) {
  if (!window.Chart) return '';
  const dpr = 2.5;
  const canvas = document.createElement('canvas');
  canvas.width = largura;
  canvas.height = altura;
  canvas.style.width = `${largura}px`;
  canvas.style.height = `${altura}px`;

  const plugins = [pluginFundoBranco, ...(config.plugins || [])];
  const mergedOptions = {
    ...config.options,
    responsive: false,
    maintainAspectRatio: false,
    animation: false,
    devicePixelRatio: dpr,
    plugins: {
      tooltip: { enabled: false },
      ...(config.options?.plugins || {}),
    },
  };

  const chart = new window.Chart(canvas.getContext('2d'), {
    ...config,
    options: mergedOptions,
    plugins,
  });

  const dataUrl = canvas.toDataURL('image/png', 1.0);
  chart.destroy();
  return dataUrl;
}

function graficoMacroSegmentosPNG(dados) {
  const pontos = dados.estudo_impacto_4966_sncc?.serie_mensal_ap || [];
  const indiceQuebra = pontos.findIndex((p) => p.marco_quebra || p.mes_ano === 'jan/25');
  const cores = {
    SNCC: { cor: CORES_PRINT.verde, largura: 2.8 },
    'Privados S1': { cor: CORES_PRINT.azul, largura: 2.0 },
    Públicos: { cor: CORES_PRINT.laranja, largura: 1.8 },
    'Demais privados': { cor: CORES_PRINT.roxo, largura: 1.8 },
    Digitais: { cor: CORES_PRINT.ciano, largura: 1.8 },
  };

  const pluginMarco = {
    id: 'marcoJan25Segmentos',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea: { top, bottom, right }, scales: { x, y } } = chart;
      ctx.save();
      if (indiceQuebra > 0) {
        const passo = x.getPixelForValue(1) - x.getPixelForValue(0);
        const xPos = x.getPixelForValue(indiceQuebra) - passo / 2;
        ctx.beginPath();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = CORES_PRINT.vermelho;
        ctx.lineWidth = 1.6;
        ctx.moveTo(xPos, top + 16);
        ctx.lineTo(xPos, bottom);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = CORES_PRINT.vermelho;
        ctx.font = 'bold 10.5px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Res. 4.966 (jan/25)', xPos, top + 11);
      }

      // Rótulos finais na borda direita (ordenados para evitar sobreposição)
      const ultimo = pontos.at(-1);
      if (ultimo) {
        const labelsFinais = Object.entries(cores)
          .map(([seg, cfg]) => ({
            seg,
            cor: cfg.cor,
            val: Number(ultimo.segmentos_ap_pct?.[seg]),
            yPos: y.getPixelForValue(Number(ultimo.segmentos_ap_pct?.[seg])),
          }))
          .filter((item) => !Number.isNaN(item.val))
          .sort((a, b) => a.yPos - b.yPos);

        for (let i = 1; i < labelsFinais.length; i += 1) {
          if (labelsFinais[i].yPos - labelsFinais[i - 1].yPos < 13) {
            labelsFinais[i].yPos = labelsFinais[i - 1].yPos + 13;
          }
        }

        ctx.font = 'bold 10.5px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        labelsFinais.forEach((item) => {
          ctx.fillStyle = item.cor;
          ctx.fillText(`${fmtPct(item.val, 2)}`, right + 6, item.yPos);
        });
      }
      ctx.restore();
    },
  };

  return gerarGraficoPNG(520, 245, {
    type: 'line',
    data: {
      labels: pontos.map((p) => p.mes_ano),
      datasets: Object.entries(cores).map(([seg, cfg]) => ({
        label: seg,
        data: pontos.map((p) => p.segmentos_ap_pct?.[seg] ?? null),
        borderColor: cfg.cor,
        backgroundColor: cfg.cor,
        borderWidth: cfg.largura,
        pointRadius: 0,
        tension: 0.12,
      })),
    },
    options: {
      layout: { padding: { right: 48, top: 4, left: 2, bottom: 2 } },
      scales: {
        y: {
          grid: { color: CORES_PRINT.grid },
          ticks: { color: CORES_PRINT.slate, font: { size: 10.5 }, callback: (v) => `${fmtNum(v, 0)}%` },
        },
        x: {
          grid: { display: false },
          ticks: {
            color: CORES_PRINT.slate,
            font: { size: 10 },
            maxRotation: 0,
            autoSkip: false,
            callback(val) {
              const lbl = this.getLabelForValue(val);
              return ['dez/20', 'dez/21', 'dez/22', 'dez/23', 'dez/24', 'dez/25', 'jun/26'].includes(lbl) ? lbl : null;
            },
          },
        },
      },
      plugins: {
        legend: {
          position: 'top',
          labels: { color: CORES_PRINT.navy, font: { size: 10, weight: '600' }, usePointStyle: true, boxWidth: 7, padding: 8 },
        },
      },
    },
    plugins: [pluginMarco],
  });
}

function graficoMacroREFPNG(dados) {
  const refData = dados.benchmarking_ref || [];
  const sfnRef = refData.filter((r) => r.segmento === 'SFN');
  const snccRef = refData.filter((r) => r.segmento === 'SNCC');
  const labels = sfnRef.map((item) => {
    const dt = new Date(`${item.data_semestre}T00:00:00`);
    return `${dt.getMonth() + 1 <= 6 ? '1S' : '2S'}/${String(dt.getFullYear()).slice(-2)}`;
  });

  return gerarGraficoPNG(520, 235, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Custo Prov. SFN (%)',
          data: sfnRef.map((r) => pctProp(r.custo_credito_12m_percentual)),
          backgroundColor: 'rgba(220, 38, 38, 0.72)',
          borderRadius: 2,
          yAxisID: 'y',
        },
        {
          label: 'Custo Prov. SNCC (%)',
          data: snccRef.map((r) => pctProp(r.custo_credito_12m_percentual)),
          backgroundColor: 'rgba(4, 120, 87, 0.76)',
          borderRadius: 2,
          yAxisID: 'y',
        },
        {
          type: 'line',
          label: 'Cob. ECL SNCC (x)',
          data: snccRef.map((r) => r.indice_cobertura_perda_esperada),
          borderColor: CORES_PRINT.azul,
          backgroundColor: CORES_PRINT.azul,
          borderWidth: 2.2,
          pointRadius: 3.5,
          yAxisID: 'y1',
        },
        {
          type: 'line',
          label: 'Cob. ECL SFN (x)',
          data: sfnRef.map((r) => r.indice_cobertura_perda_esperada),
          borderColor: CORES_PRINT.amarelo,
          backgroundColor: CORES_PRINT.amarelo,
          borderWidth: 2,
          borderDash: [4, 3],
          pointRadius: 3,
          yAxisID: 'y1',
        },
      ],
    },
    options: {
      layout: { padding: { top: 4, left: 2, right: 4, bottom: 2 } },
      scales: {
        y: {
          position: 'left',
          min: 0,
          grid: { color: CORES_PRINT.grid },
          ticks: { color: CORES_PRINT.slate, font: { size: 9.5 }, callback: (v) => `${fmtNum(v, 1)}%` },
          title: { display: true, text: 'Despesa PDD / Carteira Média (%)', color: CORES_PRINT.slate, font: { size: 9 } },
        },
        y1: {
          position: 'right',
          min: 0.85,
          max: 1.15,
          grid: { drawOnChartArea: false },
          ticks: { color: CORES_PRINT.azul, font: { size: 9.5 }, callback: (v) => `${fmtNum(v, 2)}x` },
          title: { display: true, text: 'Cobertura ECL (x)', color: CORES_PRINT.azul, font: { size: 9 } },
        },
        x: {
          grid: { display: false },
          ticks: { color: CORES_PRINT.slate, font: { size: 9 } },
        },
      },
      plugins: {
        legend: {
          position: 'top',
          labels: { color: CORES_PRINT.navy, font: { size: 9.5, weight: '600' }, usePointStyle: true, boxWidth: 7, padding: 8 },
        },
      },
    },
  });
}

function graficoQuebraSNCCPNG(dados) {
  const estudo = dados.estudo_impacto_4966_sncc;
  const serie = estudo?.serie_mensal_ap || [];
  const labels = serie.map((p) => p.mes_ano);
  const dadosAntes = [];
  const dadosDepois = [];
  const radiiAntes = [];
  const radiiDepois = [];
  let indiceQuebra = -1;

  serie.forEach((p, idx) => {
    const val = Number(p.taxa_ap_sncc);
    if (p.marco_quebra || p.mes_ano === 'jan/25') indiceQuebra = idx;
    const raio = p.destaque_rotulo ? 4.5 : 0;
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

  const pluginQuebraLimpo = {
    id: 'quebraSNCCPrint',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea: { top, bottom }, scales: { x, y } } = chart;
      if (indiceQuebra === -1) return;
      const passo = x.getPixelForValue(1) - x.getPixelForValue(0);
      const xPos = x.getPixelForValue(indiceQuebra) - passo / 2;

      ctx.save();
      ctx.fillStyle = 'rgba(220, 38, 38, 0.07)';
      ctx.fillRect(xPos - 7, top, 14, bottom - top);

      ctx.beginPath();
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = CORES_PRINT.vermelho;
      ctx.moveTo(xPos, top + 20);
      ctx.lineTo(xPos, bottom);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = 'bold 10.5px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = CORES_PRINT.ciano;
      ctx.fillText('Antes: Res. 2.682', xPos - 10, top + 13);

      ctx.textAlign = 'left';
      ctx.fillStyle = CORES_PRINT.amarelo;
      ctx.fillText('Depois: Res. 4.966', xPos + 10, top + 13);

      // Rótulos sem sobreposição
      ctx.font = 'bold 10.5px "Segoe UI", Arial, sans-serif';
      serie.forEach((p, idx) => {
        if (!p.destaque_rotulo) return;
        const posX = x.getPixelForValue(idx);
        const posY = y.getPixelForValue(Number(p.taxa_ap_sncc));
        ctx.fillStyle = CORES_PRINT.navy;
        let align = 'center';
        let dx = 0;
        let dy = -10;
        if (idx === serie.length - 1) {
          align = 'left';
          dx = 8;
          dy = 3;
        } else if (p.mes_ano === 'dez/24') {
          align = 'right';
          dx = -6;
          dy = -10;
        } else if (p.mes_ano === 'jan/25') {
          align = 'left';
          dx = 6;
          dy = 15;
        } else if (p.mes_ano === 'dez/25') {
          align = 'center';
          dx = 0;
          dy = 15;
        }
        ctx.textAlign = align;
        ctx.fillText(p.destaque_rotulo, posX + dx, posY + dy);
      });
      ctx.restore();
    },
  };

  return gerarGraficoPNG(1040, 225, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Antes: Res. 2.682 (Níveis AA–H)',
          data: dadosAntes,
          borderColor: CORES_PRINT.ciano,
          backgroundColor: CORES_PRINT.ciano,
          borderWidth: 2.6,
          tension: 0.15,
          pointRadius: radiiAntes,
          pointBackgroundColor: CORES_PRINT.ciano,
          pointBorderColor: '#ffffff',
          pointBorderWidth: 1.5,
          spanGaps: false,
        },
        {
          label: 'Depois: Res. 4.966 (Perda Esperada)',
          data: dadosDepois,
          borderColor: CORES_PRINT.amarelo,
          backgroundColor: CORES_PRINT.amarelo,
          borderWidth: 2.6,
          tension: 0.15,
          pointRadius: radiiDepois,
          pointBackgroundColor: CORES_PRINT.amarelo,
          pointBorderColor: '#ffffff',
          pointBorderWidth: 1.5,
          spanGaps: false,
        },
      ],
    },
    options: {
      layout: { padding: { right: 54, top: 8, left: 4, bottom: 2 } },
      scales: {
        y: {
          min: 3,
          max: 9.5,
          grid: { color: CORES_PRINT.grid },
          ticks: { color: CORES_PRINT.slate, font: { size: 9.5 }, stepSize: 1, callback: (v) => `${fmtNum(v, 1)}%` },
        },
        x: {
          grid: { display: false },
          ticks: {
            color: CORES_PRINT.slate,
            font: { size: 9.5 },
            autoSkip: false,
            maxRotation: 0,
            callback(val) {
              const lbl = this.getLabelForValue(val);
              return ['dez/20', 'dez/21', 'dez/22', 'dez/23', 'dez/24', 'dez/25', 'jun/26'].includes(lbl) ? lbl : null;
            },
          },
        },
      },
      plugins: {
        legend: {
          position: 'top',
          labels: { color: CORES_PRINT.navy, font: { size: 10, weight: '600' }, usePointStyle: true, boxWidth: 8 },
        },
      },
    },
    plugins: [pluginQuebraLimpo],
  });
}

function graficoSingularHistoricoPNG(dados) {
  const serie = dados.serie_temporal_mensal || [];
  const labels = serie.map((s) => fmtMesAno(s.data_fechamento));
  const apREF = new Map((dados.estudo_impacto_4966_sncc?.serie_mensal_ap || []).map((p) => [p.data_competencia, p.taxa_ap_sncc]));
  const ifCredi = new Map(
    (dados.benchmarking_ifdata || [])
      .filter((r) => r.segmento_analise === 'Sicoob Credijequitinhonha')
      .map((r) => [r.data_trimestre, pctProp(r.percentual_ap_ifdata)])
  );

  const idxMarco = serie.findIndex((s) => s.marco_transicao_4966);
  const idxCruz = serie.findIndex((s) => s.cruzamento_alerta);

  const pluginAnotacoes = {
    id: 'anotacoesSingularPrint',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea: { top, bottom }, scales: { x, y } } = chart;
      ctx.save();
      if (idxMarco > 0) {
        const xPos = x.getPixelForValue(idxMarco);
        ctx.beginPath();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = CORES_PRINT.amarelo;
        ctx.lineWidth = 1.5;
        ctx.moveTo(xPos, top + 14);
        ctx.lineTo(xPos, bottom);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = CORES_PRINT.amarelo;
        ctx.font = 'bold 9px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Res. 4.966 (jan/25)', xPos, top + 10);
      }
      if (idxCruz > 0) {
        const pt = serie[idxCruz];
        const xPos = x.getPixelForValue(idxCruz);
        const yPos = y.getPixelForValue(Number(pt.taxa_ap));
        ctx.fillStyle = CORES_PRINT.vermelho;
        ctx.font = 'bold 9px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`Inflexão (${fmtMesAno(pt.data_fechamento)})`, xPos - 7, Math.max(top + 14, yPos - 8));
      }
      ctx.restore();
    },
  };

  return gerarGraficoPNG(690, 225, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'AP · Carteira Emulada (%)',
          data: serie.map((s) => s.taxa_ap),
          borderColor: CORES_PRINT.vermelho,
          backgroundColor: 'rgba(220, 38, 38, 0.06)',
          fill: true,
          borderWidth: 2.2,
          tension: 0.2,
          pointRadius: serie.map((s) => (s.cruzamento_alerta ? 4.5 : 0)),
          pointBackgroundColor: CORES_PRINT.vermelho,
        },
        {
          label: 'Provisão · Carteira Emulada (%)',
          data: serie.map((s) => s.taxa_provisao),
          borderColor: CORES_PRINT.azul,
          backgroundColor: 'rgba(29, 78, 216, 0.06)',
          fill: true,
          borderWidth: 2.2,
          tension: 0.2,
          pointRadius: serie.map((s) => (s.marco_transicao_4966 ? 4.5 : 0)),
          pointBackgroundColor: CORES_PRINT.amarelo,
        },
        {
          label: 'SNCC (REF mensal)',
          data: serie.map((s) => apREF.get(s.data_fechamento) ?? null),
          borderColor: CORES_PRINT.roxo,
          borderDash: [4, 3],
          borderWidth: 1.8,
          pointRadius: 0,
        },
        {
          label: 'Credijequitinhonha (IF.data trim.)',
          data: serie.map((s) => ifCredi.get(s.data_fechamento) ?? null),
          borderColor: CORES_PRINT.verde,
          backgroundColor: CORES_PRINT.verde,
          pointRadius: 4,
          showLine: false,
        },
      ],
    },
    options: {
      layout: { padding: { top: 4, right: 8, left: 2, bottom: 2 } },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            color: CORES_PRINT.slate,
            font: { size: 9 },
            autoSkip: false,
            maxRotation: 0,
            callback(val) {
              const lbl = this.getLabelForValue(val);
              return ['dez/20', 'dez/21', 'dez/22', 'dez/23', 'dez/24', 'dez/25', 'jun/26'].includes(lbl) ? lbl : null;
            },
          },
        },
        y: {
          grid: { color: CORES_PRINT.grid },
          ticks: { color: CORES_PRINT.slate, font: { size: 9.5 }, callback: (v) => `${fmtNum(v, 1)}%` },
        },
      },
      plugins: {
        legend: {
          position: 'top',
          labels: { color: CORES_PRINT.navy, font: { size: 9.2, weight: '600' }, usePointStyle: true, boxWidth: 7, padding: 8 },
        },
      },
    },
    plugins: [pluginAnotacoes],
  });
}

function graficoReguaCoberturaPNG(dados) {
  const cobSingular = Number(dados.kpis_topo.indice_cobertura_ecl);
  const refSNCC = (dados.benchmarking_ref || []).filter((r) => r.segmento === 'SNCC' && r.data_semestre === dados.kpis_topo.data_base).at(-1);
  const refSFN = (dados.benchmarking_ref || []).filter((r) => r.segmento === 'SFN' && r.data_semestre === dados.kpis_topo.data_base).at(-1);
  const valores = [cobSingular, refSNCC?.indice_cobertura_perda_esperada ?? null, refSFN?.indice_cobertura_perda_esperada ?? null];

  const pluginValores = {
    id: 'reguaCoberturaLabels',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea: { left, right }, scales: { y } } = chart;
      const y1 = y.getPixelForValue(1.0);
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = CORES_PRINT.amarelo;
      ctx.lineWidth = 1.5;
      ctx.moveTo(left, y1);
      ctx.lineTo(right, y1);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = CORES_PRINT.amarelo;
      ctx.font = 'bold 8.5px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('1,00x', right + 4, y1 + 3);

      const meta = chart.getDatasetMeta(0);
      ctx.fillStyle = CORES_PRINT.navy;
      ctx.font = 'bold 10px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      meta.data.forEach((bar, i) => {
        if (valores[i] != null) {
          ctx.fillText(fmtMult(valores[i], 2), bar.x, bar.y - 6);
        }
      });
      ctx.restore();
    },
  };

  return gerarGraficoPNG(320, 225, {
    type: 'bar',
    data: {
      labels: ['Emulada', 'SNCC (REF)', 'SFN (REF)'],
      datasets: [
        {
          data: valores,
          backgroundColor: [CORES_PRINT.verde, CORES_PRINT.azul, CORES_PRINT.roxo],
          borderRadius: 4,
          maxBarThickness: 46,
        },
      ],
    },
    options: {
      layout: { padding: { top: 18, right: 34, left: 2, bottom: 2 } },
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { color: CORES_PRINT.navy, font: { size: 9.5, weight: '600' } } },
        y: {
          beginAtZero: true,
          suggestedMax: 1.25,
          grid: { color: CORES_PRINT.grid },
          ticks: { color: CORES_PRINT.slate, font: { size: 9 }, callback: (v) => `${fmtNum(v, 2)}x` },
        },
      },
    },
    plugins: [pluginValores],
  });
}

function graficoEvolucaoEstagiosPNG(dados) {
  const serie = dados.evolucao_estagios_mensal || [];
  const labels = serie.map((e) => fmtMesAno(e.data_fechamento));

  return gerarGraficoPNG(640, 215, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Estágio 1 (12M)',
          data: serie.map((e) => Number(e.estagio_1_saldo) / 1_000_000),
          backgroundColor: CORES_PRINT.verdeClaro,
          stack: 's',
        },
        {
          label: 'Estágio 2 (SICR)',
          data: serie.map((e) => Number(e.estagio_2_saldo) / 1_000_000),
          backgroundColor: CORES_PRINT.amarelo,
          stack: 's',
        },
        {
          label: 'Estágio 3 (AP)',
          data: serie.map((e) => Number(e.estagio_3_saldo) / 1_000_000),
          backgroundColor: CORES_PRINT.vermelho,
          stack: 's',
        },
      ],
    },
    options: {
      layout: { padding: { top: 4, right: 6, left: 2, bottom: 2 } },
      scales: {
        x: {
          stacked: true,
          grid: { display: false },
          ticks: {
            color: CORES_PRINT.slate,
            font: { size: 9 },
            autoSkip: false,
            maxRotation: 0,
            callback(val) {
              const lbl = this.getLabelForValue(val);
              return ['dez/20', 'dez/21', 'dez/22', 'dez/23', 'dez/24', 'dez/25', 'jun/26'].includes(lbl) ? lbl : null;
            },
          },
        },
        y: {
          stacked: true,
          grid: { color: CORES_PRINT.grid },
          ticks: { color: CORES_PRINT.slate, font: { size: 9 }, callback: (v) => `R$ ${fmtNum(v, 0)}M` },
        },
      },
      plugins: {
        legend: {
          position: 'top',
          labels: { color: CORES_PRINT.navy, font: { size: 9.5, weight: '600' }, usePointStyle: true, boxWidth: 7 },
        },
      },
    },
  });
}

function graficoDispersaoLinhasPNG(dados) {
  const linhas = dados.dispersao_linhas || [];
  if (!linhas.length) return '';
  const maxSaldo = Math.max(...linhas.map((l) => Number(l.saldo_linha)), 1);
  const corGarantia = {
    'Alienacao Fiduciaria': CORES_PRINT.azul,
    'Penhor Agricola': CORES_PRINT.verde,
    Fidejussoria: CORES_PRINT.amarelo,
    Limpa: CORES_PRINT.vermelho,
  };

  const grupos = {};
  linhas.forEach((l) => {
    const g = l.tipo_garantia_predominante || 'Outros';
    if (!grupos[g]) grupos[g] = [];
    grupos[g].push({
      x: Number(l.crescimento_12m_pct),
      y: Number(l.taxa_risco_linha),
      r: Math.max(8, Math.sqrt(Number(l.saldo_linha) / maxSaldo) * 20),
      labelCurto: nomeLinha(l.nome_linha)
        .replace('Capital de Giro ', 'Giro ')
        .replace('Crédito Rural — ', 'Rural ')
        .replace('Empréstimo Pessoal PF e Cartões', 'Pessoal PF/Cartões')
        .replace('Recebíveis e Conta Garantida PJ', 'Recebíveis PJ')
        .replace('Veículos e Consignado PF', 'Veículos/Consig.'),
    });
  });

  const pluginQuadrantes = {
    id: 'quadrantesLinhasPrint',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea: { left, right, top, bottom }, scales: { x, y } } = chart;
      const xMed = x.getPixelForValue(5.0);
      const yMed = y.getPixelForValue(5.5);

      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      if (xMed >= left && xMed <= right) {
        ctx.beginPath();
        ctx.moveTo(xMed, top);
        ctx.lineTo(xMed, bottom);
        ctx.stroke();
      }
      if (yMed >= top && yMed <= bottom) {
        ctx.beginPath();
        ctx.moveTo(left, yMed);
        ctx.lineTo(right, yMed);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      ctx.font = 'bold 8.5px "Segoe UI", Arial, sans-serif';
      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'right';
      ctx.fillText('ALTA EXPANSÃO · ALTO RISCO', right - 6, top + 12);
      ctx.fillText('ALTA EXPANSÃO · RISCO CONTROLADO', right - 6, bottom - 6);
      ctx.textAlign = 'left';
      ctx.fillText('RETRAÇÃO · ALTO RISCO', left + 6, top + 12);
      ctx.fillText('BASE MADURA · BAIXO RISCO', left + 6, bottom - 6);

      // Rotular diretamente cada bolha para leitura offline sem tooltip
      ctx.font = 'bold 8.5px "Segoe UI", Arial, sans-serif';
      ctx.fillStyle = CORES_PRINT.navy;
      chart.data.datasets.forEach((ds, dsIdx) => {
        const meta = chart.getDatasetMeta(dsIdx);
        ds.data.forEach((pt, idx) => {
          const el = meta.data[idx];
          if (!el) return;
          const isRightEdge = el.x > right - 95;
          ctx.textAlign = isRightEdge ? 'right' : 'left';
          const dx = isRightEdge ? -(pt.r + 5) : pt.r + 5;
          const dy = pt.labelCurto.includes('Veículos') ? -4 : 3;
          ctx.fillText(pt.labelCurto, el.x + dx, el.y + dy);
        });
      });
      ctx.restore();
    },
  };

  return gerarGraficoPNG(1040, 240, {
    type: 'bubble',
    data: {
      datasets: Object.entries(grupos).map(([garantia, pontos]) => ({
        label: nomeGarantia(garantia),
        data: pontos,
        backgroundColor: `${corGarantia[garantia] || CORES_PRINT.slate}44`,
        borderColor: corGarantia[garantia] || CORES_PRINT.slate,
        borderWidth: 2,
      })),
    },
    options: {
      layout: { padding: { top: 8, right: 20, left: 6, bottom: 4 } },
      scales: {
        x: {
          title: { display: true, text: 'Crescimento de Saldo 12M (%)', color: CORES_PRINT.slate, font: { size: 9.5, weight: '600' } },
          grid: { color: CORES_PRINT.grid },
          ticks: { color: CORES_PRINT.slate, font: { size: 9.5 }, callback: (v) => `${fmtNum(v, 0)}%` },
          suggestedMin: -12,
          suggestedMax: 32,
        },
        y: {
          title: { display: true, text: 'Taxa de Provisão Requerida (%)', color: CORES_PRINT.slate, font: { size: 9.5, weight: '600' } },
          grid: { color: CORES_PRINT.grid },
          ticks: { color: CORES_PRINT.slate, font: { size: 9.5 }, callback: (v) => `${fmtNum(v, 1)}%` },
          suggestedMin: 2,
          suggestedMax: 10.5,
        },
      },
      plugins: {
        legend: {
          position: 'top',
          labels: { color: CORES_PRINT.navy, font: { size: 9.5, weight: '600' }, usePointStyle: true, boxWidth: 8 },
        },
      },
    },
    plugins: [pluginQuadrantes],
  });
}

function graficoVintagesAnuaisPNG(dados) {
  const mobs = [1, 3, 6, 12, 24];
  const fonte = dados.matriz_safras_anuais || [];
  const nomes = ['Safra 2021', 'Safra 2022', 'Safra 2023', 'Safra 2024', 'Safra 2025'];
  const cores = [CORES_PRINT.azul, CORES_PRINT.verde, CORES_PRINT.amarelo, CORES_PRINT.vermelho, CORES_PRINT.roxo];

  const series = nomes.map((nome) => ({
    label: nome,
    valores: mobs.map((m) => {
      const pt = fonte.find((d) => d.safra === nome && d.mob === m);
      return pt && pt.taxa_ativo_problematico != null ? Number((Number(pt.taxa_ativo_problematico) * 100).toFixed(2)) : null;
    }),
  }));

  return gerarGraficoPNG(520, 215, {
    type: 'line',
    data: {
      labels: mobs.map((m) => `MOB ${m}`),
      datasets: series.map((s, idx) => ({
        label: s.label,
        data: s.valores,
        borderColor: cores[idx % cores.length],
        backgroundColor: cores[idx % cores.length],
        borderWidth: 2.2,
        tension: 0.18,
        pointRadius: 3.8,
      })),
    },
    options: {
      layout: { padding: { top: 4, right: 12, left: 2, bottom: 2 } },
      scales: {
        x: { grid: { display: false }, ticks: { color: CORES_PRINT.navy, font: { size: 9.5, weight: '600' } } },
        y: {
          beginAtZero: true,
          grid: { color: CORES_PRINT.grid },
          ticks: { color: CORES_PRINT.slate, font: { size: 9.5 }, callback: (v) => `${fmtNum(v, 1)}%` },
        },
      },
      plugins: {
        legend: {
          position: 'top',
          labels: { color: CORES_PRINT.navy, font: { size: 9, weight: '600' }, usePointStyle: true, boxWidth: 7, padding: 8 },
        },
      },
    },
  });
}

// ============================================================================
// Cálculos Derivados para Análise Offline (Zero Dados Inventados)
// ============================================================================

function extrairContextoAnalitico(dados) {
  const meta = dados.metadata || {};
  const kpis = dados.kpis_topo || {};
  const ponte = dados.ponte_dre_capital_12m || {};
  const cap = dados.simulador_capital_base || {};
  const ifdata = dados.benchmarking_ifdata || [];
  const refs = dados.benchmarking_ref || [];
  const estudo = dados.estudo_impacto_4966_sncc || {};
  const dataIF = meta.competencia_ifdata;

  const ifUniverso = ifdata.find((i) => i.segmento_analise === 'Universo IF.data' && i.data_trimestre === dataIF);
  const ifSingulares = ifdata.find((i) => i.segmento_analise === 'Cooperativas Singulares' && i.data_trimestre === dataIF);
  const ifCredi = ifdata.find((i) => i.segmento_analise === 'Sicoob Credijequitinhonha' && i.data_trimestre === dataIF);

  const anoAnterior = `${Number(dataIF.slice(0, 4)) - 1}${dataIF.slice(4)}`;
  const ifUniversoAnt = ifdata.find((i) => i.segmento_analise === 'Universo IF.data' && i.data_trimestre === anoAnterior);
  const ifSingAnt = ifdata.find((i) => i.segmento_analise === 'Cooperativas Singulares' && i.data_trimestre === anoAnterior);
  const ifCrediAnt = ifdata.find((i) => i.segmento_analise === 'Sicoob Credijequitinhonha' && i.data_trimestre === anoAnterior);

  const cresc12m = (atual, ant) =>
    atual?.carteira_total_bacen && ant?.carteira_total_bacen
      ? (atual.carteira_total_bacen / ant.carteira_total_bacen - 1) * 100
      : null;

  const apREFAberto = estudo.serie_mensal_ap?.at(-1) || {};
  const refSNCC = refs.filter((r) => r.segmento === 'SNCC').at(-1) || {};
  const refSFN = refs.find((r) => r.segmento === 'SFN' && r.data_semestre === refSNCC.data_semestre) || {};

  const estagios = dados.resumo_ecl_por_estagio || [];
  const est2 = estagios.find((e) => e.estagio === 2) || {};
  const est3 = estagios.find((e) => e.estagio === 3) || {};
  const mig = dados.matriz_migracao_estagios || {};
  const dec = dados.decomposicao_ap || {};

  const serieMensal = dados.serie_temporal_mensal || [];
  const mesPre4966 = serieMensal.find((s) => s.data_fechamento === '2024-12-31');
  const mesMarco4966 = serieMensal.find((s) => s.marco_transicao_4966);
  const mesCruzamento = serieMensal.find((s) => s.cruzamento_alerta);

  return {
    meta,
    kpis,
    ponte,
    cap,
    estudo,
    ifdata,
    refs,
    ifUniverso,
    ifSingulares,
    ifCredi,
    crescUniverso: cresc12m(ifUniverso, ifUniversoAnt),
    crescSingulares: cresc12m(ifSingulares, ifSingAnt),
    crescCredi: cresc12m(ifCredi, ifCrediAnt),
    apREFAberto,
    refSNCC,
    refSFN,
    estagios,
    est2,
    est3,
    mig,
    dec,
    mesPre4966,
    mesMarco4966,
    mesCruzamento,
  };
}

function calcularCenarioEstresse(cap, deltaAPPct, lgdPct) {
  const carteira = Number(cap.carteira_total);
  const sobrasBase = Number(cap.sobras_anuais_12m ?? cap.sobras_atuais);
  const prBase = Number(cap.patrimonio_referencia);
  const rwaBase = Number(cap.rwa_total);
  const referencia = Number(cap.referencia_capital_pct);
  const taxaSemAP = Number(cap.taxa_provisao_sem_ap);

  const volumeNovoAP = carteira * (deltaAPPct / 100);
  const adicionalProvisao = volumeNovoAP * Math.max(0, lgdPct / 100 - taxaSemAP);
  const sobrasProjetada = sobrasBase - adicionalProvisao;
  const variacaoSobrasPct = sobrasBase > 0 ? ((sobrasProjetada - sobrasBase) / sobrasBase) * 100 : 0;
  const prProjetado = prBase - adicionalProvisao;
  const basileiaProjetada = (prProjetado / rwaBase) * 100;
  const folgaPP = basileiaProjetada - referencia;

  return {
    deltaAPPct,
    lgdPct,
    volumeNovoAP,
    adicionalProvisao,
    sobrasProjetada,
    variacaoSobrasPct,
    basileiaProjetada,
    folgaPP,
  };
}

// ============================================================================
// Blocos Editoriais do Dossiê A4
// ============================================================================

function cabecalhoPagina(secaoLabel, ctx, paginaTag) {
  const corte = `IF.data ${fmtTrimestre(ctx.meta.competencia_ifdata)} · REF ${fmtMesAno(ctx.meta.competencia_ref)}`;
  return `
    <div class="pdf-running-header">
      <div class="pdf-rh-left">
        <strong>RADAR 4966</strong>
        <span class="pdf-rh-sep">|</span>
        <span>${escapeHtml(secaoLabel)}</span>
      </div>
      <div class="pdf-rh-right">
        <span>Data-Base: ${escapeHtml(corte)}</span>
        ${paginaTag ? `<span class="pdf-rh-sep">|</span><strong>${escapeHtml(paginaTag)}</strong>` : ''}
      </div>
    </div>
  `;
}

function construirCapaESumario(ctx, opcoes) {
  const inst = ctx.meta.instituicao_singular || {};
  const emissao = new Date().toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const escopoNome = {
    completo: 'Dossiê Analítico Completo (Mercado Bacen + Estudo Singular)',
    macro: 'Panorama Sistêmico Nacional (Dados Oficiais Bacen)',
    singular: 'Estudo de Caso Singular (Sicoob Credijequitinhonha)',
    briefing: 'Briefing da Diretoria Executiva e Conselho',
    matriz: 'Matriz de Decisão Executiva por Papel C-Level',
  }[opcoes.escopo] || 'Dossiê Analítico Completo';

  const apSNCC = ctx.apREFAberto.taxa_ap_sncc;
  const apS1 = ctx.apREFAberto.segmentos_ap_pct?.['Privados S1'];
  const spreadS1 = apSNCC != null && apS1 != null ? apSNCC - apS1 : null;

  return `
    <section class="pdf-page pdf-page-first">
      <div class="pdf-cover-banner">
        <div class="pdf-cover-eyebrow">
          <span>RES. CMN Nº 4.966 / IFRS 9</span>
          <span>RES. BCB Nº 352</span>
          <span>RES. CMN Nº 5.199</span>
        </div>
        <h1 class="pdf-cover-title">Radar 4966 — Dossiê Analítico de Risco de Crédito e Capital</h1>
        <p class="pdf-cover-subtitle">${escapeHtml(escopoNome)}</p>
        <div class="pdf-cover-meta-grid">
          <div>
            <span class="pdf-meta-k">Data-Base Travada</span>
            <strong class="pdf-meta-v">${fmtDataBR(ctx.meta.data_corte_analise)} (${fmtTrimestre(ctx.meta.competencia_ifdata)})</strong>
          </div>
          <div>
            <span class="pdf-meta-k">Instituição Referência</span>
            <strong class="pdf-meta-v">${escapeHtml(inst.nome_fantasia || 'Sicoob Credijequitinhonha')} (BCB ${inst.codigo_bcb || '71243034'})</strong>
          </div>
          <div>
            <span class="pdf-meta-k">Fontes Oficiais</span>
            <strong class="pdf-meta-v">BCB IF.data ${fmtTrimestre(ctx.meta.competencia_ifdata)} &amp; REF ${fmtMesAno(ctx.meta.competencia_ref)}</strong>
          </div>
          <div>
            <span class="pdf-meta-k">Emissão do Relatório</span>
            <strong class="pdf-meta-v">${escapeHtml(emissao)}</strong>
          </div>
        </div>
      </div>

      <div class="pdf-governance-strip">
        <strong>Segregação de Origem de Dados:</strong>
        O <strong>Bloco Macroprudencial (Parte I)</strong> utiliza exclusivamente séries públicas oficiais do Banco Central do Brasil (IF.data e Anexo Estatístico do REF, auditados via SHA-256).
        O <strong>Estudo de Caso Singular (Parte II)</strong> exibe as rubricas oficiais da Credijequitinhonha no IF.data ao lado de uma <strong>carteira emulada determinística (seed=${ctx.meta.seed_singular ?? 42}, ${ctx.meta.total_competencias ?? 78} competências)</strong> calibrada sobre âncoras públicas para análise de estágios, migrações, safras e estresse de capital.
      </div>

      <h2 class="pdf-h2">1. Painel Comparativo de Síntese — Mercado Nacional vs. Singular (${fmtTrimestre(ctx.meta.competencia_ifdata)})</h2>
      <p class="pdf-lead">
        Leitura consolidada lado a lado dos principais indicadores de crédito, ativos problemáticos, provisões e custo de risco, preservando o perímetro e o denominador de cada fonte.
      </p>

      <table class="pdf-table pdf-table-compact">
        <thead>
          <tr>
            <th>Recorte / Perímetro</th>
            <th>Origem</th>
            <th class="num">Carteira Ativa</th>
            <th class="num">Cresc. 12M</th>
            <th class="num">Taxa AP</th>
            <th class="num">Inadimpl. (&gt;90d)</th>
            <th class="num">Taxa Provisão</th>
            <th class="num">CoR 12M</th>
            <th class="num">Cob. ECL</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>Universo IF.data (SFN)</strong></td>
            <td><span class="pdf-pill official">BCB IF.data</span></td>
            <td class="num">${fmtBilhoes(ctx.ifUniverso?.carteira_total_bacen)}</td>
            <td class="num">${fmtPctSinal(ctx.crescUniverso, 1)}</td>
            <td class="num">${fmtPct(pctProp(ctx.ifUniverso?.percentual_ap_ifdata))}</td>
            <td class="num">${fmtPct(pctBase(ctx.ifUniverso?.ap_over90_bacen, ctx.ifUniverso?.carteira_risco_bacen))}</td>
            <td class="num">${fmtPct(pctProp(ctx.ifUniverso?.percentual_provisao_ifdata))}</td>
            <td class="num">${fmtPct(pctProp(ctx.refSFN.custo_credito_12m_percentual))}*</td>
            <td class="num">${fmtMult(ctx.refSFN.indice_cobertura_perda_esperada, 2)}*</td>
          </tr>
          <tr>
            <td><strong>Cooperativas Singulares (B3S)</strong></td>
            <td><span class="pdf-pill official">BCB IF.data</span></td>
            <td class="num">${fmtBilhoes(ctx.ifSingulares?.carteira_total_bacen)}</td>
            <td class="num">${fmtPctSinal(ctx.crescSingulares, 1)}</td>
            <td class="num">${fmtPct(pctProp(ctx.ifSingulares?.percentual_ap_ifdata))}</td>
            <td class="num">${fmtPct(pctBase(ctx.ifSingulares?.ap_over90_bacen, ctx.ifSingulares?.carteira_risco_bacen))}</td>
            <td class="num">${fmtPct(pctProp(ctx.ifSingulares?.percentual_provisao_ifdata))}</td>
            <td class="num">--</td>
            <td class="num">--</td>
          </tr>
          <tr>
            <td><strong>SNCC (Cooperativismo Completo)</strong></td>
            <td><span class="pdf-pill official">BCB REF</span></td>
            <td class="num">--</td>
            <td class="num">--</td>
            <td class="num"><strong>${fmtPct(apSNCC)}</strong></td>
            <td class="num">--</td>
            <td class="num">${fmtPct(pctProp(ctx.refSNCC.taxa_provisao_constituida))}</td>
            <td class="num">${fmtPct(pctProp(ctx.refSNCC.custo_credito_12m_percentual))}</td>
            <td class="num"><strong>${fmtMult(ctx.refSNCC.indice_cobertura_perda_esperada, 2)}</strong></td>
          </tr>
          <tr class="pdf-row-highlight">
            <td><strong>Sicoob Credijequitinhonha (Observado)</strong></td>
            <td><span class="pdf-pill official">BCB IF.data</span></td>
            <td class="num">${fmtMilhoes(ctx.ifCredi?.carteira_total_bacen, 2)}</td>
            <td class="num">${fmtPctSinal(ctx.crescCredi, 1)}</td>
            <td class="num"><strong>${fmtPct(pctProp(ctx.ifCredi?.percentual_ap_ifdata))}</strong></td>
            <td class="num">${fmtPct(pctBase(ctx.ifCredi?.ap_over90_bacen, ctx.ifCredi?.carteira_risco_bacen))}</td>
            <td class="num">${fmtPct(pctProp(ctx.ifCredi?.percentual_provisao_ifdata))}</td>
            <td class="num">--</td>
            <td class="num">--</td>
          </tr>
          <tr>
            <td><strong>Credijequitinhonha (Carteira Emulada)</strong></td>
            <td><span class="pdf-pill synthetic">PoC seed=42</span></td>
            <td class="num">${fmtMilhoes(ctx.kpis.carteira_ativa, 2)}</td>
            <td class="num">--</td>
            <td class="num"><strong>${fmtPct(ctx.kpis.taxa_ativo_problematico_pct)}</strong></td>
            <td class="num">${fmtPct(ctx.kpis.taxa_inadimplencia_over90_pct)}</td>
            <td class="num">${fmtPct(ctx.kpis.taxa_provisao_pct)}</td>
            <td class="num">${fmtPct(ctx.kpis.percentual_cor_12m)}</td>
            <td class="num">${fmtMult(ctx.kpis.indice_cobertura_ecl, 2)}</td>
          </tr>
        </tbody>
      </table>
      <p class="pdf-footnote-inline">
        * CoR 12M e Cobertura ECL na linha SFN referem-se ao perímetro do REF Bacen (${fmtMesAno(ctx.refSNCC.data_semestre)}). No IF.data, a Taxa AP e a Inadimplência usam a carteira de risco do SCR, enquanto a Taxa de Provisão usa operações brutas do Cosif. Na carteira emulada, o CoR é líquido de recuperações; no REF, o BCB divulga despesa com provisões sobre carteira média.
      </p>

      <h2 class="pdf-h2">2. Síntese Executiva para Diretoria e Comitê de Risco</h2>
      <div class="pdf-findings-grid">
        <div class="pdf-finding-card">
          <div class="pdf-finding-head"><span class="pdf-num-badge">1</span><strong>Ativo Problemático e Posição Relativa</strong></div>
          <p>
            No REF (${fmtMesAno(ctx.apREFAberto.data_competencia)}), o AP do SNCC alcançou <strong>${fmtPct(apSNCC)}</strong> (${fmtPP(spreadS1)} frente aos Privados S1 em ${fmtPct(apS1)}), enquanto as singulares B3S marcaram <strong>${fmtPct(pctProp(ctx.ifSingulares?.percentual_ap_ifdata))}</strong> no IF.data.
            A Credijequitinhonha registrou <strong>${fmtPct(pctProp(ctx.ifCredi?.percentual_ap_ifdata))}</strong> no IF.data (variação de ${fmtPP(pctProp(ctx.ifCredi?.percentual_ap_ifdata) - pctProp(ctx.ifdata.find((r) => r.segmento_analise === 'Sicoob Credijequitinhonha' && r.data_trimestre === '2025-03-31')?.percentual_ap_ifdata))} desde 1T/2025) e <strong>${fmtPct(ctx.kpis.taxa_ativo_problematico_pct)}</strong> na carteira emulada.
          </p>
        </div>
        <div class="pdf-finding-card">
          <div class="pdf-finding-head"><span class="pdf-num-badge">2</span><strong>Cobertura ECL, Gap de Estoque e Transição 4.966</strong></div>
          <p>
            No REF (${fmtMesAno(ctx.refSNCC.data_semestre)}), a provisão constituída do SNCC (${fmtPct(pctProp(ctx.refSNCC.taxa_provisao_constituida))}) cobriu <strong>${fmtMult(ctx.refSNCC.indice_cobertura_perda_esperada, 2)}</strong> da perda esperada estimada pelo BCB (SFN em ${fmtMult(ctx.refSFN.indice_cobertura_perda_esperada, 2)}).
            No exercício emulado, a provisão de ${fmtPct(ctx.kpis.taxa_provisao_pct)} (${fmtMilhoes(ctx.kpis.saldo_provisao_constituida)}) gera gap nominal de <strong>${fmtPP(ctx.kpis.gap_cobertura_pct)}</strong> frente ao estoque de AP, refletindo LGD médio de ${fmtPct(ctx.est3.lgd_medio_ponderado_pct)} no Estágio 3.
          </p>
        </div>
        <div class="pdf-finding-card">
          <div class="pdf-finding-head"><span class="pdf-num-badge">3</span><strong>Custo de Risco (CoR), Sobras e Folga de Capital</strong></div>
          <p>
            A carteira emulada apresenta CoR líquido em 12 meses de <strong>${fmtPct(ctx.kpis.percentual_cor_12m)}</strong> (${fmtMilhoes(ctx.ponte.despesa_liquida_pdd_12m)} líquidos, com ${fmtMilhoes(ctx.ponte.recuperacao_credito_12m)} de recuperações), frente a sobras líquidas 12M de <strong>${fmtMilhoes(ctx.ponte.sobras_liquidas_12m)}</strong>.
            Com PR de ${fmtMilhoes(ctx.ponte.patrimonio_referencia)} e RWA de ${fmtMilhoes(ctx.ponte.rwa_total)}, o Índice de Basileia ilustrativo de <strong>${fmtPct(ctx.ponte.indice_basileia_pct)}</strong> mantém folga de <strong>${fmtPP(ctx.ponte.margem_solvencia_pp)}</strong> sobre a referência PRS5 (${fmtPct(ctx.ponte.referencia_capital_pct)}).
          </p>
        </div>
        <div class="pdf-finding-card">
          <div class="pdf-finding-head"><span class="pdf-num-badge">4</span><strong>Vetores Prioritários de Monitoramento (CRO / CCO)</strong></div>
          <p>
            O atraso superior a 90 dias concentra <strong>${fmtPct(ctx.dec.percentual_over90)}</strong> do AP emulado (${fmtMilhoes(ctx.dec.saldo_over90)}), seguido por <strong>${fmtPct(ctx.dec.percentual_renegociacao)}</strong> em renegociações por estresse.
            Na virada mensal (${fmtMesAno(ctx.mig.data_origem)}→${fmtMesAno(ctx.mig.data_destino)}), <strong>${ctx.mig.resumo?.deterioracao_sicr_contratos ?? 0} contratos</strong> (${fmtMilhoes(ctx.mig.resumo?.deterioracao_sicr_saldo)}) migraram do Estágio 1 ao 2, reforçando a prioridade de prevenção SICR e gestão de colaterais.
          </p>
        </div>
      </div>
    </section>
  `;
}

function construirSecoesMacro(dados, ctx, opcoes) {
  const imgSegmentos = opcoes.incluirGraficos ? graficoMacroSegmentosPNG(dados) : '';
  const imgREF = opcoes.incluirGraficos ? graficoMacroREFPNG(dados) : '';
  const imgQuebra = opcoes.incluirGraficos ? graficoQuebraSNCCPNG(dados) : '';

  const apSNCC = ctx.apREFAberto.taxa_ap_sncc;
  const apS1 = ctx.apREFAberto.segmentos_ap_pct?.['Privados S1'];
  const shareSing = pctBase(ctx.ifSingulares?.carteira_total_bacen, ctx.ifUniverso?.carteira_total_bacen);

  // Tabela de marcos do REF por segmento
  const datasMarcos = ['2022-12-31', '2023-12-31', '2024-12-31', '2025-01-31', '2025-12-31', '2026-06-30'];
  const pontosMarcos = datasMarcos
    .map((dt) => (ctx.estudo.serie_mensal_ap || []).find((p) => p.data_competencia === dt))
    .filter(Boolean);
  const segmentosREF = ['SNCC', 'Privados S1', 'Públicos', 'Demais privados', 'Digitais'];

  const linhasMarcosREF = segmentosREF
    .map((seg) => {
      const vals = pontosMarcos.map((p) => p.segmentos_ap_pct?.[seg] ?? null);
      const dez24 = pontosMarcos.find((p) => p.data_competencia === '2024-12-31')?.segmentos_ap_pct?.[seg];
      const jan25 = pontosMarcos.find((p) => p.data_competencia === '2025-01-31')?.segmentos_ap_pct?.[seg];
      const jun26 = pontosMarcos.at(-1)?.segmentos_ap_pct?.[seg];
      const deltaPre = jun26 != null && dez24 != null ? jun26 - dez24 : null;
      const deltaPos = jun26 != null && jan25 != null ? jun26 - jan25 : null;
      const clsRow = seg === 'SNCC' ? ' class="pdf-row-highlight"' : '';
      return `
        <tr${clsRow}>
          <td><strong>${escapeHtml(seg)}</strong></td>
          ${vals.map((v) => `<td class="num">${fmtPct(v)}</td>`).join('')}
          <td class="num">${fmtPP(deltaPre)}</td>
          <td class="num">${fmtPP(deltaPos)}</td>
        </tr>
      `;
    })
    .join('');

  // Tabela completa IF.data (todos os 18 registros organizados por segmento + variação)
  const ordemSegs = ['Universo IF.data', 'Cooperativas Singulares', 'Sicoob Credijequitinhonha'];
  const linhasIFData = ordemSegs
    .flatMap((seg) => {
      const subset = ctx.ifdata
        .filter((r) => r.segmento_analise === seg)
        .sort((a, b) => b.data_trimestre.localeCompare(a.data_trimestre));
      return subset.map((row, idx) => {
        const cls = seg === 'Sicoob Credijequitinhonha' ? 'pdf-row-highlight' : idx === 0 ? 'pdf-row-top' : '';
        return `
          <tr class="${cls}">
            <td>${fmtTrimestre(row.data_trimestre)}</td>
            <td><strong>${escapeHtml(row.segmento_analise)}</strong></td>
            <td class="num">${fmtBilhoes(row.carteira_total_bacen)}</td>
            <td class="num">${fmtBilhoes(row.ativo_problematico_bacen)}</td>
            <td class="num"><strong>${fmtPct(pctProp(row.percentual_ap_ifdata))}</strong></td>
            <td class="num">${fmtBilhoes(row.ap_over90_bacen)}</td>
            <td class="num">${fmtPct(pctBase(row.ap_over90_bacen, row.ativo_problematico_bacen))}</td>
            <td class="num">${fmtBilhoes(row.carteira_contabil_bacen)}</td>
            <td class="num">${fmtBilhoes(row.provisao_total_bacen)}</td>
            <td class="num"><strong>${fmtPct(pctProp(row.percentual_provisao_ifdata))}</strong></td>
          </tr>
        `;
      });
    })
    .join('');

  const custosCards = (ctx.estudo.custos_provisao_periodos || [])
    .map(
      (c, i) => `
      <div class="pdf-mini-kpi ${i === 1 ? 'accent' : ''}">
        <span class="pdf-mk-label">${escapeHtml(c.periodo_referencia)}</span>
        <strong class="pdf-mk-val">${fmtPct(c.custo_provisao_pct)}</strong>
        <span class="pdf-mk-sub">${escapeHtml(c.regime_normativo)} · ${escapeHtml(c.descricao)}</span>
      </div>
    `
    )
    .join('');

  const pag1 = `
    <section class="pdf-page">
      ${cabecalhoPagina('Parte I — Panorama Sistêmico Nacional (Dados Oficiais Bacen)', ctx, 'Macroprudencial')}

      <div class="pdf-section-title-row">
        <h2 class="pdf-h2-flush">Panorama Macroprudencial do Crédito no Brasil</h2>
        <span class="pdf-pill official">Fonte Oficial · Banco Central do Brasil</span>
      </div>

      <div class="pdf-kpi-grid-3">
        <div class="pdf-kpi-box">
          <div class="pdf-kpi-top"><span>Carteira Ativa IF.data</span><span class="pdf-tag">SCR · ${fmtTrimestre(ctx.meta.competencia_ifdata)}</span></div>
          <div class="pdf-kpi-val">${fmtBilhoes(ctx.ifUniverso?.carteira_total_bacen)}</div>
          <div class="pdf-kpi-sub">Variação 12M: <strong>${fmtPctSinal(ctx.crescUniverso, 1)}</strong> (nominal)</div>
        </div>
        <div class="pdf-kpi-box">
          <div class="pdf-kpi-top"><span>Cooperativas Singulares</span><span class="pdf-tag ok">B3S · IF.data</span></div>
          <div class="pdf-kpi-val">${fmtBilhoes(ctx.ifSingulares?.carteira_total_bacen)}</div>
          <div class="pdf-kpi-sub">Share: <strong>${fmtPct(shareSing, 1)}</strong> · Cresc. 12M: <strong>${fmtPctSinal(ctx.crescSingulares, 1)}</strong></div>
        </div>
        <div class="pdf-kpi-box">
          <div class="pdf-kpi-top"><span>Ativo Problemático (REF)</span><span class="pdf-tag warn">SNCC vs. S1</span></div>
          <div class="pdf-kpi-val">${fmtPct(apSNCC)} <small>/ ${fmtPct(apS1)}</small></div>
          <div class="pdf-kpi-sub">Spread SNCC−S1: <strong>${fmtPP(apSNCC - apS1)}</strong> · Singulares IF.data: ${fmtPct(pctProp(ctx.ifSingulares?.percentual_ap_ifdata))}</div>
        </div>
        <div class="pdf-kpi-box">
          <div class="pdf-kpi-top"><span>Inadimplência SCR</span><span class="pdf-tag warn">Arrastada</span></div>
          <div class="pdf-kpi-val">${fmtBilhoes(ctx.ifUniverso?.ap_over90_bacen)}</div>
          <div class="pdf-kpi-sub">${fmtPct(pctBase(ctx.ifUniverso?.ap_over90_bacen, ctx.ifUniverso?.carteira_risco_bacen))} do SCR · Singulares: ${fmtBilhoes(ctx.ifSingulares?.ap_over90_bacen)}</div>
        </div>
        <div class="pdf-kpi-box">
          <div class="pdf-kpi-top"><span>Provisão Constituída (REF)</span><span class="pdf-tag">${fmtMesAno(ctx.refSNCC.data_semestre)}</span></div>
          <div class="pdf-kpi-val">${fmtPct(pctProp(ctx.refSFN.taxa_provisao_constituida))} <small>SFN</small></div>
          <div class="pdf-kpi-sub">Taxa no SNCC: <strong>${fmtPct(pctProp(ctx.refSNCC.taxa_provisao_constituida))}</strong> sobre carteira REF</div>
        </div>
        <div class="pdf-kpi-box">
          <div class="pdf-kpi-top"><span>Custo do Crédito &amp; Cob. ECL</span><span class="pdf-tag">REF 12M</span></div>
          <div class="pdf-kpi-val">${fmtPct(pctProp(ctx.refSFN.custo_credito_12m_percentual))} <small>/ ${fmtPct(pctProp(ctx.refSNCC.custo_credito_12m_percentual))}</small></div>
          <div class="pdf-kpi-sub">Cob. ECL SNCC: <strong>${fmtMult(ctx.refSNCC.indice_cobertura_perda_esperada, 2)}</strong> · SFN: <strong>${fmtMult(ctx.refSFN.indice_cobertura_perda_esperada, 2)}</strong></div>
        </div>
      </div>

      ${
        opcoes.incluirGraficos
          ? `
        <div class="pdf-grid-2">
          <div class="pdf-chart-box">
            <h3 class="pdf-h3">Ativos Problemáticos por Segmento (REF · Gráfico 1.2.2.17)</h3>
            <p class="pdf-chart-cap">Série mensal (% da carteira) com linha divisória de vigência da Res. CMN 4.966 em jan/25.</p>
            <img class="pdf-chart-img" src="${imgSegmentos}" alt="Ativos problemáticos por segmento no REF">
          </div>
          <div class="pdf-chart-box">
            <h3 class="pdf-h3">Custo com Provisões (12M) e Cobertura ECL (REF Semestral)</h3>
            <p class="pdf-chart-cap">Despesa com provisões sobre carteira média (barras) e razão provisão / perda esperada estimada (linhas).</p>
            <img class="pdf-chart-img" src="${imgREF}" alt="Custo com provisões e cobertura ECL no REF">
          </div>
        </div>
      `
          : ''
      }

      ${
        opcoes.incluirTabelasCompletas
          ? `
        <div class="pdf-block">
          <h3 class="pdf-h3">Evolução Comparativa do Ativo Problemático por Segmento em Marcos-Chave (REF · % da Carteira)</h3>
          <table class="pdf-table pdf-table-compact">
            <thead>
              <tr>
                <th>Segmento (REF)</th>
                ${pontosMarcos.map((p) => `<th class="num">${escapeHtml(p.mes_ano)}</th>`).join('')}
                <th class="num">Δ jun/26 vs. dez/24</th>
                <th class="num">Δ jun/26 vs. jan/25</th>
              </tr>
            </thead>
            <tbody>${linhasMarcosREF}</tbody>
          </table>
          <p class="pdf-footnote-inline">
            Nota: Em janeiro de 2025, o BCB substituiu a parcela da proxy de AP baseada nos níveis E–H pela marcação de ativo problemático no SCR e alterou regras de baixa a prejuízo. A comparação antes e depois de jan/25 não isola o efeito normativo puro.
          </p>
        </div>
      `
          : ''
      }
    </section>
  `;

  const pag2 = `
    <section class="pdf-page">
      ${cabecalhoPagina('Parte I — Transição no SNCC e Base Oficial Trimestral IF.data', ctx, 'Transição & IF.data')}

      <div class="pdf-block">
        <div class="pdf-section-title-row">
          <h2 class="pdf-h2-flush">${escapeHtml(ctx.estudo.titulo || 'O que mudou na medida do risco em 2025?')}</h2>
          <span class="pdf-pill warn">Quebra Metodológica · Jan/2025</span>
        </div>
        <p class="pdf-lead">${escapeHtml(ctx.estudo.subtitulo || '')} ${escapeHtml(ctx.estudo.frase_sintese || '')}</p>

        ${
          opcoes.incluirGraficos
            ? `
          <div class="pdf-chart-box pdf-chart-wide">
            <img class="pdf-chart-img" src="${imgQuebra}" alt="Ativos problemáticos do SNCC antes e depois da Res. 4.966">
          </div>
        `
            : ''
        }

        <div class="pdf-grid-3 pdf-mt-sm">${custosCards}</div>
      </div>

      ${
        opcoes.incluirTabelasCompletas
          ? `
        <div class="pdf-block pdf-mt-md">
          <div class="pdf-section-title-row">
            <h2 class="pdf-h2-flush">Série Trimestral Consolidada — IF.data Bacen (1T/2025 a ${fmtTrimestre(ctx.meta.competencia_ifdata)})</h2>
            <span class="pdf-pill official">18 Observações Oficiais · SCR &amp; Cosif</span>
          </div>
          <p class="pdf-lead">
            Carteira ativa, Ativo Problemático e Inadimplência referem-se ao perímetro SCR (relatório 16). Operações Brutas e Provisão PDD referem-se ao perímetro Cosif (relatório 2). Inclui o recorte específico da Sicoob Credijequitinhonha (código 71243034).
          </p>
          <table class="pdf-table pdf-table-micro">
            <thead>
              <tr>
                <th>Trim.</th>
                <th>Segmento Bacen</th>
                <th class="num">Carteira SCR</th>
                <th class="num">Ativo Probl.</th>
                <th class="num">Taxa AP</th>
                <th class="num">Inadimpl. SCR</th>
                <th class="num">Inad./AP</th>
                <th class="num">Op. Brutas Cosif</th>
                <th class="num">Provisão PDD</th>
                <th class="num">Taxa Prov.</th>
              </tr>
            </thead>
            <tbody>${linhasIFData}</tbody>
          </table>
        </div>
      `
          : ''
      }
    </section>
  `;

  return pag1 + pag2;
}

function construirSecoesSingular(dados, ctx, opcoes) {
  const imgHist = opcoes.incluirGraficos ? graficoSingularHistoricoPNG(dados) : '';
  const imgRegua = opcoes.incluirGraficos ? graficoReguaCoberturaPNG(dados) : '';
  const imgEstagios = opcoes.incluirGraficos ? graficoEvolucaoEstagiosPNG(dados) : '';
  const imgLinhas = opcoes.incluirGraficos ? graficoDispersaoLinhasPNG(dados) : '';
  const imgVintages = opcoes.incluirGraficos ? graficoVintagesAnuaisPNG(dados) : '';

  const porte = dados.perfil_institucional?.porte_financeiro_recente || {};
  const setorial = dados.perfil_institucional?.distribuicao_setorial_carteira_pct || {};
  const garantias = dados.perfil_institucional?.garantias_predominantes_pct || {};

  // Marcos anuais da série temporal emulada
  const datasResumo = [
    '2020-12-31',
    '2021-12-31',
    '2022-12-31',
    '2023-06-30',
    '2023-12-31',
    '2024-12-31',
    '2025-01-31',
    '2025-12-31',
    ctx.meta.competencia_mais_recente,
  ];
  const unicasDatas = [...new Set(datasResumo)];
  const linhasSerieResumo = unicasDatas
    .map((dt) => (dados.serie_temporal_mensal || []).find((s) => s.data_fechamento === dt))
    .filter(Boolean)
    .map((s) => {
      const marcoTag = s.marco_transicao_4966
        ? ' <span class="pdf-tag warn">Início 4.966</span>'
        : s.cruzamento_alerta
          ? ' <span class="pdf-tag bad">Inflexão</span>'
          : '';
      return `
        <tr class="${s.marco_transicao_4966 || s.data_fechamento === ctx.meta.competencia_mais_recente ? 'pdf-row-highlight' : ''}">
          <td><strong>${fmtMesAno(s.data_fechamento)}</strong>${marcoTag}</td>
          <td>${escapeHtml(s.regime_normativo)}</td>
          <td class="num">${fmtMilhoes(s.saldo_carteira, 2)}</td>
          <td class="num">${fmtPct(s.taxa_ap)}</td>
          <td class="num">${fmtPct(s.taxa_provisao)}</td>
          <td class="num">${fmtPP(s.gap_cobertura)}</td>
          <td class="num">${fmtPct(s.percentual_cor_12m)}</td>
        </tr>
      `;
    })
    .join('');

  // Tabela ECL por Estágio com total ponderado
  const totalContratos = ctx.estagios.reduce((a, r) => a + Number(r.qtd_contratos), 0);
  const totalSaldo = ctx.estagios.reduce((a, r) => a + Number(r.saldo_devedor), 0);
  const totalECL = ctx.estagios.reduce((a, r) => a + Number(r.ecl_estimada), 0);
  const totalProv = ctx.estagios.reduce((a, r) => a + Number(r.provisao_constituida), 0);
  const pdPond = totalSaldo > 0 ? ctx.estagios.reduce((a, r) => a + Number(r.saldo_devedor) * Number(r.pd_media_ponderada_pct), 0) / totalSaldo : 0;
  const lgdPond = totalSaldo > 0 ? ctx.estagios.reduce((a, r) => a + Number(r.saldo_devedor) * Number(r.lgd_medio_ponderado_pct), 0) / totalSaldo : 0;
  const cobTotal = totalSaldo > 0 ? (totalProv / totalSaldo) * 100 : 0;

  const nomesEstagio = { 1: 'Estágio 1 (12M ECL)', 2: 'Estágio 2 (SICR — Lifetime)', 3: 'Estágio 3 (Ativo Problemático)' };
  const linhasECL = ctx.estagios
    .map(
      (r) => `
      <tr>
        <td><strong>${nomesEstagio[r.estagio] || `Estágio ${r.estagio}`}</strong></td>
        <td class="num">${fmtInt(r.qtd_contratos)}</td>
        <td class="num">${fmtMilhoes(r.saldo_devedor, 2)}</td>
        <td class="num">${fmtPct(r.percentual_carteira)}</td>
        <td class="num">${fmtPct(r.pd_media_ponderada_pct)}</td>
        <td class="num">${fmtPct(r.lgd_medio_ponderado_pct)}</td>
        <td class="num">${fmtMilhoes(r.provisao_constituida, 2)}</td>
        <td class="num"><strong>${fmtPct(r.taxa_cobertura_estagio_pct)}</strong></td>
      </tr>
    `
    )
    .join('');

  // Matriz de Migração 3x3
  const mapaMig = {};
  (ctx.mig.celulas || []).forEach((c) => {
    mapaMig[`${c.estagio_origem}_${c.estagio_destino}`] = c;
  });
  const linhasMig = [1, 2, 3]
    .map((orig) => {
      const cols = [1, 2, 3]
        .map((dest) => {
          const c = mapaMig[`${orig}_${dest}`] || { qtd_contratos: 0, saldo_atual: 0, percentual_origem: 0 };
          let cls = '';
          if (orig === dest && c.qtd_contratos > 0) cls = 'pdf-cell-stable';
          else if (orig === 1 && dest === 2 && c.qtd_contratos > 0) cls = 'pdf-cell-warn';
          else if (dest === 3 && orig < 3 && c.qtd_contratos > 0) cls = 'pdf-cell-bad';
          else if (dest < orig && c.qtd_contratos > 0) cls = 'pdf-cell-good';
          return `<td class="num ${cls}"><strong>${fmtPct(c.percentual_origem)}</strong><br><span class="pdf-sub-cell">${c.qtd_contratos} contr. · ${fmtMilhoes(c.saldo_atual, 1)}</span></td>`;
        })
        .join('');
      return `<tr><td><strong>Origem Estágio ${orig}</strong></td>${cols}</tr>`;
    })
    .join('');

  // Decomposição do AP
  const decItens = [
    {
      titulo: 'Atraso Prolongado (> 90 dias)',
      saldo: Number(ctx.dec.saldo_over90 || 0),
      pct: Number(ctx.dec.percentual_over90 || 0),
      cls: 'bar-bad',
      nota: 'Inadimplência consolidada — foco em cobrança estruturada e execução de garantias.',
    },
    {
      titulo: 'Renegociação por Estresse (Forbearance)',
      saldo: Number(ctx.dec.saldo_renegociacao || 0),
      pct: Number(ctx.dec.percentual_renegociacao || 0),
      cls: 'bar-warn',
      nota: 'Reestruturações com atraso ≤ 90d enquadradas em Estágio 3 sob Res. 4.966 / BCB 352.',
    },
    {
      titulo: 'Outros AP no Modelo (Deterioração / Perda Objetiva)',
      saldo: Number(ctx.dec.saldo_deterioracao_insolvencia ?? ctx.dec.saldo_outros_preventivos ?? 0),
      pct: Number(ctx.dec.percentual_deterioracao_insolvencia ?? ctx.dec.percentual_outros_preventivos ?? 0),
      cls: 'bar-purple',
      nota: 'Parcela residual sem atraso > 90d nem renegociação (rating 10 ou indício objetivo).',
    },
  ];

  // Tabela das 7 Modalidades com contribuição à PDD total
  const linhasOrdenadas = [...(dados.dispersao_linhas || [])].sort(
    (a, b) => Number(b.taxa_risco_linha) - Number(a.taxa_risco_linha)
  );
  const somaSaldoLinhas = linhasOrdenadas.reduce((a, l) => a + Number(l.saldo_linha), 0);
  const somaProvLinhas = linhasOrdenadas.reduce((a, l) => a + Number(l.provisao_linha), 0);
  const linhasCredHTML = linhasOrdenadas
    .map((l) => {
      const shareSaldo = pctBase(l.saldo_linha, somaSaldoLinhas);
      const shareProv = pctBase(l.provisao_linha, somaProvLinhas);
      return `
        <tr>
          <td><strong>${escapeHtml(nomeLinha(l.nome_linha))}</strong></td>
          <td>${escapeHtml(nomeGarantia(l.tipo_garantia_predominante))}</td>
          <td class="num">${fmtMilhoes(l.saldo_linha, 2)}</td>
          <td class="num">${fmtPct(shareSaldo, 1)}</td>
          <td class="num">${fmtPctSinal(l.crescimento_12m_pct, 1)}</td>
          <td class="num">${fmtPct(l.taxa_ap_linha_pct)}</td>
          <td class="num">${fmtPct(l.pd_media_pct)}</td>
          <td class="num">${fmtPct(l.lgd_medio_pct, 0)}</td>
          <td class="num">${fmtMilhoes(l.provisao_linha, 2)}</td>
          <td class="num"><strong>${fmtPct(l.taxa_risco_linha)}</strong></td>
          <td class="num">${fmtPct(shareProv, 1)}</td>
        </tr>
      `;
    })
    .join('');

  // Heatmap de safras anuais
  const mobs = [1, 3, 6, 12, 24];
  const safrasAnuais = ['Safra 2021', 'Safra 2022', 'Safra 2023', 'Safra 2024', 'Safra 2025'];
  const linhasHeatmap = safrasAnuais
    .map((nome) => {
      const cols = mobs
        .map((m) => {
          const pt = (dados.matriz_safras_anuais || []).find((d) => d.safra === nome && d.mob === m);
          if (!pt || pt.taxa_ativo_problematico == null) return '<td class="num pdf-heat-empty">--</td>';
          const pct = Number(pt.taxa_ativo_problematico) * 100;
          const cls = pct >= 8 ? 'pdf-heat-high' : pct >= 4 ? 'pdf-heat-med' : pct > 0 ? 'pdf-heat-low' : '';
          return `<td class="num ${cls}">${fmtPct(pct)}</td>`;
        })
        .join('');
      return `<tr><td><strong>${nome}</strong></td>${cols}</tr>`;
    })
    .join('');

  // Matriz bidimensional de estresse (Choques AP × 3 níveis de LGD + destaque cenário ativo)
  const lgdAtual = Math.round(Number(ctx.cap.lgd_medio_ap_pct || 46));
  const cenarioUI = opcoes.cenarioSimulador || { deltaAPPct: 1.5, lgdPct: lgdAtual };
  const choquesLista = [0.5, 1.0, 1.5, 2.5, 3.0];
  const lgdsRef = [38, lgdAtual, 65];
  const cenarioAtivoCalc = calcularCenarioEstresse(ctx.cap, Number(cenarioUI.deltaAPPct), Number(cenarioUI.lgdPct));

  const linhasEstresse = choquesLista
    .map((choque) => {
      const cBase = calcularCenarioEstresse(ctx.cap, choque, lgdAtual);
      const cForte = calcularCenarioEstresse(ctx.cap, choque, lgdsRef[0]);
      const cLimpo = calcularCenarioEstresse(ctx.cap, choque, lgdsRef[2]);
      const isAtivo = Math.abs(choque - Number(cenarioUI.deltaAPPct)) < 0.05;
      return `
        <tr class="${isAtivo ? 'pdf-row-highlight' : ''}">
          <td><strong>${fmtPP(choque, 1)}</strong>${isAtivo ? ' <span class="pdf-tag">Ativo</span>' : ''}</td>
          <td class="num">${fmtMilhoes(cBase.volumeNovoAP, 2)}</td>
          <td class="num">${fmtMilhoes(cForte.adicionalProvisao, 2)}</td>
          <td class="num"><strong>${fmtMilhoes(cBase.adicionalProvisao, 2)}</strong></td>
          <td class="num">${fmtMilhoes(cLimpo.adicionalProvisao, 2)}</td>
          <td class="num">${fmtMilhoes(cBase.sobrasProjetada, 2)} <span class="pdf-sub-cell">(${fmtPctSinal(cBase.variacaoSobrasPct, 1)})</span></td>
          <td class="num"><strong>${fmtPct(cBase.basileiaProjetada)}</strong></td>
          <td class="num">${fmtPP(cBase.folgaPP)}</td>
          <td class="num">${fmtPct(cLimpo.basileiaProjetada)}</td>
        </tr>
      `;
    })
    .join('');

  const transDelta =
    ctx.mesPre4966 && ctx.mesMarco4966
      ? Number(ctx.mesMarco4966.taxa_provisao) - Number(ctx.mesPre4966.taxa_provisao)
      : null;

  // Página 4: Posicionamento Singular & Transição
  const pagSingular1 = `
    <section class="pdf-page">
      ${cabecalhoPagina('Parte II — Estudo de Caso Singular: Sicoob Credijequitinhonha', ctx, 'Posicionamento & Transição')}

      <div class="pdf-section-title-row">
        <h2 class="pdf-h2-flush">Posicionamento Estratégico, Transição 4.966 e Benchmarking</h2>
        <span class="pdf-pill synthetic">Carteira Emulada (seed=${ctx.meta.seed_singular ?? 42}) · Âncora IF.data</span>
      </div>

      <div class="pdf-anchor-strip">
        <span class="pdf-anchor-title">Dados Públicos Observados no IF.data (Código 71243034 · ${fmtTrimestre(ctx.kpis.data_base)}):</span>
        <span>Carteira SCR: <strong>${fmtMoeda(ctx.ifCredi?.carteira_total_bacen)}</strong></span>
        <span>AP Observado: <strong>${fmtPct(pctProp(ctx.ifCredi?.percentual_ap_ifdata))}</strong></span>
        <span>Inadimplência SCR: <strong>${fmtPct(pctBase(ctx.ifCredi?.ap_over90_bacen, ctx.ifCredi?.carteira_risco_bacen))}</strong></span>
        <span>Provisão / Op. Brutas: <strong>${fmtPct(pctProp(ctx.ifCredi?.percentual_provisao_ifdata))}</strong></span>
      </div>

      <div class="pdf-kpi-grid-3">
        <div class="pdf-kpi-box">
          <div class="pdf-kpi-top"><span>Carteira Classificada</span><span class="pdf-tag">Conciliada DRE</span></div>
          <div class="pdf-kpi-val">${fmtMilhoes(ctx.kpis.carteira_ativa, 2)}</div>
          <div class="pdf-kpi-sub">Média 12M: ${fmtMilhoes(ctx.kpis.media_carteira_12m, 1)} · Ativo Ref.: ${fmtMilhoes(porte.ativo_total_brl, 1)}</div>
        </div>
        <div class="pdf-kpi-box">
          <div class="pdf-kpi-top"><span>Ativo Problemático (AP)</span><span class="pdf-tag warn">Estágio 3</span></div>
          <div class="pdf-kpi-val">${fmtPct(ctx.kpis.taxa_ativo_problematico_pct)}</div>
          <div class="pdf-kpi-sub">Saldo: ${fmtMilhoes(ctx.kpis.saldo_ativo_problematico, 2)} · Singulares IF.data: ${fmtPct(pctProp(ctx.ifSingulares?.percentual_ap_ifdata))}</div>
        </div>
        <div class="pdf-kpi-box">
          <div class="pdf-kpi-top"><span>Provisão Constituída (PDD)</span><span class="pdf-tag bad">Gap ${fmtPP(ctx.kpis.gap_cobertura_pct)}</span></div>
          <div class="pdf-kpi-val">${fmtPct(ctx.kpis.taxa_provisao_pct)}</div>
          <div class="pdf-kpi-sub">Estoque: ${fmtMilhoes(ctx.kpis.saldo_provisao_constituida, 2)} · Cob. ECL: <strong>${fmtMult(ctx.kpis.indice_cobertura_ecl, 2)}</strong></div>
        </div>
        <div class="pdf-kpi-box">
          <div class="pdf-kpi-top"><span>Custo do Crédito (CoR 12M)</span><span class="pdf-tag">Líquido 12M</span></div>
          <div class="pdf-kpi-val">${fmtPct(ctx.kpis.percentual_cor_12m)}</div>
          <div class="pdf-kpi-sub">Despesa Líq.: ${fmtMilhoes(ctx.kpis.despesa_pdd_12m, 2)} · SNCC REF: ${fmtPct(pctProp(ctx.refSNCC.custo_credito_12m_percentual))}</div>
        </div>
        <div class="pdf-kpi-box">
          <div class="pdf-kpi-top"><span>Inadimplência Over90</span><span class="pdf-tag warn">${fmtPct(ctx.kpis.percentual_over90_no_ap_pct)} do AP</span></div>
          <div class="pdf-kpi-val">${fmtPct(ctx.kpis.taxa_inadimplencia_over90_pct)}</div>
          <div class="pdf-kpi-sub">Saldo &gt;90d: ${fmtMilhoes(ctx.kpis.saldo_over90, 2)} sobre carteira ativa</div>
        </div>
        <div class="pdf-kpi-box">
          <div class="pdf-kpi-top"><span>Índice de Basileia</span><span class="pdf-tag ok">Ref. PRS5 ${fmtPct(ctx.cap.referencia_capital_pct, 0)}</span></div>
          <div class="pdf-kpi-val">${fmtPct(ctx.cap.indice_capital_atual_pct)}</div>
          <div class="pdf-kpi-sub">PR ${fmtMilhoes(ctx.cap.patrimonio_referencia, 1)} / RWA ${fmtMilhoes(ctx.cap.rwa_total, 1)} · Folga ${fmtPP(ctx.ponte.margem_solvencia_pp)}</div>
        </div>
      </div>

      <div class="pdf-callout-pair">
        <div class="pdf-callout">
          <strong>Transição Normativa (dez/24 → jan/25):</strong>
          Na carteira emulada, a provisão saltou de <strong>${fmtPct(ctx.mesPre4966?.taxa_provisao)}</strong> para <strong>${fmtPct(ctx.mesMarco4966?.taxa_provisao)}</strong> (${fmtPP(transDelta)}). Pela Res. CMN nº 5.199, o ajuste elegível de abertura tem reintegração prudencial escalonada ao PR: <strong>75% (2025) → 50% (2026) → 25% (2027) → 0% (2028)</strong>.
        </div>
        <div class="pdf-callout warn">
          <strong>Inflexão Histórica no Cenário (${fmtMesAno(ctx.mesCruzamento?.data_fechamento)}):</strong>
          A taxa de provisão cruzou abaixo da taxa de AP (gap de <strong>${fmtPP(ctx.mesCruzamento?.gap_cobertura)}</strong>), refletindo provisão ponderada pelo LGD efetivo e destacando a importância da colateralização real para conter volatilidade na DRE.
        </div>
      </div>

      ${
        opcoes.incluirGraficos
          ? `
        <div class="pdf-grid-68-32">
          <div class="pdf-chart-box">
            <h3 class="pdf-h3">Evolução Histórica: AP vs. Provisão vs. Mercado (2020–2026)</h3>
            <p class="pdf-chart-cap">Série mensal emulada comparada ao SNCC mensal (REF) e observações trimestrais da Credijequitinhonha no IF.data.</p>
            <img class="pdf-chart-img" src="${imgHist}" alt="Evolução histórica AP e provisão">
          </div>
          <div class="pdf-chart-box">
            <h3 class="pdf-h3">Régua de Cobertura ECL</h3>
            <p class="pdf-chart-cap">Provisão / Perda Esperada (${fmtMesAno(ctx.kpis.data_base)}).</p>
            <img class="pdf-chart-img" src="${imgRegua}" alt="Régua de cobertura ECL">
          </div>
        </div>
      `
          : ''
      }

      ${
        opcoes.incluirTabelasCompletas
          ? `
        <div class="pdf-block pdf-mt-sm">
          <h3 class="pdf-h3">Síntese Histórica em Marcos Anuais e Regulatórios — Carteira Emulada</h3>
          <table class="pdf-table pdf-table-compact">
            <thead>
              <tr>
                <th>Competência</th>
                <th>Regime Normativo</th>
                <th class="num">Carteira Ativa</th>
                <th class="num">Taxa AP</th>
                <th class="num">Taxa Provisão</th>
                <th class="num">Gap (Prov−AP)</th>
                <th class="num">CoR 12M</th>
              </tr>
            </thead>
            <tbody>${linhasSerieResumo}</tbody>
          </table>
        </div>
      `
          : ''
      }
    </section>
  `;

  // Página 5: Anatomia ECL, Estágios, Decomposição do AP e Matriz de Migração
  const pagSingular2 = `
    <section class="pdf-page">
      ${cabecalhoPagina('Parte II — Anatomia ECL, Estágios 1–3 e Dinâmica de Migração', ctx, 'Estágios & Roll-Rate')}

      <div class="pdf-section-title-row">
        <h2 class="pdf-h2-flush">Anatomia da Perda Esperada (ECL) e Fluxo de Migração Mensal</h2>
        <span class="pdf-pill synthetic">Motor Determinístico Res. 4.966</span>
      </div>

      <div class="pdf-grid-58-42">
        ${
          opcoes.incluirGraficos
            ? `
          <div class="pdf-chart-box">
            <h3 class="pdf-h3">Evolução Mensal da Carteira por Estágios (R$ Milhões)</h3>
            <p class="pdf-chart-cap">Composição histórica de saldos em Estágio 1 (12M), Estágio 2 (SICR) e Estágio 3 (AP).</p>
            <img class="pdf-chart-img" src="${imgEstagios}" alt="Evolução da carteira por estágios">
          </div>
        `
            : ''
        }

        <div class="pdf-panel-card">
          <h3 class="pdf-h3">Decomposição do Estágio 3 — Ativo Problemático</h3>
          <p class="pdf-chart-cap">Total em AP: <strong>${fmtMoeda(ctx.dec.total_ativo_problematico)}</strong> (${fmtPct(ctx.kpis.taxa_ativo_problematico_pct)} da carteira).</p>
          <div class="pdf-bars-stack">
            ${decItens
              .map(
                (item) => `
              <div class="pdf-hbar-item">
                <div class="pdf-hbar-top">
                  <strong>${escapeHtml(item.titulo)}</strong>
                  <span>${fmtMilhoes(item.saldo, 2)} (<strong>${fmtPct(item.pct)}</strong>)</span>
                </div>
                <div class="pdf-hbar-track">
                  <div class="pdf-hbar-fill ${item.cls}" style="width:${Math.max(item.pct, 2)}%"></div>
                </div>
                <div class="pdf-hbar-note">${escapeHtml(item.nota)}</div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      </div>

      <div class="pdf-block pdf-mt-md">
        <h3 class="pdf-h3">Parâmetros Quantitativos de Perda Esperada por Estágio (ECL = EAD × PD × LGD · ${fmtMesAno(ctx.kpis.data_base)})</h3>
        <table class="pdf-table pdf-table-compact">
          <thead>
            <tr>
              <th>Estágio Contábil</th>
              <th class="num">Contratos</th>
              <th class="num">Saldo Devedor (EAD)</th>
              <th class="num">Share Carteira</th>
              <th class="num">PD Média Pond.</th>
              <th class="num">LGD Médio Pond.</th>
              <th class="num">Provisão PDD</th>
              <th class="num">Cobertura / Saldo</th>
            </tr>
          </thead>
          <tbody>
            ${linhasECL}
            <tr class="pdf-row-total">
              <td><strong>Total / Média Ponderada da Carteira</strong></td>
              <td class="num"><strong>${fmtInt(totalContratos)}</strong></td>
              <td class="num"><strong>${fmtMilhoes(totalSaldo, 2)}</strong></td>
              <td class="num"><strong>100,00%</strong></td>
              <td class="num"><strong>${fmtPct(pdPond)}</strong></td>
              <td class="num"><strong>${fmtPct(lgdPond)}</strong></td>
              <td class="num"><strong>${fmtMilhoes(totalProv, 2)}</strong></td>
              <td class="num"><strong>${fmtPct(cobTotal)}</strong></td>
            </tr>
          </tbody>
        </table>
        <p class="pdf-footnote-inline">
          ECL total estimada no fechamento: ${fmtMoeda(totalECL)} vs. provisão constituída de ${fmtMoeda(totalProv)} (razão ${fmtMult(ctx.kpis.indice_cobertura_ecl, 2)}).
        </p>
      </div>

      <div class="pdf-block pdf-mt-md">
        <div class="pdf-section-title-row">
          <h3 class="pdf-h3">Matriz de Migração entre Estágios — Roll-Rate (${fmtMesAno(ctx.mig.data_origem)} → ${fmtMesAno(ctx.mig.data_destino)})</h3>
          <span class="pdf-tag">Contratos presentes nos dois fechamentos</span>
        </div>
        <div class="pdf-mig-pills">
          <span class="pdf-mig-chip">Estáveis: <strong>${fmtInt(ctx.mig.resumo?.estavel_contratos)}</strong> (${fmtMilhoes(ctx.mig.resumo?.estavel_saldo, 2)})</span>
          <span class="pdf-mig-chip warn">Deterioração S1→S2: <strong>${fmtInt(ctx.mig.resumo?.deterioracao_sicr_contratos)}</strong> (${fmtMilhoes(ctx.mig.resumo?.deterioracao_sicr_saldo, 2)})</span>
          <span class="pdf-mig-chip bad">Novos Defaults →S3: <strong>${fmtInt(ctx.mig.resumo?.default_novo_contratos)}</strong> (${fmtMilhoes(ctx.mig.resumo?.default_novo_saldo, 2)})</span>
          <span class="pdf-mig-chip ok">Retornos S2→S1: <strong>${fmtInt(ctx.mig.resumo?.cura_contratos)}</strong> (${fmtMilhoes(ctx.mig.resumo?.cura_saldo, 2)})</span>
        </div>
        <table class="pdf-table pdf-table-compact pdf-mt-xs">
          <thead>
            <tr>
              <th>Origem → Destino</th>
              <th class="num">Estágio 1 (12M)</th>
              <th class="num">Estágio 2 (SICR)</th>
              <th class="num">Estágio 3 (AP)</th>
            </tr>
          </thead>
          <tbody>${linhasMig}</tbody>
        </table>
        <p class="pdf-footnote-inline">
          Observação normativa: O retorno de contratos do Estágio 2 ao Estágio 1 reflete melhora mensal dos parâmetros simulados e não substitui a verificação formal de período de cura prevista na Res. BCB nº 352.
        </p>
      </div>
    </section>
  `;

  // Página 6: Portfólio por Modalidade, Concentração Setorial & Garantias
  const pagSingular3 = `
    <section class="pdf-page">
      ${cabecalhoPagina('Parte II — Portfólio por Linha de Crédito, Concentração e Garantias', ctx, 'Portfólio & LGD')}

      <div class="pdf-section-title-row">
        <h2 class="pdf-h2-flush">Matriz de Quadrantes, Modalidades de Crédito e Mitigadores (LGD)</h2>
        <span class="pdf-pill synthetic">Portfólio Emulado · 7 Modalidades</span>
      </div>

      ${
        opcoes.incluirGraficos
          ? `
        <div class="pdf-chart-box pdf-chart-wide">
          <h3 class="pdf-h3">Mapa de Quadrantes: Crescimento de Saldo 12M (%) × Taxa de Provisão Requerida (%)</h3>
          <p class="pdf-chart-cap">Tamanho da bolha proporcional ao saldo ativo; cor indica garantia predominante. Modalidades rotuladas diretamente para leitura offline.</p>
          <img class="pdf-chart-img" src="${imgLinhas}" alt="Dispersão crescimento vs risco por linha de crédito">
        </div>
      `
          : ''
      }

      <div class="pdf-block pdf-mt-sm">
        <h3 class="pdf-h3">Detalhamento Quantitativo das 7 Modalidades (Ordenado por Taxa de Provisão)</h3>
        <table class="pdf-table pdf-table-micro">
          <thead>
            <tr>
              <th>Modalidade / Linha</th>
              <th>Garantia</th>
              <th class="num">Saldo Ativo</th>
              <th class="num">Share</th>
              <th class="num">Cresc. 12M</th>
              <th class="num">Taxa AP</th>
              <th class="num">PD Méd.</th>
              <th class="num">LGD</th>
              <th class="num">Provisão</th>
              <th class="num">Prov. (%)</th>
              <th class="num">Contrib. PDD</th>
            </tr>
          </thead>
          <tbody>
            ${linhasCredHTML}
            <tr class="pdf-row-total">
              <td colspan="2"><strong>Total Consolidado das 7 Modalidades</strong></td>
              <td class="num"><strong>${fmtMilhoes(somaSaldoLinhas, 2)}</strong></td>
              <td class="num"><strong>100,0%</strong></td>
              <td class="num">--</td>
              <td class="num"><strong>${fmtPct(ctx.kpis.taxa_ativo_problematico_pct)}</strong></td>
              <td class="num"><strong>${fmtPct(pdPond)}</strong></td>
              <td class="num"><strong>${fmtPct(lgdPond, 0)}</strong></td>
              <td class="num"><strong>${fmtMilhoes(somaProvLinhas, 2)}</strong></td>
              <td class="num"><strong>${fmtPct(ctx.kpis.taxa_provisao_pct)}</strong></td>
              <td class="num"><strong>100,0%</strong></td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="pdf-grid-2 pdf-mt-md">
        <div class="pdf-panel-card">
          <h3 class="pdf-h3">Distribuição Setorial de Calibração (Vale do Jequitinhonha)</h3>
          <div class="pdf-bars-stack">
            ${[
              { label: 'Comercial e Capital de Giro PJ', val: setorial.comercial_capital_giro, cls: 'bar-blue' },
              { label: 'Rural e Agroindustrial (PF + PJ)', val: setorial.agropecuario, cls: 'bar-ok' },
              { label: 'Consumo Pessoa Física', val: setorial.consumo_pessoa_fisica, cls: 'bar-warn' },
              { label: 'Financiamento Habitacional', val: setorial.financiamento_habitacional, cls: 'bar-purple' },
            ]
              .map(
                (i) => `
              <div class="pdf-hbar-item compact">
                <div class="pdf-hbar-top"><span>${i.label}</span><strong>${fmtPct(i.val, 1)}</strong></div>
                <div class="pdf-hbar-track"><div class="pdf-hbar-fill ${i.cls}" style="width:${Math.max(Number(i.val || 0), 0)}%"></div></div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="pdf-panel-card">
          <h3 class="pdf-h3">Estrutura de Garantias Predominantes (Ancoragem de LGD)</h3>
          <div class="pdf-bars-stack">
            ${[
              { label: 'Alienação Fiduciária e Penhor Agrícola (LGD 38%–42%)', val: garantias.alienacao_fiduciaria_e_penhor_agricola, cls: 'bar-ok' },
              { label: 'Fidejussória / Aval de Terceiros (LGD 50%)', val: garantias.fidejussoria_aval, cls: 'bar-blue' },
              { label: 'Sem Garantia Real / Limpa (LGD 65%)', val: garantias.limpa_sem_garantia_real, cls: 'bar-bad' },
            ]
              .map(
                (i) => `
              <div class="pdf-hbar-item compact">
                <div class="pdf-hbar-top"><span>${i.label}</span><strong>${fmtPct(i.val, 1)}</strong></div>
                <div class="pdf-hbar-track"><div class="pdf-hbar-fill ${i.cls}" style="width:${Math.max(Number(i.val || 0), 0)}%"></div></div>
              </div>
            `
              )
              .join('')}
          </div>
          <p class="pdf-footnote-inline pdf-mt-xs">
            Empréstimo Pessoal PF e Cartões (sem colateral real, LGD 65%) exige taxa de provisão de <strong>${fmtPct(linhasOrdenadas[0]?.taxa_risco_linha)}</strong>, quase 3x a taxa do Crédito Rural Custeio com Penhor Agrícola (${fmtPct(linhasOrdenadas.at(-1)?.taxa_risco_linha)}).
          </p>
        </div>
      </div>
    </section>
  `;

  // Página 7: Safras (Vintages), Ponte DRE-Capital e Matriz Completa de Estresse
  const pagSingular4 = `
    <section class="pdf-page">
      ${cabecalhoPagina('Parte II — Safras (Vintages), Ponte DRE-Capital e Matriz de Estresse', ctx, 'Safras & Capital')}

      <div class="pdf-section-title-row">
        <h2 class="pdf-h2-flush">Maturação de Safras (MOB), Ponte DRE-Capital e Sensibilidade What-If</h2>
        <span class="pdf-pill synthetic">Estresse de Capital · RWA Fixo</span>
      </div>

      <div class="pdf-grid-52-48">
        ${
          opcoes.incluirGraficos
            ? `
          <div class="pdf-chart-box">
            <h3 class="pdf-h3">Curvas de Safra Anuais — AP por Idade da Operação (MOB)</h3>
            <p class="pdf-chart-cap">Evolução do percentual de Ativo Problemático em 1, 3, 6, 12 e 24 meses pós-originação.</p>
            <img class="pdf-chart-img" src="${imgVintages}" alt="Curvas de safra por MOB">
          </div>
        `
            : ''
        }

        <div class="pdf-panel-card">
          <h3 class="pdf-h3">Heatmap de Safras Anuais (Taxa de AP por MOB)</h3>
          <p class="pdf-chart-cap">Inclinações entre MOB 1 e MOB 6 sinalizam pressão na originação; após MOB 12 há maturação.</p>
          <table class="pdf-table pdf-table-compact pdf-mt-xs">
            <thead>
              <tr>
                <th>Safra</th>
                <th class="num">MOB 1</th>
                <th class="num">MOB 3</th>
                <th class="num">MOB 6</th>
                <th class="num">MOB 12</th>
                <th class="num">MOB 24</th>
              </tr>
            </thead>
            <tbody>${linhasHeatmap}</tbody>
          </table>
        </div>
      </div>

      <div class="pdf-block pdf-mt-md">
        <h3 class="pdf-h3">Ponte Econômico-Financeira 12M (DRE Emulada → Sobras → Patrimônio de Referência)</h3>
        <div class="pdf-ponte-strip">
          <div class="pdf-ponte-box">
            <span>Despesa Bruta PDD 12M</span>
            <strong class="txt-bad">-${fmtMilhoes(ctx.ponte.despesa_bruta_pdd_12m, 2)}</strong>
            <small>Constituição bruta DRE</small>
          </div>
          <div class="pdf-ponte-box">
            <span>Recuperações 12M</span>
            <strong class="txt-ok">+${fmtMilhoes(ctx.ponte.recuperacao_credito_12m, 2)}</strong>
            <small>Créditos recuperados</small>
          </div>
          <div class="pdf-ponte-box">
            <span>Despesa Líquida (CoR)</span>
            <strong class="txt-warn">-${fmtMilhoes(ctx.ponte.despesa_liquida_pdd_12m, 2)}</strong>
            <small>CoR 12M: ${fmtPct(ctx.kpis.percentual_cor_12m)}</small>
          </div>
          <div class="pdf-ponte-box">
            <span>Sobras Líquidas 12M</span>
            <strong class="txt-ok">${fmtMilhoes(ctx.ponte.sobras_liquidas_12m, 2)}</strong>
            <small>Mês atual: ${fmtMilhoes(ctx.ponte.sobras_mes_atual, 2)}</small>
          </div>
          <div class="pdf-ponte-box">
            <span>Patrimônio Ref. (PR)</span>
            <strong>${fmtMilhoes(ctx.ponte.patrimonio_referencia, 2)}</strong>
            <small>Basileia ${fmtPct(ctx.ponte.indice_basileia_pct)} (RWA ${fmtMilhoes(ctx.ponte.rwa_total, 1)})</small>
          </div>
        </div>
      </div>

      <div class="pdf-block pdf-mt-md">
        <div class="pdf-section-title-row">
          <h3 class="pdf-h3">Matriz Bidimensional de Sensibilidade de Capital (Choque +ΔAP × Severidade LGD)</h3>
          <span class="pdf-tag">Cenário ativo no painel: +${fmtNum(cenarioUI.deltaAPPct, 1)} p.p. · LGD ${fmtNum(cenarioUI.lgdPct, 0)}%</span>
        </div>
        <p class="pdf-lead">
          Provisão incremental desconta a taxa média já constituída fora de AP (${fmtPct(pctProp(ctx.cap.taxa_provisao_sem_ap))}) e deduz integralmente das Sobras 12M e do PR mantendo o RWA total fixo (${fmtMilhoes(ctx.cap.rwa_total, 2)}).
        </p>
        <table class="pdf-table pdf-table-micro">
          <thead>
            <tr>
              <th>Choque (+ΔAP)</th>
              <th class="num">Novo AP (R$)</th>
              <th class="num">ΔPDD (LGD 38%)</th>
              <th class="num">ΔPDD (LGD ${lgdAtual}%)</th>
              <th class="num">ΔPDD (LGD 65%)</th>
              <th class="num">Sobras 12M (LGD ${lgdAtual}%)</th>
              <th class="num">Basileia (LGD ${lgdAtual}%)</th>
              <th class="num">Folga PRS5</th>
              <th class="num">Basileia (LGD 65%)</th>
            </tr>
          </thead>
          <tbody>${linhasEstresse}</tbody>
        </table>
        <div class="pdf-callout pdf-mt-xs">
          <strong>Leitura do Cenário Selecionado no Simulador (+${fmtNum(cenarioUI.deltaAPPct, 1)} p.p. · LGD ${fmtNum(cenarioUI.lgdPct, 0)}%):</strong>
          Adiciona <strong>${fmtMoeda(cenarioAtivoCalc.volumeNovoAP)}</strong> em AP e exige <strong>+${fmtMoeda(cenarioAtivoCalc.adicionalProvisao)}</strong> de PDD incremental, reduzindo as Sobras 12M para <strong>${fmtMoeda(cenarioAtivoCalc.sobrasProjetada)}</strong> (${fmtPctSinal(cenarioAtivoCalc.variacaoSobrasPct, 1)}) e levando o Índice de Basileia ilustrativo de ${fmtPct(ctx.cap.indice_capital_atual_pct)} para <strong>${fmtPct(cenarioAtivoCalc.basileiaProjetada)}</strong> (folga de ${fmtPP(cenarioAtivoCalc.folgaPP)} sobre a referência de ${fmtPct(ctx.cap.referencia_capital_pct)}).
        </div>
      </div>
    </section>
  `;

  return pagSingular1 + pagSingular2 + pagSingular3 + pagSingular4;
}

function construirSecaoGovernancaEAuditoria(ctx, opcoes) {
  const incluirMatriz = opcoes.incluirGovernanca && (opcoes.escopo === 'completo' || opcoes.escopo === 'singular' || opcoes.escopo === 'matriz');
  const incluirGlossario = opcoes.incluirGovernanca && opcoes.escopo !== 'briefing' && opcoes.escopo !== 'matriz';

  const cardsCLevel = [
    {
      papel: 'CEO / Diretor-Presidente',
      titulo: 'Alocação de Capital, Sobras e Governança',
      acoes: [
        `Preservação das Sobras 12M (${fmtMoeda(ctx.ponte.sobras_liquidas_12m)}): vincular orçamento de expansão de crédito à retenção mínima para o Fundo de Reserva.`,
        'Endereçar em Conselho como a mudança de definição de AP e de baixa a prejuízo (jan/25) afeta a comparabilidade temporal das séries.',
        'Conciliar liderança regional no Vale do Jequitinhonha com crescimento de RWA compatível com geração orgânica de capital.',
      ],
    },
    {
      papel: 'CRO / Diretor de Riscos',
      titulo: 'Contenção de Estágio 2 (SICR) e Calibração PD / LGD',
      acoes: [
        `Barreira ao Estágio 2: acompanhar os ${ctx.est2.qtd_contratos ?? 0} contratos em SICR (${fmtMoeda(ctx.est2.saldo_devedor)}) com alertas precoces de queda de rating (≥ 2 níveis).`,
        'Governança de cura e forbearance: aplicar critérios estritos da Res. BCB nº 352 em reestruturações sem mascarar perda esperada.',
        `Refinamento de LGD: documentar recuperação efetiva de alienação fiduciária e penhor agrícola para sustentar LGD auditável (~${fmtPct(ctx.cap.lgd_medio_ap_pct)}).`,
      ],
    },
    {
      papel: 'CFO / Diretor Financeiro',
      titulo: 'Gestão do CoR, Ponte DRE-Capital e Res. CMN 5.199',
      acoes: [
        `Controle do CoR 12M (${fmtPct(ctx.kpis.percentual_cor_12m)}): monitorar despesa bruta de PDD (${fmtMoeda(ctx.ponte.despesa_bruta_pdd_12m)}) frente à meta de recuperações (${fmtMoeda(ctx.ponte.recuperacao_credito_12m)}).`,
        'Segregar contabilmente o ajuste inicial de patrimônio líquido da reintegração prudencial temporária ao PR prevista na Res. CMN nº 5.199.',
        'Acompanhar sensibilidade de capital na matriz de choques de AP e LGD antes da definição de destinação de sobras.',
      ],
    },
    {
      papel: 'CCO / Diretor Comercial',
      titulo: 'Precificação Ajustada ao Risco e Força-Tarefa Over90',
      acoes: [
        `Foco no Over90 (${fmtMoeda(ctx.kpis.saldo_over90)}): estruturar frente dedicada sobre os ${fmtPct(ctx.kpis.percentual_over90_no_ap_pct)} do AP em atraso superior a 90 dias.`,
        'Mix orientado por quadrante: priorizar modalidades com colateral real (alienação fiduciária/penhor) e reprecificar linhas sem garantia (LGD 65%).',
        'Capacitar gerentes de relacionamento para detectar estresse de fluxo de caixa no ciclo produtivo antes da migração ao Estágio 2.',
      ],
    },
  ];

  const blocoMatriz = incluirMatriz
    ? `
      <div class="pdf-block">
        <div class="pdf-section-title-row">
          <h2 class="pdf-h2-flush">Matriz de Decisão Executiva por Papel C-Level</h2>
          <span class="pdf-pill synthetic">Parametrizada pela Carteira Emulada</span>
        </div>
        <div class="pdf-grid-2">
          ${cardsCLevel
            .map(
              (c) => `
            <div class="pdf-role-card">
              <div class="pdf-role-badge">${escapeHtml(c.papel)}</div>
              <h4>${escapeHtml(c.titulo)}</h4>
              <ul>${c.acoes.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}</ul>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `
    : '';

  const blocoGlossario = incluirGlossario
    ? `
      <div class="pdf-block pdf-mt-md">
        <h2 class="pdf-h2">Referência Normativa Condensada (Res. CMN 4.966 · BCB 352 · CMN 5.199)</h2>
        <div class="pdf-glossary-grid">
          <div class="pdf-gloss-item"><strong>Ativo Problemático (AP):</strong> Operações com atraso &gt; 90 dias, renegociações por estresse financeiro (forbearance) ou enquadramento em Estágio 3 por perda objetiva. Todo contrato em Estágio 3 é AP.</div>
          <div class="pdf-gloss-item"><strong>Perda Esperada (ECL):</strong> Substitui os níveis AA–H da Res. 2.682 pela estimativa prospectiva EAD × PD × LGD (12 meses no Estágio 1; vida útil remanescente nos Estágios 2 e 3).</div>
          <div class="pdf-gloss-item"><strong>Critérios SICR (Estágio 2):</strong> Atraso de 31 a 90 dias, rebaixamento ≥ 2 níveis de rating comportamental ou aumento de PD ≥ 2,5x desde a concessão.</div>
          <div class="pdf-gloss-item"><strong>Res. BCB nº 352 e Res. CMN nº 5.199:</strong> BCB 352 define pisos operacionais e regras de cura; CMN 5.199 escalona a reintegração ao PR do ajuste elegível (75% em 2025, 50% em 2026, 25% em 2027, 0% em 2028).</div>
          <div class="pdf-gloss-item"><strong>Cost of Risk (CoR 12M):</strong> Despesa líquida de provisão acumulada em 12 meses dividida pela carteira classificada média do período.</div>
          <div class="pdf-gloss-item"><strong>Roll-Rate e MOB:</strong> Roll-Rate mede migração mensal entre Estágios 1, 2 e 3; MOB (Month on Book) mede a maturação do AP por idade da safra (1 a 24 meses).</div>
        </div>
      </div>
    `
    : '';

  const blocoAuditoria = `
    <div class="pdf-audit-box pdf-mt-md">
      <h3 class="pdf-h3">Trilha de Auditoria, Linhagem de Fontes e Limites Metodológicos</h3>
      <div class="pdf-audit-grid">
        <div><strong>Data de Corte Oficial:</strong> ${escapeHtml(ctx.meta.data_corte_analise)} (IF.data ${fmtTrimestre(ctx.meta.competencia_ifdata)} · REF ${fmtMesAno(ctx.meta.competencia_ref)})</div>
        <div><strong>Geração do Dataset:</strong> ${escapeHtml(ctx.meta.data_geracao)} · Versão de Contrato v${ctx.meta.versao_dados}</div>
        <div><strong>Simulação Singular:</strong> Determinística (seed=${ctx.meta.seed_singular ?? 42} · ${ctx.meta.total_competencias ?? 78} competências · ${ctx.meta.data_inicio} a ${ctx.meta.competencia_mais_recente})</div>
        <div><strong>Referência Pública Singular:</strong> BCB IF.data, código ${ctx.meta.instituicao_singular?.codigo_bcb || '71243034'} (relatórios 2 e 16)</div>
      </div>
      <div class="pdf-audit-hash">
        <strong>SHA-256 do Anexo Estatístico REF (${escapeHtml(ctx.estudo.fonte || 'REF BCB')}):</strong>
        <code>${escapeHtml(ctx.estudo.sha256_anexo || '--')}</code>
      </div>
      <p class="pdf-footnote-inline pdf-mt-xs">
        <strong>Limites Conhecidos:</strong> (1) No panorama nacional, o SNCC do REF inclui bancos cooperativos, confederações e centrais, enquanto o recorte Cooperativas Singulares do IF.data agrega apenas singulares B3S. (2) Contratos individuais, estágios, migrações, safras e DRE da Visão 2 são emulados para exercício analítico e não substituem posição contábil auditada da instituição. (3) A matriz de sensibilidade mantém o RWA total fixo e não modela créditos tributários diferidos.
      </p>
      <div class="pdf-colophon">
        <span>© 2026 Radar 4966 · Apache License 2.0 · Projetado e desenvolvido por Alexsander Lopes Camargos</span>
        <span>github.com/alexcamargos/radar_4966</span>
      </div>
    </div>
  `;

  return `
    <section class="pdf-page ${opcoes.escopo === 'briefing' || opcoes.escopo === 'matriz' ? 'pdf-page-first' : ''}">
      ${cabecalhoPagina('Parte III — Governança Executiva, Glossário e Auditoria de Dados', ctx, 'Governança & Auditoria')}
      ${blocoMatriz}
      ${blocoGlossario}
      ${blocoAuditoria}
    </section>
  `;
}

// ============================================================================
// Orquestração Pública (Síncrona para Ctrl+P e Assíncrona para Botão Exportar)
// ============================================================================

/**
 * Monta o HTML completo do dossiê PDF no container #pdf-report-root.
 * @param {object} dados Dataset compilado de dashboard_data.json.
 * @param {object} opcoes Opções de escopo e blocos do relatório.
 * @returns {HTMLElement|null} Container preenchido.
 */
export function montarDossiePDFSincrono(dados, opcoes = {}) {
  const root = document.getElementById('pdf-report-root');
  if (!root || !dados) return null;

  const cfg = {
    escopo: opcoes.escopo || 'completo',
    incluirGraficos: opcoes.incluirGraficos !== false,
    incluirTabelasCompletas: opcoes.incluirTabelasCompletas !== false,
    incluirGovernanca: opcoes.incluirGovernanca !== false,
    cenarioSimulador: opcoes.cenarioSimulador || null,
  };

  const ctx = extrairContextoAnalitico(dados);
  const partes = [];

  if (cfg.escopo === 'briefing') {
    partes.push(construirCapaESumario(ctx, cfg));
    partes.push(construirSecaoGovernancaEAuditoria(ctx, { ...cfg, incluirGovernanca: false }));
  } else if (cfg.escopo === 'matriz') {
    partes.push(construirSecaoGovernancaEAuditoria(ctx, { ...cfg, incluirGovernanca: true }));
  } else {
    partes.push(construirCapaESumario(ctx, cfg));
    if (cfg.escopo === 'completo' || cfg.escopo === 'macro') {
      partes.push(construirSecoesMacro(dados, ctx, cfg));
    }
    if (cfg.escopo === 'completo' || cfg.escopo === 'singular') {
      partes.push(construirSecoesSingular(dados, ctx, cfg));
    }
    partes.push(construirSecaoGovernancaEAuditoria(ctx, cfg));
  }

  root.innerHTML = partes.join('\n');
  document.body.classList.add('printing-dossier');
  return root;
}

/**
 * Gera o dossiê PDF, aguarda a decodificação de todas as imagens PNG e aciona window.print().
 * @param {object} dados Dataset compilado de dashboard_data.json.
 * @param {object} opcoes Opções selecionadas pelo usuário.
 */
export async function exportarDossiePDF(dados, opcoes = {}) {
  const root = montarDossiePDFSincrono(dados, opcoes);
  if (!root) return;

  const imgs = [...root.querySelectorAll('img')];
  await Promise.all(
    imgs.map((img) =>
      typeof img.decode === 'function'
        ? img.decode().catch(() => {})
        : Promise.resolve()
    )
  );

  // Pequeno respiro de frame para garantir pintura das imagens decodificadas
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  window.print();
}

/**
 * Limpa o container de impressão após o fechamento da janela de impressão.
 */
export function limparDossiePDF() {
  document.body.classList.remove('printing-dossier');
  const root = document.getElementById('pdf-report-root');
  if (root) root.replaceChildren();
}
