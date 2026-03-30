// ============================================================
// db.js - Database Connection Module (UPDATED FOR RAILWAY)
// ============================================================

const mysql = require('mysql2');

const pool = mysql.createPool({
    host: 'hopper.proxy.rlwy.net',
    user: 'root',
    password: 'IpMBpCjLBqKhPPyyCCskBCxbihtpOpVw', // your Railway password
    database: 'railway',
    port: 37790,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

const db = pool.promise();

module.exports = db;