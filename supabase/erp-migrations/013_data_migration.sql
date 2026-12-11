-- Data migration: preserved CARZIX business data from production backup
-- Run AFTER 001–012. All selling_price=0 entries are flagged is_approved=false.
-- Test documents (quotations, invoices) are excluded.
-- Historical expenses (6 entries, QAR 2,817 total) are imported as-is.
-- UUID conventions: categories 00000000-0000-0000-0000-000000000c0X, variants 00000000-0000-0000-0000-00000000b0XX

-- ───────────────────────────────────────────────────────
-- PRODUCT CATEGORIES
-- ───────────────────────────────────────────────────────
INSERT INTO product_categories (id, name, name_ar, slug) VALUES
  ('00000000-0000-0000-0000-000000000c01', 'Shampoos',       'شامبو',               'shampoos'),
  ('00000000-0000-0000-0000-000000000c02', 'Interior Care',  'العناية بالداخل',     'interior-care'),
  ('00000000-0000-0000-0000-000000000c03', 'Glass Care',     'العناية بالزجاج',     'glass-care'),
  ('00000000-0000-0000-0000-000000000c04', 'Tire Care',      'العناية بالإطارات',   'tire-care'),
  ('00000000-0000-0000-0000-000000000c05', 'Polishing',      'التلميع',             'polishing'),
  ('00000000-0000-0000-0000-000000000c06', 'Multi-Purpose',  'متعدد الاستخدامات',   'multi-purpose')
ON CONFLICT (slug) DO NOTHING;

-- ───────────────────────────────────────────────────────
-- PRODUCTS (16 products with original UUIDs from backup, category mapped)
-- Images: URLs reference old Supabase bucket; update storage_path after re-upload.
-- ───────────────────────────────────────────────────────
INSERT INTO products (id, name, name_ar, category_id, description, description_ar,
  features, features_ar, suitable_for, dilution_ratio, is_featured, is_published, status, image_url) VALUES

('dcdced0e-ce60-4ce3-bb2d-d3118d975119',
  'Engine Cleaner','منظف المحرك',
  '00000000-0000-0000-0000-000000000c06',
  'Powerful cleaner for removing grease and dirt from engine compartments.',
  'منظف قوي لإزالة الشحوم والأوساخ من حجرة المحرك.',
  ARRAY['Grease Removal','Fast Acting','Safe Formula','Professional Grade','High Performance'],
  ARRAY['إزالة الشحوم','مفعول سريع','تركيبة آمنة','جودة احترافية','أداء عالي'],
  'Workshops, Car Washes, Detailing Centers','Ready To Use',false,true,'active',
  'https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781549421317-odh2p691par.png'),

('88173a88-2f2f-48df-a49a-44b18cb212f8',
  'General All Purpose Dressing','ملمع الجلد والتابلوه',
  '00000000-0000-0000-0000-000000000c02',
  'Multi-surface dressing for dashboards, trims and interior plastics.',
  'ملمع متعدد الاستخدامات للتابلوه والبلاستيك والجلد والأسطح المناسبة',
  ARRAY['Natural Finish','UV Protection','Non Greasy','Long Lasting','Professional Grade'],
  ARRAY['مظهر طبيعي','حماية UV','غير دهني','طويل الأمد','جودة احترافية'],
  'Car Washes, Detailing Centers, Showrooms','1:4',false,true,'active',
  'https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781546394130-up704zc66q.png'),

('8c72b191-4a94-46ba-9379-257c7cf21a2b',
  'Glass Cleaner','منظف الزجاج',
  '00000000-0000-0000-0000-000000000c03',
  'Concentrated glass cleaner designed for professional detailing operations.',
  'منظف زجاج مركز مصمم لمراكز التلميع الاحترافية.',
  ARRAY['Streak Free','Fast Drying','High Coverage','Professional Grade','Cost Effective'],
  ARRAY['خالي من الخطوط','جفاف سريع','تغطية عالية','درجة احترافية','اقتصادي'],
  'Car Washes, Fleet Operators, Detailing Centers','1:20',false,true,'active',
  'https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781470643281-5nsirm8aphs.png'),

('5abe94f8-15f7-4db8-8983-47f39e653a9f',
  'Glass Cleaner Spray','منظف الزجاج بخاخ',
  '00000000-0000-0000-0000-000000000c03',
  'Fast acting glass cleaner that removes fingerprints, dust and road film without leaving streaks.',
  'منظف زجاج سريع المفعول يزيل البصمات والأتربة وآثار الطريق دون ترك خطوط.',
  ARRAY['Streak Free','Fast Drying','Crystal Clear Finish','Safe On Glass','Professional Formula'],
  ARRAY['خالي من الخطوط','جفاف سريع','شفافية عالية','آمن على الزجاج','تركيبة احترافية'],
  'Car Washes, Showrooms, Vehicle Owners','Ready To Use',false,true,'active',
  'https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781470835697-02a3uo9ox8lw.png'),

