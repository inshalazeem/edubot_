const token = localStorage.getItem('eduBotToken');
if (!token) {
    window.location.href = 'login.html';
}

document.getElementById('logout-btn').addEventListener('click', () => {
    localStorage.removeItem('eduBotToken');
    localStorage.removeItem('eduBotRole');
    localStorage.removeItem('eduBotUser');
    window.location.href = 'login.html';
});

// Navigation logic
window.switchAdminView = function(viewId) {
    document.querySelectorAll('.view-panel').forEach(panel => {
        panel.style.display = 'none';
    });
    document.querySelectorAll('.nav-item').forEach(item => {
        item.classList.remove('active');
    });
    
    document.getElementById(`view-${viewId}`).style.display = 'block';
    document.getElementById(`nav-${viewId}`).classList.add('active');
    
    if (viewId === 'edit-users') {
        loadAllUsers();
    }
};

// Data for assignments
let teachersList = [];
let studentsList = [];

// DOM Loaded
document.addEventListener('DOMContentLoaded', async () => {
    document.getElementById('welcome-msg').textContent = 'Welcome, Admin ' + (localStorage.getItem('eduBotUser') || '') + '!';
    
    await loadAssignments();
    await loadSubjects();
});

// Load teachers and students for the assignment section
async function loadAssignments() {
    try {
        const [teachersRes, studentsRes] = await Promise.all([
            fetch('/api/admin/teachers', { headers: { 'Authorization': 'Bearer ' + token } }),
            fetch('/api/admin/students', { headers: { 'Authorization': 'Bearer ' + token } })
        ]);
        
        if (!teachersRes.ok || !studentsRes.ok) throw new Error('Failed to fetch data');
        
        teachersList = await teachersRes.json();
        studentsList = await studentsRes.json();
        
        const tbody = document.getElementById('assignment-tbody');
        tbody.innerHTML = '';
        
        if (teachersList.length === 0) {
            tbody.innerHTML = '<tr><td colspan="3" style="padding: 15px; text-align: center;">No teachers found.</td></tr>';
            return;
        }
        
        teachersList.forEach(teacher => {
            const tr = document.createElement('tr');
            
            // Generate comma-separated list of currently assigned students
            const assignedStudents = studentsList.filter(s => s.teacher_ids && s.teacher_ids.includes(teacher.id));
            const assignedNames = assignedStudents.length > 0 
                ? assignedStudents.map(s => `<span class="badge" style="background: #e0f2fe; color: #0284c7; margin-right: 5px; margin-bottom: 5px; display: inline-block; padding: 2px 6px; border-radius: 4px;">${s.username}</span>`).join('')
                : '<span style="color: var(--text-muted); font-size: 0.9em;">None</span>';

            // Generate checkboxes for all students (hidden by default)
            let studentCheckboxes = '<div style="max-height: 150px; overflow-y: auto; border: 1px solid var(--border-color); padding: 8px; border-radius: 4px; background: white;">';
            
            if (studentsList.length === 0) {
                studentCheckboxes += '<span style="color: var(--text-muted); font-size: 0.9em;">No students available</span>';
            } else {
                studentsList.forEach(s => {
                    const isChecked = (s.teacher_ids && s.teacher_ids.includes(teacher.id)) ? 'checked' : '';
                    studentCheckboxes += `
                        <label style="display: flex; align-items: center; gap: 8px; margin-bottom: 5px; cursor: pointer; font-size: 0.95em;">
                            <input type="checkbox" class="student-checkbox-${teacher.id}" value="${s.id}" ${isChecked}> 
                            ${s.username}
                        </label>
                    `;
                });
            }
            studentCheckboxes += '</div>';
            
            tr.innerHTML = `
                <td style="padding: 12px; border-bottom: 1px solid var(--border-color); vertical-align: top; padding-top: 18px;">
                    <strong>${teacher.username}</strong>
                </td>
                <td style="padding: 12px; border-bottom: 1px solid var(--border-color); vertical-align: top;">
                    <div id="view-mode-${teacher.id}">${assignedNames}</div>
                    <div id="edit-mode-${teacher.id}" style="display: none;">${studentCheckboxes}</div>
                </td>
                <td style="padding: 12px; border-bottom: 1px solid var(--border-color); text-align: right; vertical-align: top; padding-top: 15px;">
                    <button class="btn btn-sm" id="edit-btn-${teacher.id}" onclick="toggleEditTeacher(${teacher.id})" style="padding: 6px 12px; font-size: 13px; background: white; color: var(--primary-color); border: 1px solid var(--primary-color);">Edit</button>
                    <button class="btn btn-sm" id="save-btn-${teacher.id}" onclick="saveTeacherStudents(${teacher.id})" style="display: none; padding: 6px 12px; font-size: 13px;">Save</button>
                    <button class="btn btn-sm" id="cancel-btn-${teacher.id}" onclick="toggleEditTeacher(${teacher.id})" style="display: none; padding: 6px 12px; font-size: 13px; background: white; color: #64748b; border: 1px solid #cbd5e1; margin-left: 5px;">Cancel</button>
                    <div id="assign-msg-${teacher.id}" style="font-size: 12px; color: #10b981; margin-top: 5px; display: none;">Saved!</div>
                </td>
            `;
            tbody.appendChild(tr);
        });
        
        window.toggleEditTeacher = function(id) {
            const viewMode = document.getElementById(`view-mode-${id}`);
            const editMode = document.getElementById(`edit-mode-${id}`);
            const editBtn = document.getElementById(`edit-btn-${id}`);
            const saveBtn = document.getElementById(`save-btn-${id}`);
            const cancelBtn = document.getElementById(`cancel-btn-${id}`);
            
            if (viewMode.style.display === 'none') {
                viewMode.style.display = 'block';
                editMode.style.display = 'none';
                editBtn.style.display = 'inline-block';
                saveBtn.style.display = 'none';
                cancelBtn.style.display = 'none';
                // Reset checkboxes to their actual state by reloading assignments if they cancelled
                loadAssignments(); 
            } else {
                viewMode.style.display = 'none';
                editMode.style.display = 'block';
                editBtn.style.display = 'none';
                saveBtn.style.display = 'inline-block';
                cancelBtn.style.display = 'inline-block';
            }
        };
        
    } catch (e) {
        document.getElementById('assignment-tbody').innerHTML = '<tr><td colspan="3" style="padding: 15px; text-align: center; color: red;">Failed to load assignments.</td></tr>';
    }
}

