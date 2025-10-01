// ZA Tax Calculator - JavaScript functionality
document.addEventListener('DOMContentLoaded', function() {

    // --- Hamburger Menu Logic ---
    const hamburger = document.querySelector('.hamburger-menu');
    const nav = document.querySelector('nav');

    if(hamburger) {
        hamburger.addEventListener('click', () => {
            if(nav) nav.classList.toggle('responsive');
        });
    }

    // --- UI Interaction Logic ---

    // Tab switching functionality (for main calculator tabs)
    const mainTabs = document.querySelectorAll('.card-header .tabs .tab');
    const mainTabContents = document.querySelectorAll('.tab-content');
    

    if(mainTabs) {
        mainTabs.forEach(tab => {
            tab.addEventListener('click', () => {
                const tabId = tab.getAttribute('data-tab');
                mainTabs.forEach(t => t.classList.remove('active'));
                mainTabContents.forEach(c => c.classList.remove('active'));
                tab.classList.add('active');
                document.getElementById(`${tabId}-tab`).classList.add('active');

                // Hide results container when switching tabs
                if(resultsContainer) resultsContainer.style.display = 'none';
            });
        });
    }

    

    // Accordion functionality for FAQ
    const accordionItems = document.querySelectorAll('.accordion-item');
    if(accordionItems) {
        accordionItems.forEach(item => {
            const header = item.querySelector('.accordion-header');
            if(header) {
                header.addEventListener('click', () => {
                    const content = item.querySelector('.accordion-content');
                    const isActive = item.classList.contains('active');
                    
                    // Close all others
                    accordionItems.forEach(other => {
                        other.classList.remove('active');
                        if(other.querySelector('.accordion-content')) other.querySelector('.accordion-content').style.maxHeight = null;
                        if(other.querySelector('.accordion-icon')) other.querySelector('.accordion-icon').textContent = '+';
                    });

                    // Toggle current
                    if (!isActive) {
                        item.classList.add('active');
                        if(content) content.style.maxHeight = content.scrollHeight + 'px';
                        if(item.querySelector('.accordion-icon')) item.querySelector('.accordion-icon').textContent = '×';
                    }
                });
            }
        });
    }

    // --- Form Submission and API Calls ---

    const forwardForm = document.getElementById('forward-form');
    if(forwardForm) {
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
    }

    const backwardForm = document.getElementById('backward-form');
    if(backwardForm) {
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
    }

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
                    if(resultsContainer) resultsContainer.style.display = 'none'; // Hide results
                    const backwardForm = document.getElementById('backward-form');
                    const limitMessage = document.getElementById('limit-message');

                    if(backwardForm.querySelector('button[type="submit"]')) {
                        backwardForm.querySelector('button[type="submit"]').disabled = true;
                        backwardForm.querySelector('button[type="submit"]').textContent = 'Limit Reached';
                    }
                    if(limitMessage) limitMessage.style.display = 'block';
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

    // Cookie Consent Logic
    const cookieBanner = document.getElementById('cookie-consent-banner');
    const acceptCookiesBtn = document.getElementById('accept-cookies');

    if (cookieBanner && !localStorage.getItem('cookieConsent')) {
        cookieBanner.style.display = 'flex';
    }

    if (acceptCookiesBtn) {
        acceptCookiesBtn.addEventListener('click', () => {
            localStorage.setItem('cookieConsent', 'accepted');
            if (cookieBanner) cookieBanner.style.display = 'none';
        });
    }
});

// --- Auth UI Update Logic ---
// This part is now handled in auth.js
// We keep this function here for now to avoid breaking anything, but it will be removed later.
function updateAuthUI(isLoggedIn, credits) {
    const authButtons = document.querySelector('.auth-buttons');
    const accountInfo = document.querySelector('.account-info');
    const logoutBtn = document.getElementById('logout-btn');
    const creditsLeft = document.getElementById('credits-left');

    if (isLoggedIn) {
        if(authButtons) authButtons.style.display = 'none';
        if(accountInfo) accountInfo.style.display = 'flex';
        if(logoutBtn) logoutBtn.style.display = 'block';
        if(creditsLeft) creditsLeft.textContent = `Credits: ${credits}`;
    } else {
        if(authButtons) authButtons.style.display = 'flex';
        if(accountInfo) accountInfo.style.display = 'none';
        if(logoutBtn) logoutBtn.style.display = 'none';
    }
}
