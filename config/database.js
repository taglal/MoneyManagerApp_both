const mysql = require("mysql");
require("dotenv").config();

const database = mysql.createPool({
    connectionLimit: 10,
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: Number(process.env.DB_PORT),
    // A DATE típusú mezők "YYYY-MM-DD" szövegként érkeznek, nem JS Date-ként.
    // Így nem tolódik el a dátum időzóna miatt (pl. 2026-12-01 -> 2026-11-30T23:00Z).
    dateStrings: ["DATE"]
});

database.on("connection", () => {
    console.log("New MySQL connection created!");
});

module.exports = database;
