# Movie Challenge — Technical Architecture

**Versão:** 1.0  
**Data:** 8 de novembro de 2026  
**Status:** Proposta técnica inicial para revisão  
**Documento relacionado:** `docs/MovieChallenge-Blueprint-v1.2.md`  
**Restrição obrigatória:** orçamento máximo planejado de R$ 0,00

---

## 1. Objetivo e princípios

Este documento complementa o Product Blueprint. O Blueprint define o produto e suas regras; este documento descreve a arquitetura técnica proposta. As escolhas aqui descritas ainda precisam ser validadas antes da implementação.

Princípios:
- Orçamento planejado de R$ 0,00, sem serviços pagos obrigatórios.
- Separação entre interface, regras de negócio e persistência.
- Resposta correta e pontuação controladas pelo servidor.
- Preparação antecipada dos desafios; publicação sem dependência de chamadas externas.
- Baixo consumo de requisições e consultas.
- Segurança, privacidade e simplicidade operacional.
- Verificação dos limites e termos gratuitos antes de cada integração.

## 2. Visão geral da arquitetura

| Componente | Tecnologia proposta | Responsabilidade |
|---|---|---|
| Interface | React + TypeScript + Vite | Exibir o jogo e coletar interações |
| API e regras | Cloudflare Workers | Validar ações, controlar o jogo e expor endpoints |
| Banco de dados | Cloudflare D1 | Persistir usuários, filmes, desafios e resultados |
| Agendamento | Cloudflare Cron Triggers | Ativar o desafio diário às 08:00 |
| Dados cinematográficos | TMDB | Descoberta e metadados |
| Imagens | Fonte permitida a definir | Fornecer cenas aprovadas |
| Conteúdo | Preparação antecipada com ferramentas gratuitas e validação | Criar pistas e curiosidades sem IA paga em tempo real |

As tecnologias são propostas, não decisões definitivas. Antes da implementação, confirmar limites atuais, termos de uso, exigência de cartão e adequação dos planos gratuitos.

### 2.1 Diagrama lógico

```mermaid
flowchart TD
    Player[Jogador / Navegador] --> Frontend[React + TypeScript]
    Frontend -->|HTTPS / JSON| API[Cloudflare Worker - API]
    API --> DB[(Cloudflare D1)]
    Cron[Agendamento diário] -->|Ativa às 08:00| API
    TMDB[TMDB - dados e descoberta] --> Catalog[Preparação do catálogo]
    Catalog -->|Conteúdo validado| DB
    Admin[Administração protegida] --> API
```

### 2.2 Fluxo de uma tentativa

```mermaid
sequenceDiagram
    participant P as Jogador
    participant UI as React
    participant API as Worker
    participant DB as D1
    P->>UI: Envia palpite
    UI->>API: POST /guesses
    API->>DB: Busca participação e resposta
    DB-->>API: Estado e resposta armazenada
    API->>API: Normaliza e valida
    API->>DB: Registra tentativa e resultado
    DB-->>API: Confirma persistência
    API-->>UI: Resultado e próxima pista liberada
```

O navegador nunca recebe a resposta correta antes do encerramento. Endpoints públicos não devem retornar campos internos ou respostas secretas.

## 3. Responsabilidades por camada

### 3.1 Front-end

- Exibir desafio atual, imagens e pistas desbloqueadas.
- Enviar palpites para a API.
- Exibir retorno do servidor.
- Permitir navegação entre pistas já desbloqueadas.
- Mostrar resultado, pontuação, curiosidade, arquivo e rankings.
- Manter apenas estado visual temporário.

O front-end não escolhe o filme oficial, não valida respostas, não é autoridade de pontuação e não define o horário competitivo.

### 3.2 Back-end — Worker

- Expor endpoints HTTPS.
- Identificar desafio atual usando horário do servidor.
- Identificar usuário ou sessão anônima.
- Validar respostas e tentativas.
- Liberar pistas e calcular pontuação.
- Impedir pontuação duplicada.
- Servir arquivo, histórico, perfil e rankings.
- Aplicar autenticação, autorização e validação.
- Proteger rotas administrativas.

### 3.3 Banco — D1

- Persistir catálogo e conteúdo validado.
- Registrar desafios e janelas competitivas.
- Armazenar participações e palpites.
- Preservar resultados originais.
- Permitir consultas de ranking e estatísticas.

## 4. Modelo inicial do banco de dados

O modelo é conceitual. Tipos SQL, índices, constraints e migrações serão definidos na implementação.

| Tabela | Finalidade |
|---|---|
| `users` | Contas registradas |
| `guest_sessions` | Identidade de visitantes sem conta |
| `movies` | Cadastro de filmes |
| `movie_aliases` | Títulos alternativos e respostas aceitas |
| `movie_images` | Até cinco imagens aprovadas por filme |
| `movie_clues` | Cinco pistas progressivas por filme |
| `movie_facts` | Curiosidades verificadas e suas fontes |
| `challenges` | Desafios publicados por data |
| `challenge_participations` | Participação e resultado de cada jogador |
| `challenge_guesses` | Histórico de respostas enviadas |

