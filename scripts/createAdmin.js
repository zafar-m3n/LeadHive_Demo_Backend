// Creates the first admin on a new install:
//   npm run create-admin -- "Full Name" admin@example.com
require("dotenv").config();
const readline = require("readline/promises");
const bcrypt = require("bcrypt");
const { sequelize } = require("../config/database");
const { User, Role } = require("../models");
const { PASSWORD_ERROR, isValidPassword } = require("../utils/password");

const main = async () => {
  const [full_name, email] = process.argv.slice(2);
  if (!full_name || !email) throw new Error('Usage: npm run create-admin -- "Full Name" admin@example.com');

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const password = await rl.question("Password for the new admin: ");
  rl.close();
  if (!isValidPassword(password)) throw new Error(PASSWORD_ERROR);

  const role = await Role.findOne({ where: { value: "admin" } });
  if (!role) throw new Error("No admin role found. Load database/schema.sql first.");

  const rounds = parseInt(process.env.NODE_LEADHIVE_BCRYPT_SALT_ROUNDS || "10", 10);
  await User.create({ full_name, email, password_hash: await bcrypt.hash(password, rounds), role_id: role.id });
  console.log(`Admin ${email} created.`);
};

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
