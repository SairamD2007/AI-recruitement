let currentUser = null;
let regActiveRole = 'candidate';
let currentCaptcha = "";
let currentJobApplying = null;

// Advanced Interview & Proctoring state variables
let pendingApplicationData = null; 
let currentInterviewQuestions = [];
let currentQuestionIndex = 0;
let interviewScores = [];

// Proctoring specific
let localStream = null;
let cheatWarnings = 0;
let isInterviewActive = false;

// Speech specific
let speechRec = null;
let isListening = false;

// --- HIGH-CAPACITY DATABASE MANAGEMENT (INDEXEDDB) ---
const DB_NAME = 'HavelocAI_DB';
const STORE_NAME = 'app_state';

function initDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onerror = event => reject("IndexedDB error: " + event.target.errorCode);
        request.onupgradeneeded = event => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
        };
        request.onsuccess = event => resolve(event.target.result);
    });
}

async function getDB() {
    const db = await initDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readonly');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.get('main_db');
        
        request.onsuccess = () => {
            if (request.result) resolve(request.result);
            else {
                const defaultDB = { users: [], applications: [], dynamicJobs: {}, companyJobs: [] };
                saveDB(defaultDB).then(() => resolve(defaultDB));
            }
        };
        request.onerror = () => reject(request.error);
    });
}

async function saveDB(data) {
    const db = await initDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.put(data, 'main_db');
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
    });
}

async function resetDatabase() {
    if(confirm("Factory Reset: Are you sure you want to delete all data?")) {
        const emptyDB = { users: [], applications: [], dynamicJobs: {}, companyJobs: [] };
        await saveDB(emptyDB);
        showToast("Database reset successfully!", "success");
        setTimeout(() => { location.reload(); }, 1500);
    }
}

