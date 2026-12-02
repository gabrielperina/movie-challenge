-- Preserve whether a participation earned points while its challenge was active.
-- This is the foundation for future rankings; it does not create or calculate rankings.
ALTER TABLE challenge_participations
  ADD COLUMN score_eligible INTEGER NOT NULL DEFAULT 0
  CHECK (score_eligible IN (0, 1));

-- Keep point results already earned before this migration eligible for future rankings.
UPDATE challenge_participations
SET score_eligible = 1
WHERE score > 0;

CREATE INDEX idx_participations_rank_eligible
  ON challenge_participations (score_eligible, score DESC, completed_at);
