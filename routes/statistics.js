
const express = require("express");
const router = express.Router();

const database = require("../config/database");
const auth = require("../middleware/auth");
const { BALANCE_SQL } = require("../utils/balance");
const { errorMessage } = require("../utils/errors");
const { formatDate } = require("../utils/recurrence");

// Adatbázis-lekérdezés Promise segítségével
function query(sql, params = []) {
    return new Promise((resolve, reject) => {
        database.query(sql, params, (err, results) => {
            if (err) {
                reject(err);
            } else {
                resolve(results);
            }
        });
    });
}

// Szűrési feltételek
function getFilters(req, alias = "t") {
    const conditions = [`${alias}.user_id = ?`];
    const params = [req.user.id];

    if (req.query.start_date) {
        conditions.push(`${alias}.transaction_date >= ?`);
        params.push(req.query.start_date);
    }

    if (req.query.end_date) {
        conditions.push(`${alias}.transaction_date <= ?`);
        params.push(req.query.end_date);
    }

    if (req.query.wallet_id) {
        conditions.push(`${alias}.wallet_id = ?`);
        params.push(req.query.wallet_id);
    }

    if (req.query.category_id) {
        conditions.push(`${alias}.category_id = ?`);
        params.push(req.query.category_id);
    }

    return {
        where: conditions.join(" AND "),
        params
    };
}

// Pénztárcák egyenlegének lekérdezése
async function getWalletBalances(userId, walletId = null) {
    let sql = `
        SELECT
            w.id,
            w.name,
            w.description,
            w.currency,
            w.opening_balance,
            ${BALANCE_SQL} AS balance
        FROM wallets w
        WHERE w.user_id = ?
    `;

    const params = [userId];

    if (walletId) {
        sql += " AND w.id = ?";
        params.push(walletId);
    }

    sql += " ORDER BY w.id";

    return await query(sql, params);
}

// Dátumfeltétel hozzáadása
function addDateFilters(req, column, conditions, params) {
    if (req.query.start_date) {
        conditions.push(`${column} >= ?`);
        params.push(req.query.start_date);
    }

    if (req.query.end_date) {
        conditions.push(`${column} <= ?`);
        params.push(req.query.end_date);
    }
}

// 1. ÖSSZESÍTETT STATISZTIKA
// Szűrhető: start_date, end_date, wallet_id, category_id
router.get("/summary", auth, async (req, res) => {
    try {
        const filters = getFilters(req);

        const sql = `
            SELECT
                COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END), 0) AS total_income,
                COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0) AS total_expenses,
                COALESCE(SUM(
                    CASE
                        WHEN t.type = 'income' THEN t.amount
                        WHEN t.type = 'expense' THEN -t.amount
                        ELSE 0
                    END
                ), 0) AS net,
                COALESCE(MAX(CASE WHEN t.type = 'expense' THEN t.amount END), 0) AS largest_expense,
                MIN(t.transaction_date) AS first_date,
                MAX(t.transaction_date) AS last_date
            FROM transactions t
            WHERE ${filters.where}
        `;

        const results = await query(sql, filters.params);
        const row = results[0];

        const totalExpenses = Number(row.total_expenses);

        // Az átlagok időszaka: a megadott intervallum, ennek hiányában az első és az utolsó tranzakció
        const periodStart = req.query.start_date || row.first_date;
        const periodEnd = req.query.end_date || row.last_date;

        let days = 0;
        let months = 0;

        if (periodStart && periodEnd && periodEnd >= periodStart) {
            const startDate = new Date(periodStart + "T00:00:00Z");
            const endDate = new Date(periodEnd + "T00:00:00Z");

            days = Math.round((endDate - startDate) / 86400000) + 1;
            months =
                (endDate.getUTCFullYear() - startDate.getUTCFullYear()) * 12 +
                (endDate.getUTCMonth() - startDate.getUTCMonth()) + 1;
        }

        const wallets = await getWalletBalances(
            req.user.id,
            req.query.wallet_id || null
        );

        const currentBalance = wallets.reduce(
            (sum, wallet) => sum + Number(wallet.balance),
            0
        );

        res.status(200).json({
            message: "Summary statistics loaded successfully!",
            summary: {
                total_income: Number(row.total_income),
                total_expenses: totalExpenses,
                net: Number(row.net),
                largest_expense: Number(row.largest_expense),
                average_daily_expense: days > 0 ? totalExpenses / days : 0,
                average_monthly_expense: months > 0 ? totalExpenses / months : 0,
                current_balance: currentBalance,
                period: { start: periodStart || null, end: periodEnd || null, days, months }
            }
        });

    } catch (err) {
        res.status(500).json({
            message: "Error loading summary statistics!",
            error: errorMessage(err)
        });
    }
});

