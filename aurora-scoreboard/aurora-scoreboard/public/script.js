// keep your existing perfStats, trialCols, etc...
let perfStats        = {};
let perfStatsBridge  = null;
let cpuChart, memChart;
let times = [];
let cpuSeries = [], memSeries = [], loadSeries = [], netSeries = [], diskSeries = [];
let processingSeries = [];
let lastProcessingTime = 0;
let latencySeries = [];
let lastMeasTime = 0;
let intervalSeries = [];
let latencyLabels = [];
let proofSeries = [];
let memoryDeltaSeries = [];
let bandwidthSeries   = [];

window.overviewCharts = {};
window.currentOverviewMetric = 'cpu';

// track which trial was picked
let currentTrialKey = null;

// at top of your script.js:
const trialCols = [5,6,7,10,11,12];
// at very top of script.js
let currentPerfKey = null;

const headers = [
    "Bib No.", "Athlete Name", "Status", "Wind", "Time Taken",
    "Trial 1", "Trial 2", "Trial 3", "Best of 3 Trials", "Rank After 3 Trials",
    "Trial 4", "Trial 5", "Trial 6", "Best of All Trials",
    "Statistics", "Final Rank"
  ];
  let foulProofHistory = [];
  
  let pageSize = 10;
  let currentPage = 1;
  let totalRows = 100;
  let tableData = Array.from(
    { length: totalRows },
    () => Array(headers.length).fill("")
  );
  // foulFlags must come AFTER totalRows & headers
  let foulFlags = Array.from(
    { length: totalRows },
    () => Array(headers.length).fill(false)
  );

  // ─── STATUS STATE ───────────────────────────────
  // ─── STATUS STATE ────────────────────────────────────────────────────
  //  ""            → no status yet
  //  "idle"        → green pill
  //  "process"     → yellow pill
  //  "disqualified"→ black pill (temporarily clears the row)
  let rowStatus    = Array(totalRows).fill("");
  let rowBackup    = Array(totalRows).fill(null);
  let foulBackup   = Array(totalRows).fill(null);
  let exceedBackup = Array(totalRows).fill(null);

  // ──────────────────────────────────────────────────
  // NEW: flags for time‐exceed on each cell
  let exceedFlags = Array.from(
    { length: totalRows },
    () => Array(headers.length).fill(false)
  );

  
  // 4) Autofill toggle
  let autofillActive = false;
  let focusedInput = null,
    focusedRow   = null,
    focusedCol   = null;
  
  // 5) Build the header row once
  const headerRow = document.getElementById("headerRow");
  headers.forEach(h => {
    const th = document.createElement("th");
    th.textContent = h;
    headerRow.appendChild(th);
  });

  function renderTable() {
    // 1) Recompute best-of columns
    for (let r = 0; r < totalRows; r++) recalcRow(r);

    // 2) Clear & grab the <tbody>
    const tableBody = document.getElementById("tableBody");
    tableBody.innerHTML = "";

    // 3) Figure out which rows go on this page
    const start = (currentPage - 1) * pageSize;
    const end   = Math.min(start + pageSize, tableData.length);

    // 4) Build each <tr>
    for (let i = start; i < end; i++) {
      const tr = document.createElement("tr");
      // eliminated styling
      tr.classList.toggle("eliminated-row", rowStatus[i] === "eliminated");

      // 5) Build each <td>
      tableData[i].forEach((cell, j) => {
        const td = document.createElement("td");

        // ─── Status Column ─────────────────────────────
        if (j === 2) {
          // auto-idle if bib+name just filled
          if (!rowStatus[i] && tableData[i][0] && tableData[i][1]) {
            rowStatus[i] = "idle";
          }
          const pill = document.createElement("div");
          const s    = rowStatus[i];
          pill.textContent  = s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
          pill.className    = s ? `status-${s}` : "";
          pill.style.cursor = s && s !== "eliminated" ? "pointer" : "default";
          if (s && s !== "eliminated") pill.ondblclick = () => toggleStatus(i);
          td.appendChild(pill);

        // ─── All Other Columns ───────────────────────────
        } else {
          // create the <input>
          const input = document.createElement("input");
          input.value = cell;
          input.style.width = "4em";  // adjust as needed

          // focus tracking
          input.addEventListener("focus", () => {
            focusedInput = input;
            focusedRow   = i;
            focusedCol   = j;
          });

          // onInput: wind unit, auto-idle, recalc
          input.addEventListener("input", e => {
            tableData[i][j] = e.target.value;
            // wind → " m/s"
            if (j === 3) {
              const n = parseFloat(e.target.value);
              if (!isNaN(n)) {
                const u = n.toFixed(1) + " m/s";
                tableData[i][j] = u;
                input.value     = u;
              }
            }
            // bib/name → auto-idle
            if ((j === 0 || j === 1)
                && tableData[i][0] && tableData[i][1]
                && !rowStatus[i]) {
              rowStatus[i] = "idle";
              updateStatusCell(i);
            }
            // recalc on trial columns
            if ([5,6,7,10,11,12].includes(j)) {
              recalcRow(i);
              updateCell(i, 8);
              updateCell(i, 13);
            }
          });

          // ─── trial columns ──────────────────────────
          const isTrial = [5,6,7,10,11,12].includes(j);
          // ─── trial columns ──────────────────────────
            if (isTrial && cell) {
              const wrapper = document.createElement("span");
              wrapper.classList.add("pill");

              if (foulFlags[i][j]) {
                // only foul pills get a red background
                wrapper.classList.add("foul");
              }

            // 2) re-use your existing `input`!
            //    (remove that `const inp = …` inside here)
            input.style.width = "";      // let CSS size it
            wrapper.appendChild(input);

            // 3) always show the icon
            const icon = document.createElement("img");
            icon.src   = "/assets/image.png";
            icon.classList.add("proof-icon");
            icon.title = "View proof";
            icon.onclick = () => {
              const bib   = tableData[i][0];
              const trial = trialCols.indexOf(j) + 1;
              const key   = `${bib}_${trial}`;
              const proof = foulProofHistory.find(x => x.bib===bib && x.trial===trial);
              if (proof) {
                appendProofSection(bib, trial, proof.images);
                showFoulProofModal();
              }
            };
            wrapper.appendChild(icon);

            td.appendChild(wrapper);

          } else {
            // non-trial cells (and empty trials) just get the original input
            td.appendChild(input);
          }
        }

        tr.appendChild(td);
      });

      tableBody.appendChild(tr);
    }

    // 6) Update the page-footer
    document.getElementById("pageNum").textContent = `Page ${currentPage}`;
  }
  
  function prevPage() {
    if (currentPage > 1) {
      currentPage--;
      renderTable();
    }
  }
  
  function nextPage() {
    if ((currentPage * pageSize) < tableData.length) {
      currentPage++;
      renderTable();
    }
  }
  
  let timerStart = 0,
  timerInterval = null;

  const timerBtn = document.getElementById('aurora-timer-btn');
  timerBtn.addEventListener('click', () => {
    if (!timerInterval) {
      // → START
      if (!focusedInput) {
        alert('Click into a cell first');
        return;
      }
      document.querySelectorAll('.aurora-table-container input')
        .forEach(i => i !== focusedInput && (i.disabled = true));
      document.getElementById('pencilBtn').disabled = true;
  
     // ── set row status → PROCESS ───────────────────────────
     rowStatus[focusedRow] = 'process';
     updateStatusCell(focusedRow);
     // ────────────────────────────────────────────────────────
     
  
      timerStart = performance.now();
      timerInterval = setInterval(() => {
        const elapsed = performance.now() - timerStart;
        focusedInput.value = (elapsed/1000).toFixed(3) + ' s';
      }, 10);
  
      timerBtn.textContent = 'Stop Timer';
      timerBtn.classList.add('active');
      
      // ─── right after you START the timer on the client ───
    socket.emit('display-info', {
      name: tableData[focusedRow][1],
      bib:  tableData[focusedRow][0]
    });

    } else {
      // → STOP
      clearInterval(timerInterval);
      timerInterval = null;
  
      document.querySelectorAll('.aurora-table-container input')
        .forEach(i => i.disabled = false);
      document.getElementById('pencilBtn').disabled = false;
  
     // ── if we were “process”, go back to “idle” ─────────────
     if (rowStatus[focusedRow] === 'process') {
       rowStatus[focusedRow] = 'idle';
       updateStatusCell(focusedRow);
     }
     // ────────────────────────────────────────────────────────
  
      timerBtn.textContent = 'Start Timer';
      tableData[focusedRow][focusedCol] = focusedInput.value;
      updateCell(focusedRow, focusedCol);
      timerBtn.classList.remove('active');
    }
  });
  


  
  function changeEntries() {
    const dropdown = document.getElementById("entriesDropdown");
    pageSize = parseInt(dropdown.value);
    currentPage = 1;
    renderTable();
  }
  
  function confirmClear() {
    document.getElementById("modal").style.display = "block";
  }
  
  function closeModal() {
    document.getElementById("modal").style.display = "none";
  }
  
  function clearTable() {
    tableData = tableData.map(row => row.map(() => ""));
    closeModal();
    renderTable();
  }
  
  function uploadData() {
    alert("Upload functionality not implemented yet.");
  }
  
  renderTable();
  
  let imageGroups = [];
