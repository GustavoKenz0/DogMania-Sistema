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
    # Aviso exibido junto aos horários (ex.: o dia em que a loja fecha).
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
    # RN-35 (regras v2.1, 15/12/2026). Domingo fechado vai na observação: o esquema
    # Horario só tem abertura e fechamento (contrato v0).
    horarios=(
        HorarioFuncionamento(dia="Segunda a sexta", abre="08:30", fecha="19:00"),
        HorarioFuncionamento(dia="Sábado", abre="08:30", fecha="13:00"),
    ),
    observacao_horarios="Domingo: fechado.",
)
