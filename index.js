require("colors");
const app = require("./app");
const { connectDB } = require("./config/database");
const { startLeadRetirementScheduler } = require("./schedulers/leadRetirementScheduler");

connectDB();

const PORT = process.env.NODE_LEADHIVE_PORT || 8080;

app.listen(PORT, () => {
  console.log(`LeadHive server running on port ${PORT} in ${process.env.NODE_LEADHIVE_MODE} mode`.bgCyan.white);
  startLeadRetirementScheduler();
});