// --- Utilities ---
function showToast(msg, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<span>${msg}</span><span onclick="this.parentElement.remove()" style="cursor:pointer; margin-left:10px;">×</span>`;
    container.appendChild(toast);
    setTimeout(() => { if(toast) toast.remove(); }, 4000);
}

function showView(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const targetView = document.getElementById(viewId);
    if (targetView) {
        targetView.classList.add('active');
        if (targetView.id !== 'app-main' && targetView.closest('#app-main')) {
            document.getElementById('app-main').classList.add('active');
        }
    }
    if(viewId === 'view-signup') generateCaptcha();
}

function toggleDropdown(event) { event.stopPropagation(); document.getElementById('userDropdown').classList.toggle('show'); }
window.onclick = function(event) {
    if (!event.target.closest('#profileBtn')) {
        const dropdown = document.getElementById('userDropdown');
        if (dropdown && dropdown.classList.contains('show')) dropdown.classList.remove('show');
    }
}
function closeDropdown() {
    const dropdown = document.getElementById('userDropdown');
    if (dropdown) dropdown.classList.remove('show');
}

// --- Auth & Signup ---
function setRegRole(role) {
    regActiveRole = role;
    document.getElementById('tab-reg-candidate').classList.toggle('active', role === 'candidate');
    document.getElementById('tab-reg-company').classList.toggle('active', role === 'company');
    document.getElementById('reg-candidate-fields').style.display = role === 'candidate' ? 'block' : 'none';
    document.getElementById('reg-company-fields').style.display = role === 'company' ? 'block' : 'none';
}

function generateCaptcha() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    currentCaptcha = "";
    for(let i=0; i<5; i++) currentCaptcha += chars.charAt(Math.floor(Math.random() * chars.length));
    document.getElementById('captcha-display').innerText = currentCaptcha.split('').join(' ');
}

async function handleSignup() {
    const pass = document.getElementById('reg-pass').value;
    const confirm = document.getElementById('reg-pass-confirm').value;
    const captcha = document.getElementById('reg-captcha').value;

    if(!pass || pass !== confirm) return showToast("Passwords do not match or empty", "error");
    if(captcha.toUpperCase() !== currentCaptcha) return showToast("Invalid Captcha", "error");

    let db = await getDB();
    let newUser = { role: regActiveRole, pass: pass, bio: '', skills: '', profilePic: null };

    if (regActiveRole === 'candidate') {
        newUser.firstName = document.getElementById('reg-fname').value;
        newUser.lastName = document.getElementById('reg-lname').value;
        newUser.email = document.getElementById('reg-email').value;
        newUser.phone = document.getElementById('reg-phone').value;
        newUser.dob = document.getElementById('reg-dob').value;
        newUser.resumeData = null;
        if(!newUser.firstName || !newUser.email) return showToast("Required fields missing", "error");
    } else {
        newUser.companyName = document.getElementById('reg-company-name').value;
        newUser.email = document.getElementById('reg-company-email').value;
        newUser.empId = document.getElementById('reg-emp-id').value;
        if(!newUser.companyName || !newUser.email) return showToast("Required fields missing", "error");
    }

    if(db.users.find(u => u.email === newUser.email)) return showToast("Email already exists", "error");

    db.users.push(newUser);
    await saveDB(db);
    showToast("Account Created successfully!");
    showView('view-login');
}

async function handleLogin() {
    const email = document.getElementById('login-email').value;
    const pass = document.getElementById('login-pass').value;
    
    let db = await getDB();
    let user = db.users.find(u => u.email === email && u.pass === pass);

    if(!user) return showToast("Invalid Credentials", "error");
    currentUser = user;
    
    document.getElementById('nav-user-name').innerText = currentUser.role === 'candidate' ? currentUser.firstName : currentUser.companyName;
    
    if(currentUser.role === 'candidate' && !currentUser.skills) {
        showToast("Please complete your profile and add skills to enable AI matching.", "info");
        showProfile();
    } else {
        showDashboard();
    }
}

function showDashboard() {
    closeDropdown();
    showView('view-dashboard');
    if (currentUser.role === 'candidate') renderCandidateDashboard();
    else renderCompanyDashboard();
}

// --- Candidate Dashboard & AI Matching ---
async function renderCandidateDashboard() {
    const db = await getDB();
    const dashContent = document.getElementById('dashboard-content');
    
    const badgeClass = currentUser.resumeData ? "status-badge status-success" : "status-badge status-pending";
    const badgeText = currentUser.resumeData ? "Resume Active ✅" : "Resume Missing";
    const avatarStyle = currentUser.profilePic ? `background-image: url('${currentUser.profilePic}'); color: transparent;` : '';
    const initial = currentUser.firstName ? currentUser.firstName[0] : '?';

    let html = `
        <div class="card" style="margin-bottom: 2rem;">
            <div class="profile-header">
                <div class="avatar-large" style="${avatarStyle}">${initial}</div>
                <div>
                    <h2>Hello, ${currentUser.firstName} ${currentUser.lastName}</h2>
                    <div class="${badgeClass}">${badgeText}</div>
                    <div class="status-badge status-ai">AI Analysis Active ✨</div>
                </div>
            </div>
            <div class="dash-details-grid">
                <div class="dash-detail-item"><strong>Email Address</strong><p>${currentUser.email}</p></div>
                <div class="dash-detail-item"><strong>Phone Number</strong><p>${currentUser.phone || 'Not set'}</p></div>
                <div class="dash-detail-item"><strong>Date of Birth</strong><p>${currentUser.dob || 'Not set'}</p></div>
                <div class="dash-detail-item"><strong>Detected Core Skills</strong><p>${currentUser.skills || 'None detected yet. Update profile.'}</p></div>
            </div>
            ${currentUser.resumeData ? `<button class="btn btn-outline" style="width: auto; margin-top:1.5rem;" onclick="viewResume('${currentUser.email}')">📄 View Uploaded Resume</button>` : ''}
        </div>
    `;

    if (currentUser.skills) {
        html += `
            <h3 style="display:flex; align-items:center; gap:10px; margin-top: 2rem;">
                <span style="color:var(--ai-glow);">✨</span> Live Company Matches
            </h3>
            <div class="job-grid">
        `;

        let cSkills = currentUser.skills.toLowerCase().split(',').map(s=>s.trim()).filter(s=>s);
        
        let matchedCompanyJobs = (db.companyJobs || []).filter(job => {
            let jReqs = job.reqs.toLowerCase();
            return cSkills.some(skill => jReqs.includes(skill));
        });

        if(matchedCompanyJobs.length === 0) {
            html += `<p style="grid-column: 1/-1; color: var(--text-muted);">No companies have posted jobs matching your skills yet. Check back later!</p>`;
        } else {
            matchedCompanyJobs.forEach(job => {
                const hasApplied = db.applications.some(app => app.jobId === job.id && app.candidateEmail === currentUser.email);
                
                html += `
                    <div class="job-card ai-matched" style="border: 1px solid var(--primary);">
                        <span class="status-badge status-ai">Real Company Hiring</span>
                        <h4 style="margin:10px 0 5px;">${job.title}</h4>
                        <p style="color:var(--text-muted); font-size: 0.9rem; font-weight:600;">${job.company}</p>
                        <p style="font-size: 0.85rem; margin: 10px 0;"><strong>Required Skills:</strong> ${job.reqs}</p>
                        ${hasApplied ? 
                            `<button class="btn btn-outline" style="margin-top:15px; opacity:0.6;" disabled>Application Sent ✓</button>` : 
                            `<button class="btn btn-primary" style="margin-top:15px;" onclick='openApplyForm(${JSON.stringify(job)})'>Apply & Interview</button>`
                        }
                    </div>
                `;
            });
        }
        html += `</div>`;
    }
    dashContent.innerHTML = html;
}

// --- ENHANCED Company Dashboard & Job Sorting ---
async function renderCompanyDashboard() {
    const dashContent = document.getElementById('dashboard-content');
    let db = await getDB();
    
    let companyApps = db.applications.filter(app => app.company === currentUser.companyName);
    let myJobs = (db.companyJobs || []).filter(job => job.company === currentUser.companyName);

    const totalApps = companyApps.length;
    const passedApps = companyApps.filter(app => app.aiStatus === 'Passed').length;
    const rejectedApps = companyApps.filter(app => app.aiStatus === 'Rejected').length;

    let html = `
        <div class="profile-header" style="margin-bottom: 1rem;">
            <div>
                <h2>${currentUser.companyName} Recruitment Portal</h2>
                <div class="status-badge status-ai">AI Insights Active</div>
            </div>
        </div>

        <div class="card" style="margin-bottom: 2rem; background: #f8fafc;">
            <h3 style="margin-bottom: 15px;">Post a New Job Requirement</h3>
            <div class="form-grid" style="align-items: end;">
                <div>
                    <label>Job Title</label>
                    <input type="text" id="new-job-title" placeholder="e.g. Backend Developer" style="margin-bottom:0;">
                </div>
                <div>
                    <label>Required Skills (Comma separated)</label>
                    <input type="text" id="new-job-reqs" placeholder="e.g. Python, Django, SQL" style="margin-bottom:0;">
                </div>
            </div>
            <button class="btn btn-primary" style="width: auto; margin-top: 15px;" onclick="postCompanyJob()">Post Job to Network</button>
        </div>

        <div class="analytics-grid">
            <div class="metric-card">
                <div class="metric-value">${totalApps}</div>
                <div class="metric-title">Total Candidates</div>
            </div>
            <div class="metric-card" style="border-bottom: 4px solid var(--success);">
                <div class="metric-value" style="color: var(--success);">${passedApps}</div>
                <div class="metric-title">AI Screen Passed</div>
            </div>
            <div class="metric-card" style="border-bottom: 4px solid var(--error);">
                <div class="metric-value" style="color: var(--error);">${rejectedApps}</div>
                <div class="metric-title">AI Screen Rejected</div>
            </div>
        </div>
    `;

    if (myJobs.length === 0) {
        html += `<h3 style="margin-top: 2rem;">Your Active Listings</h3><p style="color:var(--text-muted);">You haven't posted any jobs yet. Post one above to start gathering applicants.</p>`;
    } else {
        myJobs.forEach(job => {
            html += `
                <div class="company-job-section">
                    <div class="company-job-header">
                        <div>
                            <h3 style="margin:0; color: var(--primary);">${job.title}</h3>
                            <span style="font-size: 0.85rem; color: var(--text-muted);">Required: ${job.reqs}</span>
                        </div>
                        <button class="btn btn-outline" style="width: auto; padding: 5px 15px; border-color: var(--error); color: var(--error);" onclick="deleteJob('${job.id}')">Close Job</button>
                    </div>
                    <div class="job-grid">
            `;

            let appsForThisJob = companyApps.filter(app => app.jobId === job.id);
            appsForThisJob.sort((a, b) => b.aiScore - a.aiScore); 

            if(appsForThisJob.length === 0) {
                html += `<p style="color:var(--text-muted); grid-column: 1/-1;">No candidates have applied to this specific role yet.</p>`;
            } else {
                appsForThisJob.forEach(app => {
                    const candidateInfo = db.users.find(u => u.email === app.candidateEmail);
                    const pic = candidateInfo && candidateInfo.profilePic ? `<img src="${candidateInfo.profilePic}" style="width:45px; height:45px; border-radius:50%; object-fit:cover; border: 2px solid var(--border);">` : `<div style="width:45px;height:45px;background:var(--primary);color:white;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:bold;">${app.candidateName[0]}</div>`;
                    
                    let extraData = app.status === 'student' ? `<strong>Student:</strong> ${app.degree} in ${app.course}` : `<strong>Pro:</strong> ${app.experience} years exp`;

                    let gradeClass = 'grade-average';
                    if(app.interviewGrade === 'Very Good') gradeClass = 'grade-very-good';
                    if(app.interviewGrade === 'Good') gradeClass = 'grade-good';
                    if(app.interviewGrade === 'Poor') gradeClass = 'grade-poor';

                    let passBadge = app.aiStatus === 'Passed' ? `<span class="status-badge status-success">Interview Passed</span>` : `<span class="status-badge status-error">Interview Rejected</span>`;
                    let cheatFlag = app.cheated ? `<div style="color:white; background:var(--error); padding:2px 5px; font-size:0.7rem; font-weight:bold; border-radius:4px; margin-top:5px; display:inline-block;">⚠️ PROCTOR WARNING</div>` : '';

                    html += `
                        <div class="job-card" style="display:flex; flex-direction:column; ${app.cheated ? 'border: 2px solid var(--error);' : ''}">
                            <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:10px;">
                                ${pic}
                                <div style="text-align:right;">
                                    <div style="font-size: 1.8rem; font-weight: 800; color: var(--ai-glow); line-height: 1;">${app.aiScore}<span style="font-size:1rem; color:var(--text-muted)">/100</span></div>
                                    <div class="${gradeClass}" style="font-size: 0.8rem; text-transform: uppercase;">${app.interviewGrade}</div>
                                </div>
                            </div>
                            
                            <h4 style="margin:5px 0 2px;">${app.candidateName}</h4>
                            ${cheatFlag}
                            <div style="margin: 10px 0;">${passBadge}</div>

                            <p style="color:var(--text-main); font-size:0.85rem; margin: 10px 0; background:#f1f5f9; padding:8px; border-radius:6px; border-left: 3px solid var(--primary);">${extraData}</p>
                            
                            <div style="display:flex; gap:10px; margin-top:15px; padding-top: 15px; border-top: 1px solid var(--border);">
                                ${app.hasResume ? `<button class="btn btn-primary" style="padding:0.5rem; font-size:0.8rem; flex:1;" onclick="viewResume('${app.candidateEmail}')">Resume</button>` : `<button class="btn btn-outline" style="padding:0.5rem; font-size:0.8rem; flex:1;" disabled>No Resume</button>`}
                                <button class="btn btn-outline" style="padding:0.5rem; font-size:0.8rem; flex:1;" onclick="alert('Sending email to ${app.candidateEmail}')">Contact</button>
                            </div>
                        </div>
                    `;
                });
            }
            html += `</div></div>`;
        });
    }

    dashContent.innerHTML = html;
}

