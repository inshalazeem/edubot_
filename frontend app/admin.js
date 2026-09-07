const token = localStorage.getItem('eduBotToken');
const role = localStorage.getItem('eduBotRole');
const username = localStorage.getItem('eduBotUser');

if (!token || role !== 'admin') {
    window.location.href = '/login.html';
}

document.getElementById('welcome-msg').textContent = `Welcome, Admin ${username}!`;

document.getElementById('logout-btn').addEventListener('click', () => {
    localStorage.clear();
    window.location.href = '/login.html';
});

document.getElementById('add-user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const u = document.getElementById('new-username').value;
    const p = document.getElementById('new-password').value;
    const r = document.getElementById('new-role').value;
    
    const successMsg = document.getElementById('user-msg-success');
    const errorMsg = document.getElementById('user-msg-error');
    successMsg.style.display = 'none';
    errorMsg.style.display = 'none';
    
    try {
        const response = await fetch('/api/admin/users', {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify({ username: u, password: p, role: r })
        });
        
        if (response.ok) {
            successMsg.style.display = 'block';
            document.getElementById('add-user-form').reset();
        } else {
            errorMsg.textContent = 'Failed to create user. Username might already exist.';
            errorMsg.style.display = 'block';
        }
    } catch (err) {
        errorMsg.textContent = 'Server error.';
        errorMsg.style.display = 'block';
    }
});

// --- Subject Management ---
async function loadSubjects() {
    try {
        const response = await fetch('/api/admin/subjects', {
            headers: { 'Authorization': 'Bearer ' + token }
        });
        const subjects = await response.json();
        
        const tbody = document.getElementById('subjects-tbody');
        tbody.innerHTML = '';
        
        if (subjects.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" style="padding: 15px; text-align: center; color: var(--text-muted);">No subjects found.</td></tr>';
            return;
        }
        
        subjects.forEach(sub => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="padding: 12px; border-bottom: 1px solid var(--border-color);">${sub.id}</td>
                <td style="padding: 12px; border-bottom: 1px solid var(--border-color); font-weight: 500;">${sub.name}</td>
                <td style="padding: 12px; border-bottom: 1px solid var(--border-color); color: var(--text-muted);">${sub.filename}</td>
                <td style="padding: 12px; border-bottom: 1px solid var(--border-color); text-align: right;">
                    <button class="btn btn-outline" style="padding: 6px 12px; font-size: 12px; margin-right: 5px;" onclick="editSubject(${sub.id}, '${sub.name.replace(/'/g, "\\'")}')">Edit</button>
                    <button class="btn btn-outline" style="padding: 6px 12px; font-size: 12px; color: #ef4444; border-color: #ef4444;" onclick="deleteSubject(${sub.id})">Delete</button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        console.error(e);
    }
}

function showAddSubjectForm() {
    document.getElementById('subject-form-container').style.display = 'block';
    document.getElementById('subject-form-title').textContent = 'Add New Subject';
    document.getElementById('subject-form').reset();
    document.getElementById('subject-id').value = '';
    document.getElementById('subject-pdf').required = true;
    document.getElementById('subject-file-hint').style.display = 'none';
    hideSubjectMessages();
}

function editSubject(id, name) {
    document.getElementById('subject-form-container').style.display = 'block';
    document.getElementById('subject-form-title').textContent = 'Edit Subject';
    document.getElementById('subject-id').value = id;
    document.getElementById('subject-name').value = name;
    document.getElementById('subject-pdf').required = false;
    document.getElementById('subject-file-hint').style.display = 'block';
    hideSubjectMessages();
}

function hideSubjectForm() {
    document.getElementById('subject-form-container').style.display = 'none';
}

function hideSubjectMessages() {
    document.getElementById('subject-msg-success').style.display = 'none';
    document.getElementById('subject-msg-error').style.display = 'none';
    document.getElementById('subject-msg-loading').style.display = 'none';
}

document.getElementById('subject-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    hideSubjectMessages();
    const loadingMsg = document.getElementById('subject-msg-loading');
    loadingMsg.style.display = 'flex';
    
    const id = document.getElementById('subject-id').value;
    const name = document.getElementById('subject-name').value;
    const fileInput = document.getElementById('subject-pdf');
    
    const formData = new FormData();
    formData.append('name', name);
    if (fileInput.files.length > 0) {
        formData.append('file', fileInput.files[0]);
    }
    
    const url = id ? `/api/admin/subject/${id}` : '/api/admin/subject';
    const method = id ? 'PUT' : 'POST';
    
    try {
        const response = await fetch(url, {
            method: method,
            headers: { 'Authorization': 'Bearer ' + token },
            body: formData
        });
        
        loadingMsg.style.display = 'none';
        
        if (response.ok) {
            document.getElementById('subject-msg-success').style.display = 'block';
            if (!id) document.getElementById('subject-form').reset();
            loadSubjects(); // refresh table
        } else {
            document.getElementById('subject-msg-error').style.display = 'block';
        }
    } catch (err) {
        loadingMsg.style.display = 'none';
        document.getElementById('subject-msg-error').style.display = 'block';
    }
});

async function deleteSubject(id) {
    if (!confirm('Are you sure you want to delete this subject? The PDF and AI knowledge base will be permanently removed.')) return;
    
    try {
        const response = await fetch(`/api/admin/subject/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': 'Bearer ' + token }
        });
        if (response.ok) {
            loadSubjects();
        } else {
            alert('Failed to delete subject.');
        }
    } catch (e) {
        alert('Server error.');
    }
}

// Initial load
loadSubjects();
