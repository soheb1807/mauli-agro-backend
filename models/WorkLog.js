const mongoose = require("mongoose");

const workLogSchema = new mongoose.Schema(
  {
    date: { type: Date, default: Date.now },
    client: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Client",
      required: true,
    },
    tractor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tractor",
      required: true,
    },
    worker: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Worker",
      required: true,
    },
    serviceType: {
      type: String,
      enum: [
        "नांगरणी",
        "रोटावेटर",
        "पेरणी",
        "ट्रॉली वाहतूक",
        "मळणी",
        "सरी",
        "खुरूट",
        "रोटरेझर",
        "इतर काम",
      ],
      required: true,
    },
    hoursOrUnits: { type: Number, required: true }, // Kitne ghante ya acre kaam hua
    rate: { type: Number, required: true },
    totalBill: { type: Number, required: true },
    paidNow: { type: Number, default: 0 },
    workerCommission: { type: Number, default: 0 },
    note: { type: String, default: "" },
  },
  { timestamps: true },
);

module.exports = mongoose.model("WorkLog", workLogSchema);
