"""Consulta rubricas públicas do IF.data na API Olinda.

Args:
    Nenhum.

Returns:
    Conector de séries trimestrais do Banco Central.

Raises:
    httpx.HTTPError: Quando a consulta oficial falha.
"""

import json
import time
from calendar import monthrange
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlencode

import httpx

from src.config import DATA_CORTE_ANALISE
from src.schemas.facts import FatoIFDataSNCCSchema, SegmentoIFDataEnum

IFDATA_URL = "https://olinda.bcb.gov.br/olinda/servico/IFDATA/versao/v1/odata"
CNPJ_CREDIJEQUITINHONHA = "71243034"
PRIMEIRO_TRIMESTRE_AP = date(2025, 3, 31)
RELATORIO_VALORES = (
    "IfDataValores(AnoMes=@AnoMes,TipoInstituicao=@TipoInstituicao,Relatorio=@Relatorio)"
)
CONTAS_SCR = ("24454", "148833", "148834")
CONTAS_COSIF = ("140201", "140202")
CENTAVO = Decimal("0.01")
CASAS_TAXA = Decimal("0.0001")
ItemOlinda = dict[str, Any]
Contas = dict[str, dict[str, Decimal | None]]


def _indexar_contas(linhas: list[ItemOlinda]) -> Contas:
    """Agrupa rubricas por código de instituição e conta.

    Args:
        linhas: Resposta tabular oficial do IF.data.

    Returns:
        Rubricas por instituição, preservando nulos da API.

    Raises:
        ValueError: Quando a API publica valores conflitantes para a mesma rubrica.
    """
    tabela: Contas = {}
    for linha in linhas:
        valores = tabela.setdefault(linha["CodInst"], {})
        conta = linha["Conta"]
        saldo = linha["Saldo"]
        valor = None if saldo is None else Decimal(str(saldo))
        if conta in valores and valores[conta] != valor:
            raise ValueError(f"Rubrica IF.data conflitante em {linha['CodInst']}: {conta}.")
        valores[conta] = valor
    return tabela


def _somar_rubrica(contas: Contas, ids: set[str], codigo: str) -> Decimal | None:
    """Soma uma rubrica no conjunto selecionado.

    Args:
        contas: Rubricas indexadas por instituição.
        ids: Instituições do recorte.
        codigo: Código da rubrica oficial.

    Returns:
        Soma observada, ou None se falta valor de uma instituição do recorte.

    Raises:
        ArithmeticError: Se os saldos não puderem ser somados.
    """
    valores = [contas.get(cod_inst, {}).get(codigo) for cod_inst in ids]
    if not ids or any(valor is None for valor in valores):
        return None
    return sum((valor for valor in valores if valor is not None), Decimal(0)).quantize(
        CENTAVO, rounding=ROUND_HALF_UP
    )


def _taxa(numerador: Decimal | None, denominador: Decimal | None) -> Decimal | None:
    """Calcula uma taxa sem substituir a ausência por zero.

    Args:
        numerador: Saldo do indicador.
        denominador: Saldo da carteira no mesmo perímetro.

    Returns:
        Proporção decimal, ou None sem base de cálculo.

    Raises:
        ArithmeticError: Se os saldos não puderem ser divididos.
    """
    if numerador is None or denominador is None or denominador <= 0:
        return None
    return (numerador / denominador).quantize(CASAS_TAXA, rounding=ROUND_HALF_UP)