window.saveTeacherStudents = async function(teacherId) {
    const checkboxes = document.querySelectorAll(`.student-checkbox-${teacherId}`);
    const selectedStudentIds = [];
    checkboxes.forEach(cb => {
        if (cb.checked) selectedStudentIds.push(parseInt(cb.value));
    });

    try {
        const response = await fetch('/api/admin/assign-students', {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify({ teacher_id: teacherId, student_ids: selectedStudentIds })
        });

        if (response.ok) {
            const msg = document.getElementById(`assign-msg-${teacherId}`);
            msg.style.display = 'block';
            setTimeout(() => { msg.style.display = 'none'; }, 3000);
            
            // Reload to reflect changes
            await loadAssignments();
        } else {
            alert('Failed to save assignment');
        }
    } catch (e) {
        alert('Server error while saving assignment');
    }
};

// Create User Form
document.getElementById('add-user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const username = document.getElementById('new-username').value;
    const password = document.getElementById('new-password').value;
    const role = document.getElementById('new-role').value;
    
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    btn.textContent = 'Creating...';
    
    try {
        const res = await fetch('/api/admin/users', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify({ username, password, role })
        });
        
        if (res.ok) {
            document.getElementById('user-msg-success').style.display = 'block';
            document.getElementById('user-msg-error').style.display = 'none';
            document.getElementById('add-user-form').reset();
            
            // Reload assignment lists
            loadAssignments();
        } else {
            const data = await res.json();
            document.getElementById('user-msg-error').textContent = data.detail || 'Failed to create user.';
            document.getElementById('user-msg-error').style.display = 'block';
            document.getElementById('user-msg-success').style.display = 'none';
        }
    } catch (err) {
        document.getElementById('user-msg-error').textContent = 'Network error.';
        document.getElementById('user-msg-error').style.display = 'block';
    } finally {
        btn.disabled = false;
        btn.textContent = 'Create User';
        setTimeout(() => {
            document.getElementById('user-msg-success').style.display = 'none';
            document.getElementById('user-msg-error').style.display = 'none';
        }, 5000);
    }
});

