// ============================================================
//  db.js - Database Connection Module
//  Uses mysql2 package to connect to MySQL
// ============================================================

const mysql = require('mysql2');

// Create a connection pool (better than single connection for multiple requests)
const pool = mysql.createPool({
    host:     'hopper.proxy.rlwy.net',   // MySQL server host
    user:     'root',        // Your MySQL username (change if different)
    password: 'IpMBpCjLBqKhPPyyCCskBCxbihtpOpVw',            // Your MySQL password (change to your password)
    database: 'railway', // The database we created in schema.sql
    port:37790,
    waitForConnections: true,
    connectionLimit:    10,
    queueLimit:         0
});

// Wrap pool in promise-based API so we can use async/await
const db = pool.promise();

module.exports = db;