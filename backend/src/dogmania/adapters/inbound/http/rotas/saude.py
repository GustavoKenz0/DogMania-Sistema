from fastapi import APIRouter
from fastapi.responses import JSONResponse

from dogmania.adapters.inbound.http.dependencias import ContainerDep
from dogmania.adapters.inbound.http.esquemas import Prontidao, Vivo
from dogmania.application.ports.inbound.fundacao import EstadoProntidao

rotas = APIRouter(prefix="/health", tags=["saude"])


@rotas.get("/live", response_model=Vivo, summary="O serviço responde (F18)")
def vivo() -> Vivo:
    return Vivo(status="ok")


@rotas.get(
    "/ready",
    response_model=Prontidao,
    responses={503: {"model": Prontidao, "description": "Catálogo indisponível"}},
    summary="O catálogo está pronto para atender (F18)",
)
def pronto(container: ContainerDep) -> JSONResponse:
    estado = container.verificar_prontidao.executar()
    codigo = 200 if estado is EstadoProntidao.PRONTO else 503
    return JSONResponse(status_code=codigo, content={"status": estado.value})