class IFDataClient:
    """Baixa e agrega o recorte prudencial tipo 1 do IF.data.

    Args:
        base_url: Endereço da API OData.
        timeout: Limite de espera por requisição, em segundos.
        diretorio_respostas: Destino opcional dos payloads oficiais.

    Returns:
        Instância do conector.

    Raises:
        ValueError: Quando a fonte retorna dados inválidos.
    """

    def __init__(
        self,
        base_url: str = IFDATA_URL,
        timeout: float = 30.0,
        diretorio_respostas: Path | None = None,
    ) -> None:
        """Configura a conexão com a API.

        Args:
            base_url: Endereço da API Olinda.
            timeout: Limite de espera por requisição.
            diretorio_respostas: Destino opcional dos payloads oficiais.

        Returns:
            None.

        Raises:
            Nenhuma exceção é tratada neste inicializador.
        """
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.diretorio_respostas = diretorio_respostas

    def _consultar(
        self, client: httpx.Client, rota: str, params: dict[str, str | int]
    ) -> list[ItemOlinda]:
        """Consulta todas as páginas de uma função OData com ordem estável.

        Args:
            client: Sessão HTTP.
            rota: Nome da função OData com parâmetros de referência.
            params: Parâmetros de relatório, filtro e ordenação.

        Returns:
            Linhas retornadas pela fonte.

        Raises:
            httpx.HTTPError: Se a requisição falhar.
            ValueError: Se a resposta não contiver uma lista de registros.
        """
        resultado: list[ItemOlinda] = []
        limite = 1000
        while True:
            query = urlencode(
                {**params, "$top": limite, "$skip": len(resultado), "$format": "json"},
                quote_via=quote,
            )
            url = f"{self.base_url}/{rota}?{query}"
            resposta: httpx.Response | None = None
            for tentativa in range(3):
                resposta = client.get(url)
                if resposta.status_code not in {429, 500, 502, 503, 504} or tentativa == 2:
                    break
                time.sleep(1.5 * (tentativa + 1))
            assert resposta is not None
            resposta.raise_for_status()
            linhas = json.loads(resposta.content, parse_float=Decimal)["value"]
            if not isinstance(linhas, list):
                raise ValueError(f"Resposta IF.data inválida para {rota}.")
            if self.diretorio_respostas is not None:
                nome_relatorio = str(params.get("@Relatorio", "cadastro")).strip("'")
                nome = f"{params['@AnoMes']}-{nome_relatorio}-{len(resultado)}.json"
                (self.diretorio_respostas / nome).write_bytes(resposta.content)
            resultado.extend(linhas)
            if len(linhas) < limite:
                return resultado

    def _relatorio(
        self,
        client: httpx.Client,
        ano_mes: int,
        relatorio: int,
        contas: tuple[str, ...],
    ) -> Contas:
        """Consulta as rubricas de um relatório trimestral.

        Args:
            client: Sessão HTTP.
            ano_mes: Competência no formato AAAAMM.
            relatorio: Código do relatório IF.data.
            contas: Rubricas que entram nos indicadores.

        Returns:
            Saldos indexados pelo identificador publicado e pelo código da conta.

        Raises:
            httpx.HTTPError: Se a requisição falhar.
            ValueError: Se houver rubricas duplicadas.
        """
        filtro = " or ".join(f"Conta eq '{conta}'" for conta in contas)
        return _indexar_contas(
            self._consultar(
                client,
                RELATORIO_VALORES,
                {
                    "@AnoMes": ano_mes,
                    "@TipoInstituicao": 1,
                    "@Relatorio": f"'{relatorio}'",
                    "$filter": filtro,
                    "$orderby": "CodInst asc,Conta asc",
                },
            )
        )

    def _trimestre(self, client: httpx.Client, competencia: date) -> list[FatoIFDataSNCCSchema]:
        """Monta os recortes trimestrais a partir da carteira SCR e das contas Cosif.

        Args:
            client: Sessão HTTP.
            competencia: Último dia do trimestre.

        Returns:
            Observações do universo IF.data, singulares identificadas e cooperativa.

        Raises:
            httpx.HTTPError: Se a fonte estiver indisponível.
            ValueError: Se faltarem relatórios ou cadastro de um trimestre esperado.
        """
        ano_mes = competencia.year * 100 + competencia.month
        scr = self._relatorio(client, ano_mes, 16, CONTAS_SCR)
        cosif = self._relatorio(client, ano_mes, 2, CONTAS_COSIF)
        cadastro = self._consultar(
            client,
            "IfDataCadastro(AnoMes=@AnoMes)",
            {
                "@AnoMes": ano_mes,
                "$filter": "Tcb eq 'B3S' and Situacao eq 'A'",
                "$orderby": "CodInst asc",
            },
        )
        if not scr or not cosif or not cadastro:
            raise ValueError(f"IF.data sem relatórios obrigatórios para {competencia}.")

        ids_scr = set(scr)
        ids_cosif = set(cosif)
        singulares = {item["CodInst"] for item in cadastro}
        recortes = (
            (SegmentoIFDataEnum.SFN_TOTAL, ids_scr | ids_cosif),
            (SegmentoIFDataEnum.COOPERATIVAS_SINGULARES, singulares),
            (SegmentoIFDataEnum.SICOOB_CREDIJEQUITINHONHA, {CNPJ_CREDIJEQUITINHONHA}),
        )
        registros: list[FatoIFDataSNCCSchema] = []
        for segmento, ids in recortes:
            ids_carteira = {cod for cod in ids & ids_scr if scr[cod].get("24454") is not None}
            ids_risco = {
                cod
                for cod in ids_carteira
                if all(scr[cod].get(conta) is not None for conta in CONTAS_SCR)
            }
            ids_contabeis = {
                cod
                for cod in ids & ids_cosif
                if all(cosif[cod].get(conta) is not None for conta in CONTAS_COSIF)
            }
            carteira = _somar_rubrica(scr, ids_carteira, "24454")
            carteira_risco = _somar_rubrica(scr, ids_risco, "24454")
            ap = _somar_rubrica(scr, ids_risco, "148833")
            inadimplencia = _somar_rubrica(scr, ids_risco, "148834")
            bruto = _somar_rubrica(cosif, ids_contabeis, "140201")
            perda = _somar_rubrica(cosif, ids_contabeis, "140202")
            provisao = -perda if perda is not None else None
            if carteira is None:
                raise ValueError(f"IF.data sem carteira SCR de {segmento} em {competencia}.")
            registros.append(
                FatoIFDataSNCCSchema(
                    data_trimestre=competencia,
                    segmento_analise=segmento,
                    carteira_total_bacen=carteira,
                    carteira_contabil_bacen=bruto,
                    carteira_risco_bacen=carteira_risco,
                    provisao_total_bacen=provisao,
                    ativo_problematico_bacen=ap,
                    ap_over90_bacen=inadimplencia,
                    percentual_ap_ifdata=_taxa(ap, carteira_risco),
                    percentual_provisao_ifdata=_taxa(provisao, bruto),
                    fonte_url=self.base_url,
                )
            )
        return registros

    def obter_dados_trimestrais(
        self,
        data_trimestre: date | None = None,
        data_corte: date = DATA_CORTE_ANALISE,
    ) -> list[FatoIFDataSNCCSchema]:
        """Consulta os trimestres sob a nova abertura de instrumentos financeiros.

        Trava a janela de coleta na data de corte oficial configurada para evitar
        consultas a trimestres ainda não publicados pelo Banco Central.

        Args:
            data_trimestre: Fechamento trimestral opcional. Sem filtro, consulta
                todos os trimestres de março de 2025 até ``data_corte``.
            data_corte: Data-limite superior da janela oficial de análise.

        Returns:
            Registros organizados por competência e recorte.

        Raises:
            httpx.HTTPError: Se a API não puder ser consultada.
            ValueError: Se o filtro não for um fechamento ou se faltar um relatório.
        """
        if data_trimestre is not None:
            eh_fechamento_trimestral = (
                data_trimestre.month in (3, 6, 9, 12)
                and data_trimestre.day == monthrange(data_trimestre.year, data_trimestre.month)[1]
            )
            if data_trimestre < PRIMEIRO_TRIMESTRE_AP:
                return []
            if not eh_fechamento_trimestral:
                raise ValueError("A data solicitada deve ser um fechamento trimestral.")
            if data_trimestre > data_corte:
                return []
            trimestres = [data_trimestre]
        else:
            trimestres = [
                fim
                for ano in range(PRIMEIRO_TRIMESTRE_AP.year, data_corte.year + 1)
                for mes in (3, 6, 9, 12)
                if PRIMEIRO_TRIMESTRE_AP
                <= (fim := date(ano, mes, monthrange(ano, mes)[1]))
                <= data_corte
            ]
        with (
            httpx.Client(timeout=self.timeout) as client,
            ThreadPoolExecutor(max_workers=2) as pool,
        ):
            tarefas = [pool.submit(self._trimestre, client, trimestre) for trimestre in trimestres]
            return [registro for tarefa in tarefas for registro in tarefa.result()]

    def obter_dados_ifdata(self, data_trimestre: date | None = None) -> list[FatoIFDataSNCCSchema]:
        """Consulta as observações trimestrais.

        Args:
            data_trimestre: Fechamento trimestral opcional.

        Returns:
            Observações do IF.data.

        Raises:
            httpx.HTTPError: Se a API estiver indisponível.
            ValueError: Se o filtro ou os dados oficiais forem inválidos.
        """
        return self.obter_dados_trimestrais(data_trimestre)

    def obter_dados_credijequitinhonha(
        self, data_trimestre: date | None = None
    ) -> list[FatoIFDataSNCCSchema]:
        """Filtra as observações públicas da Credijequitinhonha.

        Args:
            data_trimestre: Fechamento trimestral opcional.

        Returns:
            Observações públicas da cooperativa.

        Raises:
            httpx.HTTPError: Se a API estiver indisponível.
            ValueError: Se o filtro ou os dados oficiais forem inválidos.
        """
        return [
            linha
            for linha in self.obter_dados_trimestrais(data_trimestre)
            if linha.segmento_analise == SegmentoIFDataEnum.SICOOB_CREDIJEQUITINHONHA
        ]
