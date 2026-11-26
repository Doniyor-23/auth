# Auth tizimi (email tasdiqlash + JWT + 60s inactivity logout)

`backend/` — Node + Express + MongoDB · `frontend/` — React + Vite + Tailwind

## 1. Faqat `backend/.env` ni to'ldiring
Faylni VS Code'da oching. Faqat **3 ta qator** to'ldiriladi (secretlar tayyor):

| Qator | Qayerdan olinadi |
|---|---|
| `MONGODB_URI` | Atlas → **Connect → Drivers** dan manzilni oling. `<db_password>` o'rniga o'z parolingizni yozing (`<` `>` belgilarisiz). `.net/` dan keyin `mydb` bo'lsin. |
| `RESEND_API_KEY` | resend.com → **API Keys → Create API Key** |
| `EMAIL_FROM` | Sinov uchun `onboarding@resend.dev` qolsin |

Atlas'da ikkita narsa tayyor bo'lsin: **Database Access** da foydalanuvchi (parol faqat harf+raqam bo'lsa yaxshi) va **Network Access** da `0.0.0.0/0`.

## 2. Ishga tushirish (bitta papkada, 2 buyruq)
Terminalni **shu papkada** (`auth-system`) oching:
```bash
npm run setup     # faqat birinchi marta: hamma paketlarni o'rnatadi
npm run dev       # backend + frontend birga ishga tushadi
```
Brauzerda oching: **http://localhost:5173**

Kutilgan natija terminalda: `✅ MongoDB ulandi`, `✅ API tayyor: http://localhost:5000` va `Local: http://localhost:5173/`.

## 3. Sinash
1. **Sign up** → ro'yxatdan o'ting.
2. Emailga 6 xonali kod keladi (5 daqiqa amal qiladi) → kiriting.
3. Login qiling → "Salom, ..." sahifasi.
4. 60 soniya hech narsa qilmang → login sahifasiga o'tadi va "Your session has expired due to inactivity…" chiqadi.

⚠️ `EMAIL_FROM=onboarding@resend.dev` bilan kod **faqat Resend akkauntingizga ro'yxatdan o'tgan o'z emailingizga** keladi. Boshqa manzillar uchun resend.com → Domains da o'z domeningizni tasdiqlang va `EMAIL_FROM=Nom <no-reply@domeningiz.uz>` qiling.

## Xatolar bo'lsa
| Terminalda | Sabab |
|---|---|
| `MONGODB_URI hali to'ldirilmagan` | `.env` da Atlas manzili yozilmagan |
| `MongoDB: login yoki parol noto'g'ri` | Atlas parolini yangilang, `.env` dagi parolni moslang (parolda `<>`, `@`, `#`, `/` bo'lmasin) |
| `MongoDB ga ulanib bo'lmadi` | Atlas → Network Access → `0.0.0.0/0` qo'shing |
| `Port 5173 is already in use` | Boshqa Vite ochiq turibdi, uni yoping (port qat'iy, chunki backend shu manzilga ruxsat beradi) |
| Brauzerda `CSRF_REJECTED` | Saytni `127.0.0.1` emas, aynan `http://localhost:5173` orqali oching |
| Email kelmayapti | Spam papkasi; `onboarding@resend.dev` faqat o'z emailingizga yuboradi; terminalda `Resend error: name=...` qatoriga qarang |

`.env` ni o'zgartirsangiz, `Ctrl+C` bosib `npm run dev` ni qayta ishga tushiring.

## Qanday himoyalangan (qisqacha)
- Parol bcrypt bilan hash; email kodi HMAC bilan hash (5 daqiqa, 5 urinish, 60s cooldown, rate limit).
- Access token 15 daqiqa (faqat xotirada), refresh token 7 kun (`HttpOnly` cookie, DB'da hash, har safar rotation, qayta ishlatilsa session o'chadi).
- Tokenlar URL'da hech qachon yo'q. CSRF himoyasi, Helmet, CORS, Zod validatsiya, login rate limit va account lock.
- Inactivity: 60s faolsiz bo'lsa logout (barcha tablarda); server ham tekshiradi (60s + 15s grace); sahifani refresh qilish yoki brauzerni yopib-ochish timer'ni nollamaydi.

## O'z route'laringizni himoyalash
Backend (`backend/src/app.js`): `app.get('/api/x', authenticate, handler)`.
Frontend: sahifani `<Route element={<ProtectedRoute />}>` ichiga qo'ying, API chaqiruvlarida `import { api } from './auth'` ishlating.

## Testlar (ixtiyoriy)
```bash
cd backend && npm i -D supertest mongodb-memory-server && npm test
```
