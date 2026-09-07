const token = localStorage.getItem('eduBotToken');
const role = localStorage.getItem('eduBotRole');
const username = localStorage.getItem('eduBotUser');

if (!token || (role !== 'teacher' && role !== 'admin')) {
    window.location.href = '/login.html';
}

const welcomeMsg = document.getElementById('welcome-msg');
if (welcomeMsg) {
    welcomeMsg.textContent = `Welcome, Teacher ${username}!`;
}

document.getElementById('logout-btn').addEventListener('click', () => {
    localStorage.clear();
    window.location.href = '/login.html';
});

async function loadStudents() {
    try {
        const response = await fetch('/api/teacher/students', {
            headers: { 'Authorization': 'Bearer ' + token }
        });
        const students = await response.json();
        
        const list = document.getElementById('student-list');
        list.innerHTML = '';
        
        if (students.length === 0) {
            list.innerHTML = '<li>No students found.</li>';
            return;
        }
        
        students.forEach(student => {
            const li = document.createElement('li');
            li.className = 'student-item';
            li.textContent = student.username;
            li.onclick = () => loadStudentActivity(student.id, student.username);
            list.appendChild(li);
        });
    } catch (e) {
        console.error(e);
    }
}

async function loadStudentActivity(id, name) {
    document.getElementById('selected-student-name').textContent = `Activity: ${name}`;
    document.getElementById('no-selection-msg').style.display = 'none';
    const chatLog = document.getElementById('chat-log');
    chatLog.style.display = 'block';
    chatLog.innerHTML = 'Loading activity...';
    
    try {
        const response = await fetch(`/api/teacher/student/${id}/activity`, {
            headers: { 'Authorization': 'Bearer ' + token }
        });
        const logs = await response.json();
        
        chatLog.innerHTML = '';
        if (logs.length === 0) {
            chatLog.innerHTML = '<p>No chat history available for this student.</p>';
            return;
        }
        
        // Logs are returned descending, so reverse to show chronological
        logs.reverse().forEach(log => {
            const div = document.createElement('div');
            div.className = `log-msg ${log.role}`;
            
            const content = document.createElement('div');
            content.textContent = log.content;
            
            const time = document.createElement('span');
            time.className = 'msg-time';
            time.textContent = new Date(log.timestamp).toLocaleString();
            
            div.appendChild(content);
            div.appendChild(time);
            chatLog.appendChild(div);
        });
        chatLog.scrollTop = chatLog.scrollHeight;
        
    } catch (e) {
        chatLog.innerHTML = '<p>Error loading activity.</p>';
        console.error(e);
    }
}