// 1/B. DASHBOARD - egyetlen hívásban minden, ami a kezdőoldalhoz kell
router.get("/dashboard", auth, async (req, res) => {
    try {
        const userId = req.user.id;
        const now = new Date();

        const year = now.getFullYear();
        const month = now.getMonth(); // 0-tól indexelt

        const monthStart = formatDate(new Date(year, month, 1));
        const monthEnd = formatDate(new Date(year, month + 1, 0));
        const sixMonthsStart = formatDate(new Date(year, month - 5, 1));

        const wallets = await getWalletBalances(userId);

        const monthTotals = await query(
            `
            SELECT
                COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
                COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expense
            FROM transactions
            WHERE user_id = ?
            AND transaction_date BETWEEN ? AND ?
            `,
            [userId, monthStart, monthEnd]
        );

        const recent = await query(
            `
            SELECT
                t.id,
                t.wallet_id,
                w.name AS wallet_name,
                w.currency AS wallet_currency,
                t.category_id,
                c.name AS category_name,
                c.color AS category_color,
                c.icon AS category_icon,
                t.amount,
                t.type,
                t.note,
                t.transaction_date
            FROM transactions t
            INNER JOIN wallets w ON t.wallet_id = w.id
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = ?
            ORDER BY t.transaction_date DESC, t.id DESC
            LIMIT 10
            `,
            [userId]
        );

        const monthlyRows = await query(
            `
            SELECT
                YEAR(transaction_date) AS year,
                MONTH(transaction_date) AS month,
                COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS total_income,
                COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS total_expenses
            FROM transactions
            WHERE user_id = ?
            AND transaction_date BETWEEN ? AND ?
            GROUP BY YEAR(transaction_date), MONTH(transaction_date)
            `,
            [userId, sixMonthsStart, monthEnd]
        );

        // Az elmúlt 6 hónap, a hiányzó hónapok 0 értékkel
        const monthly = [];

        for (let i = 5; i >= 0; i--) {
            const d = new Date(year, month - i, 1);
            const y = d.getFullYear();
            const m = d.getMonth() + 1;

            const found = monthlyRows.find(
                r => Number(r.year) === y && Number(r.month) === m
            );

            monthly.push({
                year: y,
                month: m,
                label: `${y}-${String(m).padStart(2, "0")}`,
                total_income: found ? Number(found.total_income) : 0,
                total_expenses: found ? Number(found.total_expenses) : 0
            });
        }

        // Egyenleg pénznemenként (a különböző pénznemeket nem váltjuk át)
        const byCurrency = {};
        wallets.forEach(wallet => {
            byCurrency[wallet.currency] =
                (byCurrency[wallet.currency] || 0) + Number(wallet.balance);
        });

        const monthIncome = Number(monthTotals[0].income);
        const monthExpense = Number(monthTotals[0].expense);

        res.status(200).json({
            message: "Dashboard loaded successfully!",
            summary: {
                total_balance: wallets.reduce((sum, w) => sum + Number(w.balance), 0),
                balances_by_currency: Object.entries(byCurrency).map(
                    ([currency, balance]) => ({ currency, balance })
                ),
                month: monthStart.slice(0, 7),
                month_income: monthIncome,
                month_expense: monthExpense,
                month_net: monthIncome - monthExpense
            },
            wallets: wallets.map(w => ({ ...w, balance: Number(w.balance) })),
            recent_transactions: recent,
            monthly
        });

    } catch (err) {
        res.status(500).json({
            message: "Error loading dashboard!",
            error: errorMessage(err)
        });
    }
});

