"""Exportador estruturado do dataset executivo consolidado para o dashboard web.

Gera e compila métricas de carteira, conciliação contábil, perda esperada,
benchmarking Bacen (IF.data/REF), safras (MOB) e parâmetros para o simulador de capital.
"""

import json
import logging
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any
from uuid import uuid4

import src.config as cfg
from src.analytics.metrics import MotorAnaliticoDuckDB
from src.ingestion.ifdata_client import IFDataClient
from src.ingestion.ref_client import REFClient
from src.ingestion.synthetic_generator import SyntheticDataGenerator
from src.schemas.facts import FatoIFDataSNCCSchema, PublicacaoREFSchema
from src.staging.classifier_4966 import MotorClassificador4966

logger = logging.getLogger(__name__)


def converter_serializavel(obj: Any) -> Any:
    """Converte recursivamente objetos Decimal e date em formatos nativos JSON.

    Args:
        obj: Objeto qualquer a ser convertido.

    Returns:
        Versão serializável compatível com json.dumps (float para Decimal e str para date).
    """
    if isinstance(obj, Decimal):
        return float(obj)
    if isinstance(obj, date):
        return obj.isoformat()
    if isinstance(obj, dict):
        return {k: converter_serializavel(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [converter_serializavel(elem) for elem in obj]
    return obj


def exportar_dashboard_data(
    caminho_saida: Path | str = "dashboard/data/dashboard_data.json",
    seed: int = 42,
    *,
    base_singular: dict[str, Any] | None = None,
    dados_ifdata: list[FatoIFDataSNCCSchema] | None = None,
    publicacao_ref: PublicacaoREFSchema | None = None,
) -> dict[str, Any]:
    """Compila e grava o arquivo JSON consumido diretamente pelo dashboard nativo.

    Args:
        caminho_saida: Caminho relativo ou absoluto do arquivo JSON de destino.
        seed: Semente determinística do gerador sintético.
        base_singular: Base da singular já normalizada pelo pipeline, quando disponível.
        dados_ifdata: Observações oficiais já coletadas.
        publicacao_ref: Publicação oficial já coletada.

    Returns:
        Dicionário compilado com os dados estruturados do dashboard.

    Raises:
        OSError: Se houver falha ao escrever o dataset.
        ValueError: Se os dados obrigatórios de mercado estiverem ausentes.
        httpx.HTTPError: Se uma coleta oficial solicitada falhar.
    """
    if dados_ifdata is None:
        dados_ifdata = IFDataClient().obter_dados_ifdata()
    if publicacao_ref is None:
        publicacao_ref = REFClient().obter_publicacao()
    if (
        not dados_ifdata
        or any(not item.fonte_url for item in dados_ifdata)
        or not publicacao_ref.indicadores
        or not publicacao_ref.estudo.serie_mensal_ap
        or not publicacao_ref.estudo.sha256_anexo
    ):
        raise ValueError("IF.data e REF são obrigatórios para gerar o painel.")

    base = (
        base_singular
        if base_singular is not None
        else SyntheticDataGenerator(seed=seed).gerar_base_completa()
    )

    calendario = base["d_Calendario"]
    associados = base["d_Associado"]
    linhas = base["d_LinhaCredito"]
    carteira = base["f_Carteira_Mensal"]
    dre = base["f_DRE_Gerencial"]

    # 2. Carga e processamento analítico no DuckDB
    motor = MotorAnaliticoDuckDB()
    motor.carregar_dados(calendario, associados, linhas, carteira, dre)
    divergencias = motor.auditar_conciliacao_carteira_balancete()
    if divergencias:
        raise ValueError(
            f"Carteira emulada e DRE divergentes em {divergencias[0]['data_fechamento']}."
        )

    # 3. Data-base mais recente para os KPIs de topo
    data_base_recente = calendario[-1].data

    # 4. Cálculo de KPIs da data-base
    kpis_fechamento = motor.calcular_kpis_fechamento(data_base_recente)

    # 5. Séries históricas temporais
    serie_mensal = motor.calcular_serie_historica_mensal()
    cor_12m = motor.calcular_custo_credito_movel_12m()

    # Mapear CoR 12M e metadados regulatórios na série temporal mensal
    mapa_cor = {c["data_fechamento"]: c["percentual_cor_12m"] for c in cor_12m}
    mapa_despesa = {c["data_fechamento"]: c["despesa_pdd_12m"] for c in cor_12m}
    mapa_media = {c["data_fechamento"]: c["media_carteira_12m"] for c in cor_12m}
    data_marco_4966 = date(2025, 1, 1)
    for item in serie_mensal:
        dt = item["data_fechamento"]
        item["percentual_cor_12m"] = mapa_cor.get(dt)
        item["despesa_pdd_12m"] = mapa_despesa.get(dt)
        item["media_carteira_12m"] = mapa_media.get(dt)
        item["vigencia_4966"] = dt >= data_marco_4966
        item["marco_transicao_4966"] = dt.year == 2025 and dt.month == 1
        item["regime_normativo"] = (
            "Resolução CMN nº 4.966 (Vigência Plena)"
            if dt >= data_marco_4966
            else "Período Pré-4.966 (Res. 2.682 / Pro Forma)"
        )

    if cor_12m:
        ult_cor = cor_12m[-1]
        kpis_fechamento["percentual_cor_12m"] = ult_cor["percentual_cor_12m"]
        kpis_fechamento["despesa_pdd_12m"] = ult_cor["despesa_pdd_12m"]
        kpis_fechamento["media_carteira_12m"] = ult_cor["media_carteira_12m"]

    # 7. Distribuição de Estágios, Parâmetros ECL, Migração e Decomposição do AP
    dist_estagios = motor.calcular_distribuicao_estagios(data_base_recente)
    resumo_ecl_estagio = motor.calcular_resumo_ecl_por_estagio(data_base_recente)
    matriz_migracao = motor.calcular_matriz_migracao_estagios(data_base_recente)
    decomposicao_ap = motor.calcular_decomposicao_ap(data_base_recente)
    dispersao_linhas = motor.calcular_dispersao_por_linha(data_base_recente)
    ponte_dre_capital = motor.calcular_ponte_dre_capital_12m(data_base_recente)

    # Evolução mensal dos 3 estágios
    evolucao_estagios_mensal: list[dict[str, Any]] = []
    for cal in calendario:
        estagios_mes = motor.calcular_distribuicao_estagios(cal.data)
        mapa_est = {e["estagio"]: e for e in estagios_mes}
        evolucao_estagios_mensal.append(
            {
                "data_fechamento": cal.data,
                "estagio_1_saldo": mapa_est.get(1, {}).get("saldo_estagio", Decimal("0.00")),
                "estagio_2_saldo": mapa_est.get(2, {}).get("saldo_estagio", Decimal("0.00")),
                "estagio_3_saldo": mapa_est.get(3, {}).get("saldo_estagio", Decimal("0.00")),
                "estagio_1_pct": mapa_est.get(1, {}).get("percentual_estagio", Decimal("0.00")),
                "estagio_2_pct": mapa_est.get(2, {}).get("percentual_estagio", Decimal("0.00")),
                "estagio_3_pct": mapa_est.get(3, {}).get("percentual_estagio", Decimal("0.00")),
            }
        )

    # 8. Matriz de Safras (Vintage por MOB: Mensal e Anual Consolidado)
    vintages = MotorClassificador4966.calcular_matriz_safras(carteira, mobs_alvo=[1, 3, 6, 12, 24])
    vintages_anuais = MotorClassificador4966.calcular_matriz_safras_anuais(
        carteira, mobs_alvo=[1, 3, 6, 12, 24]
    )

    # 9. Dados base para o Simulador What-If de Capital
    ultimo_dre = dre[-1]
    ultimo_pr = ultimo_dre.patrimonio_referencia_pr
    ultimo_rwa = ultimo_dre.rwa_total
    ind_capital = round((ultimo_pr / ultimo_rwa) * Decimal("100.00"), 2)

    estagio_3_ecl = next((e for e in resumo_ecl_estagio if e["estagio"] == 3), None)
    lgd_medio_ap = estagio_3_ecl["lgd_medio_ponderado_pct"] if estagio_3_ecl else Decimal("50.00")
    saldo_sem_ap = ultimo_dre.saldo_carteira_total - kpis_fechamento["saldo_ativo_problematico"]
    provisao_sem_ap = kpis_fechamento["saldo_provisao_constituida"] - (
        estagio_3_ecl["provisao_constituida"] if estagio_3_ecl else Decimal(0)
    )

    capital_base = {
        "sobras_atuais": ultimo_dre.sobras_liquidas_exercicio,
        "sobras_anuais_12m": ponte_dre_capital["sobras_liquidas_12m"],
        "patrimonio_referencia": ultimo_pr,
        "rwa_total": ultimo_rwa,
        "referencia_capital_pct": cfg.REFERENCIA_PRS5_SIMULADO,
        "indice_capital_atual_pct": ind_capital,
        "carteira_total": ultimo_dre.saldo_carteira_total,
        "provisao_atual": kpis_fechamento["saldo_provisao_constituida"],
        "ativo_problematico_atual": kpis_fechamento["saldo_ativo_problematico"],
        "lgd_medio_ap_pct": lgd_medio_ap,
        "taxa_provisao_sem_ap": (
            (provisao_sem_ap / saldo_sem_ap).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
            if saldo_sem_ap > 0
            else Decimal("0.0000")
        ),
    }

    # 10. Perfil Institucional e Calibração Regional
    perfil_inst: dict[str, Any] = {}
    perfil_path = cfg.REFERENCES_DIR / "credijequitinhonha_calibration_profile.json"
    if perfil_path.exists():
        try:
            with open(perfil_path, encoding="utf-8") as pf:
                perfil_completo = json.load(pf)
                perfil_inst = {
                    chave: perfil_completo[chave]
                    for chave in (
                        "porte_financeiro_recente",
                        "distribuicao_setorial_carteira_pct",
                        "garantias_predominantes_pct",
                    )
                    if chave in perfil_completo
                }
                if "porte_financeiro_recente" in perfil_inst:
                    porte = perfil_inst["porte_financeiro_recente"]
                    perfil_inst["porte_financeiro_recente"] = {
                        "ativo_total_brl": porte.get("ativo_total_brl"),
                        "data_base": data_base_recente,
                    }
        except (OSError, json.JSONDecodeError) as exc:
            logger.warning("Falha ao carregar perfil de calibração %s: %s", perfil_path, exc)
            perfil_inst = {}

    # 11. Consolidação final
    dataset_final: dict[str, Any] = {
        "metadata": {
            "versao_dados": 2,
            "projeto": "Radar 4966 - Inteligência de Risco e Capital",
            "regulacao": "Resolução CMN nº 4.966 / IFRS 9 e Resolução BCB nº 352",
            "instituicao_singular": {
                "razao_social": "Cooperativa de Crédito Credijequitinhonha Ltda.",
                "nome_fantasia": "Sicoob Credijequitinhonha",
                "cnpj": "71.243.034/0001-55",
                "codigo_bcb": 71243034,
                "sede": "Capelinha - MG",
            },
            "data_geracao": date.today().isoformat(),
            "data_corte_analise": cfg.DATA_CORTE_ANALISE.isoformat(),
            "data_inicio": calendario[0].data.isoformat(),
            "competencia_mais_recente": data_base_recente.isoformat(),
            "marco_vigencia_4966": "2025-01-01",
            "total_competencias": len(calendario),
            "origem_mercado": "Banco Central do Brasil: IF.data e anexo estatístico do REF",
            "origem_estudo_singular": "Carteira emulada, com calibração em indicadores públicos",
            "competencia_ifdata": max(item.data_trimestre for item in dados_ifdata),
            "competencia_ref": publicacao_ref.estudo.serie_mensal_ap[-1].data_competencia,
            "seed_singular": seed,
        },
        "perfil_institucional": perfil_inst,
        "kpis_topo": kpis_fechamento,
        "serie_temporal_mensal": serie_mensal,
        "benchmarking_ifdata": [d.model_dump() for d in dados_ifdata],
        "benchmarking_ref": [r.model_dump() for r in publicacao_ref.indicadores],
        "estudo_impacto_4966_sncc": publicacao_ref.estudo.model_dump(),
        "distribuicao_estagios_atual": dist_estagios,
        "resumo_ecl_por_estagio": resumo_ecl_estagio,
        "matriz_migracao_estagios": matriz_migracao,
        "evolucao_estagios_mensal": evolucao_estagios_mensal,
        "decomposicao_ap": decomposicao_ap,
        "dispersao_linhas": dispersao_linhas,
        "ponte_dre_capital_12m": ponte_dre_capital,
        "matriz_safras_vintages": vintages,
        "matriz_safras_anuais": vintages_anuais,
        "simulador_capital_base": capital_base,
    }

    caminho = Path(caminho_saida)
    caminho.parent.mkdir(parents=True, exist_ok=True)

    dados_serializaveis = converter_serializavel(dataset_final)
    temporario = caminho.with_name(f".{caminho.name}.{uuid4().hex}.tmp")
    try:
        with open(temporario, "w", encoding="utf-8") as f:
            json.dump(dados_serializaveis, f, indent=2, ensure_ascii=False, allow_nan=False)
        temporario.replace(caminho)
    finally:
        temporario.unlink(missing_ok=True)

    return dataset_final


if __name__ == "__main__":
    exportar_dashboard_data()
