"""Fixtures compartilhadas para a suíte de testes com pytest.

Fornece instâncias de dados base, clientes e configurações comuns.
"""

from datetime import date, datetime
from decimal import Decimal
from io import BytesIO
from urllib.parse import parse_qs

import httpx
import pytest
from openpyxl import Workbook  # type: ignore[import-untyped]
from pytest_mock import MockerFixture

from src.schemas.dimensions import SegmentoCooperadoEnum, TipoPessoaEnum


@pytest.fixture
def data_base_padrao() -> date:
    """Retorna data base padrão para testes mensais.

    Returns:
        Data referente ao encerramento da competência contábil de teste.
    """
    return date(2025, 12, 31)


@pytest.fixture
def dados_associado_validos() -> dict:
    """Retorna dicionário com atributos válidos de cooperado.

    Returns:
        Dicionário com valores compatíveis com DimAssociadoSchema.
    """
    return {
        "id_associado": 1001,
        "tipo_pessoa": TipoPessoaEnum.PF,
        "segmento_cooperado": SegmentoCooperadoEnum.AGRO,
        "data_admissao": date(2020, 1, 15),
        "rating_interno_comportamental": 3,
    }


@pytest.fixture
def dados_contrato_validos(data_base_padrao: date) -> dict:
    """Retorna dicionário com atributos válidos de contrato na carteira.

    Args:
        data_base_padrao: Fixture com data de fechamento padrão.

    Returns:
        Dicionário com valores compatíveis com FatoCarteiraMensalSchema.
    """
    return {
        "data_fechamento": data_base_padrao,
        "id_contrato": 5001,
        "id_associado": 1001,
        "id_linha": 1,
        "data_concessao": date(2024, 6, 10),
        "saldo_devedor_contabil": Decimal("150000.00"),
        "dias_atraso": 0,
        "saldo_vencido_over90": Decimal("0.00"),
        "indicador_renegociacao": 0,
        "indicador_ativo_problematico": 0,
        "estagio_contabil": 1,
        "probabilidade_default_pd": Decimal("0.0125"),
        "loss_given_default_lgd": Decimal("0.4500"),
        "saldo_provisao_constituida": Decimal("843.75"),
    }


@pytest.fixture
def anexo_ref_teste() -> bytes:
    """Monta uma planilha de teste com o leiaute do anexo do REF.

    Args:
        Nenhum.

    Returns:
        Bytes da planilha.

    Raises:
        OSError: Se a planilha não puder ser serializada.
    """
    planilha = Workbook()
    ap = planilha.active
    assert ap is not None
    ap.title = "Graf 1.2.2.17"
    cobertura = planilha.create_sheet("Graf 1.2.2.19")
    custo = planilha.create_sheet("Graf 1.2.3.5")
    for aba in (ap, cobertura, custo):
        for _ in range(6):
            aba.append([""])
    ap.append([None, "Público", "Privado", None, "SNCC", "Digital"])
    ap.append([None, None, "S1", "Demais", None, None])
    ap.append([datetime(2024, 12, 1), 6.0, 7.0, 8.0, 6.11, 7.5])
    ap.append([datetime(2025, 1, 1), 6.2, 7.1, 8.0, 5.88, 7.6])
    ap.append([datetime(2025, 12, 1), 6.3, 7.2, 8.0, 7.75, 7.9])
    ap.append([datetime(2026, 6, 1), 7.5, 8.3, 9.0, 8.34, 9.6])
    cobertura.append(["Segmento", "Data", "Provisão Estimada", "Provisão Constituída", "Cobertura"])
    cobertura.append(["SNCC", "Dez\n2025", 0.064, 0.067, 1.04])
    cobertura.append([None, "Jun\n2026", 0.069, 0.071, 1.03])
    cobertura.append(["Total", "Dez\n2025", 0.07, 0.068, 0.97])
    cobertura.append([None, "Jun\n2026", 0.073, 0.072, 0.98])
    custo.append(["Últimos 12 meses findos em", None, "SFN", None, None, None, None, "SNCC"])
    custo.append([datetime(2024, 12, 1), None, 3.8, None, None, None, None, 4.2])
    custo.append([datetime(2025, 12, 1), None, 3.9, None, None, None, None, 3.5])
    custo.append([datetime(2026, 6, 1), None, 4.3, None, None, None, None, 4.2])
    saida = BytesIO()
    planilha.save(saida)
    return saida.getvalue()


@pytest.fixture
def fontes_bcb_teste(mocker: MockerFixture, anexo_ref_teste: bytes) -> None:
    """Fornece respostas HTTP de teste para os conectores.

    Args:
        mocker: Fixture de mocking do pytest.
        anexo_ref_teste: Planilha de teste em memória.

    Returns:
        None.

    Raises:
        AssertionError: Se o cliente solicitar um recorte inesperado.
    """

    def obter_ifdata(url: str) -> httpx.Response:
        """Responde às rotas de teste do IF.data.

        Args:
            url: URL solicitada.

        Returns:
            Resposta com as rubricas de teste.

        Raises:
            AssertionError: Se o relatório ou o tipo for inesperado.
        """
        pedido = httpx.Request("GET", url)
        params = parse_qs(pedido.url.query.decode())
        if "IfDataCadastro" in pedido.url.path:
            return httpx.Response(200, request=pedido, json={"value": [{"CodInst": "71243034"}]})

        assert params["@TipoInstituicao"] == ["1"]
        rubricas: tuple[tuple[str, str, int | None], ...]
        if params["@Relatorio"] == ["'16'"]:
            rubricas = (
                ("71243034", "24454", 250000000),
                ("71243034", "148833", 15000000),
                ("71243034", "148833", 15000000),
                ("71243034", "148834", 8000000),
                ("00000002", "24454", 125000000),
                ("00000002", "148833", None),
                ("00000002", "148834", None),
            )
        else:
            assert params["@Relatorio"] == ["'2'"]
            rubricas = (
                ("71243034", "140201", 240000000),
                ("71243034", "140202", -12000000),
                ("00000002", "140201", 120000000),
                ("00000002", "140202", -7000000),
            )
        return httpx.Response(
            200,
            request=pedido,
            json={
                "value": [
                    {"CodInst": cod, "Conta": conta, "Saldo": saldo}
                    for cod, conta, saldo in rubricas
                ],
            },
        )

    mocker.patch("httpx.Client.get", side_effect=obter_ifdata)
    mocker.patch(
        "src.ingestion.ref_client.httpx.get",
        return_value=httpx.Response(
            200,
            request=httpx.Request("GET", "https://www.bcb.gov.br/"),
            content=anexo_ref_teste,
        ),
    )
