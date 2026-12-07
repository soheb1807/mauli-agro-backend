const mongoose = require("mongoose");

const workerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    phone: { type: String, default: "" },
    salaryType: {
      type: String,
      enum: ["hourly", "monthly"],
      default: "hourly",
    }, // Naya Field
    commissionPerHour: { type: Number, default: 0 }, // Hourly driver ke liye
    monthlySalary: { type: Number, default: 0 }, // Monthly driver ke liye
    totalCommissionEarned: { type: Number, default: 0 }, // Total Earned (Commission + Monthly Salary)
    totalPaid: { type: Number, default: 0 },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Worker", workerSchema);
