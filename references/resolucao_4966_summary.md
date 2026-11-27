# Resumo Executivo: Resolução CMN nº 4.966 / IFRS 9 e Resolução BCB nº 352

## 1. Mudança de Paradigma: Classificação AA–H vs. Perda Esperada

* **Antiga Resolução CMN nº 2.682 (Classificação em Níveis AA–H):**
  Classificação das operações de AA a H considerando o devedor, a operação e as garantias. As faixas de atraso fixavam níveis mínimos. A provisão já podia ser reconhecida em operações adimplentes.
* **Resolução CMN nº 4.966 / IFRS 9 (Perda Esperada - ECL):**
  Reconhecimento contábil prospectivo (*forward-looking*) de perdas esperadas desde o momento da originação do crédito. O custo de provisão antecede a inadimplência efetiva superior a 90 dias, reagindo precocemente ao aumento significativo de risco de crédito (*SICR*).

---

## 2. Estágios e hipóteses do exercício

Os cortes de rating e o multiplicador de PD são parâmetros da emulação. Nos arts. 37 e 38 da Resolução CMN 4.966, o atraso superior a 30 dias caracteriza aumento significativo de risco, com prazo de até 60 dias mediante evidência e antecipação quando a deterioração ocorrer antes. A reestruturação por deterioração exige avaliação própria. [Resolução CMN 4.966](https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?numero=4966&tipo=Resolu%C3%A7%C3%A3o+CMN)

### Estágio 1: Risco Inicial e Sem Degradação Relevante
* **Critério:** Operações adimplentes ou com atraso menor ou igual a 30 dias que não apresentem aumento significativo de risco.
* **Horizonte de Perda Esperada:** Provisão calculada para o horizonte de **12 meses**:

$$
\text{ECL}_{12M} = \text{Saldo Devedor Contábil} \times \text{PD}_{12M} \times \text{LGD}
$$

### Estágio 2: Aumento Significativo de Risco de Crédito (SICR)
* **Critério:** Operações não inadimplentes prolongadas, mas que atendam a pelo menos uma das condições:
  1. Atraso entre 31 e 90 dias (`31 <= DPD <= 90`);
  2. Degradação de rating comportamental interno `>= 2` níveis em relação à originação (`ΔRating >= 2`);
  3. Deterioração de risco com `PD atual / PD origem >= 2,5` (aumento de 150% sobre a PD de origem).
* **Horizonte de Perda Esperada:** Provisão calculada para **toda a vida útil remanescente da operação (*Lifetime*)**:

$$
\text{ECL}_{\text{Lifetime}} = \text{Saldo Devedor Contábil} \times \text{PD}_{\text{Lifetime}} \times \text{LGD}
$$

### Estágio 3: Ativo Problemático (AP / Default)
* **Critério:** Operações com indício substancial de perda, atendendo a qualquer um dos requisitos:
  1. Atraso superior a 90 dias (`DPD > 90`);
  2. Operação renegociada/reestruturada por estresse financeiro (*forbearance*);
  3. Rating interno deteriorado no nível máximo (`10`);
  4. Indício objetivo de perda, insolvência civil ou recuperação judicial/falência.
* **Equivalência Regulatória:** `indicador_ativo_problematico = 1` se, e somente se, `estagio_contabil = 3`.
* **Horizonte de Perda Esperada:** Provisão calculada para a vida remanescente (*Lifetime*).

---

## 3. Fórmulas Canônicas de Gestão e Monitoramento C-Level

### Custo de Crédito Móvel em 12 Meses (*Cost of Risk* - CoR 12M%)
Mede a eficiência e o custo real de risco absorvido pelo resultado da cooperativa:

$$
\text{CoR}_{12M} = \frac{\sum_{i=t-11}^{t} \text{Despesa Líquida PDD}_i}{\frac{1}{12} \sum_{i=t-11}^{t} \text{Carteira Total}_i} \times 100
$$

### Gap de Cobertura de Ativos Problemáticos
Mede a diferença em pontos percentuais entre o estoque de provisão e o saldo exposto em AP, relativos à carteira.

$$
\text{Gap} = \text{Taxa Provisão} - \text{Taxa AP}
$$

A suficiência da provisão depende da perda esperada estimada para o mesmo recorte e das regras aplicáveis.

### Proporção do Over90 no Ativo Problemático
Segmenta a composição do AP entre atraso prolongado e antecipação prudencial:

$$
\text{Over90 no AP} = \frac{\sum \text{Saldo das operações com atraso superior a 90 dias}}{\sum \text{Saldo do Ativo Problemático}} \times 100
$$
