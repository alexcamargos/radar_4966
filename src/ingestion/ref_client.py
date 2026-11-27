"""Lê os dados tabulares do anexo estatístico oficial do REF.

Args:
    Nenhum.

Returns:
    Conector para os gráficos de risco e provisão do Banco Central.

Raises:
    httpx.HTTPError: Quando o anexo não pode ser obtido.
"""

from calendar import monthrange
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from typing import Any

import httpx
from openpyxl import load_workbook  # type: ignore[import-untyped]

from src.config import DATA_MARCO_4966
from src.schemas.facts import (
    CustoProvisaoBenchmarkSchema,
    EstudoQuebra4966SNCCSchema,
    FatoREFMacroBCBSchema,
    PontoSerieQuebraSNCCSchema,
    PublicacaoREFSchema,
    SegmentoREFEnum,
)

REF_ANEXO_URL = (
    "https://www.bcb.gov.br/content/publicacoes/ref/202610/RELESTAB202610-refAnexoEstatistico.xlsx"
)
ABAS_REF = ("Graf 1.2.2.17", "Graf 1.2.2.19", "Graf 1.2.3.5")
MESES = ("jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez")
SEGMENTOS_AP = ("Públicos", "Privados S1", "Demais privados", "SNCC", "Digitais")
MARCOS_DESTAQUE_AP = frozenset(
    {
        date(2022, 12, 31),
        date(2023, 12, 31),
        date(2024, 12, 31),
        date(2025, 1, 31),
        date(2025, 12, 31),
        date(2026, 6, 30),
    }
)


def _data_base(ano: int, mes: int) -> date:
    """Converte ano e mês em uma competência de fechamento.

    Args:
        ano: Ano civil.
        mes: Número do mês.

    Returns:
        Último dia do mês.

    Raises:
        ValueError: Se a data for inválida.
    """
    return date(ano, mes, monthrange(ano, mes)[1])


def _decimal_celula(valor: Any, casas: str = "0.01") -> Decimal:
    """Converte uma célula numérica em Decimal.

    Args:
        valor: Conteúdo da célula do anexo.
        casas: Precisão de saída.

    Returns:
        Decimal na precisão solicitada.

    Raises:
        ValueError: Se a célula não contiver número.
    """
    if isinstance(valor, bool) or not isinstance(valor, (int, float, Decimal)):
        raise ValueError(f"Célula numérica esperada no anexo REF, recebido {valor!r}.")
    return Decimal(str(valor)).quantize(Decimal(casas), rounding=ROUND_HALF_UP)


def _ler_serie_ap(linhas: list[tuple[Any, ...]]) -> list[PontoSerieQuebraSNCCSchema]:
    """Extrai as observações mensais de AP por segmento.

    Args:
        linhas: Células da aba de AP.

    Returns:
        Pontos observados, por competência, desde janeiro de 2020.

    Raises:
        ValueError: Se a estrutura do anexo não corresponder ao gráfico esperado.
    """
    if linhas[6][4] != "SNCC" or linhas[7][2] != "S1":
        raise ValueError("Colunas de AP do gráfico 1.2.2.17 mudaram.")
    pontos = []
    for data_excel, *taxas in linhas[8:]:
        if not isinstance(data_excel, datetime) or data_excel.year < 2020:
            continue
        competencia = _data_base(data_excel.year, data_excel.month)
        taxas_por_segmento = {
            segmento: _decimal_celula(valor) if valor is not None else None
            for segmento, valor in zip(SEGMENTOS_AP, taxas[:5], strict=True)
        }
        taxa_sncc = taxas_por_segmento["SNCC"]
        if taxa_sncc is None:
            raise ValueError(f"AP do SNCC ausente no anexo REF para {competencia}.")
        destaque = (
            f"{taxa_sncc:.2f}%".replace(".", ",") if competencia in MARCOS_DESTAQUE_AP else None
        )
        pontos.append(
            PontoSerieQuebraSNCCSchema(
                mes_ano=f"{MESES[competencia.month - 1]}/{competencia.year % 100:02d}",
                data_competencia=competencia,
                taxa_ap_sncc=taxa_sncc,
                regime_normativo="Res. 4.966" if competencia >= DATA_MARCO_4966 else "Res. 2.682",
                marco_quebra=competencia.year == 2025 and competencia.month == 1,
                destaque_rotulo=destaque,
                segmentos_ap_pct=taxas_por_segmento,
            )
        )
    return pontos


