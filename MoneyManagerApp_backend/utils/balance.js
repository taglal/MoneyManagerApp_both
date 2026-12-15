// Egy pénztárca aktuális egyenlegének SQL-kifejezése.
// Használat: SELECT w.*, ${BALANCE_SQL} AS balance FROM wallets w ...
// (a lekérdezésben a pénztárca tábla aliasa kötelezően "w")
const BALANCE_SQL = `(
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
    ), 0)
    + COALESCE((
        SELECT SUM(tr.received_amount)
        FROM transfers tr
        WHERE tr.target_wallet_id = w.id
    ), 0)
    - COALESCE((
        SELECT SUM(tr.sent_amount)
        FROM transfers tr
        WHERE tr.source_wallet_id = w.id
    ), 0)
)`;

module.exports = { BALANCE_SQL };
