const fs = require('node:fs/promises');
const path = require('node:path');

const DB_PATH = path.join(__dirname, '..', 'data', 'appointments.json');

let writeQueue = Promise.resolve();

async function readAppointments() {
  try {
    const raw = await fs.readFile(DB_PATH, 'utf8');
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch (error) {
    if (error.code === 'ENOENT') {
      await fs.mkdir(path.dirname(DB_PATH), { recursive: true });
      await fs.writeFile(DB_PATH, '[]', 'utf8');
      return [];
    }
    throw error;
  }
}

async function writeAppointments(appointments) {
  writeQueue = writeQueue.then(() =>
    fs.writeFile(DB_PATH, JSON.stringify(appointments, null, 2), 'utf8')
  );

  await writeQueue;
}

module.exports = {
  readAppointments,
  writeAppointments
};