async function postCompanyJob() {
    const title = document.getElementById('new-job-title').value;
    const reqs = document.getElementById('new-job-reqs').value;
    if(!title || !reqs) return showToast("Please fill both title and requirements", "error");

    let db = await getDB();
    if(!db.companyJobs) db.companyJobs = [];
    
    db.companyJobs.push({
        id: `cjob_${Date.now()}`,
        company: currentUser.companyName,
        title: title,
        reqs: reqs
    });

    await saveDB(db);
    showToast("Job posted successfully! Candidates will now see it.");
    renderCompanyDashboard();
}

async function deleteJob(jobId) {
    if(confirm("Are you sure you want to close this job listing?")) {
        let db = await getDB();
        db.companyJobs = db.companyJobs.filter(j => j.id !== jobId);
        await saveDB(db);
        renderCompanyDashboard();
    }
}

// --- Application Flow ---
function toggleStatusFields() {
    const status = document.getElementById('apply-status').value;
    document.getElementById('apply-student-fields').classList.toggle('show', status === 'student');
    document.getElementById('apply-employee-fields').classList.toggle('show', status === 'employee');
}

function openApplyForm(jobData) {
    currentJobApplying = jobData;
    showView('view-apply');
    
    document.getElementById('apply-job-title').innerText = jobData.title;
    document.getElementById('apply-job-company').innerText = `Hiring Company: ${jobData.company}`;
    
    document.getElementById('apply-cover-letter').value = "";
    document.getElementById('apply-phone').value = currentUser.phone || '';
    document.getElementById('apply-status').value = '';
    document.getElementById('apply-degree').value = '';
    document.getElementById('apply-course').value = '';
    document.getElementById('apply-marks').value = '';
    document.getElementById('apply-experience').value = '';
    toggleStatusFields();

    const resumeSection = document.getElementById('apply-resume-section');
    if (currentUser.resumeData) {
        resumeSection.innerHTML = `<div style="padding: 12px; background: #dcfce7; color: #166534; border-radius: 8px; font-weight: 600;">✅ Resume attached from profile.</div>`;
    } else {
        resumeSection.innerHTML = `<label style="color: var(--error);">No resume found. Upload one to proceed:</label><input type="file" id="apply-resume-upload" accept=".pdf">`;
    }
}

