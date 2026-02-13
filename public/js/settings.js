// Settings JavaScript

// Show alert
function showAlert(message, type) {
    const container = document.getElementById('alertContainer');
    const alert = document.createElement('div');
    alert.className = `alert alert-${type}`;
    alert.innerHTML = message;
    container.appendChild(alert);
    
    setTimeout(() => alert.remove(), 5000);
}

// Load settings from environment (via API)
async function loadSettings() {
    // Note: We can't read .env file directly for security
    // These fields will be empty initially and user needs to fill them
    // Settings will be saved to database for runtime use
    
    try {
        const response = await fetch('/api/settings');
        const settings = await response.json();
        
        // Fill in saved settings if available
        if (settings.mikrotikHost) document.getElementById('mikrotikHost').value = settings.mikrotikHost;
        if (settings.mikrotikPort) document.getElementById('mikrotikPort').value = settings.mikrotikPort;
        if (settings.mikrotikUser) document.getElementById('mikrotikUser').value = settings.mikrotikUser;
        if (settings.emailHost) document.getElementById('emailHost').value = settings.emailHost;
        if (settings.emailPort) document.getElementById('emailPort').value = settings.emailPort;
        if (settings.emailUser) document.getElementById('emailUser').value = settings.emailUser;
        if (settings.adminEmail) document.getElementById('adminEmail').value = settings.adminEmail;
        if (settings.serverPort) document.getElementById('serverPort').value = settings.serverPort;
        if (settings.notifyOnDisconnect) document.getElementById('notifyOnDisconnect').checked = settings.notifyOnDisconnect === 'true';
        if (settings.notifyPaymentDays) document.getElementById('notifyPaymentDays').value = settings.notifyPaymentDays;
    } catch (error) {
        console.error('Error loading settings:', error);
    }
    
    // Load scheduler status
    loadSchedulerStatus();
}

// Save settings
async function saveSettings() {
    const settings = {
        mikrotikHost: document.getElementById('mikrotikHost').value,
        mikrotikPort: document.getElementById('mikrotikPort').value,
        mikrotikUser: document.getElementById('mikrotikUser').value,
        mikrotikPass: document.getElementById('mikrotikPass').value,
        emailHost: document.getElementById('emailHost').value,
        emailPort: document.getElementById('emailPort').value,
        emailUser: document.getElementById('emailUser').value,
        emailPass: document.getElementById('emailPass').value,
        adminEmail: document.getElementById('adminEmail').value,
        serverPort: document.getElementById('serverPort').value,
        notifyOnDisconnect: document.getElementById('notifyOnDisconnect').checked.toString(),
        notifyPaymentDays: document.getElementById('notifyPaymentDays').value
    };
    
    try {
        const response = await fetch('/api/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(settings)
        });
        
        const result = await response.json();
        
        if (result.success) {
            showAlert('Settings saved successfully! Note: Some changes may require a server restart.', 'success');
        } else {
            showAlert(result.error || 'Error saving settings', 'danger');
        }
    } catch (error) {
        console.error('Error saving settings:', error);
        showAlert('Error saving settings', 'danger');
    }
}

// Test MikroTik connection
async function testMikroTik() {
    const btn = document.querySelector('button[onclick="testMikroTik()"]');
    const resultSpan = document.getElementById('mikrotikTestResult');
    
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Testing...';
    resultSpan.innerHTML = '';
    
    try {
        const response = await fetch('/api/test/mikrotik', {
            method: 'POST'
        });
        
        const result = await response.json();
        
        if (result.success) {
            resultSpan.innerHTML = `<span class="text-success"><i class="fas fa-check"></i> Connected! Router: ${result.identity}</span>`;
        } else {
            resultSpan.innerHTML = `<span class="text-danger"><i class="fas fa-times"></i> Failed: ${result.error}</span>`;
        }
    } catch (error) {
        resultSpan.innerHTML = `<span class="text-danger"><i class="fas fa-times"></i> Error: ${error.message}</span>`;
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-plug"></i> Test Connection';
    }
}

// Test email
async function testEmail() {
    const btn = document.querySelector('button[onclick="testEmail()"]');
    const resultSpan = document.getElementById('emailTestResult');
    
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending...';
    resultSpan.innerHTML = '';
    
    try {
        const response = await fetch('/api/test/email', {
            method: 'POST'
        });
        
        const result = await response.json();
        
        if (result.success) {
            resultSpan.innerHTML = `<span class="text-success"><i class="fas fa-check"></i> Test email sent!</span>`;
        } else {
            resultSpan.innerHTML = `<span class="text-danger"><i class="fas fa-times"></i> Failed: ${result.error}</span>`;
        }
    } catch (error) {
        resultSpan.innerHTML = `<span class="text-danger"><i class="fas fa-times"></i> Error: ${error.message}</span>`;
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-paper-plane"></i> Test Email';
    }
}

