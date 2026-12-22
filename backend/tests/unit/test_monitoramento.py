"""F15 — alertas operacionais: regra de abertura e recuperação, estado geral e e-mails sem
repetição (Lote 3 · RN-40 · RNF-24 · ADR-010)."""

from __future__ import annotations

from datetime import timedelta

import pytest

from dogmania.adapters.outbound.memoria import (
    EstadoLocalEmMemoria,
    MonitoramentoEmMemoria,
    NotificadorEmailEmMemoria,
    RelogioFixo,
    SondaSiteFalsa,
)
from dogmania.application.erros import ServicoIndisponivel
from dogmania.application.use_cases.monitoramento import ConsultarAlertas, VerificarSistema
from dogmania.domain.monitoramento import (
    LIMITE_EVENTOS_PAINEL,
    PRAZO_BACKUP,
    PRAZO_REENVIO_EMAIL,
    Componente,
    EstadoGeral,
    ExecucaoBackup,
    Situacao,
    TipoEvento,
    estado_geral,
)
from tests.fabricas import AGORA

DESTINO = "responsavel@exemplo.com"


class Cenario:
    def __init__(self, destino: str | None = DESTINO) -> None:
        self.relogio = RelogioFixo(AGORA)
        self.repo = MonitoramentoEmMemoria()
        self.site = SondaSiteFalsa()
        self.email = NotificadorEmailEmMemoria()
        self.destino = destino
        self.local = EstadoLocalEmMemoria()
        self.verificar = self.reiniciar()
        self.consultar = ConsultarAlertas(self.repo, self.relogio, email_configurado=bool(destino))

    def reiniciar(self, com_estado_local: bool = True) -> VerificarSistema:
        if not com_estado_local:
            self.local = EstadoLocalEmMemoria()
        self.verificar = VerificarSistema(
            self.repo, self.site, self.email, self.relogio, self.destino, self.local
        )
        return self.verificar

    def backup_ok(self, horas_atras: float = 1) -> None:
        quando = self.relogio.agora() - timedelta(hours=horas_atras)
        self.repo.execucoes.append(ExecucaoBackup(quando, quando, True, "ok"))

    def minuto(self, vezes: int = 1) -> None:
        for _ in range(vezes):
            self.verificar.executar()
            self.relogio.avancar(timedelta(minutes=1))

    def assuntos(self) -> list[str]:
        return [m.assunto for m in self.email.enviadas]


@pytest.fixture
def c() -> Cenario:
    cenario = Cenario()
    cenario.backup_ok()
    return cenario


class TestRegraDaSituacao:
    def test_uma_falha_do_site_nao_abre_alerta_duas_seguidas_abrem(self) -> None:
        s = Situacao.nova(Componente.SITE, AGORA)
        s, evento = s.registrar(False, "A página inicial não respondeu.", AGORA)
        assert evento is None and not s.em_falha
        s, evento = s.registrar(False, "A página inicial não respondeu.", AGORA)
        assert evento is not None and evento.tipo is TipoEvento.FALHA
        assert s.em_falha and s.desde == AGORA
        assert evento.descricao == "Site fora do ar: A página inicial não respondeu."

    def test_falha_isolada_seguida_de_sucesso_zera_a_contagem(self) -> None:
        s = Situacao.nova(Componente.SITE, AGORA)
        s, _ = s.registrar(False, "x", AGORA)
        s, evento = s.registrar(True, "", AGORA)
        assert evento is None and s.falhas_seguidas == 0
        s, evento = s.registrar(False, "x", AGORA)
        assert evento is None

    def test_backup_abre_na_primeira_falha(self) -> None:
        s, evento = Situacao.nova(Componente.BACKUP, AGORA).registrar(False, "erro", AGORA)
        assert evento is not None and s.em_falha

    def test_falha_repetida_nao_gera_outro_evento_e_recuperacao_gera(self) -> None:
        s = Situacao.nova(Componente.BANCO, AGORA)
        eventos = []
        for ok in (False, False, False, False, True, True):
            s, evento = s.registrar(ok, "O banco de dados não respondeu.", AGORA)
            eventos.append(evento)
        tipos = [e.tipo for e in eventos if e is not None]
        assert tipos == [TipoEvento.FALHA, TipoEvento.RECUPERACAO]
        assert eventos[4] is not None
        assert eventos[4].descricao == "Banco de dados funcionando de novo."
        assert not s.em_falha and s.desde is None