// --- ADVANCED AI INTERVIEW WITH PROCTORING & VOICE ---
async function submitApplicationAndStartInterview() {
    const letter = document.getElementById('apply-cover-letter').value;
    const phone = document.getElementById('apply-phone').value;
    const status = document.getElementById('apply-status').value;
    
    if(!status || !phone) return showToast("Please fill your status and contact number", "error");

    pendingApplicationData = {
        jobId: currentJobApplying.id,
        jobTitle: currentJobApplying.title,
        company: currentJobApplying.company,
        candidateEmail: currentUser.email,
        candidateName: `${currentUser.firstName} ${currentUser.lastName}`,
        phone: phone,
        status: status,
        coverLetter: letter,
        dateApplied: new Date().toISOString(),
        cheated: false 
    };

    if (status === 'student') {
        pendingApplicationData.degree = document.getElementById('apply-degree').value;
        pendingApplicationData.course = document.getElementById('apply-course').value;
        pendingApplicationData.marks = document.getElementById('apply-marks').value;
        if(!pendingApplicationData.degree || !pendingApplicationData.course) return showToast("Please fill academic details", "error");
    } else {
        pendingApplicationData.experience = document.getElementById('apply-experience').value;
        if(!pendingApplicationData.experience) return showToast("Please enter years of experience", "error");
    }

    let resumeString = currentUser.resumeData;
    if (!resumeString) {
        const uploadEl = document.getElementById('apply-resume-upload');
        if(!uploadEl || !uploadEl.files.length) return showToast("Please upload a resume", "error");
        resumeString = await toBase64(uploadEl.files[0]);
        currentUser.resumeData = resumeString; 
    }
    pendingApplicationData.hasResume = !!resumeString;

    generateAdvancedQuestions(currentJobApplying.reqs);
    startInterviewCountdown();
}

