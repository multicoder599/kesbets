/* =========================================================
   KESBETS PREMIUM â€” app.js 
   Auth State, SPA Routing, Live Backend API, Wallets & Auto-Scrolls
   ========================================================= */
   'use strict';

   const fetchWithTimeout = (url, options = {}, timeout = 8000) => {
     return Promise.race([
       fetch(url, options),
       new Promise((_, reject) =>
         setTimeout(() => reject(new Error('Request timeout')), timeout)
       )
     ]);
   };
   
   const app = {
     state: {
       user: null,
       theme: 'dark',
       oddsFormat: 'decimal',
       currency: 'KES',
       matches: [],
       currentMatch: null,
       betslip: [],
       currentFilter: { type: 'all', value: 'all' },
       promoInterval: null,
       currentSlide: 0,
       pendingWithdrawal: null,
       currentMarketTab: 'all',
       currentMatchView: 'markets',
       userTimezone: 'UTC',
       liveScores: {},
       matchEvents: {},
       liveInterval: null,
       matchTrajectories: {}
     },
   
     API_URL: 'https://api.kesbets.com/api',
   
     async init() {
       this.handleSplashScreen();
       this.initTheme();
       this.cacheDOM();
       this.bindEvents();
   
       this.checkAuth();
       this.initUserTimezone();
       this.clearBs();
   
       this.container.innerHTML = `
           <div class="loader-wrapper">
               <div class="spinner-logo"><i class="fa-solid fa-cube fa-spin"></i></div>
               <div style="margin-top:15px; color:var(--text-mid); font-weight:600;">Fetching Live Odds...</div>
           </div>
       `;
   
       await Promise.race([
         this.fetchLiveMatches(),
         new Promise(resolve => setTimeout(resolve, 12000))
       ]);
   
       // home.html intentionally does not exist — render the built-in home directly (avoids 404 noise)
      this.container.innerHTML = this.generateFallbackHome();
      this.initCarousels();
       this.checkOnboarding();
       this.checkBanner();
       this.checkBetslipCode();
   
       if (!document.getElementById('sw-selected-styles')) {
         const selStyle = document.createElement('style');
         selStyle.id = 'sw-selected-styles';
         selStyle.textContent = `
           .match-live-active { border-left: 3px solid var(--red) !important; }
           .live-lock-banner { background: rgba(239,68,68,0.08); border: 1px dashed rgba(239,68,68,0.4); color: var(--red); padding: 8px 12px; border-radius: 8px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; text-align: center; margin: 8px 0; display: flex; align-items: center; justify-content: center; gap: 6px; }
           .odd-btn.live-locked, .promo-odd.live-locked { opacity: 0.45 !important; cursor: not-allowed !important; background: rgba(255,255,255,0.02) !important; border-color: rgba(255,255,255,0.05) !important; pointer-events: none !important; transform: none !important; box-shadow: none !important; }
           .odd-btn.live-locked .odd-val, .promo-odd.live-locked .odd-val { color: var(--text-dim) !important; font-size: 12px !important; }
           .promo-match.promo-live { border: 1px solid rgba(239,68,68,0.25) !important; box-shadow: 0 0 15px rgba(239,68,68,0.1) !important; }
           @keyframes pulse-red { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.5; transform: scale(1.2); } }
           .odd-btn, .promo-odd { transition: all 0.2s ease; position: relative; overflow: hidden; }
           .odd-btn.selected, .promo-odd.selected { border-color: var(--accent) !important; background: var(--accent) !important; box-shadow: 0 6px 18px rgba(243, 209, 70, 0.35) !important; transform: translateY(-1px) !important; color: var(--accent-ink) !important; font-weight: 900 !important; z-index: 2; }
           .odd-btn.selected::before, .promo-odd.selected::before { content: ''; position: absolute; top: -50%; left: -50%; right: -50%; bottom: -50%; background: radial-gradient(circle, rgba(255,255,255,0.18) 0%, transparent 70%); animation: selPulse 1.5s ease-in-out infinite; pointer-events: none; }
           @keyframes selPulse { 0%, 100% { opacity: 0.4; transform: scale(1); } 50% { opacity: 0.8; transform: scale(1.1); } }
           .odd-btn.selected .odd-val, .promo-odd.selected .odd-val { color: var(--accent-ink) !important; font-weight: 900 !important; text-shadow: none; }
           .odd-btn.selected .odd-label, .promo-odd.selected .odd-label { color: rgba(32,26,11,0.72) !important; font-weight: 700 !important; }
           .promo-odd.selected .pv { color: var(--accent-ink) !important; font-weight: 900 !important; }
           .promo-odd.selected .pl { color: rgba(32,26,11,0.72) !important; }
         `;
         document.head.appendChild(selStyle);
       }
   
       this.initLiveSimulator();
     },
   
     handleSplashScreen() {
       const splash = document.getElementById('splashScreen');
       const bar = document.getElementById('splashProgress');
       if (splash && bar) {
         setTimeout(() => { bar.style.width = '100%'; }, 100);
         setTimeout(() => { splash.style.opacity = '0'; setTimeout(() => { splash.style.visibility = 'hidden'; }, 500); }, 2200);
       }
     },
   
     cacheDOM() {
       this.container = document.getElementById('appContainer');
       this.drawer = document.getElementById('mobileDrawer');
       this.drawerOverlay = document.getElementById('drawerOverlay');
       this.settingsModal = document.getElementById('settingsModal');
       this.oddsFormatBtn = document.getElementById('oddsFormatBtn');
     },
   
     bindEvents() {
       document.addEventListener('input', (e) => {
           if (e.target.id === 'bsStakeDesk') {
               const sMob = document.getElementById('bsStakeMob');
               if (sMob) sMob.value = e.target.value;
               this.updateBetslipMath();
           } else if (e.target.id === 'bsStakeMob') {
               const sDesk = document.getElementById('bsStakeDesk');
               if (sDesk) sDesk.value = e.target.value;
               this.updateBetslipMath();
           }
       });
     },
     
     getDynamicStake() {
       const deskInput = document.getElementById('bsStakeDesk');
       const mobInput = document.getElementById('bsStakeMob');
       let val = 100;
       
       if (window.innerWidth <= 992 && mobInput && mobInput.value) {
           val = parseFloat(mobInput.value);
       } else if (deskInput && deskInput.value) {
           val = parseFloat(deskInput.value);
       } else if (mobInput && mobInput.value) {
           val = parseFloat(mobInput.value);
       }
       
       return isNaN(val) || val <= 0 ? 100 : val; 
     },
   
     initUserTimezone() {
       if (!this.state.user) { this.state.userTimezone = 'UTC'; return; }
       const country = this.state.user.countryCode || 'KE';
       const tzMap = { 'KE': 'Africa/Nairobi', 'UG': 'Africa/Kampala', 'TZ': 'Africa/Dar_es_Salaam', 'US': 'America/New_York', 'GB': 'Europe/London', 'ZA': 'Africa/Johannesburg', 'NG': 'Africa/Lagos', 'GH': 'Africa/Accra', 'DE': 'Europe/Berlin', 'FR': 'Europe/Paris', 'ES': 'Europe/Madrid', 'IT': 'Europe/Rome', 'AU': 'Australia/Sydney', 'IN': 'Asia/Kolkata', 'BR': 'America/Sao_Paulo', 'ZM': 'Africa/Lusaka', 'ZW': 'Africa/Harare' };
       this.state.userTimezone = tzMap[country] || 'UTC';
     },
   
     initLiveSimulator() {
       this.updateLiveScores();
       this.state.liveInterval = setInterval(() => this.updateLiveScores(), 15000);
     },
   
     getMatchProgress(match) {
       if (!match.startTime) return 0;
       const start = new Date(match.startTime);
       const now = new Date();
       const elapsedMin = (now - start) / 60000;
       return Math.min(Math.max(elapsedMin, 0), 100);
     },

     getMatchTimeStr(startTimeStr) {
       if (!startTimeStr) return "";
       const elapsedMins = Math.floor((new Date() - new Date(startTimeStr)) / 60000);
       if (elapsedMins < 0) return "Upcoming";
       
       if (elapsedMins <= 50) return `${elapsedMins}'`;
       if (elapsedMins > 50 && elapsedMins <= 65) return "HT";
       if (elapsedMins > 65 && elapsedMins <= 115) return `${50 + (elapsedMins - 65)}'`;
       if (elapsedMins > 115 && elapsedMins < 120) return "Settling...";
       
       return "FT";
     },

     generateGoalTimeline(homeGoals, awayGoals, matchId) {
       let seed = (matchId || 'x').split('').reduce((a, b) => a + b.charCodeAt(0), 0);
       const rnd = () => { seed++; const x = Math.sin(seed) * 10000; return x - Math.floor(x); };
       const events = [];
       const used = new Set();
   
       const getMin = () => {
         let m; let attempts = 0;
         do {
           const half = rnd() > 0.42 ? 1 : 0;
           m = half === 0 ? Math.floor(rnd() * 49) + 1 : Math.floor(rnd() * 49) + 51;
           if (m > 100) m = 100 + Math.floor(rnd() * 6);
           attempts++;
         } while (used.has(m) && attempts < 200);
         used.add(m); return m;
       };
   
       for (let i = 0; i < (homeGoals || 0); i++) events.push({ team: 'home', minute: getMin(), type: 'goal' });
       for (let i = 0; i < (awayGoals || 0); i++) events.push({ team: 'away', minute: getMin(), type: 'goal' });
       return events.sort((a, b) => a.minute - b.minute);
     },
   
     generateRandomMatchTrajectory(matchId) {
       let seed = (matchId || 'x').split('').reduce((a, b) => a + b.charCodeAt(0), 0);
       const rnd = () => { seed++; const x = Math.sin(seed) * 10000; return x - Math.floor(x); };
       const totalGoals = Math.floor(rnd() * 3.5) + Math.floor(rnd() * 2.5);
       let homeGoals = 0, awayGoals = 0;
       for (let i = 0; i < totalGoals; i++) { if (rnd() < 0.55) homeGoals++; else awayGoals++; }
       const homeEvents = this.generateGoalTimeline(homeGoals, 0, matchId + 'H');
       const awayEvents = this.generateGoalTimeline(0, awayGoals, matchId + 'A');
       return { home: homeEvents.map(e => e.minute), away: awayEvents.map(e => e.minute), finalHome: homeGoals, finalAway: awayGoals, events: [...homeEvents, ...awayEvents].sort((a, b) => a.minute - b.minute) };
     },
   
     simulateStats(match, progress) {
       if (!match.stats) { match.stats = { possession: [50, 50], shots: [0, 0], shotsOnTarget: [0, 0], corners: [0, 0], fouls: [0, 0], yellowCards: [0, 0], redCards: [0, 0] }; }
       let seed = ((match.id || '') + Math.floor(progress)).split('').reduce((a, b) => a + b.charCodeAt(0), 0);
       const rnd = () => { seed++; const x = Math.sin(seed) * 10000; return x - Math.floor(x); };
       const [h, a] = (match.score || '0-0').split('-').map(Number);
       let poss = 50;
       if (h > a) poss = 54 + rnd() * 12; else if (a > h) poss = 34 + rnd() * 12; else poss = 42 + rnd() * 16;
       match.stats.possession = [Math.round(poss), 100 - Math.round(poss)];
       match.stats.shots = [Math.floor(progress * 0.9 + rnd() * 4), Math.floor(progress * 0.7 + rnd() * 4)];
       match.stats.shotsOnTarget = [Math.floor(match.stats.shots[0] * (0.35 + rnd() * 0.25)), Math.floor(match.stats.shots[1] * (0.3 + rnd() * 0.25))];
       match.stats.corners = [Math.floor(progress * 0.18 + rnd() * 3), Math.floor(progress * 0.14 + rnd() * 3)];
       match.stats.fouls = [Math.floor(progress * 0.22 + rnd() * 4), Math.floor(progress * 0.2 + rnd() * 4)];
       match.stats.yellowCards = [Math.floor(progress * 0.06 + rnd() * 1.5), Math.floor(progress * 0.05 + rnd() * 1.5)];
       if (rnd() > 0.96) match.stats.redCards[0] = 1; if (rnd() > 0.97) match.stats.redCards[1] = 1;
     },
   
     updateLiveScores() {
       let hadChanges = false;
       this.state.matches.forEach(m => {
         if (!m.isLive && m.status !== 'live') return;
         const progress = this.getMatchProgress(m);
         if (progress <= 0) return;
   
         m.isLive = true; m.status = 'live'; m.time = this.getMatchTimeStr(m.startTime);
         let currentHome = 0, currentAway = 0; let finalHome = null, finalAway = null;
   
         if (m.result && typeof m.result === 'object' && m.result.homeGoals !== undefined) {
           finalHome = parseInt(m.result.homeGoals) || 0; finalAway = parseInt(m.result.awayGoals) || 0;
         } else if (m.finalScore && typeof m.finalScore === 'string' && m.finalScore.includes('-')) {
           const p = m.finalScore.split('-').map(s => parseInt(s.trim()));
           if (p.length === 2 && !isNaN(p[0]) && !isNaN(p[1])) { finalHome = p[0]; finalAway = p[1]; }
         }
   
         if (finalHome !== null && finalAway !== null) {
           if (!this.state.matchEvents[m.id]) this.state.matchEvents[m.id] = this.generateGoalTimeline(finalHome, finalAway, m.id);
           this.state.matchEvents[m.id].forEach(ev => { if (ev.minute <= progress) { if (ev.team === 'home') currentHome++; else currentAway++; } });
         } else {
           if (!this.state.matchTrajectories[m.id]) this.state.matchTrajectories[m.id] = this.generateRandomMatchTrajectory(m.id);
           const traj = this.state.matchTrajectories[m.id];
           traj.home.forEach(min => { if (min <= progress) currentHome++; });
           traj.away.forEach(min => { if (min <= progress) currentAway++; });
         }
   
         const oldScore = m.score; 
         m.score = `${currentHome}-${currentAway}`;
         if (oldScore !== m.score) hadChanges = true;
         this.simulateStats(m, progress);
   
         const timeEl = document.getElementById(`time-${m.id}`);
         if (timeEl) {
             if (m.status === 'completed') {
                 timeEl.innerHTML = `FT`;
             } else {
                 timeEl.innerHTML = `<span class="live-pulse" style="display:inline-block;width:8px;height:8px;background:var(--red);border-radius:50%;margin-right:6px;animation:pulse-red 1.5s infinite;"></span>LIVE ${m.time}`;
             }
         }
   
         const scoreHEl = document.getElementById(`score-h-${m.id}`);
         const scoreAEl = document.getElementById(`score-a-${m.id}`);
         if (scoreHEl && scoreAEl) {
             scoreHEl.innerText = currentHome;
             scoreAEl.innerText = currentAway;
         }
       });
   
       if (this.state.currentMatch && (this.state.currentMatch.isLive || this.state.currentMatch.status === 'live')) {
         const el = document.getElementById('live-match-score');
         if (el) {
           const [h, a] = (this.state.currentMatch.score || '0-0').split('-');
           el.innerHTML = `<span style="color:var(--text);">${h}</span><span style="color:var(--text-dim);font-size:24px;margin:0 10px;">-</span><span style="color:var(--text);">${a}</span>`;
         }
         
         const timeBadge = document.getElementById('match-view-time');
         if (timeBadge) {
             if (this.state.currentMatch.status === 'completed') {
                 timeBadge.innerHTML = 'FULL TIME';
             } else {
                 timeBadge.innerHTML = `LIVE ${this.state.currentMatch.time}`;
             }
         }
       }
     },
   
     generatePreMatchStats(match) {
       const h = match.home || 'Home'; const a = match.away || 'Away';
       let seed = (h + a + (match.league || '')).split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
       const rnd = () => { seed++; const x = Math.sin(seed) * 10000; return x - Math.floor(x); };
       const formChar = () => { const r = rnd(); return r > 0.55 ? 'W' : (r > 0.25 ? 'D' : 'L'); };
       const formH = Array(5).fill(0).map(formChar); const formA = Array(5).fill(0).map(formChar);
       const h2h = [];
   
       for (let i = 0; i < 5; i++) {
         const hg = Math.floor(rnd() * 4); const ag = Math.floor(rnd() * 4);
         const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
         const dateStr = `${15 + Math.floor(rnd() * 15)} ${months[Math.floor(rnd() * 12)]} 202${Math.floor(rnd() * 3) + 3}`;
         h2h.push({ date: dateStr, hg, ag, comp: match.league || 'League' });
       }
   
       const statRow = (label, hVal, aVal) => {
         const total = (Number(hVal) + Number(aVal)) || 1; const pct = Math.round((Number(hVal) / total) * 100);
         return `<div style="margin-bottom:10px;"><div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-mid);margin-bottom:4px;"><span>${hVal}</span><span style="text-transform:uppercase;letter-spacing:0.5px;">${label}</span><span>${aVal}</span></div><div style="display:flex;align-items:center;gap:8px;"><div style="flex:1;height:6px;background:rgba(255,255,255,0.08);border-radius:3px;overflow:hidden;"><div style="width:${pct}%;height:100%;background:var(--accent);border-radius:3px;"></div></div></div></div>`;
       };
   
       return `<div style="margin-top:20px;animation:fadeIn 0.4s ease;"><div style="background:var(--card);border:1px solid var(--border);border-radius:var(--radius-lg);padding:15px;margin-bottom:15px;"><h4 style="margin:0 0 15px 0;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:var(--text-mid);">Recent Form</h4><div style="display:flex;justify-content:space-between;margin-bottom:15px;gap:20px;"><div style="text-align:center;flex:1;"><div style="font-size:13px;font-weight:700;color:var(--text);margin-bottom:8px;">${h}</div><div style="display:flex;gap:4px;justify-content:center;">${formH.map(r => `<span style="width:28px;height:28px;border-radius:6px;background:${r === 'W' ? '#f3d146' : r === 'D' ? '#f3d146' : '#ef4444'};color:#fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;">${r}</span>`).join('')}</div></div><div style="text-align:center;flex:1;"><div style="font-size:13px;font-weight:700;color:var(--text);margin-bottom:8px;">${a}</div><div style="display:flex;gap:4px;justify-content:center;">${formA.map(r => `<span style="width:28px;height:28px;border-radius:6px;background:${r === 'W' ? '#f3d146' : r === 'D' ? '#f3d146' : '#ef4444'};color:#fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;">${r}</span>`).join('')}</div></div></div></div><div style="background:var(--card);border:1px solid var(--border);border-radius:var(--radius-lg);padding:15px;margin-bottom:15px;"><h4 style="margin:0 0 15px 0;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:var(--text-mid);">Head to Head (Last 5)</h4>${h2h.map((g, i) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;${i < 4 ? 'border-bottom:1px solid var(--border);' : ''}"><span style="font-size:11px;color:var(--text-dim);min-width:70px;">${g.date}</span><span style="font-size:13px;font-weight:700;color:var(--text);flex:1;text-align:center;">${h} <span style="color:var(--accent2);margin:0 8px;">${g.hg} - ${g.ag}</span> ${a}</span><span style="font-size:10px;color:var(--text-mid);background:var(--panel);padding:2px 8px;border-radius:4px;">${g.comp}</span></div>`).join('')}</div><div style="background:var(--card);border:1px solid var(--border);border-radius:var(--radius-lg);padding:15px;"><h4 style="margin:0 0 15px 0;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:var(--text-mid);">Team Stats (Season Avg)</h4>${statRow('Goals / Match', (1.8 + rnd() * 1.2).toFixed(1), (1.2 + rnd() * 1.1).toFixed(1))}${statRow('Shots / Match', (12 + rnd() * 6).toFixed(0), (9 + rnd() * 5).toFixed(0))}${statRow('Possession %', (52 + rnd() * 8).toFixed(0), (48 - rnd() * 8).toFixed(0))}${statRow('Clean Sheets', (3 + Math.floor(rnd() * 5)), (2 + Math.floor(rnd() * 4)))}</div></div>`;
     },
   
     formatUserDateTime(isoString) {
       if (!isoString) return { date: 'TBD', time: '--:--', iso: null };
       try {
         const d = new Date(isoString); const tz = this.state.userTimezone;
         const timeStr = d.toLocaleTimeString('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
         let dateStr = d.toLocaleDateString('en-US', { timeZone: tz, month: 'short', day: 'numeric' });
         const fmt = (dateObj) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(dateObj);
         const now = new Date(); const today = fmt(now); const matchDay = fmt(d);
         if (matchDay === today) { dateStr = 'Today'; } else { const tmrw = new Date(now.getTime() + 86400000); if (fmt(tmrw) === matchDay) dateStr = 'Tomorrow'; }
         return { date: dateStr, time: timeStr, iso: isoString };
       } catch (e) { return { date: 'TBD', time: '--:--', iso: isoString }; }
     },
   
     showPopup(title, message, type = 'success') {
       const existing = document.getElementById('kesbets-global-popup');
       if (existing) existing.remove();
   
       const overlay = document.createElement('div');
       overlay.id = 'kesbets-global-popup';
       overlay.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.8); backdrop-filter:blur(5px); -webkit-backdrop-filter:blur(5px); z-index:9999; display:flex; align-items:center; justify-content:center; opacity:0; transition:opacity 0.3s ease;';
   
       const iconColor = type === 'success' ? '#f3d146' : (type === 'error' ? '#ef4444' : '#f3d146');
       const iconClass = type === 'success' ? 'fa-circle-check' : (type === 'error' ? 'fa-circle-exclamation' : 'fa-bell');
   
       overlay.innerHTML = `<div style="background:var(--card, #211c10); border:1px solid var(--border, rgba(255,255,255,0.1)); border-radius:16px; padding:30px; max-width:350px; width:90%; text-align:center; transform:scale(0.9) translateY(20px); transition:all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275); box-shadow:0 20px 50px rgba(0,0,0,0.5);"><i class="fa-solid ${iconClass}" style="color:${iconColor}; font-size:50px; margin-bottom:15px; filter:drop-shadow(0 0 12px ${iconColor}50);"></i><h3 style="font-family:'Inter', sans-serif; font-size:24px; font-weight:800; color:#fff; margin-bottom:10px;">${title}</h3><p style="font-size:14px; color:var(--text-muted, #9ca3af); line-height:1.5; margin-bottom:25px; white-space:pre-line;">${message}</p><button onclick="document.getElementById('kesbets-global-popup').style.opacity='0'; setTimeout(()=>document.getElementById('kesbets-global-popup').remove(),300);" style="background:var(--card2, rgba(255,255,255,0.05)); border:1px solid var(--border, rgba(255,255,255,0.1)); color:#fff; padding:12px 20px; border-radius:8px; font-weight:700; font-family:'Inter',sans-serif; font-size:16px; text-transform:uppercase; letter-spacing:1px; cursor:pointer; width:100%; transition:0.2s;" onmouseover="this.style.background='rgba(255,255,255,0.1)'" onmouseout="this.style.background='var(--card2, rgba(255,255,255,0.05))'">Okay</button></div>`;
       document.body.appendChild(overlay); void overlay.offsetWidth; overlay.style.opacity = '1'; overlay.querySelector('div').style.transform = 'scale(1) translateY(0)';
     },
   
     async fetchLiveMatches() {
       try {
         const userCountry = this.state.user ? this.state.user.countryCode : 'GB';
   
         let dbMatches = [];
         try {
           const dbRes = await fetchWithTimeout(`${this.API_URL}/matches`, {}, 6000);
           if (dbRes.ok) dbMatches = await dbRes.json();
         } catch (e) { console.warn("DB Matches timeout/failed:", e.message); }
   
         let apiMatches = [];
         try {
           const apiRes = await fetchWithTimeout(`${this.API_URL}/live-matches?countryCode=${userCountry}`, {}, 8000);
           if (apiRes.ok) apiMatches = await apiRes.json();
         } catch (e) { console.warn("Live matches timeout/failed:", e.message); }
   
         const dbIds = new Set(dbMatches.map(m => String(m.id || m._id)));
         const uniqueApi = apiMatches.filter(m => !dbIds.has(String(m.id || m._id)));
         const rawMatches = [...dbMatches, ...uniqueApi];
   
         if (rawMatches.length > 0) this.state.matches = this.enrichMatchData(rawMatches);
         else this.state.matches = [];
       } catch (error) {
         console.error("Critical failure loading matches", error);
         this.state.matches = [];
       }
     },
   
     enrichMatchData(matches) {
       return matches.map(match => {
         match.id = String(match.id || match._id || Math.random().toString(36).substring(2, 10));
         match.home = match.home || "Home"; match.away = match.away || "Away";
   
         if (match.detailedMarkets && Object.keys(match.detailedMarkets).length > 0) {
           if (match.startTime) {
             const local = this.formatUserDateTime(match.startTime);
             match.date = local.date; match.time = local.time;
           }
           return match;
         }
   
         const sport = match.sport || 'football';
         const safeOdds = Array.isArray(match.odds) ? match.odds : [2.10, 3.10, 2.80];
         const o1 = parseFloat(safeOdds[0]) || 2.10; const oX = safeOdds[1] ? parseFloat(safeOdds[1]) : null; const o2 = parseFloat(safeOdds[2]) || 3.20;
         const t1 = match.home; const t2 = match.away;
   
         let mCount = Math.floor(Math.random() * 40) + 60;
         let markets = { '1X2 Match Winner': { cat: 'main', cols: oX ? 3 : 2, odds: [{ lbl: '1', val: o1, pick: t1 }, ...(oX ? [{ lbl: 'X', val: oX, pick: 'Draw' }] : []), { lbl: '2', val: o2, pick: t2 }] } };
   
         if (oX) {
           markets['Double Chance'] = { cat: 'main', cols: 3, odds: [{ lbl: '1X', val: (o1 * 0.55), pick: `${t1} or Draw` }, { lbl: '12', val: (1.25), pick: 'Any Team to Win' }, { lbl: 'X2', val: (o2 * 0.65), pick: `Draw or ${t2}` }] };
           markets['Draw No Bet'] = { cat: 'main', cols: 2, odds: [{ lbl: t1, val: (o1 * 0.7), pick: `${t1} (DNB)` }, { lbl: t2, val: (o2 * 0.75), pick: `${t2} (DNB)` }] };
         }
   
         if (sport === 'football') {
           markets['Both Teams To Score'] = { cat: 'goals', cols: 2, odds: [{ lbl: 'Yes', val: (1.75 + Math.random() * 0.5), pick: 'BTTS Yes' }, { lbl: 'No', val: (1.80 + Math.random() * 0.5), pick: 'BTTS No' }] };
           [0.5, 1.5, 2.5, 3.5].forEach(val => { markets[`Total Goals (Over/Under ${val})`] = { cat: 'goals', cols: 2, odds: [{ lbl: `Over ${val}`, val: (1.1 + (val * 0.5) + Math.random()), pick: `Over ${val}` }, { lbl: `Under ${val}`, val: (1.1 + ((6 - val) * 0.5) + Math.random()), pick: `Under ${val}` }] }; });
           markets['1st Half Winner'] = { cat: 'half', cols: 3, odds: [{ lbl: '1', val: o1 * 1.2, pick: `${t1} (1H)` }, { lbl: 'X', val: 2.1, pick: 'Draw (1H)' }, { lbl: '2', val: o2 * 1.2, pick: `${t2} (1H)` }] };
           markets['Match Winner & BTTS'] = { cat: 'main', cols: 2, odds: [{ lbl: `${t1} & Yes`, val: o1 * 2.5, pick: `${t1} & BTTS Yes` }, { lbl: `${t1} & No`, val: o1 * 2.1, pick: `${t1} & BTTS No` }, { lbl: `${t2} & Yes`, val: o2 * 2.5, pick: `${t2} & BTTS Yes` }, { lbl: `${t2} & No`, val: o2 * 2.1, pick: `${t2} & BTTS No` }, { lbl: `Draw & Yes`, val: 4.5, pick: `Draw & BTTS Yes` }, { lbl: `Draw & No (0-0)`, val: 8.0, pick: `Draw & BTTS No` }] };
           markets['To Win to Nil'] = { cat: 'main', cols: 2, odds: [{ lbl: `${t1} Yes`, val: o1 * 1.9, pick: `${t1} Win to Nil` }, { lbl: `${t2} Yes`, val: o2 * 1.9, pick: `${t2} Win to Nil` }] };
           markets['Clean Sheet'] = { cat: 'main', cols: 2, odds: [{ lbl: `${t1} Yes`, val: 2.4, pick: `${t1} Clean Sheet` }, { lbl: `${t2} Yes`, val: 3.2, pick: `${t2} Clean Sheet` }] };
           markets['Highest Scoring Half'] = { cat: 'half', cols: 3, odds: [{ lbl: '1st Half', val: 3.1, pick: 'Most Goals 1H' }, { lbl: 'Tie', val: 3.5, pick: 'Equal Goals Halves' }, { lbl: '2nd Half', val: 2.0, pick: 'Most Goals 2H' }] };
           markets['Correct Score'] = { cat: 'main', cols: 3, odds: [{ lbl: '1-0', val: 6.5, pick: '1-0' }, { lbl: '0-0', val: 8.0, pick: '0-0' }, { lbl: '0-1', val: 7.5, pick: '0-1' }, { lbl: '2-0', val: 8.5, pick: '2-0' }, { lbl: '1-1', val: 6.0, pick: '1-1' }, { lbl: '0-2', val: 9.0, pick: '0-2' }, { lbl: '2-1', val: 9.5, pick: '2-1' }, { lbl: '2-2', val: 12.0, pick: '2-2' }, { lbl: '1-2', val: 10.0, pick: '1-2' }, { lbl: '3-0', val: 15.0, pick: '3-0' }, { lbl: '3-3', val: 40.0, pick: '3-3' }, { lbl: '0-3', val: 20.0, pick: '0-3' }, { lbl: '3-1', val: 14.0, pick: '3-1' }, { lbl: 'Any Other', val: 5.0, pick: 'Any Other Score' }, { lbl: '1-3', val: 18.0, pick: '1-3' }] };
           markets['Halftime / Fulltime'] = { cat: 'half', cols: 3, odds: ['1/1', 'X/1', '2/1', '1/X', 'X/X', '2/X', '1/2', 'X/2', '2/2'].map(lbl => ({ lbl, val: (4 + Math.random() * 15), pick: lbl })) };
           markets['Exact Goals'] = { cat: 'goals', cols: 3, odds: ['0 Goals', '1 Goal', '2 Goals', '3 Goals', '4 Goals', '5+ Goals'].map(lbl => ({ lbl, val: (3 + Math.random() * 5), pick: lbl })) };
           markets['First Team to Score'] = { cat: 'goals', cols: 3, odds: [{ lbl: t1, val: 1.8, pick: t1 }, { lbl: 'None', val: 9.0, pick: 'No Goals' }, { lbl: t2, val: 2.1, pick: t2 }] };
           markets['Odd/Even Goals'] = { cat: 'goals', cols: 2, odds: [{ lbl: 'Odd', val: 1.9, pick: 'Odd' }, { lbl: 'Even', val: 1.9, pick: 'Even' }] };
         }
   
         let currentKeys = Object.keys(markets).length;
         const extraProps = ['Penalty Awarded', 'Red Card in Match', 'Own Goal Scored'];
         let propIdx = 0;
         for (let i = currentKeys; i < mCount; i++) {
           let pName = extraProps[propIdx % extraProps.length] + ` (Var ${Math.floor(i / extraProps.length)})`;
           markets[pName] = { cat: 'main', cols: 2, odds: [{ lbl: 'Yes', val: (2.5 + Math.random() * 5), pick: 'Yes' }, { lbl: 'No', val: (1.1 + Math.random() * 0.5), pick: 'No' }] };
           propIdx++;
         }
   
         Object.keys(markets).forEach(k => { if (!markets[k].odds) delete markets[k]; else markets[k].odds.forEach(o => { if (typeof o.val === 'number') o.val = o.val.toFixed(2); }); });
   
         match.detailedMarkets = markets;
         match.marketCount = Object.keys(markets).length;
   
         if (match.startTime) {
           const local = this.formatUserDateTime(match.startTime);
           match.date = local.date;
           match.time = local.time;
         }
   
         if (!match.stats) { match.stats = { possession: [50, 50], shots: [0, 0], shotsOnTarget: [0, 0], corners: [0, 0], fouls: [0, 0], yellowCards: [0, 0], redCards: [0, 0] }; }
         return match;
       });
     },
   
     toggleMobileSearch() {
       const drop = document.getElementById('mobileSearchDrop');
       if (drop) { drop.classList.toggle('hidden'); if (!drop.classList.contains('hidden')) document.getElementById('mobSearchInput').focus(); }
     },
   
     async handleSearch(query) {
       if (!query || query.length < 3) { if (this.state.currentFilter.type === 'search') this.navigate('all', 'all'); return; }
       this.scrollToTop(); this.container.innerHTML = `<div class="loader-wrapper"><div class="spinner-logo"><i class="fa-solid fa-cube fa-spin"></i></div><div style="margin-top:15px; color:var(--text-mid);">Searching databases...</div></div>`;
       try {
         const res = await fetch(`${this.API_URL}/search?q=${query}`);
         const results = await res.json();
         const liveResults = this.state.matches.filter(m => m.home.toLowerCase().includes(query.toLowerCase()) || m.away.toLowerCase().includes(query.toLowerCase()) || m.league.toLowerCase().includes(query.toLowerCase()));
         const combined = this.enrichMatchData([...results, ...liveResults]);
         this.state.currentFilter = { type: 'search', value: query };
         let html = `<div class="section-title"><i class="fa-solid fa-magnifying-glass"></i> Search Results for "${query}"</div>`;
         html += this.generateMatchTable(combined);
         this.container.innerHTML = html;
       } catch (e) { this.container.innerHTML = `<div style="text-align:center; padding:40px; color:var(--red);">Search failed. Please try again.</div>`; }
     },
   
     async openNotifications() {
       const modal = document.getElementById('notifModal');
       if (modal) modal.classList.add('active');
       const list = document.getElementById('notifList');
       if (!this.state.user) { list.innerHTML = '<div style="text-align:center; padding:20px; color:var(--text-mid);">Please log in to view notifications.</div>'; return; }
       list.innerHTML = '<div style="text-align:center; padding:20px; color:var(--text-mid);"><i class="fa-solid fa-spinner fa-spin"></i> Fetching...</div>';
       try {
         const res = await fetch(`${this.API_URL}/user/${this.state.user._id}/notifications`);
         const notifs = await res.json();
         if (notifs.length === 0) { list.innerHTML = '<div style="text-align:center; padding:30px; color:var(--text-mid);"><i class="fa-regular fa-bell-slash fa-2x"></i><br><br>No new notifications.</div>'; return; }
         list.innerHTML = notifs.map(n => `<div style="background:var(--card2); padding:15px; border-radius:8px; border-left: 3px solid ${n.isRead ? 'var(--border)' : 'var(--accent)'}; margin-bottom:10px;"><h4 style="margin:0 0 5px 0; font-size:14px; color:var(--text);">${n.title}</h4><p style="margin:0; font-size:12px; color:var(--text-mid);">${n.message}</p><small style="color:var(--text-dim); font-size:10px; margin-top:8px; display:block;">${new Date(n.date).toLocaleString()}</small></div>`).join('');
       } catch (e) { list.innerHTML = '<div style="text-align:center; padding:20px; color:var(--red);">Failed to load notifications.</div>'; }
     },
   
     closeNotifications() { const modal = document.getElementById('notifModal'); if (modal) modal.classList.remove('active'); },
   
     checkAuth() {
       try {
         const userStr = localStorage.getItem('kesbets_user');
         if (userStr) {
           this.state.user = JSON.parse(userStr);
           if (this.state.user && this.state.user.currency) this.state.currency = this.state.user.currency;
           if (this.state.user && this.state.user.oddsFormat) this.state.oddsFormat = this.state.user.oddsFormat;
         }
       } catch (e) { console.error("Auth parsing failed", e); this.state.user = null; }
       this.initUserTimezone(); this.updateAuthUI();
     },
   
     updateAuthUI() {
       try {
         const authBtnsDesk = document.getElementById('authBtnsDesk'); const userMenuDesk = document.getElementById('userMenuDesk'); const logoutDesk = document.getElementById('logoutDesk'); const logoutMob = document.getElementById('logoutMob'); const deskSearch = document.getElementById('deskSearch'); const authBtnsMob = document.getElementById('authBtnsMob'); const userMenuMob = document.getElementById('userMenuMob'); const drLogin = document.getElementById('drLogin');
         if (this.state.user) {
           if (authBtnsDesk) authBtnsDesk.classList.add('hidden');
           if (userMenuDesk) { userMenuDesk.classList.remove('hidden'); const bal = document.getElementById('userBalDesk'); if (bal) bal.innerHTML = `${this.formatMoney(this.state.user.balance || 0)} <span style="font-size:11px; color:var(--text-mid); font-family:Inter;">${this.state.currency}</span>`; }
           if (deskSearch) deskSearch.classList.remove('hidden'); if (logoutDesk) logoutDesk.classList.remove('hidden'); if (logoutMob) logoutMob.classList.remove('hidden');
           const setCont = document.getElementById('settingsProfileContainer'); const setName = document.getElementById('settingsName'); const setAv = document.getElementById('settingsAvatar');
           if (setCont) setCont.classList.remove('hidden'); if (setName) setName.innerText = this.state.user.name || this.state.user.username || 'Player'; if (setAv) setAv.innerText = (this.state.user.name || this.state.user.username) ? (this.state.user.name || this.state.user.username).charAt(0).toUpperCase() : 'U';
           if (authBtnsMob) authBtnsMob.classList.add('hidden'); if (userMenuMob) userMenuMob.classList.remove('hidden'); if (drLogin) drLogin.classList.add('hidden');
         } else {
           if (authBtnsDesk) authBtnsDesk.classList.remove('hidden'); if (userMenuDesk) userMenuDesk.classList.add('hidden'); if (deskSearch) deskSearch.classList.add('hidden'); if (logoutDesk) logoutDesk.classList.add('hidden'); if (logoutMob) logoutMob.classList.add('hidden');
           const setCont = document.getElementById('settingsProfileContainer'); if (setCont) setCont.classList.add('hidden');
           if (authBtnsMob) authBtnsMob.classList.remove('hidden'); if (userMenuMob) userMenuMob.classList.add('hidden'); if (drLogin) drLogin.classList.remove('hidden');
         }
         document.querySelectorAll('.bsCurDisplay').forEach(el => el.innerText = this.state.currency);
         if (this.oddsFormatBtn) this.oddsFormatBtn.innerText = this.state.oddsFormat === 'decimal' ? 'Decimal' : 'Fractional';
         const oddsFormatBtnMob = document.getElementById('oddsFormatBtnMob'); if (oddsFormatBtnMob) oddsFormatBtnMob.innerText = this.state.oddsFormat === 'decimal' ? 'Decimal' : 'Fractional';
       } catch (e) { }
     },
   
     logout() { this.state.user = null; localStorage.removeItem('kesbets_user'); this.clearBs(); this.updateAuthUI(); this.navigate('all', 'all'); },
     formatMoney(amount) { return Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); },
     downloadApp() { window.location.href = 'https://median.co/share/yezkybm#apk'; },
     supportContact() { window.open('https://t.me/kesbetssupport', '_blank'); },
     openSettings() { if (this.settingsModal) this.settingsModal.classList.add('active'); },
     closeSettings() { if (this.settingsModal) this.settingsModal.classList.remove('active'); },
   
     toggleOddsFormat() {
       this.state.oddsFormat = this.state.oddsFormat === 'decimal' ? 'fraction' : 'decimal';
       if (this.state.user) { this.state.user.oddsFormat = this.state.oddsFormat; localStorage.setItem('kesbets_user', JSON.stringify(this.state.user)); }
       if (this.oddsFormatBtn) this.oddsFormatBtn.innerText = this.state.oddsFormat === 'decimal' ? 'Decimal' : 'Fractional';
       const oddsFormatBtnMob = document.getElementById('oddsFormatBtnMob'); if (oddsFormatBtnMob) oddsFormatBtnMob.innerText = this.state.oddsFormat === 'decimal' ? 'Decimal' : 'Fractional';
       if (this.state.currentMatch) this.viewMatch(this.state.currentMatch.id); else this.navigate(this.state.currentFilter.type, this.state.currentFilter.value);
       this.renderBetslip();
     },
   
     formatOdd(decimalVal) {
       if (!decimalVal) return '-';
       if (this.state.oddsFormat === 'fraction') {
         let num = Math.round((decimalVal - 1) * 100); let den = 100; const gcd = (a, b) => b ? gcd(b, a % b) : a; let divisor = gcd(num, den);
         if (divisor === 1 && num > 100) return `${Math.round(decimalVal - 1)}/1`; return `${num / divisor}/${den / divisor}`;
       }
       return parseFloat(decimalVal).toFixed(2);
     },
   
     initTheme() { const savedTheme = localStorage.getItem('kesbets_theme') || 'dark'; this.setTheme(savedTheme); },
     toggleTheme() { const newTheme = this.state.theme === 'dark' ? 'light' : 'dark'; this.setTheme(newTheme); },
     setTheme(theme) { this.state.theme = theme; localStorage.setItem('kesbets_theme', theme); if (theme === 'dark') document.body.classList.remove('light-mode'); else document.body.classList.add('light-mode'); },
     toggleDrawer() { this.drawer.classList.toggle('active'); this.drawerOverlay.classList.toggle('active'); document.body.style.overflow = this.drawer.classList.contains('active') ? 'hidden' : ''; },
     openMobBs() { const dr = document.getElementById('mobBsDr'); const ov = document.getElementById('mobBsOv'); if (dr) dr.style.transform = 'translateY(0)'; if (ov) ov.classList.add('active'); document.body.style.overflow = 'hidden'; },
     closeMobBs() { const dr = document.getElementById('mobBsDr'); const ov = document.getElementById('mobBsOv'); if (dr) dr.style.transform = 'translateY(100%)'; if (ov) ov.classList.remove('active'); document.body.style.overflow = ''; },
     scrollToTop() { window.scrollTo({ top: 0, behavior: 'smooth' }); if (this.container) this.container.scrollTop = 0; },
   
     botNavClick(route, clickedEl) {
       document.querySelectorAll('.mn-item').forEach(el => el.classList.remove('active')); if (clickedEl) clickedEl.classList.add('active');
       if (route === 'live') { this.navigate('filter', 'live', null); } else if (route === 'home') { this.navigate('all', 'all', null); } else if (route === 'mybets' || route === 'profile') { this.loadSecurePage(route); }
     },
   
     loadSecurePage(pageRoute) {
       if (!this.state.user) { window.location.href = 'auth.html'; } else { this.state.currentMatch = null; this.loadPage(pageRoute); }
     },
   
     viewMatch(matchId) {
       matchId = String(matchId);
       const selected = this.state.matches.find(m => String(m.id) === matchId);
       if (selected) {
         this.state.currentMatch = selected;
         this.state.currentMarketTab = 'all';
         this.state.currentMatchView = 'markets';
         this.scrollToTop();
         this.container.innerHTML = `<div class="loader-wrapper"><div class="spinner-logo"><i class="fa-solid fa-cube"></i></div></div>`;
         setTimeout(() => { this.container.innerHTML = this.generateFallbackMatchView(); }, 100);
       }
     },
   
     async loadPage(pageRoute, clickedEl = null, groupSelector = null) {
       if (clickedEl && groupSelector) { document.querySelectorAll(groupSelector).forEach(el => el.classList.remove('active')); clickedEl.classList.add('active'); }
       this.scrollToTop(); this.container.innerHTML = `<div class="loader-wrapper"><div class="spinner-logo"><i class="fa-solid fa-cube fa-spin"></i></div></div>`;
       try {
         const response = await fetch(`${pageRoute}.html`); if (!response.ok) throw new Error('File not found');
         const html = await response.text(); this.container.innerHTML = html;
       } catch (error) {
         setTimeout(() => {
           if (pageRoute === 'match') { this.container.innerHTML = this.generateFallbackMatchView(); } else if (['aviator', 'jackpot', 'casino', 'virtuals', 'crash', 'slots', 'goalscorer'].includes(pageRoute)) {
             this.container.innerHTML = this.generatePlaceholderUI();
             setTimeout(() => {
               const icon = document.getElementById('ph-icon'); if (!icon) return;
               icon.className = 'fa-solid fa-triangle-exclamation'; const box = document.getElementById('ph-icon-box'); box.style.color = 'var(--gold2, #f3d146)'; box.style.borderColor = 'rgba(245,158,11,0.3)'; box.style.background = 'rgba(245,158,11,0.05)'; box.style.boxShadow = '0 0 20px rgba(245,158,11,0.15)'; document.getElementById('ph-title').innerText = 'Game Unavailable'; document.getElementById('ph-desc').innerText = 'Unable to establish a connection. This game module is currently under maintenance or experiencing high traffic.'; document.getElementById('ph-btn').style.display = 'flex'; document.getElementById('ph-btn').style.animation = 'fadeIn 0.4s ease';
             }, 3500);
           } else { this.state.currentFilter = { type: 'all', value: 'all' }; this.container.innerHTML = this.generateFallbackHome(); this.initCarousels(); }
         }, 200);
       }
     },
   
     navigate(type, value, clickedEl = null, groupSelector = null) {
       if (clickedEl && groupSelector) { document.querySelectorAll(groupSelector).forEach(el => el.classList.remove('active')); clickedEl.classList.add('active'); }
       this.scrollToTop(); this.state.currentFilter = { type: type, value: value }; this.state.currentMatch = null;
       this.container.innerHTML = `<div class="loader-wrapper"><div class="spinner-logo"><i class="fa-solid fa-cube fa-spin"></i></div></div>`;
       setTimeout(() => { this.container.innerHTML = this.generateFallbackHome(); this.initCarousels(); }, 200);
     },
   
     generatePlaceholderUI() {
       return `<div style="display:flex; justify-content:center; align-items:center; padding: 60px 20px; width:100%; box-sizing:border-box; animation: fadeIn 0.4s ease; min-height: 60vh;"><div style="background:var(--panel, #191509); border:1px solid var(--border, rgba(255,255,255,0.1)); border-radius:16px; padding:40px; max-width:400px; width:100%; text-align:center; box-shadow:0 10px 30px rgba(0,0,0,0.3);"><div id="ph-icon-box" style="width:80px; height:80px; border-radius:50%; background:rgba(243,209,70,0.05); border:2px solid rgba(243,209,70,0.3); color:var(--accent, #f3d146); font-size:36px; display:flex; align-items:center; justify-content:center; margin:0 auto 20px; box-shadow:0 0 20px rgba(243,209,70,0.15); transition: 0.3s ease;"><i id="ph-icon" class="fa-solid fa-circle-notch fa-spin"></i></div><h2 id="ph-title" style="font-family:'Inter', sans-serif; font-size:28px; font-weight:800; color:var(--text, #fff); margin-bottom:10px; transition: 0.3s ease;">Loading Game...</h2><p id="ph-desc" style="font-size:14px; color:var(--text-mid, #9ca3af); line-height:1.5; margin-bottom:25px; transition: 0.3s ease;">Connecting to secure gaming servers. Please wait a moment while we fetch the assets.</p><button id="ph-btn" style="background:var(--card2, rgba(255,255,255,0.05)); color:var(--text, #fff); border:1px solid var(--border, rgba(255,255,255,0.1)); padding:12px 24px; border-radius:8px; font-family:'Inter',sans-serif; font-size:16px; font-weight:700; text-transform:uppercase; letter-spacing:1px; cursor:pointer; transition:all 0.2s; width:100%; display:none; align-items:center; justify-content:center; gap:8px;" onclick="app.botNavClick('home', null); app.navigate('all', 'all');"><i class="fa-solid fa-arrow-left"></i> Return to Lobby</button></div></div>`;
     },
   
     generateFallbackHome() {
       let html = '';
   
       const allSports = [
         { id: 'football', n: 'Football', i: 'fa-regular fa-futbol', c: '#f3d146' }, { id: 'basketball', n: 'Basketball', i: 'fa-solid fa-basketball', c: '#f3d146' }, { id: 'tennis', n: 'Tennis', i: 'fa-solid fa-baseball', c: '#f3d146' }, { id: 'cricket', n: 'Cricket', i: 'fa-solid fa-circle-dot', c: '#ef4444' }, { id: 'icehockey', n: 'Ice Hockey', i: 'fa-solid fa-hockey-puck', c: '#06b6d4' }, { id: 'volleyball', n: 'Volleyball', i: 'fa-solid fa-volleyball', c: '#8b5cf6' }, { id: 'baseball', n: 'Baseball', i: 'fa-solid fa-baseball-bat-ball', c: '#f43f5e' }, { id: 'rugby', n: 'Rugby', i: 'fa-solid fa-football', c: '#d946ef' }, { id: 'mma', n: 'MMA', i: 'fa-solid fa-hand-fist', c: '#64748b' }, { id: 'boxing', n: 'Boxing', i: 'fa-solid fa-mitten', c: '#f3d146' }, { id: 'snooker', n: 'Snooker', i: 'fa-solid fa-bowling-ball', c: '#f3d146' }, { id: 'golf', n: 'Golf', i: 'fa-solid fa-golf-ball-tee', c: '#22c55e' }, { id: 'darts', n: 'Darts', i: 'fa-solid fa-bullseye', c: '#ef4444' }, { id: 'futsal', n: 'Futsal', i: 'fa-solid fa-futbol', c: '#f3d146' }, { id: 'tabletennis', n: 'Table Tennis', i: 'fa-solid fa-table-tennis-paddle-ball', c: '#f97316' }, { id: 'badminton', n: 'Badminton', i: 'fa-solid fa-shuttlecock', c: '#a855f7' }
       ];
   
       html += `<div class="scroll-x" style="padding: 5px 0 15px 0; margin-bottom: 10px;">`;
       allSports.forEach(s => { const isActive = this.state.currentFilter.value === s.id; const activeStyle = isActive ? `border-color: var(--accent); background: var(--card2); transform: translateY(-3px);` : ``; html += `<div class="colorful-sport-cat" style="${activeStyle}" onclick="app.navigate('sport', '${s.id}')"><div class="sc-icon-wrap" style="background: ${s.c};"><i class="${s.i}"></i></div><span>${s.n}</span></div>`; });
       html += `</div>`;
   
       const promoImages = ['promo5.png', 'promo6.png', 'promo2.png', 'promo9.png', 'promo3.png', 'promo8.png', 'promo4.png', 'promo7.png', 'promo1.png', 'promo10.png'];
       html += `<div class="promo-slider-container" style="border-radius:var(--radius-lg); overflow:hidden; position:relative; height:140px; margin-bottom:20px; border:1px solid var(--border); background:var(--card);"><div id="promoTrack" style="display:flex; overflow-x:auto; scroll-snap-type: x mandatory; scroll-behavior: smooth; height:100%; width:100%; scrollbar-width: none; overflow-y: hidden;">`;
       promoImages.forEach((img) => { html += `<div class="promo-slide" style="min-width:100%; height:100%; position:relative; scroll-snap-align:start; cursor:pointer;" onclick="window.location.href='auth.html'"><div style="position:absolute; inset:0; background:linear-gradient(to right, rgba(0,0,0,0.8), transparent); z-index:1;"></div><img src="${img}" style="position:absolute; inset:0; width:100%; height:100%; object-fit:cover;" onerror="this.src='https://images.unsplash.com/photo-1540747913346-19e32dc3e97e?q=80&w=1200'"></div>`; });
       html += `</div><div class="promo-dots" id="promoDots" style="position:absolute; bottom:10px; left:50%; transform:translateX(-50%); display:flex; gap:6px; z-index:10;">${promoImages.map((_, i) => `<div class="promo-dot ${i === 0 ? 'active' : ''}" style="width:8px;height:8px;border-radius:50%;background:rgba(255,255,255,0.4);transition:0.3s;"></div>`).join('')}</div></div>`;
   
       const popGames = [{ name: 'Aviator', img: 'aviator.png', link: "app.loadSecurePage('aviator')" }, { name: 'Jackpot', img: 'jackpot.png', link: "app.loadSecurePage('jackpot')" }, { name: 'Casino', img: 'casino.png', link: "app.loadSecurePage('casino')" }, { name: 'Virtuals', img: 'virtual.png', link: "app.loadSecurePage('virtuals')" }, { name: 'Crash', img: 'crash.png', link: "app.loadSecurePage('crash')" }, { name: 'Lucky Slots', img: 'lucky.png', link: "app.loadSecurePage('slots')" }, { name: 'Goal Scorer', img: 'goal.png', link: "app.loadSecurePage('goalscorer')" }];
       html += `<div class="section-title" style="font-size:16px; margin-top:20px;"><i class="fa-solid fa-fire text-yellow"></i> Popular Games</div><div class="scroll-x" style="padding-bottom:15px; margin-bottom:10px;">`;
       popGames.forEach(g => { html += `<div class="pop-game-card" onclick="${g.link}"><img src="${g.img}" class="pg-img" onerror="this.outerHTML='<div class=\\'pg-icon-box\\'><i class=\\'fa-solid fa-gamepad\\'></i></div>'"><div class="pg-lbl">${g.name}</div></div>`; });
       html += `</div>`;
   
       html += `<div class="section-title" style="font-size:16px; margin-top:20px;"><i class="fa-solid fa-bolt text-yellow"></i> Featured Matches</div><div class="scroll-x" id="featuredTrack" style="padding-bottom:15px; margin-bottom:20px; scroll-snap-type: x mandatory; scroll-behavior: smooth;">`;
   
       const shuffledMatches = [...this.state.matches].sort(() => 0.5 - Math.random());
       const featMatches = shuffledMatches.slice(0, 8);
   
       featMatches.forEach(m => {
         const isLiveFeat = m.isLive || m.status === 'live' || m.status === 'completed';
         const oddX = m.odds[1] ? `
                  <div class="promo-odd ${!isLiveFeat && this.isOddSelected(m.id, 'X') ? 'selected' : ''} ${isLiveFeat ? 'live-locked' : ''}" 
                       ${isLiveFeat ? '' : `onclick="app.toggleOdd('${m.id}', 'X', ${m.odds[1]}, 'Draw', '${m.home} v ${m.away}', this)"`}>
                       <div class="pl">${isLiveFeat ? '<i class=\'fa-solid fa-lock\'></i>' : 'Draw'}</div>
                       <div class="pv">${isLiveFeat ? '<i class=\'fa-solid fa-lock\'></i>' : this.formatOdd(m.odds[1])}</div>
                  </div>` : '';
         html += `
                 <div class="promo-match ${isLiveFeat ? 'promo-live' : ''}" style="scroll-snap-align: center;">
                   <div class="promo-label"><i class="fa-solid fa-star"></i> ${isLiveFeat ? '<span class="live-pulse" style="display:inline-block;width:6px;height:6px;background:var(--red);border-radius:50%;margin-right:4px;animation:pulse-red 1.5s infinite;"></span>LIVE' : 'FEATURED'} Â· ${m.league}</div>
                   <div class="promo-teams" onclick="app.viewMatch('${m.id}')" style="cursor:pointer;">${m.home} vs ${m.away}</div>
                   <div class="promo-odds">
                     <div class="promo-odd ${!isLiveFeat && this.isOddSelected(m.id, '1') ? 'selected' : ''} ${isLiveFeat ? 'live-locked' : ''}" 
                          ${isLiveFeat ? '' : `onclick="app.toggleOdd('${m.id}', '1', ${m.odds[0]}, '${m.home}', '${m.home} v ${m.away}', this)"`}>
                          <div class="pl">${isLiveFeat ? '<i class=\'fa-solid fa-lock\'></i>' : m.home.substring(0, 6)}</div>
                          <div class="pv">${isLiveFeat ? '<i class=\'fa-solid fa-lock\'></i>' : this.formatOdd(m.odds[0])}</div>
                     </div>
                     ${oddX}
                     <div class="promo-odd ${!isLiveFeat && this.isOddSelected(m.id, '2') ? 'selected' : ''} ${isLiveFeat ? 'live-locked' : ''}" 
                          ${isLiveFeat ? '' : `onclick="app.toggleOdd('${m.id}', '2', ${m.odds[2]}, '${m.away}', '${m.home} v ${m.away}', this)"`}>
                          <div class="pl">${isLiveFeat ? '<i class=\'fa-solid fa-lock\'></i>' : m.away.substring(0, 6)}</div>
                          <div class="pv">${isLiveFeat ? '<i class=\'fa-solid fa-lock\'></i>' : this.formatOdd(m.odds[2])}</div>
                     </div>
                   </div>
                 </div>
               `;
       });
       html += `</div>`;
   
       const isLive = this.state.currentFilter.value === 'live'; const isHigh = this.state.currentFilter.type === 'all'; const isTime = this.state.currentFilter.type === 'time'; const timeLabel = isTime ? this.state.currentFilter.value : 'Today';
   
       html += `
               <div class="sp-tabs" style="margin-bottom:15px; overflow:visible;">
                 <button class="sp-tab ${isHigh ? 'active' : ''}" onclick="app.navigate('all', 'all')"><i class="fa-solid fa-layer-group"></i> All</button>
                 <button class="sp-tab ${isLive ? 'active' : ''}" onclick="app.navigate('filter', 'live')"><span class="live-badge">LIVE</span> Live</button>
                 <div class="sp-dropdown"><button class="sp-tab ${isTime ? 'active' : ''}"><i class="fa-regular fa-clock"></i> ${timeLabel} <i class="fa-solid fa-chevron-down" style="font-size:10px; margin-left:4px;"></i></button><div class="sp-drop-content"><button class="sp-drop-item" onclick="app.navigate('time', 'Today')">Today</button><button class="sp-drop-item" onclick="app.navigate('time', 'Tomorrow')">Tomorrow</button><button class="sp-drop-item" onclick="app.navigate('time', '3 Hours')">Next 3 Hours</button><button class="sp-drop-item" onclick="app.navigate('time', '6 Hours')">Next 6 Hours</button></div></div>
               </div>
             `;
   
       let filteredMatches = this.state.matches;
       if (this.state.currentFilter.type === 'sport') { filteredMatches = this.state.matches.filter(m => m.sport === this.state.currentFilter.value); }
       else if (this.state.currentFilter.type === 'league') { filteredMatches = this.state.matches.filter(m => m.league === this.state.currentFilter.value); }
       else if (this.state.currentFilter.type === 'filter' && this.state.currentFilter.value === 'live') { filteredMatches = this.state.matches.filter(m => m.isLive || m.status === 'live'); }
       else if (this.state.currentFilter.type === 'time') {
         const val = this.state.currentFilter.value;
         if (val === 'Today') { filteredMatches = this.state.matches.filter(m => m.date === 'Today' || m.date === new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })); }
         else if (val === 'Tomorrow') { filteredMatches = this.state.matches.filter(m => m.date === 'Tomorrow'); }
         else if (val === '3 Hours') filteredMatches = this.state.matches.slice(0, 15);
         else if (val === '6 Hours') filteredMatches = this.state.matches.slice(0, 25);
       } else { filteredMatches = this.state.matches.slice(0, 50); }
   
       let titleStr = "Matches";
       if (this.state.currentFilter.type === 'sport') titleStr = this.state.currentFilter.value.toUpperCase();
       if (this.state.currentFilter.type === 'league') titleStr = this.state.currentFilter.value.toUpperCase();
   
       html += `<div class="section-title"><i class="fa-solid fa-list text-blue"></i> ${titleStr}</div>`;
       html += this.generateMatchTable(filteredMatches);
       html += this.generateFooter();
   
       setTimeout(() => { this.initCarousels(); }, 50);
       return html;
     },
   
     /* Ã¢â€â‚¬Ã¢â€â‚¬ MATCH TABLE GENERATOR Ã¢â€â‚¬Ã¢â€â‚¬ */
     generateMatchTable(matchesArray) {
       if (!matchesArray || matchesArray.length === 0) {
         return `<div style="padding:40px; text-align:center; color:var(--text-dim); background:var(--card); border-radius:12px; margin-bottom:20px; border:1px dashed var(--border);"><i class="fa-solid fa-futbol" style="font-size:30px; margin-bottom:10px; color:var(--accent);"></i><br>No events match your filter.</div>`;
       }
   
       const grouped = matchesArray.reduce((acc, m) => {
         const regionName = m.region && m.region !== 'undefined' ? m.region : 'International';
         const leagueName = m.league || 'League';
         const key = `${regionName} 
 ${leagueName}`;
         acc[key] = acc[key] || [];
         acc[key].push(m);
         return acc;
       }, {});
   
       let html = ``;
       for (const [league, games] of Object.entries(grouped)) {
         html += `
                 <div class="league-header open">
                   <span class="league-flag"><img src="https://flagcdn.com/w20/${games[0].country}.png" style="width:16px;"></span>
                   <span class="league-name" style="white-space:pre-line;">${league}</span>
                   <span class="league-count">${games.length}</span>
                   <i class="fa-solid fa-chevron-down league-chevron"></i>
                 </div>
                 <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px;">
               `;
   
         games.forEach(m => {
           const isLiveMatch = m.isLive || m.status === 'live' || m.status === 'completed';
   
           const oddX = m.odds[1]
             ? `
                      <div class="odd-btn ${!isLiveMatch && this.isOddSelected(m.id, 'X') ? 'selected' : ''} ${isLiveMatch ? 'live-locked' : ''}" 
                           ${isLiveMatch ? '' : `onclick="app.toggleOdd('${m.id}', 'X', ${m.odds[1]}, 'Draw', '${m.home} v ${m.away}', this)"`}>
                           <span class="odd-label">X</span>
                           <span class="odd-val">${isLiveMatch ? '<i class=\'fa-solid fa-lock\'></i>' : this.formatOdd(m.odds[1])}</span>
                      </div>
                     `
             : `<div class="odd-btn" style="opacity:0.2;cursor:not-allowed;"><span class="odd-label">X</span><span class="odd-val">-</span></div>`;
   
           const timeClass = isLiveMatch ? 'live' : '';
           const livePulse = (m.isLive || m.status === 'live') && m.status !== 'completed' ? `<span class="live-pulse" style="display:inline-block;width:8px;height:8px;background:var(--red);border-radius:50%;margin-right:6px;animation:pulse-red 1.5s infinite;"></span>` : '';
   
           let liveTimeDisplay = '';
           if (m.status === 'completed') {
             liveTimeDisplay = 'FT';
           } else {
             liveTimeDisplay = m.time || (Math.floor(this.getMatchProgress(m)) + "'");
           }
           
           const timeHtml = isLiveMatch ? `<span class="live-badge" id="time-${m.id}">${livePulse}${m.status === 'completed' ? 'FT' : ('LIVE ' + liveTimeDisplay)}</span>` : `${m.date}<br>${m.time}`;
           const scoreH = isLiveMatch && m.score ? `<span class="text-blue" id="score-h-${m.id}">${m.score.split('-')[0]}</span>` : '';
           const scoreA = isLiveMatch && m.score ? `<span class="text-blue" id="score-a-${m.id}">${m.score.split('-')[1]}</span>` : '';
           
           const liveLockOverlay = isLiveMatch ? `<div class="live-lock-banner"><i class="fa-solid fa-lock"></i> ${m.status === 'completed' ? 'MATCH FINISHED' : 'LIVE â€” BETTING CLOSED'}</div>` : '';
   
           html += `
                   <div class="match-card ${isLiveMatch ? 'match-live-active' : ''}">
                     <div class="match-date-row ${timeClass}" style="padding: 10px 14px 0;">
                       <span>${timeHtml}</span>
                       <i class="fa-regular fa-star"></i>
                     </div>
                     <div class="match-body" style="padding-top:5px;">
                       <div class="match-teams" onclick="app.viewMatch('${m.id}')">
                         <div class="team-row"><div class="team-shield"><i class="fa-solid fa-shield-halved"></i></div><span class="team-name">${m.home}</span> <span style="margin-left:auto;">${scoreH}</span></div>
                         <div class="team-row"><div class="team-shield"><i class="fa-solid fa-shield-halved"></i></div><span class="team-name">${m.away}</span> <span style="margin-left:auto;">${scoreA}</span></div>
                       </div>
                       ${liveLockOverlay}
                       <div class="odds-row cols-3">
                         <div class="odd-btn ${!isLiveMatch && this.isOddSelected(m.id, '1') ? 'selected' : ''} ${isLiveMatch ? 'live-locked' : ''}" 
                              ${isLiveMatch ? '' : `onclick="app.toggleOdd('${m.id}', '1', ${m.odds[0]}, '${m.home}', '${m.home} v ${m.away}', this)"`}>
                              <span class="odd-label">1</span>
                              <span class="odd-val">${isLiveMatch ? '<i class=\'fa-solid fa-lock\'></i>' : this.formatOdd(m.odds[0])}</span>
                         </div>
                         ${oddX}
                         <div class="odd-btn ${!isLiveMatch && this.isOddSelected(m.id, '2') ? 'selected' : ''} ${isLiveMatch ? 'live-locked' : ''}" 
                              ${isLiveMatch ? '' : `onclick="app.toggleOdd('${m.id}', '2', ${m.odds[2]}, '${m.away}', '${m.home} v ${m.away}', this)"`}>
                              <span class="odd-label">2</span>
                              <span class="odd-val">${isLiveMatch ? '<i class=\'fa-solid fa-lock\'></i>' : this.formatOdd(m.odds[2])}</span>
                         </div>
                       </div>
                     </div>
                     <div class="match-more" onclick="app.viewMatch('${m.id}')">
                       <a href="#" onclick="event.preventDefault();">+${m.marketCount} Markets <i class="fa-solid fa-chevron-right" style="font-size:9px"></i></a>
                     </div>
                   </div>
                 `;
         });
         html += `</div>`;
       }
       return html;
     },
   
     toggleMatchView(viewType) {
       this.state.currentMatchView = viewType;
       if (this.state.currentMatch) {
         this.container.innerHTML = this.generateFallbackMatchView();
       }
     },
   
     /* Ã¢â€â‚¬Ã¢â€â‚¬ FULL MATCH DETAILS FALLBACK COMPONENT Ã¢â€â‚¬Ã¢â€â‚¬ */
     generateFallbackMatchView() {
       const match = this.state.currentMatch || this.state.matches[0];
       if (!match) return `<div style="padding:40px; text-align:center;">Match data unavailable.</div>`;
       const matchStr = `${match.home} v ${match.away}`;
   
       const isLiveNow = match.isLive || match.status === 'live' || match.status === 'completed';
       const viewMode = this.state.currentMatchView || 'markets';
   
       const scoreHTML = (isLiveNow && match.score)
         ? `<span id="live-match-score" style="color:var(--text);">${match.score.split('-')[0]}</span><span style="color:var(--text-dim); font-size:24px; margin:0 10px;">-</span><span style="color:var(--text);">${match.score.split('-')[1]}</span>`
         : `<span style="color:var(--text-mid); font-size:20px;">V</span><span style="color:var(--text-mid); font-size:20px; margin:0 5px;">S</span>`;
   
       const liveTime = match.time ? match.time : (Math.floor(this.getMatchProgress(match)) + "'");
       const liveBadge = isLiveNow
         ? `<span id="match-view-time" style="background:var(--red); color:#fff; font-size:11px; font-weight:800; padding:4px 10px; border-radius:4px; letter-spacing:0.5px; box-shadow: 0 0 10px rgba(239,68,68,0.4); animation: pulse-red 1.5s infinite;">${match.status === 'completed' ? 'FULL TIME' : 'LIVE ' + liveTime}</span>`
         : `<span style="color:var(--text); font-weight:700; font-size:12px; background:rgba(0,0,0,0.5); padding:4px 10px; border-radius:4px;">${match.date || 'Today'} â€¢ ${match.time || '20:00'}</span>`;
   
       const statsBtnLabel = viewMode === 'stats' ? '<i class="fa-solid fa-list"></i> View Markets' : '<i class="fa-solid fa-chart-simple"></i> Match Stats';
       const statsBtnAction = viewMode === 'stats' ? 'markets' : 'stats';
   
       const stats = match.stats || { possession: [50, 50], shots: [0, 0], shotsOnTarget: [0, 0], corners: [0, 0], fouls: [0, 0], yellowCards: [0, 0], redCards: [0, 0] };
   
       const statBar = (val1, val2, color) => {
         const total = val1 + val2 || 1;
         const pct1 = Math.round((val1 / total) * 100);
         return `
                  <div style="display:flex; align-items:center; gap:8px; margin-bottom:6px;">
                     <span style="font-family:'Inter'; font-weight:700; font-size:13px; color:var(--text); min-width:24px; text-align:right;">${val1}</span>
                     <div style="flex:1; height:6px; background:rgba(255,255,255,0.1); border-radius:3px; overflow:hidden;">
                         <div style="width:${pct1}%; height:100%; background:${color}; border-radius:3px; transition:width 0.5s ease;"></div>
                     </div>
                     <span style="font-family:'Inter'; font-weight:700; font-size:13px; color:var(--text); min-width:24px;">${val2}</span>
                  </div>`;
       };
   
       const statsPanel = `
                 <div style="background:var(--card); border:1px solid var(--border); border-radius:var(--radius-lg); padding:15px; margin-bottom:15px;">
                     <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
                         <span style="font-size:12px; font-weight:800; color:var(--text-mid); text-transform:uppercase;">Match Stats</span>
                         ${isLiveNow ? `<span style="font-size:11px; color:var(--red); animation:pulse-red 1.5s infinite;"><i class="fa-solid fa-circle" style="font-size:6px; margin-right:4px;"></i>Live</span>` : ''}
                     </div>
                     <div style="display:flex; justify-content:space-between; margin-bottom:8px; font-size:11px; color:var(--text-dim);">
                         <span>${match.home}</span><span>${match.away}</span>
                     </div>
                     ${statBar(stats.possession[0], stats.possession[1], 'var(--accent)')}
                     <div style="text-align:center; font-size:10px; color:var(--text-dim); margin-bottom:8px;">Possession %</div>
                     ${statBar(stats.shots[0], stats.shots[1], '#f3d146')}
                     <div style="text-align:center; font-size:10px; color:var(--text-dim); margin-bottom:8px;">Shots</div>
                     ${statBar(stats.corners[0], stats.corners[1], '#f3d146')}
                     <div style="text-align:center; font-size:10px; color:var(--text-dim); margin-bottom:8px;">Corners</div>
                     <div style="display:flex; justify-content:space-between; margin-top:10px; padding-top:10px; border-top:1px solid var(--border);">
                         <div style="text-align:center; flex:1;">
                             <div style="font-size:16px; font-weight:800; color:var(--gold2);">${stats.yellowCards[0]}</div>
                             <div style="font-size:10px; color:var(--text-dim);">Yellows</div>
                         </div>
                         <div style="text-align:center; flex:1;">
                             <div style="font-size:16px; font-weight:800; color:var(--red);">${stats.redCards[0]}</div>
                             <div style="font-size:10px; color:var(--text-dim);">Reds</div>
                         </div>
                         <div style="text-align:center; flex:1;">
                             <div style="font-size:16px; font-weight:800; color:var(--text);">${stats.fouls[0]}</div>
                             <div style="font-size:10px; color:var(--text-dim);">Fouls</div>
                         </div>
                         <div style="width:1px; background:var(--border);"></div>
                         <div style="text-align:center; flex:1;">
                             <div style="font-size:16px; font-weight:800; color:var(--gold2);">${stats.yellowCards[1]}</div>
                             <div style="font-size:10px; color:var(--text-dim);">Yellows</div>
                         </div>
                         <div style="text-align:center; flex:1;">
                             <div style="font-size:16px; font-weight:800; color:var(--red);">${stats.redCards[1]}</div>
                             <div style="font-size:10px; color:var(--text-dim);">Reds</div>
                         </div>
                         <div style="text-align:center; flex:1;">
                             <div style="font-size:16px; font-weight:800; color:var(--text);">${stats.fouls[1]}</div>
                             <div style="font-size:10px; color:var(--text-dim);">Fouls</div>
                         </div>
                     </div>
                 </div>
             `;
   
       let html = `
               <div style="cursor:pointer; color:var(--text-mid); font-weight:600; margin-bottom:15px; display:flex; align-items:center; gap:8px; font-size:14px; transition:0.2s;" onclick="app.navigate('all','all')" onmouseover="this.style.color='var(--text)'" onmouseout="this.style.color='var(--text-mid)'">
                 <i class="fa-solid fa-arrow-left"></i> Back to Matches
               </div>
         
               <div style="background: linear-gradient(to right, rgba(30,25,12,0.95), rgba(45,37,17,0.95)); border: 1px solid rgba(243,209,70,.3); border-radius: var(--radius-lg); padding: 25px; margin-bottom: 15px; position: relative; overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,0.3);">
                 <div style="position:relative; z-index:1;">
                   <div style="font-size:12px; font-weight:800; color:var(--text-mid); margin-bottom:20px; text-transform:uppercase; letter-spacing:1px; display:flex; justify-content:space-between; align-items:center;">
                     <span style="display:flex; align-items:center; gap:8px; color:var(--text);"><img src="https://flagcdn.com/w20/${match.country}.png" style="width:16px; border-radius:2px;"> ${match.league}</span>
                     <i class="fa-regular fa-star" style="color:var(--accent2); font-size:16px; cursor:pointer;"></i>
                   </div>
                   
                   <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:25px;">
                     <div style="display:flex; flex-direction:column; align-items:center; gap:10px; flex:1;">
                       <div style="width:50px; height:50px; background:var(--card2); border:1px solid var(--border); border-radius:12px; display:flex; align-items:center; justify-content:center; color:var(--text-mid); font-size:24px;"><i class="fa-solid fa-shield-halved"></i></div>
                       <div style="font-family:'Inter',sans-serif; font-size:20px; font-weight:800; color:#fff; text-align:center;">${match.home}</div>
                     </div>
                     
                     <div style="display:flex; align-items:center; justify-content:center; background: rgba(18,15,5,0.7); border: 1px solid var(--border2); padding: 10px 20px; border-radius: 12px; font-family: 'Inter', sans-serif; font-size: 32px; font-weight: 900; color: var(--accent2); margin: 0 10px; box-shadow: inset 0 0 15px rgba(0,0,0,0.5); min-width:100px;">
                       ${scoreHTML}
                     </div>
                     
                     <div style="display:flex; flex-direction:column; align-items:center; gap:10px; flex:1;">
                       <div style="width:50px; height:50px; background:var(--card2); border:1px solid var(--border); border-radius:12px; display:flex; align-items:center; justify-content:center; color:var(--text-mid); font-size:24px;"><i class="fa-solid fa-shield-halved"></i></div>
                       <div style="font-family:'Inter',sans-serif; font-size:20px; font-weight:800; color:#fff; text-align:center;">${match.away}</div>
                     </div>
                   </div>
                   
                   <div style="display:flex; align-items:center; justify-content:center; gap:20px; font-size:12px; font-weight:600; color:var(--text); background:rgba(0,0,0,0.3); padding:10px; border-radius:8px; border:1px solid rgba(255,255,255,0.05);">
                     ${liveBadge}
                     <span onclick="app.toggleMatchView('${statsBtnAction}')" style="display:flex; align-items:center; gap:5px; color:var(--accent2); cursor:pointer; background:rgba(255,255,255,0.1); padding:4px 10px; border-radius:4px;">${statsBtnLabel}</span>
                   </div>
                 </div>
               </div>
             `;
   
       if (viewMode === 'stats') {
         html += statsPanel;
         if (!isLiveNow && match.status !== 'completed') {
           html += this.generatePreMatchStats(match);
         }
         return html;
       }
   
       html += `
               <div class="scroll-x" style="margin-bottom:15px; border-bottom: 1px solid var(--border); padding-bottom: 10px;">
                 <button class="sp-tab ${this.state.currentMarketTab === 'all' ? 'active' : ''} market-tab" onclick="app.filterMarkets('all', this)" style="background:${this.state.currentMarketTab === 'all' ? 'var(--accent)' : 'var(--card)'}; color:${this.state.currentMarketTab === 'all' ? 'var(--accent-ink)' : 'var(--text-mid)'}; border-color:${this.state.currentMarketTab === 'all' ? 'transparent' : 'var(--border)'};">All Markets</button>
                 <button class="sp-tab ${this.state.currentMarketTab === 'main' ? 'active' : ''} market-tab" onclick="app.filterMarkets('main', this)" style="background:${this.state.currentMarketTab === 'main' ? 'var(--accent)' : 'var(--card)'}; color:${this.state.currentMarketTab === 'main' ? 'var(--accent-ink)' : 'var(--text-mid)'}; border-color:${this.state.currentMarketTab === 'main' ? 'transparent' : 'var(--border)'};">Main</button>
                 <button class="sp-tab ${this.state.currentMarketTab === 'goals' ? 'active' : ''} market-tab" onclick="app.filterMarkets('goals', this)" style="background:${this.state.currentMarketTab === 'goals' ? 'var(--accent)' : 'var(--card)'}; color:${this.state.currentMarketTab === 'goals' ? 'var(--accent-ink)' : 'var(--text-mid)'}; border-color:${this.state.currentMarketTab === 'goals' ? 'transparent' : 'var(--border)'};">Goals</button>
                 <button class="sp-tab ${this.state.currentMarketTab === 'halftime' ? 'active' : ''} market-tab" onclick="app.filterMarkets('halftime', this)" style="background:${this.state.currentMarketTab === 'halftime' ? 'var(--accent)' : 'var(--card)'}; color:${this.state.currentMarketTab === 'halftime' ? 'var(--accent-ink)' : 'var(--text-mid)'}; border-color:${this.state.currentMarketTab === 'halftime' ? 'transparent' : 'var(--border)'};">Half Time</button>
               </div>
               <div style="display:flex; flex-direction:column; gap:12px;" id="matchMarketsContainer">
             `;
   
       if (match.detailedMarkets) {
         const tab = this.state.currentMarketTab;
         const marketEntries = Object.entries(match.detailedMarkets).filter(([marketName, data]) => {
           if (tab === 'all') return true;
           if (tab === 'main') return ['1X2 Match Winner', 'Double Chance', 'Draw No Bet', 'Both Teams To Score', 'Correct Score', 'Halftime / Fulltime'].includes(marketName);
           if (tab === 'goals') return marketName.includes('Goals') || marketName.includes('Over/Under') || marketName.includes('BTTS') || marketName.includes('Exact Goals') || marketName.includes('Odd/Even');
           if (tab === 'halftime') return marketName.includes('1st Half') || marketName.includes('Half') || marketName === 'Halftime / Fulltime';
           return true;
         });
   
         if (isLiveNow) {
           html += `
                     <div style="background:rgba(239,68,68,0.08); border:1px solid rgba(239,68,68,0.3); border-radius:var(--radius-lg); padding:15px; margin-bottom:15px; text-align:center; display:flex; align-items:center; justify-content:center; gap:10px; color:var(--red); font-weight:800; font-size:14px; letter-spacing:0.5px;">
                       <i class="fa-solid fa-lock"></i> ${match.status === 'completed' ? 'MATCH COMPLETED' : 'LIVE MATCH â€” ALL MARKETS ARE VIEW-ONLY. BETTING CLOSED.'}
                     </div>
                   `;
         }
   
         for (const [marketName, data] of marketEntries) {
           let oddsHTML = '';
           data.odds.forEach(o => {
             let uniqueId = `m_${match.id}_${marketName.replace(/\s+/g, '')}_${o.lbl.replace(/\s+/g, '')}`;
             let isSel = !isLiveNow && this.isOddSelected(uniqueId, o.lbl) ? 'selected' : '';
             let lockCls = isLiveNow ? 'live-locked' : '';
   
             let clickAttr = isLiveNow ? '' : `onclick="app.toggleOdd('${uniqueId}', '${o.lbl}', ${o.val}, '${o.pick}', '${matchStr}', this)"`;
             let valDisplay = isLiveNow ? '<i class="fa-solid fa-lock"></i>' : this.formatOdd(o.val);
   
             oddsHTML += `
                             <div class="odd-btn ${isSel} ${lockCls}" ${clickAttr}>
                                 <span class="odd-label" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: inline-block; max-width: 100%;">${o.lbl}</span>
                                 <span class="odd-val">${valDisplay}</span>
                             </div>
                         `;
           });
   
           html += `
                       <div class="market-group" data-cat="${data.cat || 'main'}" style="background:var(--card); border:1px solid var(--border); border-radius:var(--radius-lg); overflow:hidden;">
                         <div style="padding:12px 15px; background:var(--panel); border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center;">
                           <h4 style="font-size:13px; font-weight:800; color:var(--text); margin:0; text-transform:uppercase; letter-spacing:0.5px;">${marketName}</h4>
                           <i class="fa-solid fa-chevron-up" style="color:var(--text-mid); font-size:12px;"></i>
                         </div>
                         <div style="padding:12px; display:grid; grid-template-columns:repeat(${data.cols}, 1fr); gap:8px;">
                             ${oddsHTML}
                         </div>
                       </div>
                     `;
         }
       }
   
       html += `</div>`;
       return html;
     },
   
     filterMarkets(tab, btnEl) {
       this.state.currentMarketTab = tab;
       if (this.state.currentMatch) {
         this.container.innerHTML = this.generateFallbackMatchView();
       }
     },
   
     generateFooter() {
       return `
               <footer class="site-footer">
                 <div class="footer-payments">
                   <i class="fa-brands fa-cc-visa"></i>
                   <i class="fa-brands fa-cc-mastercard"></i>
                   <i class="fa-brands fa-bitcoin"></i>
                 </div>
                 <div class="footer-links">
                   <a href="#" onclick="window.location.href='auth.html'">About Us</a>
                   <a href="#" onclick="window.location.href='auth.html'">Terms & Conditions</a>
                   <a href="#" onclick="window.location.href='auth.html'">Privacy Policy</a>
                   <a href="#" onclick="window.location.href='auth.html'">Responsible Gaming</a>
                 </div>
                 <div class="footer-partners">
                   <span>Partners:</span>
                   <i class="fa-solid fa-shield-cat" style="font-size:24px;"></i>
                   <i class="fa-solid fa-shield-dog" style="font-size:24px;"></i>
                 </div>
                 <p class="footer-text">
                   Gambling can be addictive. Please play responsibly. 18+ Only. Kesbets is licensed and regulated. 
                   Underage gambling is an offence. Copyright Â© 2026 Kesbets. All rights reserved.
                 </p>
               </footer>
             `;
     },
   
     initCarousels() {
       if (this.state.promoInterval) clearInterval(this.state.promoInterval);
   
       const pTrack = document.getElementById('promoTrack');
       const fTrack = document.getElementById('featuredTrack');
       const dots = document.querySelectorAll('.promo-dot');
       let pIndex = 0;
   
       this.state.promoInterval = setInterval(() => {
         if (pTrack && !pTrack.matches(':hover') && !pTrack.matches(':active')) {
           pIndex++;
           if (pIndex >= 10) pIndex = 0;
           pTrack.scrollTo({ left: pIndex * pTrack.clientWidth, behavior: 'smooth' });
   
           if (dots.length) {
             dots.forEach(d => d.classList.remove('active'));
             if (dots[pIndex]) dots[pIndex].classList.add('active');
           }
         }
   
         if (fTrack && !fTrack.matches(':hover') && !fTrack.matches(':active')) {
           if (fTrack.scrollLeft + fTrack.clientWidth >= fTrack.scrollWidth - 10) {
             fTrack.scrollTo({ left: 0, behavior: 'smooth' });
           } else {
             fTrack.scrollBy({ left: 320, behavior: 'smooth' });
           }
         }
       }, 4000);
   
       if (pTrack) {
         pTrack.addEventListener('scroll', () => {
           let index = Math.round(pTrack.scrollLeft / pTrack.clientWidth);
           pIndex = index;
           dots.forEach(d => d.classList.remove('active'));
           if (dots[index]) dots[index].classList.add('active');
         });
       }
     },
   
     isOddSelected(id, pick) {
       return this.state.betslip.some(b => b.id === id && b.pick === pick);
     },
   
     toggleOdd(id, pick, odds, selection, match, btnEl) {
       if (window.event) window.event.stopPropagation();
   
       const matchIdRaw = id.split('_')[1] || id;
       const matchObj = this.state.matches.find(m => String(m.id) === String(matchIdRaw) || String(m.id) === String(id));
   
       if (matchObj && (matchObj.isLive || matchObj.status === 'live' || matchObj.status === 'completed')) {
         this.showPopup("Betting Locked", matchObj.status === 'completed' ? "This match has ended." : "Live matches are view-only. Betting closes at kick-off.", "error");
         return;
       }
   
       const matchTime = matchObj ? `${matchObj.date} â€¢ ${matchObj.time}` : 'Upcoming';
       const startTime = matchObj && matchObj.startTime ? matchObj.startTime : null;
   
       const prevMatchIdx = this.state.betslip.findIndex(b => b.match === match);
       if (prevMatchIdx > -1) {
         const oldItem = this.state.betslip[prevMatchIdx];
         if (oldItem.id !== id || oldItem.pick !== pick) {
           this.state.betslip.splice(prevMatchIdx, 1);
           document.querySelectorAll('.odd-btn, .promo-odd').forEach(btn => {
             const oc = btn.getAttribute('onclick') || '';
             if (oc.includes(`'${oldItem.id}'`) && oc.includes(`'${oldItem.pick}'`)) {
               btn.classList.remove('selected');
             }
           });
         }
       }
   
       const existingIndex = this.state.betslip.findIndex(b => b.id === id);
       if (existingIndex > -1) {
         if (this.state.betslip[existingIndex].pick === pick) {
           this.state.betslip.splice(existingIndex, 1);
           if (btnEl) btnEl.classList.remove('selected');
         } else {
           this.state.betslip[existingIndex] = { id, pick, odds, selection, match, time: matchTime, startTime };
           if (btnEl) {
             const siblings = btnEl.parentElement.querySelectorAll('.odd-btn, .promo-odd');
             siblings.forEach(s => s.classList.remove('selected'));
             btnEl.classList.add('selected');
           }
         }
       } else {
         this.state.betslip.push({ id, pick, odds, selection, match, time: matchTime, startTime });
         if (btnEl) btnEl.classList.add('selected');
       }
   
       this.renderBetslip();
     },
   
     removeOdd(id) {
       this.state.betslip = this.state.betslip.filter(b => b.id !== id);
       document.querySelectorAll(`[onclick*="'${id}'"]`).forEach(btn => {
         if (btn.classList.contains('selected')) {
           btn.classList.remove('selected');
         }
       });
       this.renderBetslip();
     },
   
     clearBs() {
       this.state.betslip = [];
       this.state.bookingCode = null;
       document.querySelectorAll('.odd-btn.selected, .promo-odd.selected').forEach(el => el.classList.remove('selected'));
   
       const countDesk = document.getElementById('bsCountDeskSup');
       if (countDesk) countDesk.innerText = 0;
   
       const bsCountMobSup = document.getElementById('bsCountMobSup');
       if (bsCountMobSup) bsCountMobSup.innerText = 0;
   
       const bsCountMob = document.getElementById('bsCountMob');
       if (bsCountMob) bsCountMob.innerText = 0;
   
       const emptyHTML = `
               <div class="bs-load-box" style="display:flex; gap:10px; align-items:center; margin-bottom:15px; width:100%;">
                 <input type="text" id="loadCodeDesk" placeholder="Booking Code" autocomplete="off" style="flex:1; background:var(--bg); border:1px solid var(--border2); padding:10px 12px; border-radius:var(--radius-sm); color:var(--text); outline:none; font-size:13px; font-weight:600;">
                 <button onclick="app.loadBetCode('loadCodeDesk')" style="background:var(--accent); color:white; border:none; padding:10px 15px; border-radius:var(--radius-sm); font-weight:700; cursor:pointer; font-size:13px; transition:var(--t);">Load</button>
               </div>
               <div class="bs-empty">
                 <i class="fa-regular fa-rectangle-list"></i>
                 <p>Select odds to add<br>them to your betslip</p>
               </div>
             `;
   
       const dBody = document.getElementById('bsBodyDesk');
       const dFoot = document.getElementById('bsFooterDesk');
       if (dBody) dBody.innerHTML = emptyHTML;
       if (dFoot) dFoot.style.display = 'none';
   
       const mBody = document.getElementById('bsBodyMob');
       const mFoot = document.getElementById('bsFooterMob');
       if (mBody) mBody.innerHTML = emptyHTML.replace('loadCodeDesk', 'loadCodeMob').replace('loadCodeDesk', 'loadCodeMob');
       if (mFoot) mFoot.style.display = 'none';
   
       this.updateBetslipMath();
     },
   
     renderBetslip() {
       const count = this.state.betslip.length;
       if (count === 0) return this.clearBs();
   
       const countDesk = document.getElementById('bsCountDeskSup');
       if (countDesk) countDesk.innerText = count;
   
       const bsCountMobSup = document.getElementById('bsCountMobSup');
       if (bsCountMobSup) bsCountMobSup.innerText = count;
   
       const bsCountMob = document.getElementById('bsCountMob');
       if (bsCountMob) bsCountMob.innerText = count;
   
       const renderTo = (bodyId, footerId, prefix) => {
         const body = document.getElementById(bodyId);
         const footer = document.getElementById(footerId);
         if (!body || !footer) return;
   
         let items = `
                 <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; background:var(--card2); padding:10px; border-radius:var(--radius-sm); border:1px dashed var(--border2);">
                     <span style="font-size:12px; color:var(--text-mid);">Booking Code: <strong style="color:var(--text); letter-spacing:1px;" class="booking-code-txt">---</strong></span>
                 </div>
               `;
   
         this.state.betslip.forEach(b => {
           items += `
                   <div class="slip-item">
                     <div class="si-mx">${b.match}</div>
                     <div class="si-pk">${b.selection} <span style="color:var(--text-mid);">(${b.pick})</span></div>
                     <div class="si-od">${this.formatOdd(b.odds)}</div>
                     <button class="si-rm" onclick="app.removeOdd('${b.id}')"><i class="fa-solid fa-xmark"></i></button>
                   </div>
                 `;
         });
         
         body.innerHTML = items;
         footer.style.display = 'block';
   
         const selEl = document.getElementById(`bsSel${prefix}`);
         if (selEl) selEl.innerText = count;
       };
   
       renderTo('bsBodyDesk', 'bsFooterDesk', 'Desk');
       renderTo('bsBodyMob', 'bsFooterMob', 'Mob');
   
       this.updateBetslipMath();
     },
   
     updateBetslipMath() {
       const activeStake = this.getDynamicStake();
   
       const totalOdds = this.state.betslip.length > 0 ? this.state.betslip.reduce((acc, b) => acc * b.odds, 1) : 0;
   
       const toDesk = document.getElementById('bsTotalOddsDesk');
       const retDesk = document.getElementById('bsReturnDesk');
       if (toDesk) toDesk.innerText = this.formatOdd(totalOdds);
       if (retDesk) retDesk.innerText = `${this.formatMoney(totalOdds * activeStake)}`;
   
       const toMob = document.getElementById('bsTotalOddsMob');
       const retMob = document.getElementById('bsReturnMob');
       if (toMob) toMob.innerText = this.formatOdd(totalOdds);
       if (retMob) retMob.innerText = `${this.formatMoney(totalOdds * activeStake)}`;
     },
   
     generateCode() {
       if (this.state.betslip.length === 0) return;
       const code = "CC" + Math.random().toString(36).substring(2, 8).toUpperCase();
       this.state.bookingCode = code;
       const activeStake = this.getDynamicStake();

       document.querySelectorAll('.booking-code-txt').forEach(el => el.innerText = code);

       const payloadLegs = this.state.betslip.map(b => ({
         matchId: b.id,
         match: b.match,
         pick: b.pick,
         selection: b.selection,
         odds: Number(b.odds) || 1.0,
         startTime: b.startTime
       }));

       fetch(`${this.API_URL}/bets/save-code`, {
         method: 'POST',
         headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify({
           code: code,
           legs: payloadLegs,
           stake: activeStake,
           totalOdds: this.state.betslip.reduce((acc, b) => acc * b.odds, 1).toFixed(2),
           potentialReturn: (activeStake * this.state.betslip.reduce((acc, b) => acc * b.odds, 1)).toFixed(2),
           currency: this.state.currency
         })
       }).catch(() => { });

       const shareUrl = `https://kesbets.com?code=${code}`;
       this.showPopup("Share Betslip", "Link copied! Anyone who opens this link gets your selections loaded automatically.\n\n" + shareUrl, "success");
       if (navigator.clipboard) navigator.clipboard.writeText(shareUrl).catch(()=>{});
     },
   
     async loadBetCode(inputId, directCode = null) {
       const val = directCode || (inputId ? document.getElementById(inputId)?.value : '');
       if (!val) return this.showPopup("Error", "Please enter a valid Booking Code", "error");
       if (!directCode) this.showPopup("Loading Code", "Loading booking code: " + val.toUpperCase() + "...", "info");
   
       try {
         const res = await fetch(`${this.API_URL}/bets/code/${val.toUpperCase()}`);
         if (!res.ok) throw new Error();
         const data = await res.json();
   
         this.clearBs();
         this.state.bookingCode = data.code;
   
         for (const leg of data.legs) {
           const matchObj = this.state.matches.find(m => String(m.id) === String(leg.matchId || leg.id) || `${m.home} v ${m.away}` === leg.match);
           const safeOdds = Number(leg.odds || leg.oddVal) || 1.10;
           
           if (matchObj) {
             this.toggleOdd(matchObj.id, leg.pick, safeOdds, leg.selection, leg.match, null);
           } else {
             this.toggleOdd(leg.matchId || Math.random().toString(36).substring(7), leg.pick, safeOdds, leg.selection, leg.match, null);
           }
         }
   
         document.querySelectorAll('.booking-code-txt').forEach(el => el.innerText = data.code);
         this.showPopup("Code Loaded", `Loaded ${data.legs.length} selections from code ${data.code}`, "success");
   
       } catch (e) {
         this.showPopup("Code Not Found", "This booking code is invalid or has expired.", "error");
       }
     },
   
     async placeBet() {
      if (!this.state.user) {
        this.showPopup("Authentication Required", "Please Log In or Register to place a bet.", "error");
        setTimeout(() => { window.location.href = 'auth.html'; }, 1500);
        return;
      }
      if (this.state.betslip.length === 0) {
        return this.showPopup("Betslip Empty", "Please select odds to add them to your betslip.", "error");
      }
  
      const stake = this.getDynamicStake();
      if (stake < 200) {
        return this.showPopup("Minimum Stake", "Minimum stake amount is 200 " + this.state.currency + ".", "error");
      }
      const totalOdds = this.state.betslip.reduce((acc, b) => acc * (Number(b.odds) || 1.0), 1);
      const potentialWin = stake * totalOdds;
  
      if (this.state.user.balance < stake) {
        return this.showPopup("Insufficient Funds", "Insufficient balance. Please deposit funds from your profile.", "error");
      }
  
      const btnList = document.querySelectorAll('.place-btn');
      const originalTexts = []; // ðŸ”¥ CRITICAL FIX: Memory array for buttons
      btnList.forEach((b, i) => {
        originalTexts[i] = b.innerHTML;
        b.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Processing...';
        b.disabled = true;
      });
  
      const payloadLegs = this.state.betslip.map(b => ({
        matchId: b.id,
        match: b.match,
        pick: b.pick,
        selection: b.selection,
        odds: Number(b.odds) || 1.0,
        startTime: b.startTime
      }));
  
      try {
        const res = await fetch(`${this.API_URL}/bets/place`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: this.state.user._id,
            stake: stake,
            totalOdds: totalOdds.toFixed(2),
            potentialReturn: potentialWin.toFixed(2),
            currency: this.state.currency,
            bookingCode: this.state.bookingCode || undefined,
            legs: payloadLegs
          })
        });
  
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to place bet");
  
        this.state.user.balance = data.newBalance;
        localStorage.setItem('kesbets_user', JSON.stringify(this.state.user));
        this.updateAuthUI();
  
        this.showPopup("Bet Placed Successfully!", "Ticket ID: " + data.ticketId + "\nGood luck!", "success");
        this.clearBs();
        this.closeMobBs();
        this.botNavClick('mybets');
  
      } catch (e) {
        console.warn("API Offline: Using Local Simulation Fallback", e);
  
        this.state.user.balance -= stake;
        localStorage.setItem('kesbets_user', JSON.stringify(this.state.user));
        this.updateAuthUI();
  
        const betTicket = {
          _id: "CC-" + Math.random().toString(36).substring(2, 8).toUpperCase(),
          ticketId: "CC-" + Math.random().toString(36).substring(2, 8).toUpperCase(),
          date: new Date(),
          stake: stake,
          totalOdds: totalOdds.toFixed(2),
          potentialReturn: potentialWin.toFixed(2),
          status: 'Open',
          currency: this.state.currency,
          legs: payloadLegs
        };
  
        let history = JSON.parse(localStorage.getItem('kesbets_history') || '[]');
        history.unshift(betTicket);
        localStorage.setItem('kesbets_history', JSON.stringify(history));
  
        this.showPopup("Bet Placed Successfully!", "Ticket ID: " + betTicket.ticketId, "success");
        this.clearBs();
        this.closeMobBs();
        this.botNavClick('mybets');
  
      } finally {
        btnList.forEach((b, i) => {
          // ðŸ”¥ CRITICAL FIX: Restores the exact text the button had before click
          b.innerHTML = originalTexts[i] || 'Place Bet';
          b.disabled = false;
        });
      }
    },

    checkOnboarding() {
      if (localStorage.getItem('kesbets_show_tour') === 'true') {
        setTimeout(() => this.startOnboarding(), 800);
      }
    },

    startOnboarding() {
      const overlay = document.getElementById('onboardingOverlay');
      const card = document.getElementById('onboardingCard');
      const content = document.getElementById('onboardContent');
      const badge = document.getElementById('onboardStepBadge');
      const nextBtn = document.getElementById('onboardNext');
      const skipBtn = document.getElementById('onboardSkip');
      if (!overlay || !card) return;

      const steps = [
        { title: 'Games Lobby', text: 'Browse thousands of events across Football, Basketball, Tennis & more from the sidebar or top menu.', selector: '.snav-item.active, .colorful-sport-cat' },
        { title: 'Live Matches', text: 'Click the LIVE tab to see real-time matches with instant score updates and locked odds.', selector: '.sp-tab:nth-child(2), .mn-item:nth-child(2)' },
        { title: 'Your Betslip', text: 'Add selections here, enter your stake, and place your bet. Minimum stake is 200 KES.', selector: '.bs-panel, .mn-center-btn' },
        { title: 'Profile & Wallet', text: 'Deposit via M-Pesa or Crypto, withdraw winnings, and manage your account securely.', selector: '#userMenuDesk, .mn-item:last-child' }
      ];

      let current = 0;
      const self = this;

      const showStep = () => {
        const step = steps[current];
        if (badge) badge.innerText = `${current + 1}/${steps.length}`;
        if (content) content.innerHTML = `<h4 style="font-size:18px; font-weight:700; color:var(--accent2); margin-bottom:8px;">${step.title}</h4><p style="font-size:14px; color:var(--text-mid); line-height:1.5;">${step.text}</p>`;
        if (nextBtn) nextBtn.innerText = current === steps.length - 1 ? 'Finish' : 'Next';

        document.querySelectorAll('.onboard-highlight').forEach(el => {
          el.classList.remove('onboard-highlight');
          el.style.boxShadow = '';
          el.style.zIndex = '';
          el.style.position = '';
          el.style.borderRadius = '';
        });

        const target = document.querySelector(step.selector);
        if (target && card) {
          target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
          target.classList.add('onboard-highlight');
          target.style.position = 'relative';
          target.style.zIndex = '10001';
          target.style.boxShadow = '0 0 0 4px var(--accent), 0 0 30px rgba(243,209,70,0.6)';
          target.style.borderRadius = '8px';

          const rect = target.getBoundingClientRect();
          const cardWidth = 340;
          let top = rect.bottom + 15;
          let left = rect.left + rect.width / 2 - cardWidth / 2;
          if (left < 10) left = 10;
          if (left + cardWidth > window.innerWidth - 10) left = window.innerWidth - cardWidth - 10;
          if (top + 260 > window.innerHeight) top = rect.top - 270;
          if (top < 10) top = 10;

          card.style.top = top + 'px';
          card.style.left = left + 'px';
          card.style.transform = 'none';
        } else if (card) {
          card.style.top = '50%';
          card.style.left = '50%';
          card.style.transform = 'translate(-50%,-50%)';
        }

        overlay.style.display = 'block';
      };

      nextBtn.onclick = () => {
        current++;
        if (current >= steps.length) {
          self.endOnboarding();
        } else {
          showStep();
        }
      };

      skipBtn.onclick = () => self.endOnboarding();

      showStep();
    },

    endOnboarding() {
      const overlay = document.getElementById('onboardingOverlay');
      if (overlay) overlay.style.display = 'none';
      document.querySelectorAll('.onboard-highlight').forEach(el => {
        el.classList.remove('onboard-highlight');
        el.style.boxShadow = '';
        el.style.zIndex = '';
        el.style.position = '';
        el.style.borderRadius = '';
      });
      localStorage.removeItem('kesbets_show_tour');
      const banner = document.getElementById('welcomeBanner');
      if (banner && localStorage.getItem('kesbets_show_welcome_banner') === 'true') {
        banner.style.display = 'block';
      }
    },

    checkBanner() {
      if (localStorage.getItem('kesbets_show_welcome_banner') === 'true' && !localStorage.getItem('kesbets_welcome_banner_shown')) {
        if (localStorage.getItem('kesbets_show_tour') !== 'true') {
          const banner = document.getElementById('welcomeBanner');
          if (banner) banner.style.display = 'block';
        }
      }
    },

    checkBetslipCode() {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      if (code) {
        if (this.state.user) {
          setTimeout(() => this.loadBetCode(null, code), 1500);
        } else {
          localStorage.setItem('kesbets_pending_code', code);
          this.showPopup("Login Required", "Please log in to load the shared betslip.", "info");
        }
      } else {
        const pending = localStorage.getItem('kesbets_pending_code');
        if (pending && this.state.user) {
          localStorage.removeItem('kesbets_pending_code');
          setTimeout(() => this.loadBetCode(null, pending), 1000);
        }
      }
    }
  };
   window.showPopup = function (title, message, type = 'success') {
     if (app) app.showPopup(title, message, type);
   };
   
   /* Ã¢â€â‚¬Ã¢â€â‚¬ REINTEGRATED PROFILE & WALLET LOGIC Ã¢â€â‚¬Ã¢â€â‚¬ */
   window.filterBets = function (filterType, btnEl) {
     if (btnEl) {
       const tabs = btnEl.parentElement.querySelectorAll('.sp-tab');
       tabs.forEach(t => {
         t.classList.remove('active');
         t.style.background = 'var(--card)';
         t.style.color = 'var(--text-mid)';
         t.style.borderColor = 'var(--border)';
       });
       btnEl.classList.add('active');
       btnEl.style.background = 'var(--accent)';
       btnEl.style.color = '#fff';
       btnEl.style.borderColor = 'transparent';
     }
   
     const container = document.getElementById('betListContainer');
     if (!container) return;
   
     let filtered = window.sportyBetHistory || [];
     if (filterType === 'Open') filtered = filtered.filter(b => b.status === 'Open' || b.status === 'Partial');
     if (filterType === 'Settled') filtered = filtered.filter(b => b.status !== 'Open' && b.status !== 'Partial');
   
     if (filtered.length === 0) {
       container.innerHTML = `
                 <div style="background:var(--card); border:2px dashed var(--border2); border-radius:var(--radius-lg); padding:40px 20px; text-align:center; color:var(--text-dim);">
                 <i class="fa-solid fa-ticket" style="font-size:40px; margin-bottom:15px; opacity:0.5;"></i>
                 <h3 style="font-family:'Inter', sans-serif; color:var(--text); margin-bottom:8px;">No bets found</h3>
                 <p style="font-size:13px;">You don't have any ${filterType.toLowerCase()} tickets.</p>
                 </div>
             `;
       return;
     }
   
     container.innerHTML = filtered.map(bet => {
       let statusColor = (bet.status === 'Open' || bet.status === 'Partial') ? 'var(--gold2)' : (bet.status === 'Won' ? 'var(--green-lit)' : 'var(--red-lit)');
       let statusIcon = (bet.status === 'Open' || bet.status === 'Partial') ? 'fa-clock' : (bet.status === 'Won' ? 'fa-check-circle' : 'fa-times-circle');
   
       let legsHTML = bet.legs.map(leg => {
         let timeHtml = '';
         if (leg.startTime) {
           const local = app.formatUserDateTime(leg.startTime);
           timeHtml = `<div style="font-size:11px; color:var(--text-dim); margin-bottom:4px;"><i class="fa-regular fa-clock"></i> ${local.date} ${local.time}</div>`;
         } else if (leg.time) {
           timeHtml = `<div style="font-size:11px; color:var(--text-dim); margin-bottom:4px;"><i class="fa-regular fa-clock"></i> ${leg.time}</div>`;
         }
   
         let scoreBadge = '';
         if (leg.finalScore) {
           let badgeColor = leg.status === 'Won' ? 'var(--green-lit)' : (leg.status === 'Lost' ? 'var(--red-lit)' : 'var(--accent2)');
           let prefix = bet.status === 'Open' ? 'Score:' : 'FT:';
           scoreBadge = `<span style="margin-left:8px; font-size:10px; font-weight:800; background:rgba(0,0,0,0.3); color:${badgeColor}; padding:3px 6px; border-radius:4px; border:1px solid ${badgeColor}; letter-spacing:0.5px;">${prefix} ${leg.finalScore}</span>`;
         } else if (bet.status !== 'Open' && leg.score) {
           let badgeColor = bet.status === 'Won' ? 'var(--green-lit)' : 'var(--red-lit)';
           scoreBadge = `<span style="margin-left:8px; font-size:10px; font-weight:800; background:rgba(0,0,0,0.3); color:${badgeColor}; padding:3px 6px; border-radius:4px; border:1px solid ${badgeColor}; letter-spacing:0.5px;">FT: ${leg.score}</span>`;
         }
   
         return `
                  <div style="padding:12px 0; border-top:1px solid rgba(255,255,255,0.05); display:flex; justify-content:space-between; align-items:center;">
                      <div style="flex:1;">
                      <div style="font-size:13px; font-weight:700; color:var(--text); margin-bottom:2px; display:flex; align-items:center;">
                          ${leg.match} ${scoreBadge}
                      </div>
                      ${timeHtml}
                      <div style="font-size:11px; color:var(--text-mid);">Pick: <span style="color:var(--accent2); font-weight:700;">${leg.selection} (${leg.pick})</span></div>
                      </div>
                      <div style="font-family:'Inter', sans-serif; font-size:15px; font-weight:800; color:var(--text);">${parseFloat(leg.oddVal || leg.odds).toFixed(2)}</div>
                  </div>
                  `;
       }).join('');
   
       return `
                 <div style="background:var(--card); border:1px solid var(--border); border-radius:var(--radius-lg); overflow:hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.1);">
                 <div style="padding:15px; background:var(--panel); border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center;">
                     <div>
                     <div style="font-size:11px; color:var(--text-dim); font-weight:700; text-transform:uppercase; letter-spacing:0.5px; margin-bottom:4px;">ID: ${bet.ticketId || bet.id}</div>
                     <div style="font-size:12px; color:var(--text-mid);"><i class="fa-regular fa-calendar"></i> ${new Date(bet.date).toLocaleString()}</div>
                     </div>
                     <div style="background:rgba(0,0,0,0.4); border:1px solid ${statusColor}; color:${statusColor}; padding:4px 10px; border-radius:6px; font-size:11px; font-weight:800; text-transform:uppercase; display:flex; align-items:center; gap:5px;">
                     <i class="fa-solid ${statusIcon}"></i> ${bet.status}
                     </div>
                 </div>
                 <div style="padding:15px; display:flex; justify-content:space-between; align-items:center; background:linear-gradient(to right, rgba(255,255,255,0.02), transparent);">
                     <div>
                     <div style="font-size:11px; color:var(--text-mid); margin-bottom:4px;">Stake</div>
                     <div style="font-family:'Inter', sans-serif; font-size:18px; font-weight:800; color:var(--text);">${app.formatMoney(bet.stake)} <span style="font-size:11px; color:var(--text-dim);">${bet.currency}</span></div>
                     </div>
                     <div style="text-align:center;">
                     <div style="font-size:11px; color:var(--text-mid); margin-bottom:4px;">Odds</div>
                     <div style="font-family:'Inter', sans-serif; font-size:16px; font-weight:800; color:var(--accent2);">${bet.totalOdds}</div>
                     </div>
                     <div style="text-align:right;">
                     <div style="font-size:11px; color:var(--text-mid); margin-bottom:4px;">Return</div>
                     <div style="font-family:'Inter', sans-serif; font-size:18px; font-weight:800; color:${bet.status === 'Won' ? 'var(--green-lit)' : 'var(--text)'};">${app.formatMoney(bet.potentialReturn)}</div>
                     </div>
                 </div>
                 <div style="padding:10px 15px; background:var(--panel); border-top:1px solid var(--border); font-size:12px; font-weight:700; color:var(--text-mid); cursor:pointer; display:flex; justify-content:space-between; align-items:center;" onclick="document.getElementById('legs-${bet._id || bet.ticketId}').classList.toggle('hidden')">
                     <span><i class="fa-solid fa-list-ol"></i> Show ${bet.legs.length} Selections</span><i class="fa-solid fa-chevron-down"></i>
                 </div>
                 <div id="legs-${bet._id || bet.ticketId}" class="hidden" style="padding:5px 15px;">${legsHTML}</div>
                 </div>
             `;
     }).join('');
   };
   
   window.initMyBets = async function (triggerEl) {
     if (triggerEl && typeof triggerEl.remove === 'function') triggerEl.remove();
     if (!app.state.user) return app.navigate('home');
   
     const container = document.getElementById('betListContainer');
     if (!container) return;
   
     container.innerHTML = '<div style="text-align:center; padding:40px;"><i class="fa-solid fa-spinner fa-spin fa-2x text-blue"></i><div style="margin-top:10px; color:var(--text-mid);">Fetching Tickets...</div></div>';
   
     try {
       const res = await fetch(`${app.API_URL}/bets/user/${app.state.user._id}`);
       if (!res.ok) throw new Error();
       const bets = await res.json();
       window.sportyBetHistory = bets;
       window.filterBets('All');
     } catch (e) {
       console.warn("API Offline: Loading Local Bets History");
       const historyRaw = localStorage.getItem('kesbets_history');
       window.sportyBetHistory = historyRaw ? JSON.parse(historyRaw) : [];
       window.filterBets('All');
     }
   };
   
   window.profFormatMoney = (amount) => Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
   
   window.initProfile = async function (triggerEl) {
     if (triggerEl && typeof triggerEl.remove === 'function') triggerEl.remove();
     if (!app.state.user) return app.navigate('home');
   
     try {
       const res = await fetch(`${app.API_URL}/user/${app.state.user._id}/profile`);
       if (res.ok) {
         const latestUser = await res.json();
         app.state.user = latestUser;
         localStorage.setItem('kesbets_user', JSON.stringify(latestUser));
         app.updateAuthUI();
         app.initUserTimezone();
       }
     } catch (e) { }
   
     const u = app.state.user;
     const nameStr = u.name || u.username || 'Player';
   
     const isKenyan = String(u.phone).startsWith('+254') || String(u.phone).startsWith('254') || String(u.phone).startsWith('07') || String(u.phone).startsWith('01') || u.countryCode === 'KE';
     const displayCurrency = isKenyan ? 'KES' : 'USD';
     app.state.currency = displayCurrency;
   
     if (document.getElementById('prof-username')) document.getElementById('prof-username').innerText = nameStr;
     if (document.getElementById('prof-avatar-letter')) document.getElementById('prof-avatar-letter').innerText = nameStr.charAt(0).toUpperCase();
     if (document.getElementById('prof-phone')) document.getElementById('prof-phone').innerText = u.phone;
     if (document.getElementById('prof-email')) document.getElementById('prof-email').innerText = u.email;
   
     if (document.getElementById('prof-balance')) {
       document.getElementById('prof-balance').innerHTML = `${app.formatMoney(u.balance)} <span style="font-size:18px; color:var(--text-dim);">${displayCurrency}</span> <i class="fa-solid fa-rotate-right" style="font-size:20px; color:var(--accent2); cursor:pointer; margin-left:10px; transition:0.3s;" onclick="this.classList.add('fa-spin'); setTimeout(() => window.initProfile(), 600);" title="Refresh Balance"></i>`;
     }
   
     document.querySelectorAll('.dynamic-curr-label').forEach(el => el.innerText = displayCurrency);
   
     // ðŸ”¥ PILL VALUES FIX
     const pillValues = displayCurrency === 'KES' ? [200, 500, 1000, 5000] : [10, 50, 100, 500];
   
     const renderPills = (type) => pillValues.map(amt => `
              <button style="background:var(--card2); border:1px solid var(--border); color:var(--text-mid); padding:6px 16px; border-radius:20px; font-weight:700; font-size:12px; cursor:pointer; flex-shrink:0;" onclick="setAmount('${type}-amount', ${amt})">+ ${amt}</button>
          `).join('');
   
     const depPills = document.getElementById('dep-pills');
     if (depPills) depPills.innerHTML = renderPills('deposit');
   
     const withdrawInput = pickEl('withdraw-amount', 'kes-wd-amt', 'g-withdraw-amount');
     if (withdrawInput) {
       withdrawInput.value = u.balance;
       withdrawInput.readOnly = true; 
   
       const maxBtn = document.getElementById('max-withdraw-btn');
       if (maxBtn) maxBtn.style.display = 'none'; 
     }
   
     const mpesaBtns = document.querySelectorAll('.pay-method-btn');
     mpesaBtns.forEach(btn => {
       btn.style.opacity = '1';
       btn.style.pointerEvents = 'auto';
       btn.title = "";
       btn.style.display = 'inline-block';
   
       if (displayCurrency === 'USD' && btn.innerText.includes('M-Pesa')) {
         btn.style.opacity = '0.3';
         btn.style.pointerEvents = 'none';
         btn.title = "M-Pesa is only available for KES accounts.";
       }
       if (displayCurrency === 'KES' && !btn.innerText.includes('M-Pesa')) {
         btn.style.opacity = '0.3';
         btn.style.pointerEvents = 'none';
         btn.title = "Crypto withdrawals are restricted to USD accounts.";
       }
     });
  // Wallet visibility toggle (design only)
  const isKenyanUser = String(u.phone).startsWith('+254') || u.countryCode === 'KE';
  const kw2 = document.getElementById('kes-wallet');
  const gw2 = document.getElementById('global-wallet');
  if (isKenyanUser) {
    if (kw2) kw2.classList.remove('hidden');
    if (gw2) gw2.classList.add('hidden');
    const ph2 = document.getElementById('kes-wd-phone'); if (ph2) ph2.innerText = u.phone;
    const kwa = document.getElementById('kes-wd-amt');
    if (kwa) { kwa.value = Math.max(0, Math.floor(u.balance)); kwa.readOnly = true; kwa.style.opacity = '0.85'; }
    const mp = document.getElementById('mpesa-dep-phone'); if (mp && !mp.value) mp.value = u.phone;
  } else {
    if (kw2) kw2.classList.add('hidden');
    if (gw2) gw2.classList.remove('hidden');
  }
   };

