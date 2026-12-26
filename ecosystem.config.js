// ============================================================================
//  KESBETS API — PM2 process definition
//  Deploy to: /opt/kesbets/backend/ecosystem.config.js
//  Start with: pm2 start ecosystem.config.js --env production
//
//  NOTE: keep instances: 1. server.js runs an in-process 60s settlement loop
//  and an in-memory rate limiter; clustering it would double-settle bets.
// ============================================================================
module.exports = {
  apps: [
    {
      name: 'kesbets-api',
      script: 'server.js',
      cwd: '/opt/kesbets/backend',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      restart_delay: 3000,
      exp_backoff_restart_delay: 200,
      env: {
        NODE_ENV: 'production'
      },
      out_file: '/var/log/kesbets/api-out.log',
      error_file: '/var/log/kesbets/api-err.log',
      merge_logs: true,
      time: true
    }
  ]
};