class TestEstadoGeral:
    def situacoes(self, quando: timedelta = timedelta(0), falha: bool = False) -> list[Situacao]:
        base = [Situacao.nova(c, AGORA - timedelta(days=1)) for c in Componente]
        return [
            s.registrar(not falha, "x", AGORA - quando)[0].registrar(
                not falha, "x", AGORA - quando
            )[0]
            for s in base
        ]

    def test_sem_verificacao_e_desconhecido(self) -> None:
        assert estado_geral([], AGORA, email_configurado=True) == (EstadoGeral.DESCONHECIDO, None)

    def test_normal_com_a_verificacao_mais_antiga(self) -> None:
        situacoes = self.situacoes()
        situacoes[0] = situacoes[0].registrar(True, "", AGORA - timedelta(minutes=2))[0]
        assert estado_geral(situacoes, AGORA, email_configurado=True) == (
            EstadoGeral.NORMAL,
            AGORA - timedelta(minutes=2),
        )

    def test_falha_vence_nao_configurado(self) -> None:
        estado, _ = estado_geral(self.situacoes(falha=True), AGORA, email_configurado=False)
        assert estado is EstadoGeral.FALHA

    def test_sem_email_configurado(self) -> None:
        estado, _ = estado_geral(self.situacoes(), AGORA, email_configurado=False)
        assert estado is EstadoGeral.NAO_CONFIGURADO

    @pytest.mark.parametrize("atraso", [timedelta(minutes=5, seconds=1), -timedelta(minutes=2)])
    def test_monitor_parado_ou_no_futuro_fica_indisponivel(self, atraso: timedelta) -> None:
        estado, _ = estado_geral(self.situacoes(quando=atraso), AGORA, email_configurado=True)
        assert estado is EstadoGeral.INDISPONIVEL

    def test_exatamente_5_minutos_ainda_vale(self) -> None:
        estado, _ = estado_geral(
            self.situacoes(quando=timedelta(minutes=5)), AGORA, email_configurado=True
        )
        assert estado is EstadoGeral.NORMAL

    def test_exatamente_1_minuto_no_futuro_ainda_vale(self) -> None:
        situacoes = self.situacoes(quando=-timedelta(minutes=1))
        assert estado_geral(situacoes, AGORA, True)[0] is EstadoGeral.NORMAL

    def test_verificacao_velha_vence_falha(self) -> None:
        situacoes = self.situacoes(quando=timedelta(minutes=6), falha=True)
        assert estado_geral(situacoes, AGORA, True)[0] is EstadoGeral.INDISPONIVEL

    def test_um_componente_sem_verificacao_deixa_desconhecido(self) -> None:
        situacoes = [*self.situacoes()[:2], Situacao.nova(Componente.BACKUP, AGORA)]
        assert estado_geral(situacoes, AGORA, True) == (EstadoGeral.DESCONHECIDO, None)

    def test_repouso_nunca_e_emitido(self) -> None:
        """Nenhuma regra define "repouso" numa VPS (ADR-010): o servidor nunca o usa."""
        for falha in (True, False):
            for email in (True, False):
                estado, _ = estado_geral(self.situacoes(falha=falha), AGORA, email)
                assert estado is not EstadoGeral.REPOUSO


