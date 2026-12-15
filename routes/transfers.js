
const express = require("express");
const router = express.Router();

const database = require("../config/database");
const auth = require("../middleware/auth");
const { errorMessage } = require("../utils/errors");

// ADATBÁZIS-LEKÉRDEZÉS PROMISE FORMÁBAN
const query = (connection, sql, params = []) => {
    return new Promise((resolve, reject) => {
        connection.query(sql, params, (err, results) => {
            if (err) {
                reject(err);
            } else {
                resolve(results);
            }
        });
    });
};

// DÁTUM ELLENŐRZÉSE
const isValidDate = (date) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return false;
    }

    const parsedDate = new Date(date + "T00:00:00Z");

    return !isNaN(parsedDate.getTime()) &&
        parsedDate.toISOString().slice(0, 10) === date;
};


// ÁTVEZETÉSEK LEKÉRÉSE
router.get("/", auth, (req, res) => {

    const sql = `
        SELECT
            t.*,
            sw.name AS source_wallet_name,
            tw.name AS target_wallet_name,
            sw.currency AS source_currency,
            tw.currency AS target_currency
        FROM transfers t
        INNER JOIN wallets sw
            ON t.source_wallet_id = sw.id
        INNER JOIN wallets tw
            ON t.target_wallet_id = tw.id
        WHERE t.user_id = ?
        ORDER BY t.transfer_date DESC, t.id DESC
    `;

    database.query(sql, [req.user.id], (err, results) => {

        if (err) {
            return res.status(500).json({
                message: "Error loading transfers!",
                error: errorMessage(err)
            });
        }

        res.status(200).json({
            message: "Transfers loaded successfully!",
            transfers: results
        });
    });
});