// Edit Users logic
async function loadAllUsers() {
    try {
        const res = await fetch('/api/admin/all-users', {
            headers: { 'Authorization': 'Bearer ' + token }
        });
        
        if (!res.ok) throw new Error('Failed to load users');
        
        const users = await res.json();
        const tbody = document.getElementById('edit-users-tbody');
        tbody.innerHTML = '';
        
        users.forEach(user => {
            const tr = document.createElement('tr');
            
            let adminSel = user.role === 'admin' ? 'selected' : '';
            let teacherSel = user.role === 'teacher' ? 'selected' : '';
            let studentSel = user.role === 'student' ? 'selected' : '';
            
            tr.innerHTML = `
                <td style="padding: 12px; border-bottom: 1px solid var(--border-color);">
                    <select id="edit-role-${user.id}" class="form-control" style="width: 100px; padding: 6px; border: 1px solid #cbd5e1; border-radius: 4px; font-size: 14px;">
                        <option value="student" ${studentSel}>Student</option>
                        <option value="teacher" ${teacherSel}>Teacher</option>
                        <option value="admin" ${adminSel}>Admin</option>
                    </select>
                </td>
                <td style="padding: 12px; border-bottom: 1px solid var(--border-color);">
                    <input type="text" id="edit-username-${user.id}" value="${user.username}" class="form-control" style="width: 100%; padding: 6px; border: 1px solid #cbd5e1; border-radius: 4px;">
                </td>
                <td style="padding: 12px; border-bottom: 1px solid var(--border-color);">
                    <input type="password" id="edit-password-${user.id}" placeholder="Leave blank to keep" class="form-control" style="width: 100%; padding: 6px; border: 1px solid #cbd5e1; border-radius: 4px;">
                </td>
                <td style="padding: 12px; border-bottom: 1px solid var(--border-color); text-align: right;">
                    <button class="btn btn-sm" onclick="saveUserEdit(${user.id})" style="padding: 6px 12px; font-size: 13px;">Save</button>
                    <div id="edit-msg-${user.id}" style="font-size: 12px; color: #10b981; margin-top: 5px; display: none;">Saved!</div>
                    <div id="edit-err-${user.id}" style="font-size: 12px; color: #ef4444; margin-top: 5px; display: none;">Error</div>
                </td>
            `;
            tbody.appendChild(tr);
        });
        
    } catch (e) {
        document.getElementById('edit-users-tbody').innerHTML = '<tr><td colspan="4" style="padding: 15px; text-align: center; color: red;">Failed to load users.</td></tr>';
    }
}

window.saveUserEdit = async function(userId) {
    const role = document.getElementById(`edit-role-${userId}`).value;
    const username = document.getElementById(`edit-username-${userId}`).value;
    const password = document.getElementById(`edit-password-${userId}`).value;
    const msgSuccess = document.getElementById(`edit-msg-${userId}`);
    const msgError = document.getElementById(`edit-err-${userId}`);
    
    msgSuccess.style.display = 'none';
    msgError.style.display = 'none';
    
    try {
        const response = await fetch(`/api/admin/users/${userId}`, {
            method: 'PUT',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify({ username: username, password: password, role: role })
        });

        if (response.ok) {
            msgSuccess.style.display = 'block';
            document.getElementById(`edit-password-${userId}`).value = ''; // clear password field
            setTimeout(() => { msgSuccess.style.display = 'none'; }, 3000);
            
            // Reload assignments because changing roles can affect teachers/students lists
            loadAssignments();
        } else {
            const data = await response.json();
            msgError.textContent = data.detail || 'Error';
            msgError.style.display = 'block';
            setTimeout(() => { msgError.style.display = 'none'; }, 3000);
        }
    } catch (e) {
        msgError.textContent = 'Server error';
        msgError.style.display = 'block';
        setTimeout(() => { msgError.style.display = 'none'; }, 3000);
    }
};

