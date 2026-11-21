# Metodologia Regulatória e Quantitativa (Resolução CMN nº 4.966 e BCB nº 352)

Este documento detalha as regras normativas, as formulações matemáticas, as consultas analíticas e o processo de calibração adotados no **Radar 4966**.

---

## 1. Fundamento Regulatório: Da Perda Incorrida à Perda Esperada

A partir de **1º de janeiro de 2025**, a **Resolução CMN nº 4.966** (alinhada ao padrão internacional IFRS 9) e a **Resolução BCB nº 352** substituíram o antigo arcabouço da Resolução CMN nº 2.682 no Sistema Financeiro Nacional e no Sistema Nacional de Crédito Cooperativo (SNCC).

| Dimensão | Regime Anterior (Res. CMN nº 2.682) | Regime Atual (Res. CMN nº 4.966 / BCB nº 352) |
| :--- | :--- | :--- |
| **Paradigma Contábil** | Perda incorrida (*ex-post*), baseada principalmente em faixas rígidas de atraso (15 a 180 dias, níveis AA a H). | Perda esperada prospectiva (*Expected Credit Loss* - ECL), reconhecida desde a originação com fatores *forward-looking*. |
| **Estrutura de Risco** | Nove níveis de risco (AA a H) com percentuais mínimos fixos por faixa de atraso. | Três estágios de risco de crédito: **Estágio 1** (ECL 12M), **Estágio 2** (SICR / ECL *Lifetime*) e **Estágio 3** (Ativo Problemático / ECL *Lifetime*). |
| **Conceito de Estresse Severo** | Foco operacional na inadimplência clássica acima de 90 dias (Over90). | **Ativo Problemático (AP):** engloba atraso > 90 dias, reestruturações por dificuldade financeira (*forbearance*) e deterioração objetiva de crédito. |
| **Impacto no Capital** | Reconhecimento gradual acompanhando o envelhecimento do atraso. | Ajuste inicial no balanço de abertura (01/01/2025) sobre o Patrimônio Líquido, com escalonamento prudencial no Patrimônio de Referência entre 2025 e 2028 (25% / 50% / 75% / 100%) conforme Res. BCB nº 352. |

---

## 2. Regras Determinísticas de Enquadramento em Estágios

A classificação das operações é implementada em [src/staging/classifier_4966.py](../src/staging/classifier_4966.py) pela classe `MotorClassificador4966`. A avaliação segue ordem estrita de precedência (Estágio 3 -> Estágio 2 -> Estágio 1) para eliminar ambiguidades.

```mermaid
flowchart TD
    IN["Operação de Crédito"] --> C3{"DPD > 90 OU Renegociação = 1 OU Rating = 10 OU Perda Objetiva?"}
    C3 -->|Sim| S3["Estágio 3 (AP = 1, PD = 100%, ECL Lifetime)"]
    C3 -->|Não| C2{"31 <= DPD <= 90 OU Delta Rating >= 2 OU PD_atual / PD_origem >= 2,5?"}
    C2 -->|Sim| S2["Estágio 2 (SICR, AP = 0, ECL Lifetime)"]
    C2 -->|Não| S1["Estágio 1 (Risco Inicial, AP = 0, ECL 12M)"]
```

### Critérios Codificados

1. **Estágio 3 (Ativo Problemático / Default):** Enquadra-se qualquer operação que satisfaça ao menos uma condição:
   * `dias_atraso > 90`;
   * `indicador_renegociacao == 1` (*forbearance* por dificuldade financeira);
   * `rating_comportamental_atual == 10` (pior nível da escala interna 1 a 10);
   * `indicio_objetivo_perda == True` (falência, recuperação judicial ou insolvência).
   * **Invariante regulatória:** $\text{indicador\_ativo\_problematico} = 1 \iff \text{estagio\_contabil} = 3$, com $\text{PD} = 1{,}0000$ (100%) e registro de `saldo_vencido_over90 = saldo_devedor_contabil` sempre que `dias_atraso > 90`.

2. **Estágio 2 (Aumento Significativo de Risco de Crédito - SICR):** Operações fora do Estágio 3 que atendam a pelo menos um critério:
   * Atraso entre 31 e 90 dias (`31 <= dias_atraso <= 90`);
   * Rebaixamento comportamental $\Delta \text{Rating} = \text{Rating}_{\text{atual}} - \text{Rating}_{\text{origem}} \ge 2$;
   * Aumento relativo de PD: $\text{PD}_{\text{atual}} / \text{PD}_{\text{origem}} \ge 2{,}5$ (com $\text{PD}_{\text{origem}} > 0$).