async function loadAITests() {
    const studentListEl = document.getElementById('ai-quiz-student-list');
    const container = document.getElementById('ai-quiz-container');
    const noSelectionMsg = document.getElementById('ai-quiz-no-selection-msg');
    const selectedStudentName = document.getElementById('ai-quiz-selected-student-name');
    
    studentListEl.innerHTML = '<li style="padding: 15px; color: var(--text-muted);">Loading...</li>';
    
    try {
        const response = await fetch('/api/teacher/test-summaries', {
            headers: { 'Authorization': 'Bearer ' + token }
        });
        const summaries = await response.json();
        
        if (summaries.length === 0) {
            studentListEl.innerHTML = '<li style="padding: 15px; color: var(--text-muted);">No quizzes found.</li>';
            return;
        }
        
        // Group by student
        const studentData = {};
        summaries.forEach(s => {
            if (!studentData[s.student_id]) {
                studentData[s.student_id] = {
                    name: s.student_name,
                    tests: [],
                    totalScore: 0,
                    totalPossible: 0
                };
            }
            studentData[s.student_id].tests.push(s);
            
            const scoreMatch = s.score ? s.score.match(/(\d+)\s*\/\s*(\d+)/) : null;
            if (scoreMatch) {
                studentData[s.student_id].totalScore += parseInt(scoreMatch[1]);
                studentData[s.student_id].totalPossible += parseInt(scoreMatch[2]);
            }
        });

        window.toggleQuizLog = function(id) {
            const el = document.getElementById(`quiz-log-${id}`);
            el.style.display = el.style.display === 'none' ? 'block' : 'none';
        }

        // Render sidebar
        studentListEl.innerHTML = '';
        for (const [id, data] of Object.entries(studentData)) {
            const li = document.createElement('li');
            li.textContent = data.name;
            li.onclick = () => {
                // Update active state
                document.querySelectorAll('#ai-quiz-student-list li').forEach(item => item.classList.remove('active'));
                li.classList.add('active');
                
                // Show right panel
                noSelectionMsg.style.display = 'none';
                container.style.display = 'block';
                
                const avgScoreStr = data.totalPossible > 0 ? Math.round((data.totalScore / data.totalPossible) * 100) + '%' : 'N/A';
                selectedStudentName.innerHTML = `${data.name} <span style="font-size: 0.6em; color: var(--text-muted); font-weight: normal; margin-left: 15px;">Total Quizzes: ${data.tests.length} | Avg Score: ${avgScoreStr}</span>`;
                
                // Render quizzes
                container.innerHTML = '';
                data.tests.forEach((test, index) => {
                    const date = new Date(test.created_at).toLocaleString();
                    const qBlock = document.createElement('div');
                    qBlock.style.border = '1px solid #e2e8f0';
                    qBlock.style.borderRadius = '8px';
                    qBlock.style.padding = '20px';
                    qBlock.style.marginBottom = '20px';

                    qBlock.innerHTML = `
                        <div style="display:flex; justify-content:space-between; margin-bottom: 15px;">
                            <div>
                                <strong style="font-size: 1.1em;">Quiz on ${test.subject}</strong> <span class="badge" style="background:#fef3c7; color:#b45309; margin-left: 10px;">Score: ${test.score}</span>
                            </div>
                            <div style="color:var(--text-muted); font-size:0.85em;">${date}</div>
                        </div>
                        
                        <div style="display:flex; flex-direction: column; gap: 15px;">
                            <div style="background: #ecfdf5; padding: 15px; border-radius: 6px; border: 1px solid #d1fae5;">
                                <h4 style="margin-top:0; color: #065f46;">✅ Correct Answers Given</h4>
                                <div style="white-space: pre-wrap; font-size: 0.9em; color: #064e3b;">${test.correct_answers || 'None or not tracked'}</div>
                            </div>
                            <div style="background: #fef2f2; padding: 15px; border-radius: 6px; border: 1px solid #fee2e2;">
                                <h4 style="margin-top:0; color: #991b1b;">❌ Wrong Answers Given</h4>
                                <div style="white-space: pre-wrap; font-size: 0.9em; color: #7f1d1d;">${test.wrong_answers || 'None or not tracked'}</div>
                            </div>
                        </div>

                        <div style="margin-top: 15px;">
                            <button class="btn btn-sm" style="padding: 4px 10px; font-size: 12px; border: 1px solid #cbd5e1; background: white; cursor: pointer;" onclick="toggleQuizLog(${test.id})">📄 View Raw Chat Transcript</button>
                        </div>

                        <div id="quiz-log-${test.id}" style="display:none; margin-top: 10px;">
                            <div style="white-space: pre-wrap; font-family: monospace; font-size: 0.85em; background: #f1f5f9; padding: 15px; border: 1px solid #e2e8f0; border-radius: 4px;">${test.chat_log || 'No transcript available.'}</div>
                        </div>
                    `;
                    container.appendChild(qBlock);
                });
            };
            studentListEl.appendChild(li);
        }

    } catch (e) {
        console.error(e);
        studentListEl.innerHTML = '<li style="padding: 15px; color: red;">Error loading data.</li>';
    }
}

loadStudents();
