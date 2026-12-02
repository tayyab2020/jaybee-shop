// PM2 process file: `pm2 start ecosystem.config.js` (run as the jaybee user)
module.exports = {
  apps: [
    {
      name: 'jaybee-shop',
      script: 'src/server.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '400M',
      env: { NODE_ENV: 'production' },
      out_file: 'logs/out.log',
      error_file: 'logs/error.log',
      time: true,
    },
  ],
};
