const cron = require('node-cron');
const database = require('./database');
const mikrotik = require('./mikrotik');
const notifier = require('./notifier');

class Scheduler {
    constructor() {
        this.monitoringJob = null;
        this.paymentJob = null;
        this.previousSessions = new Map(); // Store previous session state
        this.isRunning = false;
    }

    start() {
        if (this.isRunning) {
            console.log('Scheduler is already running');
            return;
        }

        console.log('Starting scheduler...');
        this.isRunning = true;

        // Monitoring job - check every 1 minute for disconnections
        this.monitoringJob = cron.schedule('* * * * *', async () => {
            await this.checkConnections();
        });

        // Payment reminder job - check every 6 hours
        this.paymentJob = cron.schedule('0 */6 * * *', async () => {
            await this.checkPayments();
        });

        // Bandwidth monitoring job - record every 15 minutes
        this.bandwidthJob = cron.schedule('*/15 * * * *', async () => {
            await this.recordBandwidthUsage();
        });

        // Initial check (run in background without blocking)
        setTimeout(() => this.checkConnections(), 5000);
        setTimeout(() => this.checkPayments(), 10000);
        setTimeout(() => this.recordBandwidthUsage(), 15000);

        console.log('Scheduler started successfully');
        console.log('- Connection monitoring: every 1 minute');
        console.log('- Payment checks: every 6 hours');
        console.log('- Bandwidth recording: every 15 minutes');
    }

    stop() {
        if (this.monitoringJob) {
            this.monitoringJob.stop();
            this.monitoringJob = null;
        }
        if (this.paymentJob) {
            this.paymentJob.stop();
            this.paymentJob = null;
        }
        if (this.bandwidthJob) {
            this.bandwidthJob.stop();
            this.bandwidthJob = null;
        }
        this.isRunning = false;
        console.log('Scheduler stopped');
    }

    async checkConnections() {
        try {
            console.log(`[${new Date().toISOString()}] Checking PPPoE connections...`);
            
            // Add timeout to prevent hanging
            const timeoutPromise = new Promise((_, reject) => 
                setTimeout(() => reject(new Error('Connection check timeout')), 30000)
            );
            
            const currentSessions = await Promise.race([
                mikrotik.getActivePPPoESessions(),
                timeoutPromise
            ]);
            
            const currentUsernames = new Set();

            // Update active sessions in database
            for (const session of currentSessions) {
                currentUsernames.add(session.name);
                
                // Save to active sessions
                database.saveActiveSession(session, (err) => {
                    if (err) console.error('Error saving active session:', err.message);
                });

                // Check if user just connected (wasn't in previous sessions)
                if (!this.previousSessions.has(session.name)) {
                    await this.handleUserConnected(session);
                }
            }

            // Check for disconnections
            for (const [username, sessionData] of this.previousSessions) {
                if (!currentUsernames.has(username)) {
                    await this.handleUserDisconnected(username, sessionData);
                }
            }

            // Update previous sessions for next check
            this.previousSessions.clear();
            for (const session of currentSessions) {
                this.previousSessions.set(session.name, {
                    address: session.address,
                    uptime: session.uptime,
                    'bytes-in': session['bytes-in'],
                    'bytes-out': session['bytes-out'],
                    lastSeen: new Date()
                });
            }

            console.log(`[${new Date().toISOString()}] Connection check complete. Active sessions: ${currentSessions.length}`);
        } catch (error) {
            console.error('Error checking connections:', error.message);
        } finally {
            try {
                await mikrotik.disconnect();
            } catch (err) {
                // Ignore disconnect errors
            }
        }
    }

    async handleUserConnected(session) {
        try {
            // Find user in database
            database.getUserByPPPoEUsername(session.name, (err, user) => {
                if (err) {
                    console.error('Error finding user:', err.message);
                    return;
                }

                if (user) {
                    // Log the connection event
                    database.createLog({
                        user_id: user.id,
                        event_type: 'connected',
                        event_data: {
                            ip_address: session.address,
                            uptime: session.uptime
                        }
                    }, (err) => {
                        if (err) console.error('Error logging connection:', err.message);
                    });

                    console.log(`User connected: ${user.name} (${session.name})`);
                } else {
                    console.log(`Unknown user connected: ${session.name}`);
                }
            });
        } catch (error) {
            console.error('Error handling user connection:', error.message);
        }
    }

    async handleUserDisconnected(username, sessionData) {
        try {
            // Find user in database
            database.getUserByPPPoEUsername(username, async (err, user) => {
                if (err) {
                    console.error('Error finding user:', err.message);
                    return;
                }

                if (user) {
                    // Log the disconnection event
                    database.createLog({
                        user_id: user.id,
                        event_type: 'disconnected',
                        event_data: sessionData
                    }, (err) => {
                        if (err) console.error('Error logging disconnection:', err.message);
                    });

                    // Send notification if enabled
                    const notifyOnDisconnect = process.env.NOTIFY_ON_DISCONNECT === 'true';
                    if (notifyOnDisconnect) {
                        const result = await notifier.notifyDisconnection(user, sessionData);
                        
                        // Log notification
                        database.createNotification({
                            user_id: user.id,
                            type: 'disconnection',
                            message: `User ${user.name} disconnected`,
                            status: result.success ? 'sent' : 'failed'
                        }, (err) => {
                            if (err) console.error('Error logging notification:', err.message);
                        });
                    }

                    console.log(`User disconnected: ${user.name} (${username})`);
                } else {
                    console.log(`Unknown user disconnected: ${username}`);
                }
            });
        } catch (error) {
            console.error('Error handling user disconnection:', error.message);
        }
    }

