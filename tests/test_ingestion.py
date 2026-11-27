"""Testes unitários automatizados para o módulo de ingestão e geração sintética.

Valida os conectores do Banco Central (IF.data e REF), o gerador determinístico,
a integridade das dimensões, a presença dos casos limítrofes normativos da Res. 4.966
e a conciliação contábil exata centavo a centavo com a DRE.
"""

from datetime import date
from decimal import Decimal

import httpx
import pytest
from pytest_mock import MockerFixture

from src.ingestion.ifdata_client import IFDataClient, _indexar_contas
from src.ingestion.ref_client import REFClient
from src.ingestion.synthetic_generator import SyntheticDataGenerator
from src.schemas.facts import SegmentoIFDataEnum, SegmentoREFEnum


@pytest.mark.usefixtures("fontes_bcb_teste")
def test_ifdata_client_agrega_rubricas_sem_substituir_nulos() -> None:
    """Confere saldos, deduplicação e denominadores da consulta pontual.

    Args:
        Nenhum.

    Returns:
        None.

    Raises:
        AssertionError: Se os cálculos alterarem os dados publicados.
    """
    trimestre = date(2026, 6, 30)
    cliente = IFDataClient()
    dados = cliente.obter_dados_trimestrais(trimestre)
    assert len(dados) == 3
    todos = cliente.obter_dados_trimestrais()
    assert len({item.data_trimestre for item in todos}) == 6
    assert max(item.data_trimestre for item in todos) == date(2026, 6, 30)
    assert dados == [item for item in todos if item.data_trimestre == trimestre]
    assert cliente.obter_dados_trimestrais(date(2024, 12, 31)) == []
    assert cliente.obter_dados_trimestrais(date(2026, 9, 30)) == []
    universo = next(row for row in dados if row.segmento_analise == SegmentoIFDataEnum.SFN_TOTAL)
    assert universo.carteira_total_bacen == Decimal("375000000.00")
    assert universo.carteira_risco_bacen == Decimal("250000000.00")
    assert universo.percentual_ap_ifdata == Decimal("0.0600")
    assert universo.percentual_provisao_ifdata == Decimal("0.0528")
    assert universo.carteira_contabil_bacen == Decimal("360000000.00")
    (singular,) = cliente.obter_dados_credijequitinhonha(trimestre)
    assert singular.segmento_analise == SegmentoIFDataEnum.SICOOB_CREDIJEQUITINHONHA
    assert singular.ativo_problematico_bacen == Decimal("15000000.00")
    assert singular.percentual_provisao_ifdata == Decimal("0.0500")


def test_ifdata_client_propaga_falha_http(mocker: MockerFixture) -> None:
    """Garante que uma falha da API interrompa a coleta.

    Args:
        mocker: Fixture do pytest-mock.

    Returns:
        None.

    Raises:
        AssertionError: Se a falha for convertida em dados sintéticos.
    """
    mocker.patch("httpx.Client.get", side_effect=httpx.ConnectError("Olinda indisponível"))
    with pytest.raises(httpx.ConnectError, match="Olinda indisponível"):
        IFDataClient().obter_dados_trimestrais(date(2026, 6, 30))


def test_ifdata_rejeita_rubrica_conflitante() -> None:
    """Confere que uma rubrica conflitante não entra nos agregados.

    Args:
        Nenhum.

    Returns:
        None.

    Raises:
        AssertionError: Se o processamento aceitar dois saldos diferentes.
    """
    linhas = [{"CodInst": "71243034", "Conta": "24454", "Saldo": saldo} for saldo in (10, 20)]
    with pytest.raises(ValueError, match=r"Rubrica IF\.data conflitante"):
        _indexar_contas(linhas)