3. **Estágio 1 (Risco Inicial):** Operações adimplentes ou com atraso de até 30 dias sem disparo de SICR.

### Casos Limítrofes Obrigatórios na Base

O gerador em [src/ingestion/synthetic_generator.py](../src/ingestion/synthetic_generator.py) fixa três contratos de controle (`id_contrato` 1, 2 e 3) presentes ao longo da série para validação contínua das fronteiras da norma:

| Contrato | Condição Injetada | Estágio Esperado | AP | Over90 | Objetivo do Teste |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `id_contrato = 1` | 35 dias de atraso, sem renegociação | Estágio 2 | 0 | R$ 0,00 | Validar gatilho SICR sem contaminação de AP. |
| `id_contrato = 2` | 0 dias de atraso, `indicador_renegociacao = 1` | Estágio 3 | 1 | R$ 0,00 | Comprovar que *forbearance* gera AP mesmo sem atraso. |
| `id_contrato = 3` | 95 dias de atraso, sem renegociação | Estágio 3 | 1 | Saldo integral | Validar classificação em Estágio 3 e captura de Over90. |

---

## 3. Formulação Matemática dos Indicadores

Todos os cálculos abaixo são executados em SQL no DuckDB ([src/analytics/metrics.py](../src/analytics/metrics.py)) ou em aritmética `Decimal` no motor de classificação ([src/staging/classifier_4966.py](../src/staging/classifier_4966.py)).

### 3.1 Perda Esperada (ECL) e Índice de Cobertura

Para cada contrato $i$ na competência $t$:

$$
\text{ECL}_i = \text{Saldo\_Devedor\_Contabil}_i \times \text{PD}_i \times \text{LGD}_i
$$

No Estágio 1 utiliza-se $\text{PD}_{12M}$; nos Estágios 2 e 3 utiliza-se $\text{PD}_{\text{Lifetime}}$ (com $\text{PD} = 1{,}0000$ no Estágio 3). O arredondamento é feito operação a operação para duas casas decimais (`ROUND_HALF_UP`).

O **Índice de Cobertura da Perda Esperada** (comparável ao REF do Banco Central) é:

$$
\text{Cobertura\_ECL}_t = \frac{\sum_i \text{Provisao\_Constituida}_{i,t}}{\sum_i (\text{EAD}_{i,t} \times \text{PD}_{i,t} \times \text{LGD}_{i,t})}
$$

### 3.2 Taxa de AP, Provisão, Gap de Cobertura e Over90

$$
\text{AP\%}_t = \frac{\sum_{i \in \text{AP}} \text{Saldo}_{i,t}}{\sum_i \text{Saldo}_{i,t}} \times 100
\qquad
\text{Prov\%}_t = \frac{\sum_i \text{Provisao}_{i,t}}{\sum_i \text{Saldo}_{i,t}} \times 100
$$

$$
\text{Gap\_Cobertura}_t = \text{Prov\%}_t - \text{AP\%}_t
\qquad
\text{Over90\_no\_AP\%}_t = \frac{\sum_{i: \text{DPD}_i > 90} \text{Saldo}_{i,t}}{\sum_{i \in \text{AP}} \text{Saldo}_{i,t}} \times 100
$$

A detecção de inflexão histórica (`cruzamento_alerta`) sinaliza o primeiro mês $t$ em que a série transita de $\text{Prov\%}_{t-1} \ge \text{AP\%}_{t-1}$ para $\text{Prov\%}_t < \text{AP\%}_t$.

### 3.3 Decomposição Estrutural do Ativo Problemático

O estoque de Estágio 3 na data-base é particionado em três fatias mutuamente exclusivas cuja soma iguala exatamente o total de AP:

1. **Atraso Prolongado (Over90):** contratos com `dias_atraso > 90`.
2. **Renegociação por Estresse (Forbearance):** contratos com `indicador_renegociacao = 1` e `dias_atraso <= 90`.
3. **Deterioração de Rating e Perda Objetiva:** demais contratos com `indicador_ativo_problematico = 1`, `dias_atraso <= 90` e `indicador_renegociacao = 0`.

### 3.4 Custo de Crédito Móvel em 12 Meses (Cost of Risk - CoR 12M)

