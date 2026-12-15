
-- ============================================
-- MoneyManager - Tesztadatok
-- Csak a schema.sql betöltése után,
-- teljesen új, üres adatbázison futtatható!
-- ============================================

START TRANSACTION;

-- 1. TESZTFELHASZNÁLÓ
INSERT INTO users (name, email, password_hash)
VALUES (
    'Demo Felhasználó',
    'demo@moneymanager.local',
    SHA1('test123')
);

SET @test_user_id = LAST_INSERT_ID();

-- 1/B. MÁSODIK TESZTFELHASZNÁLÓ
INSERT INTO users (name, email, password_hash)
VALUES (
    'Második Tesztfelhasználó',
    'demo2@moneymanager.local',
    SHA1('test123')
);

SET @test_user2_id = LAST_INSERT_ID();
-- 2. ALAPÉRTELMEZETT KATEGÓRIÁK
INSERT INTO categories
    (user_id, name, category_type, icon, color, is_default)
VALUES
    (NULL, 'Fizetés', 'income', 'wallet', '#16A34A', 1),
    (NULL, 'Ösztöndíj', 'income', 'graduation-cap', '#16A34A', 1),
    (NULL, 'Egyéb bevétel', 'income', 'plus-circle', '#16A34A', 1),
    (NULL, 'Élelmiszer', 'expense', 'shopping-cart', '#DC2626', 1),
    (NULL, 'Közlekedés', 'expense', 'car', '#DC2626', 1),
    (NULL, 'Szórakozás', 'expense', 'gamepad', '#DC2626', 1),
    (NULL, 'Lakhatás', 'expense', 'home', '#DC2626', 1),
    (NULL, 'Egészség', 'expense', 'heart', '#DC2626', 1),
    (NULL, 'Egyéb kiadás', 'expense', 'circle-help', '#DC2626', 1);

-- 3. PÉNZTÁRCÁK
INSERT INTO wallets
    (user_id, name, description, opening_balance, currency)
VALUES
    (@test_user_id, 'Fő pénztárca',
     'Forint alapú tesztpénztárca', 100000, 'HUF'),

    (@test_user_id, 'Megtakarítás',
     'Második forint pénztárca', 50000, 'HUF'),

    (@test_user_id, 'Euró pénztárca',
     'Euró alapú tesztpénztárca', 0, 'EUR');

-- 4. PÉNZTÁRCAAZONOSÍTÓK LEKÉRÉSE
SELECT id INTO @wallet_huf_id
FROM wallets
WHERE user_id = @test_user_id
  AND name = 'Fő pénztárca'
LIMIT 1;

SELECT id INTO @wallet_savings_id
FROM wallets
WHERE user_id = @test_user_id
  AND name = 'Megtakarítás'
LIMIT 1;

SELECT id INTO @wallet_eur_id
FROM wallets
WHERE user_id = @test_user_id
  AND name = 'Euró pénztárca'
LIMIT 1;

-- 5. KATEGÓRIAAZONOSÍTÓK LEKÉRÉSE
SELECT id INTO @income_category_id
FROM categories
WHERE user_id IS NULL
  AND name = 'Fizetés'
  AND category_type = 'income'
LIMIT 1;

SELECT id INTO @expense_category_id
FROM categories
WHERE user_id IS NULL
  AND name = 'Élelmiszer'
  AND category_type = 'expense'
LIMIT 1;

-- 6. RENDSZERES TRANZAKCIÓ
INSERT INTO recurring_transactions
    (user_id, wallet_id, category_id, type, amount, note,
     frequency, start_date, end_date, next_due, active, last_generated)
VALUES
    (@test_user_id, @wallet_huf_id, @income_category_id,
     'income', 50000, 'Havi fizetés',
     'monthly', '2026-12-01', '2027-12-01',
     '2027-01-01', 1, '2026-12-01');

SET @recurring_id = LAST_INSERT_ID();

-- 7. TRANZAKCIÓK
INSERT INTO transactions
    (user_id, wallet_id, category_id, recurring_id,
     amount, type, note, transaction_date)
VALUES
    (@test_user_id, @wallet_huf_id, @income_category_id,
     @recurring_id, 50000, 'income',
     'Automatikus havi fizetés', '2026-12-01'),

    (@test_user_id, @wallet_huf_id, @income_category_id,
     NULL, 120000, 'income',
     'Havi fizetés', '2026-12-07'),

    (@test_user_id, @wallet_huf_id, @expense_category_id,
     NULL, 10000, 'expense',
     'Bevásárlás', '2026-12-08');

-- 8. PÉNZTÁRCÁK KÖZÖTTI ÁTVEZETÉS
INSERT INTO transfers
    (user_id, source_wallet_id, target_wallet_id,
     sent_amount, received_amount, transfer_date, note)
VALUES
    (@test_user_id, @wallet_huf_id, @wallet_savings_id,
     10000, 10000, '2026-12-09',
     'Teszt átvezetés');

COMMIT;

-- ============================================
-- TESZTFELHASZNÁLÓ BELÉPÉSI ADATAI
-- Email: demo@moneymanager.local
-- Jelszó: test123
-- ============================================
