// Users Management JavaScript

let allUsers = [];
let userToDelete = null;

// Format date for input
function formatDateForInput(dateString) {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toISOString().split('T')[0];
}

// Load all users
async function loadUsers() {
    try {
        const response = await fetch('/api/users');
        allUsers = await response.json();
        displayUsers(allUsers);
        document.getElementById('userCount').textContent = `${allUsers.length} users`;
    } catch (error) {
        console.error('Error loading users:', error);
        document.getElementById('usersBody').innerHTML = 
            '<tr><td colspan="8" class="text-center text-danger">Error loading users</td></tr>';
    }
}

// Display users in table
function displayUsers(users) {
    const tbody = document.getElementById('usersBody');
    
    if (users.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted">No users found</td></tr>';
        return;
    }
    
    tbody.innerHTML = users.map(user => {
        const dueDate = new Date(user.due_date);
        const today = new Date();
        const daysUntil = Math.floor((dueDate - today) / (1000 * 60 * 60 * 24));
        let dueDateClass = '';
        if (daysUntil < 0) dueDateClass = 'text-danger';
        else if (daysUntil <= 3) dueDateClass = 'text-warning';
        
        return `
            <tr>
                <td>${user.name}</td>
                <td>${user.pppoe_username}</td>
                <td>${user.phone || '-'}</td>
                <td>${user.email || '-'}</td>
                <td class="${dueDateClass}">${dueDate.toLocaleDateString()}</td>
                <td>₱${parseFloat(user.monthly_fee).toFixed(2)}</td>
                <td><span class="badge badge-${user.status === 'active' ? 'success' : 'danger'}">${user.status}</span></td>
                <td>
                    <div class="btn-group">
                        <button class="btn btn-success btn-sm" onclick="viewPayments(${user.id}, '${user.name}')" title="View Payments">
                            <i class="fas fa-money-bill-wave"></i>
                        </button>
                        <button class="btn btn-primary btn-sm" onclick="editUser(${user.id})" title="Edit">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="btn btn-danger btn-sm" onclick="confirmDeleteUser(${user.id}, '${user.name}')" title="Delete">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

// Filter users
function filterUsers() {
    const searchTerm = document.getElementById('searchInput').value.toLowerCase();
    const statusFilter = document.getElementById('statusFilter').value;
    
    const filtered = allUsers.filter(user => {
        const matchesSearch = user.name.toLowerCase().includes(searchTerm) || 
                             user.pppoe_username.toLowerCase().includes(searchTerm);
        const matchesStatus = !statusFilter || user.status === statusFilter;
        return matchesSearch && matchesStatus;
    });
    
    displayUsers(filtered);
}

// Open add modal
function openAddModal() {
    document.getElementById('userId').value = '';
    document.getElementById('userForm').reset();
    document.getElementById('modalTitle').textContent = 'Add User';
    document.getElementById('userModal').classList.add('active');
}

// Edit user
function editUser(id) {
    const user = allUsers.find(u => u.id === id);
    if (!user) return;
    
    document.getElementById('userId').value = user.id;
    document.getElementById('name').value = user.name;
    document.getElementById('pppoe_username').value = user.pppoe_username;
    document.getElementById('phone').value = user.phone || '';
    document.getElementById('email').value = user.email || '';
    document.getElementById('due_date').value = formatDateForInput(user.due_date);
    document.getElementById('monthly_fee').value = user.monthly_fee;
    document.getElementById('status').value = user.status;
    
    document.getElementById('modalTitle').textContent = 'Edit User';
    document.getElementById('userModal').classList.add('active');
}

// Close modal
function closeModal() {
    document.getElementById('userModal').classList.remove('active');
}

// Save user (create or update)
async function saveUser() {
    const id = document.getElementById('userId').value;
    const user = {
        name: document.getElementById('name').value.trim(),
        pppoe_username: document.getElementById('pppoe_username').value.trim(),
        phone: document.getElementById('phone').value.trim(),
        email: document.getElementById('email').value.trim(),
        due_date: document.getElementById('due_date').value,
        monthly_fee: parseFloat(document.getElementById('monthly_fee').value) || 0,
        status: document.getElementById('status').value
    };
    
    // Validation
    if (!user.name || !user.pppoe_username || !user.due_date) {
        showAlert('Please fill in all required fields', 'danger');
        return;
    }
    
    try {
        const url = id ? `/api/users/${id}` : '/api/users';
        const method = id ? 'PUT' : 'POST';
        
        const response = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(user)
        });
        
        const result = await response.json();
        
        if (result.success) {
            showAlert(id ? 'User updated successfully' : 'User created successfully', 'success');
            closeModal();
            loadUsers();
        } else {
            showAlert(result.error || 'Error saving user', 'danger');
        }
    } catch (error) {
        console.error('Error saving user:', error);
        showAlert('Error saving user', 'danger');
    }
}

// Confirm delete
function confirmDeleteUser(id, name) {
    userToDelete = id;
    document.getElementById('deleteUserName').textContent = name;
    document.getElementById('deleteModal').classList.add('active');
}

// Close delete modal
function closeDeleteModal() {
    document.getElementById('deleteModal').classList.remove('active');
    userToDelete = null;
}

// Confirm and delete user
async function confirmDelete() {
    if (!userToDelete) return;
    
    try {
        const response = await fetch(`/api/users/${userToDelete}`, {
            method: 'DELETE'
        });
        
        const result = await response.json();
        
        if (result.success) {
            showAlert('User deleted successfully', 'success');
            closeDeleteModal();
            loadUsers();
        } else {
            showAlert(result.error || 'Error deleting user', 'danger');
        }
    } catch (error) {
        console.error('Error deleting user:', error);
        showAlert('Error deleting user', 'danger');
    }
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

// Close modal when clicking outside
window.onclick = function(event) {
    if (event.target.classList.contains('modal')) {
        event.target.classList.remove('active');
    }
}

// ==================== Payment Functions ====================

let currentPaymentUserId = null;
let currentPaymentYear = new Date().getFullYear();
const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

// View payments for a user
function viewPayments(userId, userName) {
    currentPaymentUserId = userId;
    document.getElementById('paymentUserName').textContent = userName;
    document.getElementById('paymentYear').value = currentPaymentYear;
    document.getElementById('paymentModal').classList.add('active');
    loadPaymentHistory();
}

// Close payment modal
function closePaymentModal() {
    document.getElementById('paymentModal').classList.remove('active');
    currentPaymentUserId = null;
}

// Change payment year
function changePaymentYear() {
    currentPaymentYear = document.getElementById('paymentYear').value;
    loadPaymentHistory();
}

// Load payment history
async function loadPaymentHistory() {
    try {
        const response = await fetch(`/api/payments/user/${currentPaymentUserId}?year=${currentPaymentYear}`);
        const payments = await response.json();
        
        // Create a map of month to payment
        const paymentMap = new Map();
        payments.forEach(payment => {
            const month = payment.month_year.split('-')[1];
            paymentMap.set(month, payment);
        });
        
        // Generate table rows for all 12 months
        const tbody = document.getElementById('paymentBody');
        let totalPaid = 0;
        let totalPending = 0;
        let unpaidCount = 0;
        
        tbody.innerHTML = monthNames.map((monthName, index) => {
            const monthNum = String(index + 1).padStart(2, '0');
            const payment = paymentMap.get(monthNum);
            
            if (payment) {
                if (payment.status === 'paid') {
                    totalPaid += parseFloat(payment.amount);
                } else {
                    totalPending += parseFloat(payment.amount);
                }
                
                return `
                    <tr>
                        <td>${monthName}</td>
                        <td>₱${parseFloat(payment.amount).toFixed(2)}</td>
                        <td><span class="payment-badge ${payment.status}">${payment.status}</span></td>
                        <td>${new Date(payment.payment_date).toLocaleDateString()}</td>
                        <td>
                            <div class="btn-group">
                                <button class="btn btn-primary btn-sm" onclick="editPayment(${payment.id}, '${monthNum}', ${payment.amount}, '${payment.payment_date}', '${payment.status}')">
                                    <i class="fas fa-edit"></i>
                                </button>
                                <button class="btn btn-danger btn-sm" onclick="deletePayment(${payment.id})">
                                    <i class="fas fa-trash"></i>
                                </button>
                            </div>
                        </td>
                    </tr>
                `;
            } else {
                unpaidCount++;
                return `
                    <tr class="unpaid-row">
                        <td>${monthName}</td>
                        <td>-</td>
                        <td><span class="payment-badge unpaid">Unpaid</span></td>
                        <td>-</td>
                        <td>
                            <button class="btn btn-success btn-sm" onclick="openAddPaymentModal('${monthNum}')">
                                <i class="fas fa-plus"></i> Add
                            </button>
                        </td>
                    </tr>
                `;
            }
        }).join('');
        
        // Update summary
        document.getElementById('totalPaid').textContent = '₱' + totalPaid.toFixed(2);
        document.getElementById('totalPending').textContent = '₱' + totalPending.toFixed(2);
        document.getElementById('totalUnpaid').textContent = unpaidCount;
    } catch (error) {
        console.error('Error loading payments:', error);
        document.getElementById('paymentBody').innerHTML = 
            '<tr><td colspan="5" class="text-center text-danger">Error loading payments</td></tr>';
    }
}

// Open add payment modal
function openAddPaymentModal(month = null) {
    document.getElementById('paymentFormTitle').textContent = 'Record Payment';
    document.getElementById('paymentId').value = '';
    document.getElementById('paymentMonth').value = month || String(new Date().getMonth() + 1).padStart(2, '0');
    document.getElementById('paymentYearInput').value = currentPaymentYear;
    document.getElementById('paymentAmount').value = '';
    document.getElementById('paymentDate').value = new Date().toISOString().split('T')[0];
    document.getElementById('paymentStatus').value = 'paid';
    document.getElementById('addPaymentModal').classList.add('active');
}

// Close add payment modal
function closeAddPaymentModal() {
    document.getElementById('addPaymentModal').classList.remove('active');
}

// Edit payment
function editPayment(paymentId, month, amount, paymentDate, status) {
    document.getElementById('paymentFormTitle').textContent = 'Edit Payment';
    document.getElementById('paymentId').value = paymentId;
    document.getElementById('paymentMonth').value = month;
    document.getElementById('paymentYearInput').value = currentPaymentYear;
    document.getElementById('paymentAmount').value = amount;
    document.getElementById('paymentDate').value = paymentDate;
    document.getElementById('paymentStatus').value = status;
    document.getElementById('addPaymentModal').classList.add('active');
}

// Save payment
async function savePayment() {
    const paymentId = document.getElementById('paymentId').value;
    const month = document.getElementById('paymentMonth').value;
    const year = document.getElementById('paymentYearInput').value;
    
    const payment = {
        user_id: currentPaymentUserId,
        amount: parseFloat(document.getElementById('paymentAmount').value),
        payment_date: document.getElementById('paymentDate').value,
        month_year: `${year}-${month}`,
        status: document.getElementById('paymentStatus').value
    };
    
    if (!payment.amount || !payment.payment_date) {
        showAlert('Please fill in all required fields', 'danger');
        return;
    }
    
    try {
        const url = paymentId ? `/api/payments/${paymentId}` : '/api/payments';
        const method = paymentId ? 'PUT' : 'POST';
        
        const response = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payment)
        });
        
        const result = await response.json();
        
        if (result.success) {
            showAlert(paymentId ? 'Payment updated successfully' : 'Payment recorded successfully', 'success');
            closeAddPaymentModal();
            loadPaymentHistory();
        } else {
            showAlert(result.error || 'Error saving payment', 'danger');
        }
    } catch (error) {
        console.error('Error saving payment:', error);
        showAlert('Error saving payment', 'danger');
    }
}

// Delete payment
async function deletePayment(paymentId) {
    if (!confirm('Are you sure you want to delete this payment record?')) {
        return;
    }
    
    try {
        const response = await fetch(`/api/payments/${paymentId}`, {
            method: 'DELETE'
        });
        
        const result = await response.json();
        
        if (result.success) {
            showAlert('Payment deleted successfully', 'success');
            loadPaymentHistory();
        } else {
            showAlert(result.error || 'Error deleting payment', 'danger');
        }
    } catch (error) {
        console.error('Error deleting payment:', error);
        showAlert('Error deleting payment', 'danger');
    }
}

// Download payment record as PDF
function downloadPaymentPDF() {
    if (!currentPaymentUserId) {
        showAlert('No user selected', 'danger');
        return;
    }
    
    const user = allUsers.find(u => u.id === currentPaymentUserId);
    if (!user) {
        showAlert('User not found', 'danger');
        return;
    }
    
    // Get year from the payment modal selector, or use current year
    const yearSelect = document.getElementById('paymentYearSelect');
    const year = yearSelect ? yearSelect.value : new Date().getFullYear();
    
    // Open PDF in new tab to view/print/download
    const pdfUrl = `/api/payments/user/${currentPaymentUserId}/pdf?year=${year}`;
    window.open(pdfUrl, '_blank');
}

// Initialize
document.addEventListener('DOMContentLoaded', loadUsers);
