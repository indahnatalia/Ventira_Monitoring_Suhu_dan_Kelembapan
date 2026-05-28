// ==========================================================
// 1. KONFIGURASI FIREBASE
// ==========================================================
const firebaseConfig = {
    apiKey: "AIzaSyCY0DlMo5-z6TWtTLr9GdnmWWfNXetXJwM",
    authDomain: "kandang-broiler-idp.firebaseapp.com",
    databaseURL: "https://kandang-broiler-idp-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "kandang-broiler-idp",
    storageBucket: "kandang-broiler-idp.firebasestorage.app",
    messagingSenderId: "453346510388",
    appId: "1:453346510388:web:c44ad5199d234bfc2e2c61",
    measurementId: "G-PXLMFT19F9"
};

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.database();

// ==========================================================
// 2. STORAGE MODULAR - Kunci = nodeID (e.g. "Node_1")
// ==========================================================
let nodeBuffer = {};
let chartInstances = {};
let renderedNodes = new Set();
let currentRange = '10min';
const RANGE_LIMITS = { '10min': 120, '30min': 360, '1hour': 720, 'all': 99999 };
const NODE_COLORS = [
    { border: '#deff9a', bg: 'rgba(222,255,154,0.1)' },
    { border: '#f5f5f5', bg: 'rgba(245,245,245,0.1)' },
    { border: '#60a5fa', bg: 'rgba(96,165,250,0.1)' },
    { border: '#f97316', bg: 'rgba(249,115,22,0.1)' },
    { border: '#c084fc', bg: 'rgba(192,132,252,0.1)' },
    { border: '#34d399', bg: 'rgba(52,211,153,0.1)' },
];

// ==========================================================
// 3. AUTENTIKASI
// ==========================================================
function login() {
    const email = document.getElementById("email").value;
    const pass  = document.getElementById("password").value;
    const errorMsg = document.getElementById("login-error");
    const btn   = document.getElementById("btnLogin");
    btn.innerHTML = "Memverifikasi...";

    auth.signInWithEmailAndPassword(email, pass)
        .then(() => {
            document.getElementById("login-screen").style.display = "none";
            document.getElementById("app-screen").style.display   = "flex";
            btn.innerHTML = "Masuk ke Dashboard";
            mulaiBacaDataRealtime();
            bacaPengaturan();
        })
        .catch(() => {
            errorMsg.innerText = "Gagal Login: Periksa Email atau Password!";
            btn.innerHTML = "Masuk ke Dashboard";
        });
}

function logout() {
    auth.signOut().then(() => {
        db.ref("Kandang/Nodes").off();
        document.getElementById("app-screen").style.display   = "none";
        document.getElementById("login-screen").style.display = "flex";
        document.getElementById("email").value    = "";
        document.getElementById("password").value = "";
        
        nodeBuffer     = {};
        chartInstances = {};
        renderedNodes  = new Set();
        document.getElementById("dynamic-node-container").innerHTML  = '<div class="loading-state"><i class="fa-solid fa-spinner fa-spin"></i><p>Memindai Node Sensor di Cloud...</p></div>';
        document.getElementById("dynamic-chart-container").innerHTML = '<div class="loading-state"><i class="fa-solid fa-spinner fa-spin"></i><p>Menunggu data sensor masuk...</p></div>';
    });
}

auth.onAuthStateChanged((user) => {
    if (user) {
        document.getElementById("login-screen").style.display = "none";
        document.getElementById("app-screen").style.display   = "flex";
        mulaiBacaDataRealtime();
        bacaPengaturan();
    }
});

// ==========================================================
// 4. NAVIGASI TAB
// ==========================================================
function switchTab(tabName) {
    document.querySelectorAll('.menu').forEach(m => m.classList.remove('active'));
    event.currentTarget.classList.add('active');
    document.querySelectorAll('.content-view').forEach(v => v.style.display = 'none');
    document.getElementById('view-' + tabName).style.display = 'block';

    const titleMap = {
        'dashboard': 'Dashboard Aktual',
        'grafik':    'Grafik Historis per Node',
        'settings':  'Pengaturan Sistem',
        'export':    'Pusat Ekspor Data',
        'about':     'About Us',
        'contact':   'Contact Support'
    };
    document.getElementById('page-title').innerText = titleMap[tabName] || tabName;

    if (tabName === 'settings') updateInfoSistem();
    if (tabName === 'grafik')   renderSemuaGrafik();
}

