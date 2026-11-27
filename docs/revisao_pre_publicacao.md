# Revisão Pré-Publicação do Radar 4966

**Data da atualização:** 26 de novembro de 2026  
**Escopo do produto:** Plataforma analítica para comitês de risco de crédito e capital de cooperativas singulares, integrando dados oficiais de mercado do Banco Central (IF.data e REF) com uma carteira simulada calibrada para exercícios de cenários sob a Resolução CMN nº 4.966 / IFRS 9.  
**Data de corte oficial travada:** `2026-06-30` (IF.data 2T/2026 e REF edição outubro de 2026).

---

## 1. Status de Prontidão

**Apto para publicação como painel analítico de suporte a Comitês de Risco (Visão 1 com séries oficiais do Banco Central e Visão 2 explicitamente identificada como laboratório simulado da singular).**

Todas as não conformidades bloqueadoras da primeira auditoria (`7ebb619`) e da checagem final (`bc3f759`) foram endereçadas:

| Frente | Situação Anterior | Situação Atual |
| :--- | :--- | :--- |
| **Procedência de mercado (Visão 1)** | Fallbacks sintéticos e constantes repetidas em IF.data e REF. | Coleta direta da API Olinda (`IfDataValores` relatórios 2 e 16 + `IfDataCadastro` B3S) e leitura direta da planilha oficial do REF (`RELESTAB202610-refAnexoEstatistico.xlsx`), com manifesto SHA-256 por execução e interrupção explícita em falha de fonte. |
| **Travamento de corte temporal** | `IFDataClient` calculava trimestres a partir de `date.today()`, criando risco de quebra de CI ao virar a janela de 60 dias. | Corte oficial travado em `DATA_CORTE_ANALISE = 2026-06-30` em `src/config.py`, mantendo coerência entre IF.data 2T/2026, REF out/2026 e carteira simulada, além de testes determinísticos. |
| **Perímetros e denominadores** | Mistura implícita de SCR e Cosif sem exibir a base contábil na tabela. | Taxa de AP sobre `carteira_risco_bacen` (SCR), taxa de provisão sobre `carteira_contabil_bacen` (Cosif) e coluna `Op. Brutas Cosif` exposta na tabela oficial do painel; rótulo `Inadimplência (SCR)` alinhado à definição de inadimplência arrastada do Bacen. |
| **Precisão normativa** | Referências residuais à Res. BCB nº 352 no escalonamento de PR e descrição da Res. 2.682 como perda incorrida pura. | Reintegração prudencial temporária ao PR (75%/50%/25%/0% entre 2025 e 2028) atribuída à Res. CMN nº 5.199 em painel, glossário e documentação; Res. 2.682 descrita pela classificação AA–H com pisos por atraso. |
| **Simulador e visualizações** | Régua de Basileia somando 104% com rótulo `10,5%`, sinal `+-` em retrações de 12M, curvas de safra sem linhas (`showLine: false`) e mapa de nomes de linhas obsoleto. | Régua ajustada para 100% com piso PRS5 de `12%`, botão de choque zero (`0,0 p.p.`), escala coerente em `p.p.`, formatação de sinal corrigida (`formatarPctSinal`), curvas de safra conectadas, marcos rotulados no gráfico SNCC e nomes completos acentuados nas 7 modalidades. |
| **Qualidade e CI/CD** | `mypy src tests` falhava em `tests/conftest.py` e não rodava no GitHub Actions. | `ruff check`, `ruff format --check`, `mypy src tests` e `pytest` aprovados localmente e integrados ao workflow `.github/workflows/deploy-pages.yml`. |

---

## 2. Limites Conhecidos da Versão Publicada (Uso em Comitê)

1. **Natureza simulada da Visão 2:** contratos individuais, estágios 1–3, migrações mensais, safras por MOB e DRE da cooperativa singular são gerados de forma determinística (`seed=42`) sobre âncoras públicas de porte e capital. Não representam posição contratual auditada da instituição real e devem ser substituídos pela base interna privada da cooperativa na etapa de produção corporativa.
2. **Simulador de sensibilidade estático:** o simulador What-If mantém o RWA total fixo e desconta integralmente a provisão incremental (líquida da taxa de provisão já reconhecida fora de AP) do Patrimônio de Referência e das sobras em 12 meses, sem modelar efeitos tributários diferidos ou destinações estatutárias.
3. **Diferença de universo entre REF e IF.data:** no panorama nacional, o SNCC do REF inclui bancos cooperativos, confederações e centrais, enquanto o recorte `Cooperativas Singulares` do IF.data agrega exclusivamente singulares ativas (`Tcb = B3S`). As duas séries são mantidas separadas e rotuladas por fonte.
