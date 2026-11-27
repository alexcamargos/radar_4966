# Arquitetura de Engenharia e Dados (Radar 4966)

Este documento descreve a arquitetura de software, a topologia de persistência em camadas, os contratos de validação e o ciclo de entrega contínua do **Radar 4966**. O sistema foi desenhado para operar localmente e em pipelines de CI/CD sem dependência de infraestrutura de nuvem paga, servidores de aplicação pesados ou bancos transacionais externos.

---

## 1. Visão Geral do Fluxo Analítico

O processamento segue uma arquitetura de dados em três camadas (**Medallion**, inspirada no Cookiecutter Data Science v2), com fluxo unidirecional estrito (`raw -> interim -> processed`) orquestrado via linha de comando por [src/pipeline.py](../src/pipeline.py) e centralizado em [src/config.py](../src/config.py).

```mermaid
flowchart LR
    subgraph Fontes["Fontes e Geradores"]
        A1["IF.data Bacen (API Olinda)"]
        A2["REF Bacen (Semestral e Estudo SNCC)"]
        A3["Gerador Determinístico (seed=42)"]
    end

    subgraph Raw["Camada Bronze (data/raw/coletas/<execução>/)"]
        R1["singular/*.json e *.jsonl"]
        R2["bacen/ifdata e bacen/ref"]
        R3["manifest_sha256.json"]
    end

    subgraph Interim["Camada Silver (data/interim/)"]
        I1["Validação Pydantic V2 (strict=True)"]
        I2["Regras Res. CMN 4.966"]
        I3["7 Tabelas Staging em Parquet"]
    end

    subgraph Processed["Camada Gold (data/processed/)"]
        P1["radar_4966.duckdb"]
        P2["6 Marts em data/processed/marts/"]
        P3["dashboard_data.json"]
    end

    subgraph Frontend["Painel Executivo (dashboard/)"]
        F1["HTML5 / CSS3 / Vanilla JS"]
        F2["Chart.js e Simulador What-If"]
    end

    A1 --> R2
    A2 --> R2
    A3 --> R1
    R1 --> R3
    R2 --> R3
    R3 -->|Auditoria SHA-256| I1
    I1 --> I2 --> I3
    I3 -->|read_parquet| P1
    P1 --> P2
    P1 --> P3
    P3 -->|Sync| F1 --> F2
```

### Princípios Arquiteturais

* **Unidirecionalidade de leitura e escrita:** A camada `interim` lê exclusivamente de `raw`; a camada `processed` lê exclusivamente de `interim`. O frontend web consome apenas o artefato compilado `dashboard/data/dashboard_data.json`.
* **Auditoria criptográfica de entrada:** Todo arquivo persistido em `data/raw/coletas/<execução>/` tem seu hash SHA-256 registrado no `manifest_sha256.json` da respectiva coleta. Antes de iniciar o processamento da camada `interim`, o pipeline recalcula cada hash e interrompe a execução com `ValueError` em caso de adulteração ou corrupção.
* **Precisão monetária fixa:** Valores financeiros e saldos contábeis utilizam `Decimal(18, 2)` e parâmetros probabilísticos (`PD`, `LGD` e taxas agregadas) utilizam `Decimal(6, 4)`, com arredondamento `ROUND_HALF_UP`. A serialização para `float` ocorre apenas na fronteira final de exportação JSON.
* **Reprodutibilidade determinística:** A semente `DEFAULT_SEED = 42` em [src/config.py](../src/config.py) garante geração idêntica de contratos, dimensões, marts e KPIs em qualquer ambiente local ou de integração contínua.

---

## 2. Topologia de Dados e Persistência

Todos os caminhos físicos são definidos em [src/config.py](../src/config.py) e verificados automaticamente por [tests/test_data_architecture.py](../tests/test_data_architecture.py).

