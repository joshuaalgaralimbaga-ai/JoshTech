const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'database.sqlite');

class Database {
    constructor() {
        this.db = new sqlite3.Database(DB_PATH, (err) => {
            if (err) {
                console.error('Error opening database:', err.message);
            } else {
                console.log('Connected to SQLite database');
                this.initTables();
            }
        });
    }

    initTables() {
        const createUsersTable = `
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                phone TEXT,
                email TEXT,
                pppoe_username TEXT UNIQUE NOT NULL,
                password TEXT,
                due_date DATE NOT NULL,
                monthly_fee REAL DEFAULT 0,
                status TEXT DEFAULT 'active',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `;
        
        const createAdminTable = `
            CREATE TABLE IF NOT EXISTS admin (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `;

        const createNotificationsTable = `
            CREATE TABLE IF NOT EXISTS notifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                type TEXT NOT NULL,
                message TEXT NOT NULL,
                sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                status TEXT DEFAULT 'sent',
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
        `;

        const createMonitoringLogsTable = `
            CREATE TABLE IF NOT EXISTS monitoring_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                event_type TEXT NOT NULL,
                event_data TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
        `;

        const createSettingsTable = `
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            )
        `;

        const createActiveSessionsTable = `
            CREATE TABLE IF NOT EXISTS active_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                pppoe_username TEXT NOT NULL,
                ip_address TEXT,
                uptime TEXT,
                bytes_in INTEGER,
                bytes_out INTEGER,
                last_seen DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
        `;

        const createPaymentsTable = `
            CREATE TABLE IF NOT EXISTS payments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                amount REAL NOT NULL,
                payment_date DATE NOT NULL,
                month_year TEXT NOT NULL,
                status TEXT DEFAULT 'paid',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
        `;

        const createPaymentIndexes = `
            CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id);
            CREATE INDEX IF NOT EXISTS idx_payments_month ON payments(month_year);
            CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(payment_date);
        `;

        const createBandwidthUsageTable = `
            CREATE TABLE IF NOT EXISTS bandwidth_usage (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                pppoe_username TEXT NOT NULL,
                bytes_in INTEGER NOT NULL,
                bytes_out INTEGER NOT NULL,
                total_bytes INTEGER NOT NULL,
                recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
        `;

        const createBandwidthIndexes = `
            CREATE INDEX IF NOT EXISTS idx_bandwidth_user ON bandwidth_usage(user_id);
            CREATE INDEX IF NOT EXISTS idx_bandwidth_date ON bandwidth_usage(recorded_at);
        `;

        const createRouterHealthTable = `
            CREATE TABLE IF NOT EXISTS router_health (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                cpu_load INTEGER,
                free_memory INTEGER,
                total_memory INTEGER,
                free_hdd_space INTEGER,
                total_hdd_space INTEGER,
                uptime TEXT,
                version TEXT,
                board_name TEXT,
                recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `;

        const createRouterHealthIndexes = `
            CREATE INDEX IF NOT EXISTS idx_router_health_date ON router_health(recorded_at);
        `;

        const createInternetSpeedTable = `
            CREATE TABLE IF NOT EXISTS internet_speed (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                download_speed REAL,
                upload_speed REAL,
                ping_ms INTEGER,
                recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `;

        const createInternetSpeedIndexes = `
            CREATE INDEX IF NOT EXISTS idx_speed_date ON internet_speed(recorded_at);
        `;

        this.db.run(createUsersTable);
        this.db.run(createNotificationsTable);
        this.db.run(createMonitoringLogsTable);
        this.db.run(createSettingsTable);
        this.db.run(createActiveSessionsTable);
        this.db.run(createPaymentsTable);
        this.db.run(createPaymentIndexes);
        this.db.run(createBandwidthUsageTable);
        this.db.run(createBandwidthIndexes);
        this.db.run(createRouterHealthTable);
        this.db.run(createRouterHealthIndexes);
        this.db.run(createInternetSpeedTable);
        this.db.run(createInternetSpeedIndexes);
        this.db.run(createAdminTable, [], (err) => {
            if (err) {
                console.error('Error creating admin table:', err.message);
            } else {
                // Create default admin if not exists
                this.createDefaultAdmin();
                // Set default passwords for existing users
                this.setDefaultPasswordForUsers();
            }
        });
    }

