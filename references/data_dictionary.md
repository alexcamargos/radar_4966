# Dicionário de Dados e Catálogo de Entidades (Radar 4966)

Este documento especifica o catálogo canônico de dados analíticos do projeto **Radar 4966**, estruturado conforme o esquema estrela (*Star Schema*) e alinhado aos padrões da **Resolução CMN nº 4.966 / IFRS 9** e **Resolução BCB nº 352**.

---

## 1. Esquema Relacional Estrela (*Star Schema*)

```text
                      ┌──────────────────────┐
                      │    d_Calendario      │
                      └──────────┬───────────┘
                                 │
      ┌──────────────────────────┼──────────────────────────┐
      │                          │                          │
┌─────┴──────────────┐ ┌─────────┴────────────┐ ┌───────────┴──────────┐
│   d_Associado      │ │  f_Carteira_Mensal   │ │   f_IFData_SNCC      │
└────────────────────┘ └─────────┬────────────┘ └──────────────────────┘
                                 │
┌────────────────────┐           │              ┌──────────────────────┐
│   d_LinhaCredito   ├───────────┤              │   f_REF_Macro_BCB    │
└────────────────────┘           │              └──────────────────────┘
                       ┌─────────┴────────────┐
                       │   f_DRE_Gerencial    │
                       └──────────────────────┘
```

---

## 2. Tabelas de Dimensão

### 2.1 `d_Calendario` (Dimensão Temporal Mensal)
Armazena as datas de fechamento mensal para agregação contábil e séries temporais.

| Atributo | Tipo de Dado | Chave | Restrições / Domínio | Descrição |
| :--- | :--- | :--- | :--- | :--- |
| `data` | `date` | PK | Último dia de cada mês (2020 a 2026) | Data de fechamento da competência contábil mensal. |
| `ano` | `int` | | $2000 \le \text{ano} \le 2100$ | Ano civil da competência (AAAA). |
| `mes_ano` | `string` | | Regex: `^(Jan\|Fev\|...\|Dez)/\d{4}$` | Representação textual amigável (ex.: `Jun/2025`). |
| `trimestre` | `string` | | `1T`, `2T`, `3T`, `4T` | Trimestre civil de referência. |

### 2.2 `d_Associado` (Dimensão de Cooperados)
Registra o perfil cadastral e rating comportamental dos membros da cooperativa.

| Atributo | Tipo de Dado | Chave | Restrições / Domínio | Descrição |
| :--- | :--- | :--- | :--- | :--- |
| `id_associado` | `int` | PK | $\ge 1$ (anonimizado) | Identificador único do associado na cooperativa. |
| `tipo_pessoa` | `string` | | `PF`, `PJ` | Natureza jurídica do associado. |
| `segmento_cooperado` | `string` | | `Agro`, `Comercial`, `Varejo`, `Servidor Publico`, `Outros` | Segmento operacional do associado. |
| `data_admissao` | `date` | | Data válida $\le$ data de fechamento | Data de ingresso do associado na cooperativa. |
| `rating_interno_comportamental` | `int` | | $1 \le \text{rating} \le 10$ | Score comportamental interno ($1$ melhor risco, $10$ default). |

### 2.3 `d_LinhaCredito` (Dimensão de Linhas e Modalidades)
Categorização das operações de crédito segundo taxonomia Bacen.

| Atributo | Tipo de Dado | Chave | Restrições / Domínio | Descrição |
| :--- | :--- | :--- | :--- | :--- |
| `id_linha` | `int` | PK | $\ge 1$ | Código identificador da linha de crédito. |
| `nome_linha` | `string` | | 3 a 100 caracteres | Nome comercial da linha operacional. |
| `grupo_modalidade` | `string` | | `Credito Rural`, `Capital de Giro`, `Consumo`, `Habitacional` | Segmentação regulatória Bacen. |
| `tipo_garantia_predominante` | `string` | | `Fidejussoria`, `Alienacao Fiduciaria`, `Penhor Agricola`, `Limpa` | Natureza do colateral principal. |

---

## 3. Tabelas Fato Internas (Cooperativa Singular)

### 3.1 `f_Carteira_Mensal` (Operações Analíticas por Contrato)
Grão por contrato individual em cada competência contábil mensal.

