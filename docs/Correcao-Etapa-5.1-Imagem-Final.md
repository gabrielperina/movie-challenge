# Movie Challenge — Correção 5.1: imagem após concluir a partida

## Problema corrigido

Ao errar uma vez e acertar na segunda tentativa, a API informava três imagens desbloqueadas, embora apenas duas tivessem sido liberadas. A interface selecionava a terceira imagem e mostrava uma contagem inconsistente (`3 / 2`).

## Alterações

- Uma nova imagem só é desbloqueada quando a resposta está incorreta.
- Uma resposta correta encerra a partida sem avançar a imagem selecionada.
- A API calcula a quantidade de imagens desbloqueadas corretamente também ao recuperar uma partida concluída.
- A API devolve as imagens e dicas efetivamente desbloqueadas mesmo após vitória ou derrota, mantendo a tela consistente.
- Não há alteração no esquema do D1 e não é necessária migration.

## Aplicação

Copie os arquivos deste pacote para a raiz do projeto, substituindo os arquivos correspondentes:

- `src/App.tsx`
- `worker/index.ts`

Não substitua `.wrangler`, `node_modules`, migrations ou configurações do projeto.

## Teste recomendado

1. Execute `npm run typecheck:worker`.
2. Execute `npm run build`.
3. Abra uma janela anônima e inicie uma nova partida.
4. Envie `Titanic` como palpite incorreto.
5. Confira que a interface mostra a imagem `02 / 2`.
6. Envie `Matrix` como palpite correto.
7. Confira que a interface continua em `02 / 2`, mantém a imagem 2 visível e mostra vitória, pontuação e curiosidade.
8. Atualize a página e confirme que a partida concluída continua mostrando `02 / 2`.

Nenhuma migration remota ou publicação foi realizada.
