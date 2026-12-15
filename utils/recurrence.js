// Ismétlődő tranzakciók dátumszámítása (YYYY-MM-DD szövegekkel dolgozik).

function formatDate(d) {
    return [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, "0"),
        String(d.getDate()).padStart(2, "0")
    ].join("-");
}

// A következő esedékesség. A havi/éves ismétlődésnél az "anchorDay"
// (a kezdő dátum napja) számít, így pl. jan. 31. -> febr. 28. -> márc. 31.
function calculateNextDue(date, frequency, anchorDay = null) {
    const next = new Date(date + "T12:00:00");
    const day = anchorDay || next.getDate();

    if (frequency === "daily") {
        next.setDate(next.getDate() + 1);
    } else if (frequency === "weekly") {
        next.setDate(next.getDate() + 7);
    } else if (frequency === "monthly") {
        next.setDate(1);
        next.setMonth(next.getMonth() + 1);
        const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
        next.setDate(Math.min(day, lastDay));
    } else if (frequency === "yearly") {
        const month = next.getMonth();
        next.setDate(1);
        next.setFullYear(next.getFullYear() + 1);
        next.setMonth(month);
        const lastDay = new Date(next.getFullYear(), month + 1, 0).getDate();
        next.setDate(Math.min(day, lastDay));
    }

    return formatDate(next);
}

// Az esedékességek listája a [rangeStart, rangeEnd] intervallumban.
// firstDue: az első még nem generált esedékesség (next_due).
function occurrencesInRange(firstDue, frequency, startDate, endDate, rangeStart, rangeEnd, max = 500) {
    const anchorDay = Number(startDate.slice(8, 10));
    const result = [];
    let current = firstDue;
    let guard = 0;

    while (current <= rangeEnd && guard++ < 5000) {
        if (endDate && current > endDate) break;
        if (current >= rangeStart) {
            result.push(current);
            if (result.length >= max) break;
        }
        current = calculateNextDue(current, frequency, anchorDay);
    }

    return result;
}

module.exports = { calculateNextDue, occurrencesInRange, formatDate };
