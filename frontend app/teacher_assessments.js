
// Navigation
function switchView(viewName) {
    document.querySelectorAll('.view-panel').forEach(panel => {
        panel.classList.remove('active');
        panel.style.display = 'none';
    });
    document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
    
    const activePanel = document.getElementById('view-' + viewName);
    if (activePanel) {
        activePanel.classList.add('active');
        if (viewName === 'students' || viewName === 'ai-tests') {
            activePanel.style.display = 'flex';
        } else {
            activePanel.style.display = 'block';
        }
    }
    
    const navItem = document.getElementById('nav-' + viewName);
    if (navItem) navItem.classList.add('active');

    if (viewName === 'reports') {
        loadAssessmentsDropdown();
    } else if (viewName === 'ai-tests') {
        if (typeof loadAITests === 'function') loadAITests();
    }
}

// Create Tabs
function switchCreateTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
    
    document.querySelector(`.tab-btn[onclick="switchCreateTab('${tabName}')"]`).classList.add('active');
    document.getElementById(`create-${tabName}`).classList.add('active');
}

// --- MCQ Builder ---
let mcqQuestionCount = 0;

function addMCQQuestion() {
    mcqQuestionCount++;
    const container = document.getElementById('mcq-questions-container');
    
    const qDiv = document.createElement('div');
    qDiv.className = 'question-block';
    qDiv.innerHTML = `
        <div style="display: flex; justify-content: space-between;">
            <h4>Question ${mcqQuestionCount}</h4>
            <button type="button" class="btn btn-outline" style="color: red; border:none; padding: 5px;" onclick="this.parentElement.parentElement.remove()">Remove</button>
        </div>
        <input type="text" class="q-text" placeholder="Enter question..." required style="margin-bottom: 10px;">
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
            <input type="text" class="q-opt-a" placeholder="Option A" required>
            <input type="text" class="q-opt-b" placeholder="Option B" required>
            <input type="text" class="q-opt-c" placeholder="Option C" required>
            <input type="text" class="q-opt-d" placeholder="Option D" required>
        </div>
        <div style="margin-top: 10px;">
            <label>Correct Option:</label>
            <select class="q-correct" required style="width: auto; display: inline-block; margin-left: 10px;">
                <option value="A">A</option>
                <option value="B">B</option>
                <option value="C">C</option>
                <option value="D">D</option>
            </select>
        </div>
    `;
    container.appendChild(qDiv);
}

// Add one question by default
addMCQQuestion();

document.getElementById('form-mcq').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const title = document.getElementById('mcq-title').value;
    const qBlocks = document.querySelectorAll('.question-block');
    
    if (qBlocks.length === 0) {
        alert("Please add at least one question.");
        return;
    }
    
    const questions = [];
    qBlocks.forEach(block => {
        questions.push({
            question_text: block.querySelector('.q-text').value,
            option_a: block.querySelector('.q-opt-a').value,
            option_b: block.querySelector('.q-opt-b').value,
            option_c: block.querySelector('.q-opt-c').value,
            option_d: block.querySelector('.q-opt-d').value,
            correct_option: block.querySelector('.q-correct').value
        });
    });
    
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    
    try {
        const res = await fetch('/api/teacher/assessment/mcq', {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify({ title, questions })
        });
        const data = await res.json();
        
        if (data.success) {
            document.getElementById('mcq-msg').innerHTML = '<div class="alert-success" style="display:block">MCQ Assessment published successfully!</div>';
            e.target.reset();
            document.getElementById('mcq-questions-container').innerHTML = '';
            addMCQQuestion();
        } else {
            throw new Error(data.detail || 'Failed to publish');
        }
    } catch (err) {
        document.getElementById('mcq-msg').innerHTML = `<div class="alert-error" style="display:block">${err.message}</div>`;
    }
    btn.disabled = false;
});

// --- PDF Builder ---
document.getElementById('form-pdf').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const title = document.getElementById('pdf-title').value;
    const qFile = document.getElementById('pdf-question').files[0];
    const aFile = document.getElementById('pdf-answer').files[0];
    
    const formData = new FormData();
    formData.append('title', title);
    formData.append('question_paper', qFile);
    formData.append('answer_key', aFile);
    
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.innerText = 'Uploading...';
    
    try {
        const res = await fetch('/api/teacher/assessment/pdf', {
            method: 'POST',
            headers: { 
                'Authorization': 'Bearer ' + token
            },
            body: formData
        });
        const data = await res.json();
        
        if (data.success) {
            document.getElementById('pdf-msg').innerHTML = '<div class="alert-success" style="display:block">PDF Assessment published successfully!</div>';
            e.target.reset();
        } else {
            throw new Error(data.detail || 'Failed to publish');
        }
    } catch (err) {
        document.getElementById('pdf-msg').innerHTML = `<div class="alert-error" style="display:block">${err.message}</div>`;
    }
    btn.disabled = false;
    btn.innerText = 'Publish Assessment';
});

// --- Reports ---
async function loadAssessmentsDropdown() {
    try {
        const res = await fetch('/api/assessments', {
            headers: { 'Authorization': 'Bearer ' + token }
        });
        const data = await res.json();
        
        const select = document.getElementById('report-assessment-select');
        select.innerHTML = '<option value="">Select an assessment...</option>';
        
        data.forEach(a => {
            select.innerHTML += `<option value="${a.id}">${a.title} (${a.type})</option>`;
        });
    } catch (err) {
        console.error("Failed to load assessments for dropdown", err);
    }
}

async function loadReportData() {
    const id = document.getElementById('report-assessment-select').value;
    const container = document.getElementById('report-data-container');
    const tbody = document.querySelector('#reports-table tbody');
    
    if (!id) {
        container.style.display = 'none';
        return;
    }
    
    container.style.display = 'block';
    tbody.innerHTML = '<tr><td colspan="4">Loading data...</td></tr>';
    
    try {
        const res = await fetch(`/api/teacher/assessment/${id}/reports`, {
            headers: { 'Authorization': 'Bearer ' + token }
        });
        const data = await res.json();
        
        if (data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted);">No student has submitted this assessment yet.</td></tr>';
            return;
        }
        
        tbody.innerHTML = '';
        data.forEach(r => {
            tbody.innerHTML += `
                <tr>
                    <td style="font-weight: 600;">${r.student_username}</td>
                    <td><span class="badge mcq">${r.score} / ${r.total}</span></td>
                    <td style="max-width: 400px; white-space: pre-wrap; font-size: 13px;">${r.feedback}</td>
                    <td style="color: var(--text-muted); font-size: 13px;">${new Date(r.timestamp).toLocaleString()}</td>
                </tr>
            `;
        });
    } catch (err) {
        tbody.innerHTML = '<tr><td colspan="4" class="alert-error" style="display:table-cell">Failed to load reports.</td></tr>';
    }
}