@pytest.mark.usefixtures("fontes_bcb_teste")
def test_ref_client_filtro_data() -> None:
    """Confere taxas, segmentos e data da cobertura do REF.

    Args:
        Nenhum.

    Returns:
        None.

    Raises:
        AssertionError: Se o conector associar datas ou unidades incorretas.
    """
    cliente = REFClient()
    dados = cliente.obter_dados_semestrais(date(2026, 6, 30))
    assert len(dados) == 2
    sncc = next(item for item in dados if item.segmento == SegmentoREFEnum.SNCC)
    assert sncc.taxa_perda_esperada_estimada == Decimal("0.0690")
    assert sncc.taxa_provisao_constituida == Decimal("0.0710")
    assert sncc.custo_credito_12m_percentual == Decimal("0.042")
    assert cliente.obter_dados_semestrais(date(2025, 6, 30)) == []
    antes = cliente.obter_dados_semestrais(date(2024, 12, 31))
    sncc_antes = next(item for item in antes if item.segmento == SegmentoREFEnum.SNCC)
    assert sncc_antes.custo_credito_12m_percentual == Decimal("0.042")
    assert sncc_antes.indice_cobertura_perda_esperada is None


def test_ref_client_propaga_falha_http(mocker: MockerFixture) -> None:
    """Garante que uma falha no download interrompa a coleta.

    Args:
        mocker: Fixture do pytest-mock.

    Returns:
        None.

    Raises:
        AssertionError: Se a falha for convertida em dados sintéticos.
    """
    mocker.patch("src.ingestion.ref_client.httpx.get", side_effect=httpx.ReadTimeout("REF"))
    with pytest.raises(httpx.ReadTimeout, match="REF"):
        REFClient().obter_publicacao()


def test_synthetic_generator_calendario_24m() -> None:
    """Valida a geração de 24 competências na dimensão calendário."""
    gerador = SyntheticDataGenerator(seed=42)
    cal = gerador.gerar_calendario_24m()

    assert len(cal) == 24
    assert cal[0].data == date(2024, 1, 31)
    assert cal[-1].data == date(2025, 12, 31)
    assert cal[0].mes_ano == "Jan/2024"
    assert cal[-1].mes_ano == "Dez/2025"


def test_synthetic_generator_calendario_historico_78m() -> None:
    """Valida a geração de 78 meses (5 anos pré-4.966 de 2020 a 2024 até 06/2026)."""
    gerador = SyntheticDataGenerator(seed=42)
    cal = gerador.gerar_calendario(ano_inicio=2020, ano_fim=2026, mes_fim=6)

    assert len(cal) == 78
    assert cal[0].data == date(2020, 1, 31)
    assert cal[-1].data == date(2026, 6, 30)
    assert cal[0].mes_ano == "Jan/2020"
    assert cal[-1].mes_ano == "Jun/2026"


def test_synthetic_generator_dimensoes() -> None:
    """Valida a consistência das dimensões de associados e linhas de crédito."""
    gerador = SyntheticDataGenerator(seed=42)
    linhas = gerador.gerar_linhas_credito()
    associados = gerador.gerar_associados(quantidade=50)

    assert len(linhas) >= 7
    assert len(associados) == 50
    for assoc in associados:
        assert 1 <= assoc.rating_interno_comportamental <= 10


def test_synthetic_generator_dataset_completo_conciliacao() -> None:
    """Audita a conciliação matemática estrita centavo a centavo entre Carteira e DRE."""
    gerador = SyntheticDataGenerator(seed=42)
    dataset = gerador.gerar_dataset_completo()

    assert len(dataset.calendario) == 78  # 2020-01 a 2026-06
    assert len(dataset.dre_gerencial) == 78
    assert len(dataset.carteira_mensal) > 0

    # Agrupa por competência e audita a igualdade contábil
    competencias = {cal.data for cal in dataset.calendario}
    assert len(competencias) == 78

    for comp in competencias:
        contratos_mes = [c for c in dataset.carteira_mensal if c.data_fechamento == comp]
        dre_mes = next((d for d in dataset.dre_gerencial if d.data_fechamento == comp), None)

        assert dre_mes is not None, f"DRE não encontrada para a competência {comp}"

        soma_saldo_carteira = sum(
            (c.saldo_devedor_contabil for c in contratos_mes), Decimal("0.00")
        )
        msg_erro = (
            f"Divergência contábil em {comp}: {soma_saldo_carteira} != "
            f"{dre_mes.saldo_carteira_total}"
        )
        assert soma_saldo_carteira == dre_mes.saldo_carteira_total, msg_erro


