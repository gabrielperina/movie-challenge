# Movie Challenge — Etapa 3: API inicial do jogo

Esta etapa adiciona os primeiros endpoints reais do Worker. O banco remoto não é alterado e nenhum deploy é realizado.

## Endpoints disponíveis

### `GET /api/health`
Verifica se o Worker consegue consultar o D1.

### `GET /api/challenge/current`
Retorna o desafio ativo da data vigente em `America/Sao_Paulo`, considerando a virada diária às 08:00. A resposta contém somente a primeira pista e a primeira imagem; o título e os aliases do filme não são enviados.

Respostas importantes:
- `200`: desafio e conteúdo disponíveis.
- `404 NO_ACTIVE_CHALLENGE`: ainda não existe desafio ativo para a data.
- `503 CHALLENGE_CONTENT_INCOMPLETE`: filme sem exatamente cinco pistas e cinco imagens aprovadas.

### `POST /api/participations`
Cria ou recupera a participação anônima do navegador para o desafio ativo. A identidade temporária é mantida em cookie `HttpOnly`, `SameSite=Lax`, com validade de 30 dias. O endpoint é idempotente para a mesma sessão e desafio.

### `POST /api/guesses`
Recebe JSON no formato `{ "guess": "nome do filme" }`. O Worker normaliza acentos, caixa, espaços e pontuação, valida contra os aliases cadastrados e controla tentativas e pontuação no servidor.

A atualização da participação e o registro do palpite são enviados em lote ao D1, com atualização condicional para evitar que duas requisições simultâneas consumam a mesma tentativa.

O título só é incluído na resposta quando a participação termina (acerto ou cinco erros). Em erro sem encerramento, a API devolve a próxima pista e imagem desbloqueadas.

## Pré-requisitos de conteúdo no D1

Para que `GET /api/challenge/current` e `POST /api/participations` funcionem, deve existir:

1. Um registro em `challenges` com `status = 'active'` e `local_date` correspondente à data vigente do desafio.
2. Um filme relacionado com `validation_status = 'approved'`.
3. Exatamente cinco registros aprovados em `movie_clues`, posições de 1 a 5.
4. Exatamente cinco registros aprovados em `movie_images`, posições de 1 a 5.
5. Pelo menos um alias em `movie_aliases`, com `normalized_alias` já normalizado (minúsculo, sem acentos, espaços ou pontuação).

Ainda não existe painel administrativo nem carga inicial de filmes. Portanto, é esperado que o endpoint de desafio retorne `404` até prepararmos e cadastrarmos o primeiro conteúdo. Não cadastre dados fictícios apenas para fazer o endpoint responder.

## Segurança e limites desta etapa

- O navegador não escolhe filme, resposta correta, número de tentativas ou pontuação.
- A resposta secreta e os aliases permanecem no D1 e não são incluídos no endpoint público.
- A sessão anônima usa cookie `HttpOnly` e não depende de um ID informado pelo frontend.
- Requisições de escrita com `Origin` diferente do host da aplicação são rejeitadas.
- A API ainda não implementa login, rankings, painel administrativo, limitação avançada de requisições ou integração TMDB.

## Testes locais sugeridos

Com o Worker local em execução:

```bash
curl http://localhost:5173/api/health
curl http://localhost:5173/api/challenge/current
```

O segundo comando deve retornar `404 NO_ACTIVE_CHALLENGE` enquanto não houver um desafio aprovado e ativo no banco local. Isso é esperado nesta fase.

Para testar participação e palpites de ponta a ponta, primeiro será necessário preparar conteúdo de teste aprovado no D1 local; faremos isso em uma etapa própria, sem tocar no banco remoto.
