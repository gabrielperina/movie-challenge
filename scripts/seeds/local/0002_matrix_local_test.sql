-- Local-only seed content for the first end-to-end API test.
-- The artwork is original placeholder illustration, not movie stills.

INSERT OR IGNORE INTO movies (
  id, tmdb_id, original_title, display_title, release_year, overview,
  director, difficulty, popularity_score, validation_status
) VALUES (
  'movie-matrix-1999', NULL, 'The Matrix', 'Matrix', 1999,
  'Um programador descobre que a realidade como a conhece esconde uma verdade extraordinária.',
  'Lana Wachowski e Lilly Wachowski', 'easy', 100, 'approved'
);

INSERT OR IGNORE INTO movie_aliases
  (id, movie_id, alias, normalized_alias, locale, is_primary)
VALUES
  ('matrix-alias-1', 'movie-matrix-1999', 'Matrix', 'matrix', 'pt-BR', 1),
  ('matrix-alias-2', 'movie-matrix-1999', 'The Matrix', 'thematrix', 'en', 0),
  ('matrix-alias-3', 'movie-matrix-1999', 'Matrix 1999', 'matrix1999', 'pt-BR', 0);

INSERT OR IGNORE INTO movie_images
  (id, movie_id, image_reference, source_name, attribution_text, position, validation_status)
VALUES
  ('matrix-image-1', 'movie-matrix-1999', '/test-images/matrix-01.svg', 'Movie Challenge - arte temporária', 'Ilustração original temporária para teste; não é uma imagem do filme.', 1, 'approved'),
  ('matrix-image-2', 'movie-matrix-1999', '/test-images/matrix-02.svg', 'Movie Challenge - arte temporária', 'Ilustração original temporária para teste; não é uma imagem do filme.', 2, 'approved'),
  ('matrix-image-3', 'movie-matrix-1999', '/test-images/matrix-03.svg', 'Movie Challenge - arte temporária', 'Ilustração original temporária para teste; não é uma imagem do filme.', 3, 'approved'),
  ('matrix-image-4', 'movie-matrix-1999', '/test-images/matrix-04.svg', 'Movie Challenge - arte temporária', 'Ilustração original temporária para teste; não é uma imagem do filme.', 4, 'approved'),
  ('matrix-image-5', 'movie-matrix-1999', '/test-images/matrix-05.svg', 'Movie Challenge - arte temporária', 'Ilustração original temporária para teste; não é uma imagem do filme.', 5, 'approved');

INSERT OR IGNORE INTO movie_clues
  (id, movie_id, position, clue_text, source_notes, validation_status)
VALUES
  ('matrix-clue-1', 'movie-matrix-1999', 1, 'Um programador começa a desconfiar de que a realidade à sua volta não é o que parece.', 'Premissa geral do filme.', 'approved'),
  ('matrix-clue-2', 'movie-matrix-1999', 2, 'Uma organização misteriosa oferece a ele a chance de descobrir a verdade.', 'Encontro com Morpheus; evitar nomes próprios na dica.', 'approved'),
  ('matrix-clue-3', 'movie-matrix-1999', 3, 'A história mistura ficção científica, filosofia e artes marciais.', 'Gêneros e temas centrais.', 'approved'),
  ('matrix-clue-4', 'movie-matrix-1999', 4, 'Óculos escuros, sobretudo preto e uma escolha entre duas pílulas se tornaram imagens marcantes.', 'Elementos visuais reconhecíveis.', 'approved'),
  ('matrix-clue-5', 'movie-matrix-1999', 5, 'Lançado em 1999, foi dirigido por Lana e Lilly Wachowski.', 'Créditos e ano de lançamento.', 'approved');

INSERT OR IGNORE INTO movie_facts
  (id, movie_id, fact_text, source_title, source_url, validation_status)
VALUES
  ('matrix-fact-1', 'movie-matrix-1999', 'Matrix venceu quatro Oscars na cerimônia de 2000: edição, edição de efeitos sonoros, som e efeitos visuais.', 'The 72nd Academy Awards (2000)', 'https://www.oscars.org/oscars/ceremonies/2000', 'approved');

INSERT OR IGNORE INTO challenges
  (id, movie_id, scheduled_for_utc, local_date, timezone, status, published_at)
VALUES
  ('matrix-local-test-2026-11-08', 'movie-matrix-1999', '2026-11-08T11:00:00.000Z', '2026-11-08', 'America/Sao_Paulo', 'active', '2026-11-08T11:00:00.000Z');