// ==========================================================
// 5. LISTENER REALTIME FIREBASE (MODULAR)
// ==========================================================
function mulaiBacaDataRealtime() {
    db.ref("Kandang/Nodes").on("value", (snapshot) => {
        const nodesData = snapshot.val();
        if (!nodesData) {
            document.getElementById("dynamic-node-container").innerHTML =
                '<div class="loading-state"><i class="fa-solid fa-wifi" style="color:#ff5555"></i><p style="color:#ff5555">Tidak ada node terhubung ke cloud.</p></div>';
            return;
        }

        const nodeKeys  = Object.keys(nodesData).sort();
        const container = document.getElementById("dynamic-node-container");

        const newNodes = nodeKeys.filter(k => !renderedNodes.has(k));
        if (newNodes.length > 0 || container.querySelector('.loading-state')) {
            container.innerHTML = ""; 
            renderedNodes = new Set();
            nodeKeys.forEach(nodeID => renderGaugeNode(nodeID, container));
        }

        nodeKeys.forEach(nodeID => {
            const suhu = nodesData[nodeID].Suhu      || 0;
            const hum  = nodesData[nodeID].Kelembapan || 0;
            updateGaugeNilai(nodeID, suhu, hum);

            if (!nodeBuffer[nodeID]) nodeBuffer[nodeID] = [];
            nodeBuffer[nodeID].push({
                ts:   new Date(), // Menggunakan Data Object untuk mempermudah filter di Excel
                suhu: suhu,
                hum:  hum
            });
            if (nodeBuffer[nodeID].length > 17280) nodeBuffer[nodeID].shift();
        });

        if (document.getElementById("view-grafik").style.display !== 'none') {
            nodeKeys.forEach(nodeID => updateGrafikNode(nodeID));
        }
    });
}

// ==========================================================
// 6. RENDER GAUGE (MODULAR)
// ==========================================================
function renderGaugeNode(nodeID, container) {
    renderedNodes.add(nodeID);
    const label = nodeID.replace(/_/g, ' ');
    const colorIdx = (renderedNodes.size - 1) % NODE_COLORS.length;
    const warna = NODE_COLORS[colorIdx].border;

    const html = `
        <div class="node-block" id="node-block-${nodeID}">
            <h3 class="section-title">
                <span class="node-dot" style="background:${warna}"></span>
                ${label}
            </h3>
            <div class="gauge-row">
                <div class="card">
                    <div class="gauge">
                        <div class="semi-circle"></div>
                        <div class="needle" id="needle-suhu-${nodeID}" style="transform: translateX(-50%) rotate(-90deg)"></div>
                        <div class="title"><h2 id="val-suhu-${nodeID}">--°C</h2><p>Suhu</p></div>
                    </div>
                </div>
                <div class="card">
                    <div class="gauge">
                        <div class="semi-circle"></div>
                        <div class="needle" id="needle-hum-${nodeID}" style="transform: translateX(-50%) rotate(-90deg)"></div>
                        <div class="title"><h2 id="val-hum-${nodeID}">--%</h2><p>Kelembapan</p></div>
                    </div>
                </div>
            </div>
        </div>`;
    container.insertAdjacentHTML('beforeend', html);
}

function updateGaugeNilai(nodeID, suhu, hum) {
    const elSuhu    = document.getElementById(`val-suhu-${nodeID}`);
    const elHum     = document.getElementById(`val-hum-${nodeID}`);
    const needleSuhu = document.getElementById(`needle-suhu-${nodeID}`);
    const needleHum  = document.getElementById(`needle-hum-${nodeID}`);
    if (!elSuhu) return;

    elSuhu.innerText = suhu.toFixed(1) + "°C";
    elHum.innerText  = hum.toFixed(1)  + "%";

    const sudutSuhu = Math.max(-90, Math.min(90, (suhu / 50) * 180 - 90));
    const sudutHum  = Math.max(-90, Math.min(90, (hum  / 100) * 180 - 90));
    needleSuhu.style.transform = `translateX(-50%) rotate(${sudutSuhu}deg)`;
    needleHum.style.transform  = `translateX(-50%) rotate(${sudutHum}deg)`;
}

// ==========================================================
// 7. RENDER GRAFIK (MODULAR)
// ==========================================================
function renderSemuaGrafik() {
    const container = document.getElementById("dynamic-chart-container");
    const nodeKeys  = Object.keys(nodeBuffer).sort();

    if (nodeKeys.length === 0) {
        container.innerHTML = '<div class="loading-state"><i class="fa-solid fa-spinner fa-spin"></i><p>Menunggu data masuk dari sensor...</p></div>';
        return;
    }

    nodeKeys.forEach((nodeID, idx) => {
        if (!chartInstances[nodeID]) {
            renderChartCardNode(nodeID, idx, container);
        }
    });

    nodeKeys.forEach(nodeID => updateGrafikNode(nodeID));
}

