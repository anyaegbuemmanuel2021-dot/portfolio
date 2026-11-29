-- Ensure the shared service catalogue contains the full set of current offerings.
-- Migration 014 may encounter an empty service table in test or new installations.
DELETE FROM site_settings WHERE key = 'project_count';

INSERT INTO services (id, title, slug, summary, description, icon, sort_order, is_published, created_at, updated_at)
SELECT '15000000-0000-4000-8000-000000000001', 'Web Development', 'website-development',
       'Responsive websites, business sites and web applications',
       'Development of responsive business websites, landing pages and web experiences.',
       'fa-solid fa-code', 0, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM services WHERE slug = 'website-development');

INSERT INTO services (id, title, slug, summary, description, icon, sort_order, is_published, created_at, updated_at)
SELECT '15000000-0000-4000-8000-000000000002', 'Website Deployment & Maintenance', 'website-deployment',
       'Website launches, updates, reliability and performance',
       'Website deployment, maintenance, updates and performance improvements.',
       'fa-solid fa-rocket', 2, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM services WHERE slug = 'website-deployment');

INSERT INTO services (id, title, slug, summary, description, icon, sort_order, is_published, created_at, updated_at)
SELECT '15000000-0000-4000-8000-000000000003', 'AI-Assisted Video & Content Creation', 'digital-content-production',
       'Promotional videos and digital content for brands',
       'AI-assisted promotional videos and digital content production for brands.',
       'fa-solid fa-video', 5, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM services WHERE slug = 'digital-content-production');

INSERT INTO services (id, title, slug, summary, description, icon, sort_order, is_published, created_at, updated_at)
SELECT '15000000-0000-4000-8000-000000000004', 'Search Engine Optimisation', 'basic-seo-performance',
       'Technical SEO foundations and on-page improvements',
       'Technical SEO foundations, on-page improvements and website performance basics.',
       'fa-solid fa-magnifying-glass-chart', 3, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM services WHERE slug = 'basic-seo-performance');
