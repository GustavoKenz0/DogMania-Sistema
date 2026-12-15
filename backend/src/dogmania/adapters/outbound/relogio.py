from datetime import UTC, datetime

from dogmania.application.ports.outbound.relogio import RelogioPort


class RelogioDoSistema(RelogioPort):
    def agora(self) -> datetime:
        return datetime.now(UTC)