Apurado sobre `f_DRE_Gerencial` com janela móvel de 12 meses e anualização proporcional para as 11 competências iniciais da série ($n_t = \min(t, 12)$):

$$
\text{CoR}_{12M, t} = \frac{\left(\sum_{k=t-n_t+1}^{t} \text{Despesa\_Liquida\_PDD}_k\right) \times \frac{12}{n_t}}{\frac{1}{n_t} \sum_{k=t-n_t+1}^{t} \text{Saldo\_Carteira\_Total}_k} \times 100
$$

Com a identidade contábil estrita verificada mês a mês:

$$
\text{Despesa\_Liquida\_PDD}_t = \text{Despesa\_PDD\_Mes}_t - \text{Recuperacao\_Credito\_Mes}_t
$$

### 3.5 Matriz de Migração de Estágios (Roll-Rate 3x3)

Compara os contratos ativos simultaneamente na competência anterior ($t-1$) e na competência de destino ($t$), classificando cada transição $(s_{t-1} \to s_t)$ em quatro movimentos agregados:

* **Estável:** $s_{t-1} = s_t$ (diagonal principal).
* **Deterioração SICR:** $1 \to 2$.
* **Novo Default:** $1 \to 3$ ou $2 \to 3$.
* **Cura de Crédito:** $s_t < s_{t-1}$ ($2 \to 1$, $3 \to 2$ ou $3 \to 1$).

### 3.6 Análise de Safras (Vintage Analysis por MOB)

Para cada contrato com `data_fechamento >= data_concessao`, calcula-se a idade em meses (*Months on Book*):

$$
\text{MOB} = (\text{ano}_{\text{fech}} - \text{ano}_{\text{conc}}) \times 12 + (\text{mês}_{\text{fech}} - \text{mês}_{\text{conc}})
$$

O motor consolida o saldo total, o saldo em AP e a taxa de AP para $\text{MOB} \in \{1, 3, 6, 12, 24\}$, tanto por safra mensal (`YYYY-MM`) quanto por safra anual (`Safra YYYY`).

### 3.7 Ponte Econômico-Financeira 12M e Simulador What-If de Capital

Na ponte 12M, o Índice de Basileia e a folga sobre o piso regulatório Bacen (10,50%) são dados por:

$$
\text{Basileia\%} = \frac{\text{PR}}{\text{RWA}} \times 100
\qquad
\text{Margem\_Solvencia} = \text{Basileia\%} - 10{,}50\text{ p.p.}
$$

No simulador interativo do frontend ([dashboard/app.js](../dashboard/app.js)), dado um choque marginal de Ativo Problemático $\Delta \text{AP\%} \in [0{,}5\%; 3{,}0\%]$ e uma severidade efetiva $\text{LGD\%} \in [35\%; 70\%]$ (inicializada pelo LGD médio ponderado real do Estágio 3, atualmente `46,18%`, arredondado para `46%`):

$$
\Delta \text{AP}_{\text{R\$}} = \text{Carteira\_Total} \times \frac{\Delta \text{AP\%}}{100}
\qquad
\Delta \text{PDD} = \Delta \text{AP}_{\text{R\$}} \times \frac{\text{LGD\%}}{100}
$$

$$
\text{Sobras\_12M}_{\text{proj}} = \text{Sobras\_12M}_{\text{base}} - \Delta \text{PDD}
\qquad
\text{Basileia}_{\text{proj}} = \frac{\text{PR}_{\text{base}} - \Delta \text{PDD}}{\text{RWA}_{\text{base}}} \times 100
$$

---

## 4. Transparência de Dados: Fontes Oficiais vs. Base Sintética Calibrada

Para respeitar integralmente a Lei Complementar nº 105/2001 (Sigilo Bancário) e a LGPD, o projeto separa explicitamente três naturezas de dados:

