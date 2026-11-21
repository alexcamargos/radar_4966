# Guia Funcional e de Interface do Painel Executivo (Dashboard C-Level)

O painel do **Radar 4966** reside em [dashboard/](../dashboard/) e foi construído estritamente em **HTML5 semântico**, **CSS3 puro** e **JavaScript Vanilla (ES Modules)** com **Chart.js**, sem frameworks de compilação (React, Vue, Angular ou Tailwind) e sem servidor de backend em tempo de execução. Todo o estado analítico é hidratado assincronamente a partir de [dashboard/data/dashboard_data.json](../dashboard/data/dashboard_data.json).

---

## 1. Arquitetura de Frontend e Padrões de UX

| Componente | Arquivo | Características Implementadas |
| :--- | :--- | :--- |
| **Estrutura Semântica** | [dashboard/index.html](../dashboard/index.html) | Landmarks ARIA (`role="tablist"`, `role="tabpanel"`, `role="dialog"`), duas visões macro/singular, três abas analíticas e três modais executivos. |
| **Design System** | [dashboard/styles.css](../dashboard/styles.css) | Variáveis CSS (`--bg-card`, `--color-primary`, `--color-success`, `--color-warning`, `--color-danger`), alternância nativa de **Tema Escuro** (`data-theme="dark"`) e **Tema Claro** (`data-theme="light"`), layouts responsivos em CSS Grid e regras dedicadas `@media print`. |
| **Motor Interativo** | [dashboard/app.js](../dashboard/app.js) | Formatação 100% pt-BR via `Intl.NumberFormat`, gerenciamento de 11 instâncias Chart.js com re-renderização por tema, filtros dinâmicos no cliente, *focus trap* por teclado (`Tab` / `Shift+Tab` / `Escape`) nos modais e simulador What-If instantâneo. |
| **Impressão e PDF** | [dashboard/app.js](../dashboard/app.js) | Listeners `beforeprint` e `afterprint` alternam automaticamente para o tema claro na impressão de relatório completo ou de modais isolados (`body.printing-modal`), restaurando o tema original após a exportação. |

---

## 2. Navegação de Alto Nível

### Cabeçalho Executivo e Ações Rápidas

O cabeçalho se adapta automaticamente ao escopo selecionado (exibindo `Carteira SNCC` na Visão 1 ou `Carteira Conciliada` e `Basileia` na Visão 2) e oferece cinco ações globais:

1. **Briefing:** Abre o modal de síntese executiva em 4 blocos (AP vs. SNCC, cobertura ECL e transição BCB 352, solvência/sobras 12M e encaminhamentos prioritários), com botão de impressão PDF isolada.
2. **Matriz C-Level:** Abre a matriz prescritiva parametrizada com métricas correntes para quatro papéis (**CEO**, **CRO**, **CFO** e **CCO**), também com impressão PDF isolada.
3. **Glossário:** Referência rápida para conselheiros cobrindo Ativo Problemático, Perda Esperada (ECL) vs. Res. 2.682, Estágios 1-3, Res. BCB nº 352, CoR 12M, Matriz de Migração (*Roll-Rate*) e MOB.
4. **Tema Claro / Escuro:** Alterna toda a interface e recria os gráficos Chart.js com contraste adequado para tela ou projeção em sala de conselho.
5. **Exportar PDF:** Aciona a impressão formatada do relatório executivo.

---

## 3. Visão 1: Panorama Sistêmico Nacional (SFN, Grandes Bancos e SNCC)

Projetada para contextualizar o ambiente macroprudencial brasileiro com séries do Banco Central (IF.data e REF, `2020` a `06/2026`):

* **Grid 3x2 de KPIs Macroprudenciais:** Carteira SFN Total, Carteira SNCC (com share no SFN e expansão em 5 anos), Ativo Problemático SFN vs. SNCC (com spread em p.p.), Inadimplência Over90, Provisão Constituída (PDD) e Custo do Crédito / Cobertura ECL (REF).
* **Evolução Histórica IF.data (`chart-macro-historico`):** Série trimestral comparando AP (%) e Provisão (%) entre SFN Total, SNCC Consolidado e Cooperativas Singulares.
* **Custo do Crédito 12M e Cobertura ECL (`chart-macro-ref`):** Gráfico combinado (barras + linhas em eixo secundário) confrontando CoR 12M (% a.a.) e Índice de Cobertura Provisão/ECL (x) no SNCC e no SFN.
* **Deep Dive Regulatório — *"A 4.966 é a culpada?"* (`chart-quebra-4966-sncc`):**
  * Série mensal oficial do AP do SNCC (`dez/22` a `jun/26`, 43 pontos) com marcação visual da quebra metodológica em `jan/25` (`5,92%`) e destaques nos marcos `dez/22` (`4,07%`), `dez/23` (`5,16%`), `dez/24` (`6,22%`), `jun/25` (`7,30%`) e `jun/26` (`8,34%`).
  * Três cards de benchmark de Custo de Provisão 12M (REF out/2026): `4,20%` até `dez/24` (Res. 2.682), `3,50%` até `dez/25` (Transição 4.966) e `4,20%` até `jun/26` (Regime Pleno).
