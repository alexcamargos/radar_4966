"""Motor de cálculo analítico e conciliação contábil em DuckDB / SQL.

Implementa as consultas analíticas canônicas especificadas no PRD:
Carteira Ativa, Saldo de AP, Taxa de Provisão, Gap de Cobertura,
% Over90 no AP, Cost of Risk (CoR 12M móvel) e auditoria contábil de centavos.
"""

from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Any

import duckdb
import pyarrow as pa

from src.config import REFERENCIA_PRS5_SIMULADO
from src.schemas.dimensions import (
    DimAssociadoSchema,
    DimCalendarioSchema,
    DimLinhaCreditoSchema,
)
from src.schemas.facts import FatoCarteiraMensalSchema, FatoDREGerencialSchema


class MotorAnaliticoDuckDB:
    """Encapsula as análises e consultas de inteligência em risco de crédito.

    Utiliza conexão in-memory do DuckDB com tipagem estrita para processamento
    analítico das tabelas fato e dimensões.
    """

    def __init__(self, con: duckdb.DuckDBPyConnection | None = None) -> None:
        """Inicializa a conexão in-memory com o DuckDB.

        Args:
            con: Conexão DuckDB opcional existente. Se None, cria uma nova em memória.
        """
        self.con = con or duckdb.connect(database=":memory:")

    def carregar_dados(
        self,
        calendario: list[DimCalendarioSchema],
        associados: list[DimAssociadoSchema],
        linhas: list[DimLinhaCreditoSchema],
        carteira: list[FatoCarteiraMensalSchema],
        dre: list[FatoDREGerencialSchema],
    ) -> None:
        """Carrega e registra as tabelas estruturadas no catálogo do DuckDB.

        Args:
            calendario: Lista de instâncias da dimensão calendário.
            associados: Lista de cooperados.
            linhas: Linhas e modalidades de crédito.
            carteira: Histórico mensal de contratos.
            dre: Balancete e demonstrativo gerencial mensal.
        """
        # Conversão em PyArrow Tables para ingestão analítica colunar sem perda de precisão
        tbl_cal = pa.Table.from_pylist([c.model_dump() for c in calendario])
        tbl_assoc = pa.Table.from_pylist([a.model_dump() for a in associados])
        tbl_linhas = pa.Table.from_pylist([li.model_dump() for li in linhas])
        tbl_cart = pa.Table.from_pylist([ca.model_dump() for ca in carteira])
        tbl_dre = pa.Table.from_pylist([d.model_dump() for d in dre])

        self.con.register("tmp_cal", tbl_cal)
        self.con.register("tmp_assoc", tbl_assoc)
        self.con.register("tmp_linhas", tbl_linhas)
        self.con.register("tmp_cart", tbl_cart)
        self.con.register("tmp_dre", tbl_dre)

        self.con.execute("CREATE OR REPLACE TABLE d_Calendario AS SELECT * FROM tmp_cal")
        self.con.execute("CREATE OR REPLACE TABLE d_Associado AS SELECT * FROM tmp_assoc")
        self.con.execute("CREATE OR REPLACE TABLE d_LinhaCredito AS SELECT * FROM tmp_linhas")
        self.con.execute("CREATE OR REPLACE TABLE f_Carteira_Mensal AS SELECT * FROM tmp_cart")
        self.con.execute("CREATE OR REPLACE TABLE f_DRE_Gerencial AS SELECT * FROM tmp_dre")

    def carregar_de_parquet(self, diretorio_interim: Path | str) -> None:
        """Carrega e registra as tabelas intermediárias em formato Parquet no catálogo do DuckDB.

        Args:
            diretorio_interim: Caminho para o diretório interim contendo os arquivos parquet.

        Raises:
            FileNotFoundError: Se algum arquivo parquet obrigatório não for encontrado.
        """
        p = Path(diretorio_interim)
        arquivos = {
            "d_Calendario": p / "calendario_staging.parquet",
            "d_Associado": p / "associados_staging.parquet",
            "d_LinhaCredito": p / "linhas_credito_staging.parquet",
            "f_Carteira_Mensal": p / "carteira_staging.parquet",
            "f_DRE_Gerencial": p / "dre_staging.parquet",
        }
        for tabela, arq in arquivos.items():
            if not arq.exists():
                raise FileNotFoundError(f"Arquivo parquet obrigatório '{arq}' não encontrado.")
            caminho_sql = arq.resolve().as_posix()
            self.con.execute(
                f"CREATE OR REPLACE TABLE {tabela} AS SELECT * FROM read_parquet('{caminho_sql}')"
            )

    def calcular_kpis_fechamento(self, data_base: date) -> dict[str, Any]:
        """Calcula os KPIs executivos sintéticos da cooperativa na data-base informada.

        Args:
            data_base: Data da competência avaliada.

        Returns:
            Dicionário contendo os indicadores: carteira_ativa, saldo_ap, taxa_ap_pct,
            taxa_prov_pct, gap_cobertura_pct, taxa_over90_pct, over90_no_ap_pct e
            indice_cobertura_ecl.

        Raises:
            ValueError: Se não houver registros para a data_base solicitada.
        """
        sql = """
        SELECT
            COALESCE(SUM(saldo_devedor_contabil), 0.0) AS carteira_ativa,
            COALESCE(SUM(CASE WHEN indicador_ativo_problematico = 1
                THEN saldo_devedor_contabil ELSE 0 END), 0.0) AS saldo_ap,
            COALESCE(SUM(saldo_provisao_constituida), 0.0) AS saldo_provisao,
            COALESCE(SUM(CASE WHEN dias_atraso > 90
                THEN saldo_devedor_contabil ELSE 0 END), 0.0) AS saldo_over90,
            COALESCE(
                SUM(saldo_devedor_contabil * probabilidade_default_pd * loss_given_default_lgd),
                0.0,
            ) AS soma_ecl_estimada
        FROM f_Carteira_Mensal
        WHERE data_fechamento = ?
        """
        res = self.con.execute(sql, [data_base]).fetchone()
        if not res or res[0] == 0.0:
            raise ValueError(f"Nenhum registro encontrado para a competência {data_base}.")

        carteira_ativa = Decimal(str(round(res[0], 2)))
        saldo_ap = Decimal(str(round(res[1], 2)))
        saldo_prov = Decimal(str(round(res[2], 2)))
        saldo_over90 = Decimal(str(round(res[3], 2)))
        ecl_estimada = Decimal(str(round(res[4], 2)))

        taxa_ap = Decimal("0.00")
        taxa_prov = Decimal("0.00")
        taxa_over90 = Decimal("0.00")
        over90_no_ap = Decimal("0.00")
        cobertura_ecl = Decimal("0.0000")

        if carteira_ativa > Decimal("0.00"):
            taxa_ap = round((saldo_ap / carteira_ativa) * Decimal("100.00"), 2)
            taxa_prov = round((saldo_prov / carteira_ativa) * Decimal("100.00"), 2)
            taxa_over90 = round((saldo_over90 / carteira_ativa) * Decimal("100.00"), 2)

        gap_cobertura = taxa_prov - taxa_ap

        if saldo_ap > Decimal("0.00"):
            over90_no_ap = round((saldo_over90 / saldo_ap) * Decimal("100.00"), 2)

        if ecl_estimada > Decimal("0.00"):
            cobertura_ecl = round(saldo_prov / ecl_estimada, 4)

        return {
            "data_base": data_base,
            "carteira_ativa": carteira_ativa,
            "saldo_ativo_problematico": saldo_ap,
            "saldo_provisao_constituida": saldo_prov,
            "saldo_over90": saldo_over90,
            "taxa_ativo_problematico_pct": taxa_ap,
            "taxa_provisao_pct": taxa_prov,
            "gap_cobertura_pct": gap_cobertura,
            "taxa_inadimplencia_over90_pct": taxa_over90,
            "percentual_over90_no_ap_pct": over90_no_ap,
            "indice_cobertura_ecl": cobertura_ecl,
        }

    def calcular_serie_historica_mensal(self) -> list[dict[str, Any]]:
        """Calcula a evolução temporal das taxas de AP e provisão mês a mês.

        Identifica dinamicamente a data exata do cruzamento onde Prov% cruzou abaixo de AP%.

        Returns:
            Lista de dicionários ordenados com as séries mensais e flag de cruzamento.
        """
        sql = """
        SELECT
            data_fechamento,
            ROUND(SUM(CASE WHEN indicador_ativo_problematico = 1
                THEN saldo_devedor_contabil ELSE 0 END) /
                NULLIF(SUM(saldo_devedor_contabil), 0) * 100, 2) AS taxa_ap,
            ROUND(SUM(saldo_provisao_constituida) /
                NULLIF(SUM(saldo_devedor_contabil), 0) * 100, 2) AS taxa_prov,
            SUM(saldo_devedor_contabil) AS saldo_carteira
        FROM f_Carteira_Mensal
        GROUP BY data_fechamento
        ORDER BY data_fechamento
        """
        rows = self.con.execute(sql).fetchall()

        serie: list[dict[str, Any]] = []
        cruzou_abaixo_encontrado = False
        prev_prov: Decimal | None = None
        prev_ap: Decimal | None = None

        for r in rows:
            dt = r[0]
            t_ap = Decimal(str(r[1]))
            t_prov = Decimal(str(r[2]))
            saldo = Decimal(str(round(r[3], 2)))

            # Ponto exato onde provisão cruza abaixo da taxa de AP (transição de Prov >= AP)
            marcador_cruzamento = False
            if (
                not cruzou_abaixo_encontrado
                and prev_prov is not None
                and prev_ap is not None
                and prev_prov >= prev_ap
                and t_prov < t_ap
            ):
                marcador_cruzamento = True
                cruzou_abaixo_encontrado = True

            prev_prov = t_prov
            prev_ap = t_ap

            serie.append(
                {
                    "data_fechamento": dt,
                    "taxa_ap": t_ap,
                    "taxa_provisao": t_prov,
                    "saldo_carteira": saldo,
                    "gap_cobertura": t_prov - t_ap,
                    "cruzamento_alerta": marcador_cruzamento,
                }
            )

        return serie

    def calcular_distribuicao_estagios(self, data_base: date) -> list[dict[str, Any]]:
        """Gera a distribuição de saldos e proporção por Estágio na data-base.

        Args:
            data_base: Competência de apuração.

        Returns:
            Lista com saldos e percentuais dos Estágios 1, 2 e 3.
        """
        sql = """
        SELECT
            estagio_contabil,
            SUM(saldo_devedor_contabil) AS saldo_estagio,
            ROUND(SUM(saldo_devedor_contabil) /
                NULLIF((SELECT SUM(saldo_devedor_contabil)
                        FROM f_Carteira_Mensal
                        WHERE data_fechamento = ?), 0) * 100, 2) AS percentual_estagio
        FROM f_Carteira_Mensal
        WHERE data_fechamento = ?
        GROUP BY estagio_contabil
        ORDER BY estagio_contabil
        """
        rows = self.con.execute(sql, [data_base, data_base]).fetchall()
        return [
            {
                "estagio": r[0],
                "saldo_estagio": Decimal(str(round(r[1], 2))),
                "percentual_estagio": Decimal(str(r[2])),
            }
            for r in rows
        ]

    def calcular_decomposicao_ap(self, data_base: date) -> dict[str, Any]:
        """Calcula a quebra da origem do Ativo Problemático na data-base.

        Categorias canônicas da Resolução CMN nº 4.966:
        1. Atraso Prolongado (> 90 dias)
        2. Renegociação por Estresse Financeiro (Forbearance)
        3. Deterioração de Rating (nível 10) e Indício Objetivo de Perda / Insolvência

        Args:
            data_base: Competência contábil de apuração.

        Returns:
            Dicionário categorizando saldos e percentuais sobre o total do AP.
        """
        sql = """
        SELECT
            SUM(CASE WHEN dias_atraso > 90 THEN saldo_devedor_contabil ELSE 0 END) AS over90,
            SUM(CASE WHEN indicador_renegociacao = 1 AND dias_atraso <= 90
                THEN saldo_devedor_contabil ELSE 0 END) AS renegociacao,
            SUM(CASE WHEN dias_atraso <= 90 AND indicador_renegociacao = 0 AND
                indicador_ativo_problematico = 1
                THEN saldo_devedor_contabil ELSE 0 END) AS outros_insolvencia,
            SUM(CASE WHEN indicador_ativo_problematico = 1
                THEN saldo_devedor_contabil ELSE 0 END) AS total_ap
        FROM f_Carteira_Mensal
        WHERE data_fechamento = ?
        """
        res = self.con.execute(sql, [data_base]).fetchone()
        if not res:
            return {
                "total_ativo_problematico": Decimal("0.00"),
                "saldo_over90": Decimal("0.00"),
                "percentual_over90": Decimal("0.00"),
                "saldo_renegociacao": Decimal("0.00"),
                "percentual_renegociacao": Decimal("0.00"),
                "saldo_deterioracao_insolvencia": Decimal("0.00"),
                "percentual_deterioracao_insolvencia": Decimal("0.00"),
                "saldo_outros_preventivos": Decimal("0.00"),
                "percentual_outros_preventivos": Decimal("0.00"),
            }

        over90 = Decimal(str(round(res[0] or 0.0, 2)))
        reneg = Decimal(str(round(res[1] or 0.0, 2)))
        outros = Decimal(str(round(res[2] or 0.0, 2)))
        total_ap = Decimal(str(round(res[3] or 0.0, 2)))

        p_over90 = (
            round((over90 / total_ap) * Decimal("100.00"), 2) if total_ap > 0 else Decimal("0.00")
        )
        p_reneg = (
            round((reneg / total_ap) * Decimal("100.00"), 2) if total_ap > 0 else Decimal("0.00")
        )
        p_outros = (
            round((outros / total_ap) * Decimal("100.00"), 2) if total_ap > 0 else Decimal("0.00")
        )

        return {
            "total_ativo_problematico": total_ap,
            "saldo_over90": over90,
            "percentual_over90": p_over90,
            "saldo_renegociacao": reneg,
            "percentual_renegociacao": p_reneg,
            "saldo_deterioracao_insolvencia": outros,
            "percentual_deterioracao_insolvencia": p_outros,
            # Chaves legadas preservadas para retrocompatibilidade
            "saldo_outros_preventivos": outros,
            "percentual_outros_preventivos": p_outros,
        }

    def calcular_custo_credito_movel_12m(self) -> list[dict[str, Any]]:
        """Calcula o Custo de Crédito (Cost of Risk - CoR 12M%) em janela móvel.

        Equação regulatória canônica:
        Despesa líquida de provisão acumulada em 12 meses dividida pela carteira média do período.
        Calcula o indicador quando há 12 competências mensais distintas e consecutivas.

        Returns:
            Lista com os fechamentos contábeis mensais e os indicadores de CoR 12M.

        Raises:
            duckdb.Error: Se a consulta não puder ser executada.
        """
        sql = """
        WITH dre_acumulado AS (
            SELECT
                data_fechamento,
                despesa_liquida_pdd_mes,
                saldo_carteira_total,
                SUM(despesa_liquida_pdd_mes) OVER (
                    ORDER BY data_fechamento
                    ROWS BETWEEN 11 PRECEDING AND CURRENT ROW
                ) AS despesa_pdd_12m,
                AVG(saldo_carteira_total) OVER (
                    ORDER BY data_fechamento
                    ROWS BETWEEN 11 PRECEDING AND CURRENT ROW
                ) AS media_carteira_12m,
                COUNT(DISTINCT DATE_TRUNC('month', data_fechamento)) OVER (
                    ORDER BY data_fechamento
                    ROWS BETWEEN 11 PRECEDING AND CURRENT ROW
                ) AS qtd_meses,
                MIN(data_fechamento) OVER (
                    ORDER BY data_fechamento
                    ROWS BETWEEN 11 PRECEDING AND CURRENT ROW
                ) AS inicio_janela
            FROM f_DRE_Gerencial
        ),
        janela_completa AS (
            SELECT *,
                qtd_meses = 12
                AND DATE_DIFF('month', inicio_janela, data_fechamento) = 11 AS completa
            FROM dre_acumulado
        )
        SELECT
            data_fechamento,
            CASE WHEN completa THEN ROUND(despesa_pdd_12m, 2) END AS despesa_pdd_12m,
            CASE WHEN completa THEN ROUND(media_carteira_12m, 2) END AS media_carteira_12m,
            CASE WHEN completa
                THEN ROUND(despesa_pdd_12m / NULLIF(media_carteira_12m, 0) * 100, 2)
            END AS percentual_cor_12m
        FROM janela_completa
        ORDER BY data_fechamento;
        """
        rows = self.con.execute(sql).fetchall()
        return [
            {
                "data_fechamento": r[0],
                "despesa_pdd_12m": Decimal(str(r[1])) if r[1] is not None else None,
                "media_carteira_12m": Decimal(str(r[2])) if r[2] is not None else None,
                "percentual_cor_12m": Decimal(str(r[3])) if r[3] is not None else None,
            }
            for r in rows
        ]

    def calcular_dispersao_por_linha(self, data_base: date) -> list[dict[str, Any]]:
        """Calcula dispersão de crescimento, risco e garantias por modalidade de crédito.

        Args:
            data_base: Competência de apuração atual.

        Returns:
            Lista com indicadores de volume, provisão, taxa de risco, garantia,
            crescimento 12M, taxa de AP e médias ponderadas de PD e LGD por linha.
        """
        sql = """
        WITH data_12m AS (
            SELECT MAX(data_fechamento) AS dt_ref
            FROM f_Carteira_Mensal
            WHERE data_fechamento <= (? - INTERVAL 12 MONTH)
        ),
        atual AS (
            SELECT
                li.id_linha,
                li.nome_linha,
                li.grupo_modalidade,
                li.tipo_garantia_predominante,
                SUM(c.saldo_devedor_contabil) AS saldo_linha,
                SUM(c.saldo_provisao_constituida) AS provisao_linha,
                ROUND(
                    SUM(c.saldo_provisao_constituida) /
                    NULLIF(SUM(c.saldo_devedor_contabil), 0) * 100,
                    2
                ) AS taxa_risco_linha,
                ROUND(
                    SUM(CASE WHEN c.indicador_ativo_problematico = 1
                        THEN c.saldo_devedor_contabil ELSE 0 END) /
                    NULLIF(SUM(c.saldo_devedor_contabil), 0) * 100,
                    2
                ) AS taxa_ap_linha_pct,
                ROUND(
                    SUM(c.saldo_devedor_contabil * c.probabilidade_default_pd) /
                    NULLIF(SUM(c.saldo_devedor_contabil), 0) * 100,
                    2
                ) AS pd_media_pct,
                ROUND(
                    SUM(c.saldo_devedor_contabil * c.loss_given_default_lgd) /
                    NULLIF(SUM(c.saldo_devedor_contabil), 0) * 100,
                    2
                ) AS lgd_medio_pct
            FROM f_Carteira_Mensal c
            JOIN d_LinhaCredito li ON c.id_linha = li.id_linha
            WHERE c.data_fechamento = ?
            GROUP BY
                li.id_linha,
                li.nome_linha,
                li.grupo_modalidade,
                li.tipo_garantia_predominante
        ),
        anterior AS (
            SELECT
                c.id_linha,
                SUM(c.saldo_devedor_contabil) AS saldo_12m
            FROM f_Carteira_Mensal c
            JOIN data_12m d ON c.data_fechamento = d.dt_ref
            GROUP BY c.id_linha
        )
        SELECT
            a.id_linha,
            a.nome_linha,
            a.grupo_modalidade,
            a.saldo_linha,
            a.provisao_linha,
            a.taxa_risco_linha,
            a.tipo_garantia_predominante,
            COALESCE(
                ROUND(((a.saldo_linha - ant.saldo_12m) / NULLIF(ant.saldo_12m, 0)) * 100, 2),
                0.00
            ) AS crescimento_12m_pct,
            a.taxa_ap_linha_pct,
            a.pd_media_pct,
            a.lgd_medio_pct
        FROM atual a
        LEFT JOIN anterior ant ON a.id_linha = ant.id_linha
        ORDER BY a.saldo_linha DESC
        """
        rows = self.con.execute(sql, [data_base, data_base]).fetchall()
        return [
            {
                "id_linha": r[0],
                "nome_linha": r[1],
                "grupo_modalidade": r[2],
                "saldo_linha": Decimal(str(round(r[3], 2))),
                "provisao_linha": Decimal(str(round(r[4], 2))),
                "taxa_risco_linha": Decimal(str(r[5])),
                "tipo_garantia_predominante": r[6],
                "crescimento_12m_pct": Decimal(str(r[7])),
                "taxa_ap_linha_pct": Decimal(str(r[8])),
                "pd_media_pct": Decimal(str(r[9])),
                "lgd_medio_pct": Decimal(str(r[10])),
            }
            for r in rows
        ]

    def calcular_resumo_ecl_por_estagio(self, data_base: date) -> list[dict[str, Any]]:
        """Calcula os parâmetros médios ponderados de ECL (PD, LGD, EAD) por Estágio 4.966.

        Args:
            data_base: Competência contábil avaliada.

        Returns:
            Lista ordenada pelos Estágios 1, 2 e 3 contendo quantidade de contratos,
            saldo devedor, participação na carteira, PD média, LGD médio, ECL estimada,
            provisão constituída e taxa de cobertura do estágio.
        """
        sql = """
        WITH total_cart AS (
            SELECT NULLIF(SUM(saldo_devedor_contabil), 0) AS total_saldo
            FROM f_Carteira_Mensal
            WHERE data_fechamento = ?
        )
        SELECT
            c.estagio_contabil,
            COUNT(*) AS qtd_contratos,
            SUM(c.saldo_devedor_contabil) AS saldo_devedor,
            ROUND(
                SUM(c.saldo_devedor_contabil) / MAX(t.total_saldo) * 100,
                2
            ) AS percentual_carteira,
            ROUND(
                SUM(c.saldo_devedor_contabil * c.probabilidade_default_pd) /
                NULLIF(SUM(c.saldo_devedor_contabil), 0) * 100,
                2
            ) AS pd_media_ponderada_pct,
            ROUND(
                SUM(c.saldo_devedor_contabil * c.loss_given_default_lgd) /
                NULLIF(SUM(c.saldo_devedor_contabil), 0) * 100,
                2
            ) AS lgd_medio_ponderado_pct,
            SUM(
                c.saldo_devedor_contabil *
                c.probabilidade_default_pd *
                c.loss_given_default_lgd
            ) AS ecl_estimada,
            SUM(c.saldo_provisao_constituida) AS provisao_constituida,
            ROUND(
                SUM(c.saldo_provisao_constituida) /
                NULLIF(SUM(c.saldo_devedor_contabil), 0) * 100,
                2
            ) AS taxa_cobertura_estagio_pct
        FROM f_Carteira_Mensal c
        CROSS JOIN total_cart t
        WHERE c.data_fechamento = ?
        GROUP BY c.estagio_contabil
        ORDER BY c.estagio_contabil
        """
        rows = self.con.execute(sql, [data_base, data_base]).fetchall()
        return [
            {
                "estagio": int(r[0]),
                "qtd_contratos": int(r[1]),
                "saldo_devedor": Decimal(str(round(r[2], 2))),
                "percentual_carteira": Decimal(str(r[3])),
                "pd_media_ponderada_pct": Decimal(str(r[4])),
                "lgd_medio_ponderado_pct": Decimal(str(r[5])),
                "ecl_estimada": Decimal(str(round(r[6], 2))),
                "provisao_constituida": Decimal(str(round(r[7], 2))),
                "taxa_cobertura_estagio_pct": Decimal(str(r[8])),
            }
            for r in rows
        ]

    def calcular_matriz_migracao_estagios(self, data_base: date) -> dict[str, Any]:
        """Calcula a matriz de transição mensal (roll-rate) entre os Estágios 1, 2 e 3.

        Compara o enquadramento dos contratos na competência imediatamente anterior
        com a competência de referência.

        Args:
            data_base: Competência de destino para análise de migração.

        Returns:
            Dicionário com datas de referência, células da matriz 3x3 e totais
            consolidados de deterioração SICR, novos defaults e curas.
        """
        res_prev = self.con.execute(
            "SELECT MAX(data_fechamento) FROM f_Carteira_Mensal WHERE data_fechamento < ?",
            [data_base],
        ).fetchone()
        data_anterior: date | None = res_prev[0] if res_prev else None
        if data_anterior is None:
            return {
                "data_origem": None,
                "data_destino": data_base,
                "celulas": [],
                "resumo": {
                    "estavel_contratos": 0,
                    "estavel_saldo": Decimal("0.00"),
                    "deterioracao_sicr_contratos": 0,
                    "deterioracao_sicr_saldo": Decimal("0.00"),
                    "default_novo_contratos": 0,
                    "default_novo_saldo": Decimal("0.00"),
                    "cura_contratos": 0,
                    "cura_saldo": Decimal("0.00"),
                },
            }

        sql = """
        WITH origem AS (
            SELECT
                id_contrato,
                estagio_contabil AS estagio_origem,
                saldo_devedor_contabil AS saldo_origem
            FROM f_Carteira_Mensal
            WHERE data_fechamento = ?
        ),
        destino AS (
            SELECT
                id_contrato,
                estagio_contabil AS estagio_destino,
                saldo_devedor_contabil AS saldo_destino
            FROM f_Carteira_Mensal
            WHERE data_fechamento = ?
        ),
        totais_origem AS (
            SELECT
                o.estagio_origem,
                SUM(d.saldo_destino) AS saldo_total_origem
            FROM origem o
            JOIN destino d ON o.id_contrato = d.id_contrato
            GROUP BY o.estagio_origem
        )
        SELECT
            o.estagio_origem,
            d.estagio_destino,
            COUNT(*) AS qtd_contratos,
            SUM(d.saldo_destino) AS saldo_atual,
            ROUND(
                SUM(d.saldo_destino) / NULLIF(MAX(t.saldo_total_origem), 0) * 100,
                2
            ) AS percentual_origem
        FROM origem o
        JOIN destino d ON o.id_contrato = d.id_contrato
        JOIN totais_origem t ON o.estagio_origem = t.estagio_origem
        GROUP BY o.estagio_origem, d.estagio_destino
        ORDER BY o.estagio_origem, d.estagio_destino
        """
        rows = self.con.execute(sql, [data_anterior, data_base]).fetchall()

        mapa_celulas: dict[tuple[int, int], tuple[int, Decimal, Decimal]] = {
            (int(r[0]), int(r[1])): (
                int(r[2]),
                Decimal(str(round(r[3], 2))),
                Decimal(str(r[4])),
            )
            for r in rows
        }

        celulas: list[dict[str, Any]] = []
        estavel_contratos = 0
        estavel_saldo = Decimal("0.00")
        sicr_contratos = 0
        sicr_saldo = Decimal("0.00")
        default_contratos = 0
        default_saldo = Decimal("0.00")
        cura_contratos = 0
        cura_saldo = Decimal("0.00")

        for orig in (1, 2, 3):
            for dest in (1, 2, 3):
                qtd, saldo, pct = mapa_celulas.get(
                    (orig, dest), (0, Decimal("0.00"), Decimal("0.00"))
                )
                celulas.append(
                    {
                        "estagio_origem": orig,
                        "estagio_destino": dest,
                        "qtd_contratos": qtd,
                        "saldo_atual": saldo,
                        "percentual_origem": pct,
                    }
                )
                if orig == dest:
                    estavel_contratos += qtd
                    estavel_saldo += saldo
                elif orig == 1 and dest == 2:
                    sicr_contratos += qtd
                    sicr_saldo += saldo
                elif dest == 3 and orig < 3:
                    default_contratos += qtd
                    default_saldo += saldo
                elif dest < orig:
                    cura_contratos += qtd
                    cura_saldo += saldo

        return {
            "data_origem": data_anterior,
            "data_destino": data_base,
            "celulas": celulas,
            "resumo": {
                "estavel_contratos": estavel_contratos,
                "estavel_saldo": estavel_saldo,
                "deterioracao_sicr_contratos": sicr_contratos,
                "deterioracao_sicr_saldo": sicr_saldo,
                "default_novo_contratos": default_contratos,
                "default_novo_saldo": default_saldo,
                "cura_contratos": cura_contratos,
                "cura_saldo": cura_saldo,
            },
        }

    def calcular_ponte_dre_capital_12m(self, data_base: date) -> dict[str, Any]:
        """Agrega a ponte econômico-financeira de 12 meses entre DRE, Sobras e Capital.

        Consolida despesa bruta de PDD, recuperações de crédito, despesa líquida,
        sobras acumuladas em 12 meses, Patrimônio de Referência, RWA e Índice de Basileia.

        Args:
            data_base: Competência final da janela móvel de 12 meses.

        Returns:
            Dicionário com indicadores contábeis e prudenciais conciliados em Decimal.

        Raises:
            ValueError: Se não houver lançamentos na DRE até a data-base informada.
        """
        sql_12m = """
        WITH janela AS (
            SELECT *
            FROM f_DRE_Gerencial
            WHERE data_fechamento <= ?
            ORDER BY data_fechamento DESC
            LIMIT 12
        )
        SELECT
            COALESCE(SUM(despesa_pdd_mes), 0.0) AS despesa_bruta_12m,
            COALESCE(SUM(recuperacao_credito_mes), 0.0) AS recuperacao_12m,
            COALESCE(SUM(despesa_liquida_pdd_mes), 0.0) AS despesa_liquida_12m,
            COALESCE(SUM(sobras_liquidas_exercicio), 0.0) AS sobras_12m,
            COUNT(*) AS meses_janela
        FROM janela
        """
        res_12m = self.con.execute(sql_12m, [data_base]).fetchone()
        res_atu = self.con.execute(
            """
            SELECT
                sobras_liquidas_exercicio,
                patrimonio_referencia_pr,
                rwa_total,
                saldo_carteira_total
            FROM f_DRE_Gerencial
            WHERE data_fechamento = ?
            """,
            [data_base],
        ).fetchone()

        if not res_12m or not res_atu or int(res_12m[4]) == 0:
            raise ValueError(f"Nenhum lançamento de DRE encontrado para a competência {data_base}.")

        desp_bruta = Decimal(str(round(res_12m[0], 2)))
        recup = Decimal(str(round(res_12m[1], 2)))
        desp_liq = Decimal(str(round(res_12m[2], 2)))
        sobras_12m = Decimal(str(round(res_12m[3], 2)))
        sobras_mes = Decimal(str(round(res_atu[0], 2)))
        pr = Decimal(str(round(res_atu[1], 2)))
        rwa = Decimal(str(round(res_atu[2], 2)))
        carteira = Decimal(str(round(res_atu[3], 2)))

        basileia = round((pr / rwa) * Decimal("100.00"), 2) if rwa > 0 else Decimal("0.00")
        margem_solvencia = basileia - REFERENCIA_PRS5_SIMULADO

        return {
            "data_base": data_base,
            "meses_janela": int(res_12m[4]),
            "despesa_bruta_pdd_12m": desp_bruta,
            "recuperacao_credito_12m": recup,
            "despesa_liquida_pdd_12m": desp_liq,
            "sobras_liquidas_12m": sobras_12m,
            "sobras_mes_atual": sobras_mes,
            "patrimonio_referencia": pr,
            "rwa_total": rwa,
            "referencia_capital_pct": REFERENCIA_PRS5_SIMULADO,
            "saldo_carteira_total": carteira,
            "indice_basileia_pct": basileia,
            "margem_solvencia_pp": margem_solvencia,
        }

    def auditar_conciliacao_carteira_balancete(self) -> list[dict[str, Any]]:
        """Compara e audita a conciliação ao centavo entre a carteira e o balancete DRE.

        Returns:
            Lista de discrepâncias encontradas por mês. Lista vazia indica conciliação
            100% perfeita.
        """
        sql = """
        WITH carteira_agregada AS (
            SELECT
                data_fechamento,
                ROUND(SUM(saldo_devedor_contabil), 2) AS soma_carteira
            FROM f_Carteira_Mensal
            GROUP BY data_fechamento
        )
        SELECT
            COALESCE(d.data_fechamento, c.data_fechamento),
            d.saldo_carteira_total AS saldo_dre,
            c.soma_carteira AS saldo_carteira,
            ROUND(d.saldo_carteira_total - c.soma_carteira, 2) AS divergencia
        FROM f_DRE_Gerencial d
        FULL OUTER JOIN carteira_agregada c ON d.data_fechamento = c.data_fechamento
        WHERE d.saldo_carteira_total IS DISTINCT FROM c.soma_carteira
        ORDER BY 1
        """
        rows = self.con.execute(sql).fetchall()
        return [
            {
                "data_fechamento": r[0],
                "saldo_dre": Decimal(str(r[1])) if r[1] is not None else None,
                "saldo_carteira": Decimal(str(r[2])) if r[2] is not None else None,
                "divergencia": Decimal(str(r[3])) if r[3] is not None else None,
            }
            for r in rows
        ]
