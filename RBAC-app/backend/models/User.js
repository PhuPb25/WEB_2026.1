const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, trim: true, lowercase: true, match: /^\S+@\S+\.\S+$/ },
  fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  phone: {
    type: String,
    default: null,
    validate: (value) => value === null || /^\+[1-9]\d{7,14}$/.test(value),
  },
  passwordHash: { type: String, required: true, select: false },
  status: { type: String, enum: ["active", "locked", "deleted"], default: "active" },
  roles: [{ type: mongoose.Schema.Types.ObjectId, ref: "Role" }],
  lastLoginAt: { type: Date, default: null },
}, { timestamps: true });

userSchema.index({ roles: 1, status: 1 });
module.exports = mongoose.model("User", userSchema);