function renderChartCardNode(nodeID, idx, container) {
    const label    = nodeID.replace(/_/g, ' ');
    const colorIdx = idx % NODE_COLORS.length;
    const warna    = NODE_COLORS[colorIdx].border;
    const warnaBg  = NODE_COLORS[colorIdx].bg;

    const canvasSuhuID = `chart-suhu-${nodeID}`;
    const canvasHumID  = `chart-hum-${nodeID}`;

    const html = `
        <div class="chart-node-block" id="chart-block-${nodeID}">
            <div class="chart-node-header">
                <span class="node-dot" style="background:${warna}"></span>
                <h3>${label}</h3>
            </div>
            <div class="chart-node-body">
                <div class="card chart-card-modular">
                    <canvas id="${canvasSuhuID}"></canvas>
                </div>
                <div class="card chart-card-modular">
                    <canvas id="${canvasHumID}"></canvas>
                </div>
            </div>
        </div>`;
    container.insertAdjacentHTML('beforeend', html);

    Chart.defaults.color       = '#aaaaaa';
    Chart.defaults.borderColor = '#333333';

    const createChart = (canvasID, unit, labelTeks, yMin, yMax) => {
        return new Chart(document.getElementById(canvasID), {
            type: 'line',
            data: {
                labels: [],
                datasets: [{
                    label: `${labelTeks} ${label}`,
                    data: [],
                    borderColor: warna,
                    backgroundColor: warnaBg,
                    tension: 0.4, fill: true, pointRadius: 0, borderWidth: 2
                }]
            },
            options: {
                responsive: true, maintainAspectRatio: false, animation: { duration: 0 },
                plugins: {
                    legend: { display: true, labels: { color: '#aaaaaa', boxWidth: 12 } },
                    title: { display: true, text: `${labelTeks} ${label}`, color: warna, font: { size: 13, weight: 'bold' } },
                    tooltip: {
                        callbacks: {
                            title: (items) => items[0].label,
                            label: (item) => ` ${item.raw.toFixed(1)}${unit}`
                        }
                    }
                },
                scales: {
                    x: { ticks: { maxTicksLimit: 8, color: '#666', font: { size: 10 } }, grid: { color: '#2a2a2a' } },
                    y: { min: yMin, max: yMax, ticks: { callback: v => v + unit, color: '#aaaaaa', font: { size: 10 } }, grid: { color: '#2a2a2a' } }
                }
            }
        });
    };

    chartInstances[nodeID] = { 
        suhu: createChart(canvasSuhuID, '°C', 'Suhu', 20, 40), 
        hum: createChart(canvasHumID, '%', 'Kelembapan', 40, 100) 
    };
}

function updateGrafikNode(nodeID) {
    if (!chartInstances[nodeID] || !nodeBuffer[nodeID]) return;

    const limit  = RANGE_LIMITS[currentRange];
    const slice  = nodeBuffer[nodeID].slice(-limit);

    const labels = slice.map(d => {
        const h  = d.ts.getHours().toString().padStart(2,'0');
        const m  = d.ts.getMinutes().toString().padStart(2,'0');
        const s  = d.ts.getSeconds().toString().padStart(2,'0');
        if (currentRange === '1hour' || currentRange === 'all') return `${h}:${m}`;
        return `${h}:${m}:${s}`;
    });

    const sc = chartInstances[nodeID].suhu;
    const hc = chartInstances[nodeID].hum;

    sc.data.labels = labels;
    sc.data.datasets[0].data = slice.map(d => d.suhu);
    
    hc.data.labels = labels;
    hc.data.datasets[0].data = slice.map(d => d.hum);

    sc.update('none');
    hc.update('none');
}

// ==========================================================
// 8. RANGE SELECTOR (GRAFIK)
// ==========================================================
function gantiRange(range, btnEl) {
    currentRange = range;
    document.querySelectorAll('.range-btn').forEach(b => b.classList.remove('active'));
    btnEl.classList.add('active');

    const infoMap = { '10min': '10 menit terakhir', '30min': '30 menit terakhir', '1hour': '1 jam terakhir', 'all': 'Seluruh sesi' };
    document.getElementById('rangeInfo').innerText = infoMap[range] || '';
    Object.keys(nodeBuffer).forEach(nodeID => updateGrafikNode(nodeID));
}