def test_synthetic_generator_casos_limitrofes_obrigatorios() -> None:
    """Assegura a presença dos 3 casos limítrofes normativos da Resolução CMN 4.966."""
    gerador = SyntheticDataGenerator(seed=42)
    dataset = gerador.gerar_dataset_completo()

    # Competência para validação
    comp_teste = date(2025, 12, 31)
    contratos_mes = [c for c in dataset.carteira_mensal if c.data_fechamento == comp_teste]

    # Caso 1: Atraso de 35 dias com rebaixamento de rating -> Estágio 2 (SICR)
    c1 = next((c for c in contratos_mes if c.id_contrato == 1), None)
    assert c1 is not None
    assert c1.dias_atraso == 35
    assert c1.estagio_contabil == 2
    assert c1.indicador_ativo_problematico == 0

    # Caso 2: Operação renegociada com 0 dias de atraso -> Estágio 3 / AP (forbearance)
    c2 = next((c for c in contratos_mes if c.id_contrato == 2), None)
    assert c2 is not None
    assert c2.dias_atraso == 0
    assert c2.indicador_renegociacao == 1
    assert c2.estagio_contabil == 3
    assert c2.indicador_ativo_problematico == 1

    # Caso 3: Operação com 95 dias de atraso -> Estágio 3 e Over90
    c3 = next((c for c in contratos_mes if c.id_contrato == 3), None)
    assert c3 is not None
    assert c3.dias_atraso == 95
    assert c3.saldo_vencido_over90 > Decimal("0.00")
    assert c3.estagio_contabil == 3
    assert c3.indicador_ativo_problematico == 1


def test_synthetic_generator_reprodutibilidade() -> None:
    """Verifica que o gerador é estritamente determinístico quando utiliza a mesma semente."""
    gen1 = SyntheticDataGenerator(seed=42)
    gen2 = SyntheticDataGenerator(seed=42)

    ds1 = gen1.gerar_dataset_completo()
    ds2 = gen2.gerar_dataset_completo()

    assert len(ds1.carteira_mensal) == len(ds2.carteira_mensal)
    assert ds1.dre_gerencial[0].saldo_carteira_total == ds2.dre_gerencial[0].saldo_carteira_total
    assert (
        ds1.carteira_mensal[0].saldo_devedor_contabil
        == ds2.carteira_mensal[0].saldo_devedor_contabil
    )


def test_synthetic_generator_consistencia_temporal() -> None:
    """Verifica ausência de anacronismo temporal e consistência física dos dias de atraso."""
    gen = SyntheticDataGenerator(seed=42)
    ds = gen.gerar_dataset_completo()

    for c in ds.carteira_mensal:
        # Nenhum contrato pode ter data de concessão futura à data de fechamento contábil
        assert c.data_concessao <= c.data_fechamento, (
            f"Anacronismo temporal no contrato {c.id_contrato}: "
            f"concessão {c.data_concessao} > fechamento {c.data_fechamento}"
        )
        idade_dias = (c.data_fechamento - c.data_concessao).days
        # Dias de atraso nunca podem exceder a idade biológica do contrato desde a concessão
        assert c.dias_atraso <= idade_dias, (
            f"Inconsistência de atraso no contrato {c.id_contrato}: "
            f"atraso {c.dias_atraso}d > idade {idade_dias}d"
        )


def test_synthetic_generator_pd_estagio_3() -> None:
    """Verifica que contratos em default / Estágio 3 possuem PD calculada em 100% (1.0000)."""
    gen = SyntheticDataGenerator(seed=42)
    ds = gen.gerar_dataset_completo()

    contratos_e3 = [c for c in ds.carteira_mensal if c.estagio_contabil == 3]
    assert len(contratos_e3) > 0
    for c in contratos_e3:
        assert c.probabilidade_default_pd == Decimal("1.0000"), (
            f"Contrato {c.id_contrato} em Estágio 3 com PD incorreta: {c.probabilidade_default_pd}"
        )
        assert c.indicador_ativo_problematico == 1