let currentGroupIndex = 0;

async function fetchImages() {
  try {
    const res = await fetch("http://localhost:4000/fouls/images");
    const data = await res.json();
    imageGroups = data.imageGroups;
  } catch (err) {
    console.error("Failed to fetch images:", err);
  }
}

function showImageModal(images) {
    const content = document.getElementById("imageModalContent");
    content.innerHTML = "";
    images.forEach(url => {
      const img = document.createElement("img");
      img.src = url;
      img.style.maxWidth = "150px";
      img.style.margin = "10px";
      img.style.borderRadius = "8px";
      content.appendChild(img);
    });
    document.getElementById("imageModal").style.display = "block";
  }
  
  function closeImageModal() {
    document.getElementById("imageModal").style.display = "none";
  }
  
  fetchImages();

  function appendProofSection(bib, trial, images) {
    const container = document.getElementById('foulProofModalContent');
    // ① wipe out everything in the modal
    container.innerHTML = `<h2 style="color:white">Bib ${bib} – Trial ${trial}</h2>`;
  
    // ② build exactly one image‐row for this one proof
    const row = document.createElement('div');
    row.className = 'image-row';
    container.appendChild(row);
  
    images.forEach(url => {
      const img = document.createElement('img');
      img.src = url;
      img.style.maxWidth     = '200px';   // ← bigger
      img.style.maxHeight    = '150px';   // maintain aspect ratio
      img.style.margin       = '6px';
      img.style.borderRadius = '4px';
      row.appendChild(img);
    });
  
    // ③ show the modal
    document.getElementById('foulProofModal').style.display = 'block';
  }

  const socket = io();
  socket.on('foul-images-local', ({ bib, trial, images }) => {
  const key = `${bib}_${trial}`;
  perfStats[key] = perfStats[key] || {};

  // 1) stamp "imagesReceived"
  perfStats[key].imagesReceived = performance.now();

  // 2) compute raw fetch time (before we even touch blobs)
  perfStats[key].imageFetchTime =
    perfStats[key].imagesReceived - perfStats[key].imagesRequested;

  // 3) push into your proof‐fetch timing series
  proofSeries.push(perfStats[key].imageFetchTime);
  if (proofSeries.length > 30) proofSeries.shift();

  // 4) if they're looking at the Proof tab right now, redraw it
  if (window.currentOverviewMetric === 'proof') {
    updateOverviewChart('proof');
  }

  // 5) now kick off your fetch→blob pipeline to measure bandwidth
  Promise
    .all(images.map(url => fetch(url).then(res => res.blob())))
    .then(blobs => {
      // total size in bytes
      const totalBytes = blobs.reduce((sum, b) => sum + b.size, 0);
      // how long did it take, in ms?
      const durationMs =
        perfStats[key].imagesReceived - perfStats[key].imagesRequested;
      // KB/s
      const kbps = (totalBytes / 1024) / (durationMs / 1000);

      // store & chart it
      perfStats[key].proofBandwidth = kbps;
      bandwidthSeries.push(kbps);
      if (bandwidthSeries.length > 30) bandwidthSeries.shift();
      if (window.currentOverviewMetric === 'bandwidth') {
        updateOverviewChart('bandwidth');
      }
    })
    .catch(err => {
      console.error('Error fetching proof images:', err);
    });

  // 6) log + render exactly as before
  console.log(`← got proof for BIB ${bib} TRIAL ${trial}:`, images);
  foulProofHistory.push({ bib, trial, images });
  appendProofSection(bib, trial, images);
});

  


  socket.on('measurement', data => {
    console.log('⚡ measurement payload:', data);

    // ① compute RTT in ms with the same clock
    const nowMs = Date.now();
    const rtt    = nowMs - data.timestamp;

    if (lastMeasTime) {
      intervalSeries.push(nowMs - lastMeasTime);
      if (intervalSeries.length > 30) intervalSeries.shift();
    }
    lastMeasTime = nowMs;
    // if they’re looking at the Interval tab, redraw now:
    if (window.currentOverviewMetric === 'interval') {
      updateOverviewChart('interval');
    }

    // ② push into our series (keep max 30)
    latencySeries.push(rtt);
    latencyLabels.push(new Date(nowMs).toLocaleTimeString());
    if (latencySeries.length > 30) {
      latencySeries.shift();
      latencyLabels.shift();
    }

    // if the user is viewing the Latency tab, redraw it immediately:
    if (window.currentOverviewMetric === 'latency') {
      updateOverviewChart('latency');
    }

    if (!autofillActive || !focusedInput) return;

    // → RIGHT HERE, before you touch the cell:
    const bib   = tableData[focusedRow][0];
    const trial = trialCols.indexOf(focusedCol) + 1;     // 1…6
    const key   = `${bib}_${trial}`;
    currentPerfKey = key;
    perfStats[key] = perfStats[key] || {};
    perfStats[key].measurementReceived = performance.now();
    perfStats[key].serverToClient = performance.now() - data.timestamp;
    // ─── record processing time once we render the cell ───
    perfStats[key].processingHistory = perfStats[key].processingHistory || [];
    

    // record heap before we do any DOM work
    const beforeMB = performance.memory.usedJSHeapSize / 1024 / 1024;
    perfStats[key].measurementReceived = performance.now();
    perfStats[key].serverToClient = performance.now() - data.timestamp;

    perfStats[key].cellRendered = performance.now();
    // now measure heap after
    const afterMB = performance.memory.usedJSHeapSize / 1024 / 1024;
    const delta  = afterMB - beforeMB;
    perfStats[key].memoryDelta = delta;

    // push into series
    memoryDeltaSeries.push(delta);
    if (memoryDeltaSeries.length > 30) memoryDeltaSeries.shift();
    if (window.currentOverviewMetric === 'memDelta') {
      updateOverviewChart('memDelta');
    }
  
    // find the table cell we’re filling
    const td      = focusedInput.parentElement;
    const tr      = td.parentElement;
    const allRows = Array.from(document.querySelectorAll('#tableBody tr'));
    const rel     = allRows.indexOf(tr);
    if (rel < 0) return;
    const rowIdx = (currentPage - 1)*pageSize + rel;
    const colIdx = Array.from(tr.children).indexOf(td);
  
    // build the value string
    const val = data.measurement + ' m';
  
    // persist into your data model
    tableData[rowIdx][colIdx] = val;

    // clear any old flags/handler
    foulFlags[rowIdx][colIdx]   = false;
    exceedFlags[rowIdx][colIdx]  = false;
    focusedInput.onclick         = null;
  
    // write into the input & style
    focusedInput.value       = val;

    if (data.foul) {
      // ────────── existing foul logic ──────────
      foulFlags[rowIdx][colIdx] = true;
      const trialMap = {5:1,6:2,7:3,10:4,11:5,12:6};
      const trial    = trialMap[focusedCol];
      const bib      = tableData[rowIdx][0];
      const name     = tableData[rowIdx][1];
      focusedInput.onclick = () => {
        const proof = foulProofHistory.find(x=>x.bib===bib && x.trial===trial);
        if (proof) appendProofSection(bib, trial, proof.images);
      };
      // **this tells the bridge to send you images**
      socket.emit('download-foul-images', { name, bib, trial });
      perfStats[key].imagesRequested = performance.now();


    } else {
      // ─── NEW: non-foul “proof” logic ───
      // keep the cell styled normally, but still fetch and show proof
      focusedInput.style.color = 'white';
      const trialMap = {5:1,6:2,7:3,10:4,11:5,12:6};
      const trial    = trialMap[focusedCol];
      const bib      = tableData[rowIdx][0];
      const name     = tableData[rowIdx][1];

      // install the click‐handler now (just like for a foul)
      focusedInput.onclick = () => {
        const proof = foulProofHistory.find(x=>x.bib===bib && x.trial===trial);
        if (proof) appendProofSection(bib, trial, proof.images);
      };

      // tell the bridge to send you the “non-foul” proof images
      socket.emit('download-foul-images', { name, bib, trial });
      perfStats[key].imagesRequested = performance.now();
    }

    perfStats[key].cellRendered = performance.now();
    // ─── compute & stash processingTime (ms) ───
    const pt = perfStats[key].cellRendered - perfStats[key].measurementReceived;
    lastProcessingTime = perfStats[key].cellRendered - perfStats[key].measurementReceived;

    perfStats[key].processingTime = pt;
    perfStats[key].processingHistory.push(pt);

    // ─── also add to our global Overview series ───
    processingSeries.push(pt);
    if (processingSeries.length > 30) processingSeries.shift();

      if (window.currentOverviewMetric === 'latency') {
      updateOverviewChart('latency');
    }


    recordPerfKey(key);
  
    // recalc best‐of‐3 & best‐of‐all, then *re-render* the row so
    // that renderTable() will rebuild it with the pill+icon wrapper:
    recalcRow(rowIdx);
    renderTable();
  });

  

  // inside your socket handler:
  // whenever bridge-stats arrive


  // in your measurement handler, after computing pt:



  
  // ─── EXPORT / IMPORT ───────────────────────────────────────

