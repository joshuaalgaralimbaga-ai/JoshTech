// Dashboard JavaScript

// Format bytes to human readable
function formatBytes(bytes) {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// Format uptime from MikroTik format
function formatUptime(uptime) {
    if (!uptime) return 'N/A';
    const parts = [];
    const regex = /(\d+)([wdhms])/g;
    let match;
    const unitNames = { w: 'w', d: 'd', h: 'h', m: 'm', s: 's' };
    
    while ((match = regex.exec(uptime)) !== null) {
        parts.push(match[1] + unitNames[match[2]]);
    }
    
    return parts.length > 0 ? parts.join(' ') : uptime;
}

// Format date
function formatDate(dateString) {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleDateString() + ' ' + date.toLocaleTimeString();
}

// Load dashboard stats
async function loadStats() {
    try {
        const response = await fetch('/api/stats');
        const stats = await response.json();
        
        document.getElementById('totalUsers').textContent = stats.total_users || 0;
        document.getElementById('overduePayments').textContent = stats.overdue_payments || 0;
        document.getElementById('pendingPayments').textContent = stats.pending_payments || 0;
        
        // Note: activeSessions is updated by loadActiveSessions() to avoid conflicts
        
        // Load disconnected users count
        await loadDisconnectedCount();
        
        // Load payment summary
        await loadPaymentSummary();
        

    } catch (error) {
        console.error('Error loading stats:', error);
    }
}

// Load disconnected users count
async function loadDisconnectedCount() {
    try {
        const [usersResponse, sessionsResponse] = await Promise.all([
            fetch('/api/users'),
            fetch('/api/active-sessions')
        ]);
        
        const users = await usersResponse.json();
        const sessions = await sessionsResponse.json();
        
        const activeUsernames = new Set(sessions.map(s => s.pppoe_username));
        const disconnectedCount = users.filter(user => 
            user.status === 'active' && !activeUsernames.has(user.pppoe_username)
        ).length;
        
        document.getElementById('disconnectedUsers').textContent = disconnectedCount;
    } catch (error) {
        console.error('Error loading disconnected count:', error);
        document.getElementById('disconnectedUsers').textContent = '-';
    }
}

// Load payment summary
async function loadPaymentSummary() {
    try {
        const year = new Date().getFullYear();
        const response = await fetch(`/api/payments/summary?year=${year}`);
        const summary = await response.json();
        
        const totalRevenue = (summary.total_paid || 0) + (summary.total_pending || 0);
        document.getElementById('monthlyRevenue').textContent = '₱' + totalRevenue.toFixed(2);
    } catch (error) {
        console.error('Error loading payment summary:', error);
        document.getElementById('monthlyRevenue').textContent = '₱0.00';
    }
}

// Load recent payments
async function loadRecentPayments() {
    try {
        const response = await fetch('/api/payments/recent?limit=5');
        const payments = await response.json();
        
        const tbody = document.getElementById('recentPaymentsBody');
        
        if (payments.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted">No recent payments</td></tr>';
            return;
        }
        
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        
        tbody.innerHTML = payments.map(payment => {
            const monthIndex = parseInt(payment.month_year.split('-')[1]) - 1;
            const monthName = monthNames[monthIndex];
            
            return `
                <tr>
                    <td>${payment.user_name}</td>
                    <td>${monthName}</td>
                    <td>₱${parseFloat(payment.amount).toFixed(2)}</td>
                    <td><span class="payment-badge ${payment.status}">${payment.status}</span></td>
                </tr>
            `;
        }).join('');
    } catch (error) {
        console.error('Error loading recent payments:', error);
        document.getElementById('recentPaymentsBody').innerHTML = 
            '<tr><td colspan="4" class="text-center text-danger">Error loading payments</td></tr>';
    }
}

// Store active sessions for status comparison
let activeSessionsMap = new Map();

// Load active sessions
async function loadActiveSessions() {
    try {
        const response = await fetch('/api/active-sessions');
        const sessions = await response.json();
        
        // Update the active sessions map
        activeSessionsMap.clear();
        sessions.forEach(session => {
            activeSessionsMap.set(session.pppoe_username, session);
        });
        
        const tbody = document.getElementById('sessionsBody');
        
        if (sessions.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted">No active sessions</td></tr>';
        } else {
            tbody.innerHTML = sessions.map(session => `
                <tr>
                    <td>${session.user_name || 'Unknown'}</td>
                    <td>${session.pppoe_username}</td>
                    <td>${session.ip_address || 'N/A'}</td>
                    <td>${formatUptime(session.uptime)}</td>
                    <td>${formatBytes(session.bytes_in)}</td>
                    <td>${formatBytes(session.bytes_out)}</td>
                    <td>${formatDate(session.last_seen)}</td>
                </tr>
            `).join('');
        }
        
        // Update the active sessions count
        document.getElementById('activeSessions').textContent = sessions.length;
        
        // Also update the user status table
        await loadUserStatus();
    } catch (error) {
        console.error('Error loading sessions:', error);
        document.getElementById('sessionsBody').innerHTML = 
            '<tr><td colspan="7" class="text-center text-danger">Error loading sessions</td></tr>';
    }
}

// Load user status (all users with their connection status)
async function loadUserStatus() {
    try {
        // Get all users
        const usersResponse = await fetch('/api/users');
        const users = await usersResponse.json();
        
        // Count active connections
        let activeCount = 0;
        users.forEach(user => {
            if (activeSessionsMap.has(user.pppoe_username)) {
                activeCount++;
            }
        });
        document.getElementById('activeConnections').textContent = activeCount;
        
        const tbody = document.getElementById('userStatusBody');
        
        if (users.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted">No users found</td></tr>';
            return;
        }
        
        tbody.innerHTML = users.map(user => {
            const session = activeSessionsMap.get(user.pppoe_username);
            const isActive = !!session;
            
            return `
                <tr class="status-row ${isActive ? 'active' : 'disconnected'}" data-username="${user.pppoe_username}">
                    <td>
                        <div style="display: flex; align-items: center; gap: 10px;">
                            <div class="user-avatar" style="width: 36px; height: 36px; border-radius: 50%; background: linear-gradient(135deg, var(--primary-color), var(--primary-dark)); display: flex; align-items: center; justify-content: center; color: white; font-weight: 600; font-size: 0.9rem;">
                                ${user.name.charAt(0).toUpperCase()}
                            </div>
                            ${user.name}
                        </div>
                    </td>
                    <td>${user.pppoe_username}</td>
                    <td>
                        <span class="status-badge ${isActive ? 'active' : 'disconnected'}">
                            <span class="status-dot"></span>
                            ${isActive ? 'Active' : 'Disconnected'}
                        </span>
                    </td>
                    <td>${isActive ? (session.ip_address || 'N/A') : '-'}</td>
                    <td>${isActive ? formatUptime(session.uptime) : '-'}</td>
                    <td>${isActive ? formatDate(session.last_seen) : '-'}</td>
                </tr>
            `;
        }).join('');
    } catch (error) {
        console.error('Error loading user status:', error);
        document.getElementById('userStatusBody').innerHTML = 
            '<tr><td colspan="6" class="text-center text-danger">Error loading user status</td></tr>';
    }
}

// Refresh sessions from MikroTik
async function refreshSessions() {
    const btn = document.querySelector('button[onclick="refreshSessions()"]');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Refreshing...';
    btn.disabled = true;
    
    try {
        // Try to refresh from MikroTik
        const response = await fetch('/api/refresh-sessions', { method: 'POST' });
        
        if (response.ok) {
            const result = await response.json();
            await loadUserStatus();
            showAlert('Sessions refreshed successfully', 'success');
        } else {
            // If MikroTik fails, just reload from database
            await loadUserStatus();
            showAlert('Data refreshed from database', 'info');
        }
    } catch (error) {
        console.error('Error refreshing sessions:', error);
        // Just reload from database on error
        await loadUserStatus();
        showAlert('Data refreshed from database', 'info');
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

// Load upcoming payments
async function loadUpcomingPayments() {
    try {
        const response = await fetch('/api/payments/upcoming?days=7');
        const users = await response.json();
        
        const tbody = document.getElementById('upcomingBody');
        
        if (users.length === 0) {
            tbody.innerHTML = '<tr><td colspan="3" class="text-center text-muted">No upcoming payments</td></tr>';
            return;
        }
        
        tbody.innerHTML = users.map(user => {
            const dueDate = new Date(user.due_date);
            const today = new Date();
            const daysUntil = Math.floor((dueDate - today) / (1000 * 60 * 60 * 24));
            const urgencyClass = daysUntil <= 1 ? 'text-danger' : (daysUntil <= 3 ? 'text-warning' : '');
            
            return `
                <tr>
                    <td>${user.name}</td>
                    <td class="${urgencyClass}">${dueDate.toLocaleDateString()} (${daysUntil} days)</td>
                    <td>₱${parseFloat(user.monthly_fee).toFixed(2)}</td>
                </tr>
            `;
        }).join('');
    } catch (error) {
        console.error('Error loading upcoming payments:', error);
        document.getElementById('upcomingBody').innerHTML = 
            '<tr><td colspan="3" class="text-center text-danger">Error loading data</td></tr>';
    }
}

// Load notifications
async function loadNotifications() {
    try {
        const response = await fetch('/api/notifications?limit=10');
        const notifications = await response.json();
        
        const container = document.getElementById('notificationsList');
        
        if (notifications.length === 0) {
            container.innerHTML = '<p class="text-center text-muted">No notifications</p>';
            return;
        }
        
        container.innerHTML = notifications.map(notif => {
            const typeClass = notif.type === 'disconnection' ? 'disconnected' : 
                             (notif.type === 'payment_reminder' ? 'payment' : 'connected');
            return `
                <div class="log-item">
                    <span class="log-type ${typeClass}">${notif.type.replace('_', ' ')}</span>
                    <span class="log-time">${formatDate(notif.sent_at)}</span>
                    <div>${notif.message}</div>
                </div>
            `;
        }).join('');
    } catch (error) {
        console.error('Error loading notifications:', error);
        document.getElementById('notificationsList').innerHTML = 
            '<p class="text-center text-danger">Error loading notifications</p>';
    }
}

// Load logs
async function loadLogs() {
    try {
        const response = await fetch('/api/logs?limit=20');
        const logs = await response.json();
        
        const container = document.getElementById('logsList');
        
        if (logs.length === 0) {
            container.innerHTML = '<p class="text-center text-muted">No activity logs</p>';
            return;
        }
        
        container.innerHTML = logs.map(log => {
            const typeClass = log.event_type === 'connected' ? 'connected' : 
                             (log.event_type === 'disconnected' ? 'disconnected' : 'payment');
            const userInfo = log.user_name ? ` - ${log.user_name} (${log.pppoe_username})` : '';
            return `
                <div class="log-item">
                    <span class="log-type ${typeClass}">${log.event_type}</span>
                    <span class="log-time">${formatDate(log.created_at)}</span>
                    <div>${userInfo}</div>
                </div>
            `;
        }).join('');
    } catch (error) {
        console.error('Error loading logs:', error);
        document.getElementById('logsList').innerHTML = 
            '<p class="text-center text-danger">Error loading logs</p>';
    }
}

// Refresh all data
async function refreshData() {
    const btn = document.querySelector('button[onclick="refreshData()"]');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Refreshing...';
    btn.disabled = true;
    
    await Promise.all([
        loadStats(),
        loadActiveSessions(),
        loadUserStatus(),
        loadRecentPayments(),
        loadNotifications(),
        loadLogs()
    ]);
    
    btn.innerHTML = originalText;
    btn.disabled = false;
}

// Real-time status check - updates every 10 seconds
async function realTimeStatusCheck() {
    try {
        // Refresh sessions from MikroTik
        const response = await fetch('/api/refresh-sessions', { method: 'POST' });
        const result = await response.json();
        
        if (result.success) {
            // Update active sessions map
            activeSessionsMap.clear();
            result.sessions.forEach(session => {
                activeSessionsMap.set(session.name, session);
            });
            
            // Update active sessions table
            await loadActiveSessionsFromData(result.sessions);
            
            // Update user status table in real-time
            await loadUserStatus();
            
            // Update only the active sessions count in stats
            document.getElementById('activeSessions').textContent = result.sessions.length;
        }
    } catch (error) {
        console.error('Real-time check error:', error);
    }
}

// Load active sessions from provided data (used by real-time check)
async function loadActiveSessionsFromData(sessions) {
    const tbody = document.getElementById('sessionsBody');
    
    if (sessions.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted">No active sessions</td></tr>';
        return;
    }
    
    tbody.innerHTML = sessions.map(session => `
        <tr>
            <td>${session.name || 'Unknown'}</td>
            <td>${session.name}</td>
            <td>${session.address || 'N/A'}</td>
            <td>${formatUptime(session.uptime)}</td>
            <td>${formatBytes(session['bytes-in'])}</td>
            <td>${formatBytes(session['bytes-out'])}</td>
            <td>${formatDate(new Date())}</td>
        </tr>
    `).join('');
}

// Show alert
function showAlert(message, type) {
    const alert = document.createElement('div');
    alert.className = `alert alert-${type}`;
    alert.innerHTML = message;
    
    const container = document.querySelector('.main-content');
    container.insertBefore(alert, container.firstChild);
    
    setTimeout(() => alert.remove(), 3000);
}

// ==================== Pending/Overdue Payments Modals ====================

// Show pending payments modal
async function showPendingPaymentsModal() {
    document.getElementById('pendingPaymentsModal').classList.add('active');
    await loadPendingPaymentsList();
}

// Close pending payments modal
function closePendingPaymentsModal() {
    document.getElementById('pendingPaymentsModal').classList.remove('active');
}

// Load pending payments list
async function loadPendingPaymentsList() {
    try {
        const response = await fetch('/api/payments/pending-users');
        const users = await response.json();
        
        const tbody = document.getElementById('pendingPaymentsBody');
        
        if (users.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted">No pending payments</td></tr>';
            return;
        }
        
        tbody.innerHTML = users.map(user => {
            const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
            const monthIndex = parseInt(user.month_year.split('-')[1]) - 1;
            const monthName = monthNames[monthIndex] + ' ' + user.month_year.split('-')[0];
            
            return `
                <tr>
                    <td>${user.name}</td>
                    <td>${user.pppoe_username}</td>
                    <td>${monthName}</td>
                    <td>₱${parseFloat(user.paid_amount).toFixed(2)}</td>
                </tr>
            `;
        }).join('');
    } catch (error) {
        console.error('Error loading pending payments:', error);
        document.getElementById('pendingPaymentsBody').innerHTML = 
            '<tr><td colspan="4" class="text-center text-danger">Error loading data</td></tr>';
    }
}

// Show overdue payments modal
async function showOverduePaymentsModal() {
    document.getElementById('overduePaymentsModal').classList.add('active');
    await loadOverduePaymentsList();
}

// Close overdue payments modal
function closeOverduePaymentsModal() {
    document.getElementById('overduePaymentsModal').classList.remove('active');
}

// Load overdue payments list
async function loadOverduePaymentsList() {
    try {
        const response = await fetch('/api/payments/overdue');
        const users = await response.json();
        
        const tbody = document.getElementById('overduePaymentsBody');
        
        if (users.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted">No overdue payments</td></tr>';
            return;
        }
        
        tbody.innerHTML = users.map(user => {
            const dueDate = new Date(user.due_date);
            const today = new Date();
            const daysOverdue = Math.floor((today - dueDate) / (1000 * 60 * 60 * 24));
            
            return `
                <tr>
                    <td>${user.name}</td>
                    <td>${user.pppoe_username}</td>
                    <td>${dueDate.toLocaleDateString()}</td>
                    <td><span class="text-danger">${daysOverdue} days</span></td>
                    <td>₱${parseFloat(user.monthly_fee).toFixed(2)}</td>
                </tr>
            `;
        }).join('');
    } catch (error) {
        console.error('Error loading overdue payments:', error);
        document.getElementById('overduePaymentsBody').innerHTML = 
            '<tr><td colspan="5" class="text-center text-danger">Error loading data</td></tr>';
    }
}

// Close modal when clicking outside
window.onclick = function(event) {
    if (event.target.classList.contains('modal')) {
        event.target.classList.remove('active');
    }
}

// Logout function
async function logout() {
    try {
        await fetch('/api/logout', { method: 'POST' });
        window.location.href = '/login.html';
    } catch (error) {
        console.error('Error logging out:', error);
    }
}

// Check authentication on page load
async function checkAuth() {
    try {
        const response = await fetch('/api/session');
        const session = await response.json();
        
        if (!session.authenticated || session.user.role !== 'admin') {
            window.location.href = '/login.html';
            return false;
        }
        return true;
    } catch (error) {
        window.location.href = '/login.html';
        return false;
    }
}

// Initialize dashboard
async function init() {
    const isAuth = await checkAuth();
    if (!isAuth) return;
    
    await refreshData();
    
    // Load charts
    await loadBandwidthTrendChart();
    await loadTopUsersChart();
    await loadRevenueChart();
    await loadUnusualActivity();
    
    // Auto refresh every 30 seconds for full data
    setInterval(refreshData, 30000);
    
    // Real-time status check every 10 seconds
    setInterval(realTimeStatusCheck, 10000);
    
    // Refresh charts every 5 minutes
    setInterval(() => {
        loadBandwidthTrendChart();
        loadTopUsersChart();
        loadRevenueChart();
        loadUnusualActivity();
    }, 300000);
}

// ==================== Charts & Analytics ====================

let bandwidthTrendChart = null;
let topUsersChart = null;
let revenueChart = null;

// Load bandwidth trend chart
async function loadBandwidthTrendChart() {
    try {
        const response = await fetch('/api/bandwidth/trend?days=30');
        const data = await response.json();
        
        const ctx = document.getElementById('bandwidthTrendChart').getContext('2d');
        
        if (bandwidthTrendChart) {
            bandwidthTrendChart.destroy();
        }
        
        const labels = data.map(d => new Date(d.date).toLocaleDateString());
        const usageData = data.map(d => (d.total_usage / (1024 * 1024 * 1024)).toFixed(2)); // Convert to GB
        
        bandwidthTrendChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Total Usage (GB)',
                    data: usageData,
                    borderColor: '#6366f1',
                    backgroundColor: 'rgba(99, 102, 241, 0.1)',
                    borderWidth: 2,
                    fill: true,
                    tension: 0.4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: false
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        title: {
                            display: true,
                            text: 'Usage (GB)'
                        }
                    }
                }
            }
        });
    } catch (error) {
        console.error('Error loading bandwidth trend:', error);
    }
}

