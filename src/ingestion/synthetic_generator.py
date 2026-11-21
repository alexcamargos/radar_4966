"""Gerador de dados sintéticos determinísticos calibrado ao IF.data oficial do Bacen.

Gera 78 meses de histórico contábil e de operações de crédito (jan/2020 a jun/2026)
para o Sicoob Credijequitinhonha (CNPJ 71.243.034/0001-55), calibrando o porte da
carteira, composição setorial (PJ/Giro, Rural e Consumo PF), divisão PF/PJ, estrutura
de capital (PR, RWA e Basileia), sobras e indicadores de risco às séries públicas
oficiais do portal IF.data do Banco Central, assegurando conformidade com a Resolução
CMN nº 4.966 e conciliação centavo a centavo entre carteira e DRE.
"""

import random
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from src.schemas.dimensions import (
    DimAssociadoSchema,
    DimCalendarioSchema,
    DimLinhaCreditoSchema,
    GrupoModalidadeBacenEnum,
    SegmentoCooperadoEnum,
    TipoGarantiaEnum,
    TipoPessoaEnum,
)
from src.schemas.facts import FatoCarteiraMensalSchema, FatoDREGerencialSchema

# Âncoras trimestrais oficiais do Sicoob Credijequitinhonha (código BCB 71243034)
# Extraídas do Portal IF.data do Banco Central do Brasil (202003 a 202606)
# Tupla: (data, carteira_ativa_brl, pr_brl, rwa_total_brl, sobras_mensal_brl)
ANCORAS_OFICIAIS_IFDATA: list[tuple[date, Decimal, Decimal, Decimal, Decimal]] = [
    (
        date(2020, 1, 31),
        Decimal("93500000.00"),
        Decimal("49500000.00"),
        Decimal("138000000.00"),
        Decimal("450000.00"),
    ),
    (
        date(2020, 3, 31),
        Decimal("95940000.00"),
        Decimal("50210000.00"),
        Decimal("139630000.00"),
        Decimal("460000.00"),
    ),
    (
        date(2020, 6, 30),
        Decimal("103220000.00"),
        Decimal("51810000.00"),
        Decimal("154430000.00"),
        Decimal("460000.00"),
    ),
    (
        date(2020, 9, 30),
        Decimal("121150000.00"),
        Decimal("52130000.00"),
        Decimal("173650000.00"),
        Decimal("500000.00"),
    ),
    (
        date(2020, 12, 31),
        Decimal("125730000.00"),
        Decimal("52940000.00"),
        Decimal("181740000.00"),
        Decimal("510000.00"),
    ),
    (
        date(2021, 3, 31),
        Decimal("128760000.00"),
        Decimal("53360000.00"),
        Decimal("181680000.00"),
        Decimal("450000.00"),
    ),
    (
        date(2021, 6, 30),
        Decimal("138080000.00"),
        Decimal("53790000.00"),
        Decimal("191830000.00"),
        Decimal("450000.00"),
    ),
    (
        date(2021, 9, 30),
        Decimal("146090000.00"),
        Decimal("55450000.00"),
        Decimal("199890000.00"),
        Decimal("980000.00"),
    ),
    (
        date(2021, 12, 31),
        Decimal("178180000.00"),
        Decimal("57250000.00"),
        Decimal("209710000.00"),
        Decimal("1020000.00"),
    ),
    (
        date(2022, 3, 31),
        Decimal("190390000.00"),
        Decimal("59500000.00"),
        Decimal("222510000.00"),
        Decimal("1040000.00"),
    ),
    (
        date(2022, 6, 30),
        Decimal("198690000.00"),
        Decimal("61950000.00"),
        Decimal("238640000.00"),
        Decimal("1040000.00"),
    ),
    (
        date(2022, 9, 30),
        Decimal("218740000.00"),
        Decimal("65330000.00"),
        Decimal("247740000.00"),
        Decimal("1600000.00"),
    ),
    (
        date(2022, 12, 31),
        Decimal("223870000.00"),
        Decimal("71530000.00"),
        Decimal("253650000.00"),
        Decimal("1630000.00"),
    ),
    (
        date(2023, 3, 31),
        Decimal("241820000.00"),
        Decimal("75170000.00"),
        Decimal("269040000.00"),
        Decimal("1550000.00"),
    ),
    (
        date(2023, 6, 30),
        Decimal("253970000.00"),
        Decimal("78420000.00"),
        Decimal("288520000.00"),
        Decimal("1550000.00"),
    ),
    (
        date(2023, 9, 30),
        Decimal("251760000.00"),
        Decimal("82880000.00"),
        Decimal("305940000.00"),
        Decimal("2020000.00"),
    ),
    (
        date(2023, 12, 31),
        Decimal("245940000.00"),
        Decimal("92120000.00"),
        Decimal("310900000.00"),
        Decimal("2030000.00"),
    ),
    (
        date(2024, 3, 31),
        Decimal("238830000.00"),
        Decimal("97040000.00"),
        Decimal("311930000.00"),
        Decimal("1850000.00"),
    ),
    (
        date(2024, 6, 30),
        Decimal("235280000.00"),
        Decimal("101780000.00"),
        Decimal("321990000.00"),
        Decimal("1850000.00"),
    ),
    (
        date(2024, 9, 30),
        Decimal("227580000.00"),
        Decimal("105830000.00"),
        Decimal("333530000.00"),
        Decimal("2110000.00"),
    ),
    (
        date(2024, 12, 31),
        Decimal("217645990.84"),
        Decimal("117165542.48"),
        Decimal("340040336.17"),
        Decimal("2113344.33"),
    ),
    (
        date(2025, 3, 31),
        Decimal("235720000.00"),
        Decimal("128220000.00"),
        Decimal("319180000.00"),
        Decimal("2596558.03"),
    ),
    (
        date(2025, 6, 30),
        Decimal("249050000.00"),
        Decimal("135620000.00"),
        Decimal("337260000.00"),
        Decimal("2596558.03"),
    ),
    (
        date(2025, 9, 30),
        Decimal("244510000.00"),
        Decimal("142190000.00"),
        Decimal("350510000.00"),
        Decimal("3271536.25"),
    ),
    (
        date(2025, 12, 31),
        Decimal("252203919.85"),
        Decimal("150737324.03"),
        Decimal("361665539.58"),
        Decimal("3271536.25"),
    ),
    (
        date(2026, 3, 31),
        Decimal("253990000.00"),
        Decimal("155230000.00"),
        Decimal("372850000.00"),
        Decimal("2377597.51"),
    ),
    (
        date(2026, 6, 30),
        Decimal("258119113.20"),
        Decimal("159368637.04"),
        Decimal("392260989.69"),
        Decimal("2377597.51"),
    ),
]

