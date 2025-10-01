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

    let userPlan = '';
    let subUsers = [];
    const allocatedCreditsGroup = document.getElementById('allocated-credits-group');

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
            userPlan = data.plan;

            // Show user management card if user has a plan that allows it
            if (data.plan.toLowerCase() === 'firm' || data.plan.toLowerCase() === 'lifetime') {
                userManagementCard.style.display = 'block';
                if (data.plan.toLowerCase() === 'lifetime') {
                    allocatedCreditsGroup.style.display = 'none';
                }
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
                subUsers = users;
                renderUsers(users);
            });
    }

    function renderUsers(users) {
        userList.innerHTML = '';
        users.forEach(user => {
            const li = document.createElement('li');
            li.innerHTML = `
                <span>${user.email} (Credits: ${user.credits === -1 ? 'Unlimited' : user.credits})</span>
                <button class="btn btn-danger remove-user-btn" data-user-id="${user.id}">Remove</button>
            `;
            userList.appendChild(li);
        });
    }

    addUserForm.addEventListener('submit', e => {
        e.preventDefault();

        const maxUsers = userPlan.toLowerCase() === 'firm' ? 5 : 10;
        if (userList.children.length >= maxUsers) {
            alert(`You have reached the maximum number of users for your plan.`);
            return;
        }

        const newUserEmail = document.getElementById('new-user-email').value;
        let allocatedCredits = 0;
        if (userPlan.toLowerCase() === 'firm') {
            allocatedCredits = parseInt(document.getElementById('allocated-credits').value);
            const totalAllocatedCredits = subUsers.reduce((total, user) => total + user.credits, 0);
            if (totalAllocatedCredits + allocatedCredits > 500) {
                alert('With this allocation, you will exceed the 500 credits limit for your Firm plan.');
                return;
            }
        } else if (userPlan.toLowerCase() === 'lifetime') {
            allocatedCredits = -1; // Unlimited credits
        }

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

    const viewDataBtn = document.getElementById('view-data-btn');
    const userDataDisplay = document.getElementById('user-data-display');
    const userDataJson = document.getElementById('user-data-json');
    const deleteAccountBtn = document.getElementById('delete-account-btn');

    if (viewDataBtn) {
        viewDataBtn.addEventListener('click', async () => {
            try {
                const response = await fetch('/api/user');
                if (!response.ok) {
                    throw new Error('Failed to fetch user data');
                }
                const userData = await response.json();
                userDataJson.textContent = JSON.stringify(userData, null, 2);
                userDataDisplay.style.display = 'block';
            } catch (error) {
                console.error('Error viewing user data:', error);
                alert('Could not fetch your data. Please try again later.');
            }
        });
    }

    if (deleteAccountBtn) {
        deleteAccountBtn.addEventListener('click', async () => {
            if (confirm('Are you sure you want to delete your account? This action cannot be undone.')) {
                try {
                    const response = await fetch('/api/account/delete', {
                        method: 'DELETE'
                    });
                    if (!response.ok) {
                        throw new Error('Failed to delete account');
                    }
                    alert('Your account has been successfully deleted.');
                    window.location.href = '/'; // Redirect to home page
                } catch (error) {
                    console.error('Error deleting account:', error);
                    alert('Could not delete your account. Please try again later.');
                }
            }
        });
    }
});