// 2. HAVI STATISZTIKA
// Ha a "year" paraméter meg van adva, mind a 12 hónapot visszaadja (hiányzó hónap = 0).
router.get("/monthly", auth, async (req, res) => {
    try {
        const filters = getFilters(req);
        const year = req.query.year ? parseInt(req.query.year) : null;

        if (req.query.year && (!Number.isInteger(year) || year < 1900 || year > 2200)) {
            return res.status(400).json({ message: "Invalid year!" });
        }

        let where = filters.where;
        const params = [...filters.params];

        if (year) {
            where += " AND YEAR(t.transaction_date) = ?";
            params.push(year);
        }

        const sql = `
            SELECT
                YEAR(t.transaction_date) AS year,
                MONTH(t.transaction_date) AS month,
                COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END), 0) AS total_income,
                COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0) AS total_expenses
            FROM transactions t
            WHERE ${where}
            GROUP BY YEAR(t.transaction_date), MONTH(t.transaction_date)
            ORDER BY year ASC, month ASC
        `;

        let results = await query(sql, params);

        if (year) {
            results = Array.from({ length: 12 }, (_, i) => {
                const found = results.find(r => Number(r.month) === i + 1);

                return {
                    year,
                    month: i + 1,
                    total_income: found ? Number(found.total_income) : 0,
                    total_expenses: found ? Number(found.total_expenses) : 0
                };
            });
        }

        res.status(200).json({
            message: "Monthly statistics loaded successfully!",
            monthly: results
        });

    } catch (err) {
        res.status(500).json({
            message: "Error loading monthly statistics!",
            error: errorMessage(err)
        });
    }
});

// 3. KATEGÓRIÁNKÉNTI STATISZTIKA
// type=expense (fánk diagram) vagy type=income (kör diagram) szűréssel
router.get("/categories", auth, async (req, res) => {
    try {
        const filters = getFilters(req);
        const type = req.query.type;

        if (type && !["income", "expense"].includes(type)) {
            return res.status(400).json({ message: "Invalid transaction type!" });
        }

        let where = filters.where;
        const params = [...filters.params];

        if (type) {
            where += " AND t.type = ?";
            params.push(type);
        }

        const sql = `
            SELECT
                c.id AS category_id,
                COALESCE(c.name, 'Kategória nélkül') AS category_name,
                t.type,
                COALESCE(c.color, '#6c757d') AS color,
                c.icon,
                COALESCE(SUM(t.amount), 0) AS total_amount,
                COUNT(t.id) AS transaction_count
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE ${where}
            GROUP BY c.id, c.name, c.color, c.icon, t.type
            ORDER BY total_amount DESC
        `;

        const results = await query(sql, params);

        res.status(200).json({
            message: "Category statistics loaded successfully!",
            categories: results.map(r => ({
                ...r,
                total_amount: Number(r.total_amount),
                transaction_count: Number(r.transaction_count)
            }))
        });

    } catch (err) {
        res.status(500).json({
            message: "Error loading category statistics!",
            error: errorMessage(err)
        });
    }
});

