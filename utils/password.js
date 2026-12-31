const PASSWORD_ERROR = "The password must be at least 8 characters long.";

const isValidPassword = (password) => typeof password === "string" && password.trim().length >= 8;

module.exports = { PASSWORD_ERROR, isValidPassword };
