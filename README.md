# Radar 4966 — Plataforma de Inteligência em Risco de Crédito e Capital

Plataforma analítica e painel executivo C-Level para gestão de risco de crédito, perda esperada (*Expected Credit Loss* - ECL), provisão e capital regulatório em cooperativas de crédito sob a **Resolução CMN nº 4.966 / IFRS 9** e a **Resolução BCB nº 352**.

O projeto integra séries públicas oficiais do Banco Central do Brasil (**IF.data** e **Relatório de Estabilidade Financeira - REF**) com um motor quantitativo determinístico de enquadramento em Estágios 1, 2 e 3, persistência colunar em camadas (**Medallion / CCDS v2**), consultas analíticas em **DuckDB** e interface web estática em **HTML5, CSS3 e JavaScript Vanilla** publicada via GitHub Pages.

---

## 1. Problema de Negócio e Proposta de Valor

Com a entrada em vigor da **Resolução CMN nº 4.966** em janeiro de 2025, as instituições financeiras e cooperativas brasileiras deixaram o modelo reativo de perda incorrida (Resolução CMN nº 2.682, baseado em faixas de atraso AA–H) para adotar o modelo prospectivo de perda esperada (ECL). Sob essa regra, a despesa de provisão reage antes da inadimplência clássica acima de 90 dias, respondendo a gatilhos de **Aumento Significativo de Risco de Crédito (SICR)** e a renegociações por estresse (*forbearance*).

O **Radar 4966** foi construído para responder a quatro perguntas da Diretoria Executiva (CEO, CRO, CFO, CCO) e do Conselho de Administração:

1. **Benchmarking sistêmico:** Como o Sistema Nacional de Crédito Cooperativo (SNCC) e as cooperativas singulares se comparam ao Sistema Financeiro Nacional (SFN) em Ativo Problemático (AP), provisão, cobertura ECL e Custo de Crédito (CoR 12M)? A alta do AP no cooperativismo decorre da nova norma ou do ciclo de crédito?
2. **Enquadramento e antecipação (Estágios 1, 2 e 3):** Qual fração da carteira já migrou para Estágio 2 (SICR) ou Estágio 3 (AP), quais os parâmetros médios de `PD` e `LGD` por estágio e qual o fluxo mensal de deterioração versus cura (*roll-rate*)?
3. **Originação e rentabilidade ajustada ao risco:** Quais modalidades e garantias concentram maior crescimento de carteira versus taxa de provisão, e como evoluem as safras por idade (*Vintage Analysis* / MOB 1, 3, 6, 12 e 24)?
4. **Solvência e capital regulatório:** Como o Custo de Crédito 12M se conecta às sobras líquidas e ao Patrimônio de Referência, qual o efeito do escalonamento prudencial da Resolução BCB nº 352 (2025–2028) e qual a resistência da Basileia sob cenários de estresse de AP e LGD?

---

## 2. Transparência e Origem dos Dados

O projeto separa explicitamente dados públicos oficiais e dados contratuais sintéticos, preservando integralmente o sigilo bancário (LC nº 105/2001) e a LGPD:

* **Dados Públicos Oficiais do Banco Central:**
  * **Sicoob Credijequitinhonha** (CNPJ `71.243.034/0001-55`, código BCB `71243034`, Capelinha-MG, segmento prudencial S5): série trimestral oficial do IF.data (`03/2020` a `06/2026`, 26 trimestres) em [src/ingestion/ifdata_client.py](src/ingestion/ifdata_client.py) e perfil de calibração em [references/credijequitinhonha_calibration_profile.json](references/credijequitinhonha_calibration_profile.json).
  * **Estudo de Quebra Estrutural SNCC (*"A 4.966 é a culpada?"*):** série mensal oficial de AP do SNCC (`dez/22` a `jun/26`, 43 pontos) e benchmarks de Custo de Provisão 12M (`4,20%` em dez/24, `3,50%` em dez/25 e `4,20%` em jun/26) do REF out/2026 em [src/ingestion/ref_client.py](src/ingestion/ref_client.py).
