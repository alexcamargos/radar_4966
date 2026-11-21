# Radar 4966 — Plataforma de Inteligência em Risco de Crédito e Capital

Plataforma analítica e executiva voltada à Diretoria (CEO, CRO, CFO, CCO) e Conselhos de Cooperativas de Crédito para gestão de risco de crédito, perda esperada (*Expected Credit Loss* - ECL) e capital regulatório sob a vigência da **Resolução CMN nº 4.966 / IFRS 9** e **Resolução BCB nº 352**.

---

## 1. Visão Geral da Arquitetura

O projeto adota uma arquitetura de alta performance, 100% em código aberto e livre de dependências pesadas de frontend ou microsserviços proprietários:

* **Engine Analítico & Pipeline:** Python 3.12+ gerenciado pelo Astral `uv`, **DuckDB** para agregação analítica em SQL canônico, **PyArrow/Parquet** para persistência colunar e precisão monetária fixa (`Decimal(18, 2)`).
* **Arquitetura de Dados em Camadas (Medallion / CCDS v2):** Orquestrada por `src/pipeline.py` e centralizada em `src/config.py`, com segregação física entre `data/raw/` (com manifesto de integridade SHA-256), `data/interim/` (Parquet validado) e `data/processed/` (marts analíticos, banco DuckDB e `dashboard_data.json`).
* **Contratos de Dados:** Modelos formais estritos em **Pydantic V2** em `src/schemas/`.
* **Benchmarking Oficial Bacen:** Clientes para séries históricas do **IF.data** (SNCC, Singulares, SFN e Sicoob Credijequitinhonha) e **Relatório de Estabilidade Financeira (REF)** em `src/ingestion/`, incluindo o estudo de quebra estrutural da Resolução 4.966 em jan/2025.
* **Painel Executivo C-Level:** Aplicação web estática em HTML5 semântico, CSS3 corporativo puro (Dark Theme) e JavaScript Vanilla moderno (Chart.js) em `dashboard/`, estruturada em duas visões principais (Panorama Sistêmico Nacional com dados oficiais Bacen e Estudo de Caso Singular com 3 abas analíticas, modais executivos e exportação em PDF).

---

## 2. Estrutura do Projeto

```text
radar_4966/
├── .github/
│   └── workflows/
│       └── deploy-pages.yml     # CI/CD: testes e deploy do dashboard no GitHub Pages
├── pyproject.toml               # Dependências uv, pytest, ruff e mypy
├── spec.md                      # Especificação técnica e negocial (PRD)
├── agents.md                    # Diretrizes de IA, personas e eval gates
├── data/                        # Camadas Medallion (Raw -> Interim -> Processed)
│   ├── raw/                     # Dados brutos (singular, bacen) e manifest_sha256.json
│   ├── interim/                 # Tabelas validadas em Apache Parquet
│   └── processed/               # Marts Parquet, radar_4966.duckdb e dashboard_data.json
├── references/                  # Catálogo de dados, resumo 4.966 e perfil de calibração
├── dashboard/                   # Interface Web executiva (HTML5 / CSS3 / Vanilla JS)
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   └── data/
│       └── dashboard_data.json
├── src/
│   ├── config.py                # Caminhos centrais (Medallion) e parâmetros normativos
│   ├── pipeline.py              # Orquestrador CLI das camadas Raw, Interim e Processed
│   ├── schemas/                 # Contratos Pydantic V2 (dimensões, fatos e estudo SNCC)
│   ├── ingestion/               # Conectores Bacen e gerador sintético determinístico
│   ├── staging/                 # Motor de enquadramento 4.966 (Estágios 1, 2 e 3 e AP)
│   └── analytics/               # DuckDB, CoR 12M, Vintages e exportador do dashboard
└── tests/                       # Suíte completa de testes automatizados com pytest
```

---

## 3. Instalação e Execução com Astral `uv`

### Pré-requisitos
* Python 3.12+
* [Astral `uv`](https://github.com/astral-sh/uv)

### Instalação de dependências
```bash
uv sync
```

### Execução do Pipeline Analítico
Para executar o pipeline completo em 3 camadas (Raw -> Interim -> Processed) com auditoria SHA-256, materialização dos marts Parquet/DuckDB e atualização do dataset do dashboard:
```bash
uv run python -m src.pipeline --stage all
```
Também é possível acionar etapas isoladas (`--stage raw`, `--stage interim` ou `--stage processed`) ou gerar diretamente o JSON do dashboard via:
```bash
uv run python -m src.analytics.data_exporter
```

### Visualização do Dashboard C-Level
Inicie um servidor web local leve e abra no navegador:
```bash
uv run python -m http.server 8000 --directory dashboard
```
Acesse: [http://localhost:8000](http://localhost:8000)

---

## 4. Validação e Qualidade de Código (Eval Gates)

### Execução de toda a suíte de testes
```bash
uv run pytest
```

### Execução segmentada por etapa (Eval Gates)
* **Etapa 1 (Schemas e Ingestão):**
  ```bash
  uv run pytest tests/test_schemas.py tests/test_ingestion.py
  ```
* **Etapa 2 (Classificação 4.966):**
  ```bash
  uv run pytest tests/test_classifier_4966.py
  ```
* **Etapa 3 (Métricas Analíticas e Conciliação):**
  ```bash
  uv run pytest tests/test_analytics.py tests/test_reconciliation.py
  ```
* **Etapa 4 (Arquitetura Medallion e Pipeline End-to-End):**
  ```bash
  uv run pytest tests/test_data_architecture.py tests/test_pipeline.py
  ```

### Verificação de Tipagem Estrita e Estilo PEP 8
```bash
uv run ruff check src tests
uv run ruff format --check src tests
uv run mypy src tests
```
