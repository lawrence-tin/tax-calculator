document.addEventListener('DOMContentLoaded', function () {
    const loginBtn = document.getElementById('login-btn');
    const registerBtn = document.getElementById('register-btn');
    const logoutBtn = document.getElementById('logout-btn');
    const accountInfo = document.querySelector('.account-info');
    const creditsLeftEl = document.getElementById('credits-left');

    // --- User Status and UI Updates ---
    fetch('/api/user-status')
        .then(response => response.json())
        .then(data => {
            if (data.loggedIn) {
                if(loginBtn) loginBtn.style.display = 'none';
                if(registerBtn) registerBtn.style.display = 'none';
                if(logoutBtn) logoutBtn.style.display = 'block';
                if(accountInfo) accountInfo.style.display = 'flex';
                if(creditsLeftEl) creditsLeftEl.textContent = `Credits: ${data.credits}`;

            } else {
                if(loginBtn) loginBtn.style.display = 'block';
                if(registerBtn) registerBtn.style.display = 'block';
                if(logoutBtn) logoutBtn.style.display = 'none';
                if(accountInfo) accountInfo.style.display = 'none';
            }
        });

    // Remove the test plan form listener
    const testPlanForm = document.getElementById('test-plan-form');
    if (testPlanForm) {
        testPlanForm.remove(); // Remove the element from the DOM
    }

    const tabs = document.querySelectorAll('.pricing-tab');
    const contents = document.querySelectorAll('.pricing-content');

    tabs.forEach(tab => {
        tab.addEventListener('click', function () {
            // Deactivate all tabs and contents
            tabs.forEach(t => t.classList.remove('active'));
            contents.forEach(c => c.style.display = 'none');

            // Activate the clicked tab
            this.classList.add('active');

            // Display the corresponding content
            const contentId = this.getAttribute('data-content');
            const activeContent = document.getElementById(contentId + '-content');
            if (activeContent) {
                activeContent.style.display = 'block';
            }
        });
    });

    const billingToggle = document.querySelector('.billing-toggle input');
    const soloPrice = document.querySelector('[data-price-id="price_123_solo"] .price');
    const firmPrice = document.querySelector('[data-price-id="price_123_firm"] .price');
    const soloCredits = document.querySelector('[data-price-id="price_123_solo"] .credits');
    const firmCredits = document.querySelector('[data-price-id="price_123_firm"] .credits');
    const soloButton = document.querySelector('[data-price-id="price_123_solo"] button');
    const firmButton = document.querySelector('[data-price-id="price_123_firm"] button');


    const monthlyPrices = {
        solo: 299,
        firm: 799
    };

    // Set initial prices for all buttons
    const allPurchaseButtons = document.querySelectorAll('.price-card button');
    allPurchaseButtons.forEach(button => {
        const priceCard = button.closest('.price-card');
        const priceId = priceCard.dataset.priceId;
        let planName = '';
        let credits = 0;

        switch (priceId) {
            case 'price_123_starter':
                planName = 'credits_starter';
                credits = 10;
                break;
            case 'price_123_value':
                planName = 'credits_value';
                credits = 50;
                break;
            case 'price_123_power':
                planName = 'credits_power';
                credits = 250;
                break;
            case 'price_123_freemium':
                planName = 'freemium';
                credits = 0;
                break;
            case 'price_123_solo':
                planName = 'solo';
                credits = 300;
                break;
            case 'price_123_firm':
                planName = 'firm';
                credits = 500;
                break;
            case 'price_123_lifetime':
                planName = 'lifetime';
                credits = -1;
                break;
        }

        button.addEventListener('click', function () {
            const priceCard = this.closest('.price-card');
            const itemName = priceCard.querySelector('h4').textContent;
            const priceText = priceCard.querySelector('.price').textContent;
            const amount = priceText.replace(/[^0-9.]/g, '');

            // Check if user is logged in before proceeding
            fetch('/api/user-status')
                .then(response => response.json())
                .then(data => {
                    if (!data.loggedIn) {
                        alert('You need to be logged in to make a purchase.');
                        // Optionally, redirect to login page or open login modal
                        return;
                    }

                    // If logged in, proceed to generate payment form
                    fetch('/api/generate-payment-form', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                        },
                        body: JSON.stringify({
                            amount: amount,
                            itemName: itemName,
                        }),
                    })
                    .then(response => response.text())
                    .then(formHtml => {
                        document.body.innerHTML += formHtml;
                        document.getElementById('payfast-form').submit();
                    })
                    .catch(error => {
                        console.error('Error:', error);
                        alert('An error occurred while preparing your payment. Please try again.');
                    });
                });
        });

        const priceElement = priceCard.querySelector('.price');
        if (priceElement) {
            const priceText = priceElement.textContent;
            const price = priceText.replace(/[^0-9]/g, '');
            if (price) {
                button.dataset.price = price;
            }
        }
    });


    billingToggle.addEventListener('change', function() {
        if (this.checked) {
            // Annual pricing
            const annualSoloPrice = Math.round(monthlyPrices.solo * 12 * 0.9);
            const annualFirmPrice = Math.round(monthlyPrices.firm * 12 * 0.9);

            soloPrice.textContent = `R${annualSoloPrice}`;
            firmPrice.textContent = `R${annualFirmPrice}`;
            soloCredits.textContent = 'per year';
            firmCredits.textContent = 'per year';
            soloButton.dataset.price = annualSoloPrice;
            firmButton.dataset.price = annualFirmPrice;

        } else {
            // Monthly pricing
            soloPrice.textContent = `R${monthlyPrices.solo}`;
            firmPrice.textContent = `R${monthlyPrices.firm}`;
            soloCredits.textContent = 'per month';
            firmCredits.textContent = 'per month';
            soloButton.dataset.price = monthlyPrices.solo;
            firmButton.dataset.price = monthlyPrices.firm;
        }
    });
    });