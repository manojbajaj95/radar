WITH research_recommendations AS (
  SELECT id, person_id, approved_at,
         json_extract(profile_json, '$.researchBrief.recommendation.action') AS action
  FROM founder_reviews
  WHERE action IN ('MEET', 'WATCH', 'PASS')
)
UPDATE people
SET status = (
  SELECT lower(action)
  FROM research_recommendations
  WHERE person_id = people.id
  ORDER BY approved_at DESC, id
  LIMIT 1
)
WHERE status = 'new'
  AND id IN (SELECT person_id FROM research_recommendations);