| Camada | Diretório | Formato | Artefatos Materializados | Responsabilidade |
| :--- | :--- | :--- | :--- | :--- |
| **Lookup Externo** | `data/external/` | JSON | `credijequitinhonha_calibration_profile.json` | Perfil público curado de calibração institucional (versionado no repositório). |
| **Bronze (Raw)** | `data/raw/coletas/<execução>/singular/` | JSON / JSONL | `carteira_mensal.jsonl`, `dre_gerencial.json`, `associados.json`, `linhas_credito.json`, `calendario.json` | Armazenamento bruto imutável da cooperativa singular. |
| **Bronze (Raw)** | `data/raw/coletas/<execução>/bacen/` | JSON / XLSX | Respostas paginadas do IF.data, planilha do REF e extratos estruturados | Respostas originais e indicadores obtidos do Banco Central. |
| **Auditoria Raw** | `data/raw/coletas/<execução>/` | JSON | `manifest_sha256.json` | Hashes SHA-256, tamanho, fontes e horário da coleta. |
| **Silver (Interim)** | `data/interim/` | Apache Parquet | `calendario_staging.parquet`, `associados_staging.parquet`, `linhas_credito_staging.parquet`, `carteira_staging.parquet`, `dre_staging.parquet`, `ifdata_staging.parquet`, `ref_staging.parquet` | Dados validados via Pydantic V2, auditados quanto às regras da Res. 4.966 e tipados em formato colunar via PyArrow. |
| **Gold (Processed)** | `data/processed/` | DuckDB / JSON | `radar_4966.duckdb`, `dashboard_data.json` | Catálogo analítico SQL persistido e payload executivo completo. |
| **Gold (Marts)** | `data/processed/marts/` | Apache Parquet | `f_carteira_mensal.parquet`, `f_dre_gerencial.parquet`, `f_ifdata_sncc.parquet`, `f_ref_macro_bcb.parquet`, `vintages_mob.parquet`, `metricas_consolidadas.parquet` | Marts colunares prontos para consumo analítico externo ou auditoria. |
| **Entrega Web** | `dashboard/data/` | JSON | `dashboard_data.json` | Cópia sincronizada do dataset consolidado servida pelo frontend estático. |

> **Higiene de versionamento:** O arquivo [.gitignore](../.gitignore) exclui os arquivos gerados em `data/**`, `*.parquet` e `*.duckdb`, preservando os marcadores `.gitkeep` das folhas de diretório e o lookup curado `data/external/credijequitinhonha_calibration_profile.json`. O arquivo `dashboard/data/dashboard_data.json` é versionado e atualizado no CI para viabilizar o deploy estático no GitHub Pages.

---

## 3. Modelo Dimensional (Star Schema)

O núcleo analítico no DuckDB segue um esquema estrela composto por três dimensões e quatro tabelas fato (duas internas da singular e duas externas do Banco Central).

