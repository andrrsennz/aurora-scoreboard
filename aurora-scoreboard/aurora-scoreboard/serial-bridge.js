const axios = require('axios');
// ─── ⓵ for saving down the fouls locally ─────────────────────
const fs   = require('fs');
const path = require('path');

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');

const pidusage = require('pidusage');
const os       = require('os');


const app = express();
// ─── ⓶ serve the locally-saved foul images under /fouls/* ────
app.use('/fouls', express.static(path.join(__dirname,'fouls')));
const server = http.createServer(app);
const io = new Server(server);
io.on('connection', sock => {
  sock.on('display-info', data => {
    // send NAME:<name> and BIB:<bib> down the serial wire
    port.write(`NAME:${data.name}\n`);
    port.write(`BIB:${data.bib}\n`);
  });
  // ─── ⓷ listen for download requests from your front-end ───────
sock.on('download-foul-images', async ({ name, bib, trial }) => {
  // build a safe directory: fouls/<bib>_<name>/trial_<n>
  const safeName = name.replace(/\s+/g,'_');
  const dir = path.join(__dirname,'fouls', `${bib}_${safeName}`, `trial_${trial}`);
  fs.mkdirSync(dir, { recursive: true });

  // fetch remote .jpeg/.jpg URLs
  // each item has { url, filename }
  const items = await fetchFoulProofImages();
  for (let { url, filename } of items) {
    try {
      const res = await axios.get(url, { responseType:'arraybuffer' });
      fs.writeFileSync(
        path.join(dir, filename), 
        res.data
      );
    } catch(err) {
      console.warn(`✖ failed to download ${url}:`, err.message);
    }
  }

  // now tell the front-end where they live
  const localImgs = fs.readdirSync(dir)
  .map(f => `/fouls/${bib}_${safeName}/trial_${trial}/${f}`);

  // send back bib & trial too
  sock.emit('foul-images-local', {
    bib,
    trial,
    images: localImgs
  });
});

});




app.use(express.static('public'));

const port = new SerialPort({
  path: 'COM5', // Replace with your actual Arduino port
  baudRate: 115200
});

const parser = port.pipe(new ReadlineParser({ delimiter: '\n' }));

const foulQueue = [];  // will store pending fouls

// helper: fetch .jpg URLs from an ESP-Cam root directory listing
async function fetchFoulProofImages() {
  const hosts = [ 'http://192.168.43.120', 'http://192.168.43.178' ];
  const all   = [];

  // for each camera…
  for (let host of hosts) {
    try {
      const res = await axios.get(host + '/');
      const html = res.data;

      // look for `<a href="/image?index=0" download="6.jpeg">`
      const regex = /<a href="(\/image\?index=\d+)"\s+download="([^"]+\.(?:jpe?g))"/gi;
      let m;
      while ((m = regex.exec(html))) {
        const path   = m[1];      // “/image?index=0”
        const name   = m[2];      // “6.jpeg”
        all.push({ url: host + path, filename: name });
      }
    } catch (err) {
      console.warn(`Failed to fetch from ${host}:`, err.message);
    }
  }

  console.log('🎯 Found images:', all);
  return all;
}

parser.on('data', async line => {
  line = line.trim();

  // 🔉 Echo the raw serial data
  console.log('<< RAW:', line);

  if (line === "T") {
      foulQueue.push(true);
    } else {
    // treat it as a measurement
    const m = parseFloat(line);
    if (!isNaN(m)) {
      // see if we have a pending foul
      const wasFoul = foulQueue.length > 0 && foulQueue.shift();
      const serverTs = Date.now();
      io.emit('measurement', {
        measurement: m.toFixed(3),
        foul: wasFoul,
        timestamp: Date.now()
      });
    }
  }
});


server.listen(4000, () => {
  console.log('✅ Server running at http://localhost:4000');
});

// … after server.listen(…) …
// instead of os.loadavg, do this once a second:
setInterval(async () => {
  const mem   = process.memoryUsage();
  const load  = os.loadavg();          // still useful if you like
  const stats = await pidusage(process.pid);

  io.emit('bridge-stats', {
    // memory
    rss:        mem.rss,
    heapUsed:   mem.heapUsed,
    heapTotal:  mem.heapTotal,
    external:   mem.external,
    // load-avg if you still want it
    load1:      load[0],
    load5:      load[1],
    // **real** CPU% for *this* process
    cpuPercent: stats.cpu,        // e.g. “3.1” for 3.1%
    timestamp:  Date.now()
  });
}, 1000);