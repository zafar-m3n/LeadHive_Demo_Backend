// Admins can work from anywhere, everyone else only from the office address.
// req.ip is the address Apache saw (see "trust proxy" in app.js), so a made-up X-Forwarded-For header does not help.
const isAllowedFromAddress = (role, req) => {
  if (role === "admin") return true;

  const officeIp = process.env.NODE_LEADHIVE_OFFICE_STATIC_IP;
  return Boolean(officeIp) && req.ip?.replace("::ffff:", "") === officeIp;
};

module.exports = { isAllowedFromAddress };
