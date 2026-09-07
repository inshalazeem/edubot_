// Check if user is logged in
const token = localStorage.getItem('eduBotToken');
if (!token) {
    window.location.href = '/login.html';
}

const chatBox = document.getElementById('chat-box');
const userInput = document.getElementById('user-input');
const sendBtn = document.getElementById('send-btn');
const logoutBtn = document.getElementById('logout-btn');

logoutBtn.addEventListener('click', () => {
    localStorage.removeItem('eduBotToken');
    localStorage.removeItem('eduBotRole');
    localStorage.removeItem('eduBotUser');
    window.location.href = '/login.html';
});

const progressBtn = document.getElementById('progress-btn');
if (progressBtn) {
    progressBtn.addEventListener('click', () => {
        alert("You have asked " + (messages.length > 1 ? Math.floor((messages.length - 1)/2) : 0) + " questions so far. Keep up the great work learning!");
    });
}
// Keep track of the conversation history
let messages = [
    { role: 'model', content: "Hello! I'm your educational tutor. What would you like to learn about today?" }
];

// Backend API URL
const API_URL = '/api/chat';

function createMessageElement(content, role) {
    const msgDiv = document.createElement('div');
    msgDiv.classList.add('message', role === 'user' ? 'user-message' : 'ai-message');
    
    const contentDiv = document.createElement('div');
    contentDiv.classList.add('message-content');
    
    // Convert newlines to <br> for simple formatting
    contentDiv.innerHTML = content.replace(/\n/g, '<br>');
    
    msgDiv.appendChild(contentDiv);
    return msgDiv;
}

function showLoadingIndicator() {
    const msgDiv = document.createElement('div');
    msgDiv.classList.add('message', 'ai-message');
    msgDiv.id = 'loading-indicator';
    
    const contentDiv = document.createElement('div');
    contentDiv.classList.add('message-content');
    contentDiv.innerHTML = `
        <div class="loading">
            <div></div><div></div><div></div>
        </div>
    `;
    
    msgDiv.appendChild(contentDiv);
    chatBox.appendChild(msgDiv);
    chatBox.scrollTop = chatBox.scrollHeight;
}

function removeLoadingIndicator() {
    const indicator = document.getElementById('loading-indicator');
    if (indicator) {
        indicator.remove();
    }
}

async function fetchSubjects() {
    try {
        const response = await fetch('/api/student/subjects', {
            headers: { 'Authorization': 'Bearer ' + token }
        });
        if (response.ok) {
            const subjects = await response.json();
            const select = document.getElementById('chat-subject-select');
            subjects.forEach(sub => {
                const option = document.createElement('option');
                option.value = sub.filename;
                option.textContent = sub.name;
                select.appendChild(option);
            });
        }
    } catch (e) {
        console.error("Failed to load subjects", e);
    }
}

// Call on load
fetchSubjects();

async function sendMessage() {
    const text = userInput.value.trim();
    if (!text) return;
    
    // Add user message to UI
    chatBox.appendChild(createMessageElement(text, 'user'));
    userInput.value = '';
    chatBox.scrollTop = chatBox.scrollHeight;
    
    // Update history
    messages.push({ role: 'user', content: text });
    
    // Disable input while waiting
    userInput.disabled = true;
    sendBtn.disabled = true;
    
    showLoadingIndicator();
    
    // Get selected subject
    const subjectFilename = document.getElementById('chat-subject-select').value;
    
    try {
        const response = await fetch(API_URL, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify({ 
                messages: messages,
                subject_filename: subjectFilename || null 
            })
        });
        
        const data = await response.json();
        removeLoadingIndicator();
        
        if (data.reply) {
            chatBox.appendChild(createMessageElement(data.reply, 'model'));
            messages.push({ role: 'model', content: data.reply });
        } else if (data.error) {
            chatBox.appendChild(createMessageElement('Error: ' + data.error, 'model'));
        } else if (data.detail) {
            chatBox.appendChild(createMessageElement('Server Error: ' + JSON.stringify(data.detail), 'model'));
            if (data.detail === "Not authenticated" || data.detail === "Invalid token") {
                setTimeout(() => { window.location.href = '/login.html'; }, 2000);
            }
        } else {
            chatBox.appendChild(createMessageElement('Unknown error occurred. Please try again.', 'model'));
        }
    } catch (error) {
        removeLoadingIndicator();
        chatBox.appendChild(createMessageElement('Sorry, failed to connect to the backend server. Is it running?', 'model'));
        console.error(error);
    }
    
    // Re-enable input
    userInput.disabled = false;
    sendBtn.disabled = false;
    userInput.focus();
    chatBox.scrollTop = chatBox.scrollHeight;
}