// Load top bandwidth users chart
async function loadTopUsersChart() {
    try {
        const response = await fetch('/api/bandwidth/top-users?days=7&limit=10');
        const data = await response.json();
        
        const ctx = document.getElementById('topUsersChart').getContext('2d');
        
        if (topUsersChart) {
            topUsersChart.destroy();
        }
        
        const labels = data.map(d => d.name || d.pppoe_username);
        const usageData = data.map(d => (d.total_usage / (1024 * 1024 * 1024)).toFixed(2)); // Convert to GB
        
        topUsersChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Usage (GB)',
                    data: usageData,
                    backgroundColor: [
                        '#6366f1', '#8b5cf6', '#a855f7', '#d946ef', '#ec4899',
                        '#f43f5e', '#f97316', '#f59e0b', '#eab308', '#84cc16'
                    ],
                    borderRadius: 6
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: false
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        title: {
                            display: true,
                            text: 'Usage (GB)'
                        }
                    }
                }
            }
        });
    } catch (error) {
        console.error('Error loading top users:', error);
    }
}

// Load revenue chart
async function loadRevenueChart() {
    try {
        const currentYear = new Date().getFullYear();
        const response = await fetch(`/api/payments/summary?year=${currentYear}`);
        const data = await response.json();
        
        const ctx = document.getElementById('revenueChart').getContext('2d');
        
        if (revenueChart) {
            revenueChart.destroy();
        }
        
        revenueChart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['Paid', 'Pending'],
                datasets: [{
                    data: [data.total_paid || 0, data.total_pending || 0],
                    backgroundColor: ['#10b981', '#f59e0b'],
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom'
                    }
                }
            }
        });
    } catch (error) {
        console.error('Error loading revenue chart:', error);
    }
}