def _ler_custos(linhas: list[tuple[Any, ...]]) -> dict[date, dict[SegmentoREFEnum, Decimal]]:
    """Extrai custo com provisões acumulado em doze meses.

    Args:
        linhas: Células da aba de custo.

    Returns:
        Taxas em pontos percentuais por competência e segmento.

    Raises:
        ValueError: Se o anexo alterar as colunas ou retornar números inválidos.
    """
    if linhas[6][2] != "SFN" or linhas[6][7] != "SNCC":
        raise ValueError("Colunas de custo do gráfico 1.2.3.5 mudaram.")
    return {
        _data_base(linha[0].year, linha[0].month): {
            SegmentoREFEnum.SFN: _decimal_celula(linha[2]),
            SegmentoREFEnum.SNCC: _decimal_celula(linha[7]),
        }
        for linha in linhas[7:]
        if isinstance(linha[0], datetime)
    }


def _ler_cobertura(
    linhas: list[tuple[Any, ...]], custos: dict[date, dict[SegmentoREFEnum, Decimal]]
) -> list[FatoREFMacroBCBSchema]:
    """Extrai provisão, perda esperada e cobertura no recorte da publicação.

    Args:
        linhas: Células do gráfico de perda esperada por segmento.
        custos: Série do custo acumulado em doze meses.

    Returns:
        Indicadores semestrais do SNCC e total do SFN.

    Raises:
        ValueError: Se o anexo mudar a estrutura ou os números forem inválidos.
        KeyError: Se o anexo não publicar custo para uma das competências.
    """
    if tuple(linhas[6][:5]) != (
        "Segmento",
        "Data",
        "Provisão Estimada",
        "Provisão Constituída",
        "Cobertura",
    ):
        raise ValueError("Colunas de cobertura do gráfico 1.2.2.19 mudaram.")
    segmentos = {"SNCC": SegmentoREFEnum.SNCC, "Total": SegmentoREFEnum.SFN}
    indicadores = []
    nome = None
    for rotulo, periodo, estimada, constituida, cobertura, *_ in linhas[7:]:
        nome = rotulo or nome
        segmento = segmentos.get(nome) if isinstance(nome, str) else None
        if segmento is None or not periodo:
            continue
        mes, ano = periodo.lower().split()
        competencia = _data_base(int(ano), MESES.index(mes) + 1)
        indicadores.append(
            FatoREFMacroBCBSchema(
                data_semestre=competencia,
                segmento=segmento,
                taxa_perda_esperada_estimada=_decimal_celula(estimada, "0.0001"),
                taxa_provisao_constituida=_decimal_celula(constituida, "0.0001"),
                indice_cobertura_perda_esperada=_decimal_celula(cobertura, "0.0001"),
                custo_credito_12m_percentual=custos[competencia][segmento] / 100,
            )
        )
    return sorted(indicadores, key=lambda item: (item.data_semestre, item.segmento))


