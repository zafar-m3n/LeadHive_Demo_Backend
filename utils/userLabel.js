// People who left stay in filters and reports, marked as inactive
const withInactiveLabel = ({ id, full_name, email, is_active }) => ({
  id,
  full_name: is_active ? full_name : `${full_name} (inactive)`,
  email,
  is_active,
});

module.exports = { withInactiveLabel };
