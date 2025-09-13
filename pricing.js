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
    const stripe = Stripe(process.env.STRIPE_PUBLIC_KEY);

    async function handleCheckout(priceId) {
        try {
            const response = await fetch('/api/create-checkout-session', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ priceId }),
            });

            const session = await response.json();

            const result = await stripe.redirectToCheckout({
                sessionId: session.id,
            });

            if (result.error) {
                alert(result.error.message);
            }
        } catch (error) {
            console.error('Error during checkout:', error);
            alert('An error occurred during checkout. Please try again.');
        }
    }

    const purchaseButtons = document.querySelectorAll('.btn-primary');
    purchaseButtons.forEach(button => {
        button.addEventListener('click', () => {
            const priceCard = button.closest('.price-card');
            const priceId = priceCard.dataset.priceId; // You need to add data-price-id attribute to your price cards in HTML
            if (priceId) {
                handleCheckout(priceId);
            }
        });
    });
});