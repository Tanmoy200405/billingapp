import dotenv from "dotenv";
dotenv.config();

import express from "express";
import cors from "cors";
import compression from "compression";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";

import connectDB from "./config/dbConnect.js";
import authRoutes from "./routes/authRoutes.js";
import partyRoutes from "./routes/partyRoutes.js";
import itemRoutes from "./routes/itemRoutes.js";
import invoiceRoutes from "./routes/invoiceRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import whatsappRoutes from "./routes/whatsappRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import reportRoutes from "./routes/reportRoutes.js";
import tableRoutes from "./routes/tableRoutes.js";
import inventoryRoutes from "./routes/inventoryRoutes.js";
import { initAllWhatsAppSessions } from "./services/whatsappService.js";
import { startQueueWorker } from "./services/jobQueueService.js";
import { getAwsMessagingStatus } from "./services/awsMessagingService.js";

// Prevent unhandled errors from terminating the Node process
process.on("uncaughtException", (err) => {
  console.error("[Fatal Error Caught]", err?.stack || err?.message || err);
});
process.on("unhandledRejection", (reason) => {
  console.error("[Unhandled Promise Rejection]", reason?.stack || reason?.message || reason);
});

// Initial Database Connection
connectDB().catch((err) => {
  console.warn("[Database Connection Warning]", err.message);
});

if (!process.env.VERCEL) {
  initAllWhatsAppSessions().catch((err) => {
    console.warn("[WhatsApp Service Notice]", err.message);
  });
  startQueueWorker();
}

const app = express();

app.use(
  cors({
    origin: "*",
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
    credentials: true,
  })
);
app.use(compression({ threshold: 512 }));
app.use(express.json({ limit: "100mb" }));
app.use(express.urlencoded({ extended: true, limit: "100mb" }));
app.use(express.raw({ type: "application/pdf", limit: "100mb" }));
app.use(cookieParser());

// Root API Health & Identification
app.get("/", (req, res) => {
  res.status(200).json({
    status: "online",
    service: "Bistromate Billing API",
    version: process.env.APP_LATEST_VERSION || "1.2.4",
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/health", (req, res) => {
  const states = ["disconnected", "connected", "connecting", "disconnecting"];
  const dbState = states[mongoose.connection.readyState] || "unknown";
  res.status(200).json({
    status: "healthy",
    database: {
      status: dbState,
      readyState: mongoose.connection.readyState,
      hasUri: Boolean(process.env.MONGODB_URI),
    },
    awsMessaging: getAwsMessagingStatus(),
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/download-apk", (req, res) => {
  return res.redirect(
    302,
    process.env.APP_APK_URL || "https://github.com/jayeetamajumdar15-dev/billingapp/raw/main/BillingApp-release.apk"
  );
});

app.get("/api/app-version", (req, res) => {
  res.status(200).json({
    success: true,
    latestVersion: process.env.APP_LATEST_VERSION || "1.2.4",
    minSupportedVersion: process.env.APP_MIN_VERSION || "1.0.0",
    apkUrl:
      process.env.APP_APK_URL ||
      "https://github.com/jayeetamajumdar15-dev/billingapp/raw/main/BillingApp-release.apk",
    releaseNotes:
      process.env.APP_RELEASE_NOTES ||
      "Version 1.2.4: Fix party screen text overlap, fix inventory screen search and card text overlap, add Clear All Tables option and table delete buttons, and remove legacy predefined tables.",
    forceUpdate: false,
    timestamp: new Date().toISOString(),
  });
});

// Database Connection Middleware Guard
app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    console.error("Database connection failure:", error.message);
    return res.status(500).json({
      success: false,
      message: "Database connection failed",
      error: error.message,
      hint: "Verify MONGODB_URI in environment variables and ensure MongoDB Atlas Network Access allows 0.0.0.0/0.",
    });
  }
});

// Primary Domain API Routes
app.use("/api/auth", authRoutes);
app.use("/api/parties", partyRoutes);
app.use("/api/items", itemRoutes);
app.use("/api/invoices", invoiceRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/whatsapp", whatsappRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/tables", tableRoutes);
app.use("/api/inventory", inventoryRoutes);

// Global Error Handler
app.use((err, req, res, next) => {
  console.error("[API Error Handler]", err.stack || err.message);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || "Internal Server Error",
  });
});

const PORT = parseInt(process.env.PORT, 10) || 5000;
if (process.env.NODE_ENV !== "test") {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Bistromate API] Server active on port ${PORT} (0.0.0.0)`);
  });
}

export default app;
