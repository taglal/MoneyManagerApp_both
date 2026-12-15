
const express = require("express");
const router = express.Router();

const database = require("../config/database");
const auth = require("../middleware/auth");
const { errorMessage } = require("../utils/errors");

// SEGÉDFÜGGVÉNY: PÉNZTÁRCA ÉS KATEGÓRIA ELLENŐRZÉSE
const validateResources = (userId, walletId, categoryId, type, callback) => {

    database.query(
        "SELECT id FROM wallets WHERE id = ? AND user_id = ?",
        [walletId, userId],
        (err, wallets) => {

            if (err) return callback(err);
            if (wallets.length === 0) {
                return callback(null, false, "Wallet not found!");
            }

            if (!categoryId) {
                return callback(null, true);
            }

            const sql = `
                SELECT id
                FROM categories
                WHERE id = ?
                AND (user_id = ? OR user_id IS NULL)
                AND category_type = ?
            `;

            database.query(sql, [categoryId, userId, type], (err, categories) => {

                if (err) return callback(err);

                if (categories.length === 0) {
                    return callback(
                        null,
                        false,
                        "Category not found or category type does not match!"
                    );
                }

                callback(null, true);
            });
        }
    );
};


// Rendezhető oszlopok (a query paraméter -> SQL oszlop)
const SORT_COLUMNS = {
    transaction_date: "t.transaction_date",
    amount: "t.amount",
    created_at: "t.created_at",
    type: "t.type",
    category_name: "c.name",
    wallet_name: "w.name",
    note: "t.note"
};

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const SELECT_FIELDS = `
    t.id,
    t.wallet_id,
    w.name AS wallet_name,
    w.currency AS wallet_currency,
    t.category_id,
    c.name AS category_name,
    c.color AS category_color,
    c.icon AS category_icon,
    t.recurring_id,
    t.amount,
    t.type,
    t.note,
    t.transaction_date,
    t.created_at
`;

const FROM_JOINS = `
    FROM transactions t
    INNER JOIN wallets w ON t.wallet_id = w.id
    LEFT JOIN categories c ON t.category_id = c.id
`;


// TRANZAKCIÓK LEKÉRÉSE SZŰRÉSSEL, KERESÉSSEL, RENDEZÉSSEL ÉS LAPOZÁSSAL
router.get("/", auth, (req, res) => {

    const {
        wallet_id,
        category_id,
        type,
        start_date,
        end_date,
        search,
        page = 1,
        limit = 10,
        sort = "transaction_date",
        order = "DESC"
    } = req.query;

    if (!SORT_COLUMNS[sort]) {
        return res.status(400).json({
            message: "Invalid sorting field!"
        });
    }

    if (type && !["income", "expense"].includes(type)) {
        return res.status(400).json({
            message: "Invalid transaction type!"
        });
    }

    const currentPage = Number(page);
    const pageLimit = Number(limit);

    if (
        !Number.isInteger(currentPage) ||
        currentPage < 1 ||
        !Number.isInteger(pageLimit) ||
        pageLimit < 1 ||
        pageLimit > 100
    ) {
        return res.status(400).json({
            message: "Invalid pagination values!"
        });
    }

    const sortOrder = String(order).toUpperCase();

    if (!["ASC", "DESC"].includes(sortOrder)) {
        return res.status(400).json({
            message: "Invalid sorting order!"
        });
    }

    if (
        (start_date && !DATE_REGEX.test(start_date)) ||
        (end_date && !DATE_REGEX.test(end_date))
    ) {
        return res.status(400).json({
            message: "Invalid date format! Use YYYY-MM-DD."
        });
    }

    // Közös WHERE feltételek (a lista, a darabszám és az összegzés is ezt használja)
    const conditions = ["t.user_id = ?", "w.user_id = ?"];
    const params = [req.user.id, req.user.id];

    if (wallet_id) {
        conditions.push("t.wallet_id = ?");
        params.push(wallet_id);
    }

    if (category_id) {
        conditions.push("t.category_id = ?");
        params.push(category_id);
    }

    if (type) {
        conditions.push("t.type = ?");
        params.push(type);
    }

    if (start_date) {
        conditions.push("t.transaction_date >= ?");
        params.push(start_date);
    }

    if (end_date) {
        conditions.push("t.transaction_date <= ?");
        params.push(end_date);
    }

    if (search && String(search).trim()) {
        const like = "%" + String(search).trim().replace(/[\\%_]/g, "\\$&") + "%";
        conditions.push("(t.note LIKE ? OR c.name LIKE ? OR w.name LIKE ?)");
        params.push(like, like, like);
    }

    const where = conditions.join(" AND ");

    const summarySql = `
        SELECT
            COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END), 0) AS total_income,
            COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0) AS total_expense
        ${FROM_JOINS}
        WHERE ${where}
    `;

    database.query(summarySql, params, (err, summaryResult) => {

        if (err) {
            return res.status(500).json({
                message: "Transaction count failed!",
                error: errorMessage(err)
            });
        }

        const total = summaryResult[0].total;
        const offset = (currentPage - 1) * pageLimit;

        const listSql = `
            SELECT ${SELECT_FIELDS}
            ${FROM_JOINS}
            WHERE ${where}
            ORDER BY ${SORT_COLUMNS[sort]} ${sortOrder}, t.id DESC
            LIMIT ? OFFSET ?
        `;

        database.query(
            listSql,
            [...params, pageLimit, offset],
            (err, result) => {

                if (err) {
                    return res.status(500).json({
                        message: "Transactions loading failed!",
                        error: errorMessage(err)
                    });
                }

                res.status(200).json({
                    message: "Transactions loaded successfully!",
                    pagination: {
                        total,
                        page: currentPage,
                        limit: pageLimit,
                        totalPages: Math.ceil(total / pageLimit)
                    },
                    totals: {
                        income: Number(summaryResult[0].total_income),
                        expense: Number(summaryResult[0].total_expense)
                    },
                    transactions: result
                });
            }
        );
    });
});