('9efcd47f-a94b-4a7f-9110-ea78b0c107b6',
  'Gloss Pro Detailer Wax','جلوس برو شمع التلميع',
  '00000000-0000-0000-0000-000000000c05',
  'Premium detailing wax delivering deep gloss, paint protection and showroom quality finish.',
  'شمع تلميع احترافي يمنح لمعاناً عميقاً وحماية للطلاء.',
  ARRAY['Deep Gloss','Paint Protection','Long Lasting Finish','Professional Grade','Premium Formula'],
  ARRAY['لمعان عميق','حماية للطلاء','مظهر طويل الأمد','درجة احترافية','تركيبة فاخرة'],
  'Detailing Centers, Automotive Dealers, Showrooms','Ready To Use',false,true,'active',
  'https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781469665662-sah5cok7mp.png'),

('3aa87698-32e8-4cea-b126-4cb2a4aba968',
  'Interior Cleaner','منظف المقصورة الداخلية',
  '00000000-0000-0000-0000-000000000c02',
  'Professional interior cleaner for dashboards and plastics.',
  'منظف احترافي للأسطح الداخلية.',
  ARRAY['Multi Surface','Fast Cleaning','Non-Greasy','Professional Finish','Pleasant Fragrance'],
  ARRAY['متعدد الاستخدامات','تنظيف سريع','غير دهني','مظهر احترافي','رائحة مميزة'],
  'Detailing Centers, Showrooms, Vehicle Maintenance','1:10',false,true,'active',
  'https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781638424499-kbv1t1al9a8.png'),

('9c1101e3-8eef-4b9b-8f4e-a9fba46d3836',
  'Leather Conditioner','مرطب ومنعم الجلد',
  '00000000-0000-0000-0000-000000000c02',
  'Premium conditioner that nourishes and protects leather surfaces.',
  'مرطب فاخر يحافظ على نعومة وحماية الأسطح الجلدية.',
  ARRAY['Leather Protection','Soft Finish','Non Greasy','Long Lasting','Premium Quality'],
  ARRAY['حماية الجلد','ملمس ناعم','غير دهني','طويل الأمد','جودة فاخرة'],
  'Detailing Centers, Luxury Vehicles','Ready To Use',false,true,'active',
  'https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781546962296-5ryxialwtz4.png'),

('b9b5c8bb-0de9-4eea-a1cd-a0159a053c7a',
  'Pre-Wash Shampoo','شامبو تحضيري قبل الغسيل',
  '00000000-0000-0000-0000-000000000c01',
  'High foaming pre-wash shampoo removes dirt before contact washing.',
  'شامبو رغوي عالي الكثافة يزيل الأوساخ قبل الغسيل اليدوي.',
  ARRAY['Medium Foam','Safe On Paint','Dirt Removal','Professional Grade','Cost Effective'],
  ARRAY['رغوة كثيفة','آمن على الطلاء','إزالة الأوساخ','جودة احترافية','اقتصادي'],
  'Car Washes, Detailing Centers','1:200',true,true,'active',
  'https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781468092887-lhx6dsiy1t.png'),

('935cacca-453b-4ff1-8831-a852eac069ac',
  'Quick Renew','ملمع ومجدد المطاط والبلاستيك',
  '00000000-0000-0000-0000-000000000c02',
  'Restores faded plastic and rubber surfaces with a renewed appearance.',
  'يجدد مظهر الأسطح البلاستيكية والمطاطية الباهتة.',
  ARRAY['Restores Faded Surfaces','Long Lasting','Professional Finish','Easy Application'],
  ARRAY['يجدد الأسطح الباهتة','طويل الأمد','مظهر احترافي','سهل الاستخدام'],
  'Car Washes, Detailing Centers','Ready To Use',false,true,'active',
  'https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781547701023-0926h4bze4u2.png'),

('cb6aca16-5bbb-4c63-bddc-92409cd0073d',
  'Road Ready Wheel & Tire Cleaner','منظف الجنوط والإطارات',
  '00000000-0000-0000-0000-000000000c04',
  'Professional wheel and tire cleaner that removes brake dust and road grime.',
  'منظف احترافي للجنوط والإطارات يزيل غبار الفرامل والأوساخ.',
  ARRAY['Brake Dust Removal','Safe On Wheels','Fast Acting','Deep Cleaning','Professional Grade'],
  ARRAY['إزالة غبار الفرامل','آمن على الجنوط','مفعول سريع','تنظيف عميق','جودة احترافية'],
  'Car Washes, Detailing Centers','1:20',true,true,'active',
  'https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781471582667-qw90j6xc24b.png'),