// 1) Wire buttons
document.getElementById('exportBtn').addEventListener('click', exportData);
document.getElementById('importBtn').addEventListener('click', () =>
  document.getElementById('importFileInput').click()
);
document.getElementById('importFileInput').addEventListener('change', importData);

// 2) Export: bundle up all your arrays & history and save as JSON
function exportData() {
  const payload = {
    tableData,
    foulFlags,
    exceedFlags,
    rowStatus,
    foulProofHistory
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json'
  });
  const url = URL.createObjectURL(blob);
  const a   = document.createElement('a');
  a.href    = url;
  a.download = `aurora_export_${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

// 3) Import: read the JSON, overwrite your in-memory state & re-render
function importData(evt) {
  const file = evt.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const data = JSON.parse(e.target.result);
      // overwrite each piece of state
      tableData         = data.tableData         || tableData;
      foulFlags         = data.foulFlags         || foulFlags;
      exceedFlags       = data.exceedFlags       || exceedFlags;
      rowStatus         = data.rowStatus         || rowStatus;
      foulProofHistory  = data.foulProofHistory  || foulProofHistory;
      // re-draw the table so all your click-handlers etc. get re-attached
      renderTable();
      alert('Import successful!');
    } catch (err) {
      console.error(err);
      alert('Failed to import: ' + err.message);
    }
  };
  reader.readAsText(file);
  // clear the input so you can re-import the same file if you want
  evt.target.value = '';
}

  
  

  window.confirmClear = confirmClear;
  window.closeModal = closeModal;
  window.clearTable = clearTable;
  window.uploadData = uploadData;
  window.prevPage = prevPage;
  window.nextPage = nextPage;
  window.changeEntries = changeEntries;

  function showFoulProofModal() {
      // don’t clear anything here—appendProofSection has already put it in place
      document.getElementById("foulProofModal").style.display = "block";
      }
  
  function closeFoulProofModal() {
    document.getElementById("foulProofModal").style.display = "none";
    // leave the contents alone so you can re-open it any time
  }
      

  window.closeFoulProofModal = closeFoulProofModal;

  function toggleAutofill() {
    autofillActive = !autofillActive;
    const btn = document.getElementById("pencilBtn");
    if (autofillActive) {
      btn.classList.add("active");
    } else {
      btn.classList.remove("active");
    }
  }

  window.toggleAutofill = toggleAutofill;
  // ➊ Grab the new button
  const timerFlagBtn = document.getElementById('timerFlagBtn');

  // ─── RANK‐AFTER‐3 BUTTON ────────────────────────────────────────────────
  const rankBtn = document.getElementById('rankBtn');
  rankBtn.addEventListener('click', () => {
    // 1) how many athletes have a Bib No.?
    const participants = tableData
      .map((row, i) => ({ bib: row[0], idx: i }))
      .filter(x =>
        x.bib.trim() !== "" &&
        rowStatus[x.idx] !== "disqualified"    // ← skip disqualified rows
      )
      .map(x => x.idx);

    if (participants.length < 2) {
      alert("Need at least 2 athletes to rank.");
      return;
    }

    // 2) prompt user how many advance (1…participants−1)
    const maxAdvance = participants.length - 1;
    const raw = prompt(
      `There are ${participants.length} athletes.\n` +
      `How many advance to the final? (Enter a number from 1 to ${maxAdvance})`
    );
    const toAdvance = parseInt(raw, 10);
    if (isNaN(toAdvance) || toAdvance < 1 || toAdvance > maxAdvance) {
      alert("Invalid number. Must be between 1 and " + maxAdvance);
      return;
    }

    // 3) check everyone has a Best‐of‐3 score
    const missingBests = participants
    .filter(i => !tableData[i][8])      // column 8 is “Best of 3 Trials”
    .map(i => tableData[i][0]);         // collect their Bib Nos.

    if (missingBests.length) {
    alert(
      "ATHLETE " + missingBests.join(", ") +
      (missingBests.length > 1 ? " haven't" : " hasn't") +
      " got a Best of 3 Trials score!"
    );
    return;
    }

    // 4) build array of { idx, val } and sort descending
    const scores = participants.map(i => ({
      idx: i,
      val: parseFloat(tableData[i][8]) || 0
    }));
    scores.sort((a, b) => b.val - a.val);

    // 5) assign ranks and update the cell
    scores.forEach((x, rank0) => {
      const r = x.idx;
      tableData[r][9] = (rank0 + 1).toString();   // column 9 is “Rank After 3 Trials”
    });

    // 6) now eliminate everyone ranked > toAdvance
    participants.forEach(i => {
      if (parseInt(tableData[i][9], 10) > toAdvance) {
        rowStatus[i] = "eliminated";
      } else if (rowStatus[i] === "eliminated") {
        // if they were eliminated but now inside cutoff, revert to idle
        rowStatus[i] = "idle";
      }
    });

    // 7) re-draw everything
    renderTable();
  });
  // ────────────────────────────────────────────────────────────────────────


  // ➋ When clicked, flag the focused cell (if it has content)
  timerFlagBtn.addEventListener('click', () => {
    if (!focusedInput) {
      alert('Click into the cell you want to mark.');
      return;
    }
    const r = focusedRow, c = focusedCol;
    // must have something in that cell
    if (!tableData[r][c]) {
      alert('That cell is empty!');
      return;
    }
    // if it's already foul-flagged or already time-flagged, do nothing
    if (foulFlags[r][c] || exceedFlags[r][c]) return;

    // set the manual “exceed” flag
    exceedFlags[r][c] = true;
    // repaint just that cell
    const rel = r - (currentPage - 1)*pageSize;
    if (rel >= 0 && rel < pageSize) {
      const tr  = document.querySelectorAll('#tableBody tr')[rel];
      const inp = tr.children[c].querySelector('input');
      //inp.style.color = 'red';
      inp.onclick     = () => showTimeExceededModal();

      recalcRow(r);
      updateCell(r, 8);   // Best of 3
      updateCell(r, 13);  // Best of All

    }
  });


  // 1) Recalculate a single row i whenever any trial changes
  // Recalculate Best‐of‐3 and Best‐of‐All for row i
  function recalcRow(i) {
    // columns for the first three trials:
    const cols3 = [5,6,7];
    // columns for all six trials:
    const colsAll = [5,6,7,10,11,12];
  
    // helper: extract a numeric value if not a foul
    const getVal = c => {
      if (foulFlags[i][c] || exceedFlags[i][c]) return -Infinity;
      const num = parseFloat(tableData[i][c]);
      return isNaN(num) ? -Infinity : num;
    };
  
    // compute best of first 3
    const vals3 = cols3.map(getVal).filter(v => v > -Infinity);
    if (vals3.length) {
      const best3 = Math.max(...vals3);
      tableData[i][8] = best3.toFixed(3) + ' m';
    } else {
      tableData[i][8] = '';
    }
  
    // compute best of all 6
    const valsAll = colsAll.map(getVal).filter(v => v > -Infinity);
    if (valsAll.length) {
      const bestAll = Math.max(...valsAll);
      tableData[i][13] = bestAll.toFixed(3) + ' m';
    } else {
      tableData[i][13] = '';
    }
  }

  
  

  // Cycle: idle → process → disqualified → idle
  const nextStatus = { idle: "process", process: "disqualified", disqualified: "idle" };

  function updateStatusCell(r) {
    // redraw only the status cell in the current page
    const rel = r - (currentPage - 1)*pageSize;
    if (rel < 0 || rel >= pageSize) return;
    const tr = document.querySelectorAll("#tableBody tr")[rel];
    const td = tr.children[2];
    td.innerHTML = ""; // clear
    const s = rowStatus[r];
    const div = document.createElement("div");
    div.textContent = s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
    div.className = s ? `status-${s}` : "";
    div.style.cursor = s ? "pointer" : "default";
    div.ondblclick = () => toggleStatus(r);
    td.appendChild(div);
  }

  // Cycle: idle → process → disqualified → idle
  function toggleStatus(r) {
    if (rowStatus[r] === "eliminated") return;
    const cur = rowStatus[r];
    if (!cur) return;                // haven’t even gone Idle yet
    const nxt = nextStatus[cur];

    // ── going *into* Disqualified? back up EVERYTHING before you clear ───
    if (nxt === "disqualified") {
      rowBackup[r]    = tableData[r].slice();
      foulBackup[r]   = foulFlags[r].slice();
      exceedBackup[r] = exceedFlags[r].slice();

      // clear all except bib(0)+name(1)
      for (let c = 2; c < headers.length; c++) {
        tableData[r][c]   = "";
        foulFlags[r][c]   = false;
        exceedFlags[r][c] = false;
      }
    }

    // ── coming *from* Disqualified back to Idle? restore all three arrays ──
    if (cur === "disqualified" && nxt === "idle" && rowBackup[r]) {
      tableData[r]    = rowBackup[r];
      foulFlags[r]    = foulBackup[r];
      exceedFlags[r]  = exceedBackup[r];

      rowBackup[r]    = null;
      foulBackup[r]   = null;
      exceedBackup[r] = null;
    }

    // update the status pill and redraw everything
    rowStatus[r] = nxt;
    renderTable();
  }
  
  
  function updateCell(rowIdx, colIdx) {
    const rel = rowIdx - (currentPage - 1)*pageSize;
    if (rel < 0 || rel >= pageSize) return;
    const tr  = document.querySelectorAll('#tableBody tr')[rel];
    const inp = tr.children[colIdx].querySelector('input');
    if (inp) inp.value = tableData[rowIdx][colIdx];
  }
  
  function showTimeExceededModal() {
    const modal = document.getElementById("foulProofModalContent");
    modal.innerHTML = "<h2 style='color:white;'>Jump Invalid</h2>"
                    + "<p style='color:white;'>Exceeded time limit!</p>";
    document.getElementById("foulProofModal").style.display = "block";
  }
  window.showTimeExceededModal = showTimeExceededModal;

  function deleteCell() {
    if (!focusedInput) {
      alert('Select a cell first!');
      return;
    }
    const r = focusedRow, c = focusedCol;
  
    // 1) clear all backing state
    tableData[r][c]   = "";
    foulFlags[r][c]   = false;
    exceedFlags[r][c] = false;
  
    // 2) let renderTable() rebuild that row cleanly:
    renderTable();
  
    // 3) re-recalculate your “best‐of” cols
    recalcRow(r);
    updateCell(r, 8);   // Best of 3
    updateCell(r, 13);  // Best of All
  }
  
  window.deleteCell = deleteCell;

  // ── ➏ “Finish” button logic ────────────────────────────────────────────────
  const finishBtn = document.getElementById('finishBtn');
  const finishConfirmModal = document.getElementById('finishConfirmModal');
  const podiumModal = document.getElementById('podiumModal');
  const podiumContainer = document.getElementById('podiumContainer');
  const congratsText = document.getElementById('congratsText');

  finishBtn.addEventListener('click', () => {
    finishConfirmModal.style.display = 'block';
  });

  document.getElementById('finishYes').addEventListener('click', () => {
    finishConfirmModal.style.display = 'none';
    computeStatsAndFinalRank();
    colorTop3();
    showPodium();
  });

  function closeFinishConfirm() {
    finishConfirmModal.style.display = 'none';
  }

  function closePodium() {
    podiumModal.style.display = 'none';
  }

  // 1) Compute Statistics & Final Rank for all IDLE athletes
  function computeStatsAndFinalRank() {
    const active = [];
    for (let i = 0; i < totalRows; i++) {
      if (rowStatus[i] === 'idle') {
        // parse best‐of‐3 and best‐of‐all
        const b3  = parseFloat(tableData[i][8])  || 0;
        const ba  = parseFloat(tableData[i][13]) || 0;
        // STATISTICS = ba – b3
        const diff = ba - b3;
        tableData[i][14] = isNaN(diff) ? '' : diff.toFixed(3) + ' m';
        active.push({ idx: i, score: ba });
      } else {
        // clear any previous
        tableData[i][14] = '';
        tableData[i][15] = '';
      }
    }
    // sort descending by best‐of‐all
    active.sort((a,b) => b.score - a.score);
    // assign final‐rank (1…)
    active.forEach((x, rank0) => {
      tableData[x.idx][15] = (rank0 + 1).toString();
    });

    // push values into DOM
    active.forEach(x => {
      updateCell(x.idx, 14);
      updateCell(x.idx, 15);
    });
  }



    function openSettings() {
      const list = document.getElementById('perfList');
      list.innerHTML = '';            // clear any old buttons

      // build one button per bib_trial
      Object.keys(perfStats).forEach(key => {
        const [bib, trial] = key.split('_');
        const btn = document.createElement('button');
        btn.textContent = `Bib ${bib} – Trial ${trial}`;
        btn.style.width  = '100%';
        btn.style.margin = '4px 0';
        btn.onclick      = () => showPerfDetails(key);
        list.appendChild(btn);
      });

      // clear out old detail text
      document.getElementById('perfDetails').innerHTML = '';
      document.getElementById('settingsModal').style.display = 'block';
      // default tab
      const overviewBtn = document.querySelector('[data-tab="overview"]');
      if (overviewBtn) overviewBtn.click();
      updateOverviewChart('cpu');    // ← draw the first frame
    }

function startOverviewCharts() {
  // 1) Destroy any existing charts
  Object.values(window.overviewCharts).forEach(chart => {
    if (chart && typeof chart.destroy === 'function') {
      chart.destroy();
    }
  });

  // 2) Clear our backing arrays
  times            = [];
  cpuSeries        = [];
  processingSeries = [];
  memSeries        = [];
  latencySeries    = [];    // ← add this
  latencyLabels    = [];    // ← and this
  memoryDeltaSeries = [];
  bandwidthSeries   = [];

  // 3) CPU % chart
  const cpuCtx = document.getElementById('cpuChart').getContext('2d');
  const cpuChart = new Chart(cpuCtx, {
    type: 'line',
    data:   { labels: [], datasets:[{ label:'CPU % (1m load×100)', data: [] }] },
    options:{ animation:false, scales:{ y:{ beginAtZero:true, max:100 } } }
  });

  // 4) Processing Time chart
  const procCtx = document.getElementById('processingChart').getContext('2d');
  const processingChart = new Chart(procCtx, {
    type: 'line',
    data:   { labels: [], datasets:[{ label:'Processing Interval (ms)', data: [] }] },
    options:{ animation:false, scales:{ y:{ beginAtZero:true } } }
  });

  // 5) Memory chart
  const memCtx = document.getElementById('memoryChart').getContext('2d');
  const memoryChart = new Chart(memCtx, {
    type: 'line',
    data:   { labels: [], datasets:[{ label:'JS-heap used (MB)', data: [] }] },
    options:{ animation:false, scales:{ y:{ beginAtZero:true } } }
  });

  const latCtx = document.getElementById('latencyChart').getContext('2d');
  const latencyChart = new Chart(latCtx, {
    type: 'line',
    data: { labels: [], datasets:[{ label:'RTT ms', data: [] }] },
    options:{ animation:false, scales:{ y:{ beginAtZero:true } } }
  });

  const proofCtx   = document.getElementById('proofChart').getContext('2d');
  const proofChart = new Chart(proofCtx, {
    type: 'line',
    data:   { labels: [], datasets:[{ label:'Proof Fetch (ms)', data: [] }] },
    options:{ animation:false, scales:{ y:{ beginAtZero:true } } }
  });

  const intCtx = document.getElementById('intervalChart').getContext('2d');
  const intervalChart = new Chart(intCtx, {
    type: 'line',
    data:   { labels: [], datasets:[{ label:'Msg Interval (ms)', data: [] }] },
    options:{ animation:false, scales:{ y:{ beginAtZero:true } } }
  });


  const memΔCtx = document.getElementById('memoryDeltaChart').getContext('2d');
  const memoryDeltaChart = new Chart(memΔCtx, {
    type: 'line',
    data: { labels: [], datasets:[{ label:'Mem Δ (MB)', data: [] }] },
    options:{ animation:false, scales:{ y:{ beginAtZero:true } } }
  });

  // Bandwidth chart
  const bwCtx = document.getElementById('bandwidthChart').getContext('2d');
  const bandwidthChart = new Chart(bwCtx, {
    type: 'line',
    data: { labels: [], datasets:[{ label:'Proof BW (KB/s)', data: [] }] },
    options:{ animation:false, scales:{ y:{ beginAtZero:true } } }
  });



  // 6) Store them so updateOverviewChart can pick them up:
    window.overviewCharts = {
      cpu:        cpuChart,
      processing: processingChart,
      memory:     memoryChart,
      latency:    latencyChart,
      proof:      proofChart,
      interval:   intervalChart,
      memDelta:   memoryDeltaChart,
      bandwidth:  bandwidthChart
    };
  window.currentOverviewMetric = 'cpu';
}



    window.openSettings = openSettings;

    

    function recordPerfKey(key) {
      perfStats[key] = perfStats[key] || {};
      // … fill perfStats[key].measurementReceived, .cellRendered, .imagesReceived, .serverToClient, etc …
      // now add to the list if it isn’t already
      if (!document.querySelector(`#perfList button[data-key="${key}"]`)) {
        const [bib,trial] = key.split('_');
        const btn = document.createElement('button');
        btn.textContent = `Bib ${bib} – Trial ${trial}`;
        btn.dataset.key = key;
        btn.style.display = 'block';
        btn.style.width   = '100%';
        btn.style.margin  = '4px 0';
        btn.onclick = () => showTrialMetrics(key);
        document.getElementById('perfList').appendChild(btn);
      }
    }



    function closeSettings() {
      document.getElementById('settingsModal').style.display = 'none';
    }
    window.closeSettings = closeSettings;

    function drawLatencyChart(s) {
    const ctx    = document.getElementById('latencyChart').getContext('2d');
    const labels = ['Server→Client', 'Meas→Render', 'Image Load'];
    const data   = [
      s.serverToClient ?? 0,
      s.cellRendered - s.measurementReceived,
      s.imagesReceived
        ? s.imagesReceived - s.measurementReceived
        : 0
    ];
    new Chart(ctx, {
      type: 'bar',
      data: { labels, datasets: [{ label: 'Latency (ms)', data, backgroundColor: 'rgba(78,106,233,0.6)' }] },
      options: { scales: { y: { beginAtZero: true } } }
    });
  }

  function drawMemoryChart(stats) {
    const ctx    = document.getElementById('memoryChart').getContext('2d');
    const labels = ['JS Heap', 'Bridge RSS', 'Bridge Heap', 'Bridge Ext'];
    const data   = [
      performance.memory ? performance.memory.usedJSHeapSize/1024/1024 : 0,
      stats.rss/1024/1024,
      stats.heapUsed/1024/1024,
      stats.external/1024/1024
    ];
    new Chart(ctx, {
      type: 'bar',
      data: { labels, datasets: [{ label: 'Memory (MB)', data, backgroundColor: 'rgba(255,215,0,0.6)' }] },
      options: { scales: { y: { beginAtZero: true } } }
    });
  }



    function showPerfDetails(key) {
      const s = perfStats[key];
      const container = document.getElementById('perfDetails');
      container.innerHTML = `
        <div class="trial-picker" style="margin-bottom:8px;">
          <button data-what="latency" class="active">Latency</button>
          <button data-what="processing">Processing</button>
          <button data-what="ping">Ping</button>
          <button data-what="fps">FPS</button>
          <button data-what="power">Power</button>
          <button data-what="memory">Memory</button>
        </div>
        <div id="trialMetricDisplay" style="height:180px;"></div>
      `;
      renderTrialMetric('latency', perfStats[key]);

      container.querySelectorAll('.trial-picker button').forEach(b => {
        b.addEventListener('click', () => {
          container.querySelectorAll('.trial-picker button')
            .forEach(x=>x.classList.toggle('active', x===b));
          renderTrialMetric(b.dataset.what, perfStats[key]);
        });
      });
    }


  // color + medal for top‐3
  function colorTop3() {
  // clear old
  document.querySelectorAll('#tableBody tr').forEach(tr => {
    tr.classList.remove('rank-gold','rank-silver','rank-bronze');
  });

  for (let i = 0; i < totalRows; i++) {
    const r = parseInt(tableData[i][15], 10);
    let cls, emoji;
    if (r === 1)      { cls = 'rank-gold';   emoji = ' 🥇'; }
    else if (r === 2) { cls = 'rank-silver'; emoji = ' 🥈'; }
    else if (r === 3) { cls = 'rank-bronze'; emoji = ' 🥉'; }
    else continue;

    const rel = i - (currentPage-1)*pageSize;
    if (rel < 0 || rel >= pageSize) continue;
    const tr = document.querySelectorAll('#tableBody tr')[rel];
    tr.classList.add(cls);

    // ① final-rank cell
    const inpFinal = tr.children[15].querySelector('input');
    if (inpFinal && !inpFinal.value.includes(emoji)) {
      inpFinal.value += emoji;
    }

    // ② **Best-of-All** cell
    const inpBestAll = tr.children[13].querySelector('input');
    if (inpBestAll && !inpBestAll.value.includes(emoji)) {
      inpBestAll.value += emoji;
    }
  }
}

  document.getElementById("finishYes").addEventListener("click", () => {
  finishConfirm.style.display = "none";
  computeStatsAndFinalRank();
  colorTop3();
  showPodium();
});