* **Tabela Trimestral Filtrável (`tabela-macro-bacen`):** Filtros combináveis por Segmento (`SFN Total`, `SNCC Consolidado`, `Cooperativas Singulares`) e Ano (`Últimos 8 Trimestres`, `2026`, `2025`, `2024`, `2023`, `2020-2022`).

---

## 4. Visão 2: Estudo de Caso Singular (Sicoob Credijequitinhonha)

Inicia com uma faixa expansível de governança (`Sandbox PoC Educacional — Seed 42`) esclarecendo a origem oficial dos parâmetros de calibração (IF.data código `71243034`) e o caráter sintético determinístico dos contratos individuais.

### Controles Compartilhados da Visão 2

* **Recorte Mensal (sticky nas Abas 1 e 2):** `2020–2026` (78 meses), `Pré-4.966 (2020–2024)`, `Vigência 4.966 (2025–2026)` e `Últimos 12M`. O recorte é ocultado automaticamente na Aba 3, onde as curvas de safra e o simulador operam sobre horizontes próprios.
* **Lente de Governança C-Level:** Cinco botões (`Visão Consolidada`, `CEO & Conselho`, `CRO (Riscos)`, `CFO (DRE & Capital)`, `CCO (Comercial)`) que reescrevem em tempo real a síntese decisória no topo da visão com os números pertinentes a cada diretoria.

### Aba 1: Posicionamento & Transição 4.966

1. **Grid 3x2 de KPIs Conciliados:** Carteira Classificada, Ativo Problemático (com spread vs. SNCC), Provisão Constituída (com cobertura ECL e gap vs. AP), Custo do Crédito CoR 12M, Inadimplência Over90 (fração no AP e na carteira) e Índice de Basileia (com folga sobre o piso Bacen de `10,50%`).
2. **Painel de Transição Normativa (Res. CMN 4.966 / BCB 352):** Exibe o ajuste de abertura em `01/01/2025` (R$ 3,53M), salto de provisão pré vs. pós-4.966 (`4,96% -> 6,10%`), impacto no PL (`-2,87%`) e régua visual de escalonamento prudencial no PR (`2025: 25%`, `2026: 50%`, `2027: 75%`, `2028: 100%`).
3. **Alerta Executivo de Inflexão Histórica:** Identifica dinamicamente a data em que a provisão cruzou abaixo do AP (`jun/2023`, gap `-2,37 p.p.`).
4. **Benchmarking Quádruplo (`chart-historico-ap-prov`):** Série mensal da singular com toggles individuais para ligar/desligar `Singular (AP)`, `Provisão (Singular)`, `SNCC (Bacen)`, `Singulares Brasil`, `SFN Total` e `IF.data Trimestral` oficial da cooperativa.
5. **Régua de Cobertura ECL (`chart-regua-cobertura`):** Confronta o índice de cobertura da singular (`1,000x`) com SNCC (`1,035x`) e SFN (`0,980x`) do REF.

### Aba 2: Anatomia ECL, Migração & Linhas

1. **Evolução da Carteira por Estágios (`chart-evolucao-estagios`):** Gráfico empilhado temporal dos Estágios 1, 2 e 3 com alternância entre **Saldo (R$)** e **Share (%)**.
2. **Decomposição do Ativo Problemático (`ap-breakdown-panel`):** Barras horizontais estruturadas dividindo o Estágio 3 entre Over90 (`59,18%`), Renegociação por Estresse (`29,69%`) e Deterioração / Perda Objetiva (`11,12%`).
3. **Parâmetros Médios de ECL por Estágio (`tabela-ecl-estagios`):** Tabela quantitativa com quantidade de contratos, saldo, participação, PD média ponderada, LGD médio ponderado, provisão constituída e cobertura efetiva para Estágios 1, 2 e 3.
4. **Matriz de Migração 3x3 (`tabela-matriz-migracao`):** Matriz *roll-rate* do mês anterior para a data-base atual acompanhada de indicadores resumidos de estabilidade, deterioração SICR (`S1 -> S2`), novos defaults (`S1/S2 -> S3`) e curas (`S2/S3 -> S1`).
5. **Raio-X Regional & Garantias (`chart-mix-setorial` e `chart-garantias`):** Composição setorial da carteira e estrutura de garantias que ancoram o LGD.
6. **Matriz de Quadrantes por Linha de Crédito (`chart-dispersao-linhas` + `tabela-linhas-credito`):** Gráfico de bolhas relacionando crescimento 12M (%) no eixo X, taxa de provisão (%) no eixo Y, volume da carteira no raio da bolha e garantia predominante na cor, complementado pela tabela detalhada das 7 modalidades.

