# Movie Challenge — Etapa 6.1: Catálogo e painel administrativo

Esta etapa prepara a fundação do catálogo sem depender do TMDB. Nenhuma chamada externa é feita e nenhum dado é importado automaticamente enquanto a classificação de uso do TMDB aguarda resposta.

## O que foi adicionado

- Migration `0003_catalog_foundation.sql`, aditiva e compatível com o desafio local Matrix.
- Tabela `catalog_import_candidates` para registrar candidatos de provedores externos futuramente.
- Tabela `catalog_audit_log` para registrar ações administrativas.
- Endpoints administrativos protegidos por `ADMIN_TOKEN`.
- Painel em `/admin` para criar rascunhos, cadastrar aliases, imagens, dicas e curiosidades, validar conteúdo e aprovar filmes.
- O token é digitado no painel e mantido somente na memória da página; não é gravado em `localStorage` nem `sessionStorage`.

## 1. Configurar o token administrativo local

Na raiz do projeto, abra o PowerShell e execute:

```powershell
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$token = [BitConverter]::ToString($bytes).Replace('-', '').ToLower()
"ADMIN_TOKEN=$token" | Set-Content .dev.vars
```

O arquivo `.dev.vars` já está ignorado pelo Git. Não o envie ao GitHub, não compartilhe o token e não o cole no chat.

O arquivo `.dev.vars.example` é apenas uma referência; não use o valor de exemplo como credencial.

## 2. Aplicar a migration local

```bash
npm run db:migrate:local
```

A migration `0003` apenas cria tabelas e índices novos. Ela não apaga nem altera o filme Matrix, partidas ou migrations anteriores.

## 3. Iniciar o projeto

```bash
npm run typecheck:worker
npm run build
npm run dev
```

Abra `http://localhost:5173/admin`, cole o token criado no passo 1 e acesse o painel.

## 4. Fluxo de cadastro

1. Crie um filme. Ele começa como `draft`.
2. Abra o filme na lista.
3. Cadastre pelo menos um alias.
4. Cadastre cinco imagens em posições 1 a 5.
5. Cadastre cinco dicas em posições 1 a 5.
6. Cadastre pelo menos uma curiosidade com título e URL HTTPS da fonte.
7. Revise cada imagem, dica e curiosidade e aprove os itens individualmente.
8. Quando houver 1 alias, 5 imagens aprovadas, 5 dicas aprovadas e 1 curiosidade aprovada, use **Aprovar filme para o catálogo**.

O endpoint de aprovação verifica esses requisitos no servidor. Itens novos começam como `pending`; criar conteúdo não o aprova automaticamente.

## 5. Endpoints administrativos

Todos exigem `Authorization: Bearer <ADMIN_TOKEN>`.

| Método | Endpoint | Uso |
|---|---|---|
| GET | `/api/admin/catalog` | Estatísticas do catálogo |
| GET | `/api/admin/movies` | Listar filmes |
| GET | `/api/admin/movies?status=draft` | Filtrar por status |
| POST | `/api/admin/movies` | Criar rascunho |
| GET | `/api/admin/movies/:id` | Consultar ficha completa |
| POST | `/api/admin/movies/:id/aliases` | Adicionar alias |
| POST | `/api/admin/movies/:id/images` | Adicionar imagem pendente |
| POST | `/api/admin/movies/:id/clues` | Adicionar dica pendente |
| POST | `/api/admin/movies/:id/facts` | Adicionar curiosidade pendente |
| POST | `/api/admin/catalog-items/validate` | Aprovar/rejeitar imagem, dica ou curiosidade |
| POST | `/api/admin/movies/:id/approve` | Aprovar filme após validações |

## 6. Cuidados importantes

- Não configure `ADMIN_TOKEN` no código do React, em `wrangler.jsonc` ou em arquivos versionados.
- Para produção, não reutilize o token local: configure um segredo próprio no ambiente publicado, somente depois de revisar a autenticação e autorizar o deploy.
- O painel não importa imagens automaticamente nem confirma direitos autorais. A pessoa administradora deve verificar origem, permissão, atribuição e adequação de cada imagem antes de aprová-la.
- O catálogo não publica um desafio automaticamente. A preparação e a publicação diária serão implementadas em etapa posterior.
- A API TMDB continua desligada até recebermos orientação sobre a categoria correta de uso.
- Não execute migrations remotas nem faça deploy nesta etapa.