sendBtn.addEventListener('click', sendMessage);

userInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        sendMessage();
    }
});


// --- UI Navigation ---
function switchView(viewName) {
    document.querySelectorAll('.view-panel').forEach(panel => panel.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
    
    document.getElementById('view-' + viewName).classList.add('active');
    
    const navItem = document.getElementById('nav-' + viewName);
    if (navItem) navItem.classList.add('active');

    if (viewName === 'assessments') {
        loadAssessments();
    }
}

// --- Assessments Logic ---
async function loadAssessments() {
    const grid = document.getElementById('assessments-grid');
    grid.innerHTML = '<p>Loading assessments...</p>';
    
    try {
        const res = await fetch('/api/assessments', {
            headers: { 'Authorization': 'Bearer ' + token }
        });
        const data = await res.json();
        
        if (data.length === 0) {
            grid.innerHTML = '<p style="color: var(--text-muted);">No assessments assigned yet.</p>';
            return;
        }
        
        grid.innerHTML = '';
        data.forEach(a => {
            const card = document.createElement('div');
            card.className = 'assessment-card';
            
            const badgeType = a.type === 'MCQ' ? 'mcq' : 'pdf';
            const typeLabel = a.type === 'MCQ' ? 'Multiple Choice' : 'PDF Paper';
            
            let statusHtml = '';
            let actionBtn = '';
            
            if (a.has_attempted) {
                statusHtml = `<span class="badge done">Completed • Score: ${a.score}/${a.total}</span>`;
                actionBtn = `<button class="btn btn-outline" style="color: var(--primary-color); border-color: var(--primary-color); margin-top: auto;" disabled>Already Completed</button>`;
            } else {
                statusHtml = `<span class="badge ${badgeType}">${typeLabel}</span>`;
                actionBtn = `<button class="btn" style="margin-top: auto;" onclick="takeAssessment(${a.id})">Start Assessment</button>`;
            }
            
            card.innerHTML = `
                ${statusHtml}
                <h3>${a.title}</h3>
                ${actionBtn}
            `;
            grid.appendChild(card);
        });
    } catch (err) {
        grid.innerHTML = '<p class="alert-error" style="display:block">Failed to load assessments.</p>';
    }
}

let currentAssessmentId = null;

async function takeAssessment(id) {
    switchView('take-assessment');
    const contentArea = document.getElementById('take-content');
    const titleArea = document.getElementById('take-title');
    
    contentArea.innerHTML = '<p>Loading...</p>';
    titleArea.innerText = 'Assessment';
    currentAssessmentId = id;
    
    try {
        const res = await fetch('/api/assessment/' + id, {
            headers: { 'Authorization': 'Bearer ' + token }
        });
        const data = await res.json();
        
        titleArea.innerText = data.title;
        
        if (data.type === 'MCQ') {
            renderMCQ(data.questions);
        } else {
            renderPDF(data.question_pdf_url);
        }
        
    } catch (err) {
        contentArea.innerHTML = '<p class="alert-error" style="display:block">Failed to load assessment details.</p>';
    }
}

function renderMCQ(questions) {
    const container = document.getElementById('take-content');
    let html = '<form id="mcq-form">';
    
    questions.forEach((q, i) => {
        html += `
            <div class="question-block">
                <p>${i+1}. ${q.question_text}</p>
                <div class="options-list">
                    <label class="option-label">
                        <input type="radio" name="q_${q.id}" value="A" required> A) ${q.option_a}
                    </label>
                    <label class="option-label">
                        <input type="radio" name="q_${q.id}" value="B"> B) ${q.option_b}
                    </label>
                    <label class="option-label">
                        <input type="radio" name="q_${q.id}" value="C"> C) ${q.option_c}
                    </label>
                    <label class="option-label">
                        <input type="radio" name="q_${q.id}" value="D"> D) ${q.option_d}
                    </label>
                </div>
            </div>
        `;
    });
    
    html += `
        <button type="submit" class="btn" style="font-size: 16px; padding: 15px 30px; width: 100%;">Submit Answers</button>
        <div id="submit-msg" style="margin-top: 15px;"></div>
    </form>`;
    
    container.innerHTML = html;
    
    document.getElementById('mcq-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const answers = {};
        const formData = new FormData(e.target);
        for (let [key, value] of formData.entries()) {
            answers[key.replace('q_', '')] = value;
        }
        
        const submitBtn = e.target.querySelector('button');
        submitBtn.disabled = true;
        submitBtn.innerText = 'Grading...';
        
        try {
            const res = await fetch(`/api/student/assessment/${currentAssessmentId}/submit_mcq`, {
                method: 'POST',
                headers: { 
                    'Authorization': 'Bearer ' + token,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ answers })
            });
            const data = await res.json();
            
            if (data.success) {
                container.innerHTML = `
                    <div class="alert-success" style="display:block; text-align: center; padding: 40px; font-size: 18px;">
                        <h2>Assessment Complete! 🎉</h2>
                        <p>Your Score: <strong>${data.score} / ${data.total}</strong></p>
                        <button class="btn" onclick="switchView('assessments')" style="margin-top: 20px;">Back to Assessments</button>
                    </div>
                `;
            } else {
                throw new Error(data.detail || data.error);
            }
        } catch (err) {
            document.getElementById('submit-msg').innerHTML = `<div class="alert-error" style="display:block">${err.message}</div>`;
            submitBtn.disabled = false;
            submitBtn.innerText = 'Submit Answers';
        }
    });
}

