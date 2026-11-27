# Registro de Decisões Arquiteturais (ADRs)

Este registro documenta as principais decisões técnicas adotadas no **Radar 4966**, os trade-offs avaliados e as evidências diretas na base de código.

---

## ADR-001: Arquitetura Medallion com Fluxo Unidirecional e Manifesto SHA-256

* **Status:** Aceita e implementada.
* **Contexto:** Pipelines analíticos financeiros perdem rastreabilidade quando scripts soltos sobrescrevem arquivos brutos ou misturam ingestão, validação e agregação no mesmo passo.
* **Decisão:** Segregar fisicamente os dados em três camadas (`data/raw/`, `data/interim/`, `data/processed/`) gerenciadas centralmente por [src/config.py](../src/config.py) e orquestradas via CLI em [src/pipeline.py](../src/pipeline.py). Na camada `raw`, gravar `manifest_sha256.json` contendo hash SHA-256, tamanho e contagem de registros de cada arquivo; auditar os hashes obrigatoriamente antes de carregar a camada `interim`.
* **Alternativas Consideradas:** Processamento em memória ponta a ponta sem persistência intermediária; banco relacional único sem separação de camadas.
* **Consequências:**
  * Qualquer adulteração nos arquivos brutos interrompe o pipeline com `ValueError` antes de contaminar marts ou indicadores (validado por `test_process_interim_deteccao_adulteracao_hash`).
  * Cada etapa (`--stage raw|interim|processed|all`) pode ser reexecutada ou auditada de forma independente.

---

## ADR-002: Precisão Monetária Fixa (`Decimal`) e Contratos Pydantic V2 Estritos

* **Status:** Aceita e implementada.
* **Contexto:** Cálculos de carteira, provisão e balancete COSIF/Bacen em ponto flutuante binário (`float`) introduzem resíduos de centavos que reprovam conciliações contábeis e auditorias.
* **Decisão:** Adotar `Decimal(18, 2)` para saldos financeiros, `Decimal(6, 4)` para parâmetros probabilísticos (`PD`, `LGD` e taxas agregadas), arredondamento explícito `ROUND_HALF_UP` e contratos Pydantic V2 com `ConfigDict(strict=True)` em [src/schemas/dimensions.py](../src/schemas/dimensions.py) e [src/schemas/facts.py](../src/schemas/facts.py).
* **Alternativas Consideradas:** Uso de `float64` com arredondamento apenas na camada de exibição; validação tardia via assertions em DataFrames.
* **Consequências:**
  * Conciliação exata ao centavo em todas as 78 competências entre `f_Carteira_Mensal` e `f_DRE_Gerencial` (verificada continuamente por [tests/test_reconciliation.py](../tests/test_reconciliation.py)).
  * Erros de escala ou tipo são bloqueados imediatamente na fronteira de ingestão/staging.

---

## ADR-003: DuckDB e Apache Parquet como Motor Analítico Embarcado

* **Status:** Aceita e implementada.
* **Contexto:** O projeto exige consultas analíticas expressivas (janelas móveis de 12 meses para CoR, *self-joins* para matriz de migração 3x3, agregações por linha com crescimento 12M e auditoria de conciliação) com baixa latência e portabilidade total.
* **Decisão:** Utilizar **DuckDB** alimentado por tabelas **PyArrow / Apache Parquet** em [src/analytics/metrics.py](../src/analytics/metrics.py) e materializar o catálogo `data/processed/radar_4966.duckdb` junto a seis marts Parquet em `data/processed/marts/`.
* **Alternativas Consideradas:** PostgreSQL em container Docker; agregações puras em Pandas/Python.
* **Consequências:**
  * Zero infraestrutura externa para desenvolvimento local e execução de CI.
  * Consultas SQL declarativas legíveis e auditáveis, mantendo fidelidade direta às fórmulas regulatórias do PRD ([spec.md](../spec.md)).

---

## ADR-004: Frontend Nativo Zero-Framework e Compilação Estática em JSON

