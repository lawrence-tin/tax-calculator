// ZA Tax Calculator - JavaScript functionality
document.addEventListener('DOMContentLoaded', function() {

    // --- Hamburger Menu Logic ---
    const hamburger = document.querySelector('.hamburger-menu');
    const nav = document.querySelector('nav');

    hamburger.addEventListener('click', () => {
        nav.classList.toggle('responsive');
    });

    // --- UI Interaction Logic ---

    // Tab switching functionality (for main calculator tabs)
    const mainTabs = document.querySelectorAll('.card-header .tabs .tab');
    const mainTabContents = document.querySelectorAll('.tab-content');
    

    mainTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            const tabId = tab.getAttribute('data-tab');
            mainTabs.forEach(t => t.classList.remove('active'));
            mainTabContents.forEach(c => c.classList.remove('active'));
            tab.classList.add('active');
            document.getElementById(`${tabId}-tab`).classList.add('active');

            // Hide results container when switching tabs
            resultsContainer.style.display = 'none';

            // Show/hide pricing section based on tab
            if (tabId === 'backward') {
                // No longer showing pricing section here
            } else {
                // No longer hiding pricing section here
            }
        });
    });

    

    // Accordion functionality for FAQ
    const accordionItems = document.querySelectorAll('.accordion-item');
    accordionItems.forEach(item => {
        const header = item.querySelector('.accordion-header');
        header.addEventListener('click', () => {
            const content = item.querySelector('.accordion-content');
            const isActive = item.classList.contains('active');
            
            // Close all others
            accordionItems.forEach(other => {
                other.classList.remove('active');
                other.querySelector('.accordion-content').style.maxHeight = null;
                other.querySelector('.accordion-icon').textContent = '+';
            });

            // Toggle current
            if (!isActive) {
                item.classList.add('active');
                content.style.maxHeight = content.scrollHeight + 'px';
                item.querySelector('.accordion-icon').textContent = '×';
            }
        });
    });

    // --- Modal Logic ---
    const authModalOverlay = document.getElementById('auth-modal-overlay');
    const loginBtn = document.getElementById('login-btn');
    const registerBtn = document.getElementById('register-btn');
    const logoutBtn = document.getElementById('logout-btn');
    const modalCloseBtn = document.getElementById('modal-close-btn');

    function openModal() {
        authModalOverlay.style.display = 'flex';
    }

    function closeModal() {
        authModalOverlay.style.display = 'none';
    }

    loginBtn.addEventListener('click', () => {
        openModal();
        switchForm('login');
    });

    registerBtn.addEventListener('click', () => {
        openModal();
        switchForm('signup');
    });

    logoutBtn.addEventListener('click', async () => {
        try {
            const response = await fetch('/api/logout', { method: 'POST' });
            const result = await response.json();
            if (response.ok) {
                alert(result.message);
                updateUsageCount(); // Update UI after logout
            } else {
                alert(result.error);
            }
        } catch (error) {
            console.error('Logout error:', error);
            alert('An unexpected error occurred during logout.');
        }
    });

    modalCloseBtn.addEventListener('click', closeModal);
    authModalOverlay.addEventListener('click', (e) => {
        if (e.target === authModalOverlay) {
            closeModal();
        }
    });

    // --- Form Submission and API Calls ---

    const forwardForm = document.getElementById('forward-form');
    forwardForm.addEventListener('submit', function(e) {
        e.preventDefault();
        const formData = {
            calculationType: 'forward',
            taxYear: document.getElementById('tax-year').value,
            salaryPeriod: document.getElementById('salary-period').value,
            basicSalary: parseFloat(document.getElementById('gross-salary').value),
            travelAllowance: parseFloat(document.getElementById('travel-allowance').value) || 0,
            age: document.getElementById('age').value,
        };
        
        if (isNaN(formData.basicSalary) || formData.basicSalary <= 0) {
            alert('Please enter a valid basic salary amount.');
            return;
        }
        
        performCalculation(formData);
    });

    const backwardForm = document.getElementById('backward-form');
    backwardForm.addEventListener('submit', function(e) {
        e.preventDefault();
        const formData = {
            calculationType: 'backward',
            taxYear: document.getElementById('backward-tax-year').value,
            salaryPeriod: document.getElementById('backward-salary-period').value,
            netSalary: parseFloat(document.getElementById('net-salary').value),
            travelAllowance: parseFloat(document.getElementById('backward-travel-allowance').value) || 0,
            age: document.getElementById('backward-age').value,
        };

        if (isNaN(formData.netSalary) || formData.netSalary <= 0) {
            alert('Please enter a valid take-home pay amount.');
            return;
        }

        performCalculation(formData);
    });

    const resultsContainer = document.getElementById('results-container');

    async function performCalculation(data) {
        try {
            const response = await fetch('/api/calculate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });

            const result = await response.json();

            if (!response.ok) {
                if (response.status === 429) {
                    resultsContainer.style.display = 'none'; // Hide results
                    const backwardForm = document.getElementById('backward-form');
                    const limitMessage = document.getElementById('limit-message');

                    backwardForm.querySelector('button[type="submit"]').disabled = true;
                    backwardForm.querySelector('button[type="submit"]').textContent = 'Limit Reached';
                    limitMessage.style.display = 'block';
                    window.location.href = 'pricing.html';

                } else {
                    alert(`Error: ${result.error || 'Calculation failed'}`);
                }
                return;
            }
            
            displayResults(
                result.basic,
                result.travel,
                result.gross,
                result.paye,
                result.uif,
                result.net,
                result.annualTaxableIncome,
                data.taxYear,
                data.calculationType
            );

        } catch (error) {
            console.error('Calculation error:', error);
            alert('An unexpected error occurred. Please check your connection and try again.');
        }
    }

    // --- Signup/Login Form Handling ---

    const authTabs = document.querySelectorAll('.signup-section .tabs .tab');
    const signupFormContent = document.getElementById('signup-form-content');
    const loginFormContent = document.getElementById('login-form-content');

    function switchForm(formType) {
        authTabs.forEach(tab => tab.classList.remove('active'));
        signupFormContent.classList.remove('active');
        loginFormContent.classList.remove('active');

        if (formType === 'signup') {
            document.querySelector('.signup-section .tabs .tab[data-form="signup"]').classList.add('active');
            signupFormContent.classList.add('active');
        } else if (formType === 'login') {
            document.querySelector('.signup-section .tabs .tab[data-form="login"]').classList.add('active');
            loginFormContent.classList.add('active');
        }
    }

    authTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            const formType = tab.getAttribute('data-form');
            switchForm(formType);
        });
    });

    const signupForm = document.getElementById('signup-form');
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
                // Optionally, switch to login form after successful signup
                switchForm('login');
            } else {
                alert(result.error || 'Failed to create account.');
            }
        } catch (error) {
            console.error('Signup error:', error);
            alert('An unexpected error occurred during signup. Please try again.');
        }
    });

    const loginForm = document.getElementById('login-form');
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
                alert(result.message || 'Login successful!');
                closeModal(); // Close modal on successful login
                updateUsageCount(); // Update UI after login
            } else {
                alert(result.error || 'Login failed.');
            }
        } catch (error) {
            console.error('Login error:', error);
            alert('An unexpected error occurred during login. Please try again.');
        }
    });


    // --- Results Display ---

    function displayResults(basic, travel, gross, paye, uif, net, annualTaxableIncome, taxYear, calculationType) {
        document.getElementById('result-basic').textContent = formatCurrency(basic);
        document.getElementById('result-travel').textContent = formatCurrency(travel);
        document.getElementById('result-gross').textContent = formatCurrency(gross);
        document.getElementById('result-paye').textContent = formatCurrency(paye);
        document.getElementById('result-uif').textContent = formatCurrency(uif);
        document.getElementById('result-net').textContent = formatCurrency(net);

        const resultsSummary = document.querySelector('.results-summary');
        const basicResultItem = document.getElementById('result-basic').parentElement;
        const travelResultItem = document.getElementById('result-travel').parentElement;
        const grossResultItem = document.getElementById('result-gross').parentElement;
        const payeResultItem = document.getElementById('result-paye').parentElement;
        const uifResultItem = document.getElementById('result-uif').parentElement;
        const netResultItem = document.getElementById('result-net').parentElement;

        // Reset all to non-total
        basicResultItem.classList.remove('total');
        grossResultItem.classList.remove('total');
        netResultItem.classList.remove('total');

        if (calculationType === 'backward') {
            grossResultItem.style.display = 'none';
            basicResultItem.classList.add('total');

            // Reorder for backward: Net, Travel, PAYE, UIF, Basic
            resultsSummary.appendChild(netResultItem);
            resultsSummary.appendChild(travelResultItem);
            resultsSummary.appendChild(payeResultItem);
            resultsSummary.appendChild(uifResultItem);
            resultsSummary.appendChild(basicResultItem);

        } else {
            grossResultItem.style.display = '';
            netResultItem.classList.add('total');
            
            // Reorder for forward: Basic, Travel, Gross, PAYE, UIF, Net
            resultsSummary.appendChild(basicResultItem);
            resultsSummary.appendChild(travelResultItem);
            resultsSummary.appendChild(grossResultItem);
            resultsSummary.appendChild(payeResultItem);
            resultsSummary.appendChild(uifResultItem);
            resultsSummary.appendChild(netResultItem);
        }
        
        const travelNote = document.querySelector('.travel-allowance-note');
        if (travel > 0) {
            const taxableTravel = travel * 0.8; // Hardcoded for display, server has definitive logic
            document.getElementById('taxable-travel').textContent = formatCurrency(taxableTravel).replace('R', '');
            travelNote.style.display = 'block';
        } else {
            travelNote.style.display = 'none';
        }

        // The tax bracket info is no longer sent from the client, so we remove it for now.
        // This could be added back by sending the tax bracket info from the server.
        const taxBracketInfo = document.querySelector('.tax-bracket-info');
        taxBracketInfo.style.display = 'none';


        updateChart(gross, paye, uif, net);
        
        document.getElementById('results-container').style.display = 'block';
        document.getElementById('results-container').scrollIntoView({ behavior: 'smooth' });
    }

    function formatCurrency(amount) {
        if (typeof amount !== 'number') return 'R0.00';
        return 'R' + amount.toFixed(2).replace(/\d(?=(\d{3})+\.)/g, '$&,');
    }

    let taxChart = null;
    function updateChart(gross, paye, uif, net) {
        const ctx = document.getElementById('tax-breakdown-chart').getContext('2d');
        if (taxChart) {
            taxChart.destroy();
        }
        taxChart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['Take-Home Pay', 'PAYE Tax', 'UIF Contribution'],
                datasets: [{
                    data: [net, paye, uif],
                    backgroundColor: ['#0DB3A6', '#FF6B6B', '#FFD166'],
                    borderWidth: 1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { position: 'bottom' },
                    tooltip: {
                        callbacks: {
                            label: function(context) {
                                const label = context.label || '';
                                const value = context.raw || 0;
                                const percentage = ((value / gross) * 100).toFixed(1);
                                return `${label}: ${formatCurrency(value)} (${percentage}%)`;
                            }
                        }
                    }
                }
            }
        });
    }
});