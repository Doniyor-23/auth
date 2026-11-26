import mongoose from 'mongoose';

const fail = (title, hint) => {
  console.error(`\n❌ ${title}\n   ${hint}\n`);
  process.exit(1);
};

// 1) .env tekshiruvi (tushunarli xabar bilan)
let env;
try {
  ({ env } = await import('./auth/env.js'));
} catch (err) {
  fail('.env fayli to\'liq emas yoki noto\'g\'ri:', err.message.replace('Invalid auth environment configuration:\n', ''));
}

if (/USER:PASSWORD|CLUSTER/.test(env.MONGODB_URI)) {
  fail('backend/.env da MONGODB_URI hali to\'ldirilmagan.', 'Atlas\'dan olingan manzilni yozing (README.md ga qarang).');
}
if (!env.RESEND_API_KEY || /PASTE/i.test(env.RESEND_API_KEY)) {
  fail('backend/.env da RESEND_API_KEY hali to\'ldirilmagan.', 'resend.com → API Keys dan kalit oling va yozing.');
}

// 2) MongoDB
try {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
} catch (err) {
  const msg = String(err?.message ?? '');
  if (err?.codeName === 'AtlasError' || /bad auth|authentication failed/i.test(msg)) {
    fail('MongoDB: login yoki parol noto\'g\'ri.', 'Atlas → Database Access da parolni yangilab, MONGODB_URI dagi parolni moslang (parolda <> bo\'lmasin).');
  }
  fail('MongoDB ga ulanib bo\'lmadi.', 'Atlas → Network Access da 0.0.0.0/0 (Allow access from anywhere) borligini va internet ishlayotganini tekshiring.');
}
console.log('✅ MongoDB ulandi');

// 3) Server
const { default: app } = await import('./app.js');
const port = Number(process.env.PORT) || 5000;
app.listen(port, () => console.log(`✅ API tayyor: http://localhost:${port}`));