// 4. EGYENLEGTÖRTÉNET
router.get("/balance-history", auth, async (req, res) => {
    try {
        const walletId = req.query.wallet_id || null;

        const wallets = await getWalletBalances(
            req.user.id,
            walletId
        );

        if (walletId && wallets.length === 0) {
            return res.status(404).json({
                message: "Wallet not found!"
            });
        }

        // Kezdő egyenleg
        let initialBalance = wallets.reduce(
            (sum, wallet) => sum + Number(wallet.opening_balance),
            0
        );

        // Kezdődátum előtti tranzakciók
        if (req.query.start_date) {
            const conditions = [
                "user_id = ?",
                "transaction_date < ?"
            ];

            const params = [
                req.user.id,
                req.query.start_date
            ];

            if (walletId) {
                conditions.push("wallet_id = ?");
                params.push(walletId);
            }

            const sql = `
                SELECT
                    COALESCE(SUM(
                        CASE
                            WHEN type = 'income' THEN amount
                            WHEN type = 'expense' THEN -amount
                            ELSE 0
                        END
                    ), 0) AS amount
                FROM transactions
                WHERE ${conditions.join(" AND ")}
            `;

            const results = await query(sql, params);

            initialBalance += Number(results[0].amount);

            // Kezdődátum előtti átvezetések
            let transferSql;
            let transferParams;

            if (walletId) {
                transferSql = `
                    SELECT
                        COALESCE(SUM(
                            CASE
                                WHEN target_wallet_id = ?
                                THEN received_amount
                                ELSE -sent_amount
                            END
                        ), 0) AS amount
                    FROM transfers
                    WHERE user_id = ?
                    AND transfer_date < ?
                    AND (
                        source_wallet_id = ?
                        OR target_wallet_id = ?
                    )
                `;

                transferParams = [
                    walletId,
                    req.user.id,
                    req.query.start_date,
                    walletId,
                    walletId
                ];

            } else {
                transferSql = `
                    SELECT
                        COALESCE(SUM(received_amount), 0)
                        - COALESCE(SUM(sent_amount), 0) AS amount
                    FROM transfers
                    WHERE user_id = ?
                    AND transfer_date < ?
                `;

                transferParams = [
                    req.user.id,
                    req.query.start_date
                ];
            }

            const transferResults = await query(
                transferSql,
                transferParams
            );

            initialBalance += Number(transferResults[0].amount);
        }

        // Tranzakciók lekérdezése
        const transactionConditions = ["user_id = ?"];
        const transactionParams = [req.user.id];

        if (walletId) {
            transactionConditions.push("wallet_id = ?");
            transactionParams.push(walletId);
        }

        addDateFilters(
            req,
            "transaction_date",
            transactionConditions,
            transactionParams
        );

        const transactionSql = `
            SELECT
                transaction_date AS movement_date,

                CASE
                    WHEN type = 'income' THEN amount
                    WHEN type = 'expense' THEN -amount
                    ELSE 0
                END AS amount,

                type AS movement_type,
                note

            FROM transactions
            WHERE ${transactionConditions.join(" AND ")}
        `;

        const transactions = await query(
            transactionSql,
            transactionParams
        );

        // Átvezetések lekérdezése
        const transferConditions = ["user_id = ?"];
        const transferParams = [req.user.id];

        let transferAmount;

        if (walletId) {
            transferAmount = `
                CASE
                    WHEN target_wallet_id = ?
                    THEN received_amount
                    ELSE -sent_amount
                END
            `;

            transferParams.push(walletId);

            transferConditions.push(
                "(source_wallet_id = ? OR target_wallet_id = ?)"
            );

            transferParams.push(walletId, walletId);

        } else {
            transferAmount = "received_amount - sent_amount";
        }

        addDateFilters(
            req,
            "transfer_date",
            transferConditions,
            transferParams
        );

        const transferSql = `
            SELECT
                transfer_date AS movement_date,
                ${transferAmount} AS amount,
                'transfer' AS movement_type,
                note

            FROM transfers
            WHERE ${transferConditions.join(" AND ")}
        `;

        const transfers = await query(
            transferSql,
            transferParams
        );

        // Tranzakciók és átvezetések egyesítése
        const movements = [
            ...transactions,
            ...transfers
        ];

        movements.sort((a, b) => {
            if (a.movement_date < b.movement_date) return -1;
            if (a.movement_date > b.movement_date) return 1;
            return 0;
        });

        // Folyamatos egyenleg kiszámítása
        let balance = initialBalance;

        const history = movements.map(movement => {
            balance += Number(movement.amount);

            return {
                date: movement.movement_date,
                type: movement.movement_type,
                note: movement.note,
                change: Number(movement.amount),
                balance: balance
            };
        });

        // Napi bontás: minden naphoz a nap végi egyenleg (vonaldiagramhoz)
        const dailyMap = new Map();
        history.forEach(item => {
            dailyMap.set(item.date, item.balance);
        });
        const daily = Array.from(dailyMap, ([date, balance]) => ({ date, balance }));

        res.status(200).json({
            message: "Balance history loaded successfully!",
            initial_balance: initialBalance,
            history: history,
            daily: daily
        });

    } catch (err) {
        res.status(500).json({
            message: "Error loading balance history!",
            error: errorMessage(err)
        });
    }
});