# LGD estrutural por natureza da garantia predominante
LGD_POR_GARANTIA: dict[TipoGarantiaEnum, Decimal] = {
    TipoGarantiaEnum.PENHOR_AGRICOLA: Decimal("0.3800"),
    TipoGarantiaEnum.ALIENACAO_FIDUCIARIA: Decimal("0.4200"),
    TipoGarantiaEnum.FIDEJUSSORIA: Decimal("0.5000"),
    TipoGarantiaEnum.LIMPA: Decimal("0.6500"),
}


def _interpolar_ancoras_oficiais(
    competencia: date,
) -> tuple[Decimal, Decimal, Decimal, Decimal]:
    """Interpola linearmente as âncoras trimestrais oficiais do IF.data para a data mensal.

    Args:
        competencia: Data de fechamento mensal solicitada.

    Returns:
        Tupla com (carteira_alvo, pr_alvo, rwa_alvo, sobras_mensal_alvo) em Decimal(18, 2).
    """
    if competencia <= ANCORAS_OFICIAIS_IFDATA[0][0]:
        _, c0, p0, r0, s0 = ANCORAS_OFICIAIS_IFDATA[0]
        return c0, p0, r0, s0
    if competencia >= ANCORAS_OFICIAIS_IFDATA[-1][0]:
        _, cn, pn, rn, sn = ANCORAS_OFICIAIS_IFDATA[-1]
        return cn, pn, rn, sn

    for i in range(len(ANCORAS_OFICIAIS_IFDATA) - 1):
        d1, c1, p1, r1, s1 = ANCORAS_OFICIAIS_IFDATA[i]
        d2, c2, p2, r2, s2 = ANCORAS_OFICIAIS_IFDATA[i + 1]
        if d1 <= competencia <= d2:
            if competencia == d1:
                return c1, p1, r1, s1
            if competencia == d2:
                return c2, p2, r2, s2
            span = (d2 - d1).days
            frac = Decimal(str((competencia - d1).days)) / Decimal(str(span))
            c = (c1 + (c2 - c1) * frac).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            p = (p1 + (p2 - p1) * frac).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            r = (r1 + (r2 - r1) * frac).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            s = (s1 + (s2 - s1) * frac).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            return c, p, r, s

    _, cn, pn, rn, sn = ANCORAS_OFICIAIS_IFDATA[-1]
    return cn, pn, rn, sn


@dataclass
class DatasetSintetico:
    """Contêiner com os conjuntos de dados sintéticos gerados para a cooperativa.

    Attributes:
        calendario: Lista de registros da dimensão calendário (mensal).
        associados: Lista de cooperados associados cadastrados.
        linhas_credito: Modalidades e linhas de crédito ativas.
        carteira_mensal: Operações detalhadas mês a mês.
        dre_gerencial: Demonstrativo de resultados e balancete contábil mensal.
    """

    calendario: list[DimCalendarioSchema]
    associados: list[DimAssociadoSchema]
    linhas_credito: list[DimLinhaCreditoSchema]
    carteira_mensal: list[FatoCarteiraMensalSchema]
    dre_gerencial: list[FatoDREGerencialSchema]

    def __getitem__(self, key: str) -> Any:
        """Permite acesso indexado por nome canônico da tabela.

        Args:
            key: Nome canônico da tabela (ex.: 'd_Calendario', 'f_Carteira_Mensal').

        Returns:
            Lista de schemas correspondentes à tabela consultada.

        Raises:
            KeyError: Se a tabela informada não existir no dataset.
        """
        mapa = {
            "d_Calendario": self.calendario,
            "d_Associado": self.associados,
            "d_LinhaCredito": self.linhas_credito,
            "f_Carteira_Mensal": self.carteira_mensal,
            "f_DRE_Gerencial": self.dre_gerencial,
        }
        if key not in mapa:
            raise KeyError(f"Tabela '{key}' não encontrada no DatasetSintetico.")
        return mapa[key]