```mermaid
erDiagram
    d_Calendario ||--o{ f_Carteira_Mensal : "data_fechamento"
    d_Calendario ||--o| f_DRE_Gerencial : "data_fechamento"
    d_Calendario ||--o{ f_IFData_SNCC : "data_trimestre"
    d_Calendario ||--o{ f_REF_Macro_BCB : "data_semestre"
    d_Associado ||--o{ f_Carteira_Mensal : "id_associado"
    d_LinhaCredito ||--o{ f_Carteira_Mensal : "id_linha"

    d_Calendario {
        date data PK
        int ano
        string mes_ano
        string trimestre
    }

    d_Associado {
        int id_associado PK
        string tipo_pessoa
        string segmento_cooperado
        date data_admissao
        int rating_interno_comportamental
    }

    d_LinhaCredito {
        int id_linha PK
        string nome_linha
        string grupo_modalidade
        string tipo_garantia_predominante
    }

    f_Carteira_Mensal {
        date data_fechamento PK
        int id_contrato PK
        int id_associado FK
        int id_linha FK
        date data_concessao
        decimal saldo_devedor_contabil
        int dias_atraso
        decimal saldo_vencido_over90
        int indicador_renegociacao
        int indicador_ativo_problematico
        int estagio_contabil
        decimal probabilidade_default_pd
        decimal loss_given_default_lgd
        decimal saldo_provisao_constituida
    }

    f_DRE_Gerencial {
        date data_fechamento PK
        decimal despesa_pdd_mes
        decimal recuperacao_credito_mes
        decimal despesa_liquida_pdd_mes
        decimal saldo_carteira_total
        decimal sobras_liquidas_exercicio
        decimal patrimonio_referencia_pr
        decimal rwa_total
    }

    f_IFData_SNCC {
        date data_trimestre PK
        string segmento_analise PK
        decimal carteira_total_bacen
        decimal provisao_total_bacen
        decimal ativo_problematico_bacen
        decimal ap_over90_bacen
        decimal percentual_ap_ifdata
        decimal percentual_provisao_ifdata
    }

    f_REF_Macro_BCB {
        date data_semestre PK
        string segmento PK
        decimal taxa_perda_esperada_estimada
        decimal indice_cobertura_perda_esperada
        decimal custo_credito_12m_percentual
    }
```

O catálogo detalhado de colunas, restrições e domínios está mantido em [docs/data_dictionary.md](data_dictionary.md).

---

## 4. Arquitetura Modular do Pacote `src/`

O código-fonte Python é organizado por responsabilidade de domínio em quatro subpacotes e dois módulos de coordenação:

| Módulo | Caminho | Responsabilidades Principais |
| :--- | :--- | :--- |
| **Configuração** | [src/config.py](../src/config.py) | Centraliza constantes de diretórios Medallion, `DEFAULT_SEED = 42`, `DATA_MARCO_4966 = 2025-01-01`, `DATA_CORTE_ANALISE = 2026-06-30` e a rotina `garantir_diretorios()`. |
| **Schemas de Dimensões** | [src/schemas/dimensions.py](../src/schemas/dimensions.py) | Enums (`TipoPessoaEnum`, `SegmentoCooperadoEnum`, `GrupoModalidadeBacenEnum`, `TipoGarantiaEnum`) e modelos Pydantic V2 estritos (`DimCalendarioSchema`, `DimAssociadoSchema`, `DimLinhaCreditoSchema`). |
| **Schemas de Fatos** | [src/schemas/facts.py](../src/schemas/facts.py) | Modelos Pydantic V2 para carteira, DRE, IF.data, REF e o estudo regulatório de quebra estrutural (`EstudoQuebra4966SNCCSchema`, `PontoSerieQuebraSNCCSchema`, `CustoProvisaoBenchmarkSchema`). |
| **Cliente IF.data** | [src/ingestion/ifdata_client.py](../src/ingestion/ifdata_client.py) | Consulta o tipo de instituição 1 no IF.data. Agrega os relatórios 2 e 16 e identifica as singulares no cadastro. |
| **Cliente REF** | [src/ingestion/ref_client.py](../src/ingestion/ref_client.py) | Baixa o anexo estatístico oficial e extrai AP mensal por segmento, cobertura e custo com provisões. |
| **Gerador Determinístico** | [src/ingestion/synthetic_generator.py](../src/ingestion/synthetic_generator.py) | Produz 78 competências mensais (`01/2020` a `06/2026`), 360 associados anonimizados e 7 linhas de crédito calibradas às 27 âncoras oficiais do IF.data (`ANCORAS_OFICIAIS_IFDATA`), com conciliação exata de centavos entre carteira e DRE e inclusão de 3 contratos limítrofes regulatórios. |
| **Motor 4.966** | [src/staging/classifier_4966.py](../src/staging/classifier_4966.py) | Implementa `MotorClassificador4966`: regras determinísticas de Estágios 1, 2 (SICR) e 3 (AP), cálculo de ECL com `ROUND_HALF_UP`, classificação em lote e matrizes de safras mensais e anuais por MOB. |
| **Motor Analítico DuckDB** | [src/analytics/metrics.py](../src/analytics/metrics.py) | Executa consultas SQL colunares sobre PyArrow/Parquet: KPIs de fechamento, série histórica com detecção de cruzamento `Prov% < AP%`, distribuição de estágios, decomposição do AP, CoR 12M móvel, dispersão por linha, resumo ECL por estágio, matriz de migração 3x3, ponte DRE-Capital 12M e auditoria de conciliação contábil. |
| **Exportador de Dados** | [src/analytics/data_exporter.py](../src/analytics/data_exporter.py) | Orquestra a compilação das 17 estruturas executivas em `dashboard_data.json`, convertendo recursivamente `Decimal` e `date` na serialização final. |
| **Orquestrador CLI** | [src/pipeline.py](../src/pipeline.py) | Interface de linha de comando (`--stage all|raw|interim|processed`, `--seed`) executando `ingest_raw`, `process_interim`, `build_processed` e `run_full_pipeline`. |