### 4.1 Campos principais sugeridos

**users**
- `id`, `username`, `email` (se necessário), `auth_provider`, `created_at`, `status`.
- Nunca armazenar senhas em texto puro. Preferir avaliar autenticação gerenciada ou um fluxo seguro sem custo obrigatório.

**guest_sessions**
- `id` aleatório, `created_at`, `last_seen_at`, `expires_at`, `claimed_by_user_id`.
- Cookies, tokens, expiração e associação à conta ainda serão definidos. Não usar fingerprinting invasivo.

**movies**
- `id`, `tmdb_id`, `original_title`, `display_title`, `release_year`, `overview`, `director`, `difficulty`, `popularity_score`, `validation_status`, timestamps.

**movie_aliases**
- `id`, `movie_id`, `alias`, `normalized_alias`, `locale`, `is_primary`.
- Aliases revisados; normalização de caixa, acentos, espaços e pontuação. Evitar aproximação irrestrita.

**movie_images**
- `id`, `movie_id`, `image_reference`, `source_name`, `source_asset_id`, `attribution_text`, `position` (1–5), `validation_status`.
- Só usar URLs se os termos permitirem a exibição. Não assumir que imagens da API podem ser copiadas para R2 ou redistribuídas.

**movie_clues**
- `id`, `movie_id`, `position` (1–5), `clue_text`, `source_notes`, `validation_status`.
- Pistas aprovadas permanecem consistentes para todos os jogadores.

**movie_facts**
- `id`, `movie_id`, `fact_text`, `source_title`, `source_url`, `validation_status`.
- Curiosidade com fonte verificável, aprovada antes da publicação.

**challenges**
- `id`, `movie_id`, `scheduled_for_utc`, `local_date`, `timezone`, `status`, `published_at`, `created_at`.

**challenge_participations**
- `id`, `challenge_id`, `user_id` ou `guest_session_id`, `attempts_used`, `score`, `status`, `completed_at`, `first_result_at`, timestamps.
- Constraint de unicidade para impedir mais de uma participação competitiva por identidade e desafio.

**challenge_guesses**
- `id`, `participation_id`, `guess_text`, `normalized_guess`, `is_correct`, `attempt_number`, `created_at`.

Futuras tabelas: `achievements`, `user_achievements`, `admin_audit_logs`, `catalog_jobs` e, se necessário, `ranking_snapshots`.

### 4.2 Relacionamentos

- Um filme possui aliases, imagens, pistas e curiosidades.
- Um filme pode aparecer em vários desafios ao longo do tempo.
- Um desafio aponta para um filme e possui várias participações.
- Uma participação pertence a um usuário ou a uma sessão anônima.
- Uma participação possui até cinco palpites.
- Uma participação competitiva só pode ser concluída uma vez.

```mermaid
erDiagram
    MOVIES ||--o{ MOVIE_ALIASES : has
    MOVIES ||--o{ MOVIE_IMAGES : has
    MOVIES ||--o{ MOVIE_CLUES : has
    MOVIES ||--o{ MOVIE_FACTS : has
    MOVIES ||--o{ CHALLENGES : appears_in
    CHALLENGES ||--o{ CHALLENGE_PARTICIPATIONS : receives
    USERS ||--o{ CHALLENGE_PARTICIPATIONS : plays
    GUEST_SESSIONS ||--o{ CHALLENGE_PARTICIPATIONS : plays
    CHALLENGE_PARTICIPATIONS ||--o{ CHALLENGE_GUESSES : contains
```

## 5. Contrato inicial da API

Os nomes e payloads são uma proposta a confirmar antes de implementar.

| Método | Endpoint | Finalidade |
|---|---|---|
| `GET` | `/api/health` | Verificar disponibilidade |
| `GET` | `/api/challenges/current` | Desafio atual sem resposta |
| `GET` | `/api/challenges/:id` | Informações públicas de um desafio |
| `POST` | `/api/challenges/:id/participation` | Criar/recuperar participação |
| `POST` | `/api/participations/:id/guesses` | Enviar palpite |
| `GET` | `/api/participations/:id` | Consultar participação |
| `GET` | `/api/archive` | Listar desafios anteriores |
| `GET` | `/api/leaderboards/current` | Ranking atual |
| `GET` | `/api/leaderboards/weekly` | Ranking semanal |
| `GET` | `/api/leaderboards/monthly` | Ranking mensal |
| `GET` | `/api/leaderboards/general` | Ranking geral |

Rotas futuras de conta: `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/me` e `/api/me/history`.

