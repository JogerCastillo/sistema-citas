var fs = require('node:fs');
var path = require('node:path');
var apiUrl = process.env.API_BASE_URL || 'http://localhost:4000/api';
var devMode = process.env.DEV_MODE === 'true' ? 'true' : 'false';
var output = path.join(__dirname, '..', 'config', 'config.js');
var content = [
  'var APP_CONFIG = {',
  '  API_BASE_URL: ' + JSON.stringify(apiUrl) + ',',
  '  STORAGE_PREFIX: ' + JSON.stringify(process.env.STORAGE_PREFIX || 'sistema_citas') + ',',
  '  APP_NAME: ' + JSON.stringify(process.env.APP_NAME || 'Sistema de Gestión de Citas') + ',',
  '  APP_VERSION: ' + JSON.stringify(process.env.APP_VERSION || '1.0.0') + ',',
  '  DEV_MODE: ' + devMode,
  '};',
  ''
].join('\n');
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, content, 'utf8');
