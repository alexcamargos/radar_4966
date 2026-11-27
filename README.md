# Radar 4966 — Plataforma de Inteligência em Risco de Crédito e Capital

Plataforma analítica para apoio a comitês de risco de crédito e capital em cooperativas de crédito na transição para perdas esperadas (Resolução CMN nº 4.966 / IFRS 9). O panorama de mercado usa dados públicos oficiais do Banco Central travados na última data-base disponível (junho de 2026); o estudo da cooperativa singular utiliza uma carteira simulada calibrada para avaliar estágios, migrações, safras e cenários de capital sob hipóteses explícitas.

O projeto integra séries públicas oficiais do Banco Central do Brasil (**IF.data** e **Relatório de Estabilidade Financeira - REF**) com um motor quantitativo determinístico de enquadramento em Estágios 1, 2 e 3, persistência colunar em camadas (**Medallion / CCDS v2**), consultas analíticas em **DuckDB** e interface web estática em **HTML5, CSS3 e JavaScript Vanilla** publicada via GitHub Pages.

---

## 1. Problema de Negócio e Proposta de Valor

A Resolução CMN 4.966 entrou em vigor em janeiro de 2025. A regra passou a exigir a mensuração de perdas esperadas e alterou a leitura do risco de crédito. Na regra anterior, a Resolução CMN 2.682 classificava as operações de AA a H segundo critérios de risco e fixava níveis mínimos conforme o atraso.

O panorama acompanha a evolução observada dos ativos problemáticos e das provisões. A mudança de definição e das baixas a prejuízo afeta a comparação ao longo do tempo. O estudo da singular permite explorar a distribuição por estágio, as migrações, as safras e a sensibilidade de capital em uma carteira emulada.

