import mysql from 'mysql2/promise'

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'mysql',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'daily',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  // DATE sai como 'AAAA-MM-DD'. Como objeto Date, virava meia-noite UTC no JSON
  // e o navegador em São Paulo mostrava o dia anterior.
  dateStrings: ['DATE'],
})

export default pool
