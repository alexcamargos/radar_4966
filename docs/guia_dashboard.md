# Guia Funcional e de Interface do Painel Executivo (Dashboard C-Level)

O painel do **Radar 4966** reside em [dashboard/](../dashboard/) e foi construído estritamente em **HTML5 semântico**, **CSS3 puro** e **JavaScript Vanilla (ES Modules)** com **Chart.js**, sem frameworks de compilação (React, Vue, Angular ou Tailwind) e sem servidor de backend em tempo de execução. Todo o estado analítico é hidratado assincronamente a partir de [dashboard/data/dashboard_data.json](../dashboard/data/dashboard_data.json).

---

## 1. Arquitetura de Frontend e Padrões de UX

| Componente | Arquivo | Características Implementadas |
| :--- | :--- | :--- |
| **Estrutura Semântica** | [dashboard/index.html](../dashboard/index.html) | Landmarks ARIA (`role="tablist"`, `role="tabpanel"`, `role="dialog"`), duas visões macro/singular, três abas analíticas e três modais executivos. |
| **Design System** | [dashboard/styles.css](../dashboard/styles.css) | Variáveis CSS (`--bg-card`, `--color-primary`, `--color-success`, `--color-warning`, `--color-danger`), alternância nativa de **Tema Escuro** (`data-theme="dark"`) e **Tema Claro** (`data-theme="light"`), layouts responsivos em CSS Grid e regras dedicadas `@media print`. |
| **Motor Interativo** | [dashboard/app.js](../dashboard/app.js) | Formatação 100% pt-BR via `Intl.NumberFormat`, gerenciamento de 11 instâncias Chart.js com re-renderização por tema, filtros dinâmicos no cliente, *focus trap* por teclado (`Tab` / `Shift+Tab` / `Escape`) nos modais e simulador What-If instantâneo. |
| **Impressão e PDF** | [dashboard/pdf_report.js](../dashboard/pdf_report.js) | Modal de configuração de escopo (`Dossiê Completo`, `Panorama Sistêmico Bacen` ou `Estudo Singular`), geração offscreen de gráficos estáticos em alta resolução (PNG 2x sem animação) e folha editorial A4 retrato com tabelas completas, matriz bidimensional de estresse de capital, governança C-Level e trilha de auditoria SHA-256. |

---

## 2. Navegação de Alto Nível

### Cabeçalho Executivo e Ações Rápidas

O cabeçalho se adapta automaticamente ao escopo selecionado (exibindo `Carteira SNCC` na Visão 1 ou `Carteira Conciliada` e `Basileia` na Visão 2) e oferece cinco ações globais:

1. **Briefing:** Abre o modal de síntese executiva em 4 blocos (AP vs. SNCC, cobertura ECL e transição BCB 352, solvência/sobras 12M e encaminhamentos prioritários), com botão de impressão PDF isolada.
2. **Matriz C-Level:** Abre a matriz prescritiva parametrizada com métricas correntes para quatro papéis (**CEO**, **CRO**, **CFO** e **CCO**), também com impressão PDF isolada.
3. **Glossário:** Referência rápida para conselheiros cobrindo Ativo Problemático, Perda Esperada (ECL) vs. Res. 2.682, Estágios 1-3, Res. BCB nº 352, CoR 12M, Matriz de Migração (*Roll-Rate*) e MOB.
4. **Tema Claro / Escuro:** Alterna toda a interface e recria os gráficos Chart.js com contraste adequado para tela ou projeção em sala de conselho.
5. **Exportar PDF:** Abre o modal de configuração do dossiê analítico offline em A4 retrato (escolha de escopo completo, somente macro Bacen ou somente estudo singular, além de seleção de gráficos, tabelas completas e governança C-Level).

---

## 3. Visão 1: Panorama Sistêmico Nacional (SFN, Grandes Bancos e SNCC)

O panorama usa dados públicos do Banco Central. O gráfico de AP apresenta o SNCC, privados S1, demais privados, públicos e digitais, conforme o REF. O gráfico de cobertura usa apenas os semestres publicados no anexo. O estudo de janeiro de 2025 marca a mudança da proxy de ativos problemáticos e mostra o custo com provisões nos três períodos de referência.

A tabela IF.data lista o universo de conglomerados prudenciais e instituições independentes e o recorte de cooperativas singulares. Os filtros de ano são construídos a partir dos dados disponíveis. A tabela começa em março de 2025, com a abertura da carteira por instrumentos financeiros.

---

## 4. Visão 2: Estudo de Caso Singular (Sicoob Credijequitinhonha)

A visão apresenta as rubricas públicas da Credijequitinhonha e identifica a emulação em todo o estudo. O briefing e a matriz de decisões mantêm essa identificação na impressão.

### Controles Compartilhados da Visão 2

* **Recorte Mensal (sticky nas Abas 1 e 2):** `2020–2026` (78 meses), `Pré-4.966 (2020–2024)`, `Vigência 4.966 (2025–2026)` e `Últimos 12M`. O recorte é ocultado automaticamente na Aba 3, onde as curvas de safra e o simulador operam sobre horizontes próprios.
* **Lente de Governança C-Level:** Cinco botões (`Visão Consolidada`, `CEO & Conselho`, `CRO (Riscos)`, `CFO (DRE & Capital)`, `CCO (Comercial)`) que reescrevem em tempo real a síntese decisória no topo da visão com os números pertinentes a cada diretoria.