class TestVerificarSistema:
    def test_tudo_bem_nao_gera_evento_nem_email(self, c: Cenario) -> None:
        c.minuto(5)
        assert c.repo.eventos == [] and c.email.enviadas == []
        painel = c.consultar.executar()
        assert painel.estado is EstadoGeral.NORMAL
        assert painel.verificado_em == AGORA + timedelta(minutes=4)

    def test_queda_do_site_um_email_na_abertura_e_um_na_recuperacao(self, c: Cenario) -> None:
        c.site.falhar("A página inicial respondeu 502.")
        c.minuto(10)
        c.site.voltar()
        c.minuto(3)
        assert c.assuntos() == [
            "[Dogmania] Falha: site fora do ar",
            "[Dogmania] Recuperado: site",
        ]
        assert all(m.destinatario == DESTINO for m in c.email.enviadas)
        assert "502" in c.email.enviadas[0].corpo_texto
        painel = c.consultar.executar()
        assert [(e.tipo, e.componente, e.email_enviado) for e in painel.eventos] == [
            (TipoEvento.RECUPERACAO, Componente.SITE, True),
            (TipoEvento.FALHA, Componente.SITE, True),
        ]
        assert painel.estado is EstadoGeral.NORMAL

    def test_painel_mostra_falha_aberta(self, c: Cenario) -> None:
        c.site.falhar("tempo esgotado")
        c.minuto(2)
        assert c.consultar.executar().estado is EstadoGeral.FALHA

    def test_email_que_falhou_e_reenviado_uma_vez(self, c: Cenario) -> None:
        c.email.falhar = True
        c.site.falhar("x")
        c.minuto(2)
        [evento] = c.consultar.executar().eventos
        assert not evento.email_enviado
        c.email.falhar = False
        c.minuto(3)
        assert c.assuntos() == ["[Dogmania] Falha: site fora do ar"]
        assert c.consultar.executar().eventos[0].email_enviado

    def test_email_que_falha_por_mais_de_24h_desiste(self, c: Cenario) -> None:
        c.email.falhar = True
        c.site.falhar("x")
        c.minuto(2)
        c.relogio.avancar(timedelta(hours=25))
        c.email.falhar = False
        c.backup_ok()
        c.minuto()
        assert c.email.enviadas == []

    def test_sem_destinatario_nao_envia_e_fica_nao_configurado(self) -> None:
        c = Cenario(destino=None)
        c.backup_ok()
        c.site.falhar("x")
        c.minuto(3)
        painel = c.consultar.executar()
        assert c.email.enviadas == []
        assert [e.email_enviado for e in painel.eventos] == [False]
        assert painel.estado is EstadoGeral.FALHA
        c.site.voltar()
        c.minuto()
        assert c.consultar.executar().estado is EstadoGeral.NAO_CONFIGURADO

    def test_banco_fora_envia_email_e_grava_quando_volta(self, c: Cenario) -> None:
        c.repo.indisponivel = True
        c.minuto(5)
        assert c.assuntos() == ["[Dogmania] Falha: banco de dados inacessível"]
        assert c.repo.eventos == []  # nada gravado: o banco está fora
        c.repo.indisponivel = False
        c.minuto()
        assert c.assuntos()[-1] == "[Dogmania] Recuperado: banco de dados"
        assert [(e.tipo, e.componente) for e in c.consultar.executar().eventos] == [
            (TipoEvento.RECUPERACAO, Componente.BANCO),
            (TipoEvento.FALHA, Componente.BANCO),
        ]

    def test_reinicio_continua_o_alerta_aberto(self, c: Cenario) -> None:
        c.site.falhar("x")
        c.minuto(3)
        outro = c.reiniciar()
        outro.executar()
        c.site.voltar()
        c.relogio.avancar(timedelta(minutes=1))
        outro.executar()
        assert c.assuntos() == ["[Dogmania] Falha: site fora do ar", "[Dogmania] Recuperado: site"]

    def test_reinicio_com_banco_fora_recupera_alerta_antigo_depois(self, c: Cenario) -> None:
        c.site.falhar("x")
        c.minuto(3)
        c.repo.indisponivel = True
        outro = c.reiniciar()
        c.site.voltar()
        outro.executar()  # carrega nada: banco fora
        c.repo.indisponivel = False
        c.relogio.avancar(timedelta(minutes=1))
        outro.executar()
        c.relogio.avancar(timedelta(minutes=1))
        outro.executar()
        assert c.assuntos() == ["[Dogmania] Falha: site fora do ar", "[Dogmania] Recuperado: site"]

    def test_reinicio_sem_estado_local_e_com_banco_fora_recupera_depois(self, c: Cenario) -> None:
        c.site.falhar("x")
        c.minuto(3)
        c.repo.indisponivel = True
        c.reiniciar(com_estado_local=False)
        c.site.voltar()
        c.minuto()
        c.repo.indisponivel = False
        c.minuto(2)
        assert c.assuntos() == ["[Dogmania] Falha: site fora do ar", "[Dogmania] Recuperado: site"]

    def test_reinicio_com_banco_e_site_fora_nao_repete_email(self, c: Cenario) -> None:
        c.repo.indisponivel = True
        c.site.falhar("O catálogo respondeu 503.")
        c.minuto(3)
        c.reiniciar()
        c.minuto(5)
        assert c.assuntos() == [
            "[Dogmania] Falha: site fora do ar",
            "[Dogmania] Falha: banco de dados inacessível",
        ]
        c.repo.indisponivel = False
        c.site.voltar()
        c.minuto(2)
        assert c.assuntos()[2:] == [
            "[Dogmania] Recuperado: site",
            "[Dogmania] Recuperado: banco de dados",
        ]
        assert len(c.repo.eventos) == 4  # nem os eventos de antes do reinício se perdem
        assert all(e.email_enviado for e in c.repo.eventos)

    @pytest.mark.parametrize("com_estado_local", [True, False])
    def test_falha_de_antes_do_reinicio_nao_soma_com_a_de_depois(
        self, c: Cenario, com_estado_local: bool
    ) -> None:
        """Numa publicação o worker pode subir antes do Caddy: uma falha isolada não é alerta."""
        c.site.falhar("x")
        c.minuto()
        c.reiniciar(com_estado_local)
        c.minuto()
        assert c.email.enviadas == []
        c.minuto()
        assert c.assuntos() == ["[Dogmania] Falha: site fora do ar"]

    def test_banco_abre_so_na_segunda_falha(self, c: Cenario) -> None:
        c.repo.indisponivel = True
        c.minuto()
        assert c.assuntos() == []
        c.repo.indisponivel = False
        c.minuto()
        assert c.assuntos() == [] and c.repo.eventos == []
        c.repo.indisponivel = True
        c.minuto(2)
        assert c.assuntos() == ["[Dogmania] Falha: banco de dados inacessível"]

    def test_falha_longa_continua_falha_no_painel(self, c: Cenario) -> None:
        c.site.falhar("x")
        c.minuto(10)
        painel = c.consultar.executar()
        assert painel.estado is EstadoGeral.FALHA
        assert painel.verificado_em == AGORA + timedelta(minutes=9)

    def test_detalhe_que_muda_nao_gera_outro_email(self, c: Cenario) -> None:
        c.site.falhar("O catálogo respondeu 502.")
        c.minuto(2)
        c.site.falhar("A página inicial não respondeu.")
        c.minuto(3)
        assert len(c.email.enviadas) == 1

    def test_gravacao_que_falha_guarda_o_evento_sem_repetir_email(
        self, c: Cenario, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        def quebrar(*_: object) -> None:
            raise ConnectionError

        c.site.falhar("x")
        with monkeypatch.context() as m:
            m.setattr(c.repo, "gravar", quebrar)
            c.minuto(2)
        assert c.repo.eventos == []
        c.minuto(2)
        assert [e.email_enviado for e in c.repo.eventos] == [True]
        assert len(c.email.enviadas) == 1

    def test_leitura_de_pendentes_que_falha_nao_derruba_o_ciclo(
        self, c: Cenario, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        def quebrar(*_: object) -> None:
            raise ConnectionError

        c.email.falhar = True
        c.site.falhar("x")
        c.minuto(2)
        c.email.falhar = False
        with monkeypatch.context() as m:
            m.setattr(c.repo, "eventos_sem_email", quebrar)
            c.minuto()
        assert c.consultar.executar().verificado_em == AGORA + timedelta(minutes=2)
        c.minuto()
        assert len(c.email.enviadas) == 1

    def test_sonda_que_levanta_nao_impede_conferir_o_backup(
        self, c: Cenario, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        def quebrar() -> None:
            raise RuntimeError("bug")

        monkeypatch.setattr(c.site, "verificar", quebrar)
        c.repo.execucoes.append(ExecucaoBackup(AGORA, AGORA, False, "pg_dump falhou"))
        c.minuto(2)
        assert c.assuntos() == [
            "[Dogmania] Falha: cópia de segurança",
            "[Dogmania] Falha: site fora do ar",
        ]

    def test_banco_fora_e_email_falhando_mais_de_24h_desiste(self, c: Cenario) -> None:
        c.repo.indisponivel = True
        c.email.falhar = True
        c.minuto(2)
        c.relogio.avancar(PRAZO_REENVIO_EMAIL)
        c.email.falhar = False
        c.minuto()
        assert c.email.enviadas == []

    def test_corpo_do_email_com_hora_de_brasilia(self, c: Cenario) -> None:
        c.site.falhar("x")
        c.minuto(2)
        c.site.voltar()
        c.minuto()
        falha, volta = (m.corpo_texto for m in c.email.enviadas)
        assert "15/12/2026 às 09:01 (horário de Brasília)" in falha
        assert "Você receberá outro e-mail" in falha
        assert "O problema foi resolvido." in volta


class TestBackup:
    def test_backup_que_falhou_abre_alerta_na_hora(self, c: Cenario) -> None:
        agora = c.relogio.agora()
        c.repo.execucoes.append(ExecucaoBackup(agora, agora, False, "pg_dump falhou"))
        c.minuto()
        assert c.assuntos() == ["[Dogmania] Falha: cópia de segurança"]
        assert "pg_dump falhou" in c.email.enviadas[0].corpo_texto

    def test_backup_atrasado_mais_de_26h(self, c: Cenario) -> None:
        c.repo.execucoes.clear()
        c.backup_ok(horas_atras=PRAZO_BACKUP.total_seconds() / 3600 - 0.5)
        c.minuto()
        assert c.email.enviadas == []
        c.relogio.avancar(timedelta(hours=1))
        c.minuto()
        assert c.assuntos() == ["[Dogmania] Falha: cópia de segurança"]
        c.backup_ok(horas_atras=0)
        c.minuto()
        assert c.assuntos()[-1] == "[Dogmania] Recuperado: cópia de segurança"

    def test_sem_nenhum_backup_conta_desde_o_inicio_do_monitor(self) -> None:
        c = Cenario()
        c.minuto()
        c.relogio.avancar(PRAZO_BACKUP)
        c.minuto()
        assert c.assuntos() == ["[Dogmania] Falha: cópia de segurança"]

    def test_exatamente_26h_ainda_vale(self, c: Cenario) -> None:
        c.repo.execucoes.clear()
        c.backup_ok(horas_atras=26)
        c.minuto()
        assert c.email.enviadas == []

    def test_copia_boa_depois_da_falha_recupera(self, c: Cenario) -> None:
        c.repo.execucoes.append(ExecucaoBackup(AGORA, AGORA, False, "pg_dump falhou"))
        c.minuto(2)
        c.backup_ok(horas_atras=0)
        c.minuto()
        assert c.assuntos() == [
            "[Dogmania] Falha: cópia de segurança",
            "[Dogmania] Recuperado: cópia de segurança",
        ]

    def test_reinicio_nao_recomeca_o_prazo_sem_nenhuma_copia(self) -> None:
        c = Cenario()
        c.minuto()
        c.relogio.avancar(PRAZO_BACKUP)
        c.repo.indisponivel = True
        c.reiniciar(com_estado_local=False)
        c.minuto()
        c.repo.indisponivel = False
        c.minuto()
        assert c.assuntos() == ["[Dogmania] Falha: cópia de segurança"]


class TestConsultarAlertas:
    def test_limite_de_eventos_e_ordem(self, c: Cenario) -> None:
        for _ in range(20):
            c.site.falhar("x")
            c.minuto(2)
            c.site.voltar()
            c.minuto()
        painel = c.consultar.executar()
        assert len(painel.eventos) == LIMITE_EVENTOS_PAINEL == 30
        datas = [e.ocorrido_em for e in painel.eventos]
        assert datas == sorted(datas, reverse=True)

    def test_banco_fora_vira_indisponivel(self, c: Cenario) -> None:
        c.repo.indisponivel = True
        with pytest.raises(ServicoIndisponivel):
            c.consultar.executar()

    def test_sem_nenhuma_verificacao(self, c: Cenario) -> None:
        painel = c.consultar.executar()
        assert (painel.estado, painel.verificado_em, painel.eventos) == (
            EstadoGeral.DESCONHECIDO,
            None,
            [],
        )