Rotas administrativas futuras exigirão autenticação e autorização explícitas. Esconder uma URL não é proteção.

## 6. Segurança da resposta e pontuação

### 6.1 Resposta correta

- Resposta e aliases ficam no banco e no servidor.
- Endpoints públicos nunca retornam a resposta secreta antes do encerramento.
- O cliente recebe apenas pistas e imagens desbloqueadas.
- A resposta é revelada após vitória ou derrota.
- Não colocar resposta em JavaScript público, HTML, source maps, atributos ocultos ou payload inicial.

### 6.2 Validação de palpite

O Worker deverá:
1. Confirmar que o desafio está na janela competitiva.
2. Identificar usuário ou visitante.
3. Recuperar a participação.
4. Verificar se ainda há tentativas e se não foi concluída.
5. Normalizar o palpite no servidor.
6. Comparar com aliases aprovados.
7. Registrar a tentativa de forma consistente.
8. Se correto, atribuir 100, 80, 60, 40 ou 20 pontos conforme a tentativa.
9. Se incorreto, liberar a próxima pista; após a quinta falha, encerrar com zero.
10. Retornar o estado atualizado sem revelar a resposta antes do encerramento.

A operação deve ser transacional ou usar estratégia equivalente para impedir requisições simultâneas de consumirem tentativas incorretamente ou duplicarem pontos.

### 6.3 Integridade e abuso

- Requisições repetidas não duplicam pontuação.
- Validar tamanho e formato das entradas.
- Aplicar rate limiting proporcional ao uso.
- Evitar logs com tokens e dados pessoais.
- Considerar bots e múltiplas contas sem bloquear usuários legítimos.

## 7. Publicação diária e fuso horário

### 7.1 Regra oficial

- Um desafio competitivo por dia.
- Publicação às 08:00 em `America/Sao_Paulo`.
- Às 08:00 do dia seguinte, o desafio anterior passa ao arquivo e o novo passa a ser competitivo.
- O arquivo permanece disponível para prática sem pontos competitivos.

### 7.2 Agendamento proposto

Cloudflare Cron Triggers usam UTC. 08:00 em Brasília (UTC-3) corresponde a 11:00 UTC. Agendamento proposto: `0 11 * * *`.

O Worker deverá:
- Calcular a data local oficial com `America/Sao_Paulo`.
- Localizar desafio previamente preparado.
- Ativar exatamente um desafio e arquivar o anterior.
- Ser idempotente: reexecução não duplica desafios nem ativa dois simultaneamente.
- Registrar sucesso ou falha.
- Manter reserva de desafios aprovados.

A expressão e a conversão de fuso devem ser testadas no ambiente real. A regra de negócio deve continuar correta se o job atrasar ou for reexecutado.

### 7.3 Contingência

Se não houver desafio preparado:
- Não selecionar filme incompleto ou não validado.
- Registrar falha.
- Definir se o sistema mantém o desafio anterior apenas em prática ou utiliza reserva aprovada.
- Nunca conceder pontos em desafio improvisado.

A política exata de contingência permanece pendente.

## 8. Catálogo, TMDB, imagens e conteúdo

TMDB é a fonte principal proposta para descoberta e metadados. A integração deverá respeitar termos, atribuição e limites atuais. A chave fica em segredo no Worker, nunca no front-end.

Antes de escolher entrega direta, proxy ou armazenamento:
- Verificar termos para cada tipo de imagem.
- Confirmar atribuição, cache, hotlink e armazenamento permitidos.
- Não assumir autorização de redistribuição.
- Priorizar cenas horizontais, distintas e adequadas.
- Rejeitar filme sem cinco imagens válidas.

Não adotar R2 para copiar imagens até resolver os direitos. Armazenamento gratuito não substitui autorização de uso.

Pistas e curiosidades serão preparadas antecipadamente com ferramentas gratuitas e validação humana. Não depender de IA paga ou geração em tempo real.

## 9. Identidade e autenticação

A participação sem conta é requisito do produto. O método técnico está pendente.

Opções:
- Sessão anônima com identificador aleatório seguro e cookie protegido.
- Cadastro opcional com provedor gratuito adequado.
- Associação do progresso anônimo à conta após cadastro, com regras para conflitos.

Critérios: custo zero, segurança adequada, compatibilidade com Workers, baixa complexidade e política de expiração/recuperação. Não usar fingerprinting invasivo. A inclusão de visitantes nos rankings ainda será definida.

## 10. Orçamento zero

**Orçamento máximo planejado: R$ 0,00.**

- Não comprar domínio próprio; usar subdomínio gratuito.
- Não contratar hospedagem, servidor, banco ou armazenamento.
- Não depender de IA paga.
- Não habilitar cobrança automática.
- Monitorar franquias de Workers, D1, tráfego, imagens e APIs.
- Verificar se o plano exige cartão ou upgrade para os recursos necessários.
- Se o limite for atingido, reduzir consumo ou adaptar/substituir antes de qualquer gasto.
- Rever limites e termos periodicamente.