('ed4638c3-922a-4fc5-bd3c-6ad847ce1a22',
  'Snow Foam Shampoo Wax 100','شامبو الرغوة بالشمع 100',
  '00000000-0000-0000-0000-000000000c01',
  'High-foaming concentrated shampoo with wax protection.',
  'شامبو مركز عالي الرغوة مع حماية بالشمع.',
  ARRAY['High Foaming','Wax Protection','Safe On Paint','Professional Grade','Cost Effective'],
  ARRAY['رغوة كثيفة','حماية بالشمع','آمن على الطلاء','جودة احترافية','اقتصادي في الاستخدام'],
  'Car Washes, Detailing Centers, Fleet Maintenance','1:100',true,true,'active',
  'https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781550913524-90jputgr6r.png'),

('d617c322-81b5-4e75-b498-f2f4e81a7aca',
  'Snow Foam Shampoo Wax 200','شامبو الرغوة بالشمع 200',
  '00000000-0000-0000-0000-000000000c01',
  'Advanced snow foam shampoo with enhanced cleaning performance.',
  'شامبو رغوي متطور بقدرة تنظيف محسنة.',
  ARRAY['Enhanced Cleaning','Thick Foam','Wax Finish','Professional Formula','High Concentration'],
  ARRAY['تنظيف معزز','رغوة كثيفة','لمعة شمعية','تركيبة احترافية','تركيز عالٍ'],
  'Professional Car Washes, Detailing Studios','1:200',true,true,'active',
  'https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781544440286-23liu1f1acn.png'),

('b89157a8-cde8-42d1-96ba-bd5f751a10b9',
  'Snow Foam Shampoo Wax 400','شامبو الرغوة بالشمع 400',
  '00000000-0000-0000-0000-000000000c01',
  'Premium concentrated snow foam shampoo delivering maximum cleaning power.',
  'شامبو رغوي مركز فائق يمنح أعلى قوة تنظيف.',
  ARRAY['Maximum Cleaning Power','Premium Gloss','Thick Foam','Professional Grade','Ultra Concentrated'],
  ARRAY['قوة تنظيف قصوى','لمعان فاخر','رغوة كثيفة','درجة احترافية','تركيز فائق'],
  'Detailing Centers, Car Wash Chains, Automotive Dealers','1:400',true,true,'active',
  'https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781547139451-zx6knrghfx.png'),

('b093b00a-cb40-42b8-a53b-90f856ee292f',
  'Spray Detailer & Wax','بخاخ التلميع والشمع',
  '00000000-0000-0000-0000-000000000c05',
  'Quick detailing spray that enhances gloss, removes light dust and leaves a protective wax finish.',
  'بخاخ تلميع سريع يعزز اللمعان ويزيل الأتربة الخفيفة ويترك طبقة حماية شمعية.',
  ARRAY['Instant Gloss','Wax Protection','Quick Application','Premium Finish','Professional Use'],
  ARRAY['لمعان فوري','حماية بالشمع','تطبيق سريع','مظهر فاخر','استخدام احترافي'],
  'Detailing Centers, Showrooms, Automotive Dealers','Ready To Use',false,true,'active',
  'https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781470295399-xzk9gqiaa5f.png'),

('1fb75f6c-d7d0-4b82-af0f-f38dcc845305',
  'Super Max Degreaser','مزيل الشحوم القوي',
  '00000000-0000-0000-0000-000000000c06',
  'Heavy duty degreaser for industrial and automotive cleaning applications.',
  'مزيل شحوم قوي للاستخدامات الصناعية وتنظيف السيارات.',
  ARRAY['Heavy Duty','Fast Acting','High Cleaning Power','Professional Use','Cost Effective'],
  ARRAY['قوة تنظيف عالية','مفعول سريع','استخدام احترافي','اقتصادي','فعال'],
  'Workshops, Car Washes, Fleet Operators',NULL,true,true,'active',
  'https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781471320963-hwatgi85d66.png'),