function generateAdvancedQuestions(requirements) {
    const reqsLower = requirements.toLowerCase();
    const allQuestions = [];
    
    const advQuestions = {
        'java': [
            'How would you design a scalable rate-limiting API in Java using Spring Boot?', 
            'Explain a scenario where a memory leak could occur in Java despite Garbage Collection, and how you would debug it.', 
            'In a microservices architecture, how do you handle distributed transactions across multiple Java services?'
        ],
        'python': [
            'How would you optimize a Python script that is processing a 10GB CSV file and running out of memory?', 
            'Explain the Global Interpreter Lock (GIL) in Python. How would you design a CPU-bound application to bypass it?', 
            'Design the backend schema and endpoints for a URL shortener service using Django/FastAPI.'
        ],
        'react': [
            'How would you architect the global state for a massive e-commerce site in React to prevent unnecessary re-renders?', 
            'Explain how you would implement Server-Side Rendering (SSR) for a React app and the trade-offs involved.', 
            'Describe a complex custom Hook you would write to handle real-time WebSocket data.'
        ],
        'javascript': [
            'Explain the JavaScript Event Loop in detail. How do Microtasks and Macrotasks differ?',
            'Write an algorithm to deep clone a highly nested object containing functions and circular references.'
        ],
        'sql': [
            'Your production database query is taking 30 seconds to run. Walk me through the exact steps you take to optimize it.', 
            'Explain the difference between optimistic and pessimistic locking in database concurrency.'
        ],
        'generic': [
            'Design a scalable system architecture for a ride-sharing app like Uber. Focus on data flow.',
            'How do you ensure a high-traffic web application remains highly available during deployment?',
            'Explain a time your code broke production. What was the post-mortem process?',
            'Describe how you would implement robust authentication and authorization using JWTs and refresh tokens.'
        ]
    };

    Object.keys(advQuestions).forEach(skill => {
        if(reqsLower.includes(skill)) allQuestions.push(...advQuestions[skill]);
    });

    let genericPool = [...advQuestions['generic']];
    while(allQuestions.length < 6 && genericPool.length > 0) {
        const randIndex = Math.floor(Math.random() * genericPool.length);
        allQuestions.push(genericPool[randIndex]);
        genericPool.splice(randIndex, 1);
    }

    currentInterviewQuestions = allQuestions.sort(() => 0.5 - Math.random()).slice(0, 6);
    currentQuestionIndex = 0;
    interviewScores = [];
}

