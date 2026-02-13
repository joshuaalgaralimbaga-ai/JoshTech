const nodemailer = require('nodemailer');
require('dotenv').config();

class Notifier {
    constructor() {
        this.transporter = null;
        this.initTransporter();
    }

    initTransporter() {
        const host = process.env.EMAIL_HOST || 'smtp.gmail.com';
        const port = parseInt(process.env.EMAIL_PORT) || 587;
        const secure = process.env.EMAIL_SECURE === 'true';
        const user = process.env.EMAIL_USER;
        const pass = process.env.EMAIL_PASS;

        if (!user || !pass) {
            console.warn('Email credentials not configured. Notifications will be logged but not sent.');
            return;
        }

        this.transporter = nodemailer.createTransport({
            host: host,
            port: port,
            secure: secure,
            auth: {
                user: user,
                pass: pass
            },
            tls: {
                rejectUnauthorized: false
            }
        });

        // Verify connection
        this.transporter.verify((error, success) => {
            if (error) {
                console.error('Email transporter verification failed:', error.message);
            } else {
                console.log('Email transporter is ready to send messages');
            }
        });
    }

    async sendEmail(to, subject, htmlContent) {
        if (!this.transporter) {
            console.log(`[EMAIL NOT SENT - No transporter] To: ${to}, Subject: ${subject}`);
            return { success: false, error: 'Email not configured' };
        }

        try {
            const from = process.env.EMAIL_FROM || process.env.EMAIL_USER;
            const info = await this.transporter.sendMail({
                from: `"ISP Monitor" <${from}>`,
                to: to,
                subject: subject,
                html: htmlContent
            });

            console.log(`Email sent: ${info.messageId}`);
            return { success: true, messageId: info.messageId };
        } catch (error) {
            console.error('Failed to send email:', error.message);
            return { success: false, error: error.message };
        }
    }

    // Email Templates
    getDisconnectionTemplate(user, sessionInfo) {
        const date = new Date().toLocaleString();
        return `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2 style="color: #dc3545;">User Disconnection Alert</h2>
                <p><strong>Alert Time:</strong> ${date}</p>
                <hr style="border: none; border-top: 1px solid #ddd;">
                <h3>User Details</h3>
                <table style="width: 100%; border-collapse: collapse;">
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>Name:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd;">${user.name}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>PPPoE Username:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd;">${user.pppoe_username}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>Phone:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd;">${user.phone || 'N/A'}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>Email:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd;">${user.email || 'N/A'}</td>
                    </tr>
                </table>
                ${sessionInfo ? `
                <h3>Last Session Info</h3>
                <table style="width: 100%; border-collapse: collapse;">
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>IP Address:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd;">${sessionInfo.ip_address || 'N/A'}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>Uptime:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd;">${sessionInfo.uptime || 'N/A'}</td>
                    </tr>
                </table>
                ` : ''}
                <hr style="border: none; border-top: 1px solid #ddd;">
                <p style="color: #666; font-size: 12px;">This is an automated notification from your ISP Monitoring System.</p>
            </div>
        `;
    }

    getPaymentReminderTemplate(user, daysUntilDue) {
        const dueDate = new Date(user.due_date).toLocaleDateString();
        const urgencyColor = daysUntilDue <= 1 ? '#dc3545' : (daysUntilDue <= 3 ? '#fd7e14' : '#0d6efd');
        const urgencyText = daysUntilDue <= 1 ? 'Due Tomorrow!' : (daysUntilDue <= 3 ? 'Due in 3 Days' : 'Upcoming Payment');
        
        return `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2 style="color: ${urgencyColor};">Payment Reminder - ${urgencyText}</h2>
                <hr style="border: none; border-top: 1px solid #ddd;">
                <h3>User Details</h3>
                <table style="width: 100%; border-collapse: collapse;">
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>Name:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd;">${user.name}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>PPPoE Username:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd;">${user.pppoe_username}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>Phone:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd;">${user.phone || 'N/A'}</td>
                    </tr>
                </table>
                <h3>Payment Details</h3>
                <table style="width: 100%; border-collapse: collapse;">
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>Due Date:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd; color: ${urgencyColor}; font-weight: bold;">${dueDate}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>Monthly Fee:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd;">₱${user.monthly_fee.toFixed(2)}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>Days Remaining:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd; color: ${urgencyColor}; font-weight: bold;">${daysUntilDue} day(s)</td>
                    </tr>
                </table>
                <hr style="border: none; border-top: 1px solid #ddd;">
                <p style="color: #666; font-size: 12px;">This is an automated reminder from your ISP Monitoring System.</p>
            </div>
        `;
    }

