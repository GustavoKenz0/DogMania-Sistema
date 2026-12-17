# Regressão ponta a ponta em Edge, Chrome e Brave — 17/12/2026

## Como foi executada

- Suíte Playwright existente (`frontend/e2e`, 9 arquivos de fluxo + `navegador.spec.ts`), com o frontend da `main` compilado (`npm run build && npm run preview`, porta 4173). As chamadas de API são simuladas dentro dos testes (`page.route`). Por isso esta regressão cobre o comportamento das telas, não a integração com o backend real (ver `verificacao-painel-backend-real-2026-12-17.md`).
- O navegador é escolhido com `PLAYWRIGHT_NAVEGADOR=edge|chrome|brave` (`playwright.config.ts`), que usa o executável instalado. O Chromium do Playwright não é usado em nenhuma das três execuções.
- `e2e/navegador.spec.ts` prova, em cada viewport, qual navegador abriu:
  - **Edge e Chrome:** o executável é `msedge.exe` ou `chrome.exe`, e a versão informada pelo navegador corresponde à pasta de versão ao lado dele.
  - **Brave:** o executável é `brave.exe` e `navigator.brave` existe (objeto que só o Brave expõe). O Brave informa a versão do Chromium em que é baseado.
- 4 workers.

```powershell
$env:PLAYWRIGHT_NAVEGADOR = "brave"; npx playwright test --workers=4
```

## Resultados (execução final)

| Navegador | Versão (executável) | Viewport | Passou | Falhou | Pulado |
|---|---|---|---|---|---|
| Microsoft Edge | 159.0.4402.55 (`msedge.exe`) | celular Pixel 7, 412×839, toque | 65 | 0 | 4 |
| Microsoft Edge | 159.0.4402.55 | tablet 820×1180, toque | 65 | 0 | 4 |
| Microsoft Edge | 159.0.4402.55 | computador 1280×720 | 69 | 0 | 0 |
| Google Chrome | 159.0.8154.59 (`chrome.exe`) | celular Pixel 7, 412×839, toque | 65 | 0 | 4 |
| Google Chrome | 159.0.8154.59 | tablet 820×1180, toque | 65 | 0 | 4 |
| Google Chrome | 159.0.8154.59 | computador 1280×720 | 69 | 0 | 0 |
| Brave | 1.101.66 (Chromium 159.0.8154.107, `brave.exe`) | celular Pixel 7, 412×839, toque | 65 | 0 | 4 |
| Brave | 1.101.66 | tablet 820×1180, toque | 65 | 0 | 4 |
| Brave | 1.101.66 | computador 1280×720 | 69 | 0 | 0 |

Os 4 pulados em celular e tablet são testes só de teclado ou mouse, que não se aplicam a toque:
- atalho de teclado leva ao conteúdo;
- menu de categorias pelo teclado;
- menu de categorias pelo ponteiro;
- link do rodapé pelo teclado.

Os quatro rodam no computador.

## Falhas encontradas

| Falha | Navegadores | Causa | Tratamento |
|---|---|---|---|
| `fundacao.spec.ts` "atalho de teclado leva ao conteúdo" (computador): o foco não ia para "Pular para o conteúdo" | Chrome e Edge (antes também visto no Edge), cerca de 2–5 em 100 cargas | O React desenha a página depois do evento `load`. Em algumas cargas o Tab chegava com `#raiz` ainda vazio (0 links), e o foco ficava no `body`. O atalho em si funciona. | O teste passou a esperar a página aparecer (`banner` visível) antes do Tab. As asserções são as mesmas (foco no atalho e atalho visível). Resultado: 100/100 no Chrome, contra 98/100 antes. |
| 116 falhas `net::ERR_CONNECTION_REFUSED` numa execução do Edge | Edge | O servidor de prévia iniciado à mão caiu no meio da execução (código 9). É falha do ambiente, não de fluxo. | Repetido com o servidor gerenciado pelo próprio Playwright: 199 passaram, 0 falharam. |

Nenhum teste foi removido nem teve asserção afrouxada.