1. **Séries Públicas Oficiais do Banco Central do Brasil:**
   * **Sicoob Credijequitinhonha (CNPJ `71.243.034/0001-55`, código BCB `71243034`, sede Capelinha-MG, segmento prudencial S5):** Série trimestral oficial extraída do IF.data (`03/2020` a `06/2026`, 26 trimestres) armazenada em `SERIE_OFICIAL_CREDIJEQUITINHONHA_IFDATA` ([src/ingestion/ifdata_client.py](../src/ingestion/ifdata_client.py)) e perfil institucional em [references/credijequitinhonha_calibration_profile.json](../references/credijequitinhonha_calibration_profile.json). Na data-base `2026-06-30`: Ativo Total de R$ 881,78 milhões, Carteira Ativa SCR de R$ 258,12 milhões, PR de R$ 159,37 milhões, RWA Total de R$ 392,26 milhões e Índice de Basileia de 40,63%.
   * **Estudo de Quebra Estrutural da Resolução 4.966 no SNCC (`REFClient.obter_estudo_quebra_4966_sncc`):** Série mensal oficial de AP do SNCC (`dez/22` a `jun/26`, 43 pontos) e três janelas de Custo de Provisão 12M (4,20% em dez/24, 3,50% em dez/25 e 4,20% em jun/26), referenciadas ao REF out/2026 (Anexo Estatístico, gráficos 1.2.2.17 e 1.2.3.5).

2. **Fallbacks Macroprudenciais Offline (SFN, SNCC e Singulares):**
   * `IFDataClient` e `REFClient` tentam consulta HTTP remota ao Bacen via `httpx`. Em ambientes sem acesso externo ou no CI, utilizam séries determinísticas offline calibradas às grandezas históricas de 2020 a 06/2026 (26 trimestres de IF.data e 13 semestres de REF).

3. **Carteira Contratual e DRE Sintéticas Calibradas (`seed=42`):**
   * Os contratos individuais em `f_Carteira_Mensal` e a DRE mensal em `f_DRE_Gerencial` (78 competências, `01/2020` a `06/2026`) são sintéticos e gerados por `SyntheticDataGenerator(seed=42)`.
   * A cada mês, o volume da carteira, o Patrimônio de Referência, o RWA e as sobras mensais são ancorados por interpolação linear sobre as 27 âncoras oficiais do IF.data (`ANCORAS_OFICIAIS_IFDATA`), com reescalonamento exato e conciliação auditada sem divergência de centavos (`auditar_conciliacao_carteira_balancete()` retorna lista vazia).
   * A estrutura de 7 linhas de crédito replica o mix setorial oficial de `06/2026` (~62,1% Capital de Giro PJ, ~24,7% Crédito Rural, ~13,2% Consumo PF, 0% Habitacional) e a divisão PF/PJ (~64,6% PJ / ~35,4% PF).

### Parâmetros de LGD Estrutural por Garantia

| Tipo de Garantia Predominante | LGD Aplicado | Linhas de Crédito Associadas |
| :--- | :---: | :--- |
| Penhor Agrícola | `38,00%` | Crédito Rural Custeio e Comercialização |
| Alienação Fiduciária | `42,00%` | Capital de Giro e Investimento PJ; Crédito Rural Investimento Agroindustrial; Veículos e Consignado PF |
| Fidejussória (Aval / Fiança) | `50,00%` | Capital de Giro Rotativo PJ; Recebíveis e Conta Garantida PJ |
| Limpa (Sem Garantia Real) | `65,00%` | Empréstimo Pessoal PF e Cartões |

### Fechamento Conciliado de Referência (`2026-06-30`, `seed=42`)

| Indicador | Valor Apurado no Motor | Observação |
| :--- | :---: | :--- |
| Carteira Classificada Ativa | R$ 258.119.113,18 | Conciliada ao centavo com `f_DRE_Gerencial` |
| Estágio 1 (410 contratos) | R$ 233.503.908,69 (`90,46%`) | PD média `5,00%` · LGD médio `46,54%` · Cob. `2,33%` |
| Estágio 2 - SICR (20 contratos) | R$ 9.628.496,10 (`3,73%`) | PD média `16,50%` · LGD médio `46,39%` · Cob. `7,65%` |
| Estágio 3 - AP (32 contratos) | R$ 14.986.708,39 (`5,81%`) | PD `100,00%` · LGD médio `46,18%` · Cob. `46,18%` |
| Provisão Constituída Total | R$ 13.092.067,78 (`5,07%`) | Índice de Cobertura ECL: `1,000x` · Gap vs. AP: `-0,74 p.p.` |
| Inadimplência Over90 | R$ 8.869.607,16 (`3,44%`) | `59,18%` do AP (Renegociação: `29,69%`; Deterioração/Perda: `11,12%`) |
| Cost of Risk (CoR 12M) | `3,22%` | Despesa líquida 12M de R$ 8,09M sobre carteira média de R$ 251,45M |
| Índice de Basileia | `40,63%` | PR R$ 159,37M / RWA R$ 392,26M (folga de `+30,13 p.p.` sobre o piso Bacen) |
