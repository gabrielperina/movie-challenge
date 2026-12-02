# Etapa 6.2 — Pesquisa TMDB e importação controlada

## O que foi adicionado

- Pesquisa de filmes TMDB v3 no painel administrativo.
- Credencial Bearer acessada exclusivamente pelo Worker via `TMDB_READ_ACCESS_TOKEN`.
- Resultados limitados a 20 por página; busca em português (`pt-BR`) e sem conteúdo adulto.
- Salvamento de resultados em `catalog_import_candidates`, sem duplicar o mesmo `provider + external_id`.
- Lista de candidatos pendentes e ação explícita para criar um filme como `draft`.
- Importação preenche `tmdb_id`, título original, título exibido, ano, sinopse e popularidade, e cria alias primário.
- Auditoria das ações de salvar/importar.
- Nenhum filme é aprovado automaticamente; imagens, dicas e curiosidades continuam exigindo revisão manual.

## Configuração local

1. Não compartilhe nem versione `.dev.vars`.
2. Se ainda não possui credencial, solicite a API Read Access Token nas configurações de API da TMDB e aceite os termos aplicáveis.
3. Adicione ao `.dev.vars`:

```env
TMDB_READ_ACCESS_TOKEN=COLOQUE_SEU_READ_ACCESS_TOKEN_AQUI
```

4. Reinicie `npm run dev`.
5. Entre em `/admin`, autentique com o `ADMIN_TOKEN`, pesquise um filme e clique em **Salvar candidato**.
6. Em Candidatos pendentes, clique em **Criar rascunho**. O filme aparecerá na lista de filmes cadastrados.

## Cuidados

- A TMDB é fonte de metadados e pôsteres de prévia. Pôsteres não são importados para `movie_images`; o projeto continua exigindo cinco imagens adequadas para o desafio, com direitos/atribuição validados.
- Não há migration nesta etapa: as colunas `movies.tmdb_id` e a tabela `catalog_import_candidates` já existem nas migrations anteriores.
- Nenhum deploy ou migration remoto foi executado.
- A TMDB exige atribuição, incluindo o aviso: “This product uses the TMDB API but is not endorsed or certified by TMDB.” e o logo aprovado na área de créditos/about do produto. Antes de disponibilizar publicamente, confira os termos aplicáveis ao uso do projeto.
