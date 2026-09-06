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

document.getElementById('upload-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fileInput = document.getElementById('pdf-file');
    const successMsg = document.getElementById('upload-msg-success');
    const errorMsg = document.getElementById('upload-msg-error');
    const loadingMsg = document.getElementById('upload-msg-loading');
    
    successMsg.style.display = 'none';
    errorMsg.style.display = 'none';
    loadingMsg.style.display = 'block';
    
    const formData = new FormData();
    formData.append('file', fileInput.files[0]);
    
    try {
        const response = await fetch('/api/admin/upload', {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + token },
            body: formData
        });
        
        loadingMsg.style.display = 'none';
        
        if (response.ok) {
            successMsg.style.display = 'block';
            document.getElementById('upload-form').reset();
        } else {
            errorMsg.style.display = 'block';
        }
    } catch (err) {
        loadingMsg.style.display = 'none';
        errorMsg.style.display = 'block';
    }
});