    createDefaultAdmin() {
        const checkAdmin = `SELECT COUNT(*) as count FROM admin`;
        this.db.get(checkAdmin, [], (err, row) => {
            if (err) {
                console.error('Error checking admin:', err.message);
                return;
            }
            if (row.count === 0) {
                // Create default admin: username: admin, password: admin123
                const bcrypt = require('bcryptjs');
                const hashedPassword = bcrypt.hashSync('admin123', 10);
                const insertAdmin = `INSERT INTO admin (username, password) VALUES (?, ?)`;
                this.db.run(insertAdmin, ['admin', hashedPassword], (err) => {
                    if (err) {
                        console.error('Error creating default admin:', err.message);
                    } else {
                        console.log('Default admin created: username=admin, password=admin123');
                    }
                });
            }
        });
    }

    // Set default password for users without password
    setDefaultPasswordForUsers() {
        // First check if password column exists
        this.db.all("PRAGMA table_info(users)", [], (err, columns) => {
            if (err) {
                console.error('Error checking table schema:', err.message);
                return;
            }
            
            const hasPasswordColumn = columns.some(col => col.name === 'password');
            
            if (!hasPasswordColumn) {
                // Add password column if it doesn't exist
                this.db.run("ALTER TABLE users ADD COLUMN password TEXT", [], (err) => {
                    if (err) {
                        console.error('Error adding password column:', err.message);
                        return;
                    }
                    console.log('Added password column to users table');
                    this.updateDefaultPasswords();
                });
            } else {
                this.updateDefaultPasswords();
            }
        });
    }
    
    updateDefaultPasswords() {
        const bcrypt = require('bcryptjs');
        const defaultPassword = bcrypt.hashSync('123123', 10);
        
        const sql = `UPDATE users SET password = ? WHERE password IS NULL`;
        this.db.run(sql, [defaultPassword], function(err) {
            if (err) {
                console.error('Error setting default passwords:', err.message);
            } else if (this.changes > 0) {
                console.log(`Set default password '123123' for ${this.changes} users`);
            }
        });
    }

    // User CRUD Operations
    getAllUsers(callback) {
        const sql = 'SELECT * FROM users ORDER BY name';
        this.db.all(sql, [], callback);
    }

    getUserById(id, callback) {
        const sql = 'SELECT * FROM users WHERE id = ?';
        this.db.get(sql, [id], callback);
    }

    getUserByPPPoEUsername(username, callback) {
        const sql = 'SELECT * FROM users WHERE pppoe_username = ?';
        this.db.get(sql, [username], callback);
    }

    // Authentication Methods
    getAdminByUsername(username, callback) {
        const sql = 'SELECT * FROM admin WHERE username = ?';
        this.db.get(sql, [username], callback);
    }

    updateUserPassword(userId, hashedPassword, callback) {
        const sql = 'UPDATE users SET password = ? WHERE id = ?';
        this.db.run(sql, [hashedPassword, userId], callback);
    }

    updateAdminPassword(adminId, hashedPassword, callback) {
        const sql = 'UPDATE admin SET password = ? WHERE id = ?';
        this.db.run(sql, [hashedPassword, adminId], callback);
    }

    createUser(user, callback) {
        const bcrypt = require('bcryptjs');
        const defaultPassword = bcrypt.hashSync('123123', 10);
        
        const sql = `
            INSERT INTO users (name, phone, email, pppoe_username, password, due_date, monthly_fee, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `;
        const params = [
            user.name,
            user.phone || null,
            user.email || null,
            user.pppoe_username,
            defaultPassword,
            user.due_date,
            user.monthly_fee || 0,
            user.status || 'active'
        ];
        this.db.run(sql, params, function(err) {
            callback(err, this ? this.lastID : null);
        });
    }

    updateUser(id, user, callback) {
        const sql = `
            UPDATE users SET
                name = ?,
                phone = ?,
                email = ?,
                pppoe_username = ?,
                due_date = ?,
                monthly_fee = ?,
                status = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `;
        const params = [
            user.name,
            user.phone || null,
            user.email || null,
            user.pppoe_username,
            user.due_date,
            user.monthly_fee || 0,
            user.status || 'active',
            id
        ];
        this.db.run(sql, params, callback);
    }

    deleteUser(id, callback) {
        const sql = 'DELETE FROM users WHERE id = ?';
        this.db.run(sql, [id], callback);
    }

    // Get users with upcoming due dates
    getUsersWithUpcomingPayments(days, callback) {
        const sql = `
            SELECT * FROM users
            WHERE due_date BETWEEN DATE('now') AND DATE('now', '+${days} days')
            AND status = 'active'
            ORDER BY due_date
        `;
        this.db.all(sql, [], callback);
    }