('c9e6f46a-ac0e-43d7-8f08-a2b4935511c6',
  'Tire Shine','ملمع الإطارات',
  '00000000-0000-0000-0000-000000000c04',
  'Professional tire dressing that restores deep black appearance while providing long-lasting protection and shine.',
  'ملمع احترافي للإطارات يعيد اللون الأسود العميق ويوفر حماية ولمعان يدومان لفترة طويلة.',
  ARRAY['Deep Black Finish','Long Lasting Shine','UV Protection','Non Sticky Formula','Professional Grade'],
  ARRAY['لون أسود عميق','لمعان طويل الأمد','حماية من الأشعة فوق البنفسجية','غير لزج','جودة احترافية'],
  'Car Washes, Detailing Centers, Automotive Dealers','1:5',false,true,'active',
  'https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781547177585-e9bnz0mug4q.png')

ON CONFLICT (id) DO NOTHING;

-- ───────────────────────────────────────────────────────
-- PRODUCT VARIANTS (19 SKUs linked to products)
-- Using valid UUIDs: 00000000-0000-0000-0000-00000000b0XX
-- ───────────────────────────────────────────────────────
INSERT INTO product_variants (id, product_id, sku, size) VALUES
('00000000-0000-0000-0000-00000000b001','c9e6f46a-ac0e-43d7-8f08-a2b4935511c6','CZX-INV-001','1 litre'),
('00000000-0000-0000-0000-00000000b002','88173a88-2f2f-48df-a49a-44b18cb212f8','CZX-INV-002','1 litre'),
('00000000-0000-0000-0000-00000000b003','b89157a8-cde8-42d1-96ba-bd5f751a10b9','CZX-INV-003','1 litre'),
('00000000-0000-0000-0000-00000000b004','b89157a8-cde8-42d1-96ba-bd5f751a10b9','CZX-INV-004','5 litre'),
('00000000-0000-0000-0000-00000000b005','b89157a8-cde8-42d1-96ba-bd5f751a10b9','CZX-INV-005','20 litre'),
('00000000-0000-0000-0000-00000000b006','3aa87698-32e8-4cea-b126-4cb2a4aba968','CZX-INV-006','1 litre'),
('00000000-0000-0000-0000-00000000b007','1fb75f6c-d7d0-4b82-af0f-f38dcc845305','CZX-INV-007','1 litre'),
('00000000-0000-0000-0000-00000000b008','8c72b191-4a94-46ba-9379-257c7cf21a2b','CZX-INV-008','1 litre'),
('00000000-0000-0000-0000-00000000b009','9efcd47f-a94b-4a7f-9110-ea78b0c107b6','CZX-INV-009','1 litre'),
('00000000-0000-0000-0000-00000000b010','c9e6f46a-ac0e-43d7-8f08-a2b4935511c6','CZX-INV-010','600 ml'),
('00000000-0000-0000-0000-00000000b011','88173a88-2f2f-48df-a49a-44b18cb212f8','CZX-INV-011','600 ml'),
('00000000-0000-0000-0000-00000000b012','3aa87698-32e8-4cea-b126-4cb2a4aba968','CZX-INV-012','600 ml'),
('00000000-0000-0000-0000-00000000b013','cb6aca16-5bbb-4c63-bddc-92409cd0073d','CZX-INV-013','600 ml'),
('00000000-0000-0000-0000-00000000b014','5abe94f8-15f7-4db8-8983-47f39e653a9f','CZX-INV-014','600 ml'),
('00000000-0000-0000-0000-00000000b015','b093b00a-cb40-42b8-a53b-90f856ee292f','CZX-INV-015','600 ml'),
('00000000-0000-0000-0000-00000000b016','dcdced0e-ce60-4ce3-bb2d-d3118d975119','CZX-INV-016','600 ml'),
('00000000-0000-0000-0000-00000000b017','9efcd47f-a94b-4a7f-9110-ea78b0c107b6','CZX-INV-017','600 ml'),
('00000000-0000-0000-0000-00000000b018','935cacca-453b-4ff1-8831-a852eac069ac','CZX-INV-018','470 ml'),
('00000000-0000-0000-0000-00000000b019','9c1101e3-8eef-4b9b-8f4e-a9fba46d3836','CZX-INV-019','470 ml')
ON CONFLICT (sku) DO NOTHING;

