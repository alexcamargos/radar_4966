"""Testes da camada analítica em DuckDB e exportador de dados para o dashboard.

Valida métricas canônicas de CoR 12M, Gap de Cobertura, distribuição por Estágios,
decomposição de AP e geração do arquivo JSON do painel executivo.
"""

import json
from decimal import Decimal
from pathlib import Path

import httpx
import pytest
from pytest_mock import MockerFixture

from src.analytics.data_exporter import exportar_dashboard_data
from src.analytics.metrics import MotorAnaliticoDuckDB
from src.ingestion.ifdata_client import IFDataClient
from src.ingestion.synthetic_generator import SyntheticDataGenerator


def test_motor_analitico_kpis_fechamento() -> None:
    """Verifica apuração correta dos KPIs no fechamento da competência."""
    gen = SyntheticDataGenerator(seed=42)
    base = gen.gerar_base_completa()

    motor = MotorAnaliticoDuckDB()
    motor.carregar_dados(
        calendario=base["d_Calendario"],
        associados=base["d_Associado"],
        linhas=base["d_LinhaCredito"],
        carteira=base["f_Carteira_Mensal"],
        dre=base["f_DRE_Gerencial"],
    )

    data_base = base["d_Calendario"][-1].data
    kpis = motor.calcular_kpis_fechamento(data_base)

    assert kpis["data_base"] == data_base
    assert kpis["carteira_ativa"] > Decimal("0.00")
    assert kpis["saldo_ativo_problematico"] > Decimal("0.00")
    assert kpis["taxa_ativo_problematico_pct"] > Decimal("0.00")
    assert kpis["taxa_provisao_pct"] > Decimal("0.00")
    assert "gap_cobertura_pct" in kpis
    assert kpis["taxa_inadimplencia_over90_pct"] > Decimal("0.00")


def test_motor_analitico_serie_historica_e_cruzamento() -> None:
    """Verifica o histórico mensal de 78 meses e detecção do cruzamento Prov < AP."""
    gen = SyntheticDataGenerator(seed=42)
    base = gen.gerar_base_completa()

    motor = MotorAnaliticoDuckDB()
    motor.carregar_dados(
        calendario=base["d_Calendario"],
        associados=base["d_Associado"],
        linhas=base["d_LinhaCredito"],
        carteira=base["f_Carteira_Mensal"],
        dre=base["f_DRE_Gerencial"],
    )

    serie = motor.calcular_serie_historica_mensal()
    assert len(serie) == 78
    assert all("taxa_ap" in s and "taxa_provisao" in s for s in serie)
    # Deve conter chave de alerta de cruzamento
    assert any("cruzamento_alerta" in s for s in serie)


def test_motor_analitico_cor_12m_janela_movel() -> None:
    """Valida o cálculo do Cost of Risk (CoR 12M%) com janela móvel de 12 meses."""
    gen = SyntheticDataGenerator(seed=42)
    base = gen.gerar_base_completa()

    motor = MotorAnaliticoDuckDB()
    motor.carregar_dados(
        calendario=base["d_Calendario"],
        associados=base["d_Associado"],
        linhas=base["d_LinhaCredito"],
        carteira=base["f_Carteira_Mensal"],
        dre=base["f_DRE_Gerencial"],
    )

    cor_lista = motor.calcular_custo_credito_movel_12m()
    assert len(cor_lista) == 78
    # Nos últimos meses, despesa acumulada e CoR devem ser estritamente positivos
    ultimo_cor = cor_lista[-1]
    assert ultimo_cor["despesa_pdd_12m"] > Decimal("0.00")
    assert ultimo_cor["media_carteira_12m"] > Decimal("0.00")
    assert ultimo_cor["percentual_cor_12m"] > Decimal("0.00")
    # A série começa quando há 12 competências completas.
    primeiro_cor = cor_lista[0]
    assert primeiro_cor["percentual_cor_12m"] is None
    assert cor_lista[10]["percentual_cor_12m"] is None
    assert cor_lista[11]["percentual_cor_12m"] is not None


