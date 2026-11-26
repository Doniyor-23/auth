// Defence in depth against NoSQL operator injection ({"email": {"$gt": ""}}).
// Zod's z.string() already rejects objects; this strips operator keys before anything else sees them.
const clean = (obj) => {
  if (!obj || typeof obj !== 'object') return;
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.')) delete obj[key];
    else clean(obj[key]);
  }
};

export const sanitize = (req, _res, next) => {
  clean(req.body);
  next();
};
