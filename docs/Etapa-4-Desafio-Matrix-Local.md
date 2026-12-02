# Etapa 4 — Primeiro desafio de teste: Matrix

Esta etapa adiciona um conjunto de dados local para testar o fluxo completo da API. O conteúdo não é uma publicação oficial.

## O que foi adicionado

- Migration `0002_matrix_local_test.sql` com Matrix, aliases, cinco dicas, cinco ilustrações temporárias, uma curiosidade e um desafio ativo de teste.
- `POST /api/participation`: cria ou recupera uma participação anônima, identificada por cookie HttpOnly.
- `GET /api/participation`: recupera o estado da participação atual.
- `POST /api/guess`: valida a resposta no servidor, registra a tentativa e calcula a pontuação.
- `GET /api/challenge/current`: continua entregando apenas a primeira dica e a primeira imagem antes de iniciar a partida.

## Importante sobre as imagens

As cinco imagens em `public/test-images/` são ilustrações originais temporárias para testar a progressão visual. Elas **não são cenas nem imagens oficiais de Matrix**. Serão substituídas por imagens adequadas após definirmos a fonte e validarmos os direitos de uso.

## Aplicar localmente

Na raiz do projeto:

```bash
npm run db:migrate:local
npm run typecheck:worker
npm run build
npm run dev
```

Não execute `db:migrate:remote` e não faça deploy.

## Teste manual no navegador

1. Abra `http://localhost:5173/api/challenge/current` — deve retornar o desafio e apenas a primeira dica/imagem.
2. Abra `http://localhost:5173/api/participation` com método POST usando uma ferramenta REST ou o console do navegador. O servidor cria a participação e define um cookie `mc_guest`.
3. Envie `POST /api/guess` com JSON `{"guess":"Matrix"}`. A resposta deve ser correta, marcar `won`, registrar 100 pontos e revelar o título e a curiosidade.

Para testar as cinco tentativas, use uma janela anônima nova e envie quatro respostas incorretas antes da correta (ou cinco incorretas para testar derrota). O cookie mantém a mesma participação; uma participação concluída não pode ser reiniciada para o mesmo desafio.

## Rotas

| Método | Rota | Função |
|---|---|---|
| GET | `/api/challenge/current` | Desafio atual, primeira dica e imagem |
| POST | `/api/participation` | Inicia/recupera participação |
| GET | `/api/participation` | Consulta o progresso |
| POST | `/api/guess` | Registra e valida um palpite |
| GET | `/api/health` | Saúde da API e conexão D1 |

## Pontuação

| Tentativa correta | Pontos |
|---:|---:|
| 1ª | 100 |
| 2ª | 80 |
| 3ª | 60 |
| 4ª | 40 |
| 5ª | 20 |

O título do filme não é enviado nos endpoints de desafio/participação antes do fim da partida.
