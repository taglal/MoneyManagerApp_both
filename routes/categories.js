const express = require("express");
const router = express.Router();

const database = require("../config/database");
const auth = require("../middleware/auth");
const { errorMessage } = require("../utils/errors");

const COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

// KATEGÓRIÁK LEKÉRÉSE
router.get("/", auth, (req, res) => {

    const sql = `
        SELECT *
        FROM categories
        WHERE user_id = ? OR user_id IS NULL
        ORDER BY category_type, name
    `;

    database.query(sql, [req.user.id], (err, result) => {

        if (err) {
            return res.status(500).json({
                message: "Categories loading failed!",
                error: errorMessage(err)
            });
        }

        res.status(200).json({
            message: "Categories loaded successfully!",
            categories: result
        });

    });

});

// KATEGÓRIA LÉTREHOZÁSA
router.post("/", auth, (req, res) => {

    const { name, category_type, icon, color } = req.body;

    if (!name || !category_type) {
        return res.status(400).json({
            message: "Name and category type are required!"
        });
    }

    if (!["income", "expense"].includes(category_type)) {
        return res.status(400).json({
            message: "Category type must be income or expense!"
        });
    }

    if (color && !COLOR_REGEX.test(color)) {
        return res.status(400).json({
            message: "Color must be a hex value like #28a745!"
        });
    }

    const sql = `
        INSERT INTO categories
        (user_id, name, category_type, icon, color, is_default)
        VALUES (?, ?, ?, ?, ?, 0)
    `;

    database.query(
        sql,
        [
            req.user.id,
            String(name).trim(),
            category_type,
            icon || null,
            color || null
        ],
        (err, result) => {

            if (err) {
                return res.status(500).json({
                    message: "Category creation failed!",
                    error: errorMessage(err)
                });
            }

            res.status(201).json({
                message: "Category created successfully!",
                categoryId: result.insertId
            });

        }
    );

});

// KATEGÓRIA MÓDOSÍTÁSA
router.put("/:id", auth, (req, res) => {

    const { name, category_type, icon, color } = req.body;
    const categoryId = req.params.id;

    if (!name || !category_type) {
        return res.status(400).json({
            message: "Name and category type are required!"
        });
    }

    if (!["income", "expense"].includes(category_type)) {
        return res.status(400).json({
            message: "Category type must be income or expense!"
        });
    }

    if (color && !COLOR_REGEX.test(color)) {
        return res.status(400).json({
            message: "Color must be a hex value like #28a745!"
        });
    }

    const sql = `
        UPDATE categories
        SET name = ?, category_type = ?, icon = ?, color = ?
        WHERE id = ? AND user_id = ? AND is_default = 0
    `;

    database.query(
        sql,
        [
            name,
            category_type,
            icon || null,
            color || null,
            categoryId,
            req.user.id
        ],
        (err, result) => {

            if (err) {
                return res.status(500).json({
                    message: "Category update failed!",
                    error: errorMessage(err)
                });
            }

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    message: "Category not found or cannot be modified!"
                });
            }

            res.status(200).json({
                message: "Category updated successfully!"
            });

        }
    );

});

// KATEGÓRIA TÖRLÉSE
router.delete("/:id", auth, (req, res) => {

    const categoryId = req.params.id;

    // Ellenőrizzük, hogy a kategória a felhasználóé-e
    const checkSql = `
        SELECT id
        FROM categories
        WHERE id = ? AND user_id = ? AND is_default = 0
    `;

    database.query(
        checkSql,
        [categoryId, req.user.id],
        (err, result) => {

            if (err) {
                return res.status(500).json({
                    message: "Category check failed!",
                    error: errorMessage(err)
                });
            }

            if (result.length === 0) {
                return res.status(404).json({
                    message: "Category not found or cannot be deleted!"
                });
            }

            // Ellenőrizzük, használják-e tranzakciók a kategóriát
            const transactionSql = `
                SELECT COUNT(*) AS total
                FROM transactions
                WHERE category_id = ?
            `;

            database.query(
                transactionSql,
                [categoryId],
                (err, transactionResult) => {

                    if (err) {
                        return res.status(500).json({
                            message: "Transaction check failed!",
                            error: errorMessage(err)
                        });
                    }

                    if (transactionResult[0].total > 0) {
                        return res.status(409).json({
                            message: "Category is already used by transactions and cannot be deleted!"
                        });
                    }

                    // Kategória törlése
                    const deleteSql = `
                        DELETE FROM categories
                        WHERE id = ? AND user_id = ?
                    `;

                    database.query(
                        deleteSql,
                        [categoryId, req.user.id],
                        (err, deleteResult) => {

                            if (err) {
                                return res.status(500).json({
                                    message: "Category deletion failed!",
                                    error: errorMessage(err)
                                });
                            }

                            if (deleteResult.affectedRows === 0) {
                                return res.status(404).json({
                                    message: "Category not found!"
                                });
                            }

                            res.status(200).json({
                                message: "Category deleted successfully!"
                            });

                        }
                    );

                }
            );

        }
    );

});

module.exports = router;