// wire up the hidden file‐input
document.getElementById('importBtn').addEventListener('click', () => {
  document.getElementById('importFileInput').click();
});
document
  .getElementById('importFileInput')
  .addEventListener('change', importData);


// call this once, after your DOM is ready:

// ─── Initialize Overview charts ─────────────────────────────

function initSettingsTabs() {
  // wire the two “close” buttons in the modal
  document
    .querySelectorAll('#settingsModal .close-settings')
    .forEach(btn => btn.addEventListener('click', closeSettings));

  // wire the tab‐switch buttons (Overview ↔ Trial Details)
  document.querySelectorAll('.tab-buttons button').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      document
        .querySelectorAll('.tab-buttons button')
        .forEach(b => b.classList.toggle('active', b === btn));
      document.getElementById('overviewTab').style.display = tab === 'overview' ? 'block' : 'none';
      document.getElementById('trialTab').style.display    = tab === 'trial'    ? 'block' : 'none';
    });
  });

  // wire the metric‐picker (CPU / Processing / Memory) buttons
  document.querySelectorAll('.metric-picker button').forEach(btn => {
    btn.addEventListener('click', () => {
      window.currentOverviewMetric = btn.dataset.metric;
      document
        .querySelectorAll('.metric-picker button')
        .forEach(b => b.classList.toggle('active', b === btn));
      updateOverviewChart(window.currentOverviewMetric);
    });
  });
}