-- ───────────────────────────────────────────────────────
-- INVENTORY OPENING BALANCES
-- Direct INSERT (guard only fires on UPDATE).
-- inventory_transactions records opening_balance for each SKU.
-- ───────────────────────────────────────────────────────
INSERT INTO inventory (variant_id, warehouse_id, quantity_on_hand, minimum_stock, average_cost_usd) VALUES
('00000000-0000-0000-0000-00000000b001','00000000-0000-0000-0001-000000000001', 192,  48,  3.00),
('00000000-0000-0000-0000-00000000b002','00000000-0000-0000-0001-000000000001', 192,  48,  4.25),
('00000000-0000-0000-0000-00000000b003','00000000-0000-0000-0001-000000000001',1560, 312,  1.90),
('00000000-0000-0000-0000-00000000b004','00000000-0000-0000-0001-000000000001', 216,  44,  8.25),
('00000000-0000-0000-0000-00000000b005','00000000-0000-0000-0001-000000000001', 300,  60, 29.00),
('00000000-0000-0000-0000-00000000b006','00000000-0000-0000-0001-000000000001', 120,  24,  2.25),
('00000000-0000-0000-0000-00000000b007','00000000-0000-0000-0001-000000000001', 120,  24,  2.25),
('00000000-0000-0000-0000-00000000b008','00000000-0000-0000-0001-000000000001',  36,  12,  2.00),
('00000000-0000-0000-0000-00000000b009','00000000-0000-0000-0001-000000000001', 120,  24,  3.25),
('00000000-0000-0000-0000-00000000b010','00000000-0000-0000-0001-000000000001', 150,  30,  1.50),
('00000000-0000-0000-0000-00000000b011','00000000-0000-0000-0001-000000000001', 150,  30,  1.95),
('00000000-0000-0000-0000-00000000b012','00000000-0000-0000-0001-000000000001', 150,  30,  1.35),
('00000000-0000-0000-0000-00000000b013','00000000-0000-0000-0001-000000000001', 140,  28,  1.30),
('00000000-0000-0000-0000-00000000b014','00000000-0000-0000-0001-000000000001',  70,  14,  1.30),
('00000000-0000-0000-0000-00000000b015','00000000-0000-0000-0001-000000000001', 140,  28,  1.65),
('00000000-0000-0000-0000-00000000b016','00000000-0000-0000-0001-000000000001', 140,  28,  1.30),
('00000000-0000-0000-0000-00000000b017','00000000-0000-0000-0001-000000000001', 140,  28,  2.25),
('00000000-0000-0000-0000-00000000b018','00000000-0000-0000-0001-000000000001', 300,  60,  3.00),
('00000000-0000-0000-0000-00000000b019','00000000-0000-0000-0001-000000000001', 300,  60,  3.00)
ON CONFLICT (variant_id, warehouse_id) DO UPDATE
  SET quantity_on_hand = EXCLUDED.quantity_on_hand,
      minimum_stock    = EXCLUDED.minimum_stock,
      average_cost_usd = EXCLUDED.average_cost_usd;

-- Opening balance transactions (audit trail for opening stock)
INSERT INTO inventory_transactions
  (txn_number, txn_type, variant_id, warehouse_id, quantity, unit_cost_usd, reference_type, note)
SELECT
  'OB-' || lpad(ROW_NUMBER() OVER ()::text, 4, '0'),
  'opening_balance',
  variant_id,
  warehouse_id,
  quantity_on_hand,
  average_cost_usd,
  'opening_balance',
  'Opening balance — migrated from pre-launch inventory'
FROM inventory
ON CONFLICT DO NOTHING;

-- ───────────────────────────────────────────────────────
-- HISTORICAL EXPENSES (6 entries, total QAR 2,817)
-- ───────────────────────────────────────────────────────
INSERT INTO expenses (expense_number, description, amount, currency, amount_qar, method, expense_date, status) VALUES
('EXP-2026-001', 'شراء ايميل لمدة شهر - يوليو 2026',      29,   'QAR', 29,   'bank_transfer', '2026-07-03', 'approved'),
('EXP-2026-002', 'شراء جهاز موبيل ماركة ساسمونج',           400,  'QAR', 400,  'bank_transfer', '2026-07-04', 'approved'),
('EXP-2026-003', 'تجديد السجل التجارى',                     1670, 'QAR', 1670, 'bank_transfer', '2026-07-04', 'approved'),
('EXP-2026-004', 'شراء دومين بأسم carzix',                  89,   'QAR', 89,   'bank_transfer', '2026-07-04', 'approved'),
('EXP-2026-005', 'شراء ايميل لمدة شهر - يونيو 2026',       29,   'QAR', 29,   'bank_transfer', '2026-07-04', 'approved'),
('EXP-2026-006', 'اضافة نشاط للسجل التجارى',                600,  'QAR', 600,  'bank_transfer', '2026-07-04', 'approved')
ON CONFLICT (expense_number) DO NOTHING;

-- NOTE: Test documents DIT-CARZIX-QTN-2026-0001 and INV-2026-001 are archived.
-- NOT imported. next_quotation_number and next_invoice_number set to 2 in company_settings.
