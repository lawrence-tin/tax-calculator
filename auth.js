document.addEventListener('DOMContentLoaded', function () {
    const loginBtn = document.getElementById('login-btn');
    const registerBtn = document.getElementById('register-btn');
    const authModalOverlay = document.getElementById('auth-modal-overlay');
    const modalCloseBtn = document.getElementById('modal-close-btn');
    const authTabs = document.querySelectorAll('.signup-section .tabs .tab');
    const signupFormContent = document.getElementById('signup-form-content');
    const loginFormContent = document.getElementById('login-form-content');
    const signupForm = document.getElementById('signup-form');
    const loginForm = document.getElementById('login-form');

    // Modal Logic
    function openModal() {
        if(authModalOverlay) authModalOverlay.style.display = 'flex';
    }

    function closeModal() {
        if(authModalOverlay) authModalOverlay.style.display = 'none';
    }

    if(loginBtn) {
        loginBtn.addEventListener('click', () => {
            openModal();
            switchForm('login');
        });
    }

    if(registerBtn) {
        registerBtn.addEventListener('click', () => {
            openModal();
            switchForm('signup');
        });
    }
    
    if(modalCloseBtn) modalCloseBtn.addEventListener('click', closeModal);
    if(authModalOverlay) {
        authModalOverlay.addEventListener('click', (e) => {
            if (e.target === authModalOverlay) {
                closeModal();
            }
        });
    }

    // Form Switching
    function switchForm(formType) {
        if(authTabs) authTabs.forEach(tab => tab.classList.remove('active'));
        if(signupFormContent) signupFormContent.classList.remove('active');
        if(loginFormContent) loginFormContent.classList.remove('active');

        if (formType === 'signup') {
            if(document.querySelector('.signup-section .tabs .tab[data-form="signup"]')) {
                document.querySelector('.signup-section .tabs .tab[data-form="signup"]').classList.add('active');
            }
            if(signupFormContent) signupFormContent.classList.add('active');
        } else if (formType === 'login') {
            if(document.querySelector('.signup-section .tabs .tab[data-form="login"]')) {
                document.querySelector('.signup-section .tabs .tab[data-form="login"]').classList.add('active');
            }
            if(loginFormContent) loginFormContent.classList.add('active');
        }
    }

    if(authTabs) {
        authTabs.forEach(tab => {
            tab.addEventListener('click', () => {
                const formType = tab.getAttribute('data-form');
                switchForm(formType);
            });
        });
    }

    // Signup and Login Form Submission
    if(signupForm) {
        signupForm.addEventListener('submit', async function(e) {
            e.preventDefault();

            const username = document.getElementById('signup-username').value;
            const password = document.getElementById('signup-password').value;
            const confirmPassword = document.getElementById('signup-confirm-password').value;

            if (password !== confirmPassword) {
                alert('Passwords do not match!');
                return;
            }
            if (username.length < 3) {
                alert('Username must be at least 3 characters long.');
                return;
            }
            if (password.length < 6) {
                alert('Password must be at least 6 characters long.');
                return;
            }

            try {
                const response = await fetch('/api/signup', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, password })
                });

                const result = await response.json();

                if (response.ok) {
                    alert(result.message || 'Account created successfully!');
                    switchForm('login');
                } else {
                    alert(result.error || 'Failed to create account.');
                }
            } catch (error) {
                console.error('Signup error:', error);
                alert('An unexpected error occurred during signup. Please try again.');
            }
        });
    }

    if(loginForm) {
        loginForm.addEventListener('submit', async function(e) {
            e.preventDefault();

            const username = document.getElementById('login-username').value;
            const password = document.getElementById('login-password').value;

            try {
                const response = await fetch('/api/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, password })
                });

                const result = await response.json();

                if (response.ok) {
                    window.location.reload();
                } else {
                    alert(result.error || 'Login failed.');
                }
            } catch (error) {
                console.error('Login error:', error);
                alert('An unexpected error occurred during login. Please try again.');
            }
        });
    }

    // --- User Status and UI Updates ---
    const logoutBtn = document.getElementById('logout-btn');
    const accountInfo = document.querySelector('.account-info');
    const creditsLeftEl = document.getElementById('credits-left');
    const authButtons = document.querySelector('.auth-buttons');

    fetch('/api/user-status')
        .then(response => response.json())
        .then(data => {
            if (data.loggedIn) {
                if(authButtons) authButtons.style.display = 'none';
                if(accountInfo) accountInfo.style.display = 'flex';
                if(logoutBtn) logoutBtn.style.display = 'block';
                if(creditsLeftEl) creditsLeftEl.textContent = `Credits: ${data.credits}`;

            } else {
                if(authButtons) authButtons.style.display = 'flex';
                if(accountInfo) accountInfo.style.display = 'none';
                if(logoutBtn) logoutBtn.style.display = 'none';
            }
        });

    if(logoutBtn) {
        logoutBtn.addEventListener('click', () => {
            fetch('/api/logout', { method: 'POST' })
                .then(() => window.location.href = '/');
        });
    }
});