    // Get users with overdue payments
    getUsersWithOverduePayments(callback) {
        const sql = `
            SELECT DISTINCT u.*, 
                (SELECT COUNT(*) FROM payments p 
                 WHERE p.user_id = u.id 
                 AND p.status = 'pending') as pending_count,
                (SELECT SUM(amount) FROM payments p 
                 WHERE p.user_id = u.id 
                 AND p.status = 'pending') as pending_amount,
                (SELECT MIN(payment_date) FROM payments p 
                 WHERE p.user_id = u.id 
                 AND p.status = 'pending') as oldest_pending_date
            FROM users u
            JOIN payments p ON p.user_id = u.id
            WHERE u.status = 'active'
            AND p.status = 'pending'
            ORDER BY u.due_date ASC
        `;
        this.db.all(sql, [], callback);
    }

    // Notification Operations
    createNotification(notification, callback) {
        const sql = `
            INSERT INTO notifications (user_id, type, message, status)
            VALUES (?, ?, ?, ?)
        `;
        const params = [
            notification.user_id || null,
            notification.type,
            notification.message,
            notification.status || 'sent'
        ];
        this.db.run(sql, params, callback);
    }

    getRecentNotifications(limit, callback) {
        const sql = `
            SELECT n.*, u.name as user_name, u.pppoe_username
            FROM notifications n
            LEFT JOIN users u ON n.user_id = u.id
            ORDER BY n.sent_at DESC
            LIMIT ?
        `;
        this.db.all(sql, [limit], callback);
    }

    // Monitoring Logs
    createLog(log, callback) {
        const sql = `
            INSERT INTO monitoring_logs (user_id, event_type, event_data)
            VALUES (?, ?, ?)
        `;
        const params = [
            log.user_id || null,
            log.event_type,
            JSON.stringify(log.event_data || {})
        ];
        this.db.run(sql, params, callback);
    }

    getRecentLogs(limit, callback) {
        const sql = `
            SELECT l.*, u.name as user_name, u.pppoe_username
            FROM monitoring_logs l
            LEFT JOIN users u ON l.user_id = u.id
            ORDER BY l.created_at DESC
            LIMIT ?
        `;
        this.db.all(sql, [limit], callback);
    }

    // Active Sessions
    saveActiveSession(session, callback) {
        const sql = `
            INSERT OR REPLACE INTO active_sessions (user_id, pppoe_username, ip_address, uptime, bytes_in, bytes_out, last_seen)
            VALUES (
                (SELECT id FROM users WHERE pppoe_username = ?),
                ?, ?, ?, ?, ?, CURRENT_TIMESTAMP
            )
        `;
        const params = [
            session.name,
            session.name,
            session.address || null,
            session.uptime || null,
            session['bytes-in'] || 0,
            session['bytes-out'] || 0
        ];
        this.db.run(sql, params, callback);
    }

    getActiveSessions(callback) {
        const sql = `
            SELECT s.*, u.name as user_name
            FROM active_sessions s
            LEFT JOIN users u ON s.user_id = u.id
            ORDER BY s.last_seen DESC
        `;
        this.db.all(sql, [], callback);
    }

    clearActiveSessions(callback) {
        const sql = 'DELETE FROM active_sessions';
        this.db.run(sql, [], callback);
    }

    // Settings
    getSetting(key, callback) {
        const sql = 'SELECT value FROM settings WHERE key = ?';
        this.db.get(sql, [key], (err, row) => {
            callback(err, row ? row.value : null);
        });
    }

    setSetting(key, value, callback) {
        const sql = 'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)';
        this.db.run(sql, [key, value], callback);
    }

    getAllSettings(callback) {
        const sql = 'SELECT * FROM settings';
        this.db.all(sql, [], callback);
    }

    // Statistics
    getDashboardStats(callback) {
        const sql = `
            SELECT
                (SELECT COUNT(*) FROM users WHERE status = 'active') as total_users,
                (SELECT COUNT(*) FROM active_sessions) as active_sessions,
                (SELECT COUNT(*) FROM users WHERE due_date BETWEEN DATE('now') AND DATE('now', '+7 days') AND status = 'active') as upcoming_payments,
                (SELECT COUNT(DISTINCT u.id) FROM users u
                 JOIN payments p ON p.user_id = u.id
                 WHERE u.status = 'active'
                 AND p.status = 'pending') as overdue_payments,
                (SELECT COUNT(*) FROM users WHERE status = 'inactive') as inactive_users
        `;
        this.db.get(sql, [], callback);
    }

