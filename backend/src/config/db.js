import mysql from "mysql2/promise";
import dotenv from "dotenv";

dotenv.config();

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || "agro_gestion",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  timezone: "Z",
  decimalNumbers: true,
  // Las columnas DATE (sin hora) se devuelven como 'AAAA-MM-DD': convertirlas
  // a Date en UTC las corría un día al mostrarlas en hora argentina.
  dateStrings: ["DATE"],
});

// Todas las fechas se guardan en UTC. Sin esto, NOW()/CURDATE() usaban la zona
// del servidor y los pesajes quedaban corridos ±3 h según el canal de carga.
pool.on("connection", (connection) => {
  connection.query("SET time_zone = '+00:00'");
});

export default pool;