* **Fallbacks Macroprudenciais Offline:** Quando o ambiente não possui acesso direto à API do Bacen (execução local isolada ou CI), `IFDataClient` e `REFClient` acionam séries determinísticas calibradas para SFN Total, SNCC Consolidado e Cooperativas Singulares.
* **Base Contratual Sintética Determinística (`seed=42`):** Os contratos individuais (`f_Carteira_Mensal`) e a DRE mensal (`f_DRE_Gerencial`) ao longo de 78 competências (`01/2020` a `06/2026`) são gerados por [src/ingestion/synthetic_generator.py](src/ingestion/synthetic_generator.py) ancorados diretamente às 27 datas-base oficiais do IF.data (porte, PR, RWA, sobras, mix setorial e composição PF/PJ), com cooperados anonimizados e conciliação contábil ao centavo.

---

## 3. Retrato Consolidado dos Indicadores (Data-Base `2026-06-30`)

Valores apurados diretamente do dataset compilado [dashboard/data/dashboard_data.json](dashboard/data/dashboard_data.json) (`seed=42`, conciliação DRE–Carteira com zero divergências):

| Bloco | Indicador | Valor Consolidado | Referência / Contexto |
| :--- | :--- | :---: | :--- |
| **Carteira & Solvência** | Carteira Classificada Ativa | R$ 258,12 milhões | 462 contratos ativos · 7 linhas · 78 competências |
| **Carteira & Solvência** | Índice de Basileia | `40,63%` | PR R$ 159,37M / RWA R$ 392,26M (folga `+30,13 p.p.` sobre piso Bacen) |
| **Qualidade de Crédito** | Ativo Problemático (Estágio 3) | `5,81%` (R$ 14,99M) | Over90 `59,18%` · Renegociação `29,69%` · Deterioração `11,12%` |
| **Qualidade de Crédito** | Estágio 2 (SICR — Alerta Precoce) | `3,73%` (R$ 9,63M) | 20 contratos · PD média `16,50%` · LGD médio `46,39%` |
| **Provisão & ECL** | Provisão Constituída (PDD) | `5,07%` (R$ 13,09M) | Cobertura ECL `1,000x` · Gap nominal vs. AP `-0,74 p.p.` |
| **Resultado & Custo** | Cost of Risk (CoR 12M) | `3,22%` | Despesa líquida 12M R$ 8,09M · Sobras 12M R$ 34,12M |
| **Migração Mensal** | Roll-Rate (`mai/26 -> jun/26`) | 420 estáveis | 18 deteriorações SICR · 1 novo default · 13 curas |
| **Benchmarking REF** | Estudo SNCC (*"A 4.966 é a culpada?"*) | `4,07% -> 8,34%` | AP já subia ~1 p.p./ano sob Res. 2.682; CoR 12M estável em `4,20%` |

---

## 4. Arquitetura Técnica e Engenharia de Dados

O sistema opera com fluxo estritamente unidirecional em três camadas físicas (**Bronze/Raw -> Silver/Interim -> Gold/Processed**) e zero dependência de servidores de backend para servir o painel:

```mermaid
flowchart LR
    Ingest["Ingestão (IF.data, REF e Gerador seed=42)"] --> Raw["data/raw/ + manifest_sha256.json"]
    Raw -->|Auditoria SHA-256| Interim["data/interim/ (Pydantic V2 + Motor 4.966 + Parquet)"]
    Interim -->|read_parquet| Duck["data/processed/radar_4966.duckdb + 6 Marts Parquet"]
    Duck --> Export["dashboard/data/dashboard_data.json (17 blocos)"]
    Export --> UI["dashboard/ (HTML5 + CSS3 + Vanilla JS + Chart.js)"]
```

### Principais Decisões Técnicas Adotadas

