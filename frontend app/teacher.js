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
        
        const sumBtn = document.getElementById('summarize-btn');
        sumBtn.style.display = 'block';
        sumBtn.onclick = () => getSummary(id);
        document.getElementById('ai-summary').style.display = 'none';
        
    } catch (e) {
        chatLog.innerHTML = '<p>Error loading activity.</p>';
        console.error(e);
    }
}

async function getSummary(studentId) {
    const sumDiv = document.getElementById('ai-summary');
    sumDiv.style.display = 'block';
    sumDiv.textContent = 'Generating AI summary of student\'s learning gaps...';
    
    try {
        const response = await fetch(`/api/teacher/student/${studentId}/summary`, {
            headers: { 'Authorization': 'Bearer ' + token }
        });
        const data = await response.json();
        sumDiv.innerHTML = `<strong>AI Analysis:</strong><br>${data.summary.replace(/\n/g, '<br>')}`;
    } catch (e) {
        sumDiv.textContent = 'Failed to generate summary.';
    }
}

loadStudents();
