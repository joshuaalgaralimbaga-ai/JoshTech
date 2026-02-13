const express = require('express');
const bodyParser = require('body-parser');
const path = require('path');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const PDFDocument = require('pdfkit');
require('dotenv').config();

const database = require('./database');
const mikrotik = require('./mikrotik');
const notifier = require('./notifier');
const scheduler = require('./scheduler');

const app = express();
const PORT = process.env.PORT || 3000;

// Session middleware
app.use(session({
    secret: process.env.SESSION_SECRET || 'isp-monitoring-secret-key',
    resave: false,
    saveUninitialized: false,
    cookie: { 
        secure: false, // Set to true if using HTTPS
        maxAge: 24 * 60 * 60 * 1000 // 24 hours
    }
}));

// Middleware
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Authentication middleware
const requireAuth = (req, res, next) => {
    if (req.session && req.session.user) {
        next();
    } else {
        res.redirect('/login.html');
    }
};

const requireAdmin = (req, res, next) => {
    if (req.session && req.session.user && req.session.user.role === 'admin') {
        next();
    } else {
        res.status(403).json({ error: 'Admin access required' });
    }
};

const requireUser = (req, res, next) => {
    if (req.session && req.session.user && req.session.user.role === 'user') {
        next();
    } else {
        res.status(403).json({ error: 'User access required' });
    }
};

// Start scheduler
scheduler.start();

// ==================== Authentication Routes ====================

// Login API
app.post('/api/login', async (req, res) => {
    const { role, username, pppoeUsername, password } = req.body;
    
    if (!password) {
        return res.json({ success: false, message: 'Password is required' });
    }
    
    if (role === 'admin') {
        if (!username) {
            return res.json({ success: false, message: 'Username is required' });
        }
        
        database.getAdminByUsername(username, (err, admin) => {
            if (err || !admin) {
                return res.json({ success: false, message: 'Invalid credentials' });
            }
            
            const validPassword = bcrypt.compareSync(password, admin.password);
            if (!validPassword) {
                return res.json({ success: false, message: 'Invalid credentials' });
            }
            
            req.session.user = {
                id: admin.id,
                username: admin.username,
                role: 'admin'
            };
            
            res.json({ success: true, redirectUrl: '/' });
        });
    } else {
        // Customer login
        if (!pppoeUsername) {
            return res.json({ success: false, message: 'PPPoE username is required' });
        }
        
        database.getUserByPPPoEUsername(pppoeUsername, (err, user) => {
            if (err || !user) {
                return res.json({ success: false, message: 'Invalid PPPoE username' });
            }
            
            // Verify password (default is '123123' if not set)
            const userPassword = user.password || bcrypt.hashSync('123123', 10);
            const validPassword = bcrypt.compareSync(password, userPassword);
            
            if (!validPassword) {
                return res.json({ success: false, message: 'Invalid password' });
            }
            
            req.session.user = {
                id: user.id,
                name: user.name,
                pppoe_username: user.pppoe_username,
                role: 'user'
            };
            
            res.json({ success: true, redirectUrl: '/portal' });
        });
    }
});

// Logout API
app.post('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ success: true });
});

// Check session API
app.get('/api/session', (req, res) => {
    if (req.session && req.session.user) {
        res.json({ authenticated: true, user: req.session.user });
    } else {
        res.json({ authenticated: false });
    }
});

// Store for verification codes (in production, use Redis or database)
const verificationCodes = new Map();

