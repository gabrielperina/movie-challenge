# Movie Challenge

Jogo diário de adivinhação de filmes, desenvolvido com React, TypeScript, Vite, Cloudflare Workers e Cloudflare D1.

O objetivo é apresentar desafios cinematográficos diários, nos quais os jogadores precisam descobrir o filme utilizando imagens e pistas desbloqueadas progressivamente.

## Funcionalidades

### Experiência do jogador

- Desafio diário com até cinco tentativas.
- Cada resposta incorreta desbloqueia uma nova imagem e uma nova pista.
- Possibilidade de navegar entre as imagens já desbloqueadas.
- Navegar pelas imagens não consome tentativas.
- A pista acompanha a imagem selecionada.
- Pontuação conforme a tentativa em que o jogador acerta:
    - 1ª tentativa: 100 pontos.
    - 2ª tentativa: 80 pontos.
    - 3ª tentativa: 60 pontos.
    - 4ª tentativa: 40 pontos.
    - 5ª tentativa: 20 pontos.
- Histórico de desafios anteriores.
- Registro das participações dos jogadores.

### Painel administrativo

- Gerenciamento do catálogo de filmes.
- Cadastro e gerenciamento de aliases, imagens, pistas e curiosidades.
- Aprovação de conteúdos antes de serem utilizados nos desafios.
- Pesquisa e descoberta de filmes utilizando a API do TMDB.
- Revisão e importação de candidatos para o catálogo.
- Publicação manual do desafio diário.

### Publicação diária

A publicação dos desafios é controlada pelo backend, utilizando um Cron Trigger do Cloudflare Workers.

- Horário programado: 08:00, horário de Brasília (`America/Sao_Paulo`).
- Seleção automática de filmes aprovados e com conteúdo completo.
- Priorização de filmes que ainda não foram utilizados.
- Rotação dos filmes quando o catálogo disponível é esgotado.
- Proteção contra publicações duplicadas.
- Registro de auditoria das publicações.
- Validação da data local para impedir que desafios antigos sejam utilizados como desafios do dia.

## Tecnologias

| Tecnologia | Utilização |
|---|---|
| React | Interface do usuário |
| TypeScript | Tipagem e segurança do código |
| Vite | Desenvolvimento e build |
| Cloudflare Workers | Backend e API |
| Cloudflare D1 | Banco de dados SQLite |
| TMDB API | Pesquisa e descoberta de filmes |
| Wrangler | Desenvolvimento e gerenciamento do Worker |

## Arquitetura do projeto

```text
movie-challenge/
├── docs/
├── migrations/
├── public/
├── scripts/
│   └── seeds/
│       └── local/
├── src/
│   ├── AdminPanel.tsx
│   ├── App.tsx
│   ├── data.ts
│   ├── game.ts
│   ├── main.tsx
│   └── styles.css
├── worker/
│   └── index.ts
├── .gitignore
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
└── wrangler.jsonc
```

### Responsabilidades

- `src/`: interface do jogo, painel administrativo, estilos e funcionalidades do frontend.
- `worker/`: API, regras do jogo, autenticação administrativa, integração com TMDB e publicação diária.
- `migrations/`: migrações responsáveis pela estrutura do banco D1.
- `scripts/seeds/local/`: dados de teste utilizados no ambiente local.
- `docs/`: documentação técnica e histórico das etapas do projeto.
- `wrangler.jsonc`: configuração do Cloudflare Worker, D1, assets e Cron Trigger.

## Requisitos

- Node.js versão LTS.
- npm.
- Conta Cloudflare para utilização dos recursos remotos.
- Token de leitura da API do TMDB para utilizar as funcionalidades de pesquisa e descoberta de filmes.

## Como executar localmente

### 1. Instalar dependências

Na raiz do projeto, execute:

```bash
npm install
```

### 2. Configurar variáveis de ambiente

Crie um arquivo `.dev.vars` na raiz do projeto:

```env
ADMIN_TOKEN=seu_token_administrativo
TMDB_READ_ACCESS_TOKEN=seu_token_de_leitura_tmdb
```

O `ADMIN_TOKEN` deve ser uma chave aleatória forte, com pelo menos 24 caracteres.

O `TMDB_READ_ACCESS_TOKEN` corresponde ao token de leitura disponibilizado pelo TMDB.

**Importante:** não compartilhe esse arquivo e não o envie para o Git. Ele contém credenciais privadas e já está contemplado no `.gitignore`.

### 3. Executar o projeto

```bash
npm run dev
```

O Vite iniciará o ambiente de desenvolvimento e exibirá o endereço local para acesso à aplicação.

### 4. Validar o backend

Com o servidor iniciado, acesse:

```text
/api/health
```

O endpoint retorna informações sobre a disponibilidade da API e a conexão com o banco de dados.

### 5. Validar tipos e build

Execute:

```bash
npm run typecheck:worker
npm run build
```

O primeiro comando verifica os tipos do Worker. O segundo gera o build de produção.

## Banco de dados D1

O projeto utiliza Cloudflare D1 como banco de dados.

O binding configurado no Worker é:

```text
DB
```

As migrações ficam armazenadas na pasta `migrations/` e são responsáveis pela criação e evolução da estrutura do banco.

### Aplicar migrações localmente

```bash
npm run db:migrate:local
```

### Consultar o histórico de migrações

```bash
npm run db:migrations:list
```

Os comandos com `--local` trabalham com o banco de desenvolvimento local.

**Atenção:** não execute migrações remotas sem revisar previamente o impacto e confirmar a necessidade da alteração.

## Segurança

- O token administrativo é mantido no ambiente do Worker.
- As rotas administrativas exigem autenticação por Bearer Token.
- O frontend não persiste o token administrativo no armazenamento local do navegador.
- O token de acesso do TMDB é utilizado exclusivamente no backend.
- Os endpoints administrativos são separados dos endpoints públicos do jogo.
- Respostas da API utilizam cabeçalhos de controle de cache apropriados.

## Publicação na Cloudflare

O projeto está publicado no Cloudflare Workers:

- **Aplicação:** https://movie-challenge.gabrielperina.workers.dev
- **Backend:** Cloudflare Workers.
- **Banco de dados:** Cloudflare D1 (`movie-challenge-db`).
- **Frontend:** Cloudflare Assets, servido pelo Worker.
- **Publicação diária:** Cron Trigger do Worker.

O agendamento configurado é:

```text
0 11 * * *
```

Esse horário corresponde às 08:00 no horário de Brasília (`America/Sao_Paulo`, UTC-3).

### Publicar uma nova versão

Após configurar as credenciais e validar as alterações localmente, gere o build e publique o Worker:

```bash
npm run build
npx wrangler deploy
```

### Aplicar migrações no banco remoto

Revise as migrações antes de aplicá-las ao banco de produção. Quando necessário, execute:

```bash
npm run db:migrate:remote
```

**Atenção:** migrações remotas alteram o banco de produção. Confirme o ambiente e revise o conteúdo das migrações antes de executá-las.

## Documentação adicional

Consulte a pasta `docs/` para encontrar o blueprint, a arquitetura técnica e os registros das etapas de desenvolvimento do Movie Challenge.