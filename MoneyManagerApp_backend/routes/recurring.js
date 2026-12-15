const express = require("express");
const router = express.Router();

const database = require("../config/database");
const auth = require("../middleware/auth");
const { errorMessage } = require("../utils/errors");
const { calculateNextDue, formatDate } = require("../utils/recurrence");

const FREQUENCIES = ["daily", "weekly", "monthly", "yearly"];

// Adatbázis-lekérdezés Promise formában
const query = (sql, params = []) => new Promise((resolve, reject) => {
    database.query(sql, params, (err, results) => {
        if (err) reject(err);
        else resolve(results);
    });
});

// Valódi YYYY-MM-DD dátum ellenőrzése
const isValidDate = (value) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }
    const parsed = new Date(value + "T00:00:00Z");
    return !isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

// A kérés törzsének ellenőrzése (létrehozás és módosítás közös)
const validateBody = (body) => {
    const { wallet_id, type, amount, frequency, start_date, end_date } = body;

    if (!wallet_id || !type || !amount || !frequency || !start_date) {
        return "Please fill in all required fields!";
    }
    if (!["income", "expense"].includes(type)) {
        return "Invalid transaction type!";
    }
    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) {
        return "Amount must be greater than zero!";
    }
    if (!FREQUENCIES.includes(frequency)) {
        return "Invalid frequency!";
    }
    if (!isValidDate(start_date)) {
        return "Invalid start date!";
    }
    if (end_date && (!isValidDate(end_date) || end_date < start_date)) {
        return "Invalid end date!";
    }
    return null;
};

// Pénztárca és kategória ellenőrzése. Hiba esetén {status, message}-t ad vissza.
const validateRefs = async (userId, walletId, categoryId, type) => {
    const wallets = await query(
        "SELECT id FROM wallets WHERE id = ? AND user_id = ?",
        [walletId, userId]
    );

    if (wallets.length === 0) {
        return { status: 404, message: "Wallet not found!" };
    }

    if (categoryId) {
        const categories = await query(
            `SELECT id FROM categories
             WHERE id = ? AND (user_id = ? OR user_id IS NULL) AND category_type = ?`,
            [categoryId, userId, type]
        );

        if (categories.length === 0) {
            return { status: 400, message: "Invalid category or category type!" };
        }
    }

    return null;
};

const RECURRING_SELECT = `
    SELECT
        r.*,
        w.name AS wallet_name,
        w.currency AS wallet_currency,
        c.name AS category_name,
        c.color AS category_color,
        c.icon AS category_icon
    FROM recurring_transactions r
    INNER JOIN wallets w ON r.wallet_id = w.id
    LEFT JOIN categories c ON r.category_id = c.id
`;


// ISMÉTLŐDŐ TRANZAKCIÓK LEKÉRÉSE
router.get("/", auth, async (req, res) => {
    try {
        const result = await query(
            `${RECURRING_SELECT} WHERE r.user_id = ? ORDER BY r.active DESC, r.next_due ASC, r.id DESC`,
            [req.user.id]
        );

        res.status(200).json({
            message: "Recurring transactions loaded successfully!",
            recurringTransactions: result
        });
    } catch (err) {
        res.status(500).json({
            message: "Recurring transactions loading failed!",
            error: errorMessage(err)
        });
    }
});