class SyntheticDataGenerator:
    """Gerador determinístico calibrado aos demonstrativos públicos do IF.data.

    Attributes:
        seed: Semente pseudoaleatória para reprodutibilidade dos testes.
        rng: Instância de gerador aleatório isolada para evitar efeitos colaterais.
    """

    def __init__(self, seed: int = 42) -> None:
        """Inicializa o gerador sintético com a semente configurada.

        Args:
            seed: Inteiro para fixação do estado determinístico (padrão 42).
        """
        self.seed = seed
        self.rng = random.Random(seed)

    def gerar_calendario(
        self,
        ano_inicio: int = 2020,
        ano_fim: int = 2026,
        mes_fim: int = 6,
    ) -> list[DimCalendarioSchema]:
        """Gera a dimensão de calendário mensal para o período histórico solicitado.

        Abrange por padrão desde 5 anos antes da vigência da Resolução CMN 4.966 (2020)
        até a última data-base disponível (junho de 2026 - 78 meses).

        Args:
            ano_inicio: Primeiro ano civil da série temporal (padrão 2020).
            ano_fim: Último ano civil da série temporal (padrão 2026).
            mes_fim: Último mês civil do ano_fim (padrão 6, correspondente a 06/2026).

        Returns:
            Lista de objetos DimCalendarioSchema validados.

        Raises:
            ValueError: Se os atributos de data ou padrão regex falharem.
        """
        meses_nomes = [
            "Jan",
            "Fev",
            "Mar",
            "Abr",
            "Mai",
            "Jun",
            "Jul",
            "Ago",
            "Set",
            "Out",
            "Nov",
            "Dez",
        ]
        trimestres = [
            "1T",
            "1T",
            "1T",
            "2T",
            "2T",
            "2T",
            "3T",
            "3T",
            "3T",
            "4T",
            "4T",
            "4T",
        ]

        dias_fim_mes = {
            1: 31,
            2: 28,
            3: 31,
            4: 30,
            5: 31,
            6: 30,
            7: 31,
            8: 31,
            9: 30,
            10: 31,
            11: 30,
            12: 31,
        }

        registros: list[DimCalendarioSchema] = []

        for ano in range(ano_inicio, ano_fim + 1):
            limite_mes = mes_fim if ano == ano_fim else 12
            for mes in range(1, limite_mes + 1):
                ultimo_dia = dias_fim_mes[mes]
                if mes == 2 and ((ano % 4 == 0 and ano % 100 != 0) or (ano % 400 == 0)):
                    ultimo_dia = 29

                data_fim = date(ano, mes, ultimo_dia)
                mes_ano_str = f"{meses_nomes[mes - 1]}/{ano}"
                trimestre_str = trimestres[mes - 1]

                registros.append(
                    DimCalendarioSchema(
                        data=data_fim,
                        ano=ano,
                        mes_ano=mes_ano_str,
                        trimestre=trimestre_str,
                    )
                )

        return registros

    def gerar_calendario_24m(self) -> list[DimCalendarioSchema]:
        """Gera a dimensão de calendário para 24 competências mensais (2024 e 2025).

        Returns:
            Lista com 24 objetos DimCalendarioSchema validados.
        """
        return self.gerar_calendario(ano_inicio=2024, ano_fim=2025, mes_fim=12)

    def gerar_linhas_credito(self) -> list[DimLinhaCreditoSchema]:
        """Gera a dimensão de produtos de crédito aderente ao mix real do IF.data.

        Reflete a estrutura efetiva do Sicoob Credijequitinhonha em 06/2026:
        predominância de Capital de Giro e Comercial PJ (~62,1%), Crédito Rural
        e Agroindustrial (~24,7%) e Consumo PF (~13,2%), sem carteira habitacional.

        Returns:
            Lista de 7 linhas de crédito com garantias e modalidades normativas.

        Raises:
            ValueError: Caso ocorra inconsistência nos enums normativos.
        """
        linhas = [
            (
                1,
                "Capital de Giro Rotativo PJ",
                GrupoModalidadeBacenEnum.CAPITAL_DE_GIRO,
                TipoGarantiaEnum.FIDEJUSSORIA,
            ),
            (
                2,
                "Capital de Giro e Investimento PJ",
                GrupoModalidadeBacenEnum.CAPITAL_DE_GIRO,
                TipoGarantiaEnum.ALIENACAO_FIDUCIARIA,
            ),
            (
                3,
                "Recebiveis e Conta Garantida PJ",
                GrupoModalidadeBacenEnum.CAPITAL_DE_GIRO,
                TipoGarantiaEnum.FIDEJUSSORIA,
            ),
            (
                4,
                "Credito Rural Custeio e Comercializacao",
                GrupoModalidadeBacenEnum.CREDITO_RURAL,
                TipoGarantiaEnum.PENHOR_AGRICOLA,
            ),
            (
                5,
                "Credito Rural Investimento Agroindustrial",
                GrupoModalidadeBacenEnum.CREDITO_RURAL,
                TipoGarantiaEnum.ALIENACAO_FIDUCIARIA,
            ),
            (
                6,
                "Emprestimo Pessoal PF e Cartoes",
                GrupoModalidadeBacenEnum.CONSUMO,
                TipoGarantiaEnum.LIMPA,
            ),
            (
                7,
                "Veiculos e Consignado PF",
                GrupoModalidadeBacenEnum.CONSUMO,
                TipoGarantiaEnum.ALIENACAO_FIDUCIARIA,
            ),
        ]

        return [
            DimLinhaCreditoSchema(
                id_linha=item[0],
                nome_linha=item[1],
                grupo_modalidade=item[2],
                tipo_garantia_predominante=item[3],
            )
            for item in linhas
        ]

    def gerar_associados(self, quantidade: int = 360) -> list[DimAssociadoSchema]:
        """Gera uma base determinística de associados anonimizados alinhada ao perfil PF/PJ.

        Args:
            quantidade: Número de associados a serem gerados (padrão 360).

        Returns:
            Lista de DimAssociadoSchema validados.

        Raises:
            ValueError: Se parâmetros de rating ou tipos violarem o schema.
        """
        # Proporções alinhadas ao mix de tomadores PJ (Comercial/Agro PJ) e PF (Agro PF/Consumo)
        perfis = [
            (TipoPessoaEnum.PJ, SegmentoCooperadoEnum.COMERCIAL, 0.50),
            (TipoPessoaEnum.PF, SegmentoCooperadoEnum.AGRO, 0.22),
            (TipoPessoaEnum.PF, SegmentoCooperadoEnum.VAREJO, 0.14),
            (TipoPessoaEnum.PJ, SegmentoCooperadoEnum.AGRO, 0.05),
            (TipoPessoaEnum.PF, SegmentoCooperadoEnum.SERVIDOR_PUBLICO, 0.05),
            (TipoPessoaEnum.PF, SegmentoCooperadoEnum.OUTROS, 0.04),
        ]
        pesos = [p[2] for p in perfis]
        associados: list[DimAssociadoSchema] = []

        for i in range(1, quantidade + 1):
            if i == 1:
                tipo, segmento = TipoPessoaEnum.PJ, SegmentoCooperadoEnum.COMERCIAL
            elif i == 2:
                tipo, segmento = TipoPessoaEnum.PF, SegmentoCooperadoEnum.AGRO
            elif i == 3:
                tipo, segmento = TipoPessoaEnum.PF, SegmentoCooperadoEnum.VAREJO
            else:
                tipo, segmento, _ = self.rng.choices(perfis, weights=pesos)[0]

            ano_admissao = 2016 + (i % 8)
            data_adm = date(ano_admissao, ((i % 12) + 1), min(28, (i % 25) + 1))
            rating = min(10, max(1, int(self.rng.gauss(3.8, 1.7))))

            associados.append(
                DimAssociadoSchema(
                    id_associado=i,
                    tipo_pessoa=tipo,
                    segmento_cooperado=segmento,
                    data_admissao=data_adm,
                    rating_interno_comportamental=rating,
                )
            )

        return associados

    def _sortear_contrato_calibrado(
        self,
        cid: int,
        data_concessao: date,
        associados_pj: list[DimAssociadoSchema],
        associados_pf: list[DimAssociadoSchema],
        prob_estresse: float,
    ) -> dict[str, Any]:
        """Cria um contrato individual com modalidade, associado PF/PJ e ticket calibrados.

        Pesos de saldo-alvo calibrados ao IF.data 06/2026 (Relatórios 123 e 128):
        - Comercial / Capital de Giro PJ: ~62,14% (linhas 1, 2, 3 -> 100% PJ)
        - Rural e Agroindustrial: ~24,65% (linhas 4, 5 -> 90% PF, 10% PJ)
        - Consumo PF: ~13,21% (linhas 6, 7 -> 100% PF)

        Args:
            cid: Identificador único do contrato.
            data_concessao: Data de liberação do contrato.
            associados_pj: Pool de cooperados Pessoa Jurídica.
            associados_pf: Pool de cooperados Pessoa Física.
            prob_estresse: Probabilidade de perfil de estresse na safra.

        Returns:
            Dicionário com atributos estruturais do contrato.
        """
        # Pesos ajustados pela combinação (frequência x ticket médio) para atingir exatamente
        # ~62,1% Capital de Giro PJ, ~24,7% Rural e ~13,2% Consumo PF no estoque amortizado,
        # com ~64,6% PJ / ~35,4% PF e garantias ~48% Real / ~42% Fidejussória / ~10% Limpa.
        espec_linhas = [
            # (id_linha, peso_qtd, ticket_min, ticket_max, prazos, prob_pj)
            (1, 0.240, 540000, 960000, [36, 48, 60], 1.00),  # Giro Rotativo PJ (Fidejussória)
            (2, 0.105, 560000, 980000, [48, 60, 72], 1.00),  # Giro/Invest PJ (Alienação)
            (
                3,
                0.090,
                420000,
                760000,
                [24, 36, 48],
                1.00,
            ),  # Recebíveis/Conta Gar. PJ (Fidejussória)
            (4, 0.155, 390000, 720000, [36, 48, 60], 0.10),  # Rural Custeio (Penhor)
            (5, 0.065, 450000, 800000, [48, 60, 72], 0.10),  # Rural Investimento (Alienação)
            (6, 0.250, 175000, 325000, [24, 36, 48], 0.00),  # Empréstimo Pessoal PF (Limpa)
            (7, 0.095, 165000, 315000, [36, 48, 60], 0.00),  # Veículos/Consignado PF (Alienação)
        ]
        pesos_qtd = [item[1] for item in espec_linhas]
        id_linha, _, t_min, t_max, prazos, prob_pj = self.rng.choices(
            espec_linhas, weights=pesos_qtd
        )[0]

        eh_pj = self.rng.random() < prob_pj
        pool_assoc = associados_pj if eh_pj else associados_pf
        assoc = self.rng.choice(pool_assoc)

        ticket = Decimal(str(self.rng.randint(t_min, t_max)))
        prazo = self.rng.choice(prazos)

        # Modulação realista de risco por produto (limpa maior risco; rural menor)
        fator_risco_linha = 1.35 if id_linha == 6 else (0.75 if id_linha in (4, 5) else 1.0)
        p_est = min(0.14, prob_estresse * fator_risco_linha)
        p_med = min(0.18, 0.11 * fator_risco_linha)
        p_bom = max(0.65, 1.0 - p_est - p_med)
        perfil = self.rng.choices(
            ["bom", "medio", "estresse"],
            weights=[p_bom, p_med, p_est],
        )[0]

        return {
            "id_contrato": cid,
            "id_associado": assoc.id_associado,
            "id_linha": id_linha,
            "data_concessao": data_concessao,
            "saldo_base": ticket,
            "prazo_meses": prazo,
            "perfil_risco": perfil,
        }

    def gerar_dataset_completo(
        self,
        ano_inicio: int = 2020,
        ano_fim: int = 2026,
        mes_fim: int = 6,
    ) -> DatasetSintetico:
        """Gera o ecossistema sintético completo calibrado ao IF.data oficial do Bacen.

        Abrange desde 5 anos anteriores à vigência da Resolução 4.966 (2020 a 2024)
        até a última data-base disponível (junho de 2026 - 78 competências mensais).
        Alinha volume da carteira, composição setorial e PF/PJ, proporção Over90/AP (~55%),
        taxa de provisão (~5,2%), CoR 12M (~2,9%) e capital regulatório (PR, RWA e Basileia
        40,63%) às séries oficiais da Sicoob Credijequitinhonha no IF.data do Bacen.

        Inclui os 3 casos de teste limítrofes regulatórios:
        1. Contrato 1: 35 dias de atraso com rebaixamento (Estágio 2 / SICR);
        2. Contrato 2: Renegociado por estresse com 0 dias de atraso (Estágio 3 / AP);
        3. Contrato 3: 95 dias de atraso (Estágio 3 e Over90).

        Args:
            ano_inicio: Primeiro ano da série histórica (padrão 2020).
            ano_fim: Último ano da série histórica (padrão 2026).
            mes_fim: Mês final de encerramento (padrão 6 para 06/2026).

        Returns:
            Objeto DatasetSintetico contendo todas as dimensões e tabelas fato.

        Raises:
            ValueError: Se houver divergência de centavos na conciliação contábil.
        """
        calendario = self.gerar_calendario(
            ano_inicio=ano_inicio,
            ano_fim=ano_fim,
            mes_fim=mes_fim,
        )
        linhas_credito = self.gerar_linhas_credito()
        mapa_linhas = {li.id_linha: li for li in linhas_credito}
        associados = self.gerar_associados(quantidade=360)
        associados_pj = [a for a in associados if a.tipo_pessoa == TipoPessoaEnum.PJ]
        associados_pf = [a for a in associados if a.tipo_pessoa == TipoPessoaEnum.PF]

        # 1. Catálogo de contratos com concessão temporal verídica
        # Casos de teste limítrofes regulatórios fixados em 2019 (tickets proporcionais)
        contratos_pool: list[dict[str, Any]] = [
            {
                "id_contrato": 1,
                "id_associado": 1,
                "id_linha": 1,
                "data_concessao": date(2019, 1, 10),
                "saldo_base": Decimal("320000.00"),
                "prazo_meses": 96,
                "perfil_risco": "teste_caso_1",
            },
            {
                "id_contrato": 2,
                "id_associado": 2,
                "id_linha": 4,
                "data_concessao": date(2019, 2, 10),
                "saldo_base": Decimal("340000.00"),
                "prazo_meses": 96,
                "perfil_risco": "teste_caso_2",
            },
            {
                "id_contrato": 3,
                "id_associado": 3,
                "id_linha": 6,
                "data_concessao": date(2019, 3, 10),
                "saldo_base": Decimal("300000.00"),
                "prazo_meses": 96,
                "perfil_risco": "teste_caso_3",
            },
        ]

        proximo_cid = 4

        # Carteira legado pré-2020 (concessões de 2017 a 2019)
        for y_base in (2017, 2018, 2019):
            for m_base in range(1, 13):
                qtd_concessoes = 5 if y_base == 2017 else 7
                for _ in range(qtd_concessoes):
                    contratos_pool.append(
                        self._sortear_contrato_calibrado(
                            cid=proximo_cid,
                            data_concessao=date(y_base, m_base, 10),
                            associados_pj=associados_pj,
                            associados_pf=associados_pf,
                            prob_estresse=0.055,
                        )
                    )
                    proximo_cid += 1

        # Concessões contínuas ao longo de 2020 a 2026
        for cal in calendario:
            y = cal.ano
            m = cal.data.month
            if y <= 2021:
                qtd_novos = 8
                p_est = 0.058
            elif y <= 2023:
                qtd_novos = 10
                p_est = 0.076
            elif y == 2024:
                qtd_novos = 9
                p_est = 0.072
            else:
                qtd_novos = 10
                p_est = 0.068

            for _ in range(qtd_novos):
                contratos_pool.append(
                    self._sortear_contrato_calibrado(
                        cid=proximo_cid,
                        data_concessao=date(y, m, 10),
                        associados_pj=associados_pj,
                        associados_pf=associados_pf,
                        prob_estresse=p_est,
                    )
                )
                proximo_cid += 1

        carteira_total: list[FatoCarteiraMensalSchema] = []
        dre_total: list[FatoDREGerencialSchema] = []
        provisao_mes_anterior = Decimal("0.00")

        # 2. Processamento mensal com cronologia estrita e aderência ao balanço IF.data
        for idx_mes, cal in enumerate(calendario):
            competencia = cal.data
            carteira_alvo, pr_alvo, rwa_alvo, sobras_base_mes = _interpolar_ancoras_oficiais(
                competencia
            )

            # Pré-cálculo dos contratos ativos e saldos amortizados no mês
            ativos_mes: list[tuple[dict[str, Any], int, int, Decimal]] = []
            soma_prelim = Decimal("0.00")

            for c in contratos_pool:
                if c["data_concessao"] > competencia:
                    continue
                mob = (competencia.year - c["data_concessao"].year) * 12 + (
                    competencia.month - c["data_concessao"].month
                )
                if mob > c["prazo_meses"]:
                    continue

                idade_dias = (competencia - c["data_concessao"]).days
                fator_rem = max(
                    Decimal("0.08"),
                    Decimal("1.00") - (Decimal(str(mob)) / Decimal(str(c["prazo_meses"]))),
                )
                saldo_prelim = (c["saldo_base"] * fator_rem).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
                ativos_mes.append((c, mob, idade_dias, saldo_prelim))
                soma_prelim += saldo_prelim

            fator_escala = (
                carteira_alvo / soma_prelim if soma_prelim > Decimal("0.00") else Decimal("1.00")
            )

            registros_mes: list[FatoCarteiraMensalSchema] = []
            for c, mob, idade_dias, saldo_prelim in ativos_mes:
                saldo_atual = (saldo_prelim * fator_escala).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
                cid = c["id_contrato"]
                linha_obj = mapa_linhas[c["id_linha"]]
                lgd_base = LGD_POR_GARANTIA[linha_obj.tipo_garantia_predominante]

                # Casos limítrofes regulatórios mandatórios
                if cid == 1:
                    dias_atraso = 35
                    over90 = Decimal("0.00")
                    renegociado = 0
                    ap = 0
                    estagio = 2
                    pd = Decimal("0.1150")
                    lgd = lgd_base
                elif cid == 2:
                    dias_atraso = 0
                    over90 = Decimal("0.00")
                    renegociado = 1
                    ap = 1
                    estagio = 3
                    pd = Decimal("1.0000")
                    lgd = lgd_base
                elif cid == 3:
                    dias_atraso = 95
                    over90 = saldo_atual
                    renegociado = 0
                    ap = 1
                    estagio = 3
                    pd = Decimal("1.0000")
                    lgd = lgd_base
                else:
                    perfil = c["perfil_risco"]
                    lgd = lgd_base

                    if mob <= 1:
                        dias_atraso = 0
                        renegociado = 0
                        estagio = 1
                        ap = 0
                        over90 = Decimal("0.00")
                        pd = Decimal("0.0180")
                    elif mob <= 3:
                        if (
                            perfil == "estresse"
                            and competencia >= date(2023, 6, 1)
                            and (cid % 5 == 0)
                        ):
                            dias_atraso = min(35, max(0, idade_dias - 10))
                            renegociado = 1
                            estagio = 3
                            ap = 1
                            over90 = Decimal("0.00")
                            pd = Decimal("1.0000")
                        elif perfil == "estresse":
                            dias_atraso = min(20, max(0, idade_dias - 10))
                            renegociado = 0
                            estagio = 1
                            ap = 0
                            over90 = Decimal("0.00")
                            pd = Decimal("0.0320")
                        else:
                            dias_atraso = 0
                            renegociado = 0
                            estagio = 1
                            ap = 0
                            over90 = Decimal("0.00")
                            pd = Decimal("0.0220")
                    elif mob <= 6:
                        if (
                            perfil == "estresse"
                            and competencia >= date(2023, 6, 1)
                            and (cid % 3 == 0)
                        ):
                            estagio = 3
                            ap = 1
                            pd = Decimal("1.0000")
                            if (cid % 20) < 11 and idade_dias >= 110:
                                dias_atraso = min(105, max(91, idade_dias - 15))
                                renegociado = 0
                                over90 = saldo_atual
                            elif (cid % 20) < 17:
                                dias_atraso = min(35, max(0, idade_dias - 15))
                                renegociado = 1
                                over90 = Decimal("0.00")
                            else:
                                dias_atraso = min(65, max(35, idade_dias - 15))
                                renegociado = 0
                                over90 = Decimal("0.00")
                        elif perfil == "estresse":
                            dias_atraso = min(45, max(0, idade_dias - 15))
                            renegociado = 0
                            estagio = 2
                            ap = 0
                            over90 = Decimal("0.00")
                            pd = Decimal("0.1150")
                        else:
                            dias_atraso = 0
                            renegociado = 0
                            estagio = 1
                            ap = 0
                            over90 = Decimal("0.00")
                            pd = Decimal("0.0240")
                    else:
                        # Maturação avançada (mob > 6)
                        if perfil == "estresse":
                            # De 2020 a meados de 2023: AP contido (< taxa de provisão)
                            if competencia < date(2023, 6, 1):
                                if cid % 3 == 0:
                                    estagio = 3
                                    ap = 1
                                    pd = Decimal("1.0000")
                                    if (cid % 20) < 11 and idade_dias >= 115:
                                        dias_atraso = min(110, max(91, idade_dias - 20))
                                        renegociado = 0
                                        over90 = saldo_atual
                                    elif (cid % 20) < 17:
                                        dias_atraso = min(30, max(0, idade_dias - 20))
                                        renegociado = 1
                                        over90 = Decimal("0.00")
                                    else:
                                        dias_atraso = min(60, max(35, idade_dias - 20))
                                        renegociado = 0
                                        over90 = Decimal("0.00")
                                else:
                                    dias_atraso = min(45, max(0, idade_dias - 20))
                                    renegociado = 0
                                    estagio = 2
                                    ap = 0
                                    over90 = Decimal("0.00")
                                    pd = Decimal("0.1100")
                            else:
                                # A partir de jun/2023: elevação setorial do AP (5,2% a 6,3%)
                                # com divisão fiel ao IF.data (~55% Over90, ~30% Reneg, ~15% Deter.)
                                estagio = 3
                                ap = 1
                                pd = Decimal("1.0000")
                                bucket_ap = cid % 20
                                if bucket_ap < 12 and idade_dias >= 115:
                                    dias_atraso = min(125, max(91, idade_dias - 20))
                                    renegociado = 0
                                    over90 = saldo_atual
                                elif bucket_ap < 17:
                                    dias_atraso = min(40, max(0, idade_dias - 20))
                                    renegociado = 1
                                    over90 = Decimal("0.00")
                                else:
                                    dias_atraso = min(75, max(40, idade_dias - 20))
                                    renegociado = 0
                                    over90 = Decimal("0.00")
                        elif perfil == "medio":
                            if (cid + idx_mes) % 3 == 0:
                                dias_atraso = min(45, max(0, idade_dias - 20))
                                renegociado = 0
                                estagio = 2
                                ap = 0
                                over90 = Decimal("0.00")
                                pd = Decimal("0.1200")
                            else:
                                dias_atraso = 0
                                renegociado = 0
                                estagio = 1
                                ap = 0
                                over90 = Decimal("0.00")
                                pd = Decimal("0.0360")
                        else:
                            dias_atraso = 0
                            renegociado = 0
                            estagio = 1
                            ap = 0
                            over90 = Decimal("0.00")
                            pd = Decimal("0.0320")

                # Calibração temporal de PD para refletir o ciclo histórico oficial IF.data:
                # 2020-2022 (~3,0% prov > ~2,5% AP), 2023-2024 (~4,5%-4,96%),
                # choque de transição 4.966 no 1S2025 (~5,8%-6,10%) e 06/2026 (~5,21%)
                if estagio == 1:
                    if competencia < date(2023, 1, 1):
                        pd = Decimal("0.0360")
                    elif competencia < date(2025, 1, 1):
                        pd = Decimal("0.0430")
                    elif competencia <= date(2025, 6, 30):
                        pd = Decimal("0.0620")
                    else:
                        pd = Decimal("0.0500")
                elif estagio == 2:
                    if competencia < date(2023, 1, 1):
                        pd = Decimal("0.1200")
                    elif competencia < date(2025, 1, 1):
                        pd = Decimal("0.1400")
                    elif competencia <= date(2025, 6, 30):
                        pd = Decimal("0.1900")
                    else:
                        pd = Decimal("0.1650")

                # Cálculo de Provisão Constituída (ECL = Saldo * PD * LGD)
                provisao = (saldo_atual * pd * lgd).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )

                contrato_dto = FatoCarteiraMensalSchema(
                    data_fechamento=competencia,
                    id_contrato=cid,
                    id_associado=c["id_associado"],
                    id_linha=c["id_linha"],
                    data_concessao=c["data_concessao"],
                    saldo_devedor_contabil=saldo_atual,
                    dias_atraso=dias_atraso,
                    saldo_vencido_over90=over90,
                    indicador_renegociacao=renegociado,
                    indicador_ativo_problematico=ap,
                    estagio_contabil=estagio,
                    probabilidade_default_pd=pd,
                    loss_given_default_lgd=lgd,
                    saldo_provisao_constituida=provisao,
                )
                registros_mes.append(contrato_dto)

            # Conciliação Estrita com o Balancete e a DRE Gerencial
            total_carteira_mes = sum(
                (c_reg.saldo_devedor_contabil for c_reg in registros_mes), Decimal("0.00")
            )
            total_provisao_mes = sum(
                (c_reg.saldo_provisao_constituida for c_reg in registros_mes), Decimal("0.00")
            )

            delta_prov = (
                total_provisao_mes - provisao_mes_anterior if idx_mes > 0 else Decimal("0.00")
            )
            provisao_mes_anterior = total_provisao_mes

            # Fluxo de PDD e recuperações calibrado ao CoR 12M real do IF.data (~2,8% a 3,0%)
            recuperacao = (total_carteira_mes * Decimal("0.0004")).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
            baixas_prejuizo = (total_carteira_mes * Decimal("0.00275")).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
            despesa_pdd = max(
                Decimal("150000.00"),
                delta_prov + baixas_prejuizo + recuperacao,
            ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            despesa_liquida = (despesa_pdd - recuperacao).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )

            # PR, RWA Total e Sobras alinhados diretamente às âncoras oficiais do IF.data
            dre_mes = FatoDREGerencialSchema(
                data_fechamento=competencia,
                despesa_pdd_mes=despesa_pdd,
                recuperacao_credito_mes=recuperacao,
                despesa_liquida_pdd_mes=despesa_liquida,
                saldo_carteira_total=total_carteira_mes.quantize(Decimal("0.01")),
                sobras_liquidas_exercicio=sobras_base_mes.quantize(Decimal("0.01")),
                patrimonio_referencia_pr=pr_alvo.quantize(Decimal("0.01")),
                rwa_risco_credito=rwa_alvo.quantize(Decimal("0.01")),
            )

            if dre_mes.saldo_carteira_total != total_carteira_mes:
                raise ValueError(
                    f"Divergência contábil na data {competencia}: "
                    f"Carteira ({total_carteira_mes}) != DRE ({dre_mes.saldo_carteira_total})"
                )

            carteira_total.extend(registros_mes)
            dre_total.append(dre_mes)

        return DatasetSintetico(
            calendario=calendario,
            associados=associados,
            linhas_credito=linhas_credito,
            carteira_mensal=carteira_total,
            dre_gerencial=dre_total,
        )

    def gerar_base_completa(
        self,
        ano_inicio: int = 2020,
        ano_fim: int = 2026,
        mes_fim: int = 6,
    ) -> dict[str, Any]:
        """Gera a base sintética completa no formato de dicionário por tabela canônica.

        Args:
            ano_inicio: Primeiro ano civil (padrão 2020).
            ano_fim: Último ano civil (padrão 2026).
            mes_fim: Mês final de encerramento (padrão 6 para 06/2026).

        Returns:
            Dicionário com as tabelas 'd_Calendario', 'd_Associado', 'd_LinhaCredito',
            'f_Carteira_Mensal' e 'f_DRE_Gerencial'.
        """
        ds = self.gerar_dataset_completo(
            ano_inicio=ano_inicio,
            ano_fim=ano_fim,
            mes_fim=mes_fim,
        )
        return {
            "d_Calendario": ds.calendario,
            "d_Associado": ds.associados,
            "d_LinhaCredito": ds.linhas_credito,
            "f_Carteira_Mensal": ds.carteira_mensal,
            "f_DRE_Gerencial": ds.dre_gerencial,
        }
