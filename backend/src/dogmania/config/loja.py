"""Dados públicos oficiais da loja — RN-35. Único lugar do sistema; servidos em /api/loja."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class HorarioFuncionamento:
    dia: str
    abre: str
    fecha: str


@dataclass(frozen=True, slots=True)
class DadosLoja:
    nome: str
    endereco: str
    cidade: str
    uf: str
    cep: str
    telefones: tuple[str, ...]
    whatsapp: str
    instagram: str
    horarios: tuple[HorarioFuncionamento, ...]
    # RN-35: "Os horários dos demais dias seguem os já publicados pela loja". Ainda não temos
    # esses horários por escrito; até a loja confirmar, o site mostra este aviso.
    observacao_horarios: str | None

    @property
    def link_whatsapp(self) -> str:
        return f"https://wa.me/{self.whatsapp}"

    @property
    def link_instagram(self) -> str:
        return f"https://www.instagram.com/{self.instagram}/"


DADOS_LOJA = DadosLoja(
    nome="Dogmania Pet Shop",
    endereco="Av. Humaitá, 299 — Maringá/PR",
    cidade="Maringá",
    uf="PR",
    cep="87014-200",
    telefones=("(44) 3225-0871", "(44) 3031-7871"),
    whatsapp="554499865542",
    instagram="dogmaniamaringa",
    horarios=(HorarioFuncionamento(dia="Sábado", abre="08:30", fecha="13:00"),),
    observacao_horarios="Consulte os horários de segunda a sexta pelo WhatsApp.",
)