    async checkPayments() {
        try {
            console.log(`[${new Date().toISOString()}] Checking payment due dates...`);

            const notifyDays = process.env.NOTIFY_PAYMENT_DAYS 
                ? process.env.NOTIFY_PAYMENT_DAYS.split(',').map(d => parseInt(d.trim()))
                : [7, 3, 1];

            // Check for upcoming payments
            const maxDays = Math.max(...notifyDays);
            database.getUsersWithUpcomingPayments(maxDays, async (err, users) => {
                if (err) {
                    console.error('Error fetching upcoming payments:', err.message);
                    return;
                }

                for (const user of users) {
                    const dueDate = new Date(user.due_date);
                    const today = new Date();
                    today.setHours(0, 0, 0, 0);
                    dueDate.setHours(0, 0, 0, 0);
                    
                    const daysUntilDue = Math.floor((dueDate - today) / (1000 * 60 * 60 * 24));

                    // Check if this day is in our notification schedule
                    if (notifyDays.includes(daysUntilDue)) {
                        await this.sendPaymentReminder(user, daysUntilDue);
                    }
                }
            });

            // Check for overdue payments
            database.getUsersWithOverduePayments(async (err, users) => {
                if (err) {
                    console.error('Error fetching overdue payments:', err.message);
                    return;
                }

                for (const user of users) {
                    const dueDate = new Date(user.due_date);
                    const today = new Date();
                    const daysOverdue = Math.floor((today - dueDate) / (1000 * 60 * 60 * 24));

                    // Send overdue notification once per day (when daysOverdue is a whole number check)
                    // Only notify if it's the first time or every 3 days after
                    if (daysOverdue === 1 || daysOverdue % 3 === 0) {
                        await this.sendOverdueNotification(user);
                    }
                }
            });

            console.log(`[${new Date().toISOString()}] Payment check complete`);
        } catch (error) {
            console.error('Error checking payments:', error.message);
        }
    }

    async sendPaymentReminder(user, daysUntilDue) {
        try {
            const result = await notifier.notifyPaymentReminder(user, daysUntilDue);
            
            // Log notification
            database.createNotification({
                user_id: user.id,
                type: 'payment_reminder',
                message: `Payment reminder sent for ${user.name} - Due in ${daysUntilDue} day(s)`,
                status: result.success ? 'sent' : 'failed'
            }, (err) => {
                if (err) console.error('Error logging notification:', err.message);
            });

            console.log(`Payment reminder sent to ${user.name} (${daysUntilDue} days until due)`);
        } catch (error) {
            console.error('Error sending payment reminder:', error.message);
        }
    }

    async sendOverdueNotification(user) {
        try {
            const result = await notifier.notifyOverduePayment(user);
            
            // Log notification
            database.createNotification({
                user_id: user.id,
                type: 'payment_overdue',
                message: `Overdue payment notification sent for ${user.name}`,
                status: result.success ? 'sent' : 'failed'
            }, (err) => {
                if (err) console.error('Error logging notification:', err.message);
            });

            console.log(`Overdue notification sent for ${user.name}`);
        } catch (error) {
            console.error('Error sending overdue notification:', error.message);
        }
    }

    async recordBandwidthUsage() {
        try {
            // Add timeout to prevent hanging
            const timeoutPromise = new Promise((_, reject) => 
                setTimeout(() => reject(new Error('Bandwidth recording timeout')), 30000)
            );
            
            const sessions = await Promise.race([
                mikrotik.getActivePPPoESessions(),
                timeoutPromise
            ]);
            
            for (const session of sessions) {
                // Find user by PPPoE username
                database.getUserByPPPoEUsername(session.name, (err, user) => {
                    if (err || !user) {
                        return;
                    }
                    
                    const bytesIn = parseInt(session['bytes-in']) || 0;
                    const bytesOut = parseInt(session['bytes-out']) || 0;
                    
                    database.recordBandwidthUsage(
                        user.id,
                        session.name,
                        bytesIn,
                        bytesOut,
                        (err) => {
                            if (err) {
                                console.error(`Error recording bandwidth for ${session.name}:`, err.message);
                            }
                        }
                    );
                });
            }
            
            console.log(`Bandwidth usage recorded for ${sessions.length} active sessions`);
        } catch (error) {
            console.error('Error recording bandwidth usage:', error.message);
        } finally {
            try {
                await mikrotik.disconnect();
            } catch (err) {
                // Ignore disconnect errors
            }
        }
    }

    getStatus() {
        return {
            isRunning: this.isRunning,
            activeSessions: this.previousSessions.size,
            lastCheck: this.previousSessions.size > 0 ? new Date().toISOString() : null
        };
    }
}

module.exports = new Scheduler();
