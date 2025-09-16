document.addEventListener('DOMContentLoaded', function () {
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
        const priceElement = priceCard.querySelector('.price');
        if (priceElement) {
            // Extract the number from the price string (e.g., "R150" -> 150)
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