// ÚJ ÁTVEZETÉS LÉTREHOZÁSA
router.post("/", auth, async (req, res) => {

    const {
        source_wallet_id,
        target_wallet_id,
        sent_amount,
        received_amount,
        transfer_date,
        note
    } = req.body;

    if (
        !source_wallet_id ||
        !target_wallet_id ||
        sent_amount === undefined ||
        !transfer_date
    ) {
        return res.status(400).json({
            message: "Source wallet, target wallet, sent amount and transfer date are required!"
        });
    }

    const sourceId = Number(source_wallet_id);
    const targetId = Number(target_wallet_id);
    const sentAmount = Number(sent_amount);
    const receivedAmount =
        received_amount === undefined
            ? sentAmount
            : Number(received_amount);

    if (
        !Number.isInteger(sourceId) ||
        !Number.isInteger(targetId) ||
        sourceId <= 0 ||
        targetId <= 0
    ) {
        return res.status(400).json({
            message: "Invalid wallet ID!"
        });
    }

    if (sourceId === targetId) {
        return res.status(400).json({
            message: "Source and target wallets must be different!"
        });
    }

    if (
        !Number.isFinite(sentAmount) ||
        !Number.isFinite(receivedAmount) ||
        sentAmount <= 0 ||
        receivedAmount <= 0
    ) {
        return res.status(400).json({
            message: "Transfer amounts must be positive numbers!"
        });
    }

    if (!isValidDate(transfer_date)) {
        return res.status(400).json({
            message: "Invalid transfer date!"
        });
    }

    let connection;

    try {

        connection = await new Promise((resolve, reject) => {
            database.getConnection((err, conn) => {
                if (err) reject(err);
                else resolve(conn);
            });
        });

        await new Promise((resolve, reject) => {
            connection.beginTransaction(err => {
                if (err) reject(err);
                else resolve();
            });
        });

        // PÉNZTÁRCÁK TULAJDONJOGÁNAK ELLENŐRZÉSE
        const wallets = await query(
            connection,
            `
                SELECT id, currency
                FROM wallets
                WHERE id IN (?, ?)
                AND user_id = ?
                FOR UPDATE
            `,
            [sourceId, targetId, req.user.id]
        );

        if (wallets.length !== 2) {
            await new Promise(resolve => {
                connection.rollback(() => resolve());
            });

            return res.status(404).json({
                message: "One or both wallets were not found!"
            });
        }

        const sourceWallet = wallets.find(
            wallet => wallet.id === sourceId
        );

        const targetWallet = wallets.find(
            wallet => wallet.id === targetId
        );

        // AZONOS PÉNZNEM ESETÉN AZ ÖSSZEGEK EGYEZZENEK
        if (
            sourceWallet.currency === targetWallet.currency &&
            sentAmount !== receivedAmount
        ) {
            await new Promise(resolve => {
                connection.rollback(() => resolve());
            });

            return res.status(400).json({
                message: "For wallets with the same currency, sent and received amounts must be equal!"
            });
        }

// FORRÁSPÉNZTÁRCA TÉNYLEGES EGYENLEGÉNEK ELLENŐRZÉSE
const balanceResult = await query(
    connection,
    `
        SELECT
            w.opening_balance

            + COALESCE((
                SELECT SUM(
                    CASE
                        WHEN t.type = 'income' THEN t.amount
                        WHEN t.type = 'expense' THEN -t.amount
                        ELSE 0
                    END
                )
                FROM transactions t
                WHERE t.wallet_id = w.id
                AND t.user_id = w.user_id
            ), 0)

            + COALESCE((
                SELECT SUM(tr.received_amount)
                FROM transfers tr
                WHERE tr.target_wallet_id = w.id
                AND tr.user_id = w.user_id
            ), 0)

            - COALESCE((
                SELECT SUM(tr.sent_amount)
                FROM transfers tr
                WHERE tr.source_wallet_id = w.id
                AND tr.user_id = w.user_id
            ), 0) AS balance

        FROM wallets w
        WHERE w.id = ?
        AND w.user_id = ?
    `,
    [sourceId, req.user.id]
);

const sourceBalance = Number(balanceResult[0].balance);

if (sentAmount > sourceBalance) {
    await new Promise(resolve => {
        connection.rollback(() => resolve());
    });

    return res.status(400).json({
        message: "Insufficient wallet balance!",
        balance: sourceBalance,
        requested: sentAmount
    });
}

// ÁTVEZETÉS MENTÉSE
const result = await query(
    connection,
    `
        INSERT INTO transfers (
            user_id,
            source_wallet_id,
            target_wallet_id,
            sent_amount,
            received_amount,
            transfer_date,
            note
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    [
        req.user.id,
        sourceId,
        targetId,
        sentAmount,
        receivedAmount,
        transfer_date,
        note || null
    ]
);

// TRANZAKCIÓ VÉGLEGESÍTÉSE
await new Promise((resolve, reject) => {
    connection.commit(err => {
        if (err) reject(err);
        else resolve();
    });
});

res.status(201).json({
    message: "Transfer created successfully!",
    transferId: result.insertId
});

} catch (err) {

    if (connection) {
        await new Promise(resolve => {
            connection.rollback(() => resolve());
        });
    }

    res.status(500).json({
        message: "Error creating transfer!",
        error: errorMessage(err)
    });

} finally {

    if (connection) {
        connection.release();
    }
}
});


// ÁTVEZETÉS TÖRLÉSE
router.delete("/:id", auth, async (req, res) => {

    const transferId = Number(req.params.id);

    if (!Number.isInteger(transferId) || transferId <= 0) {
        return res.status(400).json({
            message: "Invalid transfer ID!"
        });
    }

    let connection;

    try {

        connection = await new Promise((resolve, reject) => {
            database.getConnection((err, conn) => {
                if (err) reject(err);
                else resolve(conn);
            });
        });

        await new Promise((resolve, reject) => {
            connection.beginTransaction(err => {
                if (err) reject(err);
                else resolve();
            });
        });

        const transfers = await query(
            connection,
            `
                SELECT id
                FROM transfers
                WHERE id = ?
                AND user_id = ?
                FOR UPDATE
            `,
            [transferId, req.user.id]
        );

        if (transfers.length === 0) {
            await new Promise(resolve => {
                connection.rollback(() => resolve());
            });

            return res.status(404).json({
                message: "Transfer not found!"
            });
        }

        await query(
            connection,
            `
                DELETE FROM transfers
                WHERE id = ?
                AND user_id = ?
            `,
            [transferId, req.user.id]
        );

        await new Promise((resolve, reject) => {
            connection.commit(err => {
                if (err) reject(err);
                else resolve();
            });
        });

        res.status(200).json({
            message: "Transfer deleted successfully!"
        });

    } catch (err) {

        if (connection) {
            await new Promise(resolve => {
                connection.rollback(() => resolve());
            });
        }

        res.status(500).json({
            message: "Error deleting transfer!",
            error: errorMessage(err)
        });

    } finally {

        if (connection) {
            connection.release();
        }
    }
});

module.exports = router;
