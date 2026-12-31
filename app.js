const express = require("express");
const morgan = require("morgan");
const dotenv = require("dotenv");
const cors = require("cors");

// ✅ Load env variables
dotenv.config();

// ✅ Create Express App
const app = express();

// Apache runs on this machine, so only it may tell us the real client address
app.set("trust proxy", "loopback");

// ✅ Middleware
app.use(express.json({ limit: "10mb" }));
app.use(morgan("dev"));

app.use(
  cors({
    origin: [process.env.NODE_LEADHIVE_FRONTEND_URL, "http://localhost:5173"],
    credentials: true,
    methods: "GET,HEAD,PUT,PATCH,POST,DELETE",
  }),
);

// ✅ Routes
const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const teamRoutes = require("./routes/teamRoutes");
const leadRoutes = require("./routes/leadRoutes");
const supportingRoutes = require("./routes/supportingRoutes");
const leadsUploadRoutes = require("./routes/leadsUploadRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const bulkLeadsRoutes = require("./routes/bulkLeadsRoutes");
const sourceStatusRoutes = require("./routes/sourceStatusRoutes");
const leadsExportRoutes = require("./routes/leadsExportRoutes");
const reportsRoutes = require("./routes/reportsRoutes");
const leadRetirementRoutes = require("./routes/leadRetirementRoutes");
const notificationRoutes = require("./routes/notificationRoutes");

// ✅ Use Routes
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/users", userRoutes);
app.use("/api/v1/teams", teamRoutes);
app.use("/api/v1/leads", leadRoutes);
app.use("/api/v1/supports", supportingRoutes);
app.use("/api/v1/leads/upload", leadsUploadRoutes);
app.use("/api/v1/dashboard", dashboardRoutes);
app.use("/api/v1/bulk", bulkLeadsRoutes);
app.use("/api/v1/lead", sourceStatusRoutes);
app.use("/api/v1/leads/export", leadsExportRoutes);
app.use("/api/v1/reports", reportsRoutes);
app.use("/api/v1/leads/retirement", leadRetirementRoutes);
app.use("/api/v1/notifications", notificationRoutes);

// ✅ Root Route
app.get("/", (req, res) => {
  res.status(200).json({ message: "LeadHive API is running..." });
});

module.exports = app;