// 5. PÉNZTÁRCA STATISZTIKÁK
router.get("/wallets", auth, async (req, res) => {
    try {
        const wallets = await getWalletBalances(
            req.user.id,
            req.query.wallet_id || null
        );

        if (req.query.wallet_id && wallets.length === 0) {
            return res.status(404).json({
                message: "Wallet not found!"
            });
        }

        const filters = getFilters(req);

        const sql = `
            SELECT
                t.wallet_id,

                COALESCE(SUM(
                    CASE
                        WHEN t.type = 'income' THEN t.amount
                        ELSE 0
                    END
                ), 0) AS total_income,

                COALESCE(SUM(
                    CASE
                        WHEN t.type = 'expense' THEN t.amount
                        ELSE 0
                    END
                ), 0) AS total_expenses,

                COUNT(t.id) AS transaction_count

            FROM transactions t

            WHERE ${filters.where}

            GROUP BY t.wallet_id
        `;

        const statistics = await query(sql, filters.params);

        const result = wallets.map(wallet => {
            const stat = statistics.find(
                item => Number(item.wallet_id) === Number(wallet.id)
            );

            return {
                id: wallet.id,
                name: wallet.name,
                currency: wallet.currency,
                balance: Number(wallet.balance),
                total_income: stat ? Number(stat.total_income) : 0,
                total_expenses: stat ? Number(stat.total_expenses) : 0,
                transaction_count: stat ? Number(stat.transaction_count) : 0
            };
        });

        res.status(200).json({
            message: "Wallet statistics loaded successfully!",
            wallets: result
        });

    } catch (err) {
        res.status(500).json({
            message: "Error loading wallet statistics!",
            error: errorMessage(err)
        });
    }
});

// 6. LEGNAGYOBB KIADÁSOK
router.get("/top-expenses", auth, async (req, res) => {
    try {
        const filters = getFilters(req);

        const limit = Math.min(
            Math.max(parseInt(req.query.limit) || 5, 1),
            50
        );

        const sql = `
            SELECT
                t.id,
                t.wallet_id,
                t.category_id,
                c.name AS category_name,
                t.amount,
                t.note,
                t.transaction_date

            FROM transactions t

            LEFT JOIN categories c
                ON t.category_id = c.id

            WHERE ${filters.where}
            AND t.type = 'expense'

            ORDER BY t.amount DESC

            LIMIT ?
        `;

        const results = await query(
            sql,
            [...filters.params, limit]
        );

        res.status(200).json({
            message: "Top expenses loaded successfully!",
            top_expenses: results
        });

    } catch (err) {
        res.status(500).json({
            message: "Error loading top expenses!",
            error: errorMessage(err)
        });
    }
});

module.exports = router;