// Request password change - send verification code
app.post('/api/admin/request-password-change', requireAdmin, async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    
    if (!currentPassword || !newPassword) {
        return res.json({ success: false, message: 'Current and new password are required' });
    }
    
    // Verify current password
    database.getAdminByUsername(req.session.user.username, async (err, admin) => {
        if (err || !admin) {
            return res.json({ success: false, message: 'Admin not found' });
        }
        
        const validPassword = bcrypt.compareSync(currentPassword, admin.password);
        if (!validPassword) {
            return res.json({ success: false, message: 'Current password is incorrect' });
        }
        
        // Generate 6-digit verification code
        const verificationCode = Math.floor(100000 + Math.random() * 900000).toString();
        
        // Store code with expiration (15 minutes)
        verificationCodes.set(req.session.user.id, {
            code: verificationCode,
            newPassword: newPassword,
            expires: Date.now() + 15 * 60 * 1000
        });
        
        // Send email
        try {
            const result = await notifier.sendEmail(
                'joshualimbaga07@gmail.com',
                'JoshTech Internet - Password Change Verification',
                `
                    <h2>Password Change Request</h2>
                    <p>A password change has been requested for your admin account.</p>
                    <p><strong>Verification Code:</strong> ${verificationCode}</p>
                    <p>This code will expire in 15 minutes.</p>
                    <p>If you did not request this change, please ignore this email.</p>
                `
            );
            
            if (result.success) {
                res.json({ success: true, message: 'Verification code sent' });
            } else {
                res.json({ success: false, message: 'Failed to send verification email: ' + result.error });
            }
        } catch (error) {
            console.error('Error sending verification email:', error);
            res.json({ success: false, message: 'Failed to send verification email' });
        }
    });
});

// Change password with verification code
app.post('/api/admin/change-password', requireAdmin, (req, res) => {
    const { currentPassword, newPassword, confirmPassword, verificationCode } = req.body;
    
    if (!currentPassword || !newPassword || !confirmPassword || !verificationCode) {
        return res.json({ success: false, message: 'All fields are required' });
    }
    
    if (newPassword !== confirmPassword) {
        return res.json({ success: false, message: 'New passwords do not match' });
    }
    
    if (newPassword.length < 6) {
        return res.json({ success: false, message: 'Password must be at least 6 characters' });
    }
    
    // Check verification code
    const storedData = verificationCodes.get(req.session.user.id);
    if (!storedData) {
        return res.json({ success: false, message: 'No verification code found. Please request a new one.' });
    }
    
    if (Date.now() > storedData.expires) {
        verificationCodes.delete(req.session.user.id);
        return res.json({ success: false, message: 'Verification code has expired. Please request a new one.' });
    }
    
    if (storedData.code !== verificationCode) {
        return res.json({ success: false, message: 'Invalid verification code' });
    }
    
    // Verify current password again
    database.getAdminByUsername(req.session.user.username, (err, admin) => {
        if (err || !admin) {
            return res.json({ success: false, message: 'Admin not found' });
        }
        
        const validPassword = bcrypt.compareSync(currentPassword, admin.password);
        if (!validPassword) {
            return res.json({ success: false, message: 'Current password is incorrect' });
        }
        
        // Update password
        const hashedPassword = bcrypt.hashSync(newPassword, 10);
        database.updateAdminPassword(admin.id, hashedPassword, (err) => {
            if (err) {
                return res.json({ success: false, message: 'Failed to update password' });
            }
            
            // Clear verification code
            verificationCodes.delete(req.session.user.id);
            
            res.json({ success: true, message: 'Password changed successfully' });
        });
    });
});

// ==================== Protected API Routes ====================

// Dashboard Stats (Admin only)
app.get('/api/stats', requireAdmin, (req, res) => {
    database.getDashboardStats((err, stats) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        // Get pending payments count
        database.getPendingPaymentsCount((err, pendingResult) => {
            if (err) {
                console.error('Error getting pending count:', err);
            }
            
            stats.pending_payments = pendingResult ? pendingResult.count : 0;
            res.json(stats);
        });
    });
});

// Active Sessions (Admin only)
app.get('/api/active-sessions', requireAdmin, (req, res) => {
    database.getActiveSessions((err, sessions) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(sessions);
    });
});

// Check user connection status (User only - for customer portal)
app.get('/api/user/connection-status', requireUser, (req, res) => {
    const pppoeUsername = req.session.user.pppoe_username;
    
    database.getActiveSessions((err, sessions) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        const isConnected = sessions.some(s => 
            s.pppoe_username === pppoeUsername || s.name === pppoeUsername
        );
        
        res.json({ 
            connected: isConnected,
            pppoe_username: pppoeUsername
        });
    });
});