| Atributo | Tipo de Dado | Chave | Restrições / Domínio | Descrição |
| :--- | :--- | :--- | :--- | :--- |
| `data_fechamento` | `date` | PK (Composta), FK | Referência para `d_Calendario.data` | Data-base de encerramento do mês contábil. |
| `id_contrato` | `int` | PK (Composta) | $\ge 1$ | Identificador unívoco do contrato de crédito. |
| `id_associado` | `int` | FK | Referência para `d_Associado.id_associado` | Código do associado tomador. |
| `id_linha` | `int` | FK | Referência para `d_LinhaCredito.id_linha` | Linha/modalidade de crédito contratada. |
| `data_concessao` | `date` | | $\le \text{data\_fechamento}$ | Data de contratação e liberação dos recursos. |
| `saldo_devedor_contabil` | `Decimal(18,2)` | | $\ge 0.00$ | Saldo devedor principal + encargos na data-base. |
| `dias_atraso` | `int` | | $\ge 0$ | Dias decorridos desde o vencimento da obrigação mais antiga. |
| `saldo_vencido_over90` | `Decimal(18,2)` | | $\ge 0.00$ | Saldo vencido há mais de 90 dias (inadimplência clássica). |
| `indicador_renegociacao` | `int` | | $0$ ou $1$ | $1$ se renegociado por estresse (*forbearance*), $0$ cc. |
| `indicador_ativo_problematico` | `int` | | $0$ ou $1$ | $1$ se Ativo Problemático (Resolução CMN 4.966), $0$ cc. |
| `estagio_contabil` | `int` | | $1$, $2$ ou $3$ | Estágio de risco de crédito (Res. 4.966 / IFRS 9). |
| `probabilidade_default_pd` | `Decimal(6,4)` | | $0.0000 \le \text{PD} \le 1.0000$ | Probabilidade de inadimplemento estimada. |
| `loss_given_default_lgd` | `Decimal(6,4)` | | $0.0000 \le \text{LGD} \le 1.0000$ | Severidade da perda em caso de default. |
| `saldo_provisao_constituida` | `Decimal(18,2)` | | $\ge 0.00$ | Provisão para perdas esperadas constituída. |

### 3.2 `f_DRE_Gerencial` (Balancete e Resultados Mensais)
Demonstrativo contábil mensal e parâmetros de capital regulatório.

| Atributo | Tipo de Dado | Chave | Restrições / Domínio | Descrição |
| :--- | :--- | :--- | :--- | :--- |
| `data_fechamento` | `date` | PK, FK | Referência para `d_Calendario.data` | Data do encerramento contábil da competência. |
| `despesa_pdd_mes` | `Decimal(18,2)` | | $\ge 0.00$ | Despesa bruta de provisão de crédito no mês. |
| `recuperacao_credito_mes` | `Decimal(18,2)` | | $\ge 0.00$ | Receitas com recuperação de créditos baixados. |
| `despesa_liquida_pdd_mes` | `Decimal(18,2)` | | $\text{despesa\_pdd} - \text{recuperacao}$ | Despesa líquida de provisão (impacto no resultado). |
| `saldo_carteira_total` | `Decimal(18,2)` | | $\ge 0.00$ | Saldo total da carteira classificada no balanço. |
| `sobras_liquidas_exercicio` | `Decimal(18,2)` | | Livre | Parcela mensal simulada de sobras líquidas (somada em janela de 12 meses na ponte DRE–Capital). |
| `patrimonio_referencia_pr` | `Decimal(18,2)` | | $\ge 0.00$ | Capital regulatório apurado para fins de Basileia. |
| `rwa_total` | `Decimal(18,2)` | | $\ge 0.00$ | Ativos ponderados pelo risco total no caso emulado. |

---

## 4. Tabelas Fato Externas (Banco Central do Brasil)

### 4.1 `f_IFData_SNCC` (Portal IF.data Bacen - Trimestral)
| Atributo | Tipo de Dado | Descrição |
| :--- | :--- | :--- |
| `data_trimestre` | `date` | Fim do trimestre civil de referência (mar/2025 a jun/2026). |
| `segmento_analise` | `string` | `Universo IF.data`, `Cooperativas Singulares` (B3S) ou `Sicoob Credijequitinhonha`. |
| `carteira_total_bacen` | `Decimal(18,2)` | Carteira ativa total do SCR (Relatório 16, conta `24454`). |
| `carteira_contabil_bacen` | `Decimal(18,2) \| None` | Valor contábil bruto das operações de crédito Cosif (Relatório 2, conta `140201`). |
| `carteira_risco_bacen` | `Decimal(18,2) \| None` | Carteira SCR das instituições com `24454`, `148833` e `148834` publicadas. |
| `provisao_total_bacen` | `Decimal(18,2) \| None` | Magnitude da perda esperada Cosif (Relatório 2, conta `140202`). |
| `ativo_problematico_bacen` | `Decimal(18,2) \| None` | Saldo agregado de Ativos Problemáticos (Relatório 16, conta `148833`). |
| `ap_over90_bacen` | `Decimal(18,2) \| None` | Carteira ativa inadimplida arrastada no SCR (Relatório 16, conta `148834`). |
| `percentual_ap_ifdata` | `Decimal(6,4) \| None` | Razão `ativo_problematico_bacen / carteira_risco_bacen`. |
| `percentual_provisao_ifdata` | `Decimal(6,4) \| None` | Razão `provisao_total_bacen / carteira_contabil_bacen`. |
| `fonte_url` | `string \| None` | Endpoint oficial OData da API Olinda consultado. |

