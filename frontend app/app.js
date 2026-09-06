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
    
    try {
        const response = await fetch(API_URL, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify({ messages: messages })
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

