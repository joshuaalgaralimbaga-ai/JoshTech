const RouterOSAPI = require('node-routeros').RouterOSAPI;
require('dotenv').config();

class MikroTikMonitor {
    constructor() {
        this.host = process.env.MIKROTIK_HOST || '192.168.88.1';
        this.port = parseInt(process.env.MIKROTIK_PORT) || 8728;
        this.user = process.env.MIKROTIK_USER || 'admin';
        this.password = process.env.MIKROTIK_PASSWORD || '';
        this.connection = null;
    }

    async connect() {
        try {
            this.connection = new RouterOSAPI({
                host: this.host,
                port: this.port,
                user: this.user,
                password: this.password,
                timeout: 10,
            });

            await this.connection.connect();
            console.log('Connected to MikroTik router');
            return true;
        } catch (error) {
            console.error('Failed to connect to MikroTik:', error.message);
            return false;
        }
    }

    async disconnect() {
        if (this.connection) {
            try {
                await this.connection.close();
                console.log('Disconnected from MikroTik router');
            } catch (error) {
                console.error('Error disconnecting from MikroTik:', error.message);
            }
            this.connection = null;
        }
    }

    async getActivePPPoESessions() {
        try {
            if (!this.connection) {
                const connected = await this.connect();
                if (!connected) return [];
            }

            const sessions = await this.connection.write('/ppp/active/print');
            return sessions || [];
        } catch (error) {
            console.error('Error fetching PPPoE sessions:', error.message);
            return [];
        }
    }

    async getAllPPPoEUsers() {
        try {
            if (!this.connection) {
                const connected = await this.connect();
                if (!connected) return [];
            }

            const users = await this.connection.write('/ppp/secret/print');
            return users || [];
        } catch (error) {
            console.error('Error fetching PPPoE users:', error.message);
            return [];
        }
    }

    async getPPPoEUserStatus(username) {
        try {
            const sessions = await this.getActivePPPoESessions();
            return sessions.find(session => session.name === username) || null;
        } catch (error) {
            console.error(`Error checking status for user ${username}:`, error.message);
            return null;
        }
    }

    async getSystemResources() {
        try {
            if (!this.connection) {
                const connected = await this.connect();
                if (!connected) return null;
            }

            const resources = await this.connection.write('/system/resource/print');
            return resources && resources.length > 0 ? resources[0] : null;
        } catch (error) {
            console.error('Error fetching system resources:', error.message);
            return null;
        }
    }

    async getSystemIdentity() {
        try {
            if (!this.connection) {
                const connected = await this.connect();
                if (!connected) return null;
            }

            const identity = await this.connection.write('/system/identity/print');
            return identity && identity.length > 0 ? identity[0] : null;
        } catch (error) {
            console.error('Error fetching system identity:', error.message);
            return null;
        }
    }

    async testConnection() {
        try {
            const connected = await this.connect();
            if (connected) {
                const identity = await this.getSystemIdentity();
                await this.disconnect();
                return {
                    success: true,
                    identity: identity ? identity.name : 'Unknown'
                };
            }
            return {
                success: false,
                error: 'Could not connect to router'
            };
        } catch (error) {
            return {
                success: false,
                error: error.message
            };
        }
    }

    formatUptime(uptime) {
        if (!uptime) return 'N/A';
        
        // MikroTik uptime format: weeks days hours minutes seconds
        // Example: "2w3d4h5m6s" or "4h5m6s"
        const parts = [];
        const regex = /(\d+)([wdhms])/g;
        let match;
        
        while ((match = regex.exec(uptime)) !== null) {
            const value = match[1];
            const unit = match[2];
            const unitNames = { w: 'weeks', d: 'days', h: 'hours', m: 'minutes', s: 'seconds' };
            parts.push(`${value} ${unitNames[unit]}`);
        }
        
        return parts.length > 0 ? parts.join(', ') : uptime;
    }

    formatBytes(bytes) {
        if (!bytes || bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    // Get router health information (CPU, Memory, Storage)
    async getRouterHealth() {
        try {
            if (!this.connection) {
                const connected = await this.connect();
                if (!connected) return null;
            }

            // Get system resource information
            const resources = await this.connection.write('/system/resource/print');
            if (!resources || resources.length === 0) {
                return null;
            }

            const resource = resources[0];
            
            return {
                cpu_load: parseInt(resource['cpu-load']) || 0,
                free_memory: parseInt(resource['free-memory']) || 0,
                total_memory: parseInt(resource['total-memory']) || 0,
                free_hdd_space: parseInt(resource['free-hdd-space']) || 0,
                total_hdd_space: parseInt(resource['total-hdd-space']) || 0,
                uptime: resource['uptime'] || '',
                version: resource['version'] || '',
                board_name: resource['board-name'] || ''
            };
        } catch (error) {
            console.error('Error getting router health:', error.message);
            return null;
        }
    }

    // Check if router is reachable
    async isRouterReachable() {
        try {
            const testConnection = new RouterOSAPI({
                host: this.host,
                port: this.port,
                user: this.user,
                password: this.password,
                timeout: 5,
            });

            await testConnection.connect();
            await testConnection.close();
            return true;
        } catch (error) {
            return false;
        }
    }

    // Get system identity (router name)
    async getSystemIdentity() {
        try {
            if (!this.connection) {
                const connected = await this.connect();
                if (!connected) return null;
            }

            const identity = await this.connection.write('/system/identity/print');
            if (!identity || identity.length === 0) {
                return null;
            }

            return identity[0]['name'] || 'Unknown';
        } catch (error) {
            console.error('Error getting system identity:', error.message);
            return null;
        }
    }
}

module.exports = new MikroTikMonitor();