// Load unusual activity
async function loadUnusualActivity() {
    try {
        const response = await fetch('/api/bandwidth/unusual?threshold=3');
        const activities = await response.json();
        
        const container = document.getElementById('unusualActivityList');
        
        if (activities.length === 0) {
            container.innerHTML = '<p class="text-center text-muted">No unusual activity detected</p>';
            return;
        }
        
        container.innerHTML = activities.map(activity => {
            const usageGB = (activity.total_bytes / (1024 * 1024 * 1024)).toFixed(2);
            const avgGB = (activity.avg_usage / (1024 * 1024 * 1024)).toFixed(2);
            const multiplier = (activity.total_bytes / activity.avg_usage).toFixed(1);
            
            return `
                <div class="alert alert-warning" style="margin-bottom: 10px; padding: 12px;">
                    <strong><i class="fas fa-exclamation-circle"></i> ${activity.name}</strong>
                    <div style="font-size: 0.9rem; margin-top: 5px;">
                        Usage: <strong>${usageGB} GB</strong> 
                        <span style="color: #666;">(avg: ${avgGB} GB)</span>
                        <span class="badge badge-danger" style="margin-left: 10px;">${multiplier}x normal</span>
                    </div>
                </div>
            `;
        }).join('');
    } catch (error) {
        console.error('Error loading unusual activity:', error);
        document.getElementById('unusualActivityList').innerHTML = 
            '<p class="text-center text-danger">Error loading data</p>';
    }
}

