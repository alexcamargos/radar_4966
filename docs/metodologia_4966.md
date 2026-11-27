# Metodologia Regulatória e Quantitativa (Resolução CMN nº 4.966 e BCB nº 352)

Este documento detalha as regras normativas, as formulações matemáticas, as consultas analíticas e o processo de calibração adotados no **Radar 4966**.

---

## 1. Fundamento Regulatório: Da Classificação AA–H à Perda Esperada

A partir de **1º de janeiro de 2025**, a **Resolução CMN nº 4.966** (alinhada ao padrão internacional IFRS 9) e a **Resolução BCB nº 352** substituíram o antigo arcabouço da Resolução CMN nº 2.682 no Sistema Financeiro Nacional e no Sistema Nacional de Crédito Cooperativo (SNCC).

| Dimensão | Regime Anterior (Res. CMN nº 2.682) | Regime Atual (Res. CMN nº 4.966 / BCB nº 352) |
| :--- | :--- | :--- |
| **Paradigma Contábil** | Classificação de AA a H por critérios de risco, com níveis mínimos por faixa de atraso. | Perda esperada prospectiva (*Expected Credit Loss* - ECL), reconhecida desde a originação com fatores *forward-looking*. |
| **Estrutura de Risco** | Nove níveis de risco (AA a H) com percentuais mínimos fixos por faixa de atraso. | Três estágios de risco de crédito: **Estágio 1** (ECL 12M), **Estágio 2** (SICR / ECL *Lifetime*) e **Estágio 3** (Ativo Problemático / ECL *Lifetime*). |
| **Conceito de Estresse Severo** | Foco operacional na inadimplência clássica acima de 90 dias (Over90). | **Ativo Problemático (AP):** engloba atraso > 90 dias, reestruturações por dificuldade financeira (*forbearance*) e deterioração objetiva de crédito. |
| **Impacto no Capital** | Reconhecimento gradual acompanhando a classificação e o envelhecimento do atraso. | Ajuste inicial no balanço de abertura (01/01/2025) no Patrimônio Líquido, com reintegração prudencial temporária ao PR conforme Res. CMN nº 5.199 (75% em 2025, 50% em 2026, 25% em 2027 e 0% a partir de 2028). |

---

## 2. Regras Determinísticas de Enquadramento em Estágios

A classificação das operações é implementada em [src/staging/classifier_4966.py](../src/staging/classifier_4966.py) pela classe `MotorClassificador4966`. A avaliação segue ordem estrita de precedência (Estágio 3 -> Estágio 2 -> Estágio 1) para eliminar ambiguidades.

Os cortes de rating e o multiplicador de PD abaixo são parâmetros da emulação. Nos arts. 37 e 38 da Resolução CMN nº 4.966, o atraso superior a 30 dias caracteriza aumento significativo de risco, com prazo de até 60 dias mediante evidência e antecipação quando a deterioração ocorrer antes; a reestruturação por deterioração exige avaliação própria ([Resolução CMN nº 4.966](https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?numero=4966&tipo=Resolu%C3%A7%C3%A3o+CMN)).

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
   * **Invariante regulatória:** `indicador_ativo_problematico = 1` se, e somente se, `estagio_contabil = 3`, com `PD = 1,0000` (100%) e registro de `saldo_vencido_over90 = saldo_devedor_contabil` sempre que `dias_atraso > 90`.

2. **Estágio 2 (Aumento Significativo de Risco de Crédito - SICR):** Operações fora do Estágio 3 que atendam a pelo menos um critério:
   * Atraso entre 31 e 90 dias (`31 <= dias_atraso <= 90`);
   * Rebaixamento comportamental de pelo menos 2 níveis desde a originação (`rating_atual - rating_origem >= 2`);
   * Aumento relativo de PD de ao menos 2,5 vezes (`pd_atual / pd_origem >= 2,5`, com `pd_origem > 0`).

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
\text{ECL}_i = \text{Saldo Devedor Contábil}_i \times \text{PD}_i \times \text{LGD}_i
$$

Na aproximação didática, o Estágio 1 usa uma PD que representa 12 meses (`PD 12M`); nos Estágios 2 e 3 utiliza-se a PD vitalícia (`PD Lifetime`, com `PD = 1,0000` no Estágio 3). O arredondamento é feito operação a operação para duas casas decimais (`ROUND_HALF_UP`).