### 4.2 `f_REF_Macro_BCB` (Relatório de Estabilidade Financeira - Semestral)
| Atributo | Tipo de Dado | Descrição |
| :--- | :--- | :--- |
| `data_semestre` | `date` | Fim do semestre de referência. |
| `segmento` | `string` | `SNCC` ou `SFN`. |
| `taxa_perda_esperada_estimada` | `Decimal(6,4) \| None` | Provisão estimada sobre a carteira (Gráfico 1.2.2.19, a partir de dez/2025). |
| `taxa_provisao_constituida` | `Decimal(6,4) \| None` | Provisão constituída sobre a carteira (Gráfico 1.2.2.19, a partir de dez/2025). |
| `indice_cobertura_perda_esperada` | `Decimal(6,4) \| None` | Razão entre provisão constituída e perda esperada estimada (Gráfico 1.2.2.19). |
| `custo_credito_12m_percentual` | `Decimal(6,4)` | Custo com provisões acumulado em 12 meses sobre a carteira média (Gráfico 1.2.3.5). |

### 4.3 Estudo de Quebra Estrutural SNCC (`EstudoQuebra4966SNCCSchema`)
Modelos Pydantic em `src/schemas/facts.py` que estruturam a série mensal de quebra normativa da Resolução CMN nº 4.966 em jan/2025:

* **`PontoSerieQuebraSNCCSchema`:** `mes_ano` (`string`), `data_competencia` (`date`), `taxa_ap_sncc` (`Decimal(5,2)`), `regime_normativo` (`string`), `marco_quebra` (`bool`), `destaque_rotulo` (`string | None`).
* **`CustoProvisaoBenchmarkSchema`:** `periodo_referencia` (`string`), `custo_provisao_pct` (`Decimal(5,2)`), `regime_normativo` (`string`), `descricao` (`string`).
* **`EstudoQuebra4966SNCCSchema`:** `titulo`, `subtitulo`, `serie_mensal_ap` (`list[PontoSerieQuebraSNCCSchema]`), `custos_provisao_periodos` (`list[CustoProvisaoBenchmarkSchema]`), `frase_sintese`, `nota_metodologica` e `fonte`.

---

As taxas de risco do IF.data usam o saldo SCR das instituições com carteira, AP e inadimplência publicados, preservado em `carteira_risco_bacen`. A taxa de provisão usa o saldo bruto Cosif em `carteira_contabil_bacen`. Ausências permanecem nulas. A publicação do REF registra a URL e o SHA-256 da planilha de origem.

## 5. Camadas de Persistência e Marts Materializados (Medallion)

O pipeline `src/pipeline.py` materializa os dados nas três camadas físicas configuradas em `src/config.py`:

* **Raw (`data/raw/coletas/<execução>/`):** Payloads originais da API IF.data, planilha oficial do REF e arquivos JSON/JSONL da singular, acompanhados de `manifest_sha256.json`.
* **Interim (`data/interim/`):** Arquivos Parquet validados via Pydantic V2 (`calendario_staging.parquet`, `associados_staging.parquet`, `linhas_credito_staging.parquet`, `carteira_staging.parquet`, `dre_staging.parquet`, `ifdata_staging.parquet`, `ref_staging.parquet`).
* **Processed (`data/processed/`):** Banco analítico `radar_4966.duckdb`, arquivo `dashboard_data.json` e marts em `data/processed/marts/` (`f_carteira_mensal.parquet`, `f_dre_gerencial.parquet`, `f_ifdata_sncc.parquet`, `f_ref_macro_bcb.parquet`, `vintages_mob.parquet`, `metricas_consolidadas.parquet`).

---

## 6. Estruturas Analíticas Consolidadas (`dashboard_data.json`)

Além das tabelas do esquema estrela, o exportador `src/analytics/data_exporter.py` consolida quatro visões derivadas em DuckDB para consumo direto pelo painel executivo:

* **`resumo_ecl_por_estagio`:** Agregação por `estagio` (`1`, `2`, `3`) contendo `qtd_contratos`, `saldo_devedor`, `percentual_carteira`, `pd_media_ponderada_pct`, `lgd_medio_ponderado_pct`, `ecl_estimada`, `provisao_constituida` e `taxa_cobertura_estagio_pct`.
* **`matriz_migracao_estagios`:** Matriz *roll-rate* mensal 3x3 (`data_origem`, `data_destino`, `celulas` com `estagio_origem`, `estagio_destino`, `qtd_contratos`, `saldo_atual`, `percentual_origem`) e `resumo` de contratos e saldos para `estavel`, `deterioracao_sicr`, `default_novo` e `cura`.
* **`ponte_dre_capital_12m`:** Janela móvel de 12 meses conectando `despesa_bruta_pdd_12m`, `recuperacao_credito_12m`, `despesa_liquida_pdd_12m`, `sobras_liquidas_12m`, `sobras_mes_atual`, `patrimonio_referencia`, `rwa_total`, `saldo_carteira_total`, `indice_basileia_pct` e `margem_solvencia_pp`.
* **`dispersao_linhas`:** Visão por modalidade de crédito com `saldo_linha`, `provisao_linha`, `taxa_risco_linha`, `tipo_garantia_predominante`, `crescimento_12m_pct`, `taxa_ap_linha_pct`, `pd_media_pct` e `lgd_medio_pct`.
