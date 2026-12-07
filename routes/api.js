const express = require("express");
const router = express.Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const auth = require("../middleware/auth");
const { generateMarathiSMS } = require("../utils/smsHelper");

const Admin = require("../models/Admin");
const Tractor = require("../models/Tractor");
const Client = require("../models/Client");
const Worker = require("../models/Worker");
const WorkLog = require("../models/WorkLog");
const Expense = require("../models/Expense");
const Transaction = require("../models/Transaction");
const ServiceRate = require("../models/ServiceRate");

// ==================== 1. AUTH ROUTES ====================

router.post("/auth/register", async (req, res) => {
  try {
    const { name, phone, password } = req.body;
    if (!name || !phone || !password) {
      return res.status(400).json({ message: "कृपया सर्व माहिती भरा" });
    }

    const existing = await Admin.findOne({ phone });
    if (existing) {
      return res.status(400).json({ message: "हा नंबर आधीच नोंदवलेला आहे" });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(String(password), salt);

    const admin = new Admin({ name, phone, password: hashedPassword });
    await admin.save();

    res.status(201).json({ message: "Admin तयार झाला", adminId: admin._id });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/auth/login", async (req, res) => {
  try {
    const { phone, password } = req.body;
    const admin = await Admin.findOne({ phone });
    if (!admin)
      return res
        .status(400)
        .json({ message: "चुकीचा मोबाईल नंबर किंवा पासवर्ड" });

    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch)
      return res
        .status(400)
        .json({ message: "चुकीचा मोबाईल नंबर किंवा पासवर्ड" });

    const token = jwt.sign({ id: admin._id }, process.env.JWT_SECRET, {
      expiresIn: "30d",
    });
    res.json({
      token,
      admin: { id: admin._id, name: admin.name, phone: admin.phone },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== 2. DASHBOARD & REPORTS ====================

router.get("/dashboard", auth, async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    let dateFilter = {};
    if (startDate && endDate) {
      dateFilter = {
        date: {
          $gte: new Date(new Date(startDate).setHours(0, 0, 0)),
          $lte: new Date(new Date(endDate).setHours(23, 59, 59)),
        },
      };
    }

    // 1. Total Baaki (Udhaar) & Total Advance across all clients
    const clients = await Client.find();
    let totalPendingBaaki = 0;
    let totalAdvance = 0;
    clients.forEach((c) => {
      if (c.balance > 0) totalPendingBaaki += c.balance;
      if (c.balance < 0) totalAdvance += Math.abs(c.balance);
    });

    // 2. WorkLogs, Expenses & Cash Received for selected period
    const workLogs = await WorkLog.find(dateFilter).populate(
      "tractor client worker",
    );
    const expenses = await Expense.find(dateFilter).populate("tractor");
    const transactions = await Transaction.find(dateFilter);
    const serviceRates = await ServiceRate.find();

    // Map serviceName -> unitLabel ("तास" or "एकर")
    const serviceUnitMap = {};
    serviceRates.forEach((r) => {
      serviceUnitMap[r.serviceName] = r.unitLabel || "तास";
    });

    const totalBilling = workLogs.reduce((sum, w) => sum + w.totalBill, 0);
    const totalCashReceived = transactions
      .filter(
        (t) => t.type === "Payment_Received" || t.type === "Advance_Received",
      )
      .reduce((sum, t) => sum + t.amount, 0);

    const totalDiesel = expenses
      .filter((e) => e.category === "Diesel")
      .reduce((sum, e) => sum + e.amount, 0);
    const totalDieselLiters = expenses
      .filter((e) => e.category === "Diesel")
      .reduce((sum, e) => sum + (e.liters || 0), 0);
    const totalMaintenance = expenses
      .filter((e) => e.category === "Maintenance")
      .reduce((sum, e) => sum + e.amount, 0);
    const totalSalaryPaid = expenses
      .filter((e) => e.category === "Salary")
      .reduce((sum, e) => sum + e.amount, 0);

    const totalExpense = totalDiesel + totalMaintenance + totalSalaryPaid;
    const netProfit = totalBilling - totalExpense;

    // 3. Tractor-wise Breakdown with Admin-set Hour & Acre Diesel Limits
    const tractors = await Tractor.find();
    const tractorStats = tractors.map((t) => {
      const tWorks = workLogs.filter(
        (w) => w.tractor?._id.toString() === t._id.toString(),
      );
      const tExpenses = expenses.filter(
        (e) => e.tractor?._id.toString() === t._id.toString(),
      );

      const income = tWorks.reduce((s, w) => s + w.totalBill, 0);
      const hours = tWorks.reduce((s, w) => s + w.hoursOrUnits, 0);

      // Separate Taas (Hours) and Acre work based on ServiceRate unitLabel
      let totalHoursWork = 0;
      let totalAcresWork = 0;
      tWorks.forEach((w) => {
        const unit = serviceUnitMap[w.serviceType] || "तास";
        if (unit.includes("एकर")) {
          totalAcresWork += w.hoursOrUnits;
        } else {
          totalHoursWork += w.hoursOrUnits;
        }
      });

      const dieselAmt = tExpenses
        .filter((e) => e.category === "Diesel")
        .reduce((s, e) => s + e.amount, 0);
      const dieselLiters = tExpenses
        .filter((e) => e.category === "Diesel")
        .reduce((s, e) => s + (e.liters || 0), 0);
      const maintAmt = tExpenses
        .filter((e) => e.category === "Maintenance")
        .reduce((s, e) => s + e.amount, 0);

      const dieselPerHourLimit = t.dieselPerHour ?? 6;
      const dieselPerAcreLimit = t.dieselPerAcre ?? 5;

      // Expected max diesel allowed for the work done by this tractor
      const expectedMaxDiesel =
        totalHoursWork * dieselPerHourLimit +
        totalAcresWork * dieselPerAcreLimit;

      const avgDieselPerUnit =
        hours > 0 ? Number((dieselLiters / hours).toFixed(2)) : 0;

      // Alert only if actual diesel exceeds admin's configured limit
      const isHighDiesel =
        hours > 0
          ? dieselLiters > expectedMaxDiesel
          : dieselLiters > dieselPerHourLimit;

      return {
        tractorId: t._id,
        name: t.name,
        number: t.number,
        totalHoursRun: t.totalHoursRun || 0,
        nextServiceHour: t.nextServiceHour || 250,
        insuranceExpiry: t.insuranceExpiry,
        dieselPerHour: dieselPerHourLimit,
        dieselPerAcre: dieselPerAcreLimit,
        expectedMaxDiesel: Number(expectedMaxDiesel.toFixed(2)),
        isHighDiesel,
        income,
        hours,
        totalHoursWork,
        totalAcresWork,
        dieselAmt,
        dieselLiters,
        avgDieselPerUnit,
        maintAmt,
        expenseTotal: dieselAmt + maintAmt,
        profit: income - (dieselAmt + maintAmt),
      };
    });

    // 4. Servicing & Insurance Reminders
    const alerts = [];
    const today = new Date();
    const next15Days = new Date();
    next15Days.setDate(today.getDate() + 15);

    tractors.forEach((t) => {
      if (
        t.nextServiceHour &&
        (t.totalHoursRun || 0) >= t.nextServiceHour - 20
      ) {
        alerts.push(
          `${t.name}: ऑईल चेंज / सर्व्हिसिंग जवळ आली आहे (${t.totalHoursRun || 0}/${t.nextServiceHour} तास)`,
        );
      }
      if (t.insuranceExpiry && new Date(t.insuranceExpiry) <= next15Days) {
        alerts.push(
          `${t.name}: इन्शुरन्स / पासिंग मुदत संपत आली आहे (${new Date(t.insuranceExpiry).toLocaleDateString("en-GB")})`,
        );
      }
    });

    res.json({
      summary: {
        totalPendingBaaki,
        totalAdvance,
        totalBilling,
        totalCashReceived,
        totalDiesel,
        totalDieselLiters,
        totalMaintenance,
        totalSalaryPaid,
        totalExpense,
        netProfit,
      },
      tractorStats,
      alerts,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== 3. TRACTORS & WORKERS SETUP ====================

router.get("/tractors", auth, async (req, res) => {
  const tractors = await Tractor.find();
  res.json(tractors);
});

router.post("/tractors", auth, async (req, res) => {
  try {
    const {
      name,
      number,
      nextServiceHour,
      insuranceExpiry,
      dieselPerHour,
      dieselPerAcre,
    } = req.body;

    const tractor = await Tractor.create({
      name,
      number,
      nextServiceHour: nextServiceHour ? Number(nextServiceHour) : 250,
      insuranceExpiry: insuranceExpiry || undefined,
      dieselPerHour:
        dieselPerHour !== undefined && dieselPerHour !== ""
          ? Number(dieselPerHour)
          : 6,
      dieselPerAcre:
        dieselPerAcre !== undefined && dieselPerAcre !== ""
          ? Number(dieselPerAcre)
          : 5,
    });
    res.status(201).json(tractor);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Update Diesel Limits (1 Taas & 1 Acre) for an existing tractor from Setup
router.put("/tractors/:id/diesel-limits", auth, async (req, res) => {
  try {
    const { dieselPerHour, dieselPerAcre } = req.body;
    const tractor = await Tractor.findByIdAndUpdate(
      req.params.id,
      {
        dieselPerHour: Number(dieselPerHour),
        dieselPerAcre: Number(dieselPerAcre),
      },
      { new: true },
    );
    res.json({ message: "डिझेल मर्यादा अपडेट झाली", tractor });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put("/tractors/:id/service-reset", auth, async (req, res) => {
  try {
    const { nextServiceHour } = req.body;
    const tractor = await Tractor.findByIdAndUpdate(
      req.params.id,
      { nextServiceHour: Number(nextServiceHour) },
      { new: true },
    );
    res.json(tractor);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get("/workers", auth, async (req, res) => {
  const workers = await Worker.find();
  res.json(workers);
});

router.post("/workers", auth, async (req, res) => {
  try {
    const worker = await Worker.create(req.body);
    res.status(201).json(worker);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Worker Pagar / Advance Payment (Updates Worker Ledger + Logs Expense for Dashboard)
router.post("/workers/:id/pay", auth, async (req, res) => {
  try {
    const { amount } = req.body;
    const paidAmt = Number(amount);

    const worker = await Worker.findByIdAndUpdate(
      req.params.id,
      { $inc: { totalPaid: paidAmt } },
      { new: true },
    );

    await Expense.create({
      date: new Date(),
      category: "Salary",
      description: `ड्रायव्हर पगार / उचल - ${worker.name}`,
      amount: paidAmt,
    });

    res.json({ message: "ड्रायव्हर पगार नोंद झाली", worker });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Credit Monthly Fixed Salary to Worker Account
router.post("/workers/:id/credit-monthly", auth, async (req, res) => {
  try {
    const worker = await Worker.findById(req.params.id);
    if (!worker)
      return res.status(404).json({ message: "ड्रायव्हर सापडला नाही" });

    worker.totalCommissionEarned =
      (worker.totalCommissionEarned || 0) + (worker.monthlySalary || 0);
    await worker.save();

    res.json({ message: "महिना पगार खात्यात जमा झाला", worker });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ==================== 4. SERVICE RATE CARD ====================

router.get("/rates", auth, async (req, res) => {
  const rates = await ServiceRate.find();
  res.json(rates);
});

router.post("/rates", auth, async (req, res) => {
  try {
    const { serviceName, defaultRate, unitLabel } = req.body;
    const rate = await ServiceRate.findOneAndUpdate(
      { serviceName },
      { defaultRate: Number(defaultRate), unitLabel: unitLabel || "तास" },
      { upsert: true, new: true },
    );
    res.json(rate);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ==================== 5. CLIENTS (KISAN KHATA & HISTORY) ====================

router.get("/clients", auth, async (req, res) => {
  const clients = await Client.find().sort({ name: 1 });
  res.json(clients);
});

router.post("/clients", auth, async (req, res) => {
  try {
    const client = await Client.create(req.body);
    res.status(201).json(client);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get("/clients/:id/history", auth, async (req, res) => {
  try {
    const client = await Client.findById(req.params.id);
    if (!client) return res.status(404).json({ message: "शेतकरी सापडला नाही" });

    const works = await WorkLog.find({ client: client._id })
      .populate("tractor worker")
      .sort({ date: -1 });
    const transactions = await Transaction.find({ client: client._id }).sort({
      date: -1,
    });

    const reminderSms =
      client.balance > 0
        ? generateMarathiSMS({
            type: "REMINDER",
            name: client.name,
            balance: client.balance,
          })
        : null;

    res.json({ client, works, transactions, reminderSms });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== 6. KAAM ENTRY (+ नवीन काम) ====================

router.post("/works", auth, async (req, res) => {
  try {
    const {
      date,
      clientId,
      tractorId,
      workerId,
      serviceType,
      hoursOrUnits,
      rate,
      paidNow = 0,
      workerCommission = 0,
      note,
    } = req.body;

    const totalBill = Number(hoursOrUnits) * Number(rate);
    const paid = Number(paidNow);

    const work = await WorkLog.create({
      date: date || Date.now(),
      client: clientId,
      tractor: tractorId,
      worker: workerId,
      serviceType,
      hoursOrUnits,
      rate,
      totalBill,
      paidNow: paid,
      workerCommission: Number(workerCommission),
      note,
    });

    await Tractor.findByIdAndUpdate(tractorId, {
      $inc: { totalHoursRun: Number(hoursOrUnits) },
    });

    const client = await Client.findById(clientId);
    client.balance = client.balance + totalBill - paid;
    await client.save();

    await Transaction.create({
      date: date || Date.now(),
      client: clientId,
      type: "Bill",
      amount: totalBill,
      note: `${serviceType} (${hoursOrUnits} तास/एकर)`,
    });

    if (paid > 0) {
      await Transaction.create({
        date: date || Date.now(),
        client: clientId,
        type: "Payment_Received",
        amount: paid,
        note: `${serviceType} कामासोबत जमा`,
      });
    }

    if (workerId && workerCommission > 0) {
      await Worker.findByIdAndUpdate(workerId, {
        $inc: { totalCommissionEarned: Number(workerCommission) },
      });
    }

    const smsText = generateMarathiSMS({
      type: "WORK",
      name: client.name,
      service: serviceType,
      bill: totalBill,
      paid: paid,
      balance: client.balance,
    });

    res.status(201).json({
      message: "कामाची नोंद यशस्वी झाली",
      work,
      updatedBalance: client.balance,
      smsData: {
        phone: client.phone,
        text: smsText,
      },
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ==================== 7. PAYMENT / ADVANCE JAMA (+ पैसे जमा) ====================

router.post("/payments", auth, async (req, res) => {
  try {
    const { date, clientId, amount, note } = req.body;
    const paid = Number(amount);

    const client = await Client.findById(clientId);
    if (!client) return res.status(404).json({ message: "शेतकरी सापडला नाही" });

    const isAdvance = client.balance <= 0 || paid > client.balance;
    client.balance = client.balance - paid;
    await client.save();

    await Transaction.create({
      date: date || Date.now(),
      client: clientId,
      type: isAdvance ? "Advance_Received" : "Payment_Received",
      amount: paid,
      note: note || (client.balance < 0 ? "ॲडव्हान्स जमा" : "रोख जमा"),
    });

    const smsText = generateMarathiSMS({
      type: "PAYMENT",
      name: client.name,
      paid: paid,
      balance: client.balance,
    });

    res.status(201).json({
      message: "पेमेंट जमा झाले",
      updatedBalance: client.balance,
      smsData: {
        phone: client.phone,
        text: smsText,
      },
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ==================== 8. DIESEL & MAINTENANCE PAGE ====================

router.get("/expenses", auth, async (req, res) => {
  try {
    const { category, tractorId, startDate, endDate } = req.query;
    let query = {};
    if (category) query.category = category;
    if (tractorId) query.tractor = tractorId;
    if (startDate && endDate) {
      query.date = {
        $gte: new Date(new Date(startDate).setHours(0, 0, 0)),
        $lte: new Date(new Date(endDate).setHours(23, 59, 59)),
      };
    }

    const expenses = await Expense.find(query)
      .populate("tractor")
      .sort({ date: -1 });
    res.json(expenses);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/expenses", auth, async (req, res) => {
  try {
    const { date, tractorId, category, liters, description, amount } = req.body;
    const expense = await Expense.create({
      date: date || Date.now(),
      tractor: tractorId || undefined,
      category,
      liters: category === "Diesel" ? Number(liters) : 0,
      description,
      amount: Number(amount),
    });
    res.status(201).json({ message: "खर्चाची नोंद झाली", expense });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ==================== 9. DELETE ROUTES ====================

router.delete("/works/:id", auth, async (req, res) => {
  try {
    const work = await WorkLog.findById(req.params.id);
    if (!work) return res.status(404).json({ message: "नोंद सापडली नाही" });

    await Client.findByIdAndUpdate(work.client, {
      $inc: { balance: -(work.totalBill - work.paidNow) },
    });

    await Tractor.findByIdAndUpdate(work.tractor, {
      $inc: { totalHoursRun: -work.hoursOrUnits },
    });

    if (work.worker && work.workerCommission > 0) {
      await Worker.findByIdAndUpdate(work.worker, {
        $inc: { totalCommissionEarned: -work.workerCommission },
      });
    }

    await work.deleteOne();
    res.json({ message: "कामाची नोंद रद्द केली आहे" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/expenses/:id", auth, async (req, res) => {
  try {
    await Expense.findByIdAndDelete(req.params.id);
    res.json({ message: "खर्चाची नोंद रद्द केली आहे" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/clients/:id", auth, async (req, res) => {
  try {
    await WorkLog.deleteMany({ client: req.params.id });
    await Transaction.deleteMany({ client: req.params.id });
    await Client.findByIdAndDelete(req.params.id);
    res.json({ message: "शेतकरी खाते डिलीट केले आहे" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/tractors/:id", auth, async (req, res) => {
  try {
    await Tractor.findByIdAndDelete(req.params.id);
    res.json({ message: "ट्रॅक्टर डिलीट केला आहे" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/workers/:id", auth, async (req, res) => {
  try {
    await Worker.findByIdAndDelete(req.params.id);
    res.json({ message: "ड्रायव्हर डिलीट केला आहे" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