// ==========================================================
// 9. PENGATURAN (SETTINGS)
// ==========================================================
function simpanSuhuTarget() {
    const val = parseFloat(document.getElementById("suhuTarget").value);
    const el  = document.getElementById("statusSuhu");
    if (isNaN(val) || val < 20 || val > 35) {
        el.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Nilai harus antara 20°C – 35°C';
        el.className = 'status-message-v2 error'; return;
    }
    db.ref("/Kandang/Pengaturan/Suhu_Target").set(val).then(() => {
        el.innerHTML = '<i class="fa-solid fa-circle-check"></i> Target disimpan! ESP32 menyesuaikan sesaat lagi.';
        el.className = 'status-message-v2 success';
        setTimeout(() => { el.innerHTML = ''; }, 5000);
    }).catch(err => {
        el.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Gagal: ' + err.message;
        el.className = 'status-message-v2 error';
    });
}

function simpanTelegram() {
    const token  = document.getElementById("telegramToken").value.trim();
    const chatID = document.getElementById("telegramChatID").value.trim();
    const el     = document.getElementById("statusTelegram");
    if (!token || !chatID) {
        el.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Token dan Chat ID wajib diisi!';
        el.className = 'status-message-v2 error'; return;
    }
    db.ref().update({ "/Kandang/Pengaturan/Telegram_Token": token, "/Kandang/Pengaturan/Telegram_ChatID": chatID })
        .then(() => {
            el.innerHTML = '<i class="fa-solid fa-circle-check"></i> Konfigurasi Telegram berhasil disimpan.';
            el.className = 'status-message-v2 success';
            setTimeout(() => { el.innerHTML = ''; }, 5000);
        }).catch(err => {
            el.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Gagal: ' + err.message;
            el.className = 'status-message-v2 error';
        });
}

function testTelegram() {
    const el = document.getElementById("statusTelegram");
    db.ref("/Kandang/Pengaturan").once("value").then((snap) => {
        const p = snap.val();
        if (!p || p.Telegram_Token === "BELUM_DISET" || !p.Telegram_Token) {
            el.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Telegram belum dikonfigurasi!';
            el.className = 'status-message-v2 error'; return;
        }
        const url = `https://api.telegram.org/bot${p.Telegram_Token}/sendMessage?chat_id=${p.Telegram_ChatID}&text=${encodeURIComponent("🧪 TEST PING - VENTIRA SYSTEM\nSistem peringatan Telegram berjalan normal!")}`;
        el.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Mengirim...';
        el.className = 'status-message-v2';
        fetch(url).then(r => r.json()).then(data => {
            if (data.ok) {
                el.innerHTML = '<i class="fa-solid fa-circle-check"></i> Sukses! Periksa HP Anda.';
                el.className = 'status-message-v2 success';
            } else {
                el.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Gagal: ' + data.description;
                el.className = 'status-message-v2 error';
            }
        });
    });
}

function bacaPengaturan() {
    db.ref("/Kandang/Pengaturan").once("value").then((snap) => {
        const p = snap.val();
        if (!p) return;
        if (p.Suhu_Target)    document.getElementById("suhuTarget").value    = p.Suhu_Target;
        if (p.Telegram_Token  && p.Telegram_Token  !== "BELUM_DISET") document.getElementById("telegramToken").value  = p.Telegram_Token;
        if (p.Telegram_ChatID && p.Telegram_ChatID !== "BELUM_DISET") document.getElementById("telegramChatID").value = p.Telegram_ChatID;
    });
}

function updateInfoSistem() {
    db.ref("/Kandang/Sistem_Kontrol").on("value", (snap) => {
        const k = snap.val();
        if (k) {
            document.getElementById("infoSuhuTarget").innerText = (k.Suhu_Target_Aktif || 28.0).toFixed(1) + "°C";
            document.getElementById("infoKipas").innerText      = (k.Kipas_PWM || 0) + " / 255";
            document.getElementById("infoPemanas").innerText    = k.Lampu_Pemanas || "OFF";
        }
    });
    db.ref("/Kandang/Pengaturan/Telegram_Token").once("value", (snap) => {
        const t  = snap.val();
        const el = document.getElementById("infoTelegram");
        if (t && t !== "BELUM_DISET") { el.innerText = "Aktif ✓"; el.style.color = "#deff9a"; }
        else { el.innerText = "Belum Dikonfigurasi"; el.style.color = "#ff5555"; }
    });
}