async function startWebcam() {
    try {
        localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        document.getElementById('webcam-feed').srcObject = localStream;
    } catch (err) {
        showToast("Camera/Mic access denied! Proctoring requires media access.", "error");
    }
}

function stopWebcam() {
    if(localStream) {
        localStream.getTracks().forEach(track => track.stop());
        document.getElementById('webcam-feed').srcObject = null;
    }
}

document.addEventListener("visibilitychange", () => {
    if (isInterviewActive && document.hidden) {
        cheatWarnings++;
        document.getElementById('proctor-warning').innerText = `⚠️ PROCTOR WARNING: Tab switching detected! (${cheatWarnings}/3)`;
        showToast(`WARNING: Do not leave the interview tab! (${cheatWarnings}/3)`, "warning");
        
        if(cheatWarnings >= 3) {
            showToast("INTERVIEW TERMINATED DUE TO RULES VIOLATION.", "error");
            pendingApplicationData.cheated = true; 
            finishInterview(true); 
        }
    }
});

function readQuestionOutLoud() {
    window.speechSynthesis.cancel(); 
    const text = document.getElementById('interview-question-text').innerText;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.95; 
    window.speechSynthesis.speak(utterance);
}

function toggleDictation() {
    const btn = document.getElementById('mic-btn');
    const statusText = document.getElementById('speech-status');
    
    if (isListening) {
        if(speechRec) speechRec.stop();
        btn.innerHTML = "🎤 Click to Speak Answer";
        btn.style.background = "#ef4444";
        statusText.innerText = "";
        isListening = false;
    } else {
        if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
            showToast("Speech recognition not supported in this browser.", "error");
            return;
        }
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        speechRec = new SpeechRecognition();
        speechRec.continuous = true;
        speechRec.interimResults = true;
        
        speechRec.onstart = function() {
            isListening = true;
            btn.innerHTML = "🛑 Stop Listening";
            btn.style.background = "#3b82f6";
            statusText.innerText = "Transcribing...";
        };

        speechRec.onresult = function(event) {
            let finalTranscript = '';
            for (let i = event.resultIndex; i < event.results.length; ++i) {
                if (event.results[i].isFinal) {
                    finalTranscript += event.results[i][0].transcript + ' ';
                }
            }
            if(finalTranscript) {
                const box = document.getElementById('interview-answer-box');
                box.value = box.value + " " + finalTranscript;
            }
        };

        speechRec.onerror = function(event) {
            showToast("Microphone error. Please type your answer.", "warning");
            toggleDictation(); 
        };

        speechRec.start();
    }
}

