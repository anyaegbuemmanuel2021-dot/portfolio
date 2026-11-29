-- Align the public service catalogue with the services managed in the admin dashboard.
DELETE FROM services
WHERE lower(title) IN ('responsive web design', 'ui/ux design', 'css animations & interactive ui')
   OR slug IN ('responsive-web-design', 'ui-ux-design', 'css-animations-interactive-ui');

UPDATE services
SET title = 'Web Development',
    summary = 'Responsive websites, business sites and web applications',
    updated_at = CURRENT_TIMESTAMP
WHERE slug = 'website-development';

UPDATE services
SET title = 'AI-Assisted Video & Content Creation',
    summary = 'Promotional videos and digital content for brands',
    updated_at = CURRENT_TIMESTAMP
WHERE slug = 'digital-content-production';

UPDATE services
SET title = 'Website Deployment & Maintenance',
    summary = 'Website launches, updates, reliability and performance',
    updated_at = CURRENT_TIMESTAMP
WHERE slug = 'website-deployment';

UPDATE services
SET title = 'Search Engine Optimisation',
    summary = 'Technical SEO foundations and on-page improvements',
    updated_at = CURRENT_TIMESTAMP
WHERE slug = 'basic-seo-performance';

INSERT INTO services (id, title, slug, summary, description, icon, sort_order, is_published, created_at, updated_at)
SELECT '14000000-0000-4000-8000-000000000001', 'Web Application Development', 'web-application-development',
       'Interactive applications and full-stack project builds',
       'Development of interactive web applications, including work across frontend interfaces, APIs and application functionality.',
       'fa-solid fa-layer-group', 1, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM services WHERE slug = 'web-application-development');

INSERT INTO services (id, title, slug, summary, description, icon, sort_order, is_published, created_at, updated_at)
SELECT '14000000-0000-4000-8000-000000000002', 'Social Media Management', 'social-media-management',
       'Social content planning, publishing and page management',
       'Social media content planning, publishing support and day-to-day page management for brands.',
       'fa-solid fa-share-nodes', 4, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM services WHERE slug = 'social-media-management');

INSERT INTO services (id, title, slug, summary, description, icon, sort_order, is_published, created_at, updated_at)
SELECT '14000000-0000-4000-8000-000000000003', 'Digital Advertising', 'digital-advertising',
       'Campaign creative, setup support and performance review',
       'Digital advertising support, from campaign creative and setup through to performance review.',
       'fa-solid fa-bullhorn', 6, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM services WHERE slug = 'digital-advertising');

INSERT INTO site_settings (key, value, updated_at)
SELECT 'project_count', '12', CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM site_settings WHERE key = 'project_count');

UPDATE site_settings
SET value = 'Anyaegbu Emmanuel Ikenna — Web Developer & Digital Content Creator', updated_at = CURRENT_TIMESTAMP
WHERE key = 'site_title' AND value = 'Anyaegbu Emmanuel Ikenna — Frontend Developer & Digital Content Creator';

UPDATE site_settings
SET value = 'Web development, web applications and AI-assisted digital content', updated_at = CURRENT_TIMESTAMP
WHERE key = 'site_tagline' AND value = 'Frontend web development, responsive websites and AI-assisted digital content';

UPDATE site_settings
SET value = 'Web Development · Web Applications · Digital Content', updated_at = CURRENT_TIMESTAMP
WHERE key = 'footer_tagline' AND value = 'Frontend Web Development · Responsive Design · Digital Content';
