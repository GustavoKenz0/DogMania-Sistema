"""Portas de saída (driven). Congeladas no Lote 0; mudanças só por ADR (ADR-001, ADR-002).

| Porta                       | Adaptador real entregue em |
| --------------------------- | -------------------------- |
| RelogioPort                 | Lote 0                     |
| CategoriaRepositoryPort     | Lote 0                     |
| AuditoriaPort               | Lote 0 (registrar)         |
| ProdutoRepositoryPort       | Lote 0 (CRUD básico)       |
| UnitOfWorkPort              | Lote 0                     |
| CatalogoPublicoPort         | Lote 1B                    |
| SessaoAdminPort             | Lote 1A                    |
| ConsultaProdutosAdminPort   | Lote 2A                    |
| ArmazenamentoImagemPort     | Lote 2B                    |
| ConsultaAuditoriaPort       | Lote 2C                    |
| NotificadorEmailPort        | Lote 1A / Lote 3           |

Todas têm adaptador em memória em ``dogmania.adapters.outbound.memoria``.
"""
