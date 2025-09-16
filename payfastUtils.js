const crypto = require('crypto');

function createPayFastForm(paymentData, merchantId, merchantKey, returnUrl, cancelUrl, notifyUrl) {
    const payfastUrl = 'https://sandbox.payfast.co.za/eng/process'; // Use 'https://www.payfast.co.za/eng/process' for live transactions

    const data = {
        merchant_id: merchantId,
        merchant_key: merchantKey,
        return_url: returnUrl,
        cancel_url: cancelUrl,
        notify_url: notifyUrl,
        ...paymentData
    };

    let dataString = '';
    for (const key in data) {
        if (data.hasOwnProperty(key)) {
            dataString += `${key}=${encodeURIComponent(data[key]).replace(/%20/g, '+')}&`;
        }
    }

    // Remove the last ampersand
    dataString = dataString.slice(0, -1);

    // Append the passphrase (if you have one)
    // const signatureString = `${dataString}&passphrase=${passphrase}`;
    const signatureString = dataString; // No passphrase in this example

    // Generate the MD5 signature
    const signature = crypto.createHash('md5').update(signatureString).digest('hex');

    // Add the signature to the data
    data.signature = signature;

    // Generate the HTML form
    let formHtml = `<form action="${payfastUrl}" method="post" id="payfast-form">`;
    for (const key in data) {
        if (data.hasOwnProperty(key)) {
            formHtml += `<input type="hidden" name="${key}" value="${data[key]}">`;
        }
    }
    formHtml += '</form>';

    return formHtml;
}

module.exports = { createPayFastForm };
