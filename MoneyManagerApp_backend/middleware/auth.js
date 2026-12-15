
const jwt = require("jsonwebtoken");

const auth = (req, res, next) => {
    const token = req.headers.authorization;

    if (!token || !token.startsWith("Bearer ")) {
        return res.status(401).json({
            message: "Access denied! Token is missing."
        });
    }

    const accessToken = token.split(" ")[1];

    try {
        const decoded = jwt.verify(
            accessToken,
            process.env.JWT_SECRET
        );

        req.user = decoded;
        next();

    } catch (err) {
        return res.status(401).json({
            message: "Invalid or expired token!"
        });
    }
};

module.exports = auth;