Planos gratuitos podem mudar, impor limites ou deixar de atender. A arquitetura deve minimizar dependências e permitir substituições.

## 11. Observabilidade, backup e manutenção

- Endpoint de saúde sem expor informações internas.
- Registrar erros e falhas de agendamento.
- Monitorar consumo das franquias.
- Documentar exportação e backup do D1.
- Testar restauração antes de depender do backup.
- Manter migrações SQL versionadas.
- Não guardar segredos no Git.
- Documentar variáveis e processo de implantação.
- Separar ambiente local e publicado.

## 12. Organização de código proposta

A estrutura abaixo é uma direção futura, não uma instrução para reorganizar agora.

```text
movie-challenge/
├── docs/
│   ├── MovieChallenge-Blueprint-v1.2.md
│   └── MovieChallenge-Technical-Architecture-v1.0.md
├── public/
├── src/
│   ├── components/
│   ├── pages/
│   ├── services/
│   ├── hooks/
│   ├── types/
│   └── utils/
├── worker/
│   ├── src/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── repositories/
│   │   ├── middleware/
│   │   └── index.ts
│   ├── migrations/
│   └── wrangler.toml ou wrangler.jsonc
├── package.json
└── vite.config.ts
```

A estrutura definitiva será decidida após verificar compatibilidade com a versão atual do Vite, o plugin Cloudflare e o fluxo de deploy. Não duplicar configurações nem criar Workers desnecessários.

## 13. Plano de implementação

**Etapa 0 — Validação**
- Confirmar compatibilidade das ferramentas.
- Verificar limites e termos dos planos gratuitos.
- Confirmar ausência de cobrança automática.
- Preparar ambiente local.

**Etapa 1 — Worker mínimo**
- Criar Worker.
- Implementar `/api/health`.
- Configurar ambiente local.
- Validar localmente antes de publicar.

**Etapa 2 — D1**
- Criar banco local e remoto.
- Criar tabelas, índices e migrações.
- Inserir dados de teste.

**Etapa 3 — Desafio atual**
- Cadastrar conteúdo de teste.
- Criar desafio diário.
- Implementar endpoint sem resposta secreta.
- Validar fuso e estado competitivo.

**Etapa 4 — Participação e palpites**
- Criar sessão de visitante.
- Registrar tentativas.
- Validar respostas no servidor.
- Calcular pontuação.
- Testar concorrência e duplicidade.

**Etapa 5 — Arquivo e rankings**
- Listar desafios anteriores.
- Implementar prática sem pontos competitivos.
- Implementar rankings conforme regras aprovadas.

**Etapa 6 — Integrações**
- Integrar TMDB.
- Definir imagens permitidas.
- Automatizar preparação do catálogo.
- Configurar Cron Trigger e contingência.

**Etapa 7 — Contas e painel**
- Definir autenticação.
- Implementar perfil e histórico.
- Criar painel protegido.
- Implementar revisão de conteúdo.

## 14. Decisões técnicas pendentes

1. Organização final do Worker e integração com Vite.
2. Autenticação e sessões anônimas.
3. Participação de visitantes nos rankings.
4. Associação do progresso anônimo à conta.
5. Entrega e armazenamento legal/técnico das imagens.
6. Contingência sem desafio preparado.
7. Rate limiting e prevenção de abuso.
8. Backup e restauração.
9. Alertas de falha usando ferramentas gratuitas.
10. Verificação final dos limites e termos no momento da implantação.

## 15. Critérios de aceite do primeiro back-end

- API responde em `/api/health`.
- D1 aceita migrações e consultas.
- Desafio atual é obtido sem resposta secreta.
- Sessão cria uma participação.
- Palpites são validados no servidor.
- Tentativas e pistas seguem as regras.
- Pontuação correta e não duplicável.
- Desafio encerrado não aceita novas tentativas competitivas.
- Desafio anterior funciona em modo prática.
- Horário é validado com `America/Sao_Paulo`.
- Consumo permanece dentro das franquias gratuitas verificadas.

## 16. Governança

- Product Blueprint é a fonte de verdade das regras do produto.
- Este documento registra decisões técnicas aprovadas.
- Propostas permanecem identificadas até aprovação.
- Mudanças nas regras do produto devem ser refletidas primeiro no Blueprint.
- Migrações, configurações e código serão versionados.
- Nenhuma implementação pode introduzir serviço pago obrigatório.
- O desenvolvimento será incremental: preparar arquivos, testar localmente, validar e avançar.

| Versão | Data | Descrição |
|---|---|---|
| 1.0 | 08/11/2026 | Primeira proposta de arquitetura técnica |
