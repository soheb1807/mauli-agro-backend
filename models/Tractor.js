const mongoose = require("mongoose");

const tractorSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    number: { type: String, required: true },
    totalHoursRun: { type: Number, default: 0 },
    nextServiceHour: { type: Number, default: 250 }, // Har 250 ghante baad oil change
    insuranceExpiry: { type: Date }, // Insurance / Passing date
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Tractor", tractorSchema);
