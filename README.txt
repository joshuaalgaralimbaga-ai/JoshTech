========================================
ISP MONITORING SYSTEM - Setup Guide
========================================

Thank you for using the ISP Monitoring System!
This application helps you monitor MikroTik PPPoE users,
track payment due dates, and receive email notifications.

========================================
QUICK START
========================================

1. CONFIGURE YOUR SETTINGS
   - Open the .env file in a text editor
   - Update the MikroTik router details:
     * MIKROTIK_HOST (your router IP)
     * MIKROTIK_USER (usually "admin")
     * MIKROTIK_PASSWORD (your router password)
   
   - Update the email settings:
     * EMAIL_USER (your Gmail address)
     * EMAIL_PASS (Gmail App Password - see below)
     * ADMIN_EMAIL (where notifications go)

2. GET GMAIL APP PASSWORD
   - Go to https://myaccount.google.com/apppasswords
   - Sign in to your Google Account
   - Select "Mail" and your device
   - Copy the 16-character password
   - Paste it in EMAIL_PASS field in .env file

3. ENABLE MIKROTIK API
   - Log in to your MikroTik router (Winbox/Webfig)
   - Go to IP -> Services
   - Enable "api" service (port 8728 by default)
   - Make sure firewall allows connections to port 8728

4. INSTALL AND RUN
   - Double-click "start.bat" to start the application
   - Or open Command Prompt and run:
     npm install
     node server.js
   
   - Open your browser to: http://localhost:3000

========================================
FEATURES
========================================

- Dashboard: View active users, upcoming payments, overdue accounts
- User Management: Add/edit/delete users with PPPoE credentials
- Payment Tracking: Set due dates and monthly fees per user
- Email Notifications:
  * Disconnection alerts (sent immediately)
  * Payment reminders (7, 3, and 1 days before due)
  * Overdue payment alerts
- Real-time Monitoring: Checks PPPoE sessions every minute

========================================
FILE STRUCTURE
========================================

server.js          - Main server file
database.js        - Database operations
mikrotik.js        - MikroTik API integration
notifier.js        - Email notification service
scheduler.js       - Background monitoring jobs
.env               - Configuration file (EDIT THIS!)
start.bat          - Windows startup script
public/            - Web interface files
  index.html       - Dashboard
  users.html       - User management
  settings.html    - Configuration page
  css/style.css    - Styles
  js/              - JavaScript files

========================================
TROUBLESHOOTING
========================================

Problem: Cannot connect to MikroTik
- Check if API service is enabled in MikroTik
- Verify IP address and credentials
- Check firewall rules on MikroTik

Problem: Emails not sending
- Verify Gmail App Password is correct
- Check if "Less secure app access" is enabled (for older accounts)
- Try using a different Gmail account

Problem: Cannot install dependencies
- Make sure Node.js is installed (https://nodejs.org)
- Run Command Prompt as Administrator
- Try: npm install --force

Problem: Port 3000 is already in use
- Change PORT in .env file to another number (e.g., 3001)
- Or close the application using port 3000

========================================
SUPPORT
========================================

For issues or questions, please check:
- MikroTik documentation: https://wiki.mikrotik.com
- Node.js documentation: https://nodejs.org/docs

========================================
