-- Remove only catalogue rows introduced by the previous migrations.
-- The application seed routine now inserts missing catalogue entries after migrations,
-- while keeping database imports into a fresh schema free of pre-populated duplicate rows.
DELETE FROM services
WHERE id IN (
  '14000000-0000-4000-8000-000000000001',
  '14000000-0000-4000-8000-000000000002',
  '14000000-0000-4000-8000-000000000003',
  '15000000-0000-4000-8000-000000000001',
  '15000000-0000-4000-8000-000000000002',
  '15000000-0000-4000-8000-000000000003',
  '15000000-0000-4000-8000-000000000004'
);
