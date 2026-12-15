const express = require("express");
const router = express.Router();

const database = require("../config/database");
const auth = require("../middleware/auth");
const { errorMessage } = require("../utils/errors");
const { occurrencesInRange } = require("../utils/recurrence");

const query = (sql, params = []) => new Promise((resolve, reject) => {
    database.query(sql, params, (err, results) => {
        if (err) reject(err);
        else resolve(results);
    });
});

const isValidDate = (value) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }
    const parsed = new Date(value + "T00:00:00Z");
    return !isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

// CALENDAR EVENTS
// Visszaadja a megtörtént tranzakciókat (event_type: "transaction"),
// az átvezetéseket (event_type: "transfer") és az aktív rendszeres
// tranzakciókból számolt tervezett eseményeket (event_type: "planned").
router.get("/", auth, async (req, res) => {
    const { start, end, wallet_id } = req.query;

    if (!start || !end) {
        return res.status(400).json({
            message: "Start date and end date are required!"
        });
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
        return res.status(400).json({
            message: "Invalid date format! Use YYYY-MM-DD."
        });
    }

    if (!isValidDate(start) || !isValidDate(end) || start > end) {
        return res.status(400).json({
            message: "Invalid date range!"
        });
    }

    try {
        // 1. MEGTÖRTÉNT TRANZAKCIÓK
        let transactionSql = `
            SELECT
                t.id,
                t.wallet_id,
                w.name AS wallet_name,
                w.currency AS wallet_currency,
                t.category_id,
                c.name AS category_name,
                c.color AS category_color,
                c.icon AS category_icon,
                t.type,
                t.amount,
                t.note,
                t.transaction_date AS event_date,
                t.recurring_id,
                'transaction' AS event_type,
                'completed' AS status
            FROM transactions t
            INNER JOIN wallets w ON t.wallet_id = w.id
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = ?
            AND t.transaction_date BETWEEN ? AND ?
        `;
        const transactionParams = [req.user.id, start, end];

        if (wallet_id) {
            transactionSql += " AND t.wallet_id = ?";
            transactionParams.push(wallet_id);
        }

        // 2. ÁTVEZETÉSEK
        let transferSql = `
            SELECT
                tr.id,
                tr.source_wallet_id,
                sw.name AS source_wallet_name,
                tr.target_wallet_id,
                tw.name AS target_wallet_name,
                tr.sent_amount,
                tr.received_amount,
                tr.transfer_date AS event_date,
                tr.note,
                'transfer' AS event_type,
                'completed' AS status
            FROM transfers tr
            INNER JOIN wallets sw ON tr.source_wallet_id = sw.id
            INNER JOIN wallets tw ON tr.target_wallet_id = tw.id
            WHERE tr.user_id = ?
            AND tr.transfer_date BETWEEN ? AND ?
        `;
        const transferParams = [req.user.id, start, end];

        if (wallet_id) {
            transferSql += " AND (tr.source_wallet_id = ? OR tr.target_wallet_id = ?)";
            transferParams.push(wallet_id, wallet_id);
        }

        // 3. RENDSZERES TRANZAKCIÓK (tervezett események alapja)
        let recurringSql = `
            SELECT
                r.id,
                r.wallet_id,
                w.name AS wallet_name,
                w.currency AS wallet_currency,
                r.category_id,
                c.name AS category_name,
                c.color AS category_color,
                c.icon AS category_icon,
                r.type,
                r.amount,
                r.note,
                r.frequency,
                r.start_date,
                r.end_date,
                r.next_due
            FROM recurring_transactions r
            INNER JOIN wallets w ON r.wallet_id = w.id
            LEFT JOIN categories c ON r.category_id = c.id
            WHERE r.user_id = ?
            AND r.active = 1
            AND r.next_due <= ?
        `;
        const recurringParams = [req.user.id, end];

        if (wallet_id) {
            recurringSql += " AND r.wallet_id = ?";
            recurringParams.push(wallet_id);
        }

        const [transactions, transfers, recurringList] = await Promise.all([
            query(transactionSql, transactionParams),
            query(transferSql, transferParams),
            query(recurringSql, recurringParams)
        ]);

        const planned = [];

        for (const rec of recurringList) {
            const dates = occurrencesInRange(
                rec.next_due,
                rec.frequency,
                rec.start_date,
                rec.end_date,
                start,
                end
            );

            for (const date of dates) {
                planned.push({
                    id: rec.id,
                    recurring_id: rec.id,
                    wallet_id: rec.wallet_id,
                    wallet_name: rec.wallet_name,
                    wallet_currency: rec.wallet_currency,
                    category_id: rec.category_id,
                    category_name: rec.category_name,
                    category_color: rec.category_color,
                    category_icon: rec.category_icon,
                    type: rec.type,
                    amount: rec.amount,
                    note: rec.note,
                    frequency: rec.frequency,
                    event_date: date,
                    event_type: "planned",
                    status: "planned"
                });
            }
        }

        const events = [...transactions, ...transfers, ...planned];

        events.sort((a, b) => (a.event_date < b.event_date ? -1 : a.event_date > b.event_date ? 1 : 0));

        res.status(200).json({
            message: "Calendar events loaded successfully!",
            period: { start, end },
            total: events.length,
            events
        });

    } catch (err) {
        console.error(err);

        res.status(500).json({
            message: "Could not load calendar events!",
            error: errorMessage(err)
        });
    }
});

module.exports = router;
