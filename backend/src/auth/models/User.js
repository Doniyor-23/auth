import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    password: { type: String, required: true, select: false }, // bcrypt hash
    isEmailVerified: { type: Boolean, default: false },
    // Extend this enum to match your app (e.g. 'patient', 'doctor'). Never accept role from the client.
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    failedLoginAttempts: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, default: null, select: false },
  },
  { timestamps: true }
);

export const User = mongoose.model('User', userSchema);

export const publicUser = (u) => ({
  id: String(u._id),
  name: u.name,
  email: u.email,
  role: u.role,
  isEmailVerified: u.isEmailVerified,
  createdAt: u.createdAt,
});
