// Fejlesztői módban a részletes hibaüzenetet is visszaadjuk,
// éles (production) környezetben nem szivárogtatunk belső információt.
function errorMessage(err) {
    if (process.env.NODE_ENV === "production") {
        return undefined;
    }
    return err && err.message ? err.message : String(err);
}

module.exports = { errorMessage };
