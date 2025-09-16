document.addEventListener('DOMContentLoaded', function () {
    const purchaseButtons = document.querySelectorAll('.price-card button');

    purchaseButtons.forEach(button => {
        button.addEventListener('click', function() {
            const priceCard = this.closest('.price-card');
            const itemName = priceCard.querySelector('h4').textContent;
            const amount = this.dataset.price;

            if (amount) {
                fetch('/api/generate-payment-form', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ amount, itemName })
                })
                .then(response => response.text())
                .then(formHtml => {
                    const formContainer = document.createElement('div');
                    formContainer.innerHTML = formHtml;
                    document.body.appendChild(formContainer);
                    document.getElementById('payfast-form').submit();
                })
                .catch(error => {
                    console.error('Error:', error);
                });
            }
        });
    });
});