function showTrialMetrics(key) {
  currentTrialKey = key;
  // switch to the trial‐details tab
  document.querySelector('[data-tab=trial]').click();

  const s = perfStats[key];
  const metrics = {
    'Server → Client (ms)': s.serverToClient,
    'Meas → Render (ms)':   s.cellRendered - s.measurementReceived,
    'Image Load (ms)':      s.imagesReceived - s.measurementReceived || 0,
    'Processing Time (ms)': s.processingTime
  };

  // 1) draw static bar chart
  const labels = [], data = [];
  for (let [m,v] of Object.entries(metrics)) {
    if (v != null) { labels.push(m); data.push(+v.toFixed(2)); }
  }
  const ctx = document.getElementById('trialChart').getContext('2d');
  if (window.trialChart) window.trialChart.destroy();
  window.trialChart = new Chart(ctx, {
    type: 'bar',
    data: { labels, datasets:[{
      label:'Value', data,
      backgroundColor:'rgba(78,106,233,0.6)'
    }]},
    options:{ scales:{ y:{ beginAtZero:true } } }
  });

  // 2) fill table
  const tbody = document.querySelector('#trialMetricsTable tbody');
  tbody.innerHTML = '';
  labels.forEach((m,i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td style="padding:4px 8px;">${m}</td>
                    <td style="text-align:right;padding:4px 8px;">${data[i]}</td>`;
    tbody.appendChild(tr);
  });
}

function updateOverviewChart(metric) {
  ['cpu','processing','memory','latency','proof','interval','memDelta','bandwidth'].forEach(m => {
    document.getElementById(`metricCanvas_${m}`)
            .style.display = (m===metric ? 'block' : 'none');
  });

  const chart = window.overviewCharts[metric];
  if (!chart) return;

  if (metric==='proof') {
    chart.data.labels           = times;
    chart.data.datasets[0].data = proofSeries;
    return chart.update('none');
  }

  if (metric === 'latency') {
    chart.data.labels           = latencyLabels;
    chart.data.datasets[0].data = latencySeries;
    return chart.update('none');
  }

  if (metric === 'interval') {
    const chart = window.overviewCharts.interval;
    chart.data.labels           = times;
    chart.data.datasets[0].data = intervalSeries;
    return chart.update('none');
  }

  if (metric === 'memDelta') {
    chart.data.labels           = times;
    chart.data.datasets[0].data = memoryDeltaSeries;
    return chart.update('none');
  }
  if (metric === 'bandwidth') {
    chart.data.labels           = times;
    chart.data.datasets[0].data = bandwidthSeries;
    return chart.update('none');
  }

  // the other three metrics still use `times`:
  chart.data.labels           = times;
  chart.data.datasets[0].data =
       metric === 'cpu'        ? cpuSeries
     : metric === 'processing'? processingSeries
     : metric === 'memory'    ? memSeries
     : [];
  chart.update('none');
}


function renderTrialMetric(name, stats) {
  const out = document.getElementById('trialMetricDisplay');
  out.innerHTML = ''; 
  const cvs = document.createElement('canvas');
  cvs.height = 160;
  out.appendChild(cvs);

  // pick your data array (you’ll need to accumulate these as you get measurements/images)
  const seriesMap = {
    latency:       stats.latencyHistory || [stats.serverToClient, stats.cellRendered - stats.measurementReceived],
    processing:    stats.processingHistory,
    ping:          stats.pingHistory,
    fps:           stats.fpsHistory,
    power:         stats.powerHistory,
    memory:        stats.memoryHistory
  };
  const data = seriesMap[name] || [];

  new Chart(cvs.getContext('2d'), {
    type:'line',
    data:{ labels:data.map((_,i)=>i+1), datasets:[{ label:name, data }]},
    options:{ animation:false, scales:{ y:{ beginAtZero:true } } }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  console.log('🛠 DOMContentLoaded fired, wiring up Settings…');

  // 1) Initialize charts & tabs
  startOverviewCharts();
  initSettingsTabs();

  // 2) Hook up Settings button + Close-X
  const settingsBtn = document.getElementById('settingsBtn');
  const closeBtn    = document.querySelector('#settingsModal .close-settings');

  console.assert(settingsBtn, '⚠️ #settingsBtn not found');
  console.assert(closeBtn,    '⚠️ .close-settings in #settingsModal not found');

  settingsBtn.addEventListener('click', openSettings);
  closeBtn   .addEventListener('click', closeSettings);

  // 3) Wire the metric-picker buttons
  document.querySelectorAll('.metric-picker button').forEach(btn => {
    btn.addEventListener('click', () => {
      // ① remember which metric we just picked:
      window.currentOverviewMetric = btn.dataset.metric;

      // ② toggle the button styles:
      document.querySelectorAll('.metric-picker button')
              .forEach(x => x.classList.toggle('active', x === btn));

      // ③ draw it:
      updateOverviewChart(window.currentOverviewMetric);
    });
  });


  // 4) Now that our charts are built, register the stats→chart updater:
    socket.on('bridge-stats', stats => {
    // update the little text‐stats banner (you already do this)
    perfStats.currentBridge = stats;
    document.getElementById('bridgeStats').innerHTML = perfStats.currentBridge = stats;
      const b = document.getElementById('bridgeStats');
       b.innerHTML = `
        <p><strong>Bridge RSS:</strong> ${(stats.rss/1024/1024).toFixed(2)} MB</p>
        <p><strong>Heap Used:</strong> ${(stats.heapUsed/1024/1024).toFixed(2)} MB</p>
        <p><strong>Heap Total:</strong> ${(stats.heapTotal/1024/1024).toFixed(2)} MB</p>
        <p><strong>External:</strong> ${(stats.external/1024/1024).toFixed(2)} MB</p>
        `;

    // record the new timestamp
    const now = Date.now();
    times.push(new Date().toLocaleTimeString());
    if (times.length > 30) times.shift();

  // 1) CPU % (use stats.cpuPercent if your bridge is emitting it)
    cpuSeries.push(stats.cpuPercent || 0);

  if (lastMeasTime) {
    const gap = now - lastMeasTime;
    intervalSeries.push(gap);
    if (intervalSeries.length > 30) intervalSeries.shift();
  }
  lastMeasTime = now;
  if (window.currentOverviewMetric==='interval') {
    updateOverviewChart('interval');
  }

  // 2) Processing interval
  if (window._lastBridgeTime) {
    processingSeries.push(now - window._lastBridgeTime);
  } else {
    processingSeries.push(0);
  }
  window._lastBridgeTime = now;

  // 3) JS‐Heap used (MB) from the browser
  if (performance.memory) {
    memSeries.push(performance.memory.usedJSHeapSize / 1024 / 1024);
  } else {
    memSeries.push(0);
  }

  // keep only last 30 points
  if (times.length > 30) {
    times.shift();
    cpuSeries.shift();
    processingSeries.shift();
    memSeries.shift();
  }

  // redraw whichever overview chart is active
  updateOverviewChart(window.currentOverviewMetric);
  });

});
