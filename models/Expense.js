const mongoose = require("mongoose");

const expenseSchema = new mongoose.Schema(
  {
    date: { type: Date, default: Date.now },
    tractor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tractor",
      required: false,
    },
    category: {
      type: String,
      enum: ["Diesel", "Maintenance", "Salary"],
      required: true,
    },
    liters: { type: Number, default: 0 },
    description: { type: String, default: "" },
    amount: { type: Number, required: true },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Expense", expenseSchema);