function renderPDF(pdfUrl) {
    const container = document.getElementById('take-content');
    
    const html = `
        <div style="display: flex; gap: 20px; height: 70vh;">
            <!-- Left: PDF Viewer -->
            <div style="flex: 1; border: 1px solid var(--border-color); border-radius: var(--radius); overflow: hidden;">
                <iframe src="${pdfUrl}" width="100%" height="100%" style="border: none;"></iframe>
            </div>
            
            <!-- Right: Answer Box -->
            <div style="width: 400px; display: flex; flex-direction: column;">
                <div class="question-block" style="flex: 1; display: flex; flex-direction: column; margin-bottom: 0;">
                    <p>Type your answers here:</p>
                    <textarea id="pdf-answers-text" style="flex: 1; width: 100%; padding: 15px; border-radius: 8px; border: 1px solid var(--border-color); font-family: 'Inter', sans-serif; resize: none;" placeholder="1. Option A\n2. The powerhouse of the cell is..." required></textarea>
                </div>
                <button id="pdf-submit-btn" class="btn" style="margin-top: 20px; padding: 15px; font-size: 16px;">Submit for AI Grading ✨</button>
                <div id="submit-msg" style="margin-top: 15px;"></div>
            </div>
        </div>
    `;
    
    container.innerHTML = html;
    
    document.getElementById('pdf-submit-btn').addEventListener('click', async () => {
        const text = document.getElementById('pdf-answers-text').value.trim();
        if (!text) return alert("Please type your answers before submitting.");
        
        const btn = document.getElementById('pdf-submit-btn');
        btn.disabled = true;
        btn.innerText = '✨ Lumina is grading your work...';
        
        try {
            const res = await fetch(`/api/student/assessment/${currentAssessmentId}/submit_pdf`, {
                method: 'POST',
                headers: { 
                    'Authorization': 'Bearer ' + token,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ student_answers_text: text })
            });
            const data = await res.json();
            
            if (data.success) {
                container.innerHTML = `
                    <div class="alert-success" style="display:block; text-align: center; padding: 40px; font-size: 18px;">
                        <h2>Assessment Complete! 🎉</h2>
                        <p>Your AI-Assessed Score: <strong>${data.score} / ${data.total}</strong></p>
                        <p style="color: var(--text-muted); font-size: 14px;">Your teacher can view the full AI feedback report.</p>
                        <button class="btn" onclick="switchView('assessments')" style="margin-top: 20px;">Back to Assessments</button>
                    </div>
                `;
            } else {
                throw new Error(data.detail || data.error);
            }
        } catch (err) {
            document.getElementById('submit-msg').innerHTML = `<div class="alert-error" style="display:block">${err.message}</div>`;
            btn.disabled = false;
            btn.innerText = 'Submit for AI Grading ✨';
        }
    });
}
