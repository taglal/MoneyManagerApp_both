# MoneyManager – Backend (Node.js + Express + MySQL/MariaDB)

Személyes pénzügyi nyilvántartó REST API. A frontend (Angular) ezzel kommunikál, az adatbázishoz közvetlenül nem fér hozzá.

## Telepítés és indítás

1. Adatbázis létrehozása (XAMPP / MariaDB / MySQL):
   ```sql
   CREATE DATABASE money_manager CHARACTER SET utf8mb4 COLLATE utf8mb4_hungarian_ci;
   ```
2. Táblák és (opcionálisan) tesztadatok betöltése, az `utf8mb4` karakterkészlettel:
   ```bash
   mysql -u root --default-character-set=utf8mb4 money_manager < database/schema.sql
   mysql -u root --default-character-set=utf8mb4 money_manager < database/test_data.sql
   ```
   phpMyAdminban: *Importálás* → a fájl kiválasztása (karakterkészlet: utf-8).
3. Környezeti változók: másold le a `.env.example` fájlt `.env` néven, és töltsd ki.
4. Függőségek és indítás:
   ```bash
   npm install
   npm run dev     # fejlesztés (nodemon)
   npm start       # normál indítás
   ```
Az API alapértelmezetten a `http://localhost:3000` címen fut.

**Tesztfelhasználók** (a `test_data.sql` után): `demo@moneymanager.local` és `demo2@moneymanager.local`, jelszó: `test123`.
Új regisztrációhoz legalább 8 karakteres jelszó kell.

## Hitelesítés

A bejelentkezés JWT-tokent ad vissza, amit minden védett kérésben ide kell küldeni:
`Authorization: Bearer <token>`. A token 1 napig érvényes.

## Végpontok

| Csoport | Végpont | Leírás |
|---|---|---|
| Auth | `POST /api/auth/register` | Regisztráció (`name, email, password, confirmPassword`) |
| | `POST /api/auth/login` | Bejelentkezés → `token`, `user` |
| | `GET /api/auth/profile` | Profil (név, e-mail, regisztráció dátuma) |
| | `PUT /api/auth/profile` | Név és e-mail módosítása → új `token` + `user` |
| Pénztárcák | `GET/POST /api/wallets` | Lista (**`balance` mezővel**) / létrehozás |
| | `GET/PUT/DELETE /api/wallets/:id` | Részletek / módosítás / törlés |
| | `GET /api/wallets/:id/balance` | Aktuális egyenleg |
| Kategóriák | `GET/POST /api/categories` | Lista / létrehozás (`name, category_type, icon, color`) |
| | `PUT/DELETE /api/categories/:id` | Módosítás / törlés (alapértelmezett nem módosítható) |
| Tranzakciók | `GET /api/transactions` | Lista, lásd lent |
| | `GET/PUT/DELETE /api/transactions/:id`, `POST /api/transactions` | |
| Rendszeres | `GET/POST /api/recurring` | Lista (pénztárca- és kategórianévvel) / létrehozás |
| | `GET/PUT/DELETE /api/recurring/:id` | |
| | `PATCH /api/recurring/:id/status` | Aktiválás / szüneteltetés (`{"active": true}`) |
| | `POST /api/recurring/generate` | Az esedékes tranzakciók legenerálása |
| Átvezetések | `GET/POST /api/transfers`, `DELETE /api/transfers/:id` | |
| Statisztikák | `GET /api/statistics/dashboard` | Kezdőoldal egy hívásban |
| | `GET /api/statistics/summary` | Összes bevétel/kiadás, legnagyobb kiadás, napi és havi átlag |
| | `GET /api/statistics/monthly` | Havi bontás (`year=2026` esetén mind a 12 hónap) |
| | `GET /api/statistics/categories` | Kategóriánként (`type=expense\|income`) |
| | `GET /api/statistics/balance-history` | Egyenlegváltozás (`history` és napi `daily`) |
| | `GET /api/statistics/wallets`, `/top-expenses` | Pénztárcánkénti adatok, legnagyobb kiadások |
| Naptár | `GET /api/calendar?start=&end=` | Tranzakciók, átvezetések és tervezett események |

### Tranzakciólista paraméterei

`GET /api/transactions?...`

| Paraméter | Jelentés |
|---|---|
| `search` | Keresés a megjegyzésben, a kategória- és a pénztárcanévben |
| `type` | `income` vagy `expense` |
| `wallet_id`, `category_id` | Szűrés pénztárcára / kategóriára |
| `start_date`, `end_date` | Dátumintervallum (`YYYY-MM-DD`) |
| `sort` | `transaction_date`, `amount`, `created_at`, `type`, `category_name`, `wallet_name`, `note` |
| `order` | `ASC` vagy `DESC` |
| `page`, `limit` | Lapozás (`limit` legfeljebb 100) |

A válasz tartalmazza a `pagination` objektumot és a szűrt találatok `totals` (`income`, `expense`) összegét is.
A tranzakciók `wallet_name`, `category_name`, `category_color`, `category_icon` mezőket is kapnak.

### Statisztikák szűrői

A `summary`, `monthly`, `categories`, `top-expenses`, `wallets` végpontok ezeket fogadják:
`start_date`, `end_date`, `wallet_id`, `category_id`.

### Naptár eseménytípusok

Az `event_type` értéke: `transaction` (megtörtént), `transfer` (átvezetés) vagy `planned` (az aktív rendszeres
tranzakciókból számolt tervezett esemény). Színezéshez: `type` (`income`/`expense`) és `event_type`/`status`.

## Tudnivalók

- A `DATE` mezők `YYYY-MM-DD` szövegként érkeznek, ezért nem tolódnak el időzóna miatt.
- A különböző pénznemű pénztárcák egyenlegei a dashboardon **nincsenek átváltva**; a `summary.balances_by_currency`
  pénznemenként is megadja az összeget.
- Élesben állítsd be a `NODE_ENV=production` értéket, így a hibaválaszok nem adnak ki belső részleteket.
- Kipróbálható a `test-api.http` fájllal (VS Code REST Client).