// Refresh active sessions from MikroTik (Admin only)
app.post('/api/refresh-sessions', requireAdmin, async (req, res) => {
    try {
        const sessions = await mikrotik.getActivePPPoESessions();
        
        // Clear existing sessions and save new ones
        database.clearActiveSessions((err) => {
            if (err) {
                console.error('Error clearing sessions:', err.message);
            }
            
            let savedCount = 0;
            for (const session of sessions) {
                database.saveActiveSession(session, (err) => {
                    if (err) console.error('Error saving session:', err.message);
                    savedCount++;
                });
            }
            
            res.json({ 
                success: true, 
                count: sessions.length,
                sessions: sessions 
            });
        });
        
        await mikrotik.disconnect();
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Users CRUD (Admin only)
app.get('/api/users', requireAdmin, (req, res) => {
    database.getAllUsers((err, users) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        // Log status values for debugging
        users.forEach(u => console.log(`User: ${u.name}, Status: '${u.status}'`));
        res.json(users);
    });
});

app.get('/api/users/:id', requireAuth, (req, res) => {
    // Allow users to access their own data
    if (req.session.user.role === 'user' && req.session.user.id != req.params.id) {
        return res.status(403).json({ error: 'Access denied' });
    }
    
    database.getUserById(req.params.id, (err, user) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        res.json(user);
    });
});

app.post('/api/users', requireAdmin, (req, res) => {
    const user = req.body;
    
    // Validation
    if (!user.name || !user.pppoe_username || !user.due_date) {
        return res.status(400).json({ error: 'Name, PPPoE username, and due date are required' });
    }
    
    database.createUser(user, (err, id) => {
        if (err) {
            if (err.message.includes('UNIQUE constraint failed')) {
                return res.status(400).json({ error: 'PPPoE username already exists' });
            }
            return res.status(500).json({ error: err.message });
        }
        res.json({ success: true, id: id, message: 'User created successfully' });
    });
});

app.put('/api/users/:id', requireAdmin, (req, res) => {
    const user = req.body;
    
    // Validation
    if (!user.name || !user.pppoe_username || !user.due_date) {
        return res.status(400).json({ error: 'Name, PPPoE username, and due date are required' });
    }
    
    database.updateUser(req.params.id, user, (err) => {
        if (err) {
            if (err.message.includes('UNIQUE constraint failed')) {
                return res.status(400).json({ error: 'PPPoE username already exists' });
            }
            return res.status(500).json({ error: err.message });
        }
        res.json({ success: true, message: 'User updated successfully' });
    });
});

app.delete('/api/users/:id', requireAdmin, (req, res) => {
    database.deleteUser(req.params.id, (err) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json({ success: true, message: 'User deleted successfully' });
    });
});

// Upcoming Payments (Admin only)
app.get('/api/payments/upcoming', requireAdmin, (req, res) => {
    const days = parseInt(req.query.days) || 7;
    database.getUsersWithUpcomingPayments(days, (err, users) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(users);
    });
});

// Overdue Payments (Admin only)
app.get('/api/payments/overdue', requireAdmin, (req, res) => {
    database.getUsersWithOverduePayments((err, users) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(users);
    });
});

// Notifications (Admin only)
app.get('/api/notifications', requireAdmin, (req, res) => {
    const limit = parseInt(req.query.limit) || 50;
    database.getRecentNotifications(limit, (err, notifications) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(notifications);
    });
});

// Monitoring Logs (Admin only)
app.get('/api/logs', requireAdmin, (req, res) => {
    const limit = parseInt(req.query.limit) || 50;
    database.getRecentLogs(limit, (err, logs) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(logs);
    });
});