    getOverdueTemplate(user) {
        const dueDate = new Date(user.due_date).toLocaleDateString();
        const daysOverdue = Math.floor((new Date() - new Date(user.due_date)) / (1000 * 60 * 60 * 24));
        
        return `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2 style="color: #dc3545;">OVERDUE PAYMENT ALERT</h2>
                <p style="color: #dc3545; font-weight: bold;">This payment is now ${daysOverdue} day(s) overdue!</p>
                <hr style="border: none; border-top: 1px solid #ddd;">
                <h3>User Details</h3>
                <table style="width: 100%; border-collapse: collapse;">
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>Name:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd;">${user.name}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>PPPoE Username:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd;">${user.pppoe_username}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>Phone:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd;">${user.phone || 'N/A'}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>Email:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd;">${user.email || 'N/A'}</td>
                    </tr>
                </table>
                <h3>Payment Details</h3>
                <table style="width: 100%; border-collapse: collapse;">
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>Due Date:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd; color: #dc3545; font-weight: bold;">${dueDate}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>Amount Due:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">₱${user.monthly_fee.toFixed(2)}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px; border: 1px solid #ddd;"><strong>Days Overdue:</strong></td>
                        <td style="padding: 8px; border: 1px solid #ddd; color: #dc3545; font-weight: bold;">${daysOverdue} day(s)</td>
                    </tr>
                </table>
                <hr style="border: none; border-top: 1px solid #ddd;">
                <p style="color: #666; font-size: 12px;">This is an automated alert from your ISP Monitoring System.</p>
            </div>
        `;
    }

    // Notification Methods
    async notifyDisconnection(user, sessionInfo = null) {
        const adminEmail = process.env.ADMIN_EMAIL;
        if (!adminEmail) {
            console.log('Admin email not configured, skipping disconnection notification');
            return { success: false, error: 'Admin email not configured' };
        }

        const subject = `Disconnection Alert: ${user.name} (${user.pppoe_username})`;
        const html = this.getDisconnectionTemplate(user, sessionInfo);
        
        return await this.sendEmail(adminEmail, subject, html);
    }

    async notifyPaymentReminder(user, daysUntilDue) {
        const adminEmail = process.env.ADMIN_EMAIL;
        if (!adminEmail) {
            console.log('Admin email not configured, skipping payment reminder');
            return { success: false, error: 'Admin email not configured' };
        }

        const subject = `Payment Reminder: ${user.name} - Due in ${daysUntilDue} day(s)`;
        const html = this.getPaymentReminderTemplate(user, daysUntilDue);
        
        return await this.sendEmail(adminEmail, subject, html);
    }

    async notifyOverduePayment(user) {
        const adminEmail = process.env.ADMIN_EMAIL;
        if (!adminEmail) {
            console.log('Admin email not configured, skipping overdue notification');
            return { success: false, error: 'Admin email not configured' };
        }

        const daysOverdue = Math.floor((new Date() - new Date(user.due_date)) / (1000 * 60 * 60 * 24));
        const subject = `OVERDUE: ${user.name} - ${daysOverdue} day(s) overdue`;
        const html = this.getOverdueTemplate(user);
        
        return await this.sendEmail(adminEmail, subject, html);
    }

    async testEmail() {
        const adminEmail = process.env.ADMIN_EMAIL;
        if (!adminEmail) {
            return { success: false, error: 'Admin email not configured' };
        }

        const subject = 'ISP Monitor - Test Email';
        const html = `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2 style="color: #28a745;">Test Email Successful!</h2>
                <p>Your ISP Monitoring System email configuration is working correctly.</p>
                <p>Time sent: ${new Date().toLocaleString()}</p>
                <hr style="border: none; border-top: 1px solid #ddd;">
                <p style="color: #666; font-size: 12px;">This is a test message from your ISP Monitoring System.</p>
            </div>
        `;
        
        return await this.sendEmail(adminEmail, subject, html);
    }
}

module.exports = new Notifier();