// Load scheduler status
async function loadSchedulerStatus() {
    try {
        const response = await fetch('/api/scheduler/status');
        const status = await response.json();
        
        const container = document.getElementById('schedulerStatus');
        container.innerHTML = `
            <p><strong>Status:</strong> <span class="${status.isRunning ? 'text-success' : 'text-danger'}">
                ${status.isRunning ? '<i class="fas fa-check-circle"></i> Running' : '<i class="fas fa-times-circle"></i> Stopped'}
            </span></p>
            <p><strong>Active Sessions Tracked:</strong> ${status.activeSessions}</p>
            <p><strong>Last Check:</strong> ${status.lastCheck ? new Date(status.lastCheck).toLocaleString() : 'Never'}</p>
            <hr>
            <p class="text-muted">
                <i class="fas fa-info-circle"></i> 
                Connection monitoring runs every 1 minute.<br>
                Payment checks run every 6 hours.
            </p>
        `;
    } catch (error) {
        console.error('Error loading scheduler status:', error);
        document.getElementById('schedulerStatus').innerHTML = 
            '<p class="text-danger">Error loading scheduler status</p>';
    }
}

// Trigger payment check manually
async function triggerPaymentCheck() {
    const btn = document.querySelector('button[onclick="triggerPaymentCheck()"]');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Running...';
    
    try {
        const response = await fetch('/api/trigger/payment-check', { method: 'POST' });
        const result = await response.json();
        
        if (result.success) {
            showAlert('Payment check completed', 'success');
        } else {
            showAlert(result.error || 'Payment check failed', 'danger');
        }
    } catch (error) {
        showAlert('Error running payment check', 'danger');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-calendar-check"></i> Run Payment Check Now';
    }
}

// Trigger connection check manually
async function triggerConnectionCheck() {
    const btn = document.querySelector('button[onclick="triggerConnectionCheck()"]');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Running...';
    
    try {
        const response = await fetch('/api/trigger/connection-check', { method: 'POST' });
        const result = await response.json();
        
        if (result.success) {
            showAlert('Connection check completed', 'success');
            loadSchedulerStatus(); // Refresh status
        } else {
            showAlert(result.error || 'Connection check failed', 'danger');
        }
    } catch (error) {
        showAlert('Error running connection check', 'danger');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-sync"></i> Run Connection Check Now';
    }
}

// Show password alert
function showPasswordAlert(message, type) {
    const container = document.getElementById('passwordAlert');
    container.innerHTML = `<div class="alert alert-${type}">${message}</div>`;
    setTimeout(() => container.innerHTML = '', 5000);
}

// Request verification code
async function requestVerificationCode() {
    const currentPassword = document.getElementById('currentPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmPassword').value;
    
    if (!currentPassword || !newPassword || !confirmPassword) {
        showPasswordAlert('Please fill in all password fields', 'danger');
        return;
    }
    
    if (newPassword !== confirmPassword) {
        showPasswordAlert('New passwords do not match', 'danger');
        return;
    }
    
    if (newPassword.length < 6) {
        showPasswordAlert('New password must be at least 6 characters', 'danger');
        return;
    }
    
    const btn = document.getElementById('requestCodeBtn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending...';
    
    try {
        const response = await fetch('/api/admin/request-password-change', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ currentPassword, newPassword })
        });
        
        const result = await response.json();
        
        if (result.success) {
            showPasswordAlert('Verification code sent to joshualimbaga07@gmail.com', 'success');
            document.getElementById('verificationSection').style.display = 'flex';
            document.getElementById('requestCodeBtn').style.display = 'none';
            document.getElementById('changePasswordBtn').style.display = 'inline-block';
        } else {
            showPasswordAlert(result.message || 'Failed to send verification code', 'danger');
        }
    } catch (error) {
        showPasswordAlert('Error sending verification code', 'danger');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-envelope"></i> Request Verification Code';
    }
}

// Change password
async function changePassword() {
    const currentPassword = document.getElementById('currentPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmPassword').value;
    const verificationCode = document.getElementById('verificationCode').value;
    
    if (!verificationCode) {
        showPasswordAlert('Please enter the verification code', 'danger');
        return;
    }
    
    const btn = document.getElementById('changePasswordBtn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Changing...';
    
    try {
        const response = await fetch('/api/admin/change-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                currentPassword, 
                newPassword, 
                confirmPassword,
                verificationCode 
            })
        });
        
        const result = await response.json();
        
        if (result.success) {
            showPasswordAlert('Password changed successfully! Please login again.', 'success');
            // Clear form
            document.getElementById('currentPassword').value = '';
            document.getElementById('newPassword').value = '';
            document.getElementById('confirmPassword').value = '';
            document.getElementById('verificationCode').value = '';
            document.getElementById('verificationSection').style.display = 'none';
            document.getElementById('requestCodeBtn').style.display = 'inline-block';
            document.getElementById('changePasswordBtn').style.display = 'none';
            
            // Logout after 2 seconds
            setTimeout(async () => {
                await fetch('/api/logout', { method: 'POST' });
                window.location.href = '/login.html';
            }, 2000);
        } else {
            showPasswordAlert(result.message || 'Failed to change password', 'danger');
        }
    } catch (error) {
        showPasswordAlert('Error changing password', 'danger');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-key"></i> Change Password';
    }
}

// Initialize
document.addEventListener('DOMContentLoaded', loadSettings);
