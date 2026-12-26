// ============================================================================
//  KESBETS API — PM2 process definition (portable, works from any directory)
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
      cwd: __dirname,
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
      merge_logs: true,
      time: true
    }
  ]
};