No exercício, o índice de cobertura divide o estoque de provisão pela perda estimada com a mesma fórmula. O quociente fica próximo de 1x por construção.

$$
\text{Cobertura ECL}_t = \frac{\sum_i \text{Provisão Constituída}_{i,t}}{\sum_i (\text{EAD}_{i,t} \times \text{PD}_{i,t} \times \text{LGD}_{i,t})}
$$

O modelo usa PD e LGD por hipótese. Uma mensuração regulatória requer, entre outros elementos, horizonte remanescente, cenários, probabilidade e valor presente dos fluxos.

### 3.2 Taxa de AP, Provisão, Gap de Cobertura e Over90

$$
\text{Taxa AP}_t = \frac{\sum_{i \in \text{AP}} \text{Saldo}_{i,t}}{\sum_i \text{Saldo}_{i,t}} \times 100
\qquad
\text{Taxa Prov}_t = \frac{\sum_i \text{Provisão}_{i,t}}{\sum_i \text{Saldo}_{i,t}} \times 100
$$

$$
\text{Gap Cobertura}_t = \text{Taxa Prov}_t - \text{Taxa AP}_t
\qquad
\text{Over90 no AP}_t = \frac{\sum_{i:\,\text{DPD}_i > 90} \text{Saldo}_{i,t}}{\sum_{i \in \text{AP}} \text{Saldo}_{i,t}} \times 100
$$

O Over90 soma o saldo integral dos contratos em atraso superior a 90 dias. O gap é uma diferença descritiva entre taxas, medida em pontos percentuais.

A detecção de cruzamento no exercício (`cruzamento_alerta`) sinaliza o primeiro mês em que a série transita de `Prov% >= AP%` no fechamento anterior para `Prov% < AP%` no fechamento atual.

### 3.3 Decomposição Estrutural do Ativo Problemático

O estoque de Estágio 3 na data-base é particionado em três fatias mutuamente exclusivas cuja soma iguala exatamente o total de AP:

1. **Atraso Prolongado (Over90):** contratos com `dias_atraso > 90`.
2. **Renegociação por Estresse (Forbearance):** contratos com `indicador_renegociacao = 1` e `dias_atraso <= 90`.
3. **Outros AP no modelo:** demais contratos com `indicador_ativo_problematico = 1`, `dias_atraso <= 90` e `indicador_renegociacao = 0`.

### 3.4 Custo de Crédito Móvel em 12 Meses (Cost of Risk - CoR 12M)

O CoR usa 12 competências distintas e consecutivas da DRE emulada. Nos primeiros 11 meses, o indicador permanece indisponível.

$$
\text{CoR}_{12M,\,t} =
\frac{\sum_{k=t-11}^{t}\text{Despesa Líquida PDD}_k}
{\frac{1}{12}\sum_{k=t-11}^{t}\text{Saldo Carteira Total}_k}\times 100
$$

Com a identidade contábil estrita verificada mês a mês:

$$
\text{Despesa Líquida PDD}_t = \text{Despesa PDD Mês}_t - \text{Recuperação Crédito Mês}_t
$$

### 3.5 Matriz de Migração de Estágios (Roll-Rate 3x3)

Compara os contratos ativos simultaneamente na competência anterior (`t - 1`) e na competência de destino (`t`), classificando cada transição entre estágios em quatro movimentos agregados:

* **Estável:** mesmo estágio nos dois meses (`1 -> 1`, `2 -> 2` ou `3 -> 3`, diagonal principal).
* **Deterioração SICR:** migração `1 -> 2`.
* **Novo Default:** migração `1 -> 3` ou `2 -> 3`.
* **Retorno a estágio de menor risco no modelo:** (`2 -> 1`, `3 -> 2` ou `3 -> 1`).

As células usam o saldo no destino. Operações de entrada, liquidadas ou baixadas ficam fora da matriz. Os retornos observados no modelo não comprovam cura regulatória.

### 3.6 Análise de Safras (Vintage Analysis por MOB)

Para cada contrato com `data_fechamento >= data_concessao`, calcula-se a idade em meses (*Months on Book*):

$$
\text{MOB} = (\text{ano}_{\text{fech}} - \text{ano}_{\text{conc}}) \times 12 + (\text{mês}_{\text{fech}} - \text{mês}_{\text{conc}})
$$