---

## 5. Governança de Qualidade, Tipagem e Exceções

A configuração de qualidade está centralizada em [pyproject.toml](../pyproject.toml) e gerenciada exclusivamente via Astral `uv`:

* **Validação de Contratos:** Todos os modelos Pydantic operam com `ConfigDict(strict=True)`, bloqueando coerções implícitas que possam mascarar erros de tipo ou de escala decimal.
* **Tipagem Estática (`mypy`):** `disallow_untyped_defs = true`, `check_untyped_defs = true`, `no_implicit_optional = true` e plugin `pydantic.mypy` aplicados sobre `src` e `tests`.
* **Lint e Formatação (`ruff`):** Regras `E`, `W`, `F`, `I`, `D` (convenção Google para docstrings), `UP` (Python 3.12), `B`, `BLE001` (proibição de `except Exception` genérico), `SIM` e `RUF`, com largura de linha de 100 caracteres.
* **Tratamento Explícito de Exceções:** Tanto nos clientes Bacen (`httpx.HTTPError`, `httpx.InvalidURL`, `OSError`, `ValueError`, `KeyError`, `RuntimeError`) quanto no orquestrador CLI (`OSError`, `ValueError`, `RuntimeError`, `duckdb.Error`), apenas exceções de domínio esperadas são capturadas, sempre com registro em log (`logger.warning`) ou saída controlada.
* **Suíte de Testes (`pytest`):** Testes puramente baseados em funções (sem `unittest`), uso exclusivo de `pytest-mock` (`mocker`) e piso mínimo de cobertura configurado em `fail_under = 80` (`pytest-cov`). Na validação atual, os **66 testes** são aprovados junto com `ruff check`, `ruff format --check` e `mypy src tests` (23 arquivos-fonte).

---

## 6. Integração e Entrega Contínua (CI/CD)

O workflow [.github/workflows/deploy-pages.yml](../.github/workflows/deploy-pages.yml) automatiza a validação e a publicação estática do painel no GitHub Pages sempre que há alterações em `src/**`, `dashboard/**`, `pyproject.toml`, `uv.lock` ou no próprio workflow na branch `main`:

1. Instala Astral `uv` (`astral-sh/setup-uv@v7`) e Python 3.12 com cache habilitado.
2. Restaura o ambiente exatamente conforme o lockfile (`uv sync --frozen`).
3. Executa lint, formatação e tipagem estrita (`uv run ruff check src tests`, `uv run ruff format --check src tests` e `uv run mypy src tests`).
4. Executa toda a suíte automatizada (`uv run pytest`).
5. Valida a integridade do snapshot oficial publicado em `dashboard/data/dashboard_data.json` (com opção de reconsulta ao vivo via `workflow_dispatch` usando `refresh_bcb=true`).
6. Publica o diretório `dashboard/` diretamente como artefato estático no GitHub Pages (`actions/deploy-pages@v5`).