### Aba 3: Safras, Ponte DRE & Capital

1. **Curvas de Safra por MOB (`chart-vintages` e `tabela-vintages-heatmap`):** Evolução da taxa de AP em `MOB 1, 3, 6, 12 e 24`, com seletor de corte (`Anuais 2021–2025`, `Maduras MOB 24`, `Recentes MOB 12`) e alternância entre **Gráfico de Linhas** e **Tabela Heatmap**.
2. **Ponte Econômico-Financeira 12M (`ponte-dre-cards` + `chart-ponte-dre`):** Conecta Despesa Bruta PDD 12M, Recuperações 12M, Despesa Líquida (CoR), Sobras Líquidas 12M e Patrimônio de Referência.
3. **Simulador Interativo What-If de Capital:**
   * Cinco presets rápidos de choque (`+0,5%`, `+1,0%`, `+1,5%`, `+2,5%`, `+3,0%`) sincronizados com dois sliders independentes: **Choque Adicional no AP (`+0,5%` a `+3,0%`)** e **LGD Efetivo no Estágio 3 (`35%` a `70%`)**.
   * **Régua Proporcional de Solvência (0% a 50%):** Exibe zonas visuais (`< 10,5%` piso Bacen, `10,5%–13,0%` alerta, `13,0%–15,0%` atenção e `>= 15,0%` meta interna confortável) com ponteiro dinâmico e badges independentes para Solvência (Basileia) e Resultado (Sobras 12M).
   * Recálculo instantâneo de consumo adicional de PDD, sobras projetadas 12M, Basileia projetada, folga prudencial e parecer textual dinâmico.

---

## 5. Contrato do Dataset Estático (`dashboard_data.json`)

O exportador [src/analytics/data_exporter.py](../src/analytics/data_exporter.py) compila 17 chaves de topo consumidas pelo cliente:

| Chave JSON | Tipo | Origem / Uso no Dashboard |
| :--- | :--- | :--- |
| `metadata` | `object` | Identificação da cooperativa, competência mais recente, marco 4.966 (`2025-01-01`) e contagem de 78 competências. |
| `perfil_institucional` | `object` | Perfil de calibração oficial de [references/credijequitinhonha_calibration_profile.json](../references/credijequitinhonha_calibration_profile.json). |
| `kpis_topo` | `object` | KPIs de fechamento conciliados (carteira, AP, provisão, gap, Over90, cobertura ECL e CoR 12M). |
| `serie_temporal_mensal` | `array[78]` | Série mensal (`2020-01` a `2026-06`) com AP%, Prov%, gap, CoR 12M, regime normativo e flag `cruzamento_alerta`. |
| `benchmarking_ifdata` | `array[104]` | 26 trimestres x 4 segmentos (`Cooperativas Singulares`, `SNCC Consolidado`, `SFN Total`, `Sicoob Credijequitinhonha`). |
| `benchmarking_ref` | `array[26]` | 13 semestres x 2 segmentos (`SNCC`, `SFN`) de perda esperada, cobertura e CoR 12M. |
| `estudo_impacto_4966_sncc` | `object` | Série mensal oficial de 43 pontos (`dez/22` a `jun/26`) e 3 benchmarks de custo de provisão do REF out/2026. |
| `distribuicao_estagios_atual` | `array[3]` | Saldo e participação percentual dos Estágios 1, 2 e 3 na última data-base. |
| `resumo_ecl_por_estagio` | `array[3]` | Contratos, saldo, PD média, LGD médio, ECL estimada, provisão e taxa de cobertura por estágio. |
| `matriz_migracao_estagios` | `object` | Datas origem/destino, 9 células da matriz 3x3 (*roll-rate*) e resumo de estabilidade/SICR/default/cura. |
| `evolucao_estagios_mensal` | `array[78]` | Série mensal de saldos e percentuais dos Estágios 1, 2 e 3. |
| `decomposicao_ap` | `object` | Quebra do Estágio 3 em Over90, Renegociação (*forbearance*) e Deterioração/Insolvência. |
| `dispersao_linhas` | `array[7]` | Volume, provisão, taxa de risco, garantia, crescimento 12M, AP%, PD média e LGD médio por linha. |
| `ponte_dre_capital_12m` | `object` | Despesa bruta, recuperações, despesa líquida, sobras 12M, PR, RWA, Basileia e margem de solvência. |
| `matriz_safras_vintages` | `array` | Safras mensais (`YYYY-MM`) avaliadas em MOB 1, 3, 6, 12 e 24. |
| `matriz_safras_anuais` | `array` | Safras consolidadas por ano civil (`Safra YYYY`) avaliadas em MOB 1, 3, 6, 12 e 24. |
| `simulador_capital_base` | `object` | Base conciliada para o simulador What-If (carteira, sobras 12M, PR, RWA, Basileia atual e LGD médio do Estágio 3). |
