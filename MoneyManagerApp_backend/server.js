const express = require("express");
const cors = require("cors");
require("dotenv").config();
const app = express();

const usersRoutes = require("./routes/users");
const walletsRoutes = require("./routes/wallets");
const categoriesRoutes = require("./routes/categories");
const transactionsRoutes = require("./routes/transactions");
const recurringRoutes = require("./routes/recurring");
const transfersRoutes = require("./routes/transfers");
const statisticsRoutes = require("./routes/statistics");
const calendarRoutes = require("./routes/calendar");

// MIDDLEWARE
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// API ROUTES
app.use("/api/auth", usersRoutes);
app.use("/api/users", usersRoutes); // régi útvonal, visszafelé kompatibilitás miatt
app.use("/api/wallets", walletsRoutes);
app.use("/api/categories", categoriesRoutes);
app.use("/api/transactions", transactionsRoutes);
app.use("/api/recurring", recurringRoutes);
app.use("/api/transfers", transfersRoutes);
app.use("/api/statistics", statisticsRoutes);
app.use("/api/calendar", calendarRoutes);

// HOME
app.get("/", (req, res) => {
    res.status(200).send("MoneyManager API is running!");
});

// 404 - ismeretlen útvonal
app.use((req, res) => {
    res.status(404).json({ message: "Route not found!" });
});

// Hibás JSON és egyéb váratlan hibák
app.use((err, req, res, next) => {
    if (err && err.type === "entity.parse.failed") {
        return res.status(400).json({ message: "Invalid JSON body!" });
    }

    console.error(err);
    res.status(500).json({ message: "Internal server error!" });
});

// SERVER START
const PORT = process.env.APP_PORT || 3000;

app.listen(PORT, () => {
    console.log(`MoneyManager API running on port http://localhost:${PORT}`);
});
