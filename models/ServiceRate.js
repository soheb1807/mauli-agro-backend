const mongoose = require("mongoose");

const serviceRateSchema = new mongoose.Schema({
  serviceName: { type: String, required: true, unique: true },
  defaultRate: { type: Number, default: 0 },
  unitLabel: { type: String, default: "तास" }, // 'तास' ya 'एकर'
});

module.exports = mongoose.model("ServiceRate", serviceRateSchema);