    // Payment Methods
    createPayment(payment, callback) {
        const sql = `
            INSERT INTO payments (user_id, amount, payment_date, month_year, status)
            VALUES (?, ?, ?, ?, ?)
        `;
        const params = [
            payment.user_id,
            payment.amount,
            payment.payment_date,
            payment.month_year,
            payment.status || 'paid'
        ];
        this.db.run(sql, params, function(err) {
            callback(err, this ? this.lastID : null);
        });
    }

    getPaymentsByUser(userId, year, callback) {
        const sql = `
            SELECT p.*, u.name as user_name, u.pppoe_username
            FROM payments p
            JOIN users u ON p.user_id = u.id
            WHERE p.user_id = ? AND p.month_year LIKE ?
            ORDER BY p.month_year DESC
        `;
        this.db.all(sql, [userId, `${year}%`], callback);
    }

    getPaymentsByMonth(monthYear, callback) {
        const sql = `
            SELECT p.*, u.name as user_name, u.pppoe_username
            FROM payments p
            JOIN users u ON p.user_id = u.id
            WHERE p.month_year = ?
            ORDER BY p.payment_date DESC
        `;
        this.db.all(sql, [monthYear], callback);
    }

    getPaymentByUserAndMonth(userId, monthYear, callback) {
        const sql = `
            SELECT * FROM payments
            WHERE user_id = ? AND month_year = ?
        `;
        this.db.get(sql, [userId, monthYear], callback);
    }

    updatePayment(paymentId, payment, callback) {
        const sql = `
            UPDATE payments SET
                amount = ?,
                payment_date = ?,
                status = ?
            WHERE id = ?
        `;
        const params = [
            payment.amount,
            payment.payment_date,
            payment.status,
            paymentId
        ];
        this.db.run(sql, params, callback);
    }

    deletePayment(paymentId, callback) {
        const sql = 'DELETE FROM payments WHERE id = ?';
        this.db.run(sql, [paymentId], callback);
    }

    getPaymentSummary(year, callback) {
        const sql = `
            SELECT 
                COUNT(*) as total_payments,
                SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END) as total_paid,
                SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END) as total_pending,
                COUNT(CASE WHEN status = 'paid' THEN 1 END) as paid_count,
                COUNT(CASE WHEN status = 'pending' THEN 1 END) as pending_count
            FROM payments
            WHERE month_year LIKE ?
        `;
        this.db.get(sql, [`${year}%`], callback);
    }

    // Bandwidth Usage Methods
    recordBandwidthUsage(userId, pppoeUsername, bytesIn, bytesOut, callback) {
        const totalBytes = bytesIn + bytesOut;
        const sql = `
            INSERT INTO bandwidth_usage (user_id, pppoe_username, bytes_in, bytes_out, total_bytes)
            VALUES (?, ?, ?, ?, ?)
        `;
        this.db.run(sql, [userId, pppoeUsername, bytesIn, bytesOut, totalBytes], callback);
    }

    getBandwidthUsageByUser(userId, days, callback) {
        const sql = `
            SELECT 
                date(recorded_at) as date,
                SUM(bytes_in) as total_bytes_in,
                SUM(bytes_out) as total_bytes_out,
                SUM(total_bytes) as total_usage
            FROM bandwidth_usage
            WHERE user_id = ? AND recorded_at >= date('now', '-${days} days')
            GROUP BY date(recorded_at)
            ORDER BY date(recorded_at)
        `;
        this.db.all(sql, [userId], callback);
    }

    getTopBandwidthUsers(days, limit, callback) {
        const sql = `
            SELECT 
                u.name,
                u.pppoe_username,
                SUM(b.total_bytes) as total_usage,
                SUM(b.bytes_in) as total_in,
                SUM(b.bytes_out) as total_out
            FROM bandwidth_usage b
            JOIN users u ON b.user_id = u.id
            WHERE b.recorded_at >= date('now', '-${days} days')
            GROUP BY b.user_id
            ORDER BY total_usage DESC
            LIMIT ?
        `;
        this.db.all(sql, [limit], callback);
    }

    // Get outstanding balance for a user
    getOutstandingBalance(userId, callback) {
        const sql = `
            SELECT SUM(amount) as total_pending
            FROM payments
            WHERE user_id = ? AND status = 'pending'
        `;
        this.db.get(sql, [userId], (err, row) => {
            if (err) return callback(err);
            callback(null, row ? row.total_pending || 0 : 0);
        });
    }

