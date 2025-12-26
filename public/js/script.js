    
        /* --- 1. BACKGROUND PARTICLES --- */
        const canvas = document.getElementById('particleCanvas');
        const ctx = canvas.getContext('2d');
        let particles = [];
        function resizeCanvas() { canvas.width = window.innerWidth; canvas.height = window.innerHeight; particles = []; initParticles(); }
        class Particle {
            constructor() {
                this.x = Math.random() * canvas.width; this.y = Math.random() * canvas.height;
                this.speedX = (Math.random() - 0.5) * 0.6; this.speedY = (Math.random() - 0.5) * 0.6;
                this.size = Math.random() * 1.5 + 0.5;
            }
            update() { this.x += this.speedX; this.y += this.speedY; if (this.x > canvas.width || this.x < 0) this.speedX = -this.speedX; if (this.y > canvas.height || this.y < 0) this.speedY = -this.speedY; }
            draw() { ctx.fillStyle = 'rgba(255, 255, 255, 0.6)'; ctx.beginPath(); ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2); ctx.fill(); }
        }
        function initParticles() { for (let i = 0; i < (window.innerWidth > 768 ? 120 : 60); i++) particles.push(new Particle()); }
        function animate() {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            particles.forEach((p, i) => {
                p.update(); p.draw();
                for (let j = i; j < particles.length; j++) {
                    const dx = p.x - particles[j].x, dy = p.y - particles[j].y, dist = Math.sqrt(dx*dx + dy*dy);
                    if (dist < (window.innerWidth > 768 ? 130 : 90)) {
                        ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - dist/130) * 0.25})`; ctx.lineWidth = 0.5;
                        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(particles[j].x, particles[j].y); ctx.stroke();
                    }
                }
            });
            requestAnimationFrame(animate);
        }
        window.addEventListener('resize', resizeCanvas); resizeCanvas(); animate();

        /* --- 2. P2P LOGIC --- */
        const socket = io();
        let selectedIds = new Set(), activePeers = {};

        function getDeviceType() { return /Mobile|Android|iPhone/i.test(navigator.userAgent) ? "mobile" : "desktop"; }
        function getIconHTML(type) { return `<i class="fa ${type === 'mobile' ? 'fa-mobile-screen' : 'fa-laptop'}"></i>`; }
        function showScreen(id) { document.querySelectorAll('.container > div').forEach(div => div.classList.add('hidden')); document.getElementById(id).classList.remove('hidden'); }

        function join() {
            const name = document.getElementById('usernameInput').value;
            if(!name) return;
            const device = getDeviceType();
            localStorage.setItem('bung_name', name);
            document.getElementById('myName').innerText = name;
            document.querySelectorAll('.user-name-label').forEach(el => el.innerText = name);
            const icon = getIconHTML(device);
            document.getElementById('myIcon').innerHTML = icon; document.getElementById('receiverTopIcon').innerHTML = icon; document.getElementById('successTopIcon').innerHTML = icon;
            socket.emit('join-network', { username: name, deviceType: device });
            showScreen('screen-main');
        }

        window.onload = () => { if(localStorage.getItem('bung_name')) { document.getElementById('usernameInput').value = localStorage.getItem('bung_name'); join(); } };
        function logout() { localStorage.removeItem('bung_name'); location.reload(); }

        const dropZone = document.getElementById('drop-zone');
        const fileInput = document.getElementById('fileInput');
        dropZone.onclick = () => fileInput.click();
        ['dragover', 'dragleave', 'drop'].forEach(evt => dropZone.addEventListener(evt, e => { e.preventDefault(); e.stopPropagation(); }));
        dropZone.addEventListener('drop', e => { if (e.dataTransfer.files.length) { fileInput.files = e.dataTransfer.files; showScreen('screen-receiver'); } });
        fileInput.onchange = () => { if(fileInput.files.length) showScreen('screen-receiver'); };

        socket.on('update-user-list', users => {
            const list = document.getElementById('user-list'); list.innerHTML = "";
            for (let id in users) {
                if (id !== socket.id) {
                    const u = users[id];
                    const div = document.createElement('div');
                    div.className = "user-item" + (selectedIds.has(id) ? " selected" : "");
                    div.innerHTML = `<div class="foto-profil">${getIconHTML(u.deviceType)}</div><strong>${u.username}</strong><div class="custom-check-box"><i class="fa fa-check"></i></div>`;
                    div.onclick = () => { if (selectedIds.has(id)) { selectedIds.delete(id); div.classList.remove('selected'); } else { selectedIds.add(id); div.classList.add('selected'); } };
                    list.appendChild(div);
                }
            }
        });

        function startMultiTransfer() {
            const files = fileInput.files, targets = Array.from(selectedIds);
            if(!targets.length || !files.length) return alert("Pilih penerima & file!");
            showScreen('screen-process');
            let connectedCount = 0;
            targets.forEach(targetId => {
                const p = new SimplePeer({ initiator: true, trickle: false });
                activePeers[targetId] = p;
                p.on('signal', s => socket.emit('send-signal', { userToSignal: targetId, callerID: socket.id, signal: s }));
                p.on('connect', () => { connectedCount++; if(connectedCount === targets.length) broadcastFiles(Array.from(files), 0); });
            });
        }

        function broadcastFiles(files, index) {
            if (index >= files.length) { document.getElementById('successText').innerText = `Successfully sent ${files.length} file(s)`; showScreen('screen-success'); activePeers = {}; selectedIds.clear(); return; }
            const file = files[index];
            document.getElementById('processTitle').innerText = `Sending ${index + 1} of ${files.length}`;
            document.getElementById('currentFileName').innerText = file.name;
            Object.values(activePeers).forEach(p => p.send(JSON.stringify({ type: 'metadata', name: file.name, size: file.size })));
            const chunkSize = 16384; let offset = 0;
            const sendChunk = () => {
                const reader = new FileReader(), slice = file.slice(offset, offset + chunkSize);
                reader.onload = e => {
                    Object.values(activePeers).forEach(p => p.send(e.target.result));
                    offset += chunkSize; updateProgress((offset / file.size) * 100);
                    if (offset < file.size) { 
                        const first = Object.values(activePeers)[0];
                        if (first._channel.bufferedAmount > 1000000) setTimeout(sendChunk, 50); else sendChunk();
                    } else { setTimeout(() => broadcastFiles(files, index + 1), 500); }
                };
                reader.readAsArrayBuffer(slice);
            };
            sendChunk();
        }

        function updateProgress(p) { const circum = 2 * Math.PI * 90; document.getElementById('circleBar').style.strokeDashoffset = circum - (p / 100 * circum); document.getElementById('progressPercent').innerText = Math.round(p) + "%"; }

        socket.on('user-joined', p => {
            if(confirm(`Accept file(s) from ${p.callerName}?`)) {
                const peer = new SimplePeer({ initiator: false, trickle: false });
                peer.on('signal', s => socket.emit('return-signal', { signal: s, callerID: p.callerID }));
                peer.signal(p.signal);
                let chunks = [], size = 0, total = 0, name = ""; showScreen('screen-process');
                peer.on('data', d => {
                    try {
                        const m = JSON.parse(d); if(m.type === 'metadata') { name = m.name; total = m.size; chunks = []; size = 0; document.getElementById('currentFileName').innerText = `Receiving: ${name}`; return; }
                    } catch(e) {
                        chunks.push(d); size += d.byteLength; updateProgress((size / total) * 100);
                        if(size >= total) { const b = new Blob(chunks), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); }
                    }
                });
            }
        });
        socket.on('receiving-returned-signal', p => activePeers[p.id]?.signal(p.signal));