// ==========================================================
// 10. EXPORT EXCEL DENGAN FILTER RENTANG WAKTU
// ==========================================================
function exportCurrentSession() {
    const el = document.getElementById("exportStatus");
    const nodeKeys = Object.keys(nodeBuffer);
    const rangeValue = document.getElementById("exportTimeRange").value; 

    if (nodeKeys.length === 0 || nodeBuffer[nodeKeys[0]].length === 0) {
        el.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Sesi kosong, tunggu data masuk.';
        el.className = 'status-message-v2 error'; return;
    }

    const doSuhu       = document.getElementById("exportSuhu").checked;
    const doKelembapan = document.getElementById("exportKelembapan").checked;
    const doAktuator   = document.getElementById("exportAktuator").checked;

    try {
        const wb = XLSX.utils.book_new();
        let isDataEmpty = true; 

        // Menghitung titik batas (Cut Off Time) pemotongan data dalam milidetik
        let cutOffTime = 0;
        let rangeText = "Seluruh Waktu (Sejak Tab Dibuka)";
        
        if (rangeValue !== "all") {
            const hours = parseInt(rangeValue);
            cutOffTime = Date.now() - (hours * 60 * 60 * 1000);
            rangeText = `${hours} Jam Terakhir`;
        }

        // --- SHEET 1: Data Sensor Per Node ---
        nodeKeys.sort().forEach(nodeID => {
            const buf = nodeBuffer[nodeID];
            if (!buf || buf.length === 0) return;

            // Menyaring memori (array) hanya untuk log yang melewati titik waktu Cut Off
            const filteredBuf = buf.filter(d => d.ts.getTime() >= cutOffTime);
            
            if (filteredBuf.length === 0) return; // Lewati jika data kosong pada jam tersebut
            isDataEmpty = false;

            const header = ["No", "Waktu (WIB)"];
            if (doSuhu)       header.push("Suhu (°C)");
            if (doKelembapan) header.push("Kelembapan (%RH)");

            const rows = [
                [`VENTIRA — ${nodeID.replace(/_/g,' ')}`],
                [`Filter Rentang: ${rangeText}`],
                [`Diekspor pada: ${new Date().toLocaleString('id-ID')}`],
                [],
                header
            ];

            filteredBuf.forEach((d, i) => {
                const row = [i + 1, d.ts.toLocaleString('id-ID')];
                if (doSuhu)       row.push(d.suhu);
                if (doKelembapan) row.push(d.hum);
                rows.push(row);
            });

            const sheetName = nodeID.replace(/_/g,' ').substring(0, 31); 
            XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheetName);
        });

        // Validasi pembatalan jika user baru menyalakan web namun meminta file 5 jam
        if(isDataEmpty) {
             el.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Tidak ada log data sensor pada rentang waktu tersebut!';
             el.className = 'status-message-v2 error';
             return;
        }

        // --- SHEET 2: Aktuator ---
        if (doAktuator) {
            db.ref("/Kandang/Sistem_Kontrol").once("value").then(snap => {
                const k = snap.val();
                if (k) {
                    const aktRows = [
                        ["Status Aktual Sistem Kontrol"],
                        [`Parameter yang diekspor adalah status paling Real-Time saat unduhan`],
                        [`Diekspor pada: ${new Date().toLocaleString('id-ID')}`],
                        [],
                        ["Parameter", "Nilai Terakhir"],
                        ["PWM Kipas Exhaust",      k.Kipas_PWM       || 0],
                        ["Status Pemanas",         k.Lampu_Pemanas   || "N/A"],
                        ["Rata-rata Suhu Terbaca", k.Rata_Rata_Suhu  || 0],
                        ["Target Suhu Alat",       k.Suhu_Target_Aktif || 28]
                    ];
                    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aktRows), "Sistem Kontrol");
                }
                const fileName = rangeValue === 'all' ? `Laporan_Ventira_Full_${new Date().toISOString().split('T')[0]}.xlsx` : `Laporan_Ventira_${rangeValue}Jam_${new Date().toISOString().split('T')[0]}.xlsx`;
                XLSX.writeFile(wb, fileName);
            });
        } else {
            const fileName = rangeValue === 'all' ? `Laporan_Ventira_Full_${new Date().toISOString().split('T')[0]}.xlsx` : `Laporan_Ventira_${rangeValue}Jam_${new Date().toISOString().split('T')[0]}.xlsx`;
            XLSX.writeFile(wb, fileName);
        }

        el.innerHTML = '<i class="fa-solid fa-circle-check"></i> Berkas laporan berhasil diunduh!';
        el.className = 'status-message-v2 success';
        setTimeout(() => { el.innerHTML = ''; }, 3000);

    } catch (err) {
        el.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Gagal mengekspor: ' + err.message;
        el.className = 'status-message-v2 error';
    }
}