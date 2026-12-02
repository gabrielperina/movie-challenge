# Etapa 8.0.1 — Publicação diária automática

Esta atualização implementa a primeira camada de automação do Movie Challenge.

## O que o Worker faz

- Executa a rotina diária por Cloudflare Cron às 08:00 de `America/Sao_Paulo` (11:00 UTC).
- Se já existe um desafio ativo para a data local de hoje, encerra sem alterações (idempotência).
- Se ainda não existe desafio agendado para hoje, escolhe um filme aprovado e completo do catálogo e cria o desafio do dia.
- Prioriza filmes que nunca foram usados em desafios; quando o catálogo preparado se esgota, faz rodízio pelo filme utilizado há mais tempo.
- Só considera filmes aprovados com pelo menos 1 alias, 5 imagens aprovadas, 5 pistas aprovadas e 1 curiosidade aprovada.
- Arquiva o desafio ativo de uma data anterior e ativa o desafio de hoje em uma transação D1.
- Registra a publicação em `catalog_audit_log`.
- Se não houver conteúdo aprovado, não publica um desafio incompleto.
- A API pública só considera competitivo um desafio `active` com a data local de hoje e o fuso `America/Sao_Paulo`. Um desafio antigo não continua concedendo pontos se o Cron falhar.

## Teste manual local

1. Configure `ADMIN_TOKEN` no arquivo local `.dev.vars` (não compartilhe esse arquivo).
2. Inicie o projeto normalmente com `npm run dev`.
3. Em PowerShell, execute usando o mesmo token configurado localmente:

```powershell
$headers = @{ Authorization = "Bearer SEU_ADMIN_TOKEN" }
Invoke-RestMethod -Method Post -Uri "http://localhost:8787/api/admin/challenges/publish-daily" -Headers $headers
```

A rota é administrativa e exige o token. Respostas esperadas:

- `published`: desafio criado/ativado.
- `already_published`: rotina executada novamente; nada duplicado.
- `catalog_not_ready`: ainda não há filme aprovado com todos os requisitos.
- `publication_conflict`: alteração concorrente; a rotina pode ser executada novamente com segurança.

## Deploy

O Cron Trigger passa a valer na Cloudflare após publicar a nova configuração do Worker. Não foi feito deploy remoto nesta etapa. Antes do lançamento, confirme o horário e faça um teste controlado no ambiente remoto.

## Escopo

Não adiciona migrations e não altera a interface, participações, tentativas ou pontuação. A descoberta/importação automática de novos filmes pelo TMDB e a curadoria automática de imagens ficam para a próxima fase; esta rotina usa apenas o catálogo previamente aprovado.
