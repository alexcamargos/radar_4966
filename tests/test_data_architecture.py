"""Testes de conformidade da arquitetura de dados e organização física em camadas.

Valida a presença das camadas de dados ativas (External, Raw, Interim e Processed),
presença de documentação técnica consolidada em docs/, integridade de regras no
gitignore e ausência de diretórios desnecessários ou vazios no repositório.
"""

from pathlib import Path

import src.config as cfg


def test_topologia_camadas_dados_presente() -> None:
    """Verifica se as camadas ativas de dados e documentação foram criadas."""
    diretorios_obrigatorios: list[Path] = [
        cfg.DATA_DIR,
        cfg.EXTERNAL_DATA_DIR,
        cfg.RAW_DATA_DIR,
        cfg.RAW_SINGULAR_DIR,
        cfg.RAW_IFDATA_DIR,
        cfg.RAW_REF_DIR,
        cfg.INTERIM_DATA_DIR,
        cfg.PROCESSED_DATA_DIR,
        cfg.PROCESSED_MARTS_DIR,
        cfg.DOCS_DIR,
    ]

    for d in diretorios_obrigatorios:
        assert d.exists(), f"Diretório ativo obrigatório '{d}' não encontrado."
        assert d.is_dir(), f"Caminho '{d}' não é um diretório válido."


def test_diretorios_desnecessarios_nao_presentes() -> None:
    """Garante que diretórios vazios ou desnecessários no momento não existam no projeto."""
    diretorios_vedados: list[Path] = [
        cfg.PROJECT_ROOT / "models",
        cfg.PROJECT_ROOT / "notebooks",
        cfg.PROJECT_ROOT / "reports",
        cfg.PROJECT_ROOT / "references",
        cfg.PROJECT_ROOT / "scratch",
    ]

    for d in diretorios_vedados:
        assert not d.exists(), f"Diretório desnecessário '{d}' não deve ser criado no projeto."


def test_gitkeep_presentes_nas_folhas_de_dados() -> None:
    """Verifica se os marcadores .gitkeep estão posicionados nas pastas ativas de dados."""
    gitkeeps: list[Path] = [
        cfg.EXTERNAL_DATA_DIR / ".gitkeep",
        cfg.RAW_SINGULAR_DIR / ".gitkeep",
        cfg.RAW_IFDATA_DIR / ".gitkeep",
        cfg.RAW_REF_DIR / ".gitkeep",
        cfg.INTERIM_DATA_DIR / ".gitkeep",
        cfg.PROCESSED_MARTS_DIR / ".gitkeep",
        cfg.DOCS_DIR / ".gitkeep",
    ]

    for gk in gitkeeps:
        assert gk.exists(), f"Arquivo marcador de persistência '{gk}' não encontrado."


def test_documentacao_e_perfil_calibracao_presentes() -> None:
    """Verifica a existência da documentação consolidada em docs/ e do perfil externo."""
    dicionario = cfg.DOCS_DIR / "data_dictionary.md"
    metodologia = cfg.DOCS_DIR / "metodologia_4966.md"
    perfil = cfg.CALIBRATION_PROFILE_PATH

    assert dicionario.exists(), "Dicionário de dados não encontrado em docs/."
    assert metodologia.exists(), "Metodologia da Resolução 4.966 não encontrada em docs/."
    assert perfil.exists(), "Perfil de calibração não encontrado em data/external/."

    conteudo_dic = dicionario.read_text(encoding="utf-8")
    assert "f_Carteira_Mensal" in conteudo_dic
    assert "d_Calendario" in conteudo_dic
    assert "f_DRE_Gerencial" in conteudo_dic

    conteudo_met = metodologia.read_text(encoding="utf-8")
    assert "Estágio 1" in conteudo_met
    assert "Estágio 2" in conteudo_met
    assert "Estágio 3" in conteudo_met
    assert "Ativo Problemático" in conteudo_met


def test_regras_higiene_gitignore() -> None:
    """Valida que o arquivo .gitignore ignora adequadamente artefatos gerados de dados."""
    caminho_gitignore = cfg.PROJECT_ROOT / ".gitignore"
    assert caminho_gitignore.exists(), "Arquivo .gitignore não encontrado na raiz."

    linhas = caminho_gitignore.read_text(encoding="utf-8").splitlines()
    regras = [linha.strip() for linha in linhas if linha.strip() and not linha.startswith("#")]

    assert "data/**" in regras
    assert "!data/**/.gitkeep" in regras
    assert "!data/external/credijequitinhonha_calibration_profile.json" in regras
    assert "*.duckdb" in regras
    assert "*.parquet" in regras