function startInterviewCountdown() {
    showView('view-interview');
    document.getElementById('interview-prep').style.display = 'block';
    document.getElementById('interview-active').style.display = 'none';
    document.getElementById('proctor-warning').innerText = "";
    cheatWarnings = 0;

    startWebcam(); 

    let count = 3;
    const counterEl = document.getElementById('interview-countdown');
    counterEl.innerText = count;

    const interval = setInterval(() => {
        count--;
        if(count > 0) {
            counterEl.innerText = count;
        } else {
            clearInterval(interval);
            document.getElementById('interview-prep').style.display = 'none';
            document.getElementById('interview-active').style.display = 'block';
            isInterviewActive = true;
            loadNextQuestion();
        }
    }, 1000);
}

function loadNextQuestion() {
    if(currentQuestionIndex >= 6) {
        finishInterview();
        return;
    }
    window.speechSynthesis.cancel(); 
    if(isListening) toggleDictation(); 

    document.getElementById('interview-progress').innerText = `Question ${currentQuestionIndex + 1} of 6`;
    document.getElementById('interview-question-text').innerText = currentInterviewQuestions[currentQuestionIndex];
    document.getElementById('interview-answer-box').value = '';
    
    setTimeout(() => { readQuestionOutLoud(); }, 500);
}

function submitInterviewAnswer() {
    const answerText = document.getElementById('interview-answer-box').value;
    if(answerText.trim().length < 5) return showToast("Please provide a more detailed answer.", "warning");

    const score = evaluateAnswerRealTime(answerText, currentJobApplying.reqs);
    interviewScores.push(score);

    currentQuestionIndex++;
    loadNextQuestion();
}

function evaluateAnswerRealTime(answer, jobReqs) {
    let score = 30; 
    let words = answer.trim().split(/\s+/).length;
    
    if(words > 50) score += 30;
    else if(words > 25) score += 20;
    else if(words > 10) score += 10;

    const techKeywords = ['scalability', 'latency', 'optimize', 'cache', 'database', 'transaction', 'asynchronous', 'thread', 'memory', 'algorithm', 'complexity', 'deployment', 'microservices', 'api', 'security', 'token', 'authorization', 'state', 'component', 'render'];
    
    const reqWords = jobReqs.toLowerCase().split(',').map(s=>s.trim());
    techKeywords.push(...reqWords);

    let lowerAns = answer.toLowerCase();
    let keywordHits = 0;
    
    techKeywords.forEach(kw => {
        if(lowerAns.includes(kw)) keywordHits++;
    });

    score += (keywordHits * 5);
    if(score > 100) score = 100;
    return score;
}

async function finishInterview(forcedFail = false) {
    isInterviewActive = false;
    stopWebcam();
    window.speechSynthesis.cancel();
    if(isListening) toggleDictation();

    showToast("AI Analysis Complete. Submitting data to employer...", "info");
    
    let finalScore = 0;
    let grade = "Poor";
    let aiStatus = "Rejected";

    if(forcedFail) {
        finalScore = 0;
        grade = "Disqualified";
        aiStatus = "Rejected";
    } else {
        let total = 0;
        for(let i=0; i<interviewScores.length; i++) total += interviewScores[i];
        finalScore = Math.floor(total / 6);

        if (finalScore >= 85) { grade = "Very Good"; aiStatus = "Passed"; }
        else if (finalScore >= 70) { grade = "Good"; aiStatus = "Passed"; }
        else if (finalScore >= 55) { grade = "Average"; aiStatus = "Rejected"; }
    }

    pendingApplicationData.aiScore = finalScore;
    pendingApplicationData.interviewGrade = grade;
    pendingApplicationData.aiStatus = aiStatus;

    let db = await getDB();
    db.applications.push(pendingApplicationData);
    let idx = db.users.findIndex(u => u.email === currentUser.email);
    db.users[idx] = currentUser;
    await saveDB(db);

    setTimeout(() => {
        if(forcedFail) showToast(`Application Rejected due to rule violations.`, 'error');
        else showToast(`Interview Submitted successfully!`, 'success');
        showDashboard();
    }, 1500);
}

