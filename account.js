document.addEventListener('DOMContentLoaded', () => {
    const usernameEl = document.getElementById('username');
    const creditsEl = document.getElementById('credits');
    const creditsLeftEl = document.getElementById('credits-left');
    const userManagementCard = document.getElementById('user-management-card');
    const userList = document.getElementById('user-list');
    const addUserForm = document.getElementById('add-user-form');
    const logoutBtn = document.getElementById('logout-btn');
    const authButtons = document.querySelector('.auth-buttons');
    const accountInfo = document.querySelector('.account-info');

    fetch('/api/user')
        .then(response => {
            if (!response.ok) {
                throw new Error('Not logged in');
            }
            return response.json();
        })
        .then(data => {
            usernameEl.textContent = data.username;
            creditsEl.textContent = data.credits;
            if (creditsLeftEl) {
                creditsLeftEl.textContent = `Credits: ${data.credits}`;
            }

            // Show user management card if user has a plan that allows it
            if (data.plan === 'firm' || data.plan === 'lifetime') {
                userManagementCard.style.display = 'block';
                fetchUsers();
            }

            // Show/hide auth buttons and account info
            if(authButtons) authButtons.style.display = 'none';
            if(accountInfo) accountInfo.style.display = 'flex';
            if(logoutBtn) logoutBtn.style.display = 'block';
        })
        .catch(error => {
            window.location.href = 'index.html';
        });

    if(logoutBtn) {
        logoutBtn.addEventListener('click', () => {
            fetch('/api/logout', { method: 'POST' })
                .then(() => window.location.href = '/');
        });
    }

    function fetchUsers() {
        fetch('/api/account/users')
            .then(response => response.json())
            .then(users => {
                renderUsers(users);
            });
    }

    function renderUsers(users) {
        userList.innerHTML = '';
        users.forEach(user => {
            const li = document.createElement('li');
            li.innerHTML = `
                <span>${user.email} (Credits: ${user.credits})</span>
                <button class="btn btn-danger remove-user-btn" data-user-id="${user.id}">Remove</button>
            `;
            userList.appendChild(li);
        });
    }

    addUserForm.addEventListener('submit', e => {
        e.preventDefault();
        const newUserEmail = document.getElementById('new-user-email').value;
        const allocatedCredits = parseInt(document.getElementById('allocated-credits').value);

        fetch('/api/account/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: newUserEmail, allocatedCredits })
        })
        .then(response => response.json())
        .then(result => {
            if (result.newSubUser && result.newSubUser.password) {
                alert(`User ${result.newSubUser.username} added with temporary password: ${result.newSubUser.password}. Please provide this to the sub-user.`);
            } else if (result.error) {
                alert(`Error adding user: ${result.error}`);
            }
            fetchUsers();
            addUserForm.reset();
        });
    });

    userList.addEventListener('click', e => {
        if (e.target.classList.contains('remove-user-btn')) {
            const userId = e.target.dataset.userId;
            fetch(`/api/account/users/${userId}`, {
                method: 'DELETE'
            })
            .then(() => {
                fetchUsers();
            });
        }
    });
});