// TRANZAKCIÓ RÉSZLETEI
router.get("/:id", auth, (req, res) => {

    const sql = `
        SELECT ${SELECT_FIELDS}
        ${FROM_JOINS}
        WHERE t.id = ? AND t.user_id = ?
    `;

    database.query(sql, [req.params.id, req.user.id], (err, result) => {

        if (err) {
            return res.status(500).json({
                message: "Transaction loading failed!",
                error: errorMessage(err)
            });
        }

        if (result.length === 0) {
            return res.status(404).json({
                message: "Transaction not found!"
            });
        }

        res.status(200).json({
            message: "Transaction loaded successfully!",
            transaction: result[0]
        });
    });
});


// TRANZAKCIÓ LÉTREHOZÁSA
router.post("/", auth, (req, res) => {

    const {
        wallet_id,
        category_id,
        type,
        amount,
        note,
        transaction_date
    } = req.body;

    if (
        !wallet_id ||
        !type ||
        amount === undefined ||
        !transaction_date
    ) {
        return res.status(400).json({
            message: "Wallet, type, amount and transaction date are required!"
        });
    }

    if (!["income", "expense"].includes(type)) {
        return res.status(400).json({
            message: "Type must be income or expense!"
        });
    }

    const numericAmount = Number(amount);

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        return res.status(400).json({
            message: "Amount must be greater than zero!"
        });
    }

    if (isNaN(Date.parse(transaction_date))) {
        return res.status(400).json({
            message: "Invalid transaction date!"
        });
    }

    validateResources(
        req.user.id,
        wallet_id,
        category_id,
        type,
        (err, valid, message) => {

            if (err) {
                return res.status(500).json({
                    message: "Resource validation failed!",
                    error: errorMessage(err)
                });
            }

            if (!valid) {
                return res.status(400).json({
                    message
                });
            }

            const sql = `
                INSERT INTO transactions
                (user_id, wallet_id, category_id, amount, type, note, transaction_date)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `;

            database.query(
                sql,
                [
                    req.user.id,
                    wallet_id,
                    category_id || null,
                    numericAmount,
                    type,
                    note || null,
                    transaction_date
                ],
                (err, result) => {

                    if (err) {
                        return res.status(500).json({
                            message: "Transaction creation failed!",
                            error: errorMessage(err)
                        });
                    }

                    res.status(201).json({
                        message: "Transaction created successfully!",
                        transactionId: result.insertId
                    });
                }
            );
        }
    );
});


// TRANZAKCIÓ MÓDOSÍTÁSA
router.put("/:id", auth, (req, res) => {

    const {
        wallet_id,
        category_id,
        type,
        amount,
        note,
        transaction_date
    } = req.body;

    if (
        !wallet_id ||
        !type ||
        amount === undefined ||
        !transaction_date
    ) {
        return res.status(400).json({
            message: "Please provide all required transaction fields!"
        });
    }

    if (!["income", "expense"].includes(type)) {
        return res.status(400).json({
            message: "Invalid transaction type!"
        });
    }

    const numericAmount = Number(amount);

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        return res.status(400).json({
            message: "Amount must be greater than zero!"
        });
    }

    if (isNaN(Date.parse(transaction_date))) {
        return res.status(400).json({
            message: "Invalid transaction date!"
        });
    }

    const checkSql = `
        SELECT id
        FROM transactions
        WHERE id = ? AND user_id = ?
    `;

    database.query(
        checkSql,
        [req.params.id, req.user.id],
        (err, existing) => {

            if (err) {
                return res.status(500).json({
                    message: "Transaction check failed!",
                    error: errorMessage(err)
                });
            }

            if (existing.length === 0) {
                return res.status(404).json({
                    message: "Transaction not found!"
                });
            }

            validateResources(
                req.user.id,
                wallet_id,
                category_id,
                type,
                (err, valid, message) => {

                    if (err) {
                        return res.status(500).json({
                            message: "Resource validation failed!",
                            error: errorMessage(err)
                        });
                    }

                    if (!valid) {
                        return res.status(400).json({
                            message
                        });
                    }

                    const sql = `
                        UPDATE transactions
                        SET wallet_id = ?,
                            category_id = ?,
                            type = ?,
                            amount = ?,
                            note = ?,
                            transaction_date = ?
                        WHERE id = ? AND user_id = ?
                    `;

                    database.query(
                        sql,
                        [
                            wallet_id,
                            category_id || null,
                            type,
                            numericAmount,
                            note || null,
                            transaction_date,
                            req.params.id,
                            req.user.id
                        ],
                        (err) => {

                            if (err) {
                                return res.status(500).json({
                                    message: "Transaction update failed!",
                                    error: errorMessage(err)
                                });
                            }

                            res.status(200).json({
                                message: "Transaction updated successfully!"
                            });
                        }
                    );
                }
            );
        }
    );
});


// TRANZAKCIÓ TÖRLÉSE
router.delete("/:id", auth, (req, res) => {

    const sql = `
        DELETE FROM transactions
        WHERE id = ? AND user_id = ?
    `;

    database.query(
        sql,
        [req.params.id, req.user.id],
        (err, result) => {

            if (err) {
                return res.status(500).json({
                    message: "Transaction deletion failed!",
                    error: errorMessage(err)
                });
            }

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    message: "Transaction not found!"
                });
            }

            res.status(200).json({
                message: "Transaction deleted successfully!"
            });
        }
    );
});

module.exports = router;