// AUTOMATIKUS ESEDÉKES TRANZAKCIÓGENERÁLÁS
// Minden lejárt esedékességhez létrehozza a tranzakciót (nem csak az elsőhöz).
router.post("/generate", auth, async (req, res) => {
    try {
        const today = formatDate(new Date());

        const list = await query(
            `SELECT * FROM recurring_transactions
             WHERE user_id = ? AND active = 1 AND next_due <= ?
             ORDER BY next_due ASC`,
            [req.user.id, today]
        );

        let generated = 0;
        let skipped = 0;

        for (const rec of list) {
            const anchorDay = Number(rec.start_date.slice(8, 10));
            let nextDue = rec.next_due;
            let lastGenerated = rec.last_generated;
            let active = 1;
            let guard = 0;

            while (nextDue <= today && guard++ < 1000) {
                if (rec.end_date && nextDue > rec.end_date) {
                    active = 0;
                    break;
                }

                const insert = await query(
                    `INSERT IGNORE INTO transactions
                     (user_id, wallet_id, category_id, recurring_id, amount, type, note, transaction_date)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                    [rec.user_id, rec.wallet_id, rec.category_id, rec.id,
                     rec.amount, rec.type, rec.note, nextDue]
                );

                if (insert.affectedRows === 1) generated++;
                else skipped++;

                lastGenerated = nextDue;
                nextDue = calculateNextDue(nextDue, rec.frequency, anchorDay);
            }

            if (rec.end_date && nextDue > rec.end_date) {
                active = 0;
            }

            await query(
                `UPDATE recurring_transactions
                 SET last_generated = ?, next_due = ?, active = ?
                 WHERE id = ? AND user_id = ?`,
                [lastGenerated, nextDue, active, rec.id, req.user.id]
            );
        }

        res.status(200).json({
            message: "Recurring transaction generation completed!",
            generated,
            skipped
        });
    } catch (err) {
        res.status(500).json({
            message: "Transaction generation failed!",
            error: errorMessage(err)
        });
    }
});


// ISMÉTLŐDŐ TRANZAKCIÓ LÉTREHOZÁSA
router.post("/", auth, async (req, res) => {
    const validationError = validateBody(req.body);

    if (validationError) {
        return res.status(400).json({ message: validationError });
    }

    const { wallet_id, category_id, type, amount, note, frequency, start_date, end_date } = req.body;

    try {
        const refError = await validateRefs(req.user.id, wallet_id, category_id, type);

        if (refError) {
            return res.status(refError.status).json({ message: refError.message });
        }

        const result = await query(
            `INSERT INTO recurring_transactions
             (user_id, wallet_id, category_id, type, amount, note, frequency, start_date, end_date, next_due)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [req.user.id, wallet_id, category_id || null, type, amount,
             note || null, frequency, start_date, end_date || null, start_date]
        );

        res.status(201).json({
            message: "Recurring transaction created successfully!",
            recurringId: result.insertId
        });
    } catch (err) {
        res.status(500).json({
            message: "Recurring transaction creation failed!",
            error: errorMessage(err)
        });
    }
});


// ISMÉTLŐDŐ TRANZAKCIÓ RÉSZLETEI
router.get("/:id", auth, async (req, res) => {
    try {
        const result = await query(
            `${RECURRING_SELECT} WHERE r.id = ? AND r.user_id = ?`,
            [req.params.id, req.user.id]
        );

        if (result.length === 0) {
            return res.status(404).json({ message: "Recurring transaction not found!" });
        }

        res.status(200).json({
            message: "Recurring transaction loaded successfully!",
            recurringTransaction: result[0]
        });
    } catch (err) {
        res.status(500).json({
            message: "Recurring transaction loading failed!",
            error: errorMessage(err)
        });
    }
});


// ISMÉTLŐDŐ TRANZAKCIÓ MÓDOSÍTÁSA
router.put("/:id", auth, async (req, res) => {
    const validationError = validateBody(req.body);

    if (validationError) {
        return res.status(400).json({ message: validationError });
    }

    const { wallet_id, category_id, type, amount, note, frequency, start_date, end_date } = req.body;

    try {
        const existing = await query(
            "SELECT * FROM recurring_transactions WHERE id = ? AND user_id = ?",
            [req.params.id, req.user.id]
        );

        if (existing.length === 0) {
            return res.status(404).json({ message: "Recurring transaction not found!" });
        }

        const refError = await validateRefs(req.user.id, wallet_id, category_id, type);

        if (refError) {
            return res.status(refError.status).json({ message: refError.message });
        }

        // A következő esedékesség nem íródik felül vakon a kezdő dátummal:
        // ha már generáltunk tranzakciót, az utolsó generált dátumtól számolunk tovább.
        const anchorDay = Number(start_date.slice(8, 10));
        let nextDue = start_date;

        if (existing[0].last_generated) {
            const afterLast = calculateNextDue(existing[0].last_generated, frequency, anchorDay);
            if (afterLast > nextDue) nextDue = afterLast;
        }

        await query(
            `UPDATE recurring_transactions
             SET wallet_id = ?, category_id = ?, type = ?, amount = ?, note = ?,
                 frequency = ?, start_date = ?, end_date = ?, next_due = ?
             WHERE id = ? AND user_id = ?`,
            [wallet_id, category_id || null, type, amount, note || null,
             frequency, start_date, end_date || null, nextDue,
             req.params.id, req.user.id]
        );

        res.status(200).json({
            message: "Recurring transaction updated successfully!",
            next_due: nextDue
        });
    } catch (err) {
        res.status(500).json({
            message: "Recurring transaction update failed!",
            error: errorMessage(err)
        });
    }
});


// ISMÉTLŐDŐ TRANZAKCIÓ AKTIVÁLÁSA / SZÜNETELTETÉSE
router.patch("/:id/status", auth, async (req, res) => {
    const { active } = req.body;

    if (![0, 1, true, false].includes(active)) {
        return res.status(400).json({ message: "Active must be true or false!" });
    }

    try {
        const existing = await query(
            "SELECT * FROM recurring_transactions WHERE id = ? AND user_id = ?",
            [req.params.id, req.user.id]
        );

        if (existing.length === 0) {
            return res.status(404).json({ message: "Recurring transaction not found!" });
        }

        const rec = existing[0];
        let nextDue = rec.next_due;

        // Újraaktiváláskor a szüneteltetés alatt elmaradt esedékességeket
        // nem pótoljuk visszamenőleg, a következő jövőbeli dátumtól folytatjuk.
        if (active) {
            const today = formatDate(new Date());
            const anchorDay = Number(rec.start_date.slice(8, 10));
            let guard = 0;

            while (nextDue < today && guard++ < 5000) {
                nextDue = calculateNextDue(nextDue, rec.frequency, anchorDay);
            }
        }

        await query(
            "UPDATE recurring_transactions SET active = ?, next_due = ? WHERE id = ? AND user_id = ?",
            [active ? 1 : 0, nextDue, req.params.id, req.user.id]
        );

        res.status(200).json({
            message: "Recurring transaction status updated successfully!",
            active: Boolean(active),
            next_due: nextDue
        });
    } catch (err) {
        res.status(500).json({
            message: "Status update failed!",
            error: errorMessage(err)
        });
    }
});


// ISMÉTLŐDŐ TRANZAKCIÓ TÖRLÉSE
router.delete("/:id", auth, async (req, res) => {
    try {
        const result = await query(
            "DELETE FROM recurring_transactions WHERE id = ? AND user_id = ?",
            [req.params.id, req.user.id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Recurring transaction not found!" });
        }

        res.status(200).json({ message: "Recurring transaction deleted successfully!" });
    } catch (err) {
        res.status(500).json({
            message: "Recurring transaction deletion failed!",
            error: errorMessage(err)
        });
    }
});

module.exports = router;
