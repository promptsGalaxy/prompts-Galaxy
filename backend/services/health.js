const { errorMetadata } = require("../utils/requestDiagnostics");

async function probeDatabase(connection) {
  if (connection.readyState !== 1 || !connection.db) {
    return { ready: false, error: { name: "DatabaseUnavailable" } };
  }
  try {
    // The MongoDB driver's operation timeout bounds server selection and the ping.
    await connection.db.command({ ping: 1 }, { timeoutMS: 2000 });
    return { ready: true };
  } catch (error) {
    return { ready: false, error: errorMetadata(error) };
  }
}

module.exports = { probeDatabase };
