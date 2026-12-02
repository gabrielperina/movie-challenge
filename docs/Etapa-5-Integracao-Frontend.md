# Movie Challenge — Etapa 5: integração do frontend

## O que mudou

- A tela React agora consulta `GET /api/challenge/current`.
- A interface recupera a participação existente com `GET /api/participation`; se ainda não existir, cria uma com `POST /api/participation`.
- O envio do palpite usa `POST /api/guess`.
- Tentativas, pontuação, estado da partida, imagens e dicas são alimentados pela API.
- A interface exibe as imagens retornadas pelo backend e mantém a navegação apenas entre imagens desbloqueadas.
- A participação e o histórico de palpites são recuperados após atualizar a página.
- O backend passou a devolver o histórico de palpites e, somente após o encerramento, a resposta e a curiosidade.

## Arquivos incluídos

- `src/App.tsx`
- `src/styles.css`
- `worker/index.ts`

## Como aplicar

1. Faça uma cópia de segurança da pasta atual do projeto.
2. Extraia este ZIP.
3. Copie a pasta `movie-challenge` para a raiz do projeto, mesclando as pastas e substituindo somente os arquivos solicitados.
4. Não substitua nem apague `node_modules`, `.wrangler`, `wrangler.jsonc`, `migrations` ou `package-lock.json`.

## Testes locais

Não há migration nova nesta etapa. Não execute `db:migrate:remote` e não faça deploy.

Com o terminal na raiz do projeto:

```bash
npm run typecheck:worker
npm run build
npm run dev
```

Abra `http://localhost:5173/`. O desafio deve carregar automaticamente e criar/recuperar sua participação. Envie `Titanic` para testar uma resposta incorreta; depois de atualizar a página, as tentativas e o histórico devem continuar visíveis.

Para testar a vitória, use uma janela anônima nova (ou limpe os cookies do localhost), inicie uma nova participação e responda `Matrix`.

## Observações

- As imagens atuais são ilustrações SVG temporárias do projeto, não cenas oficiais do filme.
- O endpoint `GET /api/challenge/current` não deve revelar o título secreto.
- A resposta e a curiosidade só são devolvidas pelo servidor depois de `won` ou `lost`.
- O Worker do portfólio não foi alterado.