// Subjects logic
async function loadSubjects() {
    try {
        const res = await fetch('/api/admin/subjects', {
            headers: { 'Authorization': 'Bearer ' + token }
        });
        if (!res.ok) throw new Error('Failed to load subjects');
        
        const subjects = await res.json();
        const tbody = document.getElementById('subjects-tbody');
        tbody.innerHTML = '';
        
        if (subjects.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" style="padding: 15px; text-align: center;">No subjects in knowledge base.</td></tr>';
            return;
        }
        
        subjects.forEach(sub => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="padding: 12px; border-bottom: 1px solid var(--border-color);">${sub.id}</td>
                <td style="padding: 12px; border-bottom: 1px solid var(--border-color);"><strong>${sub.name}</strong></td>
                <td style="padding: 12px; border-bottom: 1px solid var(--border-color); color: var(--text-muted); font-family: monospace;">${sub.file_name}</td>
                <td style="padding: 12px; border-bottom: 1px solid var(--border-color); text-align: right;">
                    <button class="btn btn-sm btn-outline" onclick="editSubject(${sub.id}, '${sub.name.replace(/'/g, "\\'")}')" style="margin-right: 5px;">Edit</button>
                    <button class="btn btn-sm" onclick="deleteSubject(${sub.id})" style="background-color: #ef4444; border-color: #ef4444;">Delete</button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        document.getElementById('subjects-tbody').innerHTML = '<tr><td colspan="4" style="padding: 15px; text-align: center; color: red;">Failed to load subjects.</td></tr>';
    }
}

window.showAddSubjectForm = function() {
    document.getElementById('subject-form-container').style.display = 'block';
    document.getElementById('subject-form').reset();
    document.getElementById('subject-id').value = '';
    document.getElementById('subject-form-title').textContent = 'Add New Subject';
    document.getElementById('subject-pdf').required = true;
    document.getElementById('subject-file-hint').style.display = 'none';
};

window.hideSubjectForm = function() {
    document.getElementById('subject-form-container').style.display = 'none';
};

window.editSubject = function(id, name) {
    document.getElementById('subject-form-container').style.display = 'block';
    document.getElementById('subject-id').value = id;
    document.getElementById('subject-name').value = name;
    document.getElementById('subject-form-title').textContent = 'Edit Subject';
    
    // PDF is optional when editing
    document.getElementById('subject-pdf').required = false;
    document.getElementById('subject-file-hint').style.display = 'block';
};

document.getElementById('subject-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const id = document.getElementById('subject-id').value;
    const name = document.getElementById('subject-name').value;
    const fileInput = document.getElementById('subject-pdf');
    
    const formData = new FormData();
    formData.append('name', name);
    if (fileInput.files.length > 0) {
        formData.append('file', fileInput.files[0]);
    }
    
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Processing...';
    
    document.getElementById('subject-msg-loading').style.display = 'flex';
    document.getElementById('subject-msg-success').style.display = 'none';
    document.getElementById('subject-msg-error').style.display = 'none';
    
    try {
        let url = '/api/admin/subjects';
        let method = 'POST';
        
        if (id) {
            url = `/api/admin/subjects/${id}`;
            method = 'PUT';
        }
        
        const res = await fetch(url, {
            method: method,
            headers: {
                'Authorization': 'Bearer ' + token
            },
            body: formData
        });
        
        document.getElementById('subject-msg-loading').style.display = 'none';
        
        if (res.ok) {
            document.getElementById('subject-msg-success').style.display = 'block';
            setTimeout(() => {
                hideSubjectForm();
                document.getElementById('subject-msg-success').style.display = 'none';
            }, 2000);
            loadSubjects();
        } else {
            const data = await res.json();
            document.getElementById('subject-msg-error').textContent = data.detail || 'Failed to process subject.';
            document.getElementById('subject-msg-error').style.display = 'block';
        }
    } catch (err) {
        document.getElementById('subject-msg-loading').style.display = 'none';
        document.getElementById('subject-msg-error').textContent = 'Network error during upload.';
        document.getElementById('subject-msg-error').style.display = 'block';
    } finally {
        btn.disabled = false;
        btn.textContent = 'Save & Process';
    }
});

window.deleteSubject = async function(id) {
    if (!confirm('Are you sure you want to delete this subject? All associated embeddings will be removed.')) {
        return;
    }
    
    try {
        const res = await fetch(`/api/admin/subjects/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': 'Bearer ' + token }
        });
        
        if (res.ok) {
            loadSubjects();
        } else {
            alert('Failed to delete subject');
        }
    } catch (e) {
        alert('Server error');
    }
};