def test_motor_analitico_cruzamento_transicao_real() -> None:
    """Verifica que o alerta de cruzamento só dispara em transição real Prov < AP (não no mês 0)."""
    gen = SyntheticDataGenerator(seed=42)
    base = gen.gerar_base_completa()

    motor = MotorAnaliticoDuckDB()
    motor.carregar_dados(
        calendario=base["d_Calendario"],
        associados=base["d_Associado"],
        linhas=base["d_LinhaCredito"],
        carteira=base["f_Carteira_Mensal"],
        dre=base["f_DRE_Gerencial"],
    )

    serie = motor.calcular_serie_historica_mensal()
    # No primeiro mês, a cooperativa não deve disparar cruzamento espúrio
    assert not serie[0]["cruzamento_alerta"]
    assert serie[0]["gap_cobertura"] >= Decimal("0.00")

    # Deve existir exatamente 1 ponto de inflexão de cruzamento ao longo da série histórica
    pontos_cruzamento = [s for s in serie if s["cruzamento_alerta"]]
    assert len(pontos_cruzamento) == 1
    pt = pontos_cruzamento[0]
    assert pt["taxa_provisao"] < pt["taxa_ap"]


def test_motor_analitico_decomposicao_ap_terminologia_4966() -> None:
    """Verifica se a decomposição do AP adota a terminologia estrita da Res. 4.966."""
    gen = SyntheticDataGenerator(seed=42)
    base = gen.gerar_base_completa()

    motor = MotorAnaliticoDuckDB()
    motor.carregar_dados(
        calendario=base["d_Calendario"],
        associados=base["d_Associado"],
        linhas=base["d_LinhaCredito"],
        carteira=base["f_Carteira_Mensal"],
        dre=base["f_DRE_Gerencial"],
    )

    data_base = base["d_Calendario"][-1].data
    dec = motor.calcular_decomposicao_ap(data_base)

    assert "saldo_over90" in dec
    assert "saldo_renegociacao" in dec
    assert "saldo_deterioracao_insolvencia" in dec
    assert "percentual_deterioracao_insolvencia" in dec
    assert "saldo_outros_preventivos" in dec  # retrocompatibilidade
    soma_fatias = (
        dec["saldo_over90"] + dec["saldo_renegociacao"] + dec["saldo_deterioracao_insolvencia"]
    )
    assert soma_fatias == dec["total_ativo_problematico"]


@pytest.mark.usefixtures("fontes_bcb_teste")
def test_exportar_dashboard_data(tmp_path: Path) -> None:
    """Valida a compilação completa do JSON do dashboard em diretório temporário.

    Args:
        tmp_path: Fixture do pytest com diretório isolado de teste.
    """
    arquivo_teste = tmp_path / "dashboard_data.json"
    dados = exportar_dashboard_data(caminho_saida=arquivo_teste, seed=42)

    assert arquivo_teste.exists()
    assert "metadata" in dados
    assert "kpis_topo" in dados
    assert "serie_temporal_mensal" in dados
    assert "benchmarking_ifdata" in dados
    assert "benchmarking_ref" in dados
    assert "matriz_safras_vintages" in dados
    assert "matriz_safras_anuais" in dados
    assert "simulador_capital_base" in dados
    assert "estudo_impacto_4966_sncc" in dados
    assert "resumo_ecl_por_estagio" in dados
    assert "matriz_migracao_estagios" in dados
    assert "ponte_dre_capital_12m" in dados
    assert "sobras_anuais_12m" in dados["simulador_capital_base"]
    assert "lgd_medio_ap_pct" in dados["simulador_capital_base"]

    estudo = dados["estudo_impacto_4966_sncc"]
    assert estudo["titulo"] == "O que mudou na medida do risco em 2025?"
    assert len(estudo["serie_mensal_ap"]) == 4
    assert len(estudo["custos_provisao_periodos"]) == 3
    assert estudo["custos_provisao_periodos"][0]["custo_provisao_pct"] == Decimal("4.20")
    assert estudo["custos_provisao_periodos"][1]["custo_provisao_pct"] == Decimal("3.50")
    assert estudo["custos_provisao_periodos"][2]["custo_provisao_pct"] == Decimal("4.20")

    with open(arquivo_teste, encoding="utf-8") as f:
        carregado = json.load(f)
    assert carregado["metadata"]["total_competencias"] == 78
    assert carregado["metadata"]["data_inicio"] == "2020-01-31"
    assert carregado["metadata"]["competencia_mais_recente"] == "2026-06-30"
    assert "estudo_impacto_4966_sncc" in carregado
    assert (
        carregado["estudo_impacto_4966_sncc"]["custos_provisao_periodos"][0]["custo_provisao_pct"]
        == 4.2
    )
    assert len(carregado["resumo_ecl_por_estagio"]) == 3
    assert len(carregado["matriz_migracao_estagios"]["celulas"]) == 9