    getBandwidthTrend(days, callback) {
        const sql = `
            SELECT 
                date(recorded_at) as date,
                SUM(total_bytes) as total_usage,
                COUNT(DISTINCT user_id) as active_users
            FROM bandwidth_usage
            WHERE recorded_at >= date('now', '-${days} days')
            GROUP BY date(recorded_at)
            ORDER BY date(recorded_at)
        `;
        this.db.all(sql, [], callback);
    }

    getUnusualBandwidthActivity(threshold, callback) {
        const sql = `
            SELECT 
                u.name,
                u.pppoe_username,
                b.total_bytes,
                b.bytes_in,
                b.bytes_out,
                b.recorded_at,
                AVG(b2.total_bytes) as avg_usage
            FROM bandwidth_usage b
            JOIN users u ON b.user_id = u.id
            LEFT JOIN bandwidth_usage b2 ON b.user_id = b2.user_id 
                AND b2.recorded_at >= date('now', '-7 days')
                AND b2.id != b.id
            WHERE b.recorded_at >= date('now', '-1 day')
            GROUP BY b.id
            HAVING b.total_bytes > (AVG(b2.total_bytes) * ?)
            ORDER BY b.total_bytes DESC
        `;
        this.db.all(sql, [threshold], callback);
    }

    getRecentPayments(limit, callback) {
        const sql = `
            SELECT p.*, u.name as user_name, u.pppoe_username
            FROM payments p
            JOIN users u ON p.user_id = u.id
            ORDER BY p.created_at DESC
            LIMIT ?
        `;
        this.db.all(sql, [limit], callback);
    }

    getUsersWithPendingPayments(callback) {
        const sql = `
            SELECT u.*, p.amount as paid_amount, p.status as payment_status, p.payment_date, p.month_year
            FROM users u
            INNER JOIN payments p ON u.id = p.user_id
            WHERE u.status = 'active'
            AND p.status = 'pending'
            ORDER BY p.payment_date DESC
        `;
        this.db.all(sql, [], callback);
    }

    getPendingPaymentsCount(callback) {
        const sql = `
            SELECT COUNT(*) as count
            FROM users u
            INNER JOIN payments p ON u.id = p.user_id
            WHERE u.status = 'active'
            AND p.status = 'pending'
        `;
        this.db.get(sql, [], callback);
    }

    // Router Health Operations
    saveRouterHealth(health, callback) {
        const sql = `
            INSERT INTO router_health (cpu_load, free_memory, total_memory, free_hdd_space, total_hdd_space, uptime, version, board_name)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `;
        const params = [
            health.cpu_load,
            health.free_memory,
            health.total_memory,
            health.free_hdd_space,
            health.total_hdd_space,
            health.uptime,
            health.version,
            health.board_name
        ];
        this.db.run(sql, params, callback);
    }

    getRouterHealthHistory(hours, callback) {
        const sql = `
            SELECT * FROM router_health
            WHERE recorded_at >= DATETIME('now', '-${hours} hours')
            ORDER BY recorded_at DESC
        `;
        this.db.all(sql, [], callback);
    }

    getLatestRouterHealth(callback) {
        const sql = `
            SELECT * FROM router_health
            ORDER BY recorded_at DESC
            LIMIT 1
        `;
        this.db.get(sql, [], callback);
    }

    // Internet Speed Operations
    saveInternetSpeed(speed, callback) {
        const sql = `
            INSERT INTO internet_speed (download_speed, upload_speed, ping_ms)
            VALUES (?, ?, ?)
        `;
        const params = [
            speed.download_speed,
            speed.upload_speed,
            speed.ping_ms
        ];
        this.db.run(sql, params, callback);
    }

    getInternetSpeedHistory(days, callback) {
        const sql = `
            SELECT * FROM internet_speed
            WHERE recorded_at >= DATE('now', '-${days} days')
            ORDER BY recorded_at DESC
        `;
        this.db.all(sql, [], callback);
    }

    // Get inactive users count
    getInactiveUsersCount(callback) {
        const sql = `
            SELECT COUNT(*) as count FROM users
            WHERE status = 'inactive'
        `;
        this.db.get(sql, [], callback);
    }

    // Get all inactive users
    getInactiveUsers(callback) {
        const sql = `
            SELECT * FROM users
            WHERE status = 'inactive'
            ORDER BY created_at DESC
        `;
        this.db.all(sql, [], callback);
    }

    close() {
        this.db.close((err) => {
            if (err) {
                console.error('Error closing database:', err.message);
            } else {
                console.log('Database connection closed');
            }
        });
    }
}

module.exports = new Database();