[Resolução CMN 4.966](https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?numero=4966&tipo=Resolu%C3%A7%C3%A3o+CMN) · [Resolução CMN 2.682](https://www.bcb.gov.br/pre/normativos/res/1999/pdf/res_2682_v1_o.pdf)

---

## 2. Origem dos dados

- **IF.data.** Cada execução completa consulta a API Olinda para os trimestres de março de 2025 até a data de corte travada em junho de 2026 (`DATA_CORTE_ANALISE`). O painel usa o universo de conglomerados prudenciais e instituições independentes, as singulares identificadas no cadastro e a Credijequitinhonha (código 71243034). A taxa de AP usa a carteira do SCR, e a taxa de provisão usa as operações brutas do mesmo recorte Cosif. [Metodologia do IF.data](https://www3.bcb.gov.br/ifdata/)
- **REF.** A execução baixa o anexo estatístico oficial da edição de outubro de 2026. Os gráficos 1.2.2.17, 1.2.2.19 e 1.2.3.5 fornecem AP mensal, provisão, perda esperada, cobertura e custo com provisões. A edição é identificada no arquivo e seu SHA-256 acompanha a análise. [Anexo estatístico do REF](https://www.bcb.gov.br/content/publicacoes/ref/202610/RELESTAB202610-refAnexoEstatistico.xlsx)
- **Credijequitinhonha emulada.** Os contratos, estágios, fluxos de resultado e cenários de capital de janeiro de 2020 a junho de 2026 são gerados com uma semente determinística. Indicadores públicos orientam a calibração. Composição, garantias e fluxos mensais são hipóteses do exercício. O painel identifica as rubricas observadas e os resultados emulados. [Metodologia](docs/metodologia_4966.md) · [Perfil de calibração](references/credijequitinhonha_calibration_profile.json)

A coleta grava a resposta original e seus hashes em um diretório por execução. Uma falha da fonte interrompe a geração. As ausências de rubricas permanecem identificadas no recorte ou no indicador.

## 3. Retrato em junho de 2026

| Indicador                               | Fonte                    |             Valor |
| --------------------------------------- | ------------------------ | ----------------: |
| AP do SNCC                              | REF, gráfico 1.2.2.17    |             8,34% |
| Custo com provisões do SNCC em 12 meses | REF, gráfico 1.2.3.5     |             4,20% |
| Carteira ativa da Credijequitinhonha    | IF.data, relatório 16    | R$ 258,12 milhões |
| AP observado da Credijequitinhonha      | IF.data, relatório 16    |             5,51% |
| AP da carteira emulada                  | Simulação com semente 42 |             5,81% |
| CoR líquido da carteira emulada         | Simulação com semente 42 |             3,22% |

[Dados compilados do painel](dashboard/data/dashboard_data.json)

---

## 4. Arquitetura Técnica e Engenharia de Dados

O sistema opera com fluxo estritamente unidirecional em três camadas físicas (**Bronze/Raw -> Silver/Interim -> Gold/Processed**) e zero dependência de servidores de backend para servir o painel:

```mermaid
flowchart LR
    Ingest["Ingestão (IF.data, REF e Gerador seed=42)"] --> Raw["data/raw/coletas/ + manifest_sha256.json"]
    Raw -->|Auditoria SHA-256| Interim["data/interim/ (Pydantic V2 + Motor 4.966 + Parquet)"]
    Interim -->|read_parquet| Duck["data/processed/radar_4966.duckdb + 6 Marts Parquet"]
    Duck --> Export["dashboard/data/dashboard_data.json (17 blocos)"]
    Export --> UI["dashboard/ (HTML5 + CSS3 + Vanilla JS + Chart.js)"]
```

### Principais Decisões Técnicas Adotadas

* **Precisão Contábil Estrita:** Manipulação monetária em `Decimal(18, 2)` e taxas probabilísticas em `Decimal(6, 4)` com `ROUND_HALF_UP`, eliminando desvios de ponto flutuante e garantindo conciliação exata entre contratos individuais e balancete DRE.
* **Contratos de Dados Formais:** Validação rígida com **Pydantic V2** (`ConfigDict(strict=True)`) em todas as dimensões, tabelas fato e séries regulatórias do Banco Central ([src/schemas/](src/schemas/)).
* **Auditoria Criptográfica de Linhagem:** Manifesto SHA-256 gerado na ingestão bruta e verificado antes da carga Silver, abortando o pipeline diante de qualquer alteração indevida em `data/raw/`.
* **Classificador de referência da emulação:** Regras didáticas de Estágio 1, Estágio 2 (atraso de 31 a 90 dias, queda de rating `>= 2` níveis ou `pd_atual / pd_origem >= 2,5`) e Estágio 3 (atraso > 90 dias, renegociação, rating 10 ou perda objetiva), incluindo 3 contratos limítrofes permanentes para regressão.
* **Engine SQL Colunar Embarcada:** **DuckDB** alimentado por **PyArrow/Parquet** executando janelas móveis de CoR 12M, matriz de migração 3x3, dispersão por linha, ponte DRE-Capital 12M e auditoria de conciliação.
* **Frontend Nativo Zero-Framework:** Aplicação estática em `dashboard/` com 11 gráficos Chart.js, temas Claro/Escuro via CSS Custom Properties, 5 Lentes de Governança C-Level, 3 Modais Executivos com acessibilidade de teclado (*focus trap*), impressão PDF formatada e Simulador What-If de estresse de AP e LGD.
* **Qualidade e Entrega Contínua:** Tipagem estrita (`mypy` com plugin Pydantic), lint (`ruff` com `BLE001` contra capturas genéricas de exceção e docstrings Google), suíte `pytest` + `pytest-mock` com cobertura mínima de 80% e deploy automático no GitHub Pages via [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml).

---

## 5. Visão Geral do Painel Executivo

O painel em [dashboard/](dashboard/) é organizado em dois escopos alternáveis no topo:

1. **Panorama sistêmico.** Gráficos mensais de AP por segmento, quadro de custo com provisões e cobertura do REF, e tabela trimestral de carteira, AP, inadimplência e provisão do IF.data.
2. **Estudo independente da Credijequitinhonha.** Rubricas públicas no trimestre de calibração e resultados da carteira emulada. As abas incluem estágios, migrações, safras e um simulador com variação de AP de 0 a 3 p.p. e LGD de 35% a 70%. O briefing e a matriz de decisões também identificam o exercício.

---

## 6. Mapa da Documentação Técnica

| Documento                                                                    | Escopo                                                                                                                             |
| :--------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------- |
| [docs/arquitetura.md](docs/arquitetura.md)                                   | Arquitetura Medallion, fluxo unidirecional, diagrama ER Star Schema, módulos Python, qualidade e CI/CD.                            |
| [docs/metodologia_4966.md](docs/metodologia_4966.md)                         | Regras determinísticas CMN 4.966 / BCB 352, equações matemáticas (ECL, CoR, Roll-Rate, MOB, What-If) e calibração IF.data.         |
| [docs/guia_dashboard.md](docs/guia_dashboard.md)                             | Guia funcional completo do painel C-Level, interações, acessibilidade, tema/PDF e contrato das 17 chaves do `dashboard_data.json`. |
| [docs/decisoes_arquiteturais.md](docs/decisoes_arquiteturais.md)             | Registro de Decisões Arquiteturais (ADR-001 a ADR-006) com contexto, alternativas e consequências.                                 |
| [references/data_dictionary.md](references/data_dictionary.md)               | Dicionário de dados completo das dimensões, tabelas fato, marts Parquet e estruturas derivadas.                                    |
| [references/resolucao_4966_summary.md](references/resolucao_4966_summary.md) | Síntese normativa rápida da Resolução CMN nº 4.966 / IFRS 9 e Resolução BCB nº 352.                                                |
| [spec.md](spec.md)                                                           | Especificação técnica e negocial original (PRD) do projeto.                                                                        |
| [AGENTS.md](AGENTS.md)                                                       | Diretrizes de governança de domínio, personas especializadas e eval gates.                                                         |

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
│   ├── raw/                      # coletas/<timestamp>/ (singular/, bacen/ e manifest_sha256.json)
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

O estágio all consulta as fontes públicas e usa a mesma coleta na exportação. As etapas também podem ser acionadas com `--stage raw`, `--stage interim` ou `--stage processed` (e `--seed 42`). Para compilar diretamente o JSON do painel sem reescrever as camadas intermediárias:

```bash
uv run python -m src.analytics.data_exporter
```

### Visualização Local do Dashboard

```bash
uv run python -m http.server 8000 --directory dashboard
```

Abra `http://localhost:8000` no navegador.

### Verificação de Qualidade e Eval Gates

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

---

## 9. Autoria e Licença

Desenvolvido por [Alexsander Lopes Camargos](https://alcamargos.com/).

Este projeto é distribuído sob a [Apache License 2.0](LICENSE). Redistribuições e obras derivadas devem preservar os avisos de direitos autorais, o registro de modificações e a atribuição contida no arquivo [NOTICE](NOTICE).