function showProfile() {
    closeDropdown();
    showView('view-profile');
    
    const pContent = document.getElementById('profile-edit-content');
    let commonHTML = `<label>Profile Picture</label><input type="file" id="prof-pic-file" accept="image/*"><label>Bio / Summary</label><textarea id="prof-bio" rows="4">${currentUser.bio || ''}</textarea>`;

    if (currentUser.role === 'candidate') {
        pContent.innerHTML = `
            <div class="form-grid">
                <div><label>First Name</label><input type="text" id="prof-fname" value="${currentUser.firstName}"></div>
                <div><label>Last Name</label><input type="text" id="prof-lname" value="${currentUser.lastName}"></div>
            </div>
            <div class="form-grid">
                <div><label>Phone Number</label><input type="tel" id="prof-phone" value="${currentUser.phone || ''}"></div>
                <div><label>Date of Birth</label><input type="date" id="prof-dob" value="${currentUser.dob || ''}"></div>
            </div>
            ${commonHTML}
            <div style="background: #f8fafc; padding: 1rem; border-radius: 8px; border: 1px dashed var(--ai-glow); margin: 1.5rem 0;">
                <label style="color: var(--ai-glow);">Technical Skills for AI Matching</label>
                <input type="text" id="prof-skills" value="${currentUser.skills || ''}" placeholder="e.g. Java, Python, HTML, CSS">
            </div>
            <label>Upload/Update Resume (PDF)</label><input type="file" id="prof-resume-file" accept=".pdf">
        `;
    } else {
        pContent.innerHTML = `<div class="form-grid"><div><label>Company Name</label><input type="text" id="prof-cname" value="${currentUser.companyName}"></div><div><label>Employee ID</label><input type="text" id="prof-empid" value="${currentUser.empId}"></div></div>${commonHTML}`;
    }
}

async function saveProfileChanges() {
    try {
        let db = await getDB();
        let idx = db.users.findIndex(u => u.email === currentUser.email);
        
        const picInput = document.getElementById('prof-pic-file');
        if(picInput && picInput.files.length > 0) currentUser.profilePic = await toBase64(picInput.files[0]);

        currentUser.bio = document.getElementById('prof-bio').value;

        if (currentUser.role === 'candidate') {
            currentUser.firstName = document.getElementById('prof-fname').value;
            currentUser.lastName = document.getElementById('prof-lname').value;
            currentUser.phone = document.getElementById('prof-phone').value;
            currentUser.dob = document.getElementById('prof-dob').value;
            currentUser.skills = document.getElementById('prof-skills').value;
            
            const resumeInput = document.getElementById('prof-resume-file');
            if(resumeInput && resumeInput.files.length > 0) currentUser.resumeData = await toBase64(resumeInput.files[0]);

            db.users[idx] = currentUser;
            await saveDB(db);

            showToast("Profile Updated. System is matching jobs...", "info");
            showDashboard();
        } else {
            currentUser.companyName = document.getElementById('prof-cname').value;
            currentUser.empId = document.getElementById('prof-empid').value;
            db.users[idx] = currentUser;
            await saveDB(db);
            showToast("Company Profile Updated");
            showDashboard();
        }

        document.getElementById('nav-user-name').innerText = currentUser.role === 'candidate' ? currentUser.firstName : currentUser.companyName;
    } catch (error) { showToast("Failed to save profile changes.", "error"); }
}

const toBase64 = file => new Promise((res, rej) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => res(reader.result);
    reader.onerror = e => rej(e);
});

async function viewResume(email) {
    let db = await getDB();
    let user = db.users.find(u => u.email === email);
    if(!user || !user.resumeData) return showToast("No resume found", "error");
    const newTab = window.open();
    newTab.document.write(`<iframe src="${user.resumeData}" frameborder="0" style="width:100%; height:100vh;" allowfullscreen></iframe>`);
}

function handleLogout() { location.reload(); }