def test_exportacao_preserva_artefato_quando_fonte_falha(
    tmp_path: Path, mocker: MockerFixture
) -> None:
    """Confere que uma falha de coleta preserva o artefato anterior.

    Args:
        tmp_path: Diretório de teste.
        mocker: Fixture do pytest-mock.

    Returns:
        None.

    Raises:
        AssertionError: Se a exportação alterar o destino depois de falhar.
    """
    saida = tmp_path / "dashboard_data.json"
    saida.write_bytes(b"artefato anterior")
    mocker.patch.object(
        IFDataClient,
        "obter_dados_ifdata",
        side_effect=httpx.ConnectError("Falha na fonte de teste"),
    )
    with pytest.raises(httpx.ConnectError, match="Falha na fonte"):
        exportar_dashboard_data(caminho_saida=saida)
    assert saida.read_bytes() == b"artefato anterior"


def test_motor_analitico_resumo_ecl_por_estagio() -> None:
    """Valida a decomposição de PD, LGD, EAD e ECL por Estágio da Res. CMN 4.966."""
    gen = SyntheticDataGenerator(seed=42)
    base = gen.gerar_base_completa()

    motor = MotorAnaliticoDuckDB()
    motor.carregar_dados(
        calendario=base["d_Calendario"],
        associados=base["d_Associado"],
        linhas=base["d_LinhaCredito"],
        carteira=base["f_Carteira_Mensal"],
        dre=base["f_DRE_Gerencial"],
    )

    data_base = base["d_Calendario"][-1].data
    kpis = motor.calcular_kpis_fechamento(data_base)
    resumo = motor.calcular_resumo_ecl_por_estagio(data_base)

    assert [r["estagio"] for r in resumo] == [1, 2, 3]
    soma_saldos = sum((r["saldo_devedor"] for r in resumo), Decimal("0.00"))
    assert soma_saldos == kpis["carteira_ativa"]
    assert all(r["pd_media_ponderada_pct"] >= Decimal("0.00") for r in resumo)
    assert all(r["lgd_medio_ponderado_pct"] > Decimal("0.00") for r in resumo)


def test_motor_analitico_matriz_migracao_estagios() -> None:
    """Valida o cálculo da matriz 3x3 de transição mensal (roll-rate) de estágios."""
    gen = SyntheticDataGenerator(seed=42)
    base = gen.gerar_base_completa()

    motor = MotorAnaliticoDuckDB()
    motor.carregar_dados(
        calendario=base["d_Calendario"],
        associados=base["d_Associado"],
        linhas=base["d_LinhaCredito"],
        carteira=base["f_Carteira_Mensal"],
        dre=base["f_DRE_Gerencial"],
    )

    data_base = base["d_Calendario"][-1].data
    matriz = motor.calcular_matriz_migracao_estagios(data_base)

    assert matriz["data_destino"] == data_base
    assert matriz["data_origem"] is not None
    assert len(matriz["celulas"]) == 9
    resumo = matriz["resumo"]
    total_contratos_celulas = sum(c["qtd_contratos"] for c in matriz["celulas"])
    total_resumo = (
        resumo["estavel_contratos"]
        + resumo["deterioracao_sicr_contratos"]
        + resumo["default_novo_contratos"]
        + resumo["cura_contratos"]
    )
    assert total_contratos_celulas == total_resumo
    assert total_contratos_celulas > 0


def test_motor_analitico_ponte_dre_capital_e_dispersao_enriquecida() -> None:
    """Valida a ponte DRE-Capital 12M e os atributos de garantia/crescimento por linha."""
    gen = SyntheticDataGenerator(seed=42)
    base = gen.gerar_base_completa()

    motor = MotorAnaliticoDuckDB()
    motor.carregar_dados(
        calendario=base["d_Calendario"],
        associados=base["d_Associado"],
        linhas=base["d_LinhaCredito"],
        carteira=base["f_Carteira_Mensal"],
        dre=base["f_DRE_Gerencial"],
    )

    data_base = base["d_Calendario"][-1].data
    ponte = motor.calcular_ponte_dre_capital_12m(data_base)

    assert ponte["meses_janela"] == 12
    assert (
        ponte["despesa_bruta_pdd_12m"] - ponte["recuperacao_credito_12m"]
        == ponte["despesa_liquida_pdd_12m"]
    )
    assert ponte["sobras_liquidas_12m"] > ponte["sobras_mes_atual"]
    assert ponte["indice_basileia_pct"] > ponte["referencia_capital_pct"]
    assert ponte["margem_solvencia_pp"] == ponte["indice_basileia_pct"] - Decimal("12.00")

    dispersao = motor.calcular_dispersao_por_linha(data_base)
    assert len(dispersao) > 0
    for linha in dispersao:
        assert "tipo_garantia_predominante" in linha
        assert "crescimento_12m_pct" in linha
        assert "taxa_ap_linha_pct" in linha
        assert "lgd_medio_pct" in linha
