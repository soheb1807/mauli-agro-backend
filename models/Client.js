const mongoose = require("mongoose");

const clientSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    village: { type: String, default: "" },
    phone: { type: String, required: true, unique: true },
    balance: { type: Number, default: 0 }, // +ve = Baaki (Udhaar), -ve = Advance
  },
  { timestamps: true },
);

module.exports = mongoose.model("Client", clientSchema);