* **Precisão Contábil Estrita:** Manipulação monetária em `Decimal(18, 2)` e taxas probabilísticas em `Decimal(6, 4)` com `ROUND_HALF_UP`, eliminando desvios de ponto flutuante e garantindo conciliação exata entre contratos individuais e balancete DRE.
* **Contratos de Dados Formais:** Validação rígida com **Pydantic V2** (`ConfigDict(strict=True)`) em todas as dimensões, tabelas fato e séries regulatórias do Banco Central ([src/schemas/](src/schemas/)).
* **Auditoria Criptográfica de Linhagem:** Manifesto SHA-256 gerado na ingestão bruta e verificado antes da carga Silver, abortando o pipeline diante de qualquer alteração indevida em `data/raw/`.
* **Motor Regulatório Determinístico:** Regras explícitas de Estágio 1, Estágio 2 (atraso 31–90d, $\Delta \text{Rating} \ge 2$ ou $\text{PD}_{\text{atual}} / \text{PD}_{\text{origem}} \ge 2{,}5$) e Estágio 3 (atraso > 90d, renegociação, rating 10 ou perda objetiva), incluindo 3 contratos limítrofes permanentes para regressão.
* **Engine SQL Colunar Embarcada:** **DuckDB** alimentado por **PyArrow/Parquet** executando janelas móveis de CoR 12M, matriz de migração 3x3, dispersão por linha, ponte DRE-Capital 12M e auditoria de conciliação.
* **Frontend Nativo Zero-Framework:** Aplicação estática em `dashboard/` com 11 gráficos Chart.js, temas Claro/Escuro via CSS Custom Properties, 5 Lentes de Governança C-Level, 3 Modais Executivos com acessibilidade de teclado (*focus trap*), impressão PDF formatada e Simulador What-If de estresse de AP e LGD.
* **Qualidade e Entrega Contínua:** Tipagem estrita (`mypy` com plugin Pydantic), lint (`ruff` com `BLE001` contra capturas genéricas de exceção e docstrings Google), suíte `pytest` + `pytest-mock` com cobertura mínima de 80% e deploy automático no GitHub Pages via [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml).

---

## 5. Visão Geral do Painel Executivo

O painel em [dashboard/](dashboard/) é organizado em dois escopos alternáveis no topo:

1. **Visão 1 — Panorama Sistêmico Nacional (Bacen):** Seis KPIs macroprudenciais (SFN vs. SNCC vs. Singulares), evolução trimestral IF.data, gráfico combinado CoR 12M x Cobertura ECL (REF), Deep Dive *"A 4.966 é a culpada?"* com marcação da quebra em `jan/25` e tabela trimestral filtrável por segmento e ano.
2. **Visão 2 — Estudo de Caso Singular (Sicoob Credijequitinhonha):**
   * **Aba 1 (Posicionamento & Transição 4.966):** KPIs conciliados, painel de transição da Res. 4.966 e escalonamento prudencial da Res. BCB nº 352 (2025–2028), alerta automático de cruzamento `Prov% < AP%`, benchmarking quádruplo com seleção de séries e régua de cobertura ECL.
   * **Aba 2 (Anatomia ECL, Migração & Linhas):** Evolução mensal por Estágios (Saldo R$ / Share %), decomposição tripartida do AP, tabela quantitativa de ECL por estágio (`EAD`, `PD`, `LGD`), matriz de migração 3x3 (*roll-rate*), raio-X regional/garantias e mapa de quadrantes Expansão 12M x Risco das 7 modalidades.
   * **Aba 3 (Safras, Ponte DRE & Capital):** Curvas de safra por MOB (`1, 3, 6, 12, 24`) com alternância Gráfico/Heatmap, Ponte Econômico-Financeira 12M (PDD Bruta -> Recuperações -> CoR -> Sobras -> PR) e Simulador What-If interativo com choque de AP (`+0,5%` a `+3,0%`), controle de LGD (`35%` a `70%`) e régua proporcional de Basileia (`0%` a `50%`).
   * **Recursos Transversais:** Barra de 5 Lentes C-Level (Consolidada, CEO, CRO, CFO, CCO), Modais de Briefing, Matriz de Decisão e Glossário, alternância Tema Claro/Escuro e exportação PDF (relatório completo ou modal isolado).

---

## 6. Mapa da Documentação Técnica

| Documento | Escopo |
| :--- | :--- |
| [docs/arquitetura.md](docs/arquitetura.md) | Arquitetura Medallion, fluxo unidirecional, diagrama ER Star Schema, módulos Python, qualidade e CI/CD. |
| [docs/metodologia_4966.md](docs/metodologia_4966.md) | Regras determinísticas CMN 4.966 / BCB 352, equações matemáticas (ECL, CoR, Roll-Rate, MOB, What-If) e calibração IF.data. |
| [docs/guia_dashboard.md](docs/guia_dashboard.md) | Guia funcional completo do painel C-Level, interações, acessibilidade, tema/PDF e contrato das 17 chaves do `dashboard_data.json`. |
| [docs/decisoes_arquiteturais.md](docs/decisoes_arquiteturais.md) | Registro de Decisões Arquiteturais (ADR-001 a ADR-006) com contexto, alternativas e consequências. |
| [references/data_dictionary.md](references/data_dictionary.md) | Dicionário de dados completo das dimensões, tabelas fato, marts Parquet e estruturas derivadas. |
| [references/resolucao_4966_summary.md](references/resolucao_4966_summary.md) | Síntese normativa rápida da Resolução CMN nº 4.966 / IFRS 9 e Resolução BCB nº 352. |
| [spec.md](spec.md) | Especificação técnica e negocial original (PRD) do projeto. |
| [AGENTS.md](AGENTS.md) | Diretrizes de governança de domínio, personas especializadas e eval gates. |