O motor consolida o saldo total, o saldo em AP e a taxa de AP para `MOB` em `{1, 3, 6, 12, 24}`, tanto por safra mensal (`YYYY-MM`) quanto por safra anual (`Safra YYYY`). O denominador é o saldo das operações presentes em cada idade. Em safras anuais recentes, os MOBs maiores cobrem menos meses de originação.

### 3.7 Ponte Econômico-Financeira 12M e Simulador What-If de Capital

O índice da carteira emulada divide o Patrimônio de Referência pelo RWA total. O cenário usa 12% como referência de PRS5 para uma singular filiada a central sob a metodologia simplificada de capital. A ponte apresenta os valores de DRE e capital lado a lado. O PR e o RWA são parâmetros externos à DRE do modelo. [Resolução 4.606, arts. 11 e 12](https://normativos.bcb.gov.br/Lists/Normativos/Attachments/50454/Res_4606_v14_L.pdf)

O simulador varia o AP de 0 a 3 p.p. e a LGD de 35% a 70%. A provisão adicional é o saldo que migra para AP multiplicado pela diferença positiva entre a LGD do cenário e a taxa de provisão já reconhecida na carteira emulada fora de AP. O modelo deduz esse valor integralmente do PR e das sobras em 12 meses e mantém o RWA total fixo.

Na adoção inicial, a Resolução CMN 5.199 permite reintegrar ao capital parte do ajuste elegível, líquido de efeitos fiscais. Os percentuais são 75% em 2025, 50% em 2026, 25% em 2027 e zero a partir de 2028. [Resolução CMN 5.199](https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?numero=5199&tipo=Resolu%C3%A7%C3%A3o+CMN)

## 4. Origem e comparabilidade dos dados

**IF.data.** O pipeline consulta o tipo de instituição 1, que abrange conglomerados prudenciais e instituições independentes. As singulares são identificadas pelo código B3S no cadastro trimestral. O relatório 16 fornece carteira ativa (24454), AP (148833) e inadimplência (148834), com a abertura disponível a partir de março de 2025. A taxa de risco usa a carteira das instituições com as três rubricas reportadas. A taxa de provisão usa a magnitude de 140202 sobre as operações brutas 140201, ambas do relatório 2. Valores iguais repetidos para uma instituição e rubrica contam uma vez. Valores conflitantes interrompem a coleta. [IF.data](https://www3.bcb.gov.br/ifdata/)

**REF.** O arquivo oficial de outubro de 2026 fornece o AP por segmento (gráfico 1.2.2.17), a perda esperada, provisão e cobertura (1.2.2.19) e o custo com provisões do SNCC e SFN (1.2.3.5). O AP é mensal. Os indicadores de cobertura correspondem aos semestres publicados no gráfico. O custo no REF segue a definição da fonte. A DRE emulada usa despesa líquida de recuperações. Em janeiro de 2025, a marcação de AP no SCR substituiu a parcela da proxy baseada nos níveis E a H. As regras de baixa também influenciam a série após a transição. [Anexo estatístico](https://www.bcb.gov.br/content/publicacoes/ref/202610/RELESTAB202610-refAnexoEstatistico.xlsx) · [REF de novembro de 2025](https://www.bcb.gov.br/content/publicacoes/ref/202510/RELESTAB202510-refPub.pdf)

**Credijequitinhonha.** A data-base da calibração é junho de 2026. A carteira ativa observada no SCR foi de R$ 258.119.113,20, com AP de 5,51%. A carteira emulada usa âncoras públicas de porte e capital e hipóteses de composição, estágios, garantias, provisão e DRE. A conciliação verifica os saldos dentro do exercício. [Perfil de calibração](../data/external/credijequitinhonha_calibration_profile.json) · [IF.data](https://www3.bcb.gov.br/ifdata/)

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
| Inadimplência Over90 | R$ 8.869.607,16 (`3,44%`) | `59,18%` do AP (Renegociação: `29,69%`; Outros AP: `11,12%`) |
| Cost of Risk (CoR 12M) | `3,22%` | Despesa líquida 12M de R$ 8,09M sobre carteira média de R$ 251,45M |
| Índice de Basileia | `40,63%` | PR R$ 159,37M / RWA R$ 392,26M (diferença de `+28,63 p.p.` frente à referência do exercício) |