* **Status:** Aceita e implementada.
* **Contexto:** Painéis construídos sobre pilhas pesadas (React/Next.js + API backend dedicada) elevam o custo de manutenção, introduzem vulnerabilidades de dependências npm e exigem servidores ativos para demonstração ou publicação.
* **Decisão:** Construir [dashboard/](../dashboard/) em HTML5 semântico, CSS3 puro com Design Tokens e JavaScript Vanilla (ES Modules + Chart.js), consumindo o artefato estático `dashboard/data/dashboard_data.json` compilado pelo pipeline Python.
* **Alternativas Consideradas:** Streamlit/Dash; SPA em React + FastAPI.
* **Consequências:**
  * Deploy estático gratuito e automatizado no GitHub Pages via [.github/workflows/deploy-pages.yml](../.github/workflows/deploy-pages.yml).
  * Controle fino sobre tema Claro/Escuro, impressão PDF (incluindo modais isolados), acessibilidade de teclado e responsividade do simulador What-If no navegador sem round-trips ao servidor.
  * Trade-off assumido: ausência de consultas ad-hoc arbitrárias fora dos recortes pré-compilados no JSON, mitigado pela riqueza das 17 chaves agregadas e filtros no cliente.

---

## ADR-005: Separação Transparente entre Dados Oficiais Bacen e Sandbox Sintético Calibrado

* **Status:** Aceita e implementada.
* **Contexto:** Carteiras reais de cooperativas de crédito contêm informações sigilosas protegidas pela Lei Complementar nº 105/2001 e pela LGPD, impossibilitando o versionamento de contratos reais em repositório público. Ao mesmo tempo, um projeto de portfólio sem lastro empírico perde relevância executiva.
* **Decisão:** Combinar dados públicos oficiais do Banco Central — série trimestral do IF.data do Sicoob Credijequitinhonha (`71243034`), perfil de calibração em [data/external/credijequitinhonha_calibration_profile.json](../data/external/credijequitinhonha_calibration_profile.json) e estudo de quebra da Res. 4.966 no SNCC (REF out/2026) — com um gerador contratual sintético determinístico (`SyntheticDataGenerator(seed=42)`) calibrado às 27 âncoras oficiais de carteira, PR, RWA, sobras, mix setorial e composição PF/PJ, rotulando explicitamente essa fronteira tanto na documentação quanto na barra de governança do dashboard.
* **Alternativas Consideradas:** Base inteiramente fictícia sem referência institucional; dependência exclusiva de chamadas HTTP ao vivo para o portal Bacen (frágil em CI/offline).
* **Consequências:**
  * Conformidade plena com sigilo bancário e LGPD, com chaves de cooperados anonimizadas.
  * Cada execução de produção consulta o IF.data e o anexo do REF. O manifesto registra a coleta. Respostas simuladas são usadas nos testes automatizados.

---

## ADR-006: Governança de Engenharia por Eval Gates e Exceções Específicas

* **Status:** Aceita e implementada.
* **Contexto:** Em motores regulatórios de crédito, regressões silenciosas em regras de estágio, conciliação de centavos ou tratamento genérico de falhas comprometem a confiabilidade da entrega.
* **Decisão:** Estruturar a validação em quatro Eval Gates automatizados em `pytest` (cobertura mínima de 80% via `pytest-cov`, uso exclusivo de `pytest-mock`), tipagem estática rigorosa em `mypy` (`disallow_untyped_defs = true`, plugin `pydantic.mypy`) e linting em `ruff` com regra `BLE001` habilitada para proibir capturas cegas de exceção (`except Exception`).
* **Alternativas Consideradas:** Testes manuais pontuais; uso de `unittest` e permissividade de tipos.
* **Consequências:**
  * Toda alteração na branch `main` só alcança o GitHub Pages após aprovação integral da suíte automatizada no GitHub Actions.
  * Falhas de rede, E/S ou banco são tratadas por exceções de domínio explícitas e registradas em log.