---

## 7. Estrutura do Repositório

```text
radar_4966/
├── .github/workflows/
│   └── deploy-pages.yml          # CI/CD: pytest, compilação do dataset e deploy no GitHub Pages
├── docs/                         # Documentação técnica de arquitetura, metodologia, UX e ADRs
│   ├── arquitetura.md
│   ├── metodologia_4966.md
│   ├── guia_dashboard.md
│   └── decisoes_arquiteturais.md
├── references/                   # Catálogo canônico, sumário regulatório e perfil IF.data
│   ├── credijequitinhonha_calibration_profile.json
│   ├── data_dictionary.md
│   └── resolucao_4966_summary.md
├── data/                         # Camadas Medallion (ignoradas no Git exceto .gitkeep)
│   ├── raw/                      # singular/, bacen/ifdata/, bacen/ref/ e manifest_sha256.json
│   ├── interim/                  # 7 tabelas staging em Apache Parquet
│   └── processed/                # radar_4966.duckdb, dashboard_data.json e marts/
├── dashboard/                    # Painel executivo estático (HTML5 / CSS3 / Vanilla JS)
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   └── data/dashboard_data.json
├── src/
│   ├── config.py                 # Topologia Medallion e parâmetros de governança
│   ├── pipeline.py               # Orquestrador CLI (--stage raw|interim|processed|all)
│   ├── schemas/                  # Contratos Pydantic V2 estritos (dimensions.py, facts.py)
│   ├── ingestion/                # Clientes Bacen (IF.data, REF) e gerador determinístico
│   ├── staging/                  # Motor determinístico Res. 4.966 (classifier_4966.py)
│   └── analytics/                # DuckDB (metrics.py) e compilador JSON (data_exporter.py)
├── tests/                        # Suíte pytest cobrindo schemas, ingestão, 4.966, DuckDB e pipeline
├── pyproject.toml                # Metadados, dependências uv, pytest, ruff e mypy
├── spec.md                       # PRD do projeto
└── AGENTS.md                     # Guardrails normativos e eval gates
```

---

## 8. Instalação, Execução e Validação

### Pré-requisitos

* Python 3.12+
* [Astral `uv`](https://github.com/astral-sh/uv)

### Instalação do Ambiente

```bash
uv sync
```

### Execução do Pipeline Analítico (Medallion)

Executa o ciclo completo (`Raw -> Interim -> Processed`), audita hashes SHA-256, materializa os 6 marts Parquet + `radar_4966.duckdb` e atualiza `dashboard/data/dashboard_data.json`:

```bash
uv run python -m src.pipeline --stage all
```

Etapas individuais também podem ser acionadas com `--stage raw`, `--stage interim` ou `--stage processed` (e `--seed 42`). Para compilar diretamente o JSON do painel sem reescrever as camadas intermediárias:

```bash
uv run python -m src.analytics.data_exporter
```

### Visualização Local do Dashboard

```bash
uv run python -m http.server 8000 --directory dashboard
```

Abra `http://localhost:8000` no navegador.

### Verificação de Qualidade e Eval Gates

Estado verificado da base de código: **67 testes aprovados** em `pytest`, **95,78% de cobertura** em `src/` (piso configurado de 80%), `ruff` sem apontamentos e `mypy` sem erros nos 23 arquivos-fonte verificados.

```bash
# Suíte completa de testes com relatório de cobertura (mínimo 80%)
uv run pytest --cov=src --cov-report=term-missing

# Eval Gates segmentados por camada
uv run pytest tests/test_schemas.py tests/test_ingestion.py
uv run pytest tests/test_classifier_4966.py
uv run pytest tests/test_analytics.py tests/test_reconciliation.py
uv run pytest tests/test_data_architecture.py tests/test_pipeline.py

# Análise estática, formatação PEP 8 e tipagem estrita
uv run ruff check src tests
uv run ruff format --check src tests
uv run mypy src tests
```