// Settings (Admin only)
app.get('/api/settings', requireAdmin, (req, res) => {
    database.getAllSettings((err, settings) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        
        // Convert to key-value object
        const settingsObj = {};
        settings.forEach(s => {
            settingsObj[s.key] = s.value;
        });
        
        res.json(settingsObj);
    });
});

app.post('/api/settings', requireAdmin, (req, res) => {
    const settings = req.body;
    
    let completed = 0;
    const total = Object.keys(settings).length;
    
    for (const [key, value] of Object.entries(settings)) {
        database.setSetting(key, value, (err) => {
            if (err) {
                console.error(`Error setting ${key}:`, err.message);
            }
            completed++;
            if (completed === total) {
                res.json({ success: true, message: 'Settings saved successfully' });
            }
        });
    }
});

// Test Connections (Admin only)
app.post('/api/test/mikrotik', requireAdmin, async (req, res) => {
    try {
        const result = await mikrotik.testConnection();
        res.json(result);
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.post('/api/test/email', requireAdmin, async (req, res) => {
    try {
        const result = await notifier.testEmail();
        res.json(result);
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// Scheduler Status (Admin only)
app.get('/api/scheduler/status', requireAdmin, (req, res) => {
    res.json(scheduler.getStatus());
});

// Manual trigger for payment check (Admin only)
app.post('/api/trigger/payment-check', requireAdmin, async (req, res) => {
    try {
        await scheduler.checkPayments();
        res.json({ success: true, message: 'Payment check triggered' });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// Manual trigger for connection check (Admin only)
app.post('/api/trigger/connection-check', requireAdmin, async (req, res) => {
    try {
        await scheduler.checkConnections();
        res.json({ success: true, message: 'Connection check triggered' });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// ==================== Payment Routes ====================

// Create payment (Admin only)
app.post('/api/payments', requireAdmin, (req, res) => {
    const payment = req.body;
    
    if (!payment.user_id || !payment.amount || !payment.month_year) {
        return res.status(400).json({ error: 'User ID, amount, and month_year are required' });
    }
    
    database.createPayment(payment, (err, id) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json({ success: true, id: id, message: 'Payment recorded successfully' });
    });
});

// Get payments by user (Admin or own data)
app.get('/api/payments/user/:userId', requireAuth, (req, res) => {
    // Allow users to access their own payment data
    if (req.session.user.role === 'user' && req.session.user.id != req.params.userId) {
        return res.status(403).json({ error: 'Access denied' });
    }
    
    const userId = req.params.userId;
    const year = req.query.year || new Date().getFullYear().toString();
    
    database.getPaymentsByUser(userId, year, (err, payments) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(payments);
    });
});

// Get payment by user and month (Admin or own data)
app.get('/api/payments/user/:userId/month/:monthYear', requireAuth, (req, res) => {
    // Allow users to access their own payment data
    if (req.session.user.role === 'user' && req.session.user.id != req.params.userId) {
        return res.status(403).json({ error: 'Access denied' });
    }
    
    const userId = req.params.userId;
    const monthYear = req.params.monthYear;
    
    database.getPaymentByUserAndMonth(userId, monthYear, (err, payment) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(payment || null);
    });
});

// ==================== Bandwidth Monitoring Routes ====================

// Record bandwidth usage (called by scheduler)
app.post('/api/bandwidth/record', requireAdmin, (req, res) => {
    const { userId, pppoeUsername, bytesIn, bytesOut } = req.body;
    
    if (!userId || !pppoeUsername || bytesIn === undefined || bytesOut === undefined) {
        return res.status(400).json({ error: 'Missing required fields' });
    }
    
    database.recordBandwidthUsage(userId, pppoeUsername, bytesIn, bytesOut, (err) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json({ success: true });
    });
});

// Get bandwidth usage by user
app.get('/api/bandwidth/user/:userId', requireAuth, (req, res) => {
    // Allow users to access their own data
    if (req.session.user.role === 'user' && req.session.user.id != req.params.userId) {
        return res.status(403).json({ error: 'Access denied' });
    }
    
    const userId = req.params.userId;
    const days = parseInt(req.query.days) || 30;
    
    database.getBandwidthUsageByUser(userId, days, (err, data) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(data);
    });
});

// Get top bandwidth users
app.get('/api/bandwidth/top-users', requireAdmin, (req, res) => {
    const days = parseInt(req.query.days) || 7;
    const limit = parseInt(req.query.limit) || 10;
    
    database.getTopBandwidthUsers(days, limit, (err, users) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(users);
    });
});

// Get bandwidth trend
app.get('/api/bandwidth/trend', requireAdmin, (req, res) => {
    const days = parseInt(req.query.days) || 30;
    
    database.getBandwidthTrend(days, (err, trend) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(trend);
    });
});

// Get unusual bandwidth activity
app.get('/api/bandwidth/unusual', requireAdmin, (req, res) => {
    const threshold = parseFloat(req.query.threshold) || 3.0; // 3x average
    
    database.getUnusualBandwidthActivity(threshold, (err, activities) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(activities);
    });
});

// Get payments by month (Admin only)
app.get('/api/payments/month/:monthYear', requireAdmin, (req, res) => {
    const monthYear = req.params.monthYear;
    
    database.getPaymentsByMonth(monthYear, (err, payments) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(payments);
    });
});

// Update payment (Admin only)
app.put('/api/payments/:id', requireAdmin, (req, res) => {
    const payment = req.body;
    
    if (!payment.amount || !payment.payment_date) {
        return res.status(400).json({ error: 'Amount and payment date are required' });
    }
    
    database.updatePayment(req.params.id, payment, (err) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json({ success: true, message: 'Payment updated successfully' });
    });
});

// Delete payment (Admin only)
app.delete('/api/payments/:id', requireAdmin, (req, res) => {
    database.deletePayment(req.params.id, (err) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json({ success: true, message: 'Payment deleted successfully' });
    });
});

// Get payment summary (Admin only)
app.get('/api/payments/summary', requireAdmin, (req, res) => {
    const year = req.query.year || new Date().getFullYear().toString();
    
    database.getPaymentSummary(year, (err, summary) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(summary);
    });
});