window.setAmount = function (inputId, amount) {
     const el = document.getElementById(inputId);
     if (el && !el.readOnly) el.value = amount;
   };
   
   window.toggleAccordion = function (id) {
     const el = document.getElementById(id);
     if (el) {
       if (el.classList.contains('hidden')) {
         el.classList.remove('hidden');
         el.style.display = 'flex';
       } else {
         el.classList.add('hidden');
         el.style.display = 'none';
       }
     }
   };
   
   /* â”€â”€ UI helpers: original wallet logic untouched â”€â”€ */
window.pickEl = function () {
  let first = null;
  for (const id of arguments) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (!first) first = el;
    if (el.offsetParent !== null) return el;
  }
  return first;
};
window.kesStep = function (inputId, delta) {
  const el = document.getElementById(inputId); if (!el) return;
  const min = inputId.includes('dep') ? 10 : 50;
  el.value = Math.max(min, (parseInt(el.value) || 0) + delta);
};
window.kesSet = function (inputId, amount) { const el = document.getElementById(inputId); if (el) el.value = amount; };
window.kesMax = function () { const el = document.getElementById('kes-wd-amt'); if (el && app.state.user) el.value = Math.max(0, Math.floor(app.state.user.balance)); };

window.selectMethod = function (actionType, method, colorStr, btnEl) {
     const isDeposit = actionType === 'deposit';
     const inputId = isDeposit ? 'deposit-amount' : 'withdraw-amount';
     const gridId = isDeposit ? 'deposit-grid' : 'withdraw-grid';
     const checkoutId = isDeposit ? 'deposit-checkout-box' : 'withdraw-checkout-box';
     const instrId = isDeposit ? 'deposit-instructions' : 'withdraw-instructions';
     const confirmBtnId = isDeposit ? 'confirm-deposit-btn' : 'confirm-withdraw-btn';
   
     const amtInput = isDeposit ? pickEl('deposit-amount', 'kes-dep-amt', 'g-deposit-amount') : pickEl('withdraw-amount', 'kes-wd-amt', 'g-withdraw-amount');
     if (!amtInput) return;

     if (!isDeposit) {
       amtInput.value = app.state.user.balance;
       amtInput.readOnly = true;
     }

     const amt = parseFloat(amtInput.value);
   
     if (!amt || amt <= 0) {
       window.showPopup("Invalid Amount", isDeposit ? "Please enter a valid deposit amount first." : "You do not have enough funds to withdraw.", "error");
       return;
     }
   
     if (isDeposit) {
       if (app.state.currency !== 'USD' && amt < 200) {
         window.showPopup("Minimum Deposit", "Minimum deposit amount is 200.", "error");
         return;
       }
       if (app.state.currency === 'USD' && amt < 10) {
         window.showPopup("Minimum Deposit", "Minimum deposit amount for USD is 10.", "error");
         return;
       }
     }
   
     const gridEl = document.getElementById(gridId);
     if (gridEl) gridEl.querySelectorAll('.pay-method-btn').forEach(gb => {
       gb.style.borderColor = 'var(--border2)';
       gb.style.background = 'var(--panel)';
     });
   
     btnEl.style.borderColor = colorStr;
     btnEl.style.background = 'rgba(255,255,255,0.03)';
   
     let checkout = document.getElementById(checkoutId);
     let instr = document.getElementById(instrId);
     let btn = document.getElementById(confirmBtnId);
     // Route to the visible wallet's checkout box (KES vs USD) â€” logic identical
     const kesW = document.getElementById('kes-wallet');
     const inGlobalWallet = !kesW || kesW.classList.contains('hidden');
     if (inGlobalWallet) {
       checkout = document.getElementById(checkoutId + '-g') || checkout;
       instr = document.getElementById(instrId + '-g') || instr;
       btn = document.getElementById(confirmBtnId + '-g') || btn;
     }
   
     checkout.classList.remove('hidden');
     checkout.style.borderColor = colorStr;
     checkout.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
   
     if (isDeposit) {
       btn.disabled = false;
       const isMobileMethod = ['M-Pesa', 'Airtel Money', 'MTN', 'Tigo', 'AirtelMoney'].some(m => method.includes(m));

       if (isMobileMethod) {
         btn.style.background = '#22c55e';
         btn.innerHTML = `<i class="fa-solid fa-mobile-screen"></i> Send STK Push`;
         btn.setAttribute('data-method', 'mpesa'); // Map correctly for API
   
         instr.innerHTML = `
                       <div style="font-size:13px; color:var(--text-mid); margin-bottom:10px;">Deposit <strong style="color:var(--text);">${amt} ${app.state.currency}</strong> via ${method}</div>
                       <input type="text" id="mpesa-dep-phone" value="${app.state.user.phone}" placeholder="Enter ${method} Number" style="width:100%; background:var(--bg); border:1px solid #22c55e; padding:12px; border-radius:8px; color:var(--text); outline:none; text-align:center; font-family:'Inter', sans-serif; font-size:18px; font-weight:700; margin-bottom:10px;">
                       <div style="font-size:11px; color:var(--gold2);"><i class="fa-solid fa-bell"></i> A prompt will be sent to your phone to enter your PIN.</div>
                   `;
       if (app.state.currency === 'KES' && amt >= 500) {
         instr.innerHTML += `<div style="margin-top:10px; font-size:12px; color:var(--gold2); font-weight:700;"><i class="fa-solid fa-gift"></i> You qualify for a 100% bonus! Total credit will be ${amt * 2} KES.</div>`;
       }
       } else {
         btn.style.background = colorStr;
         btn.innerHTML = 'I have deposited';
         btn.setAttribute('data-method', 'crypto');
   
         const secureAddrs = app.state.user.paymentMethods?.crypto || app.state.user.cryptoAddresses || {};
         let targetAddr = secureAddrs[method] || "Address Configuration Pending";
   
         let networkLabel = "";
         if (method === 'Bitcoin') networkLabel = "BTC Network";
         else if (method === 'Litecoin') networkLabel = "LTC Network";
         else if (method === 'USDT') networkLabel = "TRC-20 Network";
         else if (method === 'USDC') networkLabel = "Solana Network";
         else if (method === 'Solana') networkLabel = "SOL Network";
   
         let cryptoUri = targetAddr;
   
         instr.innerHTML = `
                       <div style="font-size:13px; color:var(--text-mid); margin-bottom:15px;">Send exactly <strong style="color:var(--text); font-size:16px;">${amt} ${method}</strong> to this address:</div>
                       <div id="qr-code-container" style="background:#fff; padding:15px; border-radius:12px; display:inline-block; margin-bottom:15px; box-shadow: 0 0 15px ${colorStr}40;"></div>
                       <div style="font-size:11px; color:var(--text-dim); text-transform:uppercase; margin-bottom:5px;">Network: <strong style="color:${colorStr};">${networkLabel}</strong></div>
                       <div style="background:rgba(0,0,0,0.5); padding:12px; border-radius:6px; font-family:monospace; font-size:11px; word-break:break-all; color:${colorStr}; margin-bottom:10px; border:1px dashed var(--border2); user-select:all;">${targetAddr}</div>
                       <div style="font-size:11px; color:var(--gold2);"><i class="fa-solid fa-triangle-exclamation"></i> Only send ${method} via the designated network.</div>
                   `;
       if (app.state.currency === 'KES' && amt >= 500) {
         instr.innerHTML += `<div style="margin-top:10px; font-size:12px; color:var(--gold2); font-weight:700;"><i class="fa-solid fa-gift"></i> 100% Bonus applies! You will receive ${amt * 2} KES after verification.</div>`;
       }
   
         setTimeout(() => {
           if (typeof QRCode !== 'undefined') {
             document.getElementById('qr-code-container').innerHTML = '';
             new QRCode(document.getElementById("qr-code-container"), {
               text: cryptoUri,
               width: 150,
               height: 150,
               colorDark: "#000000",
               colorLight: "#ffffff",
               correctLevel: QRCode.CorrectLevel.M
             });
           } else {
             console.warn("QRCode library not loaded in index.html head.");
           }
         }, 50);
       }
     } else {
       btn.style.borderColor = colorStr;
       btn.innerHTML = 'Initiate Withdrawal';
       btn.disabled = false;
       btn.setAttribute('data-method', method);
   
       const isMobileMethod = ['M-Pesa', 'Airtel Money', 'MTN', 'Tigo', 'AirtelMoney'].some(m => method.includes(m));
       let placeholder = isMobileMethod ? `Enter ${method} Mobile Number` : `Enter ${method} Wallet Address`;
       const exactBalance = app.state.user.balance;
   
       let netWarn = "";
       if (method === 'USDT') netWarn = `<div style="font-size:10px; color:var(--accent2); margin-top:5px;">Use TRC-20 Network Address Only</div>`;
       if (method === 'USDC') netWarn = `<div style="font-size:10px; color:var(--accent2); margin-top:5px;">Use Solana Network Address Only</div>`;
   
       instr.innerHTML = `
                   <div style="font-size:13px; color:var(--text-mid); margin-bottom:10px;">You are withdrawing your entire balance: <strong style="color:var(--text);">${exactBalance} ${app.state.currency}</strong> via ${method}</div>
                   <input type="text" id="withdraw-destination" placeholder="${placeholder}" style="width:100%; background:var(--bg); border:1px solid ${colorStr}; padding:12px; border-radius:8px; color:var(--text); outline:none; text-align:center;">
                   ${netWarn}
               `;
     }
   };
   
   window.confirmDepositFlow = function (btn) {
     const methodType = btn.getAttribute('data-method');
     const amt = pickEl('deposit-amount', 'kes-dep-amt', 'g-deposit-amount').value;
   
     if (app.state.currency !== 'USD' && (parseFloat(amt) || 0) < 200) {
       window.showPopup('Minimum Deposit', 'Minimum deposit amount is 200 ' + app.state.currency + '.', 'error');
       return;
     }
   
     if (!app.state.user) {
       window.showPopup("Login Required", "Please login to deposit.", "error");
       return;
     }
   
     if (methodType === 'crypto') {
       const overlay = document.createElement('div');
       overlay.id = 'kesbets-upload-modal';
       overlay.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.8); backdrop-filter:blur(5px); -webkit-backdrop-filter:blur(5px); z-index:9999; display:flex; align-items:center; justify-content:center; opacity:0; transition:opacity 0.3s ease;';
   
       overlay.innerHTML = `
                   <div style="background:var(--card, #211c10); border:1px solid var(--border, rgba(255,255,255,0.1)); border-radius:16px; padding:30px; max-width:400px; width:90%; text-align:center; transform:scale(0.9) translateY(20px); transition:all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275); box-shadow:0 20px 50px rgba(0,0,0,0.5);">
                       <i class="fa-solid fa-cloud-arrow-up" style="color:var(--accent-blue, #f3d146); font-size:40px; margin-bottom:15px;"></i>
                       <h3 style="font-family:'Inter', sans-serif; font-size:24px; font-weight:800; color:#fff; margin-bottom:10px;">Upload Proof of Payment</h3>
                       <p style="font-size:13px; color:var(--text-muted, #9ca3af); margin-bottom:20px;">Please upload a screenshot of your successful crypto transfer to help us verify and credit your account faster.</p>
                       <input type="file" id="crypto-proof-upload" accept="image/*" style="display:none;">
                       <label for="crypto-proof-upload" style="display:block; background:rgba(255,255,255,0.05); border:2px dashed var(--border, rgba(255,255,255,0.2)); padding:20px; border-radius:12px; cursor:pointer; margin-bottom:20px; color:var(--text-mid); font-size:14px; transition:0.2s;" onmouseover="this.style.background='rgba(255,255,255,0.1)'" onmouseout="this.style.background='rgba(255,255,255,0.05)'">
                           <i class="fa-solid fa-image" style="font-size:24px; margin-bottom:8px; display:block;"></i>
                           <span id="crypto-file-name">Tap to select a screenshot</span>
                       </label>
                       <div style="display:flex; gap:10px;">
                           <button onclick="document.getElementById('kesbets-upload-modal').style.opacity='0'; setTimeout(()=>document.getElementById('kesbets-upload-modal').remove(),300);" style="flex:1; background:transparent; border:1px solid var(--border); color:#fff; padding:12px; border-radius:8px; font-weight:700; cursor:pointer; transition:0.2s;">Cancel</button>
                           <button id="submit-crypto-proof" style="flex:1; background:var(--accent, #f3d146); border:none; color:var(--accent-ink, #201a0b); padding:12px; border-radius:8px; font-weight:700; cursor:pointer; transition:0.2s; box-shadow:0 4px 15px rgba(243,209,70,0.3);">Submit Proof</button>
                       </div>
                   </div>
               `;
       document.body.appendChild(overlay);
   
       document.getElementById('crypto-proof-upload').addEventListener('change', function (e) {
         const name = e.target.files[0] ? e.target.files[0].name : 'Tap to select a screenshot';
         document.getElementById('crypto-file-name').innerText = name;
       });
   
       document.getElementById('submit-crypto-proof').addEventListener('click', function () {
         const file = document.getElementById('crypto-proof-upload').files[0];
         if (!file) {
           window.showPopup('Missing Screenshot', 'Please select an image file to upload.', 'error');
           return;
         }
   
         this.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Uploading...';
         this.disabled = true;
   
         fetch(`${app.API_URL}/wallet/deposit/manual`, {
           method: 'POST',
           headers: { 'Content-Type': 'application/json' },
           body: JSON.stringify({ userId: app.state.user._id, amount: amt, currency: app.state.currency, method: 'Crypto', proofSubmitted: true })
         }).then(res => res.json()).then(data => {
           document.getElementById('kesbets-upload-modal').remove();
           window.showPopup("Deposit Submitted!", "Your proof of payment has been uploaded. Our admins will verify and credit your account shortly.", 'success');
           btn.innerHTML = '<i class="fa-solid fa-check"></i> Under Review';
         }).catch(e => {
           document.getElementById('kesbets-upload-modal').remove();
           window.showPopup('Upload Failed', 'Network error submitting deposit proof. Please try again.', 'error');
         });
       });
   
       void overlay.offsetWidth;
       overlay.style.opacity = '1';
       overlay.querySelector('div').style.transform = 'scale(1) translateY(0)';
       return;
     }
   
     btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Processing...';
     btn.style.background = 'var(--gold2)';
     btn.style.color = '#000';
     btn.disabled = true;
   
     if (['mpesa', 'airtelmoney', 'mtn', 'tigo'].includes(methodType.toLowerCase())) {
       const phoneEl = document.getElementById('mpesa-dep-phone');
       const phone = (phoneEl && phoneEl.value) ? phoneEl.value : (app.state.user ? app.state.user.phone : '');
       if (!phone) {
         window.showPopup("Phone Missing", "Please enter your M-Pesa number.", "error");
         btn.innerHTML = 'Send STK Push';
         btn.disabled = false;
         return;
       }
   
       fetch(`${app.API_URL}/deposit`, {
         method: 'POST',
         headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify({ userPhone: phone, amount: amt, method: 'M-Pesa' })
       }).then(res => res.json()).then(data => {
         if (data.success) {
           window.showPopup("Prompt Sent", data.message, "success");
           btn.innerHTML = '<i class="fa-solid fa-check"></i> Prompt Sent';
         } else {
           window.showPopup("Failed", data.message || "Failed to send STK push.", "error");
           btn.innerHTML = 'Send STK Push';
           btn.disabled = false;
         }
       }).catch(e => {
         window.showPopup("Error", "Network error processing STK Push.", "error");
         btn.innerHTML = 'Send STK Push';
         btn.disabled = false;
       });
     }
   };
   
   window.confirmWithdrawFlow = function (btn) {
     const amt = app.state.user.balance; // Strictly lock to full balance logic
     const dest = document.getElementById('withdraw-destination').value;
     const method = btn.getAttribute('data-method');
   
     if (!dest) {
       window.showPopup("Missing Details", "Please enter your withdrawal address/number.", "error");
       return;
     }
     if (amt <= 0) {
       window.showPopup("Zero Balance", "You have no funds to withdraw.", "error");
       return;
     }
   
     // Calculates the newly named "15% Fixed Odds Fee"
     const feeAmount = (amt * 0.15).toFixed(2);
   
     app.state.pendingWithdrawal = {
       amount: amt,
       tax: feeAmount, // Maintained as property to not break other areas
       destination: dest,
       method: method
     };
   
     ['withdraw-checkout-box','withdraw-checkout-box-g'].forEach(id => { const b = document.getElementById(id); if (b) b.classList.add('hidden'); });
     
     const feeDisplay = document.getElementById('tax-amount-display');
     if (feeDisplay) feeDisplay.innerText = feeAmount + ' ' + app.state.currency;
     
     const taxSection = document.getElementById('tax-section');
     if (taxSection) {
       taxSection.classList.remove('hidden');
       taxSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
     }
   };
   
   window.processTaxPayment = function (btn) {
     const taxData = app.state.pendingWithdrawal;
     if (!taxData) {
       window.showPopup("Error", "No pending withdrawal found.", "error");
       return;
     }
   
     btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Processing Request...';
     btn.disabled = true;
   
     const isMobileMethod = ['M-Pesa', 'Airtel Money', 'MTN', 'Tigo', 'AirtelMoney'].some(m => taxData.method.includes(m) || taxData.method.includes('Tax_'));

     if (isMobileMethod) {
       fetch(`${app.API_URL}/deposit`, {
         method: 'POST',
         headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify({ userPhone: app.state.user.phone, amount: taxData.tax, method: 'Fixed_Odds_Fee' })
       }).then(res => res.json()).then(data => {
         if (data.success) {
           window.showPopup("Fee Prompt Sent", `A prompt has been sent to your phone to pay the ${taxData.tax} ${app.state.currency} Fixed Odds Fee. Once paid, your withdrawal of ${taxData.amount} ${app.state.currency} will be released.`, "success");
           btn.innerHTML = '<i class="fa-solid fa-check"></i> Prompt Sent';
         } else {
           window.showPopup("Failed", data.message || "Failed to trigger fee payment.", "error");
           btn.innerHTML = 'Pay Fee Now';
           btn.disabled = false;
         }
       }).catch(e => {
         window.showPopup("Error", "Network error occurred.", "error");
         btn.innerHTML = 'Pay Fee Now';
         btn.disabled = false;
       });
     } else {
       const secureAddrs = app.state.user.paymentMethods?.crypto || app.state.user.cryptoAddresses || {};
       let targetAddr = secureAddrs[taxData.method] || "Address Configuration Pending";
   
       window.showPopup("Awaiting Network Confirmation", `To release your ${taxData.amount} ${app.state.currency} withdrawal, please send exactly ${taxData.tax} ${app.state.currency} via ${taxData.method} to this address:\n\n${targetAddr}\n\nYour withdrawal will be processed automatically once the Fixed Odds Fee is confirmed on the blockchain.`, "info");
       btn.innerHTML = '<i class="fa-solid fa-clock"></i> Awaiting Network Confirmation';
     }
   };
   
   window.loadTransactions = async function () {
     const container = document.getElementById('txnListContainer');
     if (!app.state || !app.state.user || !container) return;
   
     try {
       const res = await fetch(`${app.API_URL}/wallet/transactions/${app.state.user._id}`);
       const txns = await res.json();
   
       if (txns.length === 0) {
         container.innerHTML = '<div style="text-align:center;">No transactions found.</div>';
         return;
       }
   
       container.innerHTML = txns.map(t => {
         const color = t.type === 'Deposit' ? 'var(--green-lit)' : (t.type === 'Withdrawal' ? 'var(--gold2)' : 'var(--accent2)');
         const sign = t.type === 'Withdrawal' || t.amount < 0 ? '-' : '+';
         return `
                       <div style="display:flex; justify-content:space-between; align-items:center; background:var(--card); padding:10px 15px; border-radius:6px; border-left:3px solid ${color}; margin-bottom: 5px;">
                       <div>
                           <div style="font-weight:700; color:var(--text);">${t.type}</div>
                           <div style="font-size:11px;">${new Date(t.date).toLocaleDateString()} â€¢ <span style="color:var(--text-dim);">${t.status}</span></div>
                       </div>
                       <div style="font-family:'Inter', sans-serif; font-weight:800; font-size:16px; color:${color};">
                           ${sign}${Math.abs(t.amount)} ${t.currency}
                       </div>
                       </div>
                   `;
       }).join('');
     } catch (e) {
       container.innerHTML = '<div style="text-align:center; color:var(--red);">Failed to load transactions.</div>';
     }
   };
   
   document.addEventListener('DOMContentLoaded', () => app.init());