### Aba 1: Posicionamento & Transição 4.966

- Os KPIs usam a carteira e a DRE emuladas. Discrepâncias entre AP e provisão descrevem dois estoques. A cobertura fica próxima de 1x porque as duas grandezas usam a mesma fórmula do exercício.
- O gráfico distingue o histórico mensal emulado, o AP mensal do SNCC no REF e os pontos trimestrais publicados no IF.data. Os pontos trimestrais não são interpolados.
- A transição de janeiro de 2025 mostra a alteração de provisão no cenário. A regra de reintegração prudencial temporária está descrita na Resolução CMN 5.199.
- A régua mostra a cobertura da carteira emulada e os valores do REF da mesma competência, quando disponíveis.

### Aba 2: Anatomia ECL, Migração & Linhas

1. **Evolução da Carteira por Estágios (`chart-evolucao-estagios`):** Gráfico empilhado temporal dos Estágios 1, 2 e 3 com alternância entre **Saldo (R$)** e **Share (%)**.
2. **Decomposição do Ativo Problemático (`ap-breakdown-panel`):** Barras horizontais estruturadas dividindo o Estágio 3 entre Over90 (`59,18%`), Renegociação por Estresse (`29,69%`) e Outros AP no modelo (`11,12%`).
3. **Parâmetros Médios de ECL por Estágio (`tabela-ecl-estagios`):** Tabela quantitativa com quantidade de contratos, saldo, participação, PD média ponderada, LGD médio ponderado, provisão constituída e cobertura efetiva para Estágios 1, 2 e 3.
4. **Matriz de Migração 3x3 (`tabela-matriz-migracao`):** Matriz *roll-rate* do mês anterior para a data-base atual acompanhada de indicadores resumidos de estabilidade, deterioração SICR (`S1 -> S2`), novos defaults (`S1/S2 -> S3`) e retornos de estágio (`S2/S3 -> S1`).
5. **Raio-X Regional & Garantias (`chart-mix-setorial` e `chart-garantias`):** Composição setorial da carteira e estrutura de garantias que ancoram o LGD.
6. **Matriz de Quadrantes por Linha de Crédito (`chart-dispersao-linhas` + `tabela-linhas-credito`):** Gráfico de bolhas relacionando crescimento 12M (%) no eixo X, taxa de provisão (%) no eixo Y, volume da carteira no raio da bolha e garantia predominante na cor, complementado pela tabela detalhada das 7 modalidades.

### Aba 3: Safras, Ponte DRE & Capital

1. **Curvas de Safra por MOB (`chart-vintages` e `tabela-vintages-heatmap`):** Evolução da taxa de AP em `MOB 1, 3, 6, 12 e 24`, com seletor de corte (`Anuais 2021–2025`, `Maduras MOB 24`, `Recentes MOB 12`) e alternância entre **Gráfico de Linhas** e **Tabela Heatmap**.
2. **Ponte Econômico-Financeira 12M (`ponte-dre-cards` + `chart-ponte-dre`):** Apresenta os fluxos emulados em 12 meses, o PR e o RWA total do cenário.
3. **Simulador Interativo What-If de Capital:**
   * Os controles permitem um choque de 0 a 3 p.p. no AP e LGD de 35% a 70%. A provisão incremental desconta a taxa de provisão média já reconhecida no saldo fora de AP.
   * O índice de capital é calculado a RWA total fixo e comparado com a referência de 12% adotada no exercício.

---

## 5. Contrato do Dataset Estático (`dashboard_data.json`)

O exportador [src/analytics/data_exporter.py](../src/analytics/data_exporter.py) compila 17 chaves de topo consumidas pelo cliente:

| Chave JSON | Tipo | Origem / Uso no Dashboard |
| :--- | :--- | :--- |
| `metadata` | `object` | Identificação da cooperativa, competência mais recente, marco 4.966 (`2025-01-01`) e contagem de 78 competências. |
| `perfil_institucional` | `object` | Perfil de calibração oficial de [data/external/credijequitinhonha_calibration_profile.json](../data/external/credijequitinhonha_calibration_profile.json). |
| `kpis_topo` | `object` | KPIs de fechamento conciliados (carteira, AP, provisão, gap, Over90, cobertura ECL e CoR 12M). |
| `serie_temporal_mensal` | `array[78]` | Série mensal (`2020-01` a `2026-06`) com AP%, Prov%, gap, CoR 12M, regime normativo e flag `cruzamento_alerta`. |
| `benchmarking_ifdata` | array | Rubricas trimestrais do IF.data, com unidades e recortes por competência. |
| `benchmarking_ref` | array | Valores publicados no REF de perda esperada, provisão, cobertura e custo com provisões. |
| `estudo_impacto_4966_sncc` | object | AP mensal desde janeiro de 2020, marcos de custo, URL e hash da planilha oficial. |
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
