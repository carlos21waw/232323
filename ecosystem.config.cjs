module.exports = {
  apps: [
    {
      name: 'wvrp-bot',
      script: 'index.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '750M',
      min_uptime: '15s',
      max_restarts: 10,
      restart_delay: 4000,
      kill_timeout: 10000,
      env: {
        NODE_ENV: 'production',
      },
      out_file: './data/logs/pm2-out.log',
      error_file: './data/logs/pm2-error.log',
      merge_logs: true,
      time: true,
    },
  ],
};