// Disconnected Users Modal Functions
function showDisconnectedUsersModal() {
    document.getElementById('disconnectedUsersModal').style.display = 'block';
    loadDisconnectedUsers();
}

function closeDisconnectedUsersModal() {
    document.getElementById('disconnectedUsersModal').style.display = 'none';
}

async function loadDisconnectedUsers() {
    try {
        // Get all users
        const usersResponse = await fetch('/api/users');
        const users = await usersResponse.json();
        
        // Get active sessions
        const sessionsResponse = await fetch('/api/active-sessions');
        const sessions = await sessionsResponse.json();
        
        // Create a set of active PPPoE usernames (using pppoe_username from database)
        const activeUsernames = new Set(sessions.map(s => s.pppoe_username));
        
        // Filter disconnected users (active status but not in active sessions)
        const disconnectedUsers = users.filter(user => 
            user.status === 'active' && !activeUsernames.has(user.pppoe_username)
        );
        
        // Update the stat counter
        document.getElementById('disconnectedUsers').textContent = disconnectedUsers.length;
        
        // Populate the table
        const tbody = document.getElementById('disconnectedUsersBody');
        
        if (disconnectedUsers.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted"><i class="fas fa-check-circle" style="color: #10b981; font-size: 2rem; display: block; margin-bottom: 10px;"></i>All users are connected!</td></tr>';
            return;
        }
        
        tbody.innerHTML = disconnectedUsers.map(user => `
            <tr>
                <td><i class="fas fa-user-slash" style="color: #9ca3af; margin-right: 8px;"></i>${user.name}</td>
                <td>${user.pppoe_username}</td>
                <td>${user.phone || 'N/A'}</td>
                <td><span class="badge badge-secondary"><i class="fas fa-wifi-slash" style="margin-right: 4px;"></i>Disconnected</span></td>
                <td><span class="text-muted"><i class="fas fa-clock" style="margin-right: 4px;"></i>Currently offline</span></td>
            </tr>
        `).join('');
        
    } catch (error) {
        console.error('Error loading disconnected users:', error);
        document.getElementById('disconnectedUsersBody').innerHTML = 
            '<tr><td colspan="5" class="text-center text-danger"><i class="fas fa-exclamation-triangle" style="margin-right: 8px;"></i>Error loading data</td></tr>';
    }
}

// Run on page load
document.addEventListener('DOMContentLoaded', init);
