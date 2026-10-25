const mongoose = require('mongoose');
const dns = require('dns');

// Atlas "mongodb+srv://" addresses need a DNS SRV lookup. Some networks break it:
//  - some Windows/ISP setups refuse SRV lookups through the system DNS
//  - some college/hostel Wi-Fi blocks outside DNS servers like 8.8.8.8
// So we try the computer's own DNS first, then Google/Cloudflare DNS.
const DNS_ATTEMPTS = [
  { label: 'system DNS', servers: null },
  { label: 'Google/Cloudflare DNS', servers: ['8.8.8.8', '1.1.1.1', '8.8.4.4'] },
];

// Only address-lookup failures (not "connect ECONNREFUSED", which means no database is listening)
const isDnsError = (error) => /querySrv|queryTxt|getaddrinfo/i.test(error.message);

const connectDB = async () => {
  const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/classoptima';
  const originalServers = dns.getServers();
  const attempts = uri.startsWith('mongodb+srv://') ? DNS_ATTEMPTS : [DNS_ATTEMPTS[0]];

  let lastError;
  for (const attempt of attempts) {
    dns.setServers(attempt.servers || originalServers);
    try {
      const conn = await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
      console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name} (using ${attempt.label})`);
      return;
    } catch (error) {
      lastError = error;
      await mongoose.disconnect().catch(() => {});
      if (!isDnsError(error)) break; // wrong password, IP not allowed, etc. Retrying will not help.
      console.warn(`MongoDB: DNS lookup failed with ${attempt.label}, trying the next option...`);
    }
  }

  console.error(`\nMongoDB connection error: ${lastError.message}`);
  if (isDnsError(lastError)) {
    console.error('Your network is blocking the database address lookup.');
    console.error('Fix: switch to a mobile hotspot or another Wi-Fi, then run "npm run dev:all" again.\n');
  } else {
    console.error('Check MONGO_URI in server/.env. For Atlas, also allow your IP under Network Access.\n');
  }
  process.exit(1);
};

module.exports = connectDB;