class REFClient:
    """Obtém e valida a edição oficial do REF usada no painel.

    Args:
        base_url: URL do anexo estatístico oficial.
        timeout: Limite de espera por requisição, em segundos.

    Returns:
        Instância do conector.

    Raises:
        httpx.HTTPError: Quando a fonte estiver indisponível.
    """

    def __init__(self, base_url: str = REF_ANEXO_URL, timeout: float = 45.0) -> None:
        """Configura o endereço da planilha.

        Args:
            base_url: URL oficial do anexo.
            timeout: Limite de espera inativo por requisição.

        Returns:
            None.

        Raises:
            Nenhuma exceção é tratada neste inicializador.
        """
        self.base_url = base_url
        self.timeout = timeout

    def obter_publicacao(self, caminho_anexo: Path | None = None) -> PublicacaoREFSchema:
        """Baixa a edição e extrai os gráficos usados na análise.

        Args:
            caminho_anexo: Destino opcional da planilha original.

        Returns:
            Dados validados e hash da planilha de origem.

        Raises:
            httpx.HTTPError: Se a planilha não puder ser obtida.
            ValueError: Se o leiaute do anexo não for reconhecido.
        """
        resposta = httpx.get(self.base_url, timeout=self.timeout, follow_redirects=True)
        resposta.raise_for_status()
        publicacao = self.ler_anexo(resposta.content)
        if caminho_anexo is not None:
            caminho_anexo.write_bytes(resposta.content)
        return publicacao

    def ler_anexo(self, conteudo: bytes) -> PublicacaoREFSchema:
        """Decodifica o mesmo anexo oficial usado pelo painel.

        Args:
            conteudo: Bytes originais da planilha oficial.

        Returns:
            Indicadores e estudo de AP com URLs e hash de origem.

        Raises:
            ValueError: Se a planilha não contiver as séries usadas.
        """
        planilha = load_workbook(BytesIO(conteudo), read_only=True, data_only=True)
        try:
            if any(aba not in planilha.sheetnames for aba in ABAS_REF):
                raise ValueError("O anexo REF não contém os três gráficos esperados.")
            ap, cobertura, cor = [list(planilha[aba].values) for aba in ABAS_REF]
        finally:
            planilha.close()

        pontos = _ler_serie_ap(ap)
        custos = _ler_custos(cor)
        coberturas = _ler_cobertura(cobertura, custos)
        segmentos_publicados = {linha.segmento for linha in coberturas}
        if not pontos or segmentos_publicados != set(SegmentoREFEnum):
            raise ValueError("O anexo REF não fornece cobertura suficiente para a análise.")
        por_competencia = {(linha.data_semestre, linha.segmento): linha for linha in coberturas}
        indicadores = [
            por_competencia.get((competencia, segmento))
            or FatoREFMacroBCBSchema(
                data_semestre=competencia,
                segmento=segmento,
                custo_credito_12m_percentual=numeros[segmento] / 100,
            )
            for competencia, numeros in sorted(custos.items())
            if competencia.month in (6, 12)
            for segmento in SegmentoREFEnum
        ]

        ultimo = pontos[-1].data_competencia
        marcos = (date(2024, 12, 31), date(2025, 12, 31), ultimo)
        rotulos = {
            marcos[0]: "Antes da vigência",
            marcos[1]: "Primeiro ano de vigência",
            ultimo: "Última observação no anexo",
        }
        cards = [
            CustoProvisaoBenchmarkSchema(
                periodo_referencia=f"12 meses até {MESES[dt.month - 1]}/{dt.year % 100:02d}",
                custo_provisao_pct=custos[dt][SegmentoREFEnum.SNCC],
                regime_normativo="Res. 4.966" if dt >= DATA_MARCO_4966 else "Res. 2.682",
                descricao=rotulos[dt],
            )
            for dt in dict.fromkeys(marcos)
            if dt in custos
        ]
        return PublicacaoREFSchema(
            indicadores=indicadores,
            estudo=EstudoQuebra4966SNCCSchema(
                titulo="O que mudou na medida do risco em 2025?",
                subtitulo=(
                    "Ativos problemáticos no crédito cooperativo antes e depois de janeiro de 2025."
                ),
                serie_mensal_ap=pontos,
                custos_provisao_periodos=cards,
                frase_sintese=(
                    "O AP já subia antes de 2025. A mudança de definição e das regras de "
                    "baixa a prejuízo também afeta a leitura dos dados após a vigência."
                ),
                nota_metodologica=(
                    "A série de AP usa a proxy do BCB. A partir de janeiro de 2025, "
                    "a marcação de AP no SCR substitui a parcela baseada nos níveis E a H. "
                    "A série por si só não mede o efeito isolado da norma."
                ),
                fonte="Banco Central do Brasil, REF, gráficos 1.2.2.17, 1.2.2.19 e 1.2.3.5.",
                fonte_url=self.base_url,
                sha256_anexo=sha256(conteudo).hexdigest(),
            ),
        )

    def obter_dados_semestrais(
        self, data_semestre: date | None = None
    ) -> list[FatoREFMacroBCBSchema]:
        """Filtra as competências semestrais do anexo.

        Args:
            data_semestre: Data-base opcional do fechamento.

        Returns:
            Observações de cobertura publicadas.

        Raises:
            httpx.HTTPError: Se o anexo estiver indisponível.
            ValueError: Se o leiaute do anexo mudar.
        """
        return [
            ponto
            for ponto in self.obter_publicacao().indicadores
            if data_semestre is None or ponto.data_semestre == data_semestre
        ]

    def obter_dados_ref(self, data_semestre: date | None = None) -> list[FatoREFMacroBCBSchema]:
        """Consulta os indicadores semestrais do REF.

        Args:
            data_semestre: Data-base opcional para filtrar.

        Returns:
            Observações do anexo oficial.

        Raises:
            httpx.HTTPError: Se a consulta falhar.
            ValueError: Se a planilha não for reconhecida.
        """
        return self.obter_dados_semestrais(data_semestre)

    def obter_estudo_quebra_4966_sncc(self) -> EstudoQuebra4966SNCCSchema:
        """Consulta o estudo descritivo de AP do SNCC.

        Args:
            Nenhum.

        Returns:
            Observações do anexo e nota sobre a mudança de método.

        Raises:
            httpx.HTTPError: Se a consulta falhar.
            ValueError: Se a planilha não for reconhecida.
        """
        return self.obter_publicacao().estudo
