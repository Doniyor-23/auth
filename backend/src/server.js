import mongoose from 'mongoose';

const fail = (title, hint) => {
  console.error(`\n❌ ${title}\n   ${hint}\n`);
  process.exit(1);
};

// 1) .env tekshiruvi
let env;
try {
  ({ env } = await import('./auth/env.js'));
} catch (err) {
  fail("Environment o'zgaruvchilari to'liq emas yoki noto'g'ri:", err.message.replace('Invalid auth environment configuration:\n', ''));
}

if (/USER:PASSWORD|CLUSTER/.test(env.MONGODB_URI)) {
  fail("MONGODB_URI hali to'ldirilmagan.", "Atlas'dan olingan manzilni yozing.");
}
if (!env.RESEND_API_KEY || /PASTE/i.test(env.RESEND_API_KEY)) {
  fail("RESEND_API_KEY hali to'ldirilmagan.", 'resend.com → API Keys dan kalit oling.');
}

// 2) MongoDB sozlamalari
const MONGO_OPTIONS = {
  serverSelectionTimeoutMS: 60_000, // server tanlash uchun maksimal kutish (cold start, sekin tarmoq)
  connectTimeoutMS: 30_000,         // TCP ulanish uchun maksimal kutish
  socketTimeoutMS: 45_000,          // so'rov javobi uchun maksimal kutish
  bufferTimeoutMS: 60_000,          // ulanish tayyor bo'lguncha so'rovlar kutadigan vaqt (Netlify 26s dan oldin)
  maxPoolSize: 10,
};
const MAX_ATTEMPTS = 5;
const RETRY_DELAY_MS = 5_000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isAuthError = (err) => err?.codeName === 'AtlasError' || /bad auth|authentication failed/i.test(String(err?.message ?? ''));

mongoose.connection.on('disconnected', () => console.warn('⚠️ MongoDB aloqasi uzildi, qayta ulanmoqda...'));
mongoose.connection.on('reconnected', () => console.log('✅ MongoDB qayta ulandi'));

async function connectWithRetry() {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      await mongoose.connect(env.MONGODB_URI, MONGO_OPTIONS);
      console.log('✅ MongoDB ulandi');
      return;
    } catch (err) {
      if (isAuthError(err)) {
        // Qayta urinish foyda bermaydi: login/parol noto'g'ri
        fail("MongoDB: login yoki parol noto'g'ri.", "Atlas → Database Access da parolni yangilab, MONGODB_URI dagi parolni moslang (parolda <> bo'lmasin).");
      }
      console.error(`⚠️ MongoDB ulanmadi (urinish ${attempt}/${MAX_ATTEMPTS}): ${err?.name}`); // xabar/URI loglanmaydi
      if (attempt === MAX_ATTEMPTS) {
        fail("MongoDB ga ulanib bo'lmadi.", "Atlas → Network Access da 0.0.0.0/0 borligini va MONGODB_URI to'g'riligini tekshiring.");
      }
      await sleep(RETRY_DELAY_MS);
    }
  }
}

// 3) Server avval ishga tushadi (Render portni tez ko'rishi uchun), MongoDB fonda ulanadi
const { default: app } = await import('./app.js');
const port = Number(process.env.PORT) || 5000;

const server = app.listen(port, '0.0.0.0', () => console.log(`🚀 Server ${port}-portda ishga tushdi`));
server.keepAliveTimeout = 65_000; // proxy (Render/Netlify) dan uzunroq bo'lsin
server.headersTimeout = 66_000;

await connectWithRetry();

// 4) To'g'ri to'xtatish (Render SIGTERM yuboradi)
const shutdown = (signal) => {
  console.log(`\n${signal} qabul qilindi, to'xtatilmoqda...`);
  server.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => console.error('⚠️ unhandledRejection:', reason?.name));