// Get recent payments (Admin only)
app.get('/api/payments/recent', requireAdmin, (req, res) => {
    const limit = parseInt(req.query.limit) || 10;
    
    database.getRecentPayments(limit, (err, payments) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(payments);
    });
});

// Get users with pending payments (Admin only)
app.get('/api/payments/pending-users', requireAdmin, (req, res) => {
    database.getUsersWithPendingPayments((err, users) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(users);
    });
});

// Generate PDF payment record (Admin only)
app.get('/api/payments/user/:userId/pdf', requireAdmin, async (req, res) => {
    try {
        const userId = req.params.userId;
        const year = req.query.year || new Date().getFullYear().toString();
        
        // Get user details
        const user = await new Promise((resolve, reject) => {
            database.getUserById(userId, (err, user) => {
                if (err) reject(err);
                else resolve(user);
            });
        });
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        // Get payment records
        const payments = await new Promise((resolve, reject) => {
            database.getPaymentsByUser(userId, year, (err, payments) => {
                if (err) reject(err);
                else resolve(payments);
            });
        });
        
        // Create PDF
        const doc = new PDFDocument({ margin: 50 });
        
        // Set response headers
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="payment-record-${user.pppoe_username}-${year}.pdf"`);
        
        // Pipe PDF to response
        doc.pipe(res);
        
        // Header
        doc.fontSize(24).font('Helvetica-Bold').text('JoshTech Internet', 50, 50);
        doc.fontSize(12).font('Helvetica').text('Payment Statement', 50, 80);
        doc.moveTo(50, 100).lineTo(550, 100).stroke();
        
        // User Information
        doc.fontSize(14).font('Helvetica-Bold').text('Customer Information', 50, 120);
        doc.fontSize(11).font('Helvetica');
        doc.text(`Name: ${user.name}`, 50, 145);
        doc.text(`PPPoE Username: ${user.pppoe_username}`, 50, 160);
        doc.text(`Phone: ${user.phone || 'N/A'}`, 50, 175);
        doc.text(`Email: ${user.email || 'N/A'}`, 50, 190);
        doc.text(`Monthly Fee: ₱${parseFloat(user.monthly_fee).toFixed(2)}`, 50, 205);
        doc.text(`Statement Period: ${year}`, 50, 220);
        
        // Payment Records Table
        doc.moveTo(50, 250).lineTo(550, 250).stroke();
        doc.fontSize(14).font('Helvetica-Bold').text('Payment History', 50, 265);
        
        let y = 295;
        
        // Table Header
        doc.fontSize(10).font('Helvetica-Bold');
        doc.text('Month', 50, y);
        doc.text('Amount', 150, y);
        doc.text('Date Paid', 230, y);
        doc.text('Status', 330, y);
        doc.moveTo(50, y + 15).lineTo(550, y + 15).stroke();
        
        y += 30;
        
        // Table Content
        doc.fontSize(10).font('Helvetica');
        const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 
                           'July', 'August', 'September', 'October', 'November', 'December'];
        
        let totalPaid = 0;
        let totalPending = 0;
        
        if (!payments || payments.length === 0) {
            doc.text('No payment records found for this period.', 50, y);
            y += 20;
        } else {
            payments.forEach(payment => {
                try {
                    const monthIndex = payment.month_year ? parseInt(payment.month_year.split('-')[1]) - 1 : 0;
                    const monthName = monthNames[monthIndex] || 'Unknown';
                    const paymentDate = payment.payment_date ? new Date(payment.payment_date).toLocaleDateString() : '-';
                    const amount = parseFloat(payment.amount) || 0;
                    
                    doc.text(monthName, 50, y);
                    doc.text(`₱${amount.toFixed(2)}`, 150, y);
                    doc.text(paymentDate, 230, y);
                    
                    // Status with color indicator
                    if (payment.status === 'paid') {
                        doc.fillColor('#10b981').text('PAID', 330, y);
                        totalPaid += amount;
                    } else if (payment.status === 'pending') {
                        doc.fillColor('#f59e0b').text('PENDING', 330, y);
                        totalPending += amount;
                    } else {
                        doc.fillColor('#6b7280').text((payment.status || 'UNKNOWN').toUpperCase(), 330, y);
                    }
                    doc.fillColor('#000000');
                    
                    y += 20;
                } catch (paymentError) {
                    console.error('Error processing payment row:', paymentError, payment);
                }
            });
        }
        
        // Summary
        y += 20;
        doc.moveTo(50, y).lineTo(550, y).stroke();
        y += 15;
        
        doc.fontSize(12).font('Helvetica-Bold').text('Summary', 50, y);
        y += 25;
        doc.fontSize(11).font('Helvetica');
        doc.text(`Total Paid: ₱${totalPaid.toFixed(2)}`, 50, y);
        y += 20;
        doc.text(`Total Pending: ₱${totalPending.toFixed(2)}`, 50, y);
        y += 20;
        doc.text(`Outstanding Balance: ₱${totalPending.toFixed(2)}`, 50, y);
        
        // Footer
        doc.moveTo(50, 700).lineTo(550, 700).stroke();
        doc.fontSize(9).font('Helvetica');
        doc.text('This is a computer-generated statement. For inquiries, please contact JoshTech Internet.', 50, 710);
        doc.text(`Generated on: ${new Date().toLocaleString()}`, 50, 725);
        doc.text('Thank you for choosing JoshTech Internet!', 50, 740);
        
        // Finalize PDF
        doc.end();
        
    } catch (error) {
        console.error('Error generating PDF:', error);
        console.error('Error stack:', error.stack);
        res.status(500).json({ error: 'Failed to generate PDF: ' + error.message });
    }
});

// ==================== Customer Portal API Routes ====================

// Get user's outstanding balance (User only)
app.get('/api/payments/user/:userId/balance', requireAuth, (req, res) => {
    const userId = req.params.userId;
    
    // Users can only access their own data
    if (req.session.user.role === 'user' && req.session.user.id != userId) {
        return res.status(403).json({ error: 'Access denied' });
    }
    
    database.getOutstandingBalance(userId, (err, balance) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json({ balance: balance || 0 });
    });
});

// Create payment intent for online payment (User only)
app.post('/api/payments/create-intent', requireUser, async (req, res) => {
    try {
        const { user_id, method } = req.body;
        
        // Verify user is creating payment for themselves
        if (req.session.user.id != user_id) {
            return res.status(403).json({ error: 'Access denied' });
        }
        
        // Get user details
        const user = await new Promise((resolve, reject) => {
            database.getUserById(user_id, (err, user) => {
                if (err) reject(err);
                else resolve(user);
            });
        });
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        // Get outstanding balance
        const balance = await new Promise((resolve, reject) => {
            database.getOutstandingBalance(user_id, (err, balance) => {
                if (err) reject(err);
                else resolve(balance || 0);
            });
        });
        
        if (balance <= 0) {
            return res.json({ success: false, message: 'No outstanding balance' });
        }
        
        // For now, return a mock response
        // In production, integrate with PayMongo or similar payment gateway
        res.json({
            success: true,
            message: 'Payment integration coming soon',
            amount: balance,
            method: method,
            checkout_url: null
        });
        
    } catch (error) {
        console.error('Error creating payment intent:', error);
        res.status(500).json({ error: 'Failed to create payment intent' });
    }
});

// Log payment attempt (User only)
app.post('/api/payments/log-attempt', requireUser, async (req, res) => {
    try {
        const { user_id, amount, method, gcash_number } = req.body;
        
        // Verify user is logging for themselves
        if (req.session.user.id != user_id) {
            return res.status(403).json({ error: 'Access denied' });
        }
        
        // Log the payment attempt
        console.log(`[PAYMENT ATTEMPT] User ${user_id} attempting to pay ₱${amount} via ${method} to ${gcash_number}`);
        
        // Create a notification for admin
        database.getUserById(user_id, (err, user) => {
            if (!err && user) {
                database.createNotification({
                    user_id: user_id,
                    type: 'payment_attempt',
                    message: `${user.name} initiated GCash payment of ₱${amount}`,
                    status: 'pending'
                }, (err) => {
                    if (err) console.error('Error logging notification:', err.message);
                });
            }
        });
        
        res.json({ success: true, message: 'Payment attempt logged' });
    } catch (error) {
        console.error('Error logging payment attempt:', error);
        res.status(500).json({ error: 'Failed to log payment attempt' });
    }
});

// ==================== HTML Routes ====================

// Login page (public)
app.get('/login', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

// Admin pages (require admin)
app.get('/', requireAdmin, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/users', requireAdmin, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'users.html'));
});

app.get('/settings', requireAdmin, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'settings.html'));
});

// Customer portal (require user auth)
app.get('/portal', requireUser, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'portal.html'));
});

// User billing page (require auth)
app.get('/billing.html', requireAuth, (req, res) => {
    if (req.session.user.role !== 'user') {
        return res.redirect('/');
    }
    res.sendFile(path.join(__dirname, 'public', 'billing.html'));
});

// Error handling middleware
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({ error: 'Something went wrong!' });
});

// Start server
app.listen(PORT, () => {
    console.log(`=================================`);
    console.log(`JoshTech Internet`);
    console.log(`ISP Management System`);
    console.log(`=================================`);
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Dashboard: http://localhost:${PORT}/`);
    console.log(`Users: http://localhost:${PORT}/users`);
    console.log(`Settings: http://localhost:${PORT}/settings`);
    console.log(`=================================`);
});

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\nShutting down gracefully...');
    scheduler.stop();
    database.close();
    process.exit(0);
});

process.on('SIGTERM', () => {
    console.log('\nShutting down gracefully...');
    scheduler.stop();
    database.close();
    process.exit(0);
});
