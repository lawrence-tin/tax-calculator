document.addEventListener('DOMContentLoaded', function() {

    // --- Hamburger Menu Logic ---
    const hamburger = document.querySelector('.hamburger-menu');
    const nav = document.querySelector('nav');

    hamburger.addEventListener('click', () => {
        nav.classList.toggle('responsive');
    });

    // --- Billing Toggle Logic ---
    // Tab switching for pricing section
    const pricingTabs = document.querySelectorAll('.pricing-tab');
    const pricingContents = document.querySelectorAll('.pricing-content');

    pricingTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            pricingTabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');

            const selectedContent = tab.getAttribute('data-content');
            pricingContents.forEach(content => {
                if (content.id === `${selectedContent}-content`) {
                    content.style.display = 'block';
                } else {
                    content.style.display = 'none';
                }
            });
        });
    });

    // Set initial state for pricing tabs
    document.querySelector('.pricing-tab[data-content="credits"]').click();

    // --- Payment Logic ---
    async function handlePayment(amount, itemName) {
        try {
            const response = await fetch('/api/generate-payment-form', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ amount, itemName }),
            });

            const formHtml = await response.text();
            const newWindow = window.open();
            newWindow.document.write(formHtml);
        } catch (error) {
            console.error('Error during payment:', error);
            alert('An error occurred during payment. Please try again.');
        }
    }

    const purchaseButtons = document.querySelectorAll('.btn-primary');
    purchaseButtons.forEach(button => {
        button.addEventListener('click', () => {
            const priceCard = button.closest('.price-card');
            const amount = priceCard.querySelector('.price').textContent.replace(/[^0-9.]/g, '');
            const itemName = priceCard.querySelector('h4').textContent;
            if (amount && itemName) {
                handlePayment(amount, itemName);
            }
        });
    });
});