def test_synthetic_generator_alinhamento_ifdata_credijequitinhonha() -> None:
    """Certifica aderência do motor sintético ao balanço, mix e capital oficiais do IF.data."""
    gen = SyntheticDataGenerator(seed=42)
    ds = gen.gerar_dataset_completo()

    ultima_data = date(2026, 6, 30)
    contratos_ult = [c for c in ds.carteira_mensal if c.data_fechamento == ultima_data]
    dre_ult = next(d for d in ds.dre_gerencial if d.data_fechamento == ultima_data)
    linhas_map = {li.id_linha: li for li in ds.linhas_credito}
    assocs_map = {a.id_associado: a for a in ds.associados}

    total_cart = sum((c.saldo_devedor_contabil for c in contratos_ult), Decimal("0.00"))
    total_ap = sum(
        (c.saldo_devedor_contabil for c in contratos_ult if c.indicador_ativo_problematico == 1),
        Decimal("0.00"),
    )
    total_over90 = sum((c.saldo_vencido_over90 for c in contratos_ult), Decimal("0.00"))
    total_prov = sum((c.saldo_provisao_constituida for c in contratos_ult), Decimal("0.00"))

    # Porte e capital idênticos às demonstrações públicas IF.data 06/2026
    assert abs(total_cart - Decimal("258119113.20")) < Decimal("100.00")
    assert dre_ult.patrimonio_referencia_pr == Decimal("159368637.04")
    assert dre_ult.rwa_total == Decimal("392260989.69")
    basileia = (dre_ult.patrimonio_referencia_pr / dre_ult.rwa_total) * Decimal("100")
    assert Decimal("40.50") <= basileia <= Decimal("40.80")

    # Composição por modalidade (Giro ~62%, Rural ~25%, Consumo ~13%, Habitacional 0%)
    saldo_giro = sum(
        (
            c.saldo_devedor_contabil
            for c in contratos_ult
            if linhas_map[c.id_linha].grupo_modalidade.value == "Capital de Giro"
        ),
        Decimal("0.00"),
    )
    saldo_rural = sum(
        (
            c.saldo_devedor_contabil
            for c in contratos_ult
            if linhas_map[c.id_linha].grupo_modalidade.value == "Credito Rural"
        ),
        Decimal("0.00"),
    )
    saldo_consumo = sum(
        (
            c.saldo_devedor_contabil
            for c in contratos_ult
            if linhas_map[c.id_linha].grupo_modalidade.value == "Consumo"
        ),
        Decimal("0.00"),
    )
    saldo_pj = sum(
        (
            c.saldo_devedor_contabil
            for c in contratos_ult
            if assocs_map[c.id_associado].tipo_pessoa.value == "PJ"
        ),
        Decimal("0.00"),
    )

    assert Decimal("0.58") <= saldo_giro / total_cart <= Decimal("0.66")
    assert Decimal("0.21") <= saldo_rural / total_cart <= Decimal("0.29")
    assert Decimal("0.10") <= saldo_consumo / total_cart <= Decimal("0.17")
    assert Decimal("0.60") <= saldo_pj / total_cart <= Decimal("0.69")

    # Indicadores de risco (AP ~5,5%, Provisão ~5,2%, Over90/AP ~55%)
    assert Decimal("0.048") <= total_ap / total_cart <= Decimal("0.064")
    assert Decimal("0.047") <= total_prov / total_cart <= Decimal("0.058")
    assert Decimal("0.48") <= total_over90 / total_ap <= Decimal("0.65")


@pytest.mark.usefixtures("fontes_bcb_teste")
def test_ref_client_obter_estudo_quebra_4966_sncc() -> None:
    """Confere a leitura do marco regulatório da planilha de teste.

    Args:
        Nenhum.

    Returns:
        None.

    Raises:
        AssertionError: Se o estudo não refletir as células recebidas.
    """
    estudo = REFClient().obter_estudo_quebra_4966_sncc()
    assert len(estudo.serie_mensal_ap) == 4
    janeiro = estudo.serie_mensal_ap[1]
    assert janeiro.data_competencia == date(2025, 1, 31)
    assert janeiro.taxa_ap_sncc == Decimal("5.88")
    assert janeiro.marco_quebra
    assert janeiro.destaque_rotulo == "5,88%"
    assert estudo.serie_mensal_ap[-1].destaque_rotulo == "8,34%"
    assert janeiro.segmentos_ap_pct["Privados S1"] == Decimal("7.10")
    assert [p.custo_provisao_pct for p in estudo.custos_provisao_periodos] == [
        Decimal("4.20"),
        Decimal("3.50"),
        Decimal("4.20"),
    ]
    assert estudo.fonte_url
    assert estudo.sha256_anexo and len(estudo.sha256_